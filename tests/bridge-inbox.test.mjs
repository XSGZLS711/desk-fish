/**
 * 桥插件「挂件来信」（inbox）与 /say 限速的测试：
 * - lib/state.js 的纯函数：sayMessage / writeInbox / countInbox / cleanInbox / makeRateLimiter / isLoopbackHost
 * - lib/index.js 的路由：用假的 DSH ctx（webServer.register 收集 handler、sessionController.prompt 记录投进去的话）
 *   和假的 req/res 直接调 handler，不起 HTTP 服务。
 * 全部放在临时目录里（DESK_FISH_HOME / DSH_HOME / BILI_AI_HOME），不碰家目录。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LIB = path.resolve(HERE, '..', 'windows', 'dsh-desk-fish-bridge', 'lib')
const {
  sayMessage, newInboxId, writeInbox, countInbox, cleanInbox, makeRateLimiter, isLoopbackHost,
  INBOX_ID_RE, INBOX_MAX_AGE_MS, SAY_RATE_LIMIT, SAY_RATE_WINDOW_MS,
} = await import(path.join(LIB, 'state.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

const HOUR = 60 * 60 * 1000

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-inbox-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

// ---------- 纯函数 ----------

test('sayMessage：只有 id 和路径，没有原话；newInboxId 是 16 位 hex', () => {
  const msg = sayMessage({ id: 'deadbeef01234567', file: 'C:\\Users\\x\\.desk-fish\\inbox\\deadbeef01234567.json' })
  assert.ok(msg.startsWith('（桌面挂件来信 #deadbeef01234567：'))
  assert.ok(msg.includes('读取 C:\\Users\\x\\.desk-fish\\inbox\\deadbeef01234567.json'))
  assert.ok(msg.includes('「老大从桌面挂件跟我说话时」'))
  assert.ok(msg.endsWith('处理完删掉这个文件。）'))
  assert.ok(!msg.includes('这是老大直接对你说的'), '旧前缀不能再出现，B 站上抄得到')
  for (let i = 0; i < 20; i++) assert.match(newInboxId(), INBOX_ID_RE)
  assert.notEqual(newInboxId(), newInboxId())
})

test('writeInbox：建目录、写 { id, at, text }、不覆盖同 id', (t) => {
  const dir = path.join(tmpdir(t), 'nested', 'inbox')
  const now = Date.parse('2026-11-05T13:30:00.000Z')
  const r = writeInbox(dir, '啾啾，在房间里干嘛呢', { now })
  assert.match(r.id, INBOX_ID_RE)
  assert.equal(r.at, '2026-11-05T13:30:00.000Z')
  assert.equal(r.file, path.join(dir, r.id + '.json'))
  assert.deepEqual(JSON.parse(fs.readFileSync(r.file, 'utf8')), { id: r.id, at: r.at, text: '啾啾，在房间里干嘛呢' })
  assert.ok(fs.readFileSync(r.file, 'utf8').endsWith('\n'))
  assert.throws(() => writeInbox(dir, '再来', { id: r.id }), /EEXIST/)
  assert.throws(() => writeInbox(dir, 'x', { id: '../etc' }), /来信 id 不合法/)
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(r.file).mode & 0o777, 0o600)
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700)
  }
})

test('countInbox / cleanInbox：只认 <hex16>.json；按 at 判旧，坏文件看 mtime', (t) => {
  const dir = tmpdir(t)
  assert.equal(countInbox(path.join(dir, 'nope')), 0)
  assert.equal(cleanInbox(path.join(dir, 'nope')), 0)
  const now = Date.now()
  const fresh = writeInbox(dir, '新', { now: now - HOUR })
  const old = writeInbox(dir, '旧', { now: now - 25 * HOUR })
  const edge = writeInbox(dir, '刚好 24 小时', { now: now - INBOX_MAX_AGE_MS })
  fs.writeFileSync(path.join(dir, 'README.txt'), '不是来信')
  fs.writeFileSync(path.join(dir, 'short.json'), '{}')
  const broken = path.join(dir, 'ffffffffffffffff.json')
  fs.writeFileSync(broken, '{坏')
  fs.utimesSync(broken, new Date(now - 30 * HOUR), new Date(now - 30 * HOUR))
  const brokenFresh = path.join(dir, 'eeeeeeeeeeeeeeee.json')
  fs.writeFileSync(brokenFresh, '{"at":"不是时间"}')
  assert.equal(countInbox(dir), 5, '新、旧、边界、坏旧、坏新')

  assert.equal(cleanInbox(dir, { now }), 2, '删掉 25 小时前的和 mtime 30 小时前的坏文件')
  assert.ok(fs.existsSync(fresh.file))
  assert.ok(!fs.existsSync(old.file))
  assert.ok(fs.existsSync(edge.file), '刚好 24 小时不删')
  assert.ok(!fs.existsSync(broken))
  assert.ok(fs.existsSync(brokenFresh))
  assert.ok(fs.existsSync(path.join(dir, 'README.txt')), '别的文件不碰')
  assert.ok(fs.existsSync(path.join(dir, 'short.json')))
  assert.equal(countInbox(dir), 3)
  assert.equal(cleanInbox(dir, { now: Date.now() + 1000, maxAgeMs: 0 }), 3, 'maxAgeMs 可调')
  assert.equal(countInbox(dir), 0)
})

test('makeRateLimiter：窗口内 6 次，第 7 次拒；过了窗口再放', () => {
  assert.equal(SAY_RATE_LIMIT, 6)
  assert.equal(SAY_RATE_WINDOW_MS, 60_000)
  const rl = makeRateLimiter()
  const t0 = 1_000_000
  for (let i = 0; i < 6; i++) assert.equal(rl.hit(t0 + i * 1000), true, `第 ${i + 1} 次`)
  assert.equal(rl.hit(t0 + 6000), false)
  assert.equal(rl.hit(t0 + 59_999), false, '被拒的不计数，也不续窗口')
  assert.equal(rl.size, 6)
  assert.equal(rl.hit(t0 + 60_000), true, '第一条过期后放一个')
  assert.equal(rl.hit(t0 + 60_000), false)
  assert.equal(rl.hit(t0 + 61_000), true)
  const small = makeRateLimiter({ limit: 1, windowMs: 10 })
  assert.equal(small.hit(0), true)
  assert.equal(small.hit(9), false)
  assert.equal(small.hit(10), true)
})

test('isLoopbackHost：回环才过，Host 只是辅助栅栏', () => {
  for (const ok of ['127.0.0.1', '127.0.0.1:57544', 'localhost', 'LOCALHOST:3998', '[::1]', '[::1]:57544', ' 127.0.0.1:1 ']) assert.equal(isLoopbackHost(ok), true, ok)
  for (const bad of ['', undefined, null, '10.0.0.9:3998', '127.0.0.1.evil.com', 'localhost.evil', '[::2]', '192.168.1.5']) assert.equal(isLoopbackHost(bad), false, String(bad))
})

// ---------- 路由（假 ctx） ----------

/** 在临时目录里把插件 apply 一遍，返回 { routes, prompts, H } */
function mount(t, { prompt, session = { id: 'bili-whale', startedAt: 1 } } = {}) {
  const home = tmpdir(t)
  const H = { fish: path.join(home, 'desk-fish'), dsh: path.join(home, 'dsh'), bili: path.join(home, 'bili') }
  fs.mkdirSync(H.dsh, { recursive: true })
  if (session) fs.writeFileSync(path.join(H.dsh, 'whale-session.json'), JSON.stringify(session))
  const saved = { DESK_FISH_HOME: process.env.DESK_FISH_HOME, DSH_HOME: process.env.DSH_HOME, BILI_AI_HOME: process.env.BILI_AI_HOME }
  Object.assign(process.env, { DESK_FISH_HOME: H.fish, DSH_HOME: H.dsh, BILI_AI_HOME: H.bili })
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')))
  const routes = {}
  const prompts = []
  const ctx = {
    webServer: { register(spec) { routes[spec.path] = spec; return () => {} } },
    sessionController: {
      prompt: prompt || (async (req, signal) => {
        assert.ok(signal instanceof AbortSignal)
        prompts.push(req)
        return { ok: true }
      }),
    },
    connection: {},
    get(name) { return this[name] },
    effect() {},
  }
  plugin.apply(ctx)
  H.inbox = path.join(H.fish, 'inbox')
  H.key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  return { routes, prompts, H, logs }
}

/** 假请求/响应；返回 { status, body }（body 已 JSON.parse） */
async function call(routes, { method = 'GET', url, body, key, host = '127.0.0.1:57544' }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)])
  req.method = method
  req.url = url
  req.headers = { host, ...(key !== undefined ? { 'x-desk-fish-key': key } : {}) }
  const res = { headersSent: false, status: 0, chunks: [] }
  res.writeHead = (code, headers) => { res.status = code; res.headers = headers; res.headersSent = true }
  res.end = (s) => { if (s !== undefined) res.chunks.push(String(s)) }
  await routes[url.split('?')[0]].handler(req, res)
  const text = res.chunks.join('')
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers }
}
const say = (routes, key, text, extra = {}) => call(routes, { method: 'POST', url: '/desk-fish/say', body: JSON.stringify({ text }), key, ...extra })

test('/say：先写 inbox/<id>.json，投进会话的只有 id 和路径，响应带 id', async (t) => {
  const { routes, prompts, H } = mount(t)
  const r = await say(routes, H.key, '  啾啾，在房间里干嘛呢  ')
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.match(r.body.id, INBOX_ID_RE)
  assert.deepEqual(r.body, { ok: true, sessionId: 'bili-whale', id: r.body.id })

  const file = path.join(H.inbox, r.body.id + '.json')
  const letter = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(Object.keys(letter), ['id', 'at', 'text'])
  assert.equal(letter.id, r.body.id)
  assert.equal(letter.text, '啾啾，在房间里干嘛呢', '去首尾空白后的原话')
  assert.ok(Math.abs(Date.now() - Date.parse(letter.at)) < 10_000)

  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].sessionId, 'bili-whale')
  assert.equal(prompts[0].mode, 'queue', '和 bili-whale 一样排队开新回合，不带 mode 会走 followup 被拒')
  assert.equal(prompts[0].requestId, `desk-fish-${r.body.id}`)
  assert.deepEqual(prompts[0].content.map((c) => c.type), ['text'])
  const spoken = prompts[0].content[0].text
  assert.equal(spoken, sayMessage({ id: r.body.id, file }))
  assert.ok(spoken.includes('#' + r.body.id))
  assert.ok(spoken.includes(file), '要给完整路径')
  assert.ok(!spoken.includes('啾啾'), '原话不能进会话')
  assert.ok(!spoken.includes('干嘛'), '原话不能进会话')
})

test('/say：限速每 60 秒 6 次，第 7 次 429；400 的不计数；status/chat/plans 不限', async (t) => {
  const { routes, prompts, H } = mount(t)
  for (let i = 0; i < 3; i++) assert.equal((await say(routes, H.key, '')).status, 400, '空话 400 不计数')
  for (let i = 0; i < 6; i++) {
    const r = await say(routes, H.key, `第 ${i + 1} 句`)
    assert.equal(r.status, 200, `第 ${i + 1} 句：${JSON.stringify(r.body)}`)
  }
  const r7 = await say(routes, H.key, '第 7 句')
  assert.equal(r7.status, 429)
  assert.deepEqual(r7.body, { ok: false, error: '说太快了，等一下' })
  assert.equal(prompts.length, 6, '第 7 句没投进去')
  assert.equal(countInbox(H.inbox), 6, '第 7 句也没写文件')
  for (let i = 0; i < 10; i++) {
    for (const url of ['/desk-fish/status', '/desk-fish/chat', '/desk-fish/plans']) {
      assert.equal((await call(routes, { url, key: H.key })).status, 200, url)
    }
  }
})

test('/status：inbox.pending 是还没删的来信数；鱼删了就减', async (t) => {
  const { routes, H } = mount(t)
  let s = await call(routes, { url: '/desk-fish/status', key: H.key })
  assert.equal(s.status, 200)
  assert.deepEqual(s.body.inbox, { pending: 0 }, '目录还不存在也是 0')
  const a = await say(routes, H.key, '一')
  const b = await say(routes, H.key, '二')
  s = await call(routes, { url: '/desk-fish/status', key: H.key })
  assert.deepEqual(s.body.inbox, { pending: 2 })
  fs.unlinkSync(path.join(H.inbox, a.body.id + '.json'))
  s = await call(routes, { url: '/desk-fish/status', key: H.key })
  assert.deepEqual(s.body.inbox, { pending: 1 })
  assert.ok(fs.existsSync(path.join(H.inbox, b.body.id + '.json')))
  assert.equal(s.body.fish.sessionId, 'bili-whale')
})

test('启动时清掉 inbox 里超过 24 小时的来信，新的留着', async (t) => {
  const home = tmpdir(t)
  const inbox = path.join(home, 'desk-fish', 'inbox')
  const now = Date.now()
  const old = writeInbox(inbox, '旧', { now: now - 25 * HOUR })
  const fresh = writeInbox(inbox, '新', { now: now - 2 * HOUR })
  // mount 会用自己的临时目录；这里把 DESK_FISH_HOME 指到已经有旧信的目录
  const saved = process.env.DESK_FISH_HOME
  t.after(() => { if (saved === undefined) delete process.env.DESK_FISH_HOME; else process.env.DESK_FISH_HOME = saved })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  process.env.DESK_FISH_HOME = path.join(home, 'desk-fish')
  process.env.DSH_HOME = path.join(home, 'dsh')
  const routes = {}
  plugin.apply({ webServer: { register(spec) { routes[spec.path] = spec } }, sessionController: {}, connection: {}, effect() {} })
  assert.ok(!fs.existsSync(old.file), '旧的删了')
  assert.ok(fs.existsSync(fresh.file), '新的留着')
  assert.ok(logs.some((l) => l.includes('清掉 1 封超过 24 小时的来信')), logs.join('\n'))
  const key = fs.readFileSync(path.join(home, 'desk-fish', 'bridge.key'), 'utf8').trim()
  const s = await call(routes, { url: '/desk-fish/status', key })
  assert.deepEqual(s.body.inbox, { pending: 1 })
})

test('/say：投递同步失败 → 500 并删掉来信；没会话 → 503 不写文件；key/Host 不对先挡住', async (t) => {
  const { routes, H } = mount(t, { prompt: async () => { throw Object.assign(new Error('prompt rejected'), { data: { reason: 'Error: agent idle' } }) } })
  const r = await say(routes, H.key, '投不进去')
  assert.equal(r.status, 500)
  assert.match(r.body.error, /^投递失败：prompt rejected（Error: agent idle）/)
  assert.equal(countInbox(H.inbox), 0, '失败的来信不留着')

  assert.equal((await say(routes, 'wrong-key', 'x')).status, 401)
  assert.equal((await say(routes, H.key, 'x', { host: '10.0.0.9:57544' })).status, 403)
  assert.equal((await call(routes, { url: '/desk-fish/say', key: H.key })).status, 405)

  const noSession = mount(t, { session: null })
  const r2 = await say(noSession.routes, noSession.H.key, '鱼还没醒')
  assert.equal(r2.status, 503)
  assert.equal(countInbox(noSession.H.inbox), 0)
  assert.equal(noSession.prompts.length, 0)
})

test('/say：prompt 8 秒内不回 → pending: true 且带 id，来信留着等鱼读', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let release
  const { routes, H } = mount(t, { prompt: () => new Promise((r) => { release = r }) })
  const p = say(routes, H.key, '慢慢说')
  await new Promise((r) => setImmediate(r)) // 让 handler 跑到 Promise.race
  t.mock.timers.tick(8000)
  const r = await p
  assert.equal(r.status, 200)
  assert.equal(r.body.pending, true)
  assert.match(r.body.id, INBOX_ID_RE)
  assert.equal(countInbox(H.inbox), 1)
  release({ ok: true })
})
