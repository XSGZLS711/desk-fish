/**
 * 桥插件「远程重启 DSH」的测试：lib/restart.js 的纯函数和状态机（假时钟、假定时器）+ /desk-fish/restart 路由（假 DSH ctx，
 * DESK_FISH_RESTART_HELPER 指向 fixtures/fake-restart-helper.mjs 代替 PowerShell 小脚本）。
 * restart-dsh.ps1 本身只能在 Windows 用户桌面上验，见 docs/bridge-api.md「远程重启」。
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
const R = await import(path.join(LIB, 'restart.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default
const FAKE_HELPER = path.join(HERE, 'fixtures', 'fake-restart-helper.mjs')
const MIN = 60 * 1000

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-restart-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

function setEnv(t, vars) {
  const saved = {}
  for (const k of Object.keys(vars)) saved[k] = process.env[k]
  for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
}

const agent = (id, status = 'idle', { nextTurn = [], nextStep = [] } = {}) => ({ id, status, inbox: { nextTurn, nextStep } })
const jobsOf = (byAgent) => ({ list: (id) => byAgent[id ?? '*'] ?? [] })

// ───────── 什么时候算"空下来" ─────────

test('desktopBusy：和 Desktop Host 退出前的判断一样——running / 排队回合 / 排队步骤 / running|stopping 的 job', () => {
  const idle = { list: () => [agent('bili-whale'), agent('chat-1')] }
  assert.equal(R.desktopBusy(idle, jobsOf({})), false)
  assert.equal(R.desktopBusy({ list: () => [agent('a', 'running')] }, jobsOf({})), true)
  assert.equal(R.desktopBusy({ list: () => [agent('a', 'idle', { nextTurn: [{}] })] }, jobsOf({})), true)
  assert.equal(R.desktopBusy({ list: () => [agent('a', 'idle', { nextStep: [{}] })] }, jobsOf({})), true)
  assert.equal(R.desktopBusy(idle, jobsOf({ 'chat-1': [{ status: 'running' }] })), true, '某个会话的 job 在跑')
  assert.equal(R.desktopBusy(idle, jobsOf({ '*': [{ status: 'stopping' }] })), true, '不属于会话的 job 也算')
  assert.equal(R.desktopBusy(idle, jobsOf({ 'chat-1': [{ status: 'done' }, { status: 'failed' }] })), false)
  // 拿不到服务 / 接口不对 / 抛错 → null，交给会话文件判断
  assert.equal(R.desktopBusy(undefined, jobsOf({})), null)
  assert.equal(R.desktopBusy(idle, undefined), null)
  assert.equal(R.desktopBusy({}, {}), null)
  assert.equal(R.desktopBusy({ list() { throw new Error('boom') } }, jobsOf({})), null)
})

test('findSessionFile：sessions/<编码>/<sessionId>/session.v4.jsonl.zstd，取最新的；别的会话不算', (t) => {
  const dsh = tmpdir(t)
  const put = (rel, mtime) => {
    const f = path.join(dsh, 'sessions', rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, 'x')
    fs.utimesSync(f, mtime / 1000, mtime / 1000)
    return f
  }
  const t0 = Date.now() - 60 * MIN
  put('--C-Users-zhanshen-.dsh-whale-work--/bili-whale/session.v4.jsonl.zstd', t0)
  const newer = put('--D-other--/bili-whale/session.v4.jsonl.zstd', t0 + 10 * MIN)
  put('--C-Users-zhanshen-.dsh-whale-work--/bili-whale-2/session.v4.jsonl.zstd', t0 + 30 * MIN)
  put('--C-x--/bili-whale/other.jsonl', t0 + 40 * MIN)
  const r = R.findSessionFile(dsh, 'bili-whale')
  assert.equal(r.file, newer)
  assert.ok(Math.abs(r.mtimeMs - (t0 + 10 * MIN)) < 1000)
  assert.equal(R.findSessionFile(dsh, null), null)
  assert.equal(R.findSessionFile(dsh, 'nobody'), null)
  assert.equal(R.findSessionFile(path.join(dsh, 'missing'), 'bili-whale'), null)
})

test('freshInbox：只数 15 分钟内、文件名是合法 id 的来信', (t) => {
  const dir = tmpdir(t)
  const now = Date.now()
  const put = (name, ageMs) => {
    const f = path.join(dir, name)
    fs.writeFileSync(f, '{}')
    fs.utimesSync(f, (now - ageMs) / 1000, (now - ageMs) / 1000)
  }
  put('0123456789abcdef.json', 1 * MIN)
  put('fedcba9876543210.json', 14 * MIN)
  put('aaaaaaaaaaaaaaaa.json', 20 * MIN) // 太老：当她忘了，不拦
  put('not-an-id.json', 1 * MIN)
  put('0123456789abcdef.txt', 1 * MIN)
  assert.equal(R.freshInbox(dir, { now }), 2)
  assert.equal(R.freshInbox(path.join(dir, 'missing'), { now }), 0)
})

test('idleVerdict：任务优先；服务不可用时才看会话文件；还有来信也等', () => {
  const now = 1_000_000_000
  assert.deepEqual(R.idleVerdict({ busy: true, now }), { idle: false, reason: 'tasks' })
  assert.deepEqual(R.idleVerdict({ busy: false, sessionMtimeMs: now - 1000, now }), { idle: true, reason: null }, '服务说空就不看文件')
  assert.deepEqual(R.idleVerdict({ busy: null, sessionMtimeMs: now - 2 * MIN, now }), { idle: false, reason: 'session' })
  assert.deepEqual(R.idleVerdict({ busy: null, sessionMtimeMs: now - 3 * MIN, now }), { idle: true, reason: null })
  assert.deepEqual(R.idleVerdict({ busy: null, sessionMtimeMs: null, now }), { idle: true, reason: null }, '没有会话文件')
  assert.deepEqual(R.idleVerdict({ busy: false, inboxFresh: 1, now }), { idle: false, reason: 'inbox' })
})

// ───────── 起小脚本 ─────────

test('restartCommand：Windows 用 powershell -File restart-dsh.ps1；别的平台 null；测试钩子用 node 跑假脚本', () => {
  const base = { script: 'C:\\x\\restart-dsh.ps1', mainPid: 27060, exe: 'C:\\Programs\\DeepSeek Harness\\DeepSeek Harness.exe', log: 'C:\\Users\\z\\.desk-fish\\restart.log' }
  const win = R.restartCommand({ ...base, platform: 'win32', env: { SystemRoot: 'C:\\Windows' } })
  assert.equal(win.file, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
  assert.deepEqual(win.args, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', base.script, '-Detach',
    '-MainPid', '27060', '-Exe', base.exe, '-Log', base.log, '-GraceSec', '60'])
  assert.equal(R.restartCommand({ ...base, platform: 'darwin', env: {} }), null)
  assert.equal(R.restartCommand({ ...base, platform: 'linux', env: {} }), null)
  const hook = R.restartCommand({ ...base, platform: 'darwin', env: { DESK_FISH_RESTART_HELPER: '/tmp/fake.mjs' }, nodePath: '/usr/bin/node' })
  assert.deepEqual(hook, { file: '/usr/bin/node', args: ['/tmp/fake.mjs', '-MainPid', '27060', '-Exe', base.exe, '-Log', base.log, '-GraceSec', '60'] })
})

test('cleanEnv：去掉 Desktop Host 的 ELECTRON_* / NODE_OPTIONS / IPC 变量，别的原样', () => {
  const env = { PATH: '/bin', USERPROFILE: 'C:\\Users\\z', ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ATTACH_CONSOLE: '1', NODE_OPTIONS: '--x', NODE_CHANNEL_FD: '3', NODE_CHANNEL_SERIALIZATION_MODE: 'json', NODE_UNIQUE_ID: '1', NODE_PATH: '/n', DSH_HOME: 'C:\\d' }
  assert.deepEqual(R.cleanEnv(env), { PATH: '/bin', USERPROFILE: 'C:\\Users\\z', NODE_PATH: '/n', DSH_HOME: 'C:\\d' })
  assert.equal(env.ELECTRON_RUN_AS_NODE, '1', '不改原对象')
})

test('clampMaxWait：分钟 → 毫秒，1 分钟到 6 小时，默认 30 分钟', () => {
  assert.equal(R.clampMaxWait(undefined), 30 * MIN)
  assert.equal(R.clampMaxWait('x'), 30 * MIN)
  assert.equal(R.clampMaxWait(0), 30 * MIN)
  assert.equal(R.clampMaxWait(-5), 30 * MIN)
  assert.equal(R.clampMaxWait(0.2), 1 * MIN)
  assert.equal(R.clampMaxWait(10), 10 * MIN)
  assert.equal(R.clampMaxWait(10000), 360 * MIN)
})

test('readRestartLog：最后几行，去 BOM 和空行；文件不存在 → []', (t) => {
  const dir = tmpdir(t)
  const f = path.join(dir, 'restart.log')
  assert.deepEqual(R.readRestartLog(f), [])
  fs.writeFileSync(f, '\uFEFF' + Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\r\n') + '\r\n\r\n')
  assert.deepEqual(R.readRestartLog(f, { lines: 3 }), ['line 17', 'line 18', 'line 19'])
  assert.equal(R.readRestartLog(f).length, 12)
  assert.deepEqual(R.readRestartLog(f, { lines: 50, maxBytes: 20 }), ['line 18', 'line 19'], '正好切在行首：第一行完整，留着')
  assert.deepEqual(R.readRestartLog(f, { lines: 50, maxBytes: 17 }), ['line 19'], '切在行中间：半行丢掉')
})

// ───────── 状态机（假时钟） ─────────

function rig({ verdicts = [], launchError = null } = {}) {
  let t = Date.parse('2026-11-06T06:00:00Z')
  const timers = []
  const launches = []
  const queue = [...verdicts]
  let last = { idle: true, reason: null }
  const restarter = R.makeRestarter({
    check: () => {
      const v = queue.length ? queue.shift() : last
      last = v
      if (v instanceof Error) throw v
      return v
    },
    launch: () => { if (launchError) throw launchError; launches.push(t) },
    now: () => t,
    setTimer: (fn, ms) => { const h = { fn, at: t + ms }; timers.push(h); return h },
    clearTimer: (h) => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1) },
    pollMs: 15_000,
    bootAt: t - 5 * MIN,
  })
  const advance = (ms) => {
    const end = t + ms
    for (;;) {
      timers.sort((a, b) => a.at - b.at)
      const next = timers[0]
      if (!next || next.at > end) break
      timers.shift()
      t = next.at
      next.fn()
    }
    t = end
  }
  return { restarter, launches, timers, advance, now: () => t }
}
const IDLE = { idle: true, reason: null }
const BUSY = { idle: false, reason: 'tasks' }

test('状态机：一开始就空 → 15 秒后再确认一次 → 起小脚本', () => {
  const { restarter, launches, advance } = rig()
  assert.equal(restarter.snapshot().phase, 'idle')
  assert.equal(restarter.snapshot().bootAt, '2026-11-06T05:55:00.000Z')
  const r = restarter.request()
  assert.equal(r.accepted, true)
  assert.equal(r.state.phase, 'waiting')
  assert.equal(r.state.waitingFor, 'settling')
  assert.equal(launches.length, 0, '只空一次不动手')
  advance(15_000)
  assert.equal(launches.length, 1)
  const s = restarter.snapshot()
  assert.equal(s.phase, 'launched')
  assert.equal(s.launchedAt, '2026-11-06T06:00:15.000Z')
  assert.equal(s.waitingFor, null)
})

test('状态机：忙 → 等；空一下又忙 → 重新数；连续两次空才动手', () => {
  const { restarter, launches, advance } = rig({ verdicts: [BUSY, BUSY, IDLE, BUSY, IDLE, IDLE] })
  restarter.request()
  assert.equal(restarter.snapshot().waitingFor, 'tasks')
  advance(15_000); assert.equal(restarter.snapshot().waitingFor, 'tasks')
  advance(15_000); assert.equal(restarter.snapshot().waitingFor, 'settling')
  advance(15_000); assert.equal(restarter.snapshot().waitingFor, 'tasks', '回合之间的空档不算')
  advance(15_000); assert.equal(launches.length, 0)
  advance(15_000)
  assert.equal(launches.length, 1)
  assert.equal(restarter.snapshot().phase, 'launched')
})

test('状态机：force 马上动手；进行中再请求被拒；launched 3 分钟后才能再来', () => {
  const { restarter, launches, advance } = rig({ verdicts: [BUSY] })
  const r = restarter.request({ force: true })
  assert.equal(r.accepted, true)
  assert.equal(r.state.phase, 'launched', '忙也不等')
  assert.equal(launches.length, 1)
  assert.equal(restarter.request().accepted, false, 'DSH 应该已经在退了')
  advance(2 * MIN)
  assert.equal(restarter.request({ force: true }).accepted, false)
  advance(1 * MIN)
  const again = restarter.request({ force: true })
  assert.equal(again.accepted, true, '过了 3 分钟还活着：小脚本没成，允许再来')
  assert.equal(launches.length, 2)
})

test('状态机：一直忙 → 到 maxWait 放弃；取消；检查抛错当忙；launch 抛错 → failed 后可再来', () => {
  {
    const { restarter, launches, advance, timers } = rig({ verdicts: [BUSY] })
    restarter.request({ maxWaitMs: 1 * MIN })
    assert.equal(restarter.request().accepted, false, '还在等')
    advance(2 * MIN)
    const s = restarter.snapshot()
    assert.equal(s.phase, 'gave-up')
    assert.equal(s.waitingFor, 'tasks', '留着最后一次在等什么')
    assert.equal(launches.length, 0)
    assert.equal(timers.length, 0)
    assert.equal(restarter.request({ force: true }).state.phase, 'launched', '放弃后能再来')
  }
  {
    const { restarter, timers } = rig({ verdicts: [BUSY] })
    assert.equal(restarter.cancel(), false, '没在等，取消不了')
    restarter.request()
    assert.equal(timers.length, 1)
    assert.equal(restarter.cancel(), true)
    assert.equal(restarter.snapshot().phase, 'idle')
    assert.ok(restarter.snapshot().cancelledAt)
    assert.equal(timers.length, 0)
  }
  {
    const { restarter, launches, advance } = rig({ verdicts: [new Error('agents 挂了'), IDLE, IDLE] })
    restarter.request()
    assert.equal(restarter.snapshot().waitingFor, 'tasks')
    advance(30_000)
    assert.equal(launches.length, 1)
  }
  {
    const { restarter } = rig()
    assert.equal(restarter.fail('x'), false, '没起小脚本时 fail 不算数')
    restarter.request({ force: true })
    assert.equal(restarter.fail('小脚本启动器退出码 1'), true)
    assert.equal(restarter.snapshot().phase, 'failed')
    assert.equal(restarter.snapshot().error, '小脚本启动器退出码 1')
    assert.equal(restarter.request({ force: true }).accepted, true, 'failed 之后马上能再来，不用等 3 分钟')
  }
  {
    const { restarter } = rig({ launchError: new Error('spawn EPERM') })
    const r = restarter.request({ force: true })
    assert.equal(r.state.phase, 'failed')
    assert.equal(r.state.error, 'spawn EPERM')
    assert.equal(restarter.request({ force: true }).accepted, true)
  }
})

// ───────── 路由（假 ctx） ─────────

function mount(t, { agents, jobs, helper = true } = {}) {
  const home = tmpdir(t)
  const H = { fish: path.join(home, 'desk-fish'), dsh: path.join(home, 'dsh'), bili: path.join(home, 'bili'), record: path.join(home, 'helper-record.json') }
  fs.mkdirSync(H.dsh, { recursive: true })
  fs.writeFileSync(path.join(H.dsh, 'whale-session.json'), JSON.stringify({ id: 'bili-whale', startedAt: 1 }))
  setEnv(t, {
    DESK_FISH_HOME: H.fish, DSH_HOME: H.dsh, BILI_AI_HOME: H.bili,
    DESK_FISH_RESTART_HELPER: helper ? FAKE_HELPER : undefined,
    DESK_FISH_RESTART_RECORD: H.record,
    DESK_FISH_RESTART_KEEP: 'yes',
    ELECTRON_RUN_AS_NODE: '1', // Desktop Host 里就有它；不能漏给小脚本和新起的 DSH
  })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')))
  const routes = {}
  const disposers = []
  const ctx = {
    webServer: { register(spec) { routes[spec.path] = spec; return () => {} } },
    sessionController: { prompt: async () => ({ ok: true }) },
    connection: {},
    ...(agents ? { agents } : {}),
    ...(jobs ? { jobs } : {}),
    get(name) { return this[name] },
    effect(fn) { disposers.push(fn()) },
  }
  plugin.apply(ctx)
  t.after(() => { for (const d of disposers) d?.() })
  H.key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  return { routes, H, logs }
}

async function call(routes, { method = 'GET', url = '/desk-fish/restart', body, key, host = '127.0.0.1:57544' }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)])
  req.method = method
  req.url = url
  req.headers = { host, ...(key !== undefined ? { 'x-desk-fish-key': key } : {}) }
  const res = { headersSent: false, status: 0, chunks: [] }
  res.writeHead = (code, headers) => { res.status = code; res.headers = headers; res.headersSent = true }
  res.end = (s) => { if (s !== undefined) res.chunks.push(String(s)) }
  await routes[url.split('?')[0]].handler(req, res)
  const text = res.chunks.join('')
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

async function waitForFile(file, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error(`等不到 ${file}`)
}

test('/restart：要 key；GET 给进度、bootAt 和上一次的 restart.log', async (t) => {
  const { routes, H, logs } = mount(t)
  assert.ok(logs.some((l) => l.includes('/desk-fish/restart')), '挂载日志里有新路由')
  assert.equal((await call(routes, {})).status, 401)
  assert.equal((await call(routes, { method: 'POST', body: '{}' })).status, 401)
  assert.equal((await call(routes, { key: H.key, host: '10.0.0.9:57544' })).status, 403)

  fs.mkdirSync(H.fish, { recursive: true })
  fs.writeFileSync(path.join(H.fish, 'restart.log'), '2026-11-06 16:50:01 restart requested\r\n2026-11-06 16:50:09 exited cleanly in 6s\r\n2026-11-06 16:50:11 started DeepSeek Harness, pid 31337\r\n')
  const r = await call(routes, { key: H.key })
  assert.equal(r.status, 200)
  assert.equal(r.body.restart.phase, 'idle')
  assert.ok(Math.abs(Date.parse(r.body.restart.bootAt) - Date.now()) < 10_000, 'bootAt = 插件这次载入的时间')
  assert.deepEqual(r.body.lastLog.slice(-1), ['2026-11-06 16:50:11 started DeepSeek Harness, pid 31337'])
  assert.equal((await call(routes, { method: 'PUT', key: H.key })).status, 405)
  assert.equal((await call(routes, { method: 'POST', key: H.key, body: '{坏' })).status, 400)
})

test('/restart POST force：马上起小脚本，参数是 DSH 主进程 pid、exe、restart.log；ELECTRON_RUN_AS_NODE 不漏过去', async (t) => {
  const { routes, H } = mount(t, { agents: { list: () => [agent('bili-whale', 'running')] }, jobs: jobsOf({}) })
  const r = await call(routes, { method: 'POST', key: H.key, body: JSON.stringify({ force: true }) })
  assert.equal(r.status, 202, JSON.stringify(r.body))
  assert.equal(r.body.restart.phase, 'launched')
  assert.equal(r.body.restart.force, true)
  const rec = await waitForFile(H.record)
  assert.deepEqual(rec.argv, ['-MainPid', String(process.ppid), '-Exe', process.execPath, '-Log', path.join(H.fish, 'restart.log'), '-GraceSec', '60'])
  assert.equal(rec.electronRunAsNode, null, '带着它启动 DeepSeek Harness.exe 只会当 node 跑，不开窗口')
  assert.equal(rec.keep, 'yes', '别的环境变量照传')

  const again = await call(routes, { method: 'POST', key: H.key, body: '{}' })
  assert.equal(again.status, 409)
  assert.equal(again.body.restart.phase, 'launched')
})

test('/restart POST force：小脚本启动器退出码不是 0 → failed，带上原因', async (t) => {
  const { routes, H } = mount(t)
  setEnv(t, { DESK_FISH_RESTART_EXIT: '3' })
  const r = await call(routes, { method: 'POST', key: H.key, body: JSON.stringify({ force: true }) })
  assert.equal(r.status, 202)
  await waitForFile(H.record)
  let s
  for (let i = 0; i < 100; i++) {
    s = (await call(routes, { key: H.key })).body.restart
    if (s.phase === 'failed') break
    await new Promise((res) => setTimeout(res, 20))
  }
  assert.equal(s.phase, 'failed')
  assert.match(s.error, /退出码 3/)
})

test('/restart POST：DSH 有任务在跑就等着（waitingText 说明在等什么），DELETE 取消', async (t) => {
  const { routes, H } = mount(t, { agents: { list: () => [agent('chat-1', 'running')] }, jobs: jobsOf({}) })
  const r = await call(routes, { method: 'POST', key: H.key, body: JSON.stringify({ maxWaitMin: 5 }) })
  assert.equal(r.status, 202)
  assert.equal(r.body.restart.phase, 'waiting')
  assert.equal(r.body.restart.waitingFor, 'tasks')
  assert.equal(r.body.restart.waitingText, 'DSH 里有任务在跑')
  assert.equal(r.body.restart.maxWaitMs, 5 * MIN)
  assert.equal((await call(routes, { key: H.key })).body.restart.phase, 'waiting')
  const d = await call(routes, { method: 'DELETE', key: H.key })
  assert.equal(d.status, 200)
  assert.equal(d.body.cancelled, true)
  assert.equal(d.body.restart.phase, 'idle')
  assert.equal((await call(routes, { method: 'DELETE', key: H.key })).body.cancelled, false)
  assert.equal(fs.existsSync(H.record), false, '没起小脚本')
})

test('/restart POST：拿不到 agents/jobs 时看鱼的会话文件；还有新来信也等', async (t) => {
  const { routes, H } = mount(t)
  const f = path.join(H.dsh, 'sessions', '--C-whale-work--', 'bili-whale', 'session.v4.jsonl.zstd')
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, 'x') // 刚写过
  let r = await call(routes, { method: 'POST', key: H.key, body: '{}' })
  assert.equal(r.body.restart.waitingFor, 'session')
  await call(routes, { method: 'DELETE', key: H.key })

  const old = (Date.now() - 10 * MIN) / 1000
  fs.utimesSync(f, old, old)
  fs.mkdirSync(path.join(H.fish, 'inbox'), { recursive: true })
  fs.writeFileSync(path.join(H.fish, 'inbox', '0123456789abcdef.json'), '{}')
  r = await call(routes, { method: 'POST', key: H.key, body: '{}' })
  assert.equal(r.body.restart.waitingFor, 'inbox')
  await call(routes, { method: 'DELETE', key: H.key })

  fs.rmSync(path.join(H.fish, 'inbox', '0123456789abcdef.json'))
  r = await call(routes, { method: 'POST', key: H.key, body: '{}' })
  assert.equal(r.body.restart.waitingFor, 'settling', '都空了，再确认一次就动手')
  await call(routes, { method: 'DELETE', key: H.key })
})

test('/restart POST：ctx 取 agents 就抛错（没写进 inject 的服务）也不当成一直忙，退回看会话文件', async (t) => {
  const { H } = mount(t) // 只借它的临时目录和环境变量
  // 换一个会抛错的 ctx 重新 apply
  const routes2 = {}
  plugin.apply({
    webServer: { register(spec) { routes2[spec.path] = spec; return () => {} } },
    sessionController: {}, connection: {},
    get(name) { if (name === 'agents' || name === 'jobs') throw new Error(`property ${name} is not registered`); return this[name] },
    effect() {},
  })
  const r = await call(routes2, { method: 'POST', key: H.key, body: '{}' })
  assert.equal(r.status, 202)
  assert.equal(r.body.restart.waitingFor, 'settling', '没有会话文件、没有来信 → 空的，再确认一次')
  await call(routes2, { method: 'DELETE', key: H.key })
})

test('/restart POST：不是 Windows、也没设测试钩子 → 501', { skip: process.platform === 'win32' }, async (t) => {
  const { routes, H } = mount(t, { helper: false })
  const r = await call(routes, { method: 'POST', key: H.key, body: '{}' })
  assert.equal(r.status, 501)
  assert.match(r.body.error, /Windows/)
  assert.equal((await call(routes, { key: H.key })).body.restart.phase, 'idle')
})
