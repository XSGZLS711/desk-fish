/**
 * 睡着时来消息（2026-11-09 用户要的）：她在床上睁眼、拿床头柜上的手机躺着看（锚点 wake），
 * 回完话把手机放回去接着睡；看消息时要用电脑了（life.live 在调研 / 看视频 / 画图 / 发东西），看够几秒就起床去书桌。
 * 醒着时来消息还是原来的「趴在床上玩手机」（phone）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  READING_MS, REPLY_MS, WAKE, WAKE_READ_MS, createBehavior, behaviorStep, nextWakeAt, wakeDestination, destinationWithLife,
  normalizeLife, sampleLife,
} from '../room/lib/scene.mjs'

const rnd = () => 0.5
const ANCHORS = ['bed', 'sleep', 'phone', 'desk', 'rug', 'window', WAKE]
const WALL = Date.parse('2026-11-09T02:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()
const sleepLife = (live = null) => normalizeLife({ ...sampleLife(WALL, { phase: 'sleep' }), ok: true, ...(live ? { live } : {}) })
const researching = () => ({ phase: 'researching', tool: null, detail: '在看 GitHub 项目', since: iso(WALL - 2000), at: iso(WALL - 2000) })
/** 页面里一步：状态机 → life → 睡醒看手机（和 room.js 的 step 一样的顺序） */
const step = (b, event, at, life = sleepLife(), anchors = ANCHORS) => {
  let next = behaviorStep(b, event, at, rnd)
  next = destinationWithLife(next, life, { now: WALL, anchors })
  return wakeDestination(next, life, { at, now: WALL, anchors })
}
const asleep = (life = sleepLife()) => step(createBehavior(0, rnd), { type: 'state', state: 'sleep' }, 0, life)

test('wake: a message while she sleeps wakes her in bed with the phone (not the face-down phone pose), reply → back to sleep', () => {
  let b = asleep()
  assert.equal(b.destination, 'sleep')
  b = step(b, { type: 'incoming' }, 1000)
  assert.equal(b.wokeUp, true)
  assert.equal(b.wokeAt, 1000)
  assert.equal(b.destination, WAKE, '床上拿手机看')
  assert.equal(nextWakeAt(b, 1000), 1000 + WAKE_READ_MS, '看够了再看一次要不要去书桌')
  b = step(b, { type: 'tick' }, 1000 + WAKE_READ_MS)
  assert.equal(b.destination, WAKE, '只是回话：一直拿着手机')
  // 回话：气泡那几秒还拿着手机（打字、发出去），之后放回去接着睡
  b = step(b, { type: 'reply' }, 20_000)
  assert.equal(b.destination, WAKE)
  b = step(b, { type: 'tick' }, 20_000 + REPLY_MS)
  assert.equal(b.wokeUp, false)
  assert.equal(b.destination, 'sleep')
})

test('wake: no reply within a minute → phone back, sleep again', () => {
  let b = step(asleep(), { type: 'incoming' }, 1000)
  b = step(b, { type: 'tick' }, 1000 + READING_MS - 1)
  assert.equal(b.destination, WAKE)
  b = step(b, { type: 'tick' }, 1000 + READING_MS)
  assert.equal(b.wokeUp, false)
  assert.equal(b.destination, 'sleep')
})

test('wake: the message needs the computer (live researching) → reads for a few seconds first, then goes to the desk', () => {
  const life = sleepLife(researching())
  let b = asleep(sleepLife())
  b = step(b, { type: 'incoming' }, 1000, life)
  assert.equal(b.destination, WAKE, '先拿起手机看')
  b = step(b, { type: 'tick' }, 1000 + WAKE_READ_MS - 1, life)
  assert.equal(b.destination, WAKE, '还没看够')
  b = step(b, { type: 'tick' }, 1000 + WAKE_READ_MS, life)
  assert.equal(b.destination, 'desk', '放回手机去书桌（wake → 床沿 → 书桌）')
  // 研究完回话：还在书桌那边回（live 还新鲜），回完以后按 life（还在干活就留在书桌）
  b = step(b, { type: 'reply' }, 60_000, life)
  assert.equal(b.destination, 'desk')
})

test('wake: awake when the message comes → the old face-down phone pose; scene without a wake anchor → unchanged', () => {
  let b = step(createBehavior(0, rnd), { type: 'state', state: 'idle' }, 0, null)
  b = step(b, { type: 'incoming' }, 1000, null)
  assert.equal(b.wokeUp, false)
  assert.equal(b.destination, 'phone')
  const noWake = ANCHORS.filter((a) => a !== WAKE)
  let c = step(createBehavior(0, rnd), { type: 'state', state: 'sleep' }, 0, sleepLife(), noWake)
  c = step(c, { type: 'incoming' }, 1000, sleepLife(), noWake)
  assert.equal(c.destination, 'phone', '没有 wake 锚点照旧趴着玩手机')
})

test('wake: a second message while she is already holding the phone keeps the original wake time', () => {
  let b = step(asleep(), { type: 'incoming' }, 1000)
  b = step(b, { type: 'incoming' }, 5000)
  assert.equal(b.wokeAt, 1000)
  assert.equal(b.destination, WAKE)
})
