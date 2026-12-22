/**
 * 「她的生活」在挂件这边的测试：lib/life.mjs 的 normalizeLife 和 isAsleep；主进程每 60 秒拉 /desk-fish/life 并推给房间页，
 * 锁定状态时推 null；房间窗口开关时挂件的藏和显示。小屋收到作息以后怎么走见 room3d-preview.test.mjs。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeLife, isAsleep, sampleLife } from '../lib/life.mjs'
import { LIVE_TOOL_MS } from '../lib/room.mjs'
import { read, renderer, main } from './harness.mjs'

const NOW = Date.parse('2026-11-06T00:00:00.000Z') // 墙上时间随便取一个；sampleLife 的时间都相对它

test('normalizeLife：只认 ok:true；字段坏了降级；sampleLife 造的能直接用', () => {
  const raw = {
    ok: true, at: '2026-11-06T00:00:00.000Z',
    clock: { phase: 'day', wakeAt: '2026-11-05T21:00:00.000Z', bedAt: '2026-11-06T12:00:00.000Z', wakeText: '8:00', source: 'config' },
    activity: { kind: 'watch', since: '2026-11-05T23:50:35.274Z', detail: '  看张超人  ', source: 'log' },
    weather: { kind: 'rain', updatedAt: '2026-11-05T23:30:00.000Z', city: '悉尼' },
  }
  assert.deepEqual(normalizeLife(raw), {
    at: raw.at,
    clock: { phase: 'day', wakeAt: raw.clock.wakeAt, bedAt: raw.clock.bedAt },
    activity: { kind: 'watch', since: raw.activity.since, detail: '看张超人' },
    weather: { kind: 'rain', updatedAt: raw.weather.updatedAt },
  })
  for (const bad of [null, '<!doctype html>', [], {}, { ok: false }, { ok: 'true' }]) assert.equal(normalizeLife(bad), null, JSON.stringify(bad))
  const broken = normalizeLife({ ok: true, at: '不是时间', clock: { phase: 'nap' }, activity: { kind: 'dance', since: 1 }, weather: { kind: 'snow' } })
  assert.equal(broken.clock, null)
  assert.deepEqual(broken.activity, { kind: 'idle', since: null, detail: null })
  assert.deepEqual(broken.weather, { kind: 'unknown', updatedAt: null })
  assert.ok(Number.isFinite(Date.parse(broken.at)), 'at 坏了用现在')
  assert.deepEqual(normalizeLife({ ok: true }).activity, { kind: 'idle', since: null, detail: null })
  const s = sampleLife(NOW, { phase: 'morning', kind: 'post', weather: 'clear', wakeAgoMs: 1000, sinceAgoMs: 2000 })
  assert.equal(s.at, new Date(NOW).toISOString())
  assert.equal(s.clock.wakeAt, new Date(NOW - 1000).toISOString())
  assert.equal(s.activity.since, new Date(NOW - 2000).toISOString())
  assert.deepEqual(normalizeLife({ ...s, ok: true }), s, '房间页再规整一遍不变')
})

test('isAsleep：有作息听作息，没有才看状态；翻译、看东西、来信、开心、离线和她正在干活时都不算睡', () => {
  const night = sampleLife(NOW, { phase: 'sleep' }), day = sampleLife(NOW, { phase: 'day' })
  assert.equal(isAsleep(null, 'sleep', NOW), true)
  assert.equal(isAsleep(null, 'idle', NOW), false)
  assert.equal(isAsleep(night, 'idle', NOW), true)
  assert.equal(isAsleep(day, 'sleep', NOW), false, '桥的 sleep 也可能是白天发呆')
  for (const state of ['watch', 'translate', 'chat', 'happy', 'offline']) assert.equal(isAsleep(night, state, NOW), false, state)
  const at = new Date(NOW).toISOString()
  const live = (phase) => ({ ...night, live: { phase, tool: null, detail: null, since: at, at } })
  for (const phase of ['watching', 'drawing', 'researching', 'posting', 'replying']) assert.equal(isAsleep(live(phase), 'sleep', NOW), false, phase)
  for (const phase of ['idle', 'thinking']) assert.equal(isAsleep(live(phase), 'sleep', NOW), true, phase)
  assert.equal(isAsleep(live('drawing'), 'sleep', NOW + LIVE_TOOL_MS), true, '太久没动静就不算在干活')
})

// ───────── 主进程 ─────────

function mainForRoom(argv) {
  const ui = renderer()
  const app = main(ui, argv)
  app.run(`
    screen = {
      on() {},
      getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }],
      getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }),
      getDisplayMatching: () => ({ workArea: { x: 0, y: 25, width: 1280, height: 807 } }),
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    }
    tray = null
  `)
  return { ui, app }
}
const plain = (v) => JSON.parse(JSON.stringify(v))

test('main：pollLife 拉 /desk-fish/life（带 key）、规整后推给房间页；404 推 null 并说清楚；房间页 ready 时补推；托盘一句摘要', async () => {
  const { app } = mainForRoom()
  app.handlers['fish:open-room']()
  const room = app.windows[0]
  app.handlers['room:ready']({})
  assert.deepEqual(plain(room.sent.find(([ch]) => ch === 'fish:life')), ['fish:life', null], 'ready 时先推一次（还没有）')
  const body = { ok: true, at: '2026-11-06T00:00:00.000Z', clock: { phase: 'day', wakeAt: '2026-11-05T21:00:00.000Z', bedAt: '2026-11-06T12:00:00.000Z' }, activity: { kind: 'watch', since: '2026-11-05T23:55:00.000Z', detail: '看 BV1xx' }, weather: { kind: 'clear', updatedAt: '2026-11-05T23:30:00.000Z' } }
  app.run(`
    requests = []
    readBridgeKey = () => 'k3y'
    fetch = async (url, options) => { requests.push({ url, key: options.headers['X-Desk-Fish-Key'] }); return reply() }
    reply = () => ({ ok: true, status: 200, json: async () => (${JSON.stringify(body)}) })
  `)
  await app.run('pollLife()')
  assert.deepEqual(plain(app.run('requests')), [{ url: 'http://127.0.0.1:57544/desk-fish/life', key: 'k3y' }])
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:life', normalizeLife(body)])
  assert.ok(app.logs.some((s) => s === '[life] day · watch · clear'))
  assert.equal(app.run('lifeText()'), '白天 · 在看视频 · 晴')
  // 房间页重开：ready 时补推当前的
  app.handlers['room:ready']({})
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:life', normalizeLife(body)])
  // Windows 上还没重启 DSH：旧桥插件 404
  app.run("reply = () => ({ ok: false, status: 404, json: async () => ({}) })")
  await app.run('pollLife()')
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:life', null])
  assert.ok(app.logs.some((s) => s.includes('[life] 拿不到：HTTP 404') && s.includes('重启 DSH')))
  assert.equal(app.run('lifeText()'), null)
  const before = app.logs.length
  await app.run('pollLife()')
  assert.ok(!app.logs.slice(before).some((s) => s.includes('拿不到')), '同一个错误只说一次')
  // DSH 把不认识的路径当网页回 200
  app.run("reply = () => ({ ok: true, status: 200, json: async () => { throw new Error('不是 JSON') } })")
  await app.run('pollLife()')
  assert.ok(app.logs.some((s) => s.includes('响应不是 life 格式')))
  app.run("fetch = async () => { throw Object.assign(new Error('x'), { cause: { code: 'ECONNREFUSED' } }) }")
  await app.run('pollLife()')
  assert.ok(app.logs.some((s) => s.includes('[life] 拿不到：连不上 127.0.0.1:57544')))
})

test('main：life 跟状态一起轮询（60 秒），smoke / capture 时不拉', () => {
  const { app } = mainForRoom()
  app.run(`
    intervals = []
    setInterval = (fn, ms) => { intervals.push(ms); return intervals.length }
    pollLife = async () => {}
    pollGrowth = async () => {}
    poll = async () => {}
    rendererReady = true
    startPolling()
  `)
  assert.deepEqual(plain(app.run('intervals')), [5000, 60000, 300000], '状态 5 秒、life 60 秒、养成 5 分钟')
  app.run('startPolling(); startLifePolling(); startGrowthPolling()')
  assert.equal(app.run('intervals.length'), 3, '只起一次')
  for (const flag of ['--smoke', '--capture=/tmp/x']) {
    const { app: other } = mainForRoom(['electron', '.', flag])
    other.run('setInterval = () => 1; lifeTimer = null; startLifePolling()')
    assert.equal(other.run('lifeTimer'), null, flag)
  }
  assert.match(read('preload.cjs'), /onLife: \(cb\) => on\('fish:life', cb\)/)
})

test('main：调试菜单锁定状态时房间也只跟状态走（fish:life 推 null），恢复自动再把作息推回去', async () => {
  const { app } = mainForRoom()
  app.handlers['fish:open-room']()
  const room = app.windows[0]
  app.handlers['room:ready']({})
  const body = { ok: true, at: '2026-11-06T00:00:00.000Z', clock: { phase: 'day', wakeAt: '2026-11-05T21:00:00.000Z', bedAt: '2026-11-06T12:00:00.000Z' }, activity: { kind: 'watch', since: '2026-11-05T23:55:00.000Z', detail: '看 BV1xx' }, weather: { kind: 'clear', updatedAt: '2026-11-05T23:30:00.000Z' } }
  app.run(`readBridgeKey = () => 'k3y'; fetch = async () => ({ ok: true, status: 200, json: async () => (${JSON.stringify(body)}) })`)
  await app.run('pollLife()')
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:life', normalizeLife(body)], '平时推作息')
  app.run("setDebugState('sleep')")
  const afterLock = room.sent.slice(-2)
  assert.deepEqual(plain(afterLock[0]).slice(0, 1).concat([afterLock[0][1].state]), ['fish:state', 'sleep'], '先推锁定的状态')
  assert.deepEqual(plain(afterLock[1]), ['fish:life', null], '再推 null：房间不跟作息，照状态去睡')
  await app.run('pollLife()')
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:life', null], '锁定期间每分钟拉到的作息也不推给房间')
  app.run('setDebugState(null)')
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:life', normalizeLife(body)], '恢复自动：作息推回去')
  assert.equal(room.sent.at(-2)[1].state, 'offline', '状态也回到轮询结果（测试里没轮询过 = offline）')
})

test('main：房间窗口显示时挂件藏起来、藏起房间再放回来；用户自己藏的不动、自己叫回来的不重复显示；--capture 不动挂件', () => {
  const { app } = mainForRoom()
  app.run('win = new BrowserWindow({}); win.visible = true')
  app.handlers['fish:open-room']()
  const room = app.windows[1]
  const widget = () => app.run('win.visible')
  room.emit('show')
  assert.equal(widget(), false, '房间出来了，挂件藏起来')
  room.emit('hide')
  assert.equal(widget(), true, '房间藏起来（关闭就是藏），挂件回来')
  // 用户先自己藏了挂件：开关房间都不碰它
  app.run('toggleWindow()')
  assert.equal(widget(), false)
  room.emit('show')
  room.emit('hide')
  assert.equal(widget(), false, '用户藏的，关房间也不叫出来')
  // 房间开着时用户点「显示啾啾」：关房间不会再显示一次（已经显示着）
  room.emit('show')
  app.run('win.visible = true; toggleWindow()') // 先让它显示着再 toggle → 藏；再 toggle → 显示（模拟用户叫回来）
  app.run('toggleWindow()')
  assert.equal(widget(), true)
  room.emit('hide')
  assert.equal(widget(), true)
  // 房间窗口真的关掉（退出）也算藏
  room.emit('show')
  assert.equal(widget(), false)
  room.emit('closed')
  assert.equal(widget(), true)
  // --capture：自动截图，不藏挂件
  const cap = mainForRoom(['electron', '.', '--capture=/tmp/x'])
  cap.app.run('win = new BrowserWindow({}); win.visible = true')
  cap.app.handlers['fish:open-room']()
  cap.app.windows[1].emit('show')
  assert.equal(cap.app.run('win.visible'), true)
})
