/**
 * pdf-translate —— 让挂件调 BabelDOC 翻译 PDF，拿到进度和输出文件。
 *
 * 参数照用户日常用的 ~/.opencode/bin/tpdf：在 BabelDOC 仓库目录里
 *   uv run --quiet babeldoc --quiet --config babeldoc.toml --files <pdf> --output ~/Desktop
 *       --qps 4 --max-pages-per-part 15 --no-auto-extract-glossary --no-mono
 * 只是把 `babeldoc` 换成同目录的 babeldoc_events.py（见该文件说明），进度就成了可解析的行。
 *
 * 环境变量：BABELDOC_DIR（默认 ~/Projects/Large_Projects/BabelDOC）、UV_BIN（默认 uv）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const BABELDOC_DIR = process.env.BABELDOC_DIR || path.join(os.homedir(), 'Projects', 'Large_Projects', 'BabelDOC')
const UV = process.env.UV_BIN || 'uv'
const WRAPPER = path.join(HERE, 'babeldoc_events.py')

/** tpdf 里的固定参数 */
export const DEFAULT_ARGS = ['--qps', '4', '--max-pages-per-part', '15', '--no-auto-extract-glossary', '--no-mono']

/** BabelDOC 实际的阶段名（2026-11 版）→ 中文；不在表里的原样显示 */
const STAGE_ZH = {
  'Preparing': '准备中',
  'Detect Scanned File': '检查是否扫描件',
  'Parse PDF': '解析 PDF',
  'Parse Page Layout': '分析版面',
  'Parse Paragraphs': '切分段落',
  'Parse Formulas and Styles': '识别公式和样式',
  'Remove Char Descent': '整理字形',
  'Translate Paragraphs': '翻译段落',
  'Typesetting': '排版',
  'Add Fonts': '添加字体',
  'Generate drawing instructions': '生成绘制指令',
  'Subset font': '裁剪字体',
  'Save PDF': '保存 PDF',
  'Complete': '完成',
}

export function stageLabel(stage) {
  if (!stage) return '处理中'
  return STAGE_ZH[stage] || stage
}

/** 解析一行 stdout；返回 { kind: 'progress'|'path'|'done'|null, ... } */
export function parseLine(line) {
  const s = String(line).trim()
  if (s.startsWith('@@fish ')) {
    try {
      const ev = JSON.parse(s.slice(7))
      return { kind: 'progress', ev }
    } catch { return { kind: null } }
  }
  if (s.startsWith('📄 ')) return { kind: 'path', path: s.slice(2).trim() }
  if (s.startsWith('✅ Translation complete')) return { kind: 'done' }
  return { kind: null }
}

/** 从打印出来的输出路径里挑最终结果：优先 dual 且 no_watermark，其次任意 dual，最后第一个 */
export function pickOutput(paths) {
  if (!paths.length) return null
  const dual = paths.filter(p => /dual/i.test(path.basename(p)))
  const clean = dual.find(p => /no_watermark/i.test(path.basename(p)))
  return clean || dual[0] || paths[0]
}

function checkPreconditions(filePath) {
  if (!filePath || typeof filePath !== 'string') throw new Error('没有给 PDF 路径')
  if (!fs.existsSync(filePath)) throw new Error(`找不到文件：${filePath}`)
  if (!/\.pdf$/i.test(filePath)) throw new Error(`不是 PDF：${path.basename(filePath)}`)
  if (!fs.existsSync(BABELDOC_DIR)) throw new Error(`找不到 BabelDOC 目录：${BABELDOC_DIR}（可用 BABELDOC_DIR 指定）`)
  const cfg = path.join(BABELDOC_DIR, 'babeldoc.toml')
  if (!fs.existsSync(cfg)) throw new Error(`BabelDOC 目录里没有 babeldoc.toml：${cfg}`)
  return cfg
}

/**
 * 翻译一个 PDF。
 * @param {string} filePath 绝对路径
 * @param {object} [opts]
 * @param {(p:{stage:string,percent:number|null,message:string})=>void} [opts.onProgress]
 * @param {boolean} [opts.skipTranslation] 离线模式，不碰任何 API
 * @param {string} [opts.outputDir] 默认 ~/Desktop
 * @param {AbortSignal} [opts.signal]
 * @param {string[]} [opts.extraArgs] 额外传给 babeldoc 的参数（如 --ocr 对应的 --auto-enable-ocr-workaround）
 * @returns {Promise<{outputPath:string, log:string}>}
 */
export function translatePdf(filePath, opts = {}) {
  const { onProgress = () => {}, skipTranslation = false, outputDir = path.join(os.homedir(), 'Desktop'), signal, extraArgs = [] } = opts
  return new Promise((resolve, reject) => {
    let cfg
    try { cfg = checkPreconditions(path.resolve(filePath)) } catch (e) { return reject(e) }
    if (signal?.aborted) return reject(new Error('已取消'))
    fs.mkdirSync(outputDir, { recursive: true })

    const args = [
      'run', '--quiet', 'python', WRAPPER,
      '--quiet', '--config', cfg,
      '--files', path.resolve(filePath),
      '--output', outputDir,
      ...DEFAULT_ARGS,
      ...(skipTranslation ? ['--skip-translation', '--openai-base-url', 'http://127.0.0.1:1', '--openai-api-key', 'x'] : []),
      ...extraArgs,
    ]
    const lines = []
    const paths = []
    let done = false
    let lastPercent = null
    const child = spawn(UV, args, { cwd: BABELDOC_DIR, env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' }, stdio: ['ignore', 'pipe', 'pipe'] })

    const onAbort = () => { try { child.kill('SIGTERM') } catch {} }
    signal?.addEventListener('abort', onAbort, { once: true })

    const push = (text) => { lines.push(text); if (lines.length > 400) lines.shift() }
    let buf = ''
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8')
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1)
        const r = parseLine(line)
        if (r.kind === 'progress') {
          const ev = r.ev
          if (ev.type === 'error') { push('babeldoc error: ' + ev.error); continue }
          const percent = typeof ev.overall === 'number' ? Math.max(0, Math.min(100, Math.round(ev.overall * 10) / 10)) : (ev.type === 'finish' ? 100 : lastPercent)
          lastPercent = percent
          const part = ev.part && ev.parts ? `（${ev.part}/${ev.parts}）` : ''
          try { onProgress({ stage: ev.stage || (ev.type === 'finish' ? 'Complete' : 'Preparing'), percent, message: `${stageLabel(ev.stage || (ev.type === 'finish' ? 'Complete' : ''))}${part}` }) } catch {}
        } else if (r.kind === 'path') paths.push(r.path)
        else if (r.kind === 'done') done = true
        else if (line.trim()) push(line)
      }
    })
    child.stderr.on('data', (chunk) => { for (const l of chunk.toString('utf8').split('\n')) if (l.trim()) push(l) })

    child.on('error', (e) => { signal?.removeEventListener('abort', onAbort); reject(new Error(`启动 uv 失败：${e.message}（UV_BIN 可指定路径）`)) })
    child.on('close', (code, sig) => {
      signal?.removeEventListener('abort', onAbort)
      const log = lines.join('\n')
      if (signal?.aborted) return reject(Object.assign(new Error('已取消'), { log }))
      const outputPath = pickOutput(paths)
      if (code === 0 && done && outputPath && fs.existsSync(outputPath)) {
        try { onProgress({ stage: 'Complete', percent: 100, message: '完成' }) } catch {}
        return resolve({ outputPath, log })
      }
      const tail = lines.slice(-20).join('\n')
      const why = code !== 0 ? `BabelDOC 退出码 ${code ?? sig}` : (!done ? 'BabelDOC 没有报告完成' : '没找到输出文件')
      reject(Object.assign(new Error(`翻译失败：${why}\n${tail}`), { log, code }))
    })
  })
}
