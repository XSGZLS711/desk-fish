/**
 * apps/widget/lib/state.mjs 的 mapStatus 测试。纯逻辑，不需要 Electron。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mapStatus, statusLive, liveBubbleText, LIVE_STATE_MAP, LIVE_BUBBLE_PHASES } from '../apps/widget/lib/state.mjs'
import { LIVE_PHASES, LIVE_FRESH_MS, LIVE_TOOL_MS, LIVE_WAIT_MS, normalizeLive, activeLive, liveExpiresAt } from '../apps/widget/lib/room.mjs'

function status({ state = 'awake', note = null, plans = [], ok = true } = {}) {
  return {
    ok,
    fish: {
      name: '啾啾',
      state,
      lastLog: note === null ? null : { at: '2026-11-05T08:00:00+08:00', kind: 'chat', note },
      night: null,
    },
    plans,
  }
}

test('拿不到状态（null / 非对象 / 数组）→ offline', () => {
  for (const input of [null, undefined, 'oops', 42, [], [status()]]) {
    assert.deepEqual(mapStatus(input, null), { state: 'offline', badge: false, bubble: null })
  }
})

test('ok 不是 true → offline，哪怕带了 fish 和待确认方案', () => {
  const json = status({ ok: false, note: '你好', plans: [{ id: 'a', status: 'pending', brief: 'x' }] })
  assert.deepEqual(mapStatus(json, null), { state: 'offline', badge: false, bubble: null })
  assert.equal(mapStatus({ ...status(), ok: 'true' }).state, 'offline')
})

test('ok 但没有 fish 对象 → offline', () => {
  assert.equal(mapStatus({ ok: true, plans: [] }).state, 'offline')
  assert.equal(mapStatus({ ok: true, fish: null }).state, 'offline')
})

test('鱼的状态映射：sleep→sleep，watching/busy→watch，awake→idle', () => {
  assert.equal(mapStatus(status({ state: 'sleep' })).state, 'sleep')
  assert.equal(mapStatus(status({ state: 'watching' })).state, 'watch')
  assert.equal(mapStatus(status({ state: 'busy' })).state, 'watch')
  assert.equal(mapStatus(status({ state: 'awake' })).state, 'idle')
})

test('不认识或缺失的鱼状态按醒着（idle）处理', () => {
  assert.equal(mapStatus(status({ state: 'dancing' })).state, 'idle')
  const json = status()
  delete json.fish.state
  assert.equal(mapStatus(json).state, 'idle')
})

test('有 pending 方案才亮角标', () => {
  assert.equal(mapStatus(status({ plans: [] })).badge, false)
  assert.equal(mapStatus(status({ plans: [{ id: 'a', status: 'applied', brief: 'x' }] })).badge, false)
  assert.equal(
    mapStatus(status({ plans: [{ id: 'a', status: 'dropped' }, { id: 'b', status: 'pending', brief: 'y' }] })).badge,
    true,
  )
  const noPlans = status()
  delete noPlans.plans
  assert.equal(mapStatus(noPlans).badge, false)
  assert.equal(mapStatus({ ...status(), plans: 'pending' }).badge, false)
  assert.equal(mapStatus(status({ plans: [null, 'pending'] })).badge, false)
})

test('note 和上次不同才弹气泡', () => {
  assert.equal(mapStatus(status({ note: '刚看完一个视频' }), null).bubble, '刚看完一个视频')
  assert.equal(mapStatus(status({ note: '刚看完一个视频' }), '早上好').bubble, '刚看完一个视频')
  assert.equal(mapStatus(status({ note: '刚看完一个视频' }), '刚看完一个视频').bubble, null)
})

test('没有 lastLog / note 为空或不是字符串 → 不弹气泡', () => {
  assert.equal(mapStatus(status({ note: null }), '旧话').bubble, null)
  assert.equal(mapStatus(status({ note: '   ' }), null).bubble, null)
  const json = status({ note: 'x' })
  json.fish.lastLog.note = 123
  assert.equal(mapStatus(json, null).bubble, null)
})

test('note 首尾空白不算新话', () => {
  assert.equal(mapStatus(status({ note: '  咕噜  ' }), '咕噜').bubble, null)
  assert.equal(mapStatus(status({ note: '  咕噜  ' }), null).bubble, '咕噜')
})

test('完整例子：睡觉 + 有待确认方案 + 新的一句话', () => {
  const json = status({ state: 'sleep', note: '晚安', plans: [{ id: 'p1', status: 'pending', brief: '装个 skill' }] })
  json.fish.night = { window: '01:00-08:00', nextWakeText: '明早 8 点' }
  const { ask, ...rest } = mapStatus(json, '早安')
  assert.deepEqual(rest, { state: 'sleep', badge: true, bubble: '晚安' })
  assert.match(ask.text, /装个 skill/)
})

// ───────── fish.live（桥订阅 DSH 会话事件得到的实时状态） ─────────

const AT = '2026-11-07T06:00:00.000Z'
const before = (ms) => new Date(Date.parse(AT) - ms).toISOString()
/** 带 live 的 status：live 的 since / at 默认是 status.at 之前 10 秒 */
function withLive(live, base = {}) {
  const json = status(base)
  json.at = AT
  json.fish.live = { tool: null, detail: null, since: before(10_000), at: before(10_000), ...live }
  return json
}

test('live：每个阶段 → 挂件状态（只用现有表情），旧状态是 sleep 也一样（她在干活就是醒着）', () => {
  const expected = { thinking: 'watch', working: 'watch', watching: 'watch', drawing: 'watch', researching: 'watch', posting: 'watch', replying: 'idle', waiting: 'idle', error: 'idle' }
  assert.deepEqual({ ...LIVE_STATE_MAP }, expected)
  for (const [phase, state] of Object.entries(expected)) {
    assert.equal(mapStatus(withLive({ phase }, { state: 'sleep' })).state, state, phase)
    assert.equal(mapStatus(withLive({ phase }, { state: 'awake' })).state, state, phase)
  }
  assert.ok(LIVE_PHASES.every((p) => p === 'idle' || p in expected), '桥的每个阶段都有表情')
})

test('live：回合结束（idle）、过期、不合法 → 照旧看 fish.state，sleep 照旧', () => {
  assert.equal(mapStatus(withLive({ phase: 'idle' }, { state: 'sleep' })).state, 'sleep')
  assert.equal(mapStatus(withLive({ phase: 'idle' }, { state: 'awake' })).state, 'idle')
  // thinking / error：最后一条事件 2 分钟内
  assert.equal(mapStatus(withLive({ phase: 'thinking', at: before(LIVE_FRESH_MS - 1000) }, { state: 'sleep' })).state, 'watch')
  assert.equal(mapStatus(withLive({ phase: 'thinking', at: before(LIVE_FRESH_MS) }, { state: 'sleep' })).state, 'sleep')
  assert.equal(mapStatus(withLive({ phase: 'error', at: before(LIVE_FRESH_MS + 1) }, { state: 'busy' })).state, 'watch', '过期了：busy → watch 是旧逻辑')
  // 跑工具时 DSH 不发事件：调研三分钟还算
  assert.equal(mapStatus(withLive({ phase: 'researching', at: before(3 * 60_000) }, { state: 'sleep' })).state, 'watch')
  assert.equal(mapStatus(withLive({ phase: 'researching', at: before(LIVE_TOOL_MS) }, { state: 'sleep' })).state, 'sleep')
  for (const bad of [null, 'watching', [], { phase: 'dancing', at: AT }, { phase: 'watching' }, { phase: 'watching', at: '不是时间' }]) {
    const json = status({ state: 'sleep', note: '晚安' })
    json.at = AT
    json.fish.live = bad
    assert.deepEqual(mapStatus(json, null), { state: 'sleep', badge: false, bubble: '晚安' }, JSON.stringify(bad))
  }
})

test('live：新鲜度按响应自己的 at（Windows 的钟）算；没带 at 才用本机时间', () => {
  const json = withLive({ phase: 'thinking' }, { state: 'sleep' })
  assert.equal(mapStatus(json, null, { now: Date.parse(AT) + 3600_000 }).state, 'watch', 'Mac 的钟快一小时也不影响')
  delete json.at
  assert.equal(mapStatus(json, null, { now: Date.parse(AT) + 3600_000 }).state, 'sleep')
  assert.equal(mapStatus(json, null, { now: Date.parse(AT) }).state, 'watch')
  assert.equal(statusLive({ ok: false, fish: {} }), null)
  assert.equal(statusLive(null), null)
})

test('live：气泡用 detail，只在看视频 / 画图 / 调研 / 发东西 / 出错时弹；弹过的同一句不再弹', () => {
  assert.deepEqual([...LIVE_BUBBLE_PHASES], ['watching', 'drawing', 'researching', 'posting', 'error'])
  const watching = withLive({ phase: 'watching', tool: 'bili.mjs debrief', detail: '在看 BV1o1xC6DEAa' })
  assert.equal(mapStatus(watching).bubble, '在看 BV1o1xC6DEAa')
  assert.equal(mapStatus(watching, null, { seenLive: ['在画：鱼', '在看 BV1o1xC6DEAa'] }).bubble, null)
  assert.equal(mapStatus(watching, null, { seenLive: '在看 BV1o1xC6DEAa' }).bubble, null, '也接一句字符串')
  assert.equal(mapStatus(withLive({ phase: 'drawing', detail: '在画：趴在书桌上睡着' })).bubble, '在画：趴在书桌上睡着')
  for (const phase of ['thinking', 'working', 'replying']) assert.equal(mapStatus(withLive({ phase, detail: '在翻 whale-diary.md' })).bubble, null, phase)
  assert.equal(mapStatus(withLive({ phase: 'watching', detail: null })).bubble, null)
  assert.equal(liveBubbleText(null), null)
  // 她在干活时不弹日志的 note（主进程也先不记它看过，忙完再弹）
  assert.equal(mapStatus(withLive({ phase: 'thinking' }, { note: '收工：看了 MC 建筑' }), null).bubble, null)
  assert.equal(mapStatus(withLive({ phase: 'idle' }, { note: '收工：看了 MC 建筑' }), null).bubble, '收工：看了 MC 建筑')
})

test('live：等你批准 / 回答时亮角标，要说的话在 ask 里，不弹 detail；待确认方案照样亮，知道了就不亮', () => {
  const { ask, ...rest } = mapStatus(withLive({ phase: 'waiting', tool: 'ask_user_question', detail: '在等你回答' }))
  assert.deepEqual(rest, { state: 'idle', badge: true, bubble: null })
  assert.equal(ask.stay, true)
  const planned = withLive({ phase: 'watching' }, { plans: [{ id: 'p', status: 'pending' }] })
  assert.equal(mapStatus(planned).badge, true)
  assert.equal(mapStatus(planned, null, { read: ['p'] }).badge, false)
  assert.ok(!('ask' in mapStatus(planned, null, { read: ['p'] })))
  assert.equal(mapStatus(withLive({ phase: 'watching' })).badge, false)
})

test('normalizeLive / activeLive / liveExpiresAt（lib/room.mjs，主进程和房间页共用）', () => {
  assert.deepEqual(normalizeLive({ phase: 'drawing', tool: ' draw.mjs ', detail: '  在画：鱼 ', since: AT, at: AT, extra: 1 }), { phase: 'drawing', tool: 'draw.mjs', detail: '在画：鱼', since: AT, at: AT })
  assert.deepEqual(normalizeLive({ phase: 'thinking', at: AT }), { phase: 'thinking', tool: null, detail: null, since: AT, at: AT }, 'since 缺了用 at')
  assert.equal(liveExpiresAt({ phase: 'thinking', at: AT }), Date.parse(AT) + LIVE_FRESH_MS)
  assert.equal(liveExpiresAt({ phase: 'posting', at: AT }), Date.parse(AT) + LIVE_TOOL_MS)
  assert.equal(normalizeLive({ phase: 'waiting', at: AT, want: ' 改 日记.md ' }).want, '改 日记.md')
  // 你不点，她就一直停在那儿。过一夜还算。
  assert.equal(activeLive({ phase: 'waiting', at: AT }, Date.parse(AT) + 12 * 3600_000).phase, 'waiting')
  assert.equal(liveExpiresAt({ phase: 'waiting', at: AT }), Date.parse(AT) + LIVE_WAIT_MS)
  assert.equal(liveExpiresAt(null), null)
  assert.equal(activeLive({ phase: 'idle', at: AT }, Date.parse(AT)), null)
  assert.equal(activeLive({ phase: 'thinking', at: AT }, Date.parse(AT) + LIVE_FRESH_MS), null)
  assert.equal(activeLive({ phase: 'thinking', at: AT }, Date.parse(AT) + LIVE_FRESH_MS - 1).phase, 'thinking')
})
