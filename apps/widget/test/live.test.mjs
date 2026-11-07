/**
 * 「她此刻在干什么」（桥插件 status 的 fish.live）在挂件这边的测试：
 * - scene.mjs：normalizeLife 留住 live、lifeTarget 按 live 去书桌 / 拿手机、lifeWakeAt 到 live 过期再看一次
 * - 房间页：收到带 live 的 fish:life 以后往哪走
 * - 主进程：poll() 拿到带 live 的 status → 表情、气泡（同一句不重复）、开始回话接上看手机、live 并进 fish:life 推给房间页、托盘一句
 * 旧桥插件没有 live 时的样子由 life.test.mjs、animation.test.mjs 原来那些用例守着。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { FADE_MS, normalizeLife, lifeTarget, lifeWakeAt, lifeAmbience, sampleLife, LIVE_DESK_PHASES } from '../room/lib/scene.mjs'
import { LIVE_FRESH_MS, LIVE_TOOL_MS } from '../lib/room.mjs'
import { mapStatus, extractNote, statusLive } from '../lib/state.mjs'
import { renderer, main, roomRenderer } from './harness.mjs'

const NOW = Date.parse('2026-11-07T06:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()
const live = (phase, { agoMs = 10_000, detail = null, tool = null, now = NOW } = {}) => ({ phase, tool, detail, since: iso(now - agoMs), at: iso(now - agoMs) })
/** life（normalizeLife 之后的）+ live */
const lifeWith = (liveValue, options = {}, now = NOW) => normalizeLife({ ...sampleLife(now, { phase: 'day', kind: 'idle', ...options }), ok: true, live: liveValue })

// ───────── scene.mjs ─────────

test('normalizeLife：合法的 live 留下（规整过），没有 / 不合法就不带 live 键；再规整一遍不变', () => {
  const l = lifeWith({ ...live('watching', { detail: '  在看 BV1o1xC6DEAa ' }), extra: 1 })
  assert.deepEqual(l.live, { phase: 'watching', tool: null, detail: '在看 BV1o1xC6DEAa', since: iso(NOW - 10_000), at: iso(NOW - 10_000) })
  assert.deepEqual(normalizeLife({ ...l, ok: true }), l)
  for (const bad of [undefined, null, { phase: 'dancing', at: iso(NOW) }, { phase: 'watching' }]) {
    assert.ok(!('live' in lifeWith(bad)), JSON.stringify(bad))
  }
})

test('lifeTarget：看视频 / 画图 / 调研 / 发东西 → 书桌，回话 → 拿手机；她在干活就不按作息睡；过期、idle、别的阶段交回原来的规则', () => {
  assert.deepEqual([...LIVE_DESK_PHASES], ['watching', 'drawing', 'researching', 'posting'])
  const at = (l, state = 'idle', options = {}) => lifeTarget(lifeWith(l, options), state, { now: NOW })
  for (const phase of LIVE_DESK_PHASES) {
    assert.equal(at(live(phase)), 'desk', phase)
    assert.equal(at(live(phase), 'sleep', { phase: 'sleep' }), 'desk', `${phase}：作息是睡觉也去书桌`)
  }
  assert.equal(at(live('replying')), 'phone')
  assert.equal(at(live('replying'), 'idle', { phase: 'sleep' }), 'phone', '半夜回老大的话：拿手机')
  assert.equal(at(live('replying'), 'watch'), 'desk', '短期状态 watch 还是先管')
  assert.equal(at(live('watching'), 'chat'), 'phone', '看手机等回复先管')
  assert.equal(at(live('watching'), 'happy'), null)
  assert.equal(at(live('watching'), 'translate'), 'desk')
  // 交回原来的规则
  assert.equal(at(live('idle'), 'idle', { phase: 'sleep' }), 'sleep')
  assert.equal(at(live('thinking'), 'idle', { phase: 'sleep' }), 'sleep', 'thinking 由挂件状态 watch 管，不在这里')
  assert.equal(at(live('watching', { agoMs: LIVE_TOOL_MS }), 'idle', { phase: 'sleep' }), 'sleep', '过期了')
  assert.equal(at(live('waiting'), 'idle', { kind: 'watch' }), 'phone', '等你：照原来的「在做什么」（看视频 → 趴床玩手机）')
  assert.equal(lifeTarget(null, 'idle', { now: NOW }), null, '没有 life 不管（挂件状态管）')
})

test('lifeWakeAt：按 live 定的目的地，到 live 过期时再看一次；lifeAmbience：她在干活就开灯', () => {
  const l = lifeWith(live('drawing'), { phase: 'sleep' })
  assert.equal(lifeWakeAt(l, 'idle', { now: NOW }), NOW - 10_000 + LIVE_TOOL_MS)
  assert.equal(lifeWakeAt(lifeWith(live('error')), 'idle', { now: NOW }), lifeWakeAt(lifeWith(null), 'idle', { now: NOW }), '不管目的地的阶段：照旧（发呆换地方）')
  assert.equal(lifeWakeAt(l, 'watch', { now: NOW }), null)
  assert.deepEqual(lifeAmbience(l, 'idle', { now: NOW }).asleep, false)
  assert.deepEqual(lifeAmbience(lifeWith(live('drawing', { agoMs: LIVE_TOOL_MS + 1 }), { phase: 'sleep' }), 'idle', { now: NOW }).asleep, true)
  assert.ok(LIVE_FRESH_MS < LIVE_TOOL_MS)
})

// ───────── 房间页 ─────────

async function roomWithLife() {
  let lifeCb = null
  const ui = roomRenderer({ fish: { onLife: (cb) => { lifeCb = cb } } })
  await new Promise((resolve) => setTimeout(resolve, 5))
  ui.life = (value) => lifeCb(value)
  return ui
}

test('房间页：收到带 live 的 life——画图去书桌、回话拿手机；live 过期回到作息', async () => {
  const ui = await roomWithLife()
  const wall = Date.now()
  ui.life({ ...sampleLife(wall, { phase: 'sleep' }), live: live('drawing', { now: wall, detail: '在画：鱼' }) })
  assert.equal(ui.demo().behavior().destination, 'desk')
  assert.ok(!ui.stage.classList.contains('sleep'), '在画图：开着灯')
  ui.life({ ...sampleLife(wall, { phase: 'sleep' }), live: live('replying', { now: wall }) })
  assert.equal(ui.demo().behavior().destination, 'phone')
  ui.time.advance(LIVE_TOOL_MS)
  assert.equal(ui.demo().behavior().destination, 'sleep', '30 分钟没动静：lifeWakeAt 叫醒，回到作息睡觉')
  ui.time.advance(FADE_MS)
})

// ───────── 主进程 ─────────

/** 跑真实的 main.mjs，fetch 换成按 url 回包；state.mjs 的函数 harness 没带，这里补上。 */
function mainWithStatus() {
  const ui = renderer()
  const app = main(ui)
  Object.assign(app.run('globalThis'), { mapStatus, extractNote, statusLive })
  app.run(`
    readBridgeKey = () => 'k3y'
    replies = {}
    fetch = async (url) => { const body = replies[url.split('/desk-fish/')[1]]; return { ok: true, status: 200, json: async () => body } }
  `)
  const sent = []
  const dispatch = ui.send
  app.run('win').webContents.send = (channel, payload) => { sent.push([channel, payload]); dispatch(channel, payload) }
  app.run('win').isVisible = () => true
  const reply = (route, body) => { app.run('replies')[route] = JSON.parse(JSON.stringify(body)) }
  return { ui, app, sent, reply, of: (ch) => sent.filter(([c]) => c === ch).map(([, p]) => p) }
}
function statusBody({ phase = null, detail = null, tool = null, agoMs = 10_000, state = 'awake', note = null, chat = null } = {}) {
  const at = Date.now()
  return {
    ok: true, at: iso(at),
    fish: { name: '啾啾', state, lastLog: note ? { at: iso(at - 3600_000), kind: 'night', note } : null, night: null, sessionId: 'bili-whale', ...(phase ? { live: { phase, tool, detail, since: iso(at - agoMs), at: iso(at - agoMs) } } : {}) },
    chat: chat ?? { lastIncomingAt: null, latest: null },
    plans: [], inbox: { pending: 0 }, dsh: { port: 57544 },
  }
}
const plain = (v) => JSON.parse(JSON.stringify(v))

test('main：live 新鲜时按它选表情、弹 detail；同一句不重复弹；她在干活时日志的 note 先不弹，忙完再弹', async () => {
  const { ui, app, reply, of } = mainWithStatus()
  reply('status', statusBody({ phase: 'watching', tool: 'bili.mjs debrief', detail: '在看 BV1o1xC6DEAa', state: 'sleep', note: '收工：看了 MC 建筑' }))
  await app.run('poll()')
  assert.equal(ui.body.dataset.state, 'watch', '旧状态说睡觉，live 说在看视频')
  assert.deepEqual(of('fish:bubble').map((b) => b.text), ['在看 BV1o1xC6DEAa'])
  assert.ok(app.logs.some((s) => s.startsWith('[poll] state=watch live=watching')))
  await app.run('poll()')
  assert.equal(of('fish:bubble').length, 1, '同一句不再弹')
  reply('status', statusBody({ phase: 'thinking', state: 'sleep', note: '收工：看了 MC 建筑' }))
  await app.run('poll()')
  assert.equal(of('fish:bubble').length, 1, '在想：不弹')
  reply('status', statusBody({ phase: 'watching', detail: '在看 BV1o1xC6DEAa', state: 'sleep', note: '收工：看了 MC 建筑' }))
  await app.run('poll()')
  assert.equal(of('fish:bubble').length, 1, '10 分钟内又看同一条：不再弹')
  reply('status', statusBody({ phase: 'drawing', detail: '在画：趴在书桌上睡着', state: 'sleep', note: '收工：看了 MC 建筑' }))
  await app.run('poll()')
  assert.deepEqual(of('fish:bubble').map((b) => b.text).at(-1), '在画：趴在书桌上睡着')
  // 回合结束：走旧逻辑，note 这才弹
  reply('status', statusBody({ phase: 'idle', state: 'sleep', note: '收工：看了 MC 建筑' }))
  await app.run('poll()')
  assert.equal(ui.body.dataset.state, 'sleep')
  assert.equal(of('fish:bubble').map((b) => b.text).at(-1), '收工：看了 MC 建筑')
  // 旧桥插件：没有 live，一切照旧
  reply('status', statusBody({ state: 'busy', note: '收工：看了 MC 建筑' }))
  await app.run('poll()')
  assert.equal(ui.body.dataset.state, 'watch')
  assert.equal(of('fish:bubble').length, 3)
})

test('main：她开始回话（replying）就接上看手机，一次回话只接一次；回复照旧从 chat.latest 来', async () => {
  const { ui, app, reply, of } = mainWithStatus()
  reply('status', statusBody())
  await app.run('poll()') // 第一次只记下 chat
  reply('status', statusBody({ phase: 'replying', tool: 'edit', detail: '在写回复' }))
  await app.run('poll()')
  assert.equal(of('fish:chat-incoming').length, 1)
  assert.ok(ui.body.classList.contains('reading'), '挂件在看手机')
  await app.run('poll()')
  assert.equal(of('fish:chat-incoming').length, 1, '同一次回话不再接')
  const latest = { at: iso(Date.now()), channel: '挂件', bv: null, owner: '在干嘛', fish: '在给老大写回信呀' }
  reply('status', statusBody({ phase: 'thinking', chat: { lastIncomingAt: null, latest } }))
  await app.run('poll()')
  assert.equal(of('fish:chat-reply').length, 1)
  assert.equal(ui.text.textContent, '在给老大写回信呀')
  assert.ok(!ui.body.classList.contains('reading'))
  assert.equal(of('fish:bubble').length, 0, '回话不弹 live 的气泡')
})

test('main：B 站私信已经在演看手机时，回话不重复接；看手机时 live 的气泡先不弹', async () => {
  const { app, reply, of } = mainWithStatus()
  reply('status', statusBody())
  await app.run('poll()')
  reply('status', statusBody({ chat: { lastIncomingAt: iso(Date.now()), latest: null } }))
  await app.run('poll()')
  assert.equal(of('fish:chat-incoming').length, 1, '私信到了：看手机')
  reply('status', statusBody({ phase: 'replying', detail: '在写回复' }))
  await app.run('poll()')
  assert.equal(of('fish:chat-incoming').length, 1, '已经在看了，不再接')
  reply('status', statusBody({ phase: 'posting', detail: '在给老大发私信' }))
  await app.run('poll()')
  assert.equal(of('fish:bubble').length, 0, '看手机时不插 live 的气泡')
})

test('main：live 并进 fish:life 推给房间页（at 换成 status 的 at），变了才推；没有 life 不单推；托盘多一句「现在：…」', async () => {
  const { app, reply } = mainWithStatus()
  app.run(`
    screen = {
      on() {},
      getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }],
      getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }),
    }
  `)
  app.handlers['fish:open-room']()
  const room = app.windows[0]
  app.handlers['room:ready']({}, { hasScene: true })
  const roomLife = () => room.sent.filter(([c]) => c === 'fish:life').map(([, p]) => plain(p))
  reply('status', statusBody({ phase: 'drawing', detail: '在画：鱼' }))
  await app.run('poll()')
  assert.deepEqual(roomLife(), [null], '还没有 life：不单推 live')
  const lifeBody = { ok: true, at: '2026-11-07T05:59:00.000Z', clock: { phase: 'day', wakeAt: '2026-11-07T00:00:00.000Z', bedAt: '2026-11-07T15:00:00.000Z' }, activity: { kind: 'idle', since: null, detail: null }, weather: { kind: 'clear', updatedAt: null } }
  reply('life', lifeBody)
  await app.run('pollLife()')
  const pushed = roomLife().at(-1)
  assert.equal(pushed.live.phase, 'drawing')
  assert.equal(pushed.live.detail, '在画：鱼')
  assert.equal(pushed.at, app.run('fish.liveAt'), 'at 是 status 的 at')
  assert.deepEqual(normalizeLife({ ...pushed, ok: true }), pushed, '房间页规整一遍不变')
  const count = roomLife().length
  await app.run('poll()')
  assert.equal(roomLife().length, count, '没变不推')
  reply('status', statusBody({ phase: 'replying', detail: '在写回复' }))
  await app.run('poll()')
  assert.equal(roomLife().at(-1).live.phase, 'replying', '换了活就推')
  reply('status', statusBody({ phase: 'idle' }))
  await app.run('poll()')
  assert.deepEqual(roomLife().at(-1), normalizeLife(lifeBody), '回合结束：推回原样的 life')
})

test('main：托盘第一段多一句「现在：<detail>」，没有 live 就没有', async () => {
  const { app, reply } = mainWithStatus()
  const labels = () => {
    let template = null
    const Menu = app.run('globalThis').Menu
    app.run('globalThis').Menu = { buildFromTemplate: (t) => { template = t; return {} } }
    app.run('buildMenu()')
    app.run('globalThis').Menu = Menu
    return template.filter((i) => i.enabled === false).map((i) => i.label)
  }
  reply('status', statusBody({ phase: 'researching', detail: '在调研：装个技能' }))
  await app.run('poll()')
  assert.ok(labels().includes('现在：在调研：装个技能'), labels().join(' / '))
  reply('status', statusBody({ phase: 'thinking' }))
  await app.run('poll()')
  assert.ok(labels().includes('现在：在想事情'))
  reply('status', statusBody())
  await app.run('poll()')
  assert.ok(!labels().some((l) => l.startsWith('现在：')))
})
