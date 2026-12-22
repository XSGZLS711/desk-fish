/**
 * packages/pdf-translate 的测试。
 * 纯函数部分（parseLine / pickOutput / stageLabel）和用假 uv 核对命令行约定的部分，任何机器都跑；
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

const event = (type, rest = {}) => JSON.stringify({ babeldoc_progress: 1, type, ...rest })

/** 用假 uv 跑一次：记下收到的参数，照 stdout / stderr / code 回应。 */
async function runFake(t, { stdout = [], stderr = '', code = 0 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-translate-fake-'))
  const saved = { BABELDOC_DIR: process.env.BABELDOC_DIR, UV_BIN: process.env.UV_BIN }
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true })
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v)
  })
  const uv = path.join(dir, 'uv')
  const output = path.join(dir, 'x.no_watermark.zh.dual.pdf')
  fs.writeFileSync(path.join(dir, 'babeldoc.toml'), '')
  fs.writeFileSync(output, 'pdf')
  fs.writeFileSync(uv, `#!${process.execPath}
require('node:fs').writeFileSync(${JSON.stringify(path.join(dir, 'argv.json'))}, JSON.stringify(process.argv.slice(2)))
process.stdout.write(${JSON.stringify(stdout.map(l => l.replaceAll('OUTPUT', output) + '\n').join(''))})
process.stderr.write(${JSON.stringify(stderr)})
process.exitCode = ${code}
`, { mode: 0o755 })
  process.env.BABELDOC_DIR = dir
  process.env.UV_BIN = uv
  // 模块在加载时读环境变量，换个查询串让它重新加载
  const { translatePdf } = await import(`../packages/pdf-translate/index.mjs?fake=${path.basename(dir)}`)
  const seen = []
  const promise = translatePdf(FIXTURE, { outputDir: dir, onProgress: p => seen.push(p) })
  return { promise, seen, output, argv: () => JSON.parse(fs.readFileSync(path.join(dir, 'argv.json'), 'utf8')) }
}

test('parseLine 只认 BabelDOC 的事件行', () => {
  assert.deepEqual(parseLine(event('progress_update', { stage: 'Save PDF', overall_progress: 88.5 })),
    { babeldoc_progress: 1, type: 'progress_update', stage: 'Save PDF', overall_progress: 88.5 })
  assert.equal(parseLine('{"type":"finish"}'), null, '没有版本标记的 JSON 不算')
  assert.equal(parseLine('{"babeldoc_progress":2,"type":"finish"}'), null, '不认识的版本不算')
  assert.equal(parseLine('{not json'), null)
  assert.equal(parseLine('random log line'), null)
})

test('pickOutput 优先无水印双语，其次双语，最后单语', () => {
  assert.equal(pickOutput(), null)
  assert.equal(pickOutput({}), null)
  assert.equal(pickOutput({ mono: '/a/mono.pdf' }), '/a/mono.pdf')
  assert.equal(pickOutput({ mono: '/a/mono.pdf', dual: '/a/dual.pdf' }), '/a/dual.pdf')
  assert.equal(pickOutput({ dual: '/a/dual.pdf', no_watermark_dual: '/a/clean.pdf' }), '/a/clean.pdf')
})

test('假 uv：用 babeldoc 的公开命令，进度和输出路径都从事件里拿', async (t) => {
  const run = await runFake(t, { stdout: [
    'some log',
    event('progress_update', { stage: 'Typesetting', overall_progress: 41.26, part_index: 1, total_parts: 2 }),
    event('finish', { outputs: { no_watermark_dual: 'OUTPUT' } }),
  ] })
  const { outputPath, log } = await run.promise
  assert.equal(outputPath, run.output)
  assert.equal(log, 'some log')
  assert.deepEqual(run.seen, [
    { stage: 'Typesetting', percent: 41.3, message: '排版（1/2）' },
    { stage: 'Complete', percent: 100, message: '完成' },
  ])
  const argv = run.argv()
  assert.deepEqual(argv.slice(0, 5), ['run', '--quiet', 'babeldoc', '--quiet', '--progress-json'])
  assert.equal(argv[argv.indexOf('--files') + 1], FIXTURE)
})

test('假 uv：BabelDOC 报错时退出码是 0 也算失败，并带上原因', async (t) => {
  const run = await runFake(t, { stdout: [event('error', { error: 'quota exceeded' })] })
  await assert.rejects(run.promise, /没有报告完成[\s\S]*quota exceeded/)
})

test('假 uv：旧版 BabelDOC 不认识参数时提示更新', async (t) => {
  const run = await runFake(t, { stderr: 'babeldoc: error: unrecognized arguments: --progress-json\n', code: 2 })
  await assert.rejects(run.promise, /版本太旧.*请更新/)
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
