/**
 * 「她的生活」在挂件这边的测试：scene.mjs 的 lifeTarget（表驱动）、lifeWakeAt、lifeAmbience、normalizeLife、destinationWithLife；
 * 房间页收到 fish:life 以后怎么走、灯和窗外怎么变、演示里的一天；主进程每 60 秒拉 /desk-fish/life 并推给房间页。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HOME, FADE_MS, MORNING_SIT_MS, IDLE_ROTATE_MS, LIFE_IDLE_SPOTS, SCENE_FILE, parseScene, clipPolygon, FREE, SPOT, ROAM_DELAY_MS,
  normalizeLife, lifeTarget, lifeWakeAt, lifeAmbience, destinationWithLife, behaviorState, sampleLife, createBehavior, behaviorStep,
} from '../room/lib/scene.mjs'
import { read, renderer, main, roomRenderer, CLASSIC_SCENE } from './harness.mjs'

const NOW = Date.parse('2026-11-06T00:00:00.000Z') // 墙上时间随便取一个；sampleLife 的时间都相对它
const life = (options) => sampleLife(NOW, options)
const scene2 = parseScene(JSON.parse(read(CLASSIC_SCENE))) // 旧的整套场景，见 harness 的 CLASSIC_SCENE
const VF = Object.keys(scene2.anchors) // 现在的场景：有 floor，多一个自由走动的 spot
const V2 = VF.filter((n) => n !== SPOT) // 没有 floor 的场景：发呆时地毯和窗边轮换
const V1 = ['bed', 'bookshelf', 'desk', 'front', 'phone', 'sleep', 'window'] // 旧版没有地毯

// ───────── lifeTarget：表 ─────────

test('lifeTarget：状态 × 作息 × 在做什么 → 锚点（表）', () => {
  const table = [
    // [说明, life 的参数（null = 没有 life）, 状态, 期望]
    ['没有 life：不管', null, 'idle', null],
    ['没有 life，sleep 状态：也不管（照旧）', null, 'sleep', null],
    ['短期状态 watch 覆盖睡觉', { phase: 'sleep' }, 'watch', 'desk'],
    ['translate 覆盖发呆', { phase: 'day', kind: 'idle' }, 'translate', 'desk'],
    ['看手机等回复（chat）覆盖睡觉', { phase: 'sleep' }, 'chat', 'phone'],
    ['chat 覆盖写日记', { phase: 'day', kind: 'diary' }, 'chat', 'phone'],
    ['没有 life 也认 chat', null, 'chat', 'phone'],
    ['happy：原地，不管', { phase: 'day', kind: 'post' }, 'happy', null],
    ['offline：不管', { phase: 'day', kind: 'watch' }, 'offline', null],
    ['作息睡觉 → 床上睡', { phase: 'sleep', kind: 'idle' }, 'idle', 'sleep'],
    ['睡觉时间 > 在做什么（夜里写的日记也是睡）', { phase: 'sleep', kind: 'diary' }, 'idle', 'sleep'],
    ['状态 sleep 但作息是白天：看作息', { phase: 'day', kind: 'idle' }, 'sleep', 'rug'],
    ['wait 只是角标：看 life', { phase: 'day', kind: 'post' }, 'wait', 'desk'],
    ['发动态 → 书桌', { phase: 'day', kind: 'post' }, 'idle', 'desk'],
    ['回评论 → 书桌', { phase: 'evening', kind: 'reply' }, 'idle', 'desk'],
    ['写日记 → 书桌', { phase: 'day', kind: 'diary' }, 'idle', 'desk'],
    ['看视频 → 趴床玩手机', { phase: 'evening', kind: 'watch' }, 'idle', 'phone'],
    ['早上刚起床 → 坐床沿', { phase: 'morning', kind: 'idle', wakeAgoMs: 60_000 }, 'idle', 'bed'],
    ['早上坐了快 15 分钟 → 还在床沿', { phase: 'morning', kind: 'idle', wakeAgoMs: MORNING_SIT_MS - 1 }, 'idle', 'bed'],
    ['早上坐够了 → 书桌', { phase: 'morning', kind: 'idle', wakeAgoMs: MORNING_SIT_MS }, 'idle', 'desk'],
    ['早上在看视频 → 玩手机', { phase: 'morning', kind: 'watch', wakeAgoMs: 60_000 }, 'idle', 'phone'],
    ['早上发动态 → 书桌', { phase: 'morning', kind: 'post', wakeAgoMs: 60_000 }, 'idle', 'desk'],
    ['白天发呆，刚开始 → 地毯看书', { phase: 'day', kind: 'idle', sinceAgoMs: 0 }, 'idle', 'rug'],
    ['发呆 10 分钟 → 窗边', { phase: 'day', kind: 'idle', sinceAgoMs: IDLE_ROTATE_MS }, 'idle', 'window'],
    ['发呆 20 分钟 → 又回地毯', { phase: 'evening', kind: 'idle', sinceAgoMs: 2 * IDLE_ROTATE_MS + 5 }, 'idle', 'rug'],
  ]
  for (const [what, options, state, expected] of table) {
    assert.equal(lifeTarget(options ? life(options) : null, state, { now: NOW, anchors: V2 }), expected, what)
  }
})

test('lifeTarget：能自由走动（有 spot）时发呆 = FREE（自己逛），其它照旧；FREE 不改目的地；桥的 sleep 在白天发呆时按 idle 走', () => {
  assert.ok(VF.includes(SPOT), '现在的 scene2.json 有 floor')
  for (const sinceAgoMs of [0, IDLE_ROTATE_MS, 2 * IDLE_ROTATE_MS]) {
    assert.equal(lifeTarget(life({ phase: 'day', kind: 'idle', sinceAgoMs }), 'idle', { now: NOW, anchors: VF }), FREE)
  }
  assert.equal(lifeTarget(life({ phase: 'evening', kind: 'idle' }), 'sleep', { now: NOW, anchors: VF }), FREE, '状态 sleep 但作息是醒着发呆')
  assert.equal(lifeTarget(life({ phase: 'sleep' }), 'idle', { now: NOW, anchors: VF }), 'sleep')
  assert.equal(lifeTarget(life({ phase: 'day', kind: 'post' }), 'idle', { now: NOW, anchors: VF }), 'desk')
  assert.equal(lifeTarget(life({ phase: 'morning', wakeAgoMs: 60_000 }), 'idle', { now: NOW, anchors: VF }), 'bed')
  assert.equal(lifeWakeAt(life({ kind: 'idle', sinceAgoMs: 3 * 60_000 }), 'idle', { now: NOW, anchors: VF }), null, '自己逛：没有按时换的地方')
  const b = { ...createBehavior(0, () => 0.5, ['rug', SPOT]), roam: SPOT, destination: SPOT }
  assert.equal(destinationWithLife(b, life({ kind: 'idle' }), { now: NOW, anchors: VF }), b, 'FREE：同一个对象，目的地是状态机挑的')
  assert.equal(lifeAmbience(life({ phase: 'day', kind: 'idle' }), 'sleep', { now: NOW, anchors: VF }).asleep, false, '醒着：开灯')
  assert.equal(behaviorState('sleep', life({ phase: 'day', kind: 'idle' }), { now: NOW, anchors: VF }), 'idle')
  assert.equal(behaviorState('sleep', life({ phase: 'sleep' }), { now: NOW, anchors: VF }), 'sleep')
  assert.equal(behaviorState('sleep', null, { now: NOW, anchors: VF }), 'sleep', '没有 life：照旧')
  assert.equal(behaviorState('sleep', life({ phase: 'day', kind: 'idle' }), { now: NOW, anchors: V2 }), 'sleep', '不能自由走动：照旧（life 定地方）')
  assert.equal(behaviorState('watch', life({ phase: 'day', kind: 'idle' }), { now: NOW, anchors: VF }), 'watch')
})

test('lifeTarget：场景里没有的发呆地点去掉（v1 只剩窗边）；一个都没有回床；since 缺了从 0 算；坏 life 不炸', () => {
  for (const sinceAgoMs of [0, IDLE_ROTATE_MS]) assert.equal(lifeTarget(life({ kind: 'idle', sinceAgoMs }), 'idle', { now: NOW, anchors: V1 }), 'window')
  assert.equal(lifeTarget(life({ kind: 'idle' }), 'idle', { now: NOW, anchors: ['bed', 'desk'] }), HOME)
  assert.ok(LIFE_IDLE_SPOTS.includes(lifeTarget(life({ kind: 'idle' }), 'idle', { now: NOW })), '不传 anchors 不过滤')
  const noSince = { ...life({ kind: 'idle' }), activity: { kind: 'idle', since: null, detail: null } }
  assert.equal(lifeTarget(noSince, 'idle', { now: 0 }), 'rug')
  assert.equal(lifeTarget(noSince, 'idle', { now: IDLE_ROTATE_MS }), 'window')
  const noWake = { ...life({ phase: 'morning' }), clock: { phase: 'morning', wakeAt: null, bedAt: null } }
  assert.equal(lifeTarget(noWake, 'idle', { now: NOW }), 'desk', '不知道几点起的：直接书桌')
  assert.equal(lifeTarget({ clock: null, activity: { kind: 'watch' } }, 'idle', { now: NOW }), 'phone', '没有作息也认在做什么')
  assert.equal(lifeTarget({}, 'idle', { now: NOW }), null, '什么都没有就不管')
  assert.equal(lifeTarget('坏的', 'idle', { now: NOW }), null)
})

test('lifeWakeAt：早上坐够的时刻、发呆换地方的时刻；其它（短期状态、书桌、睡觉）没有', () => {
  const morning = life({ phase: 'morning', wakeAgoMs: 60_000 })
  assert.equal(lifeWakeAt(morning, 'idle', { now: NOW, anchors: V2 }), NOW - 60_000 + MORNING_SIT_MS)
  assert.equal(lifeWakeAt(life({ phase: 'morning', wakeAgoMs: MORNING_SIT_MS }), 'idle', { now: NOW, anchors: V2 }), null, '已经在书桌')
  assert.equal(lifeWakeAt(life({ kind: 'idle', sinceAgoMs: 3 * 60_000 }), 'idle', { now: NOW, anchors: V2 }), NOW + 7 * 60_000)
  assert.equal(lifeWakeAt(life({ kind: 'idle', sinceAgoMs: 13 * 60_000 }), 'idle', { now: NOW, anchors: V2 }), NOW + 7 * 60_000)
  assert.equal(lifeWakeAt(life({ kind: 'idle' }), 'idle', { now: NOW, anchors: V1 }), null, '只有一个地方就不换')
  for (const state of ['watch', 'translate', 'chat', 'happy', 'offline']) assert.equal(lifeWakeAt(morning, state, { now: NOW, anchors: V2 }), null, state)
  for (const options of [{ phase: 'sleep' }, { kind: 'post' }, { kind: 'watch' }]) assert.equal(lifeWakeAt(life(options), 'idle', { now: NOW, anchors: V2 }), null, JSON.stringify(options))
  assert.equal(lifeWakeAt(null, 'idle', { now: NOW }), null)
})

test('lifeAmbience：熄灯看她是不是去睡；下雨才有雨丝；晴天窗外提亮（白天亮、晚上亮一点、睡着不亮）', () => {
  const amb = (options, state = 'idle') => lifeAmbience(options ? life(options) : null, state, { now: NOW, anchors: V2 })
  assert.deepEqual(amb(null, 'sleep'), { asleep: true, rain: null, sky: null }, '没有 life：照旧看状态')
  assert.deepEqual(amb(null, 'idle'), { asleep: false, rain: null, sky: null })
  assert.deepEqual(amb({ phase: 'sleep', weather: 'rain' }), { asleep: true, rain: true, sky: null })
  assert.deepEqual(amb({ phase: 'sleep', weather: 'clear' }), { asleep: true, rain: false, sky: null }, '睡着了不提亮')
  assert.deepEqual(amb({ phase: 'sleep', weather: 'rain' }, 'watch'), { asleep: false, rain: true, sky: null }, '睡觉时间还在忙：开着灯')
  assert.deepEqual(amb({ phase: 'sleep' }, 'chat'), { asleep: false, rain: null, sky: null }, '起来看手机')
  assert.deepEqual(amb({ phase: 'sleep' }, 'offline'), { asleep: false, rain: null, sky: null }, 'offline 不管：看状态（不是 sleep）')
  assert.deepEqual(amb({ phase: 'day' }, 'sleep'), { asleep: false, rain: null, sky: null }, '状态 sleep 但作息白天：不熄灯')
  assert.deepEqual(amb({ phase: 'morning', weather: 'clear' }), { asleep: false, rain: false, sky: 'day' })
  assert.deepEqual(amb({ phase: 'day', weather: 'clear' }), { asleep: false, rain: false, sky: 'day' })
  assert.deepEqual(amb({ phase: 'evening', weather: 'clear' }), { asleep: false, rain: false, sky: 'night' })
  assert.deepEqual(amb({ phase: 'day', weather: 'cloudy' }), { asleep: false, rain: false, sky: null })
  assert.deepEqual(amb({ phase: 'day', weather: 'unknown' }), { asleep: false, rain: null, sky: null })
})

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

test('destinationWithLife：接在 behaviorStep 后面改目的地；看手机算 chat；happy 留在 life 定的位置；没 life 原样', () => {
  let b = createBehavior(0, () => 0.5, V2)
  b = behaviorStep(b, { type: 'tick' }, 0, () => 0.5)
  assert.equal(destinationWithLife(b, null, { now: NOW }), b, '没有 life：同一个对象')
  const idle = life({ kind: 'idle' })
  b = destinationWithLife(b, idle, { now: NOW, anchors: V2 })
  assert.equal(b.destination, 'rug')
  b = destinationWithLife(behaviorStep(b, { type: 'incoming' }, 10, () => 0.5), idle, { now: NOW, anchors: V2 })
  assert.equal(b.destination, 'phone')
  b = destinationWithLife(behaviorStep(b, { type: 'reply' }, 20, () => 0.5), idle, { now: NOW, anchors: V2 })
  assert.equal(b.destination, 'rug', '回完话回到 life 的位置')
  b = destinationWithLife(behaviorStep(b, { type: 'state', state: 'happy' }, 30, () => 0.5), idle, { now: NOW, anchors: V2 })
  assert.equal(b.destination, 'rug', 'happy 原地（就是 life 定的那个地方）')
  b = destinationWithLife(behaviorStep(b, { type: 'state', state: 'watch' }, 40, () => 0.5), idle, { now: NOW, anchors: V2 })
  assert.equal(b.destination, 'desk')
  b = destinationWithLife(behaviorStep(b, { type: 'state', state: 'idle' }, 50, () => 0.5), idle, { now: NOW, anchors: V2 })
  assert.equal(b.destination, 'rug', 'watch 结束回到 life 的位置')
  // 随机出门被 life 盖过：到点了状态机想去 front，life 说在地毯发呆
  const roaming = behaviorStep(b, { type: 'tick' }, 10 * 60_000, () => 0)
  assert.ok(roaming.roam)
  assert.equal(destinationWithLife(roaming, idle, { now: NOW, anchors: V2 }).destination, 'rug')
})

// ───────── 房间页 ─────────

async function roomWithLife(options = {}) {
  let lifeCb = null
  const ui = roomRenderer({ ...options, fish: { onLife: (cb) => { lifeCb = cb } } })
  await new Promise((resolve) => setTimeout(resolve, 5))
  ui.life = (value) => lifeCb(value)
  return ui
}
const walkUntilStopped = (ui) => { for (let guard = 0; ui.demo().walking() && guard < 400; guard++) ui.time.advance(50) }
/** 走到、坐下、淡入都走完 */
const arrive = (ui) => { for (let i = 0; i < 6; i++) { walkUntilStopped(ui); ui.time.advance(FADE_MS + 600) } }
const wall = () => Date.now()

test('房间页：没收到 life 一切照旧；收到白天发呆 → 不睡了（状态 sleep 也一样）、开灯、先坐床沿，过一会儿自己出门逛', async () => {
  const ui = await roomWithLife()
  ui.send('State', { state: 'sleep' })
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sleep.png', '没有 life：照旧跟状态睡')
  assert.ok(ui.stage.classList.contains('sleep'))
  ui.life(sampleLife(wall(), { phase: 'day', kind: 'idle' }))
  assert.equal(ui.demo().behavior().state, 'idle', '桥的 sleep 只是不在醒来窗口里：作息醒着就按 idle 走')
  assert.equal(ui.demo().behavior().destination, HOME, '刚醒：先在床上坐着')
  assert.ok(!ui.stage.classList.contains('sleep'), '作息是白天：不熄灯')
  assert.ok(!ui.lamp.classList.contains('off'))
  assert.equal(ui.stage.dataset.state, 'idle', '呼吸动画照常')
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png', '被窝换成坐床沿')
  let left = false
  for (let t = 0; t <= ROAM_DELAY_MS[1] && !left; t += 1000) { ui.time.advance(1000); left = ui.demo().behavior().destination !== HOME }
  assert.ok(left, '歇够了自己出门')
  ui.time.advance(FADE_MS + 50)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-empty.png', '起身离开床')
  assert.ok(!ui.demo().seated())
  ui.life(null)
  assert.equal(ui.demo().behavior().destination, 'sleep', 'life 没了：回到只跟状态走')
  assert.ok(ui.stage.classList.contains('sleep'))
})

test('房间页：作息睡觉 → 床上睡、熄灯；下雨有雨丝；半夜来消息起来看手机（开灯），回完接着睡', async () => {
  const ui = await roomWithLife()
  ui.life(sampleLife(wall(), { phase: 'sleep', weather: 'rain' }))
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sleep.png')
  assert.ok(ui.stage.classList.contains('sleep') && ui.stage.classList.contains('lamp-off'))
  assert.ok(!ui.stage.classList.contains('no-rain'), '下雨')
  ui.send('ChatIncoming', {})
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-phone.png')
  assert.ok(!ui.stage.classList.contains('sleep'), '看手机：亮着')
  ui.send('ChatReply', { fish: '还没睡呢' })
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sleep.png', '回完话接着睡')
  assert.ok(ui.stage.classList.contains('sleep'))
})

test('房间页：早上起床先坐床沿、窗外亮，15 分钟后自己去书桌；watch 短期覆盖，结束回到 life 的位置', async () => {
  const ui = await roomWithLife()
  ui.life(sampleLife(wall(), { phase: 'sleep', weather: 'rain' }))
  ui.time.advance(FADE_MS)
  ui.life(sampleLife(wall(), { phase: 'morning', kind: 'idle', weather: 'clear', wakeAgoMs: 60_000 }))
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png', '醒了：被窝换成坐床沿')
  assert.ok(!ui.stage.classList.contains('sleep'))
  assert.ok(ui.stage.classList.contains('no-rain'), '晴天不下雨')
  assert.equal(ui.stage.dataset.sky, 'day', '窗外提亮')
  const sky = ui.stage.children.find((el) => el.id === 'sky')
  assert.ok(sky, '提亮层建好了')
  assert.equal(sky.properties['clip-path'], clipPolygon(scene2.ambient.sky.polygon, 1536, 1024), '只盖窗玻璃，不碰窗帘')
  assert.equal(scene2.ambient.sky.polygon.length, 11)
  assert.ok(scene2.ambient.sky.polygon.every(([x, y]) => x >= 560 && x <= 1040 && y >= 0 && y <= 240), '在窗户范围里')
  assert.equal(sky.properties['background-image'], 'url("../assets/room2/shell.png")')
  ui.time.advance(MORNING_SIT_MS - 2 * 60_000)
  assert.equal(ui.demo().place().anchor, 'bed', '还没坐够')
  ui.time.advance(2 * 60_000)
  assert.equal(ui.demo().behavior().destination, 'desk', '坐够了：去书桌（不用等下一次推送）')
  arrive(ui)
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  // 看视频：life 说去床上玩手机；PDF 翻译（translate）来了先去书桌，完了回床上
  ui.life(sampleLife(wall(), { phase: 'day', kind: 'watch', weather: 'clear' }))
  assert.equal(ui.demo().behavior().destination, 'phone')
  ui.send('State', { state: 'translate' })
  assert.equal(ui.demo().behavior().destination, 'desk', '短期状态优先')
  ui.send('State', { state: 'idle' })
  assert.equal(ui.demo().behavior().destination, 'phone', '结束后回到 life 的位置')
  arrive(ui)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-phone.png')
})

test('房间页：发呆时自己在房间里逛（空地、地毯、窗边……），不按十分钟轮换；多云关雨、不提亮；晚上晴提亮一点', async () => {
  const ui = await roomWithLife()
  ui.life(sampleLife(wall(), { phase: 'day', kind: 'idle', weather: 'cloudy' }))
  assert.ok(ui.stage.classList.contains('no-rain'))
  assert.equal(ui.stage.dataset.sky, '')
  const visited = new Set()
  for (let i = 0; i < 40; i++) { ui.time.advance(20_000); visited.add(ui.demo().behavior().destination) }
  assert.ok(visited.has(SPOT), `去过空地：${[...visited].join(' / ')}`)
  assert.ok(visited.size >= 3, `去过好几个地方：${[...visited].join(' / ')}`)
  ui.demo().roam('window', 600_000)
  arrive(ui)
  assert.equal(ui.demo().place().anchor, 'window')
  assert.equal(ui.actor.dataset.sprite, 'stand-back-up')
  ui.life(sampleLife(wall(), { phase: 'evening', kind: 'idle', weather: 'clear', sinceAgoMs: IDLE_ROTATE_MS }))
  assert.equal(ui.stage.dataset.sky, 'night')
  ui.life(sampleLife(wall(), { phase: 'evening', kind: 'idle', weather: 'unknown', sinceAgoMs: IDLE_ROTATE_MS }))
  assert.ok(!ui.stage.classList.contains('no-rain'), '天气不知道：照旧下雨')
})

test('房间页演示（?demo=1）：原来那段之后按一天作息走一遍，最后把 life 交回', async () => {
  const ui = await roomWithLife({ search: '?demo=1' })
  const at = (ms) => { ui.time.advance(ms - ui.time.now()) }
  const start = 98000
  at(start + 1000)
  assert.equal(ui.demo().currentLife().clock.phase, 'sleep')
  assert.equal(ui.demo().behavior().destination, 'sleep')
  at(start + 11000)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sleep.png', '夜里睡着')
  assert.ok(ui.stage.classList.contains('sleep'))
  at(start + 13000)
  assert.equal(ui.demo().behavior().destination, 'bed', '起床：先坐床沿')
  assert.equal(ui.stage.dataset.sky, 'day')
  assert.equal(ui.text.textContent, '早呀～天晴了')
  at(start + 21000)
  assert.equal(ui.demo().behavior().destination, 'desk', '坐 8 秒去书桌')
  at(start + 33000)
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  at(start + 47000)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-phone.png', '看视频：趴床玩手机')
  at(start + 59000)
  assert.equal(ui.things().rug.shown, '../assets/room2/rug-read.png', '发呆：地毯看书')
  at(start + 73000)
  assert.equal(ui.demo().place().anchor, 'window', '下雨了去窗边')
  assert.ok(!ui.stage.classList.contains('no-rain'))
  at(start + 85000)
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png', '晚上回评论')
  at(start + 97000)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sleep.png', '睡觉')
  at(start + 98000)
  assert.equal(ui.demo().currentLife(), null, '交回 life')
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
  app.handlers['room:ready']({}, { hasScene: true })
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
  app.handlers['room:ready']({}, { hasScene: true })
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

test('main：life 跟状态一起轮询（60 秒），smoke / capture / 演示时不拉；截图多了 room-morning 和 room-rain-off', () => {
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
  for (const flag of ['--smoke', '--room-demo', '--capture=/tmp/x']) {
    const { app: other } = mainForRoom(['electron', '.', flag])
    other.run('setInterval = () => 1; lifeTimer = null; startLifePolling()')
    assert.equal(other.run('lifeTimer'), null, flag)
  }
  const source = read('main.mjs')
  for (const name of ['room-morning', 'room-rain-off']) assert.ok(source.includes(`'${name}'`), name)
  assert.match(source, /if \(shot\.life\) \{ life = sampleLife\(Date\.now\(\), shot\.life\); pushLife\(\) \}/)
  assert.match(read('preload.cjs'), /onLife: \(cb\) => on\('fish:life', cb\)/)
})

test('main：调试菜单锁定状态时房间也只跟状态走（fish:life 推 null），恢复自动再把作息推回去', async () => {
  const { app } = mainForRoom()
  app.handlers['fish:open-room']()
  const room = app.windows[0]
  app.handlers['room:ready']({}, { hasScene: true })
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
