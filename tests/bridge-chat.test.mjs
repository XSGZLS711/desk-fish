/**
 * 桥插件聊天数据的测试：parseChatNotebook / readChat / readLastIncoming（lib/state.js）。
 * fixture 是真实聊天原文.md 的几块（rpid 已抹掉）加几块造的边角情况。
 * 标题时间按本机时区解释，所以期望值也用 new Date(年, 月-1, 日, 时, 分) 算，CI 在哪个时区都能过。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const {
  parseChatNotebook, readChat, readLastIncoming, clampChatLimit, defaultBiliHome,
  CHAT_TAIL_BYTES, SAY_PREFIX,
} = await import(path.resolve(HERE, '..', 'windows', 'dsh-desk-fish-bridge', 'lib', 'state.js'))

const FIXTURE = fs.readFileSync(path.join(HERE, 'fixtures', 'chat-notebook.md'), 'utf8')
const local = (y, mo, d, h, mi, s = 0) => new Date(y, mo - 1, d, h, mi, s).toISOString()

function tmpdir(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-chat-test-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

function writeBili(dir, { notebook, state } = {}) {
  if (notebook !== undefined) {
    fs.mkdirSync(path.join(dir, 'notebooks'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'notebooks', '聊天原文.md'), notebook)
  }
  if (state !== undefined) fs.writeFileSync(path.join(dir, 'dm-await-state.json'), state)
}

test('parseChatNotebook：真实样本全部解析，最新在前，坏块跳过', () => {
  const all = parseChatNotebook(FIXTURE, { limit: 50 })
  assert.deepEqual(all.map((x) => x.at), [
    local(2026, 11, 5, 21, 30),
    local(2026, 11, 2, 18, 0),
    local(2026, 11, 2, 17, 15),
    local(2026, 11, 2, 14, 50),
    local(2026, 10, 28, 22, 6),
    local(2026, 10, 28, 20, 3),
  ])
  assert.ok(!JSON.stringify(all).includes('坏块里的话'))
  assert.ok(!JSON.stringify(all).includes('rpid'), '发送状态行不进结果')
})

test('parseChatNotebook：标题带第二个时间和 BV —— at 取第一个时间', () => {
  const x = parseChatNotebook(FIXTURE, { limit: 50 }).find((e) => e.bv === 'BV1R6pE6TE4j')
  assert.deepEqual(x, {
    at: local(2026, 11, 2, 14, 50),
    channel: '评论',
    bv: 'BV1R6pE6TE4j',
    owner: '@lucian的小跟班 看看人家的小鱼还会画图',
    fish: '看到啦——最后那只蓝头发小鱼被钓起来，还切成 2D 手绘风，可爱得有点惨。人家的鱼只会看，画图还得学；老大是想让人家也学画吗？',
  })
  const reply = parseChatNotebook(FIXTURE, { limit: 50 }).find((e) => e.bv === 'BV1bwnF6eEe8')
  assert.equal(reply.channel, '回复', '没见过的渠道原样给')
})

test('parseChatNotebook：不带第二个时间、没有 BV 的私信', () => {
  const x = parseChatNotebook(FIXTURE, { limit: 50 })[2]
  assert.deepEqual(x, {
    at: local(2026, 11, 2, 17, 15),
    channel: '私信',
    bv: null,
    owner: '是的，你也学学画画',
    fish: '好呀，人家学！不过得先有个能出图的工具——老大教人家从哪开始？',
  })
})

test('parseChatNotebook：挂件渠道、缺人家原话 → fish 为空串；缺老大原话 → owner 为空串', () => {
  const [widget, noOwner] = parseChatNotebook(FIXTURE, { limit: 2 })
  assert.deepEqual(widget, { at: local(2026, 11, 5, 21, 30), channel: '挂件', bv: null, owner: '啾啾，在房间里干嘛呢', fish: '' })
  assert.equal(noOwner.owner, '')
  assert.equal(noOwner.fish, '（这块缺老大原话，测试用）')
})

test('parseChatNotebook：limit 默认 5、取最后几块、范围夹到 1–50', () => {
  assert.equal(parseChatNotebook(FIXTURE).length, 5)
  assert.equal(parseChatNotebook(FIXTURE).at(-1).at, local(2026, 10, 28, 22, 6), '默认 5 块里不含最早那块')
  assert.equal(parseChatNotebook(FIXTURE, { limit: 1 })[0].channel, '挂件')
  assert.equal(parseChatNotebook(FIXTURE, { limit: 0 }).length, 1)
  assert.equal(parseChatNotebook(FIXTURE, { limit: 999 }).length, 6)
  assert.equal(parseChatNotebook(FIXTURE, { limit: 'abc' }).length, 5)
  const many = Array.from({ length: 60 }, (_, i) => `### 2026-11-01 10:${String(i % 60).padStart(2, '0')} · 私信\n老大原话：第${i}句\n人家原话：回${i}\n`).join('\n')
  const got = parseChatNotebook(many, { limit: 100 })
  assert.equal(got.length, 50)
  assert.equal(got[0].owner, '第59句')
  assert.equal(got[49].owner, '第10句')
})

test('parseChatNotebook：按文件顺序算最新，不按 at 重排', () => {
  const text = '### 2026-11-02 14:50 / 14:56 · 评论（BV1a）\n老大原话：早\n人家原话：早\n\n### 2026-11-02 14:40 · 私信\n老大原话：后写的\n人家原话：嗯\n'
  assert.deepEqual(parseChatNotebook(text).map((x) => x.owner), ['后写的', '早'])
})

test('parseChatNotebook：边角格式与坏输入', () => {
  const text = [
    '老大原话：第一个标题之前的行不算', '',
    '### 2026-02-30 10:00 · 私信', '老大原话：不存在的日期', '人家原话：跳过', '',
    '### 2026-11-03 09:05:30 · 评论(BV1xyz)', '老大原话:半角冒号和括号', '人家原话: 带秒', '',
    '### 2026-11-03 10:00 · 私信', '发送状态：只有状态行', '',
    '###2026-11-03 11:00 · 私信', '老大原话：### 后面没空格也算坏标题', '',
    '### 2026-11-03 12:00 · 挂件', '老大原话：第一句', '人家原话：回一', '老大原话：同一块里第二句不覆盖', '',
  ].join('\r\n')
  const got = parseChatNotebook(text, { limit: 50 })
  assert.deepEqual(got, [
    { at: local(2026, 11, 3, 12, 0), channel: '挂件', bv: null, owner: '第一句', fish: '回一' },
    { at: local(2026, 11, 3, 9, 5, 30), channel: '评论', bv: 'BV1xyz', owner: '半角冒号和括号', fish: '带秒' },
  ])
  assert.deepEqual(parseChatNotebook(''), [])
  assert.deepEqual(parseChatNotebook(null), [])
  assert.deepEqual(parseChatNotebook('# 聊天原文\n\n随便写写\n'), [])
})

test('clampChatLimit', () => {
  assert.equal(clampChatLimit(undefined), 5)
  assert.equal(clampChatLimit(null), 5)
  assert.equal(clampChatLimit(''), 5)
  assert.equal(clampChatLimit('x'), 5)
  assert.equal(clampChatLimit('2'), 2)
  assert.equal(clampChatLimit('3.9'), 3)
  assert.equal(clampChatLimit(-4), 1)
  assert.equal(clampChatLimit(51), 50)
})

test('readChat：读 notebooks/聊天原文.md；缺文件 → []', (t) => {
  const d = tmpdir(t)
  assert.deepEqual(readChat({ biliHome: d }), [])
  assert.deepEqual(readChat({ biliHome: path.join(d, 'nope') }), [])
  writeBili(d, { notebook: FIXTURE })
  const got = readChat({ biliHome: d, limit: 2 })
  assert.deepEqual(got.map((x) => x.channel), ['挂件', '私信'])
  assert.equal(CHAT_TAIL_BYTES, 128 * 1024)
})

test('readChat：只读末尾，截断处那块不完整就丢掉', (t) => {
  const d = tmpdir(t)
  const pad = '### 2026-01-01 00:00 · 私信\n老大原话：' + '很长'.repeat(3000) + '\n人家原话：旧\n\n'
  const tail = '### 2026-11-04 08:00 · 私信\n老大原话：早上好\n人家原话：早呀\n'
  writeBili(d, { notebook: pad + tail })
  const got = readChat({ biliHome: d, limit: 50, maxBytes: Buffer.byteLength(tail) + 40 })
  assert.deepEqual(got.map((x) => x.owner), ['早上好'])
  assert.equal(readChat({ biliHome: d, limit: 50 }).length, 2, '默认 128KB 能读全')
})

test('readLastIncoming：秒 → ISO；缺失/损坏/不是正数 → null', (t) => {
  const d = tmpdir(t)
  assert.equal(readLastIncoming(d), null)
  writeBili(d, { state: JSON.stringify({ owner: 1, queue: [], lastIncoming: 1793599311, lastSeen: 1793599000 }) })
  assert.equal(readLastIncoming(d), new Date(1793599311 * 1000).toISOString())
  writeBili(d, { state: JSON.stringify({ lastIncoming: 1793599311123 }) })
  assert.equal(readLastIncoming(d), new Date(1793599311123).toISOString(), '毫秒也认')
  for (const bad of ['{坏', '[]', '{}', '{"lastIncoming":"1793599311"}', '{"lastIncoming":0}', '{"lastIncoming":null}']) {
    writeBili(d, { state: bad })
    assert.equal(readLastIncoming(d), null, bad)
  }
})

test('defaultBiliHome：认 BILI_AI_HOME，默认 ~/.bili-ai', (t) => {
  const old = process.env.BILI_AI_HOME
  t.after(() => { if (old === undefined) delete process.env.BILI_AI_HOME; else process.env.BILI_AI_HOME = old })
  delete process.env.BILI_AI_HOME
  assert.equal(defaultBiliHome(), path.join(os.homedir(), '.bili-ai'))
  process.env.BILI_AI_HOME = '/tmp/x-bili'
  assert.equal(defaultBiliHome(), '/tmp/x-bili')
})

test('SAY_PREFIX：要她写挂件块、不发私信', () => {
  assert.ok(SAY_PREFIX.startsWith('（来自桌面挂件的话：这是老大直接对你说的。'))
  assert.ok(SAY_PREFIX.includes('不要发 B 站私信'))
  assert.ok(SAY_PREFIX.includes('~/.bili-ai/notebooks/聊天原文.md'))
  assert.ok(SAY_PREFIX.includes('标题渠道写「挂件」'))
  assert.ok(SAY_PREFIX.endsWith('其余规矩照旧。）\n'))
})
