/**
 * apps/widget/lib/state.mjs 的 mapStatus 测试。纯逻辑，不需要 Electron。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mapStatus } from '../apps/widget/lib/state.mjs'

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
  assert.deepEqual(mapStatus(json, '早安'), { state: 'sleep', badge: true, bubble: '晚安' })
})
