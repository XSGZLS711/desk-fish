/**
 * 桥插件「claude-task 通知」（notices/）的测试：
 * - lib/notices.js 的纯函数和投递员：noticeMessage / listNotices / cleanNotices / makeNoticeCourier
 * - lib/index.js：假 ctx 的 effect 真的执行，看通知被投进鱼的会话；/status 带 notices.pending 和 jobs
 * 全部放在临时目录里，不碰家目录。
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
const { noticeMessage, listNotices, countNotices, cleanNotices, makeNoticeCourier, NOTICE_ID_RE, NOTICE_MAX_AGE_MS } = await import(path.join(LIB, 'notices.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-notices-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}
function put(dir, id, body = {}, mtime) {
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, id + '.json')
  fs.writeFileSync(file, JSON.stringify({ id, plan: id.replace(/-(research|deploy)$/, ''), kind: 'deploy', ok: true, at: new Date().toISOString(), text: '好了', ...body }))
  if (mtime) fs.utimesSync(file, mtime / 1000, mtime / 1000)
  return file
}

test('noticeMessage：只有 id 和路径，指向 persona 那一节，没有通知内容', () => {
  const msg = noticeMessage({ id: '20261108-a1b2-deploy', file: 'C:\\Users\\x\\.desk-fish\\notices\\20261108-a1b2-deploy.json' })
  assert.equal(msg, '（claude-task 通知 #20261108-a1b2-deploy：请先用现有的读文件办法读取 C:\\Users\\x\\.desk-fish\\notices\\20261108-a1b2-deploy.json，核对后按 persona 里「claude-task 做完时」那节处理，处理完删掉这个文件。）')
  assert.ok(NOTICE_ID_RE.test('20261108-a1b2-research'))
  for (const bad of ['20261108-a1b2', '../x-deploy', '20261108-a1b2-install', 'a b-deploy']) assert.equal(NOTICE_ID_RE.test(bad), false, bad)
})

test('listNotices：只认 <方案号>-<research|deploy>.json、内容 id 对得上的，旧的在前；.tmp、坏 JSON、冒名的都跳过', (t) => {
  const dir = path.join(tmpdir(t), 'notices')
  assert.deepEqual(listNotices(dir), [], '目录不存在当空')
  const t0 = Date.parse('2026-11-08T10:00:00Z')
  put(dir, '20261108-bbbb-deploy', {}, t0 + 2000)
  put(dir, '20261108-aaaa-research', {}, t0 + 1000)
  fs.writeFileSync(path.join(dir, '20261108-cccc-deploy.json.tmp'), '{}')
  fs.writeFileSync(path.join(dir, '20261108-dddd-deploy.json'), '不是 JSON')
  fs.writeFileSync(path.join(dir, '20261108-eeee-deploy.json'), JSON.stringify({ id: '别的-deploy' }))
  fs.writeFileSync(path.join(dir, 'readme.json'), JSON.stringify({ id: 'readme' }))
  fs.mkdirSync(path.join(dir, '20261108-ffff-deploy.json'))
  assert.deepEqual(listNotices(dir).map((n) => n.id), ['20261108-aaaa-research', '20261108-bbbb-deploy'])
  assert.equal(countNotices(dir), 2)
  assert.equal(listNotices(dir)[0].file, path.join(dir, '20261108-aaaa-research.json'))
})

test('cleanNotices：超过 3 天的删掉（按文件里的 at，没有 at 看 mtime）', (t) => {
  const dir = path.join(tmpdir(t), 'notices')
  const now = Date.parse('2026-11-08T10:00:00Z')
  put(dir, '20261101-old1-deploy', { at: new Date(now - NOTICE_MAX_AGE_MS - 1000).toISOString() })
  put(dir, '20261107-new1-deploy', { at: new Date(now - 1000).toISOString() })
  put(dir, '20261101-old2-research', { at: null }, now - NOTICE_MAX_AGE_MS - 5000)
  assert.equal(cleanNotices(dir, { now }), 2)
  assert.deepEqual(listNotices(dir).map((n) => n.id), ['20261107-new1-deploy'])
})

test('投递员：一次投一封；投过的不再投，文件被重写了再投；投递失败下次重试；鱼的会话没建立就先不投', async (t) => {
  const dir = path.join(tmpdir(t), 'notices')
  const t0 = Date.now() - 60_000
  put(dir, '20261108-aaaa-research', {}, t0)
  put(dir, '20261108-bbbb-deploy', {}, t0 + 1000)
  const got = []
  let fail = false
  let sid = null
  const logs = []
  const courier = makeNoticeCourier({
    dir, sessionId: () => sid, log: (m) => logs.push(m),
    deliver: async (s, n) => { if (fail) throw new Error('agent busy'); got.push([s, n.id]) },
  })
  assert.equal(await courier.tick(), null, '没有会话不投')
  sid = 'bili-whale'
  assert.equal(await courier.tick(), '20261108-aaaa-research')
  assert.equal(await courier.tick(), '20261108-bbbb-deploy')
  assert.equal(await courier.tick(), null, '都投过了')
  assert.deepEqual(got, [['bili-whale', '20261108-aaaa-research'], ['bili-whale', '20261108-bbbb-deploy']])

  put(dir, '20261108-bbbb-deploy', { text: '重新部署好了' }, t0 + 5000)
  fail = true
  assert.equal(await courier.tick(), null)
  assert.ok(logs.some((l) => l.includes('#20261108-bbbb-deploy 投递失败，下次再试：agent busy')))
  fail = false
  assert.equal(await courier.tick(), '20261108-bbbb-deploy', '失败的下次重试；重写过的文件再投一次')
  fs.unlinkSync(path.join(dir, '20261108-aaaa-research.json'))
  assert.equal(await courier.tick(), null)
})

// ---------- 插件：effect 真的跑起来 ----------
function mount(t, { session = { id: 'bili-whale', startedAt: 1 }, prompt } = {}) {
  const home = tmpdir(t)
  const H = { fish: path.join(home, 'desk-fish'), dsh: path.join(home, 'dsh'), bili: path.join(home, 'bili') }
  fs.mkdirSync(H.dsh, { recursive: true })
  if (session) fs.writeFileSync(path.join(H.dsh, 'whale-session.json'), JSON.stringify(session))
  H.notices = path.join(H.fish, 'notices')
  H.plans = path.join(H.fish, 'plans')
  const saved = { DESK_FISH_HOME: process.env.DESK_FISH_HOME, DSH_HOME: process.env.DSH_HOME, BILI_AI_HOME: process.env.BILI_AI_HOME }
  Object.assign(process.env, { DESK_FISH_HOME: H.fish, DSH_HOME: H.dsh, BILI_AI_HOME: H.bili })
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')))
  const routes = {}
  const prompts = []
  const cleanups = []
  t.after(() => { for (const c of cleanups) { try { typeof c === 'function' && c() } catch {} } })
  const ctx = {
    webServer: { register(spec) { routes[spec.path] = spec; return () => {} } },
    sessionController: { prompt: prompt || (async (req) => { prompts.push(req); return { ok: true } }) },
    connection: {},
    get(name) { return this[name] },
    effect(fn) { cleanups.push(fn()) },
  }
  return { ctx, routes, prompts, H, logs, apply: () => plugin.apply(ctx) }
}
async function waitFor(fn, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (fn()) return true; await new Promise((r) => setTimeout(r, 20)) }
  return false
}
async function getStatus(routes, H) {
  const key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  const req = Readable.from([])
  req.method = 'GET'; req.url = '/desk-fish/status'; req.headers = { host: '127.0.0.1:57544', 'x-desk-fish-key': key }
  const res = { chunks: [], headersSent: false }
  res.writeHead = (code) => { res.status = code; res.headersSent = true }
  res.end = (s) => { if (s !== undefined) res.chunks.push(String(s)) }
  await routes['/desk-fish/status'].handler(req, res)
  return { status: res.status, body: JSON.parse(res.chunks.join('')) }
}

test('插件：启动就把 notices/ 里的通知投进鱼的会话（mode queue、只给 id 和路径），清掉过期的；status 带 notices 和进行中的方案', async (t) => {
  const m = mount(t)
  const file = put(m.H.notices, '20261108-a1b2-deploy', { text: 'fake-app 部署好了' })
  put(m.H.notices, '20261101-old0-deploy', { at: '2026-11-01T00:00:00.000Z' })
  fs.mkdirSync(m.H.plans, { recursive: true })
  for (const [id, status] of [['20261108-a1b2', 'deploying'], ['20261108-c3d4', 'pending'], ['20261108-e5f6', 'researching'], ['20261107-0000', 'deployed']]) {
    fs.writeFileSync(path.join(m.H.plans, id + '.json'), JSON.stringify({ id, status, created_at: `2026-11-08T0${id.at(-1)}:00:00.000Z`, brief: '部署一下', projects: [] }))
  }
  m.apply()
  assert.ok(await waitFor(() => m.prompts.length === 1), '启动时就投一次')
  const p = m.prompts[0]
  assert.equal(p.sessionId, 'bili-whale')
  assert.equal(p.mode, 'queue')
  assert.match(p.requestId, /^desk-fish-notice-20261108-a1b2-deploy-\d+$/)
  assert.equal(p.content[0].text, noticeMessage({ id: '20261108-a1b2-deploy', file }))
  assert.ok(!p.content[0].text.includes('部署好了'), '通知内容不进会话，鱼自己去读')
  assert.ok(!fs.existsSync(path.join(m.H.notices, '20261101-old0-deploy.json')), '过期的启动时删掉')
  assert.ok(m.logs.some((l) => l.includes('清掉 1 条超过 3 天没人处理的 claude-task 通知')))

  const s = await getStatus(m.routes, m.H)
  assert.equal(s.status, 200)
  assert.deepEqual(s.body.notices, { pending: 1 }, '鱼还没删文件，就还算待处理')
  assert.deepEqual(s.body.plans.map((x) => x.id), ['20261108-c3d4'])
  assert.deepEqual(s.body.jobs.map((x) => [x.id, x.status]).sort(), [['20261108-a1b2', 'deploying'], ['20261108-e5f6', 'researching']])
})

test('插件：投递报错就留着文件，下次再试；会话没建立不投', async (t) => {
  let calls = 0
  const m = mount(t, { prompt: async () => { calls++; throw new Error('prompt rejected') } })
  put(m.H.notices, '20261108-a1b2-research')
  m.apply()
  assert.ok(await waitFor(() => calls === 1))
  assert.ok(await waitFor(() => m.logs.some((l) => l.includes('#20261108-a1b2-research 投递失败，下次再试：prompt rejected'))))
  assert.ok(fs.existsSync(path.join(m.H.notices, '20261108-a1b2-research.json')))

  const n = mount(t, { session: null })
  put(n.H.notices, '20261108-a1b2-research')
  n.apply()
  await new Promise((r) => setTimeout(r, 100))
  assert.equal(n.prompts.length, 0)
})
