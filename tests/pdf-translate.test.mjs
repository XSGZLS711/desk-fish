/**
 * packages/pdf-translate 的测试。
 * 纯函数部分（parseLine / pickOutput / stageLabel）任何机器都跑；
 * 真跑 BabelDOC 的用例需要 uv 和 BabelDOC 目录（BABELDOC_DIR 或默认路径），没有就跳过。
 * 真跑用 --skip-translation，不碰任何 API；输出到临时目录。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { translatePdf, parseLine, pickOutput, stageLabel, BABELDOC_DIR } from '../packages/pdf-translate/index.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE = path.join(HERE, 'fixtures', 'sample-en.pdf')
const HAVE_UV = spawnSync(process.env.UV_BIN || 'uv', ['--version'], { encoding: 'utf8' }).status === 0
const HAVE_BABELDOC = fs.existsSync(path.join(BABELDOC_DIR, 'babeldoc.toml'))
const SKIP_REAL = HAVE_UV && HAVE_BABELDOC ? false : '没有 uv 或 BabelDOC 目录，跳过真跑'

test('parseLine 认进度行、路径行、完成行', () => {
  assert.deepEqual(parseLine('@@fish {"type":"progress_update","stage":"Save PDF","overall":88.5,"part":1,"parts":1}'),
    { kind: 'progress', ev: { type: 'progress_update', stage: 'Save PDF', overall: 88.5, part: 1, parts: 1 } })
  assert.deepEqual(parseLine('📄 /tmp/x.no_watermark.zh.dual.pdf'), { kind: 'path', path: '/tmp/x.no_watermark.zh.dual.pdf' })
  assert.deepEqual(parseLine('✅ Translation complete'), { kind: 'done' })
  assert.equal(parseLine('@@fish not json').kind, null)
  assert.equal(parseLine('random log line').kind, null)
})

test('pickOutput 优先无水印 dual，其次 dual，最后第一个', () => {
  assert.equal(pickOutput([]), null)
  assert.equal(pickOutput(['/a/x.zh.mono.pdf']), '/a/x.zh.mono.pdf')
  assert.equal(pickOutput(['/a/x.zh.mono.pdf', '/a/x.zh.dual.pdf']), '/a/x.zh.dual.pdf')
  assert.equal(pickOutput(['/a/x.zh.dual.pdf', '/a/x.no_watermark.zh.dual.pdf']), '/a/x.no_watermark.zh.dual.pdf')
})

test('stageLabel 翻译已知阶段，未知原样', () => {
  assert.equal(stageLabel('Save PDF'), '保存 PDF')
  assert.equal(stageLabel('Weird Stage'), 'Weird Stage')
  assert.equal(stageLabel(undefined), '处理中')
})

test('不存在的文件给中文错误，不启动子进程', async () => {
  await assert.rejects(translatePdf('/nonexistent/none.pdf'), /找不到文件/)
  await assert.rejects(translatePdf(path.join(HERE, 'pdf-translate.test.mjs')), /不是 PDF/)
})

test('离线真跑 BabelDOC：产出 dual PDF，进度回调被调用', { skip: SKIP_REAL, timeout: 600_000 }, async (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-translate-test-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const seen = []
  const { outputPath, log } = await translatePdf(FIXTURE, { skipTranslation: true, outputDir: out, onProgress: p => seen.push(p) })
  assert.ok(outputPath.startsWith(out), '输出应在临时目录里：' + outputPath)
  assert.match(path.basename(outputPath), /dual\.pdf$/)
  assert.ok(fs.statSync(outputPath).size > 1000)
  assert.ok(seen.length > 3, '应有多次进度回调')
  assert.ok(seen.some(p => typeof p.percent === 'number' && p.percent > 0 && p.percent < 100))
  assert.equal(seen.at(-1).percent, 100)
  assert.equal(typeof log, 'string')
})

test('AbortSignal 能取消', { skip: SKIP_REAL, timeout: 120_000 }, async (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-translate-abort-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const ac = new AbortController()
  const p = translatePdf(FIXTURE, { skipTranslation: true, outputDir: out, signal: ac.signal, onProgress: () => ac.abort() })
  await assert.rejects(p, /已取消/)
})
