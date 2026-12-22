/**
 * pdf-translate —— 让挂件调 BabelDOC 翻译 PDF，拿到进度和输出文件。
 *
 * 参数照用户日常用的 ~/.opencode/bin/tpdf：在 BabelDOC 仓库目录里
 *   uv run --quiet babeldoc --quiet --config babeldoc.toml --files <pdf> --output ~/Desktop
 *       --qps 4 --max-pages-per-part 15 --no-auto-extract-glossary --no-mono
 * 只是多加一个 `--progress-json`：BabelDOC 不画进度条，改成每个事件打印一行 JSON，
 * 格式见它 README 的 Output Control 一节。
 *
 * 环境变量：BABELDOC_DIR（默认 ~/Projects/Large_Projects/BabelDOC）、UV_BIN（默认 uv）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

export const BABELDOC_DIR = process.env.BABELDOC_DIR || path.join(os.homedir(), 'Projects', 'Large_Projects', 'BabelDOC')
const UV = process.env.UV_BIN || 'uv'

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

/** 解析一行 stdout：是 BabelDOC 的事件就返回事件对象，日志之类的其它行返回 null */
export function parseLine(line) {
  const s = String(line).trim()
  if (!s.startsWith('{')) return null
  try {
    const ev = JSON.parse(s)
    return ev.babeldoc_progress === 1 ? ev : null
  } catch { return null }
}

/** 从 finish 事件的 outputs 里挑最终结果：优先无水印的双语版，其次双语版，最后单语版 */
export function pickOutput(outputs = {}) {
  return outputs.no_watermark_dual || outputs.dual || outputs.no_watermark_mono || outputs.mono || null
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
      'run', '--quiet', 'babeldoc',
      '--quiet', '--progress-json', '--config', cfg,
      '--files', path.resolve(filePath),
      '--output', outputDir,
      ...DEFAULT_ARGS,
      ...(skipTranslation ? ['--skip-translation', '--openai-base-url', 'http://127.0.0.1:1', '--openai-api-key', 'x'] : []),
      ...extraArgs,
    ]
    const lines = []
    let outputs = null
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
        const ev = parseLine(line)
        if (!ev) { if (line.trim()) push(line); continue }
        if (ev.type === 'error') { push('babeldoc error: ' + ev.error); continue }
        if (ev.type === 'finish') { outputs = ev.outputs ?? {}; continue }
        if (typeof ev.overall_progress === 'number') lastPercent = Math.max(0, Math.min(100, Math.round(ev.overall_progress * 10) / 10))
        const part = ev.part_index && ev.total_parts ? `（${ev.part_index}/${ev.total_parts}）` : ''
        try { onProgress({ stage: ev.stage || 'Preparing', percent: lastPercent, message: `${stageLabel(ev.stage)}${part}` }) } catch {}
      }
    })
    child.stderr.on('data', (chunk) => { for (const l of chunk.toString('utf8').split('\n')) if (l.trim()) push(l) })

    child.on('error', (e) => { signal?.removeEventListener('abort', onAbort); reject(new Error(`启动 uv 失败：${e.message}（UV_BIN 可指定路径）`)) })
    child.on('close', (code, sig) => {
      signal?.removeEventListener('abort', onAbort)
      const log = lines.join('\n')
      if (signal?.aborted) return reject(Object.assign(new Error('已取消'), { log }))
      if (/unrecognized arguments:.*--progress-json/.test(log)) {
        return reject(Object.assign(new Error(`BabelDOC 版本太旧，不支持 --progress-json，请更新：${BABELDOC_DIR}`), { log, code }))
      }
      const outputPath = pickOutput(outputs ?? {})
      if (code === 0 && outputPath && fs.existsSync(outputPath)) {
        try { onProgress({ stage: 'Complete', percent: 100, message: '完成' }) } catch {}
        return resolve({ outputPath, log })
      }
      const tail = lines.slice(-20).join('\n')
      const why = code !== 0 ? `BabelDOC 退出码 ${code ?? sig}` : (!outputs ? 'BabelDOC 没有报告完成' : '没找到输出文件')
      reject(Object.assign(new Error(`翻译失败：${why}\n${tail}`), { log, code }))
    })
  })
}
