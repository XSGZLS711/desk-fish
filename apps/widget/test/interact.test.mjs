/**
 * 房间鼠标互动（2026-11-09，docs/room-interaction-plan.md）：
 * - scene2.json 新字段 hotspots / reactions / actions / lamp 的校验；正式场景里四件家具的点击区域
 * - lib/interact.mjs 的纯函数：戳的计数和台词、叫醒的三下、反应片的播法、小动作轮换、台灯状态机、差事、亮屏文字、命中
 * - lib/sound.mjs：音量规则、音效配方
 * - 房间页：悬停 / 左键 / 右键的命中，戳她播反应片（倒放）或循环顶着、播放中忽略、台词变化、上报；睡着连戳三下叫醒坐 30 秒躺回去；
 *   台灯开关和她的反应（看一眼 / 在书桌按回来 / 「开灯干嘛」小剧情 / 10 分钟内只翻身 / 作息切换收回用户设的）；手机、笔记本亮屏；窗户切雨声；小动作轮换
 * - 灯灭版的按灯文件和切灯时原地片的中断；假 DOM / video 手动发事件，等待和淡出只用 harness 的可控时钟。
 * - 主进程：托盘「房间音效」开关写 widget.json、推 fish:room-sound；room:interact 去抖后 POST /desk-fish/interact，桥不在线攒着并写 widget.json；chat.latest 变了推 fish:chat-latest
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SCENE_FILE, HOME, WAKE, FADE_MS, CLIP_FADE_MS, LOOP_GAP_MS, ROAM_DELAY_MS, HOTSPOT_NAMES, LAMP_ANCHOR,
  parseScene, sceneClips, actionName, sampleLife, pointInPolygon,
} from '../room/lib/scene.mjs'
import {
  POKE_LINES, POKE_TIRED_LINES, POKE_DAY_LIMIT, POKE_STREAK_MS, WAKE_TAPS, WAKE_TAP_WINDOW_MS, WAKE_LINE, WAKE_SIT_MS, WAKE_ACTION, SLEEP_TAP_LINE, WAKE_PHONE_LINE,
  REACTION_SPEED, REACTION_HOLD_MS, REACTION_HALF_SHARE, LAMP_STORY_DELAY_MS, LAMP_STORY_COOLDOWN_MS, LAMP_STORY_LINE, LAMP_GRUMBLE_LINE, LAMP_DESK_LINE, LAMP_LINES, LAMP_PRESS_FALLBACK_MS,
  PHONE_LINES, PHONE_SCREEN_MS, LAPTOP_SCREEN_MS, INTERACT_KINDS,
  dayKey, pickLine, hotspotAt, polygonBox, inRect, maskHit, alphaMask, createPokes, pokeStep, reactionPlan, pickAction,
  createLamp, lampIsOn, lampRoutine, lampUserToggle, lampPress, lampTick, lampStoryDone, lampNextAt,
  wakeErrand, lampErrand, errandStep, errandArrive, errandAdvance, phoneScreen, laptopText,
} from '../room/lib/interact.mjs'
import { SOUND_VOLUME, SOUND_NAMES, soundGain, toneSpec, createSoundPlayer } from '../room/lib/sound.mjs'
import { INTERACT_DEBOUNCE_MS, INTERACT_RETRY_MS, normalizeInteractions, addInteraction, mergeInteractions, hasInteractions } from '../lib/room.mjs'
import { mapStatus, extractNote, statusLive } from '../lib/state.mjs'
import { read, roomRenderer, renderer, main } from './harness.mjs'

const raw = () => JSON.parse(read(SCENE_FILE))
/** 正式场景去掉 reactions / actions / lamp（2026-11-10 起正式场景里登记了被戳片和按灯片）：测「没登记时用循环顶着」那条路用它。 */
const bare = () => { const { reactions, actions, lamp, ...rest } = raw(); return rest }
/** 去掉片子和姿势图的灯灭版，保留旧场景「滤镜压暗、整段播完再按灯」的覆盖。 */
const withoutOff = (json = raw()) => {
  for (const entry of [...json.transitions, ...Object.values(json.loops), ...Object.values(json.reactions ?? {}), ...Object.values(json.actions ?? {}).flat(), ...(json.lamp ? [json.lamp] : [])]) {
    delete entry.off; delete entry.toOff
  }
  for (const pose of Object.values(json.poses)) delete pose.off
  return json
}
const scene = parseScene(raw())
const rnd = () => 0.5
const plain = (v) => JSON.parse(JSON.stringify(v))
const BED_POKE = { clip: 'clips/bed-poke.webm', ms: 5000, peakMs: 2400, rect: [876, 264, 602, 602], alpha: true }
const STRETCH = { clip: 'clips/bed-stretch.webm', ms: 5000, rect: [876, 264, 602, 602], alpha: true }
const WHALE = { clip: 'clips/bed-whale.webm', ms: 5000, rect: [876, 264, 602, 602], alpha: true, name: 'whale' }
const DESK_LAMP = { clip: 'clips/desk-lamp.webm', ms: 4000, toggleMs: 1800, rect: [342, 144, 382, 494], alpha: true }

// ───────── scene2.json 新字段 ─────────

test('scene: hotspots / reactions / actions / lamp parse; names and shapes are checked with Chinese messages; sceneClips lists every clip', () => {
  const sc = parseScene({ ...raw(), reactions: { bed: BED_POKE, comment: '说明' }, actions: { bed: [STRETCH, WHALE] }, lamp: DESK_LAMP })
  assert.deepEqual(plain(sc.reactions.bed), { anchor: 'bed', ...BED_POKE })
  assert.deepEqual(sc.actions.bed.map((a) => a.name), ['bed-stretch', 'whale'], 'name 省略时用文件名')
  assert.equal(actionName('clips/window-touch.webm'), 'window-touch')
  assert.deepEqual(plain(sc.lamp), { anchor: LAMP_ANCHOR, ...DESK_LAMP })
  assert.deepEqual(Object.keys(sc.hotspots), ['lamp', 'phone', 'laptop', 'window'])
  assert.equal(sc.hotspots.lamp.polygon.length, 4, 'rect 展开成四个点')
  assert.ok(sceneClips(sc).includes('clips/bed-poke.webm') && sceneClips(sc).includes('clips/bed-whale.webm') && sceneClips(sc).includes('clips/desk-lamp.webm'))
  const empty = parseScene(bare())
  assert.deepEqual([empty.reactions, empty.actions, empty.lamp], [{}, {}, null], '省略 = 没有')
  const real = parseScene(raw())
  assert.deepEqual(Object.keys(real.reactions).sort(), ['bed', 'desk', 'phone', 'rug', 'sleep', 'window'], '正式场景：六处都有被戳片（2026-11-10）')
  assert.ok(real.lamp && real.lamp.toggleMs > 0 && real.lamp.toggleMs < real.lamp.ms, '正式场景：按灯片')
  const bad = (patch, pattern) => assert.throws(() => parseScene({ ...raw(), ...patch }), pattern)
  bad({ reactions: { attic: BED_POKE } }, /reactions\.attic 不是锚点/)
  bad({ reactions: { bed: { ...BED_POKE, peakMs: undefined } } }, /reactions\.bed\.peakMs/)
  bad({ reactions: { bed: { ...BED_POKE, peakMs: 9000 } } }, /peakMs（9000）不能超过片长/)
  bad({ actions: { bed: STRETCH } }, /actions\.bed 要是数组/)
  bad({ actions: { bed: [STRETCH, { ...WHALE, name: 'bed-stretch' }] } }, /actions\.bed 里小动作 "bed-stretch" 重名/)
  bad({ actions: { bed: [{ ...STRETCH, clip: '../x.webm' }] } }, /actions\.bed\[0\] 的 clip/)
  bad({ lamp: { ...DESK_LAMP, toggleMs: 5000 } }, /lamp\.toggleMs 要在 0 和片长/)
  bad({ lamp: { ...DESK_LAMP, anchor: 'attic' } }, /lamp\.anchor 不是锚点/)
  bad({ hotspots: { sofa: { rect: [0, 0, 1, 1] } } }, /hotspots\.sofa 不认识/)
  bad({ hotspots: { lamp: { rect: [0, 0, 0, 1] } } }, /hotspots\.lamp 的 rect/)
  bad({ hotspots: { lamp: { polygon: [[0, 0], [1, 1]] } } }, /hotspots\.lamp\.polygon 至少要 3 个点/)
})

test('committed scene: the four furniture hotspots are inside the stage, do not overlap each other, and none of them covers her bed pose', () => {
  assert.deepEqual(Object.keys(scene.hotspots).sort(), [...HOTSPOT_NAMES].sort())
  const boxes = Object.fromEntries(Object.entries(scene.hotspots).map(([n, h]) => [n, polygonBox(h.polygon)]))
  for (const [name, [x, y, w, h]] of Object.entries(boxes)) assert.ok(x >= 0 && y >= 0 && x + w <= scene.width && y + h <= scene.height, `${name} 在舞台里`)
  const names = Object.keys(boxes)
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = boxes[names[i]], b = boxes[names[j]]
    assert.ok(!(a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1]), `${names[i]} 和 ${names[j]} 不重叠`)
  }
  assert.equal(hotspotAt(scene, 375, 290), 'lamp', 'ambient.lamp 的中心就是台灯')
  assert.equal(hotspotAt(scene, 865, 340), 'phone')
  assert.equal(hotspotAt(scene, 480, 310), 'laptop')
  assert.equal(hotspotAt(scene, 800, 100), 'window')
  assert.equal(hotspotAt(scene, 1200, 900), null)
  const bed = scene.poses.bed.rect
  for (const [name, [x, y, w, h]] of Object.entries(boxes)) assert.ok(!(x < bed[0] + bed[2] && x + w > bed[0] && y < bed[1] + bed[3] && y + h > bed[1]) || name === 'phone' || name === 'window', `${name} 不盖着床沿的她`)
})

// ───────── lib/interact.mjs ─────────

test('pokeStep: 嘿嘿 → 痒 → 别戳啦 within a streak; a pause starts over; past 30 a day the tired lines rotate; nothing is counted twice', () => {
  const day = '2026-11-09'
  let p = createPokes()
  const lines = []
  for (let i = 0; i < 4; i++) { const r = pokeStep(p, { now: i * 1000, day }); p = r.pokes; lines.push(r.line); assert.equal(r.wake, false) }
  assert.deepEqual(lines, ['嘿嘿', '痒', '别戳啦', '别戳啦'])
  assert.equal(p.dayCount, 4)
  let r = pokeStep(p, { now: 4000 + POKE_STREAK_MS, day })
  assert.equal(r.line, POKE_LINES[0], '隔了 8 秒：重新从「嘿嘿」开始')
  p = r.pokes
  for (let i = p.dayCount; i < POKE_DAY_LIMIT; i++) p = pokeStep(p, { now: 100_000 + i * 100, day }).pokes
  assert.equal(p.dayCount, POKE_DAY_LIMIT)
  const tired = []
  for (let i = 0; i < POKE_TIRED_LINES.length + 1; i++) { r = pokeStep(p, { now: 200_000 + i * 100, day }); p = r.pokes; tired.push(r.line) }
  assert.deepEqual(tired, [...POKE_TIRED_LINES, POKE_TIRED_LINES[0]], '第 31 次起不耐烦，轮着说')
  r = pokeStep(p, { now: 300_000, day: '2026-11-10' })
  assert.equal(r.pokes.dayCount, 1, '第二天重新数')
  assert.equal(r.line, '嘿嘿')
  assert.equal(dayKey(new Date(2026, 10, 9, 23, 59).getTime()), '2026-11-09')
})

test('pokeStep asleep: the first two taps only make her stir, the third within 10 s wakes her; slow taps never add up', () => {
  let p = createPokes()
  let r = pokeStep(p, { now: 0, asleep: true })
  assert.deepEqual([r.line, r.wake], [SLEEP_TAP_LINE, false])
  r = pokeStep(r.pokes, { now: 3000, asleep: true })
  assert.deepEqual([r.line, r.wake], [SLEEP_TAP_LINE, false])
  r = pokeStep(r.pokes, { now: 6000, asleep: true })
  assert.deepEqual([r.line, r.wake], [null, true], '第三下醒了，台词到了床沿再说')
  assert.deepEqual(r.pokes.taps, [], '醒了清零')
  // 慢慢戳：每下隔 6 秒，窗口里凑不齐三下
  p = createPokes()
  for (let i = 0; i < 6; i++) { r = pokeStep(p, { now: i * 6000, asleep: true }); p = r.pokes; assert.equal(r.wake, false, `第 ${i + 1} 下`) }
  assert.equal(p.taps.length, 2)
  assert.equal(WAKE_TAPS, 3)
  assert.equal(WAKE_TAP_WINDOW_MS, 10_000)
  // 醒着戳一下，之前睡着时攒的那几下作废
  r = pokeStep(p, { now: 100_000, asleep: false })
  assert.deepEqual(r.pokes.taps, [])
})

test('reactionPlan: speed 0.8–1.2, full or first half, total time covers forward + hold + reverse', () => {
  const r = { clip: 'x.webm', ms: 5000, peakMs: 2400 }
  const full = reactionPlan(r, () => 0.5)
  assert.deepEqual(full, { speed: 1, end: 2400, holdMs: REACTION_HOLD_MS, half: false, totalMs: 4800 + REACTION_HOLD_MS })
  const half = reactionPlan(r, () => 0)
  assert.deepEqual([half.speed, half.end, half.half], [REACTION_SPEED[0], 1200, true])
  const fast = reactionPlan(r, () => 0.999)
  assert.ok(fast.speed <= REACTION_SPEED[1] && fast.speed > 1.19 && !fast.half)
  for (let i = 0; i < 50; i++) { const s = reactionPlan(r, Math.random).speed; assert.ok(s >= REACTION_SPEED[0] && s <= REACTION_SPEED[1]) }
  assert.ok(REACTION_HALF_SHARE > 0 && REACTION_HALF_SHARE < 1)
})

test('pickAction: never the same clip twice in a row (unless it is the only one)', () => {
  const acts = [{ name: 'a' }, { name: 'b' }, { name: 'c' }]
  let last = null
  for (let i = 0; i < 40; i++) { const a = pickAction(acts, last, Math.random); assert.notEqual(a.name, last); last = a.name }
  assert.equal(pickAction([{ name: 'only' }], 'only', rnd).name, 'only')
  assert.equal(pickAction([], null, rnd), null)
  assert.equal(pickAction(acts, 'a', () => 0).name, 'b')
})

test('lamp state machine: routine vs user; awake → glance; at the desk turned off → press back; asleep turned on → story after 20–60 s, within 10 min → grumble; routine switch drops the user setting', () => {
  let l = createLamp()
  assert.equal(lampIsOn(l), true)
  l = lampRoutine(l, true)
  assert.equal(lampIsOn(l), false, '作息睡觉：熄灯')
  // 醒着：用户关灯 → 看一眼；再开 → 看一眼，回到跟作息（user 清掉）
  l = lampRoutine(createLamp(), false)
  let r = lampUserToggle(l, { now: 0, random: rnd })
  assert.deepEqual([r.on, r.reaction, lampIsOn(r.lamp)], [false, 'glance', false])
  r = lampUserToggle(r.lamp, { now: 1000, random: rnd })
  assert.deepEqual([r.on, r.reaction, r.lamp.user], [true, 'glance', null])
  // 在书桌干活时被关灯：伸手按回来
  r = lampUserToggle(l, { now: 0, atDesk: true, random: rnd })
  assert.deepEqual([r.on, r.reaction], [false, 'press-back'])
  const pressed = lampPress(r.lamp)
  assert.deepEqual([lampIsOn(pressed), pressed.user], [true, null], '按回来：又跟作息了')
  assert.equal(lampUserToggle(pressed, { now: 0, atDesk: true, random: rnd }).reaction, 'press-back')
  assert.equal(lampUserToggle(lampPress(r.lamp), { now: 0, atDesk: true, random: rnd }).on, false)
  // 睡着：开灯 → 小剧情，等 40 秒（random 0.5）
  l = lampRoutine(createLamp(), true)
  r = lampUserToggle(l, { now: 10_000, sleeping: true, random: rnd })
  assert.deepEqual([r.on, r.reaction, lampIsOn(r.lamp)], [true, 'story', true])
  assert.equal(lampNextAt(r.lamp), 10_000 + (LAMP_STORY_DELAY_MS[0] + LAMP_STORY_DELAY_MS[1]) / 2)
  assert.equal(lampUserToggle(r.lamp, { now: 11_000, sleeping: true, random: rnd }).reaction, null, '等着的时候关掉：小剧情取消')
  assert.equal(lampUserToggle(r.lamp, { now: 11_000, sleeping: true, random: rnd }).lamp.story, null)
  assert.equal(lampTick(r.lamp, 20_000).start, false, '还没到')
  const t = lampTick(r.lamp, lampNextAt(r.lamp))
  assert.deepEqual([t.start, t.lamp.story.phase, t.lamp.lastStoryAt], [true, 'errand', lampNextAt(r.lamp)])
  assert.equal(lampUserToggle(t.lamp, { now: 60_000, sleeping: true, random: rnd }).reaction, null, '在演的时候再点：不理')
  // 她按灭、躺回去；10 分钟内再开只翻身
  let done = lampStoryDone(lampPress(t.lamp))
  assert.deepEqual([lampIsOn(done), done.story], [false, null])
  r = lampUserToggle(done, { now: done.lastStoryAt + LAMP_STORY_COOLDOWN_MS - 1, sleeping: true, random: rnd })
  assert.deepEqual([r.reaction, lampIsOn(r.lamp)], ['grumble', true], '灯留着亮')
  r = lampUserToggle(done, { now: done.lastStoryAt + LAMP_STORY_COOLDOWN_MS, sleeping: true, random: rnd })
  assert.equal(r.reaction, 'story', '10 分钟后再开重新演')
  // 作息切换：用户开的灯失效
  const woke = lampRoutine(lampUserToggle(done, { now: 0, sleeping: true, random: rnd }).lamp, false)
  assert.deepEqual([woke.user, lampIsOn(woke)], [null, true])
  assert.equal(lampRoutine(woke, false), woke, '没变就原样')
  assert.ok(LAMP_LINES.on.length && LAMP_LINES.off.length && LAMP_STORY_LINE && LAMP_GRUMBLE_LINE && LAMP_DESK_LINE)
})

test('errands: waking up sits on the bed (stretch, line, 30 s) then back to sleep; the lamp story goes bed → desk (press) → bed → sleep', () => {
  let e = wakeErrand(1000)
  assert.deepEqual(errandStep(e), { target: HOME, action: WAKE_ACTION, line: WAKE_LINE, stayMs: WAKE_SIT_MS })
  e = errandArrive(e, 2000)
  assert.equal(e.arrivedAt, 2000)
  assert.equal(errandArrive(e, 3000).arrivedAt, 2000, '到了只记一次')
  e = errandAdvance(e)
  assert.deepEqual([e.index, e.arrivedAt, errandStep(e).target], [1, null, 'sleep'])
  assert.equal(errandAdvance(e), null, '办完了：作息接管')
  const l = lampErrand(0)
  assert.deepEqual(l.steps.map((s) => s.target), [HOME, LAMP_ANCHOR, HOME, 'sleep'])
  assert.equal(l.steps[0].line, LAMP_STORY_LINE)
  assert.equal(l.steps[1].lamp, true)
  assert.equal(errandStep(null), null)
  assert.equal(errandAdvance(null), null)
})

test('screens: the phone shows the time and the first 20 characters of the latest message; the laptop shows her task or the desktop', () => {
  const at = new Date(2026, 10, 9, 9, 5).getTime()
  assert.deepEqual(phoneScreen(at, null), { time: '09:05', text: null })
  assert.deepEqual(phoneScreen(at, '  啾啾在房间里干嘛呢  '), { time: '09:05', text: '啾啾在房间里干嘛呢' })
  assert.equal(phoneScreen(at, '一二三四五六七八九十一二三四五六七八九十二十一').text, '一二三四五六七八九十一二三四五六七八九十…')
  assert.equal(laptopText({ live: null, state: 'idle' }), null, '闲着：桌面')
  assert.equal(laptopText({ live: null, state: 'watch' }), '在忙呢')
  assert.equal(laptopText({ live: { phase: 'researching', detail: '在调研：帮我装个 PDF 技能' }, state: 'idle' }), '在调研：帮我装个 PDF 技能')
  assert.equal(laptopText({ live: { phase: 'drawing', detail: null }, state: 'idle' }), '在画画')
  assert.equal(laptopText({ live: { phase: 'idle', detail: null }, state: 'idle' }), null)
  assert.ok(PHONE_SCREEN_MS === 5000 && LAPTOP_SCREEN_MS === 5000)
})

test('hit testing: maskHit follows the alpha channel inside the rect and falls back to the rect without a mask; polygonBox / inRect / pickLine', () => {
  // 4×4 的图：只有右下 2×2 不透明
  const rgba = new Uint8ClampedArray(4 * 4 * 4)
  for (let y = 2; y < 4; y++) for (let x = 2; x < 4; x++) rgba[(y * 4 + x) * 4 + 3] = 255
  const mask = alphaMask(4, 4, rgba)
  const rect = [100, 200, 40, 40]
  assert.equal(maskHit(mask, rect, 105, 205), false, '左上透明')
  assert.equal(maskHit(mask, rect, 135, 235), true, '右下不透明')
  assert.equal(maskHit(mask, rect, 99, 205), false, '框外')
  assert.equal(maskHit(null, rect, 105, 205), true, '没有像素：按矩形')
  assert.equal(maskHit(false, rect, 105, 205), true)
  assert.deepEqual(polygonBox([[10, 20], [30, 20], [30, 50], [10, 50]]), [10, 20, 20, 30])
  assert.ok(inRect([0, 0, 10, 10], 9.9, 0) && !inRect([0, 0, 10, 10], 10, 0))
  assert.equal(pickLine(['a', 'b'], () => 0.99), 'b')
  assert.equal(pickLine([], rnd), null)
  assert.ok(pointInPolygon(scene.hotspots.window.polygon, [800, 100]))
  assert.deepEqual(INTERACT_KINDS, ['poke', 'lamp', 'phone', 'laptop', 'window'])
})

// ───────── lib/sound.mjs ─────────

test('sound: gain is 0.3 by default, halved while she sleeps, 0 when disabled or unfocused; every sound has a recipe; the player is silent without an AudioContext', () => {
  assert.equal(soundGain(), SOUND_VOLUME)
  assert.equal(soundGain({ asleep: true }), SOUND_VOLUME / 2)
  assert.equal(soundGain({ enabled: false }), 0)
  assert.equal(soundGain({ focused: false }), 0)
  assert.equal(soundGain({ volume: 2 }), 1, '夹在 0–1')
  for (const name of SOUND_NAMES) { const spec = toneSpec(name); assert.ok(spec.tones.length, name); for (const t of spec.tones) assert.ok(t.ms > 0 && t.from > 0 && t.gain > 0) }
  assert.equal(toneSpec('click').noise.bandpassHz, 2600, '咔哒带一下噪声')
  assert.equal(toneSpec('nope'), null)
  const silent = createSoundPlayer({ AudioContextClass: null })
  assert.equal(silent.play('poke'), false)
  assert.equal(silent.rain(true), false)
  assert.equal(silent.hasContext(), false)
  // 假的 AudioContext：数搭了几个节点
  const made = []
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} })
  const node = (kind) => { const n = { kind, connect() {}, start() {}, stop() {}, frequency: param(), gain: param(), Q: param(), type: '', loop: false, buffer: null }; made.push(n); return n }
  class FakeContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {} }
    createGain() { return node('gain') }
    createOscillator() { return node('osc') }
    createBufferSource() { return node('source') }
    createBiquadFilter() { return node('filter') }
    createBuffer(_c, frames) { return { duration: frames / this.sampleRate, getChannelData: () => new Float32Array(frames) } }
  }
  const player = createSoundPlayer({ AudioContextClass: FakeContext })
  assert.equal(player.play('poke'), true)
  assert.equal(made.filter((n) => n.kind === 'osc').length, 2, '啾 = 两个振荡器')
  assert.equal(player.play('click'), true)
  assert.ok(made.some((n) => n.kind === 'filter'), '咔哒经过带通')
  assert.equal(player.rain(true), true)
  assert.equal(player.raining(), true)
  assert.equal(player.rain(false), false)
  player.setGain(0)
  assert.equal(player.play('ding'), false, '静音时不出声')
  assert.equal(player.gain(), 0)
})

// ───────── 房间页 ─────────

async function page(options = {}) {
  const ui = roomRenderer({ sceneJson: raw(), random: rnd, ...options })
  await ui.settled()
  return ui
}
const clipping = (ui) => { const c = ui.demo().clipping(); return c ? { ...c, kind: ui.stage.dataset.clipKind ?? null } : null }
const playThrough = (ui) => { ui.clip.fire('canplay'); ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS + FADE_MS) }
/** 已经 canplay 的片：播到结束、淡出 */
const playThroughEnd = (ui) => { ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS + FADE_MS) }
const center = (ui) => { const [x, y, w, h] = ui.demo().her().rect; return [x + w / 2, y + h / 2] }
const bubbleText = (ui) => (ui.bubble.classList.contains('show') ? ui.text.textContent : null)
const spot = (name) => { const [x, y, w, h] = polygonBox(scene.hotspots[name].polygon); return [x + w / 2, y + h / 2] }
/** 把她安顿到 life 定的地方（播完过渡片） */
const settleTo = (ui, life) => { ui.demo().life(life); for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui) }
/** 过 ms 毫秒，中途排到的小动作 / 循环 / 反应片都播完（不然 2 秒没 canplay 会被当成坏片）；碰到过渡片就停下来，返回已经过了多久 */
const advanceWithLoops = (ui, ms, step = 500) => {
  let passed = 0
  while (passed < ms) {
    const c = clipping(ui)
    if (c && c.kind === 'transition') return passed
    if (c) { playThrough(ui); passed += CLIP_FADE_MS + FADE_MS; continue }
    ui.time.advance(step)
    passed += step
  }
  return passed
}

test('room page: hovering marks her and the hotspots; poking plays the loop as a stand-in, a second click mid-clip is ignored, the lines change, every poke is reported', async () => {
  const ui = await page({ sceneJson: bare() })
  assert.equal(ui.demo().place().anchor, HOME)
  const [cx, cy] = center(ui)
  assert.equal(ui.demo().hover(cx, cy), 'her')
  assert.ok(ui.stage.classList.contains('hover-her') && !ui.stage.classList.contains('hover-spot'))
  assert.equal(ui.demo().hover(...spot('lamp')), 'lamp')
  assert.ok(ui.stage.classList.contains('hover-spot') && !ui.stage.classList.contains('hover-her'))
  assert.equal(ui.stage.dataset.hover, 'lamp')
  assert.equal(ui.demo().hover(5, 5), null)
  assert.equal(ui.stage.dataset.hover, undefined)
  // 左键戳她：没登记反应片，播床沿的循环顶着；气泡「嘿嘿」；报了一次
  assert.equal(ui.demo().click(cx, cy), 'poke')
  assert.deepEqual(clipping(ui), { from: HOME, to: HOME, clip: 'clips/bed-loop.webm', file: 'clips/bed-loop.webm', target: HOME, phase: 'loading', kind: 'loop' })
  assert.equal(bubbleText(ui), POKE_LINES[0])
  assert.deepEqual(ui.interactions, ['poke'])
  ui.clip.fire('canplay')
  assert.equal(ui.demo().click(cx, cy), 'ignored', '播放中再点完全忽略')
  assert.deepEqual(ui.interactions, ['poke'], '不计数')
  assert.equal(bubbleText(ui), POKE_LINES[0], '不换台词')
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(clipping(ui), null)
  assert.equal(ui.demo().click(cx, cy), 'poke')
  assert.equal(bubbleText(ui), POKE_LINES[1], '连戳第二下：痒')
  playThrough(ui)
  ui.demo().click(cx, cy)
  assert.equal(bubbleText(ui), POKE_LINES[2])
  assert.deepEqual(ui.interactions, ['poke', 'poke', 'poke'])
  assert.equal(ui.demo().pokes().streak, 3)
  // 点别处什么都不做
  assert.equal(ui.demo().click(5, 5), null)
  assert.equal(ui.interactions.length, 3)
})

test('room page: a registered reaction clip plays forward to the peak at a random speed, holds, then plays on through the baked reverse half (no scrubbing); walking / transition clips ignore clicks', async () => {
  const ui = await page({ sceneJson: { ...raw(), reactions: { bed: BED_POKE } } })
  const [cx, cy] = center(ui)
  assert.equal(ui.demo().click(cx, cy), 'poke')
  const c = clipping(ui)
  assert.deepEqual([c.clip, c.kind], ['clips/bed-poke.webm', 'reaction'])
  ui.clip.fire('canplay')
  assert.equal(ui.clip.playbackRate, 1, 'random 0.5 → 1.0 倍速')
  assert.equal(ui.clip.plays, 1)
  ui.time.advance(BED_POKE.peakMs + 5)
  assert.equal(ui.clip.pauses, 1, '到高点停住')
  assert.equal(Math.round(ui.clip.currentTime * 1000), BED_POKE.peakMs, '替身的时钟不走，对齐到高点')
  ui.time.advance(REACTION_HOLD_MS)
  assert.equal(ui.clip.plays, 2, '停完接着往下放：倒回姿势那半烘在片子里，不一格格往回拨')
  assert.equal(Math.round(ui.clip.currentTime * 1000), BED_POKE.peakMs, '整段：从高点接着放，不跳')
  ui.time.advance(500)
  assert.equal(clipping(ui)?.kind, 'reaction', '放到片尾前不收')
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(clipping(ui), null, '收尾')
  assert.equal(ui.demo().place().anchor, HOME)
  // 过渡片播放中：指针不变手型、点她不理会
  ui.demo().roam('rug', 600_000)
  assert.equal(clipping(ui).kind, 'transition')
  assert.equal(ui.demo().hover(cx, cy), null)
  assert.equal(ui.demo().click(cx, cy), null)
  assert.deepEqual(ui.interactions, ['poke'])
})

test('room page: the "half" draw pauses at half the peak, then jumps to the mirrored frame (clip length − end) and plays on', async () => {
  const ui = await page({ sceneJson: { ...raw(), reactions: { bed: BED_POKE } }, random: () => 0 })
  const [cx, cy] = center(ui)
  assert.equal(ui.demo().click(cx, cy), 'poke')
  ui.clip.fire('canplay')
  assert.equal(ui.clip.playbackRate, 0.8, 'random 0 → 最慢')
  const end = BED_POKE.peakMs / 2
  ui.time.advance(end / 0.8 + 5)
  assert.equal(ui.clip.pauses, 1)
  assert.equal(Math.round(ui.clip.currentTime * 1000), end, '只到一半就停')
  ui.time.advance(REACTION_HOLD_MS)
  assert.equal(Math.round(ui.clip.currentTime * 1000), BED_POKE.ms - end, '跳到镜像位置（那一帧和停住的一样）再接着放')
  assert.equal(ui.clip.plays, 2)
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(clipping(ui), null)
})

test('room page (real scene, 2026-11-10): poking her on the bed plays the registered reaction clip, marked as a reaction', async () => {
  const ui = await page()
  const [cx, cy] = center(ui)
  assert.equal(ui.demo().click(cx, cy), 'poke')
  const c = clipping(ui)
  assert.deepEqual([c.clip, c.kind, c.from, c.to], ['clips/bed-poke.webm', 'reaction', HOME, HOME])
  assert.equal(ui.demo().click(cx, cy), 'ignored', '反应片播放中再点忽略')
})

test('room page: three taps within 10 s wake her — sleep → bed, stretch if registered, 「……叫我干嘛」, 30 s, then back to sleep; taps during the stir clip still count', async () => {
  const ui = await page({ sceneJson: { ...bare(), actions: { bed: [STRETCH] } } })
  settleTo(ui, sampleLife(Date.now(), { phase: 'sleep' }))
  assert.equal(ui.demo().place().anchor, 'sleep')
  const [cx, cy] = center(ui)
  assert.equal(ui.demo().click(cx, cy), 'stir')
  assert.deepEqual([clipping(ui).clip, clipping(ui).kind], ['clips/sleep-loop.webm', 'loop'], '没有被戳片：翻身用睡觉循环顶着')
  assert.equal(bubbleText(ui), SLEEP_TAP_LINE)
  ui.clip.fire('canplay')
  ui.time.advance(1000)
  assert.equal(ui.demo().click(cx, cy), 'stir', '翻身播着的第二下也算')
  ui.time.advance(1000)
  assert.equal(ui.demo().click(cx, cy), 'wake')
  ui.time.advance(CLIP_FADE_MS + FADE_MS + 20)
  assert.deepEqual([clipping(ui).from, clipping(ui).to], ['sleep', HOME], '第三下：坐起来')
  assert.deepEqual(plain(ui.demo().errand()), { kind: 'wake', index: 0, target: HOME })
  playThrough(ui)
  assert.equal(ui.demo().place().anchor, HOME)
  assert.equal(bubbleText(ui), WAKE_LINE)
  assert.deepEqual([clipping(ui).clip, clipping(ui).kind], ['clips/bed-stretch.webm', 'loop'], '到床沿先伸懒腰')
  playThrough(ui)
  const sat = advanceWithLoops(ui, WAKE_SIT_MS + 5000)
  assert.ok(sat >= WAKE_SIT_MS - 1500 && sat <= WAKE_SIT_MS + 1500, `坐了约 30 秒（${sat}）`)
  assert.deepEqual([clipping(ui).from, clipping(ui).to], [HOME, 'sleep'], '坐够 30 秒躺回去')
  playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'sleep')
  assert.equal(ui.demo().errand(), null, '作息接管')
  assert.deepEqual(ui.interactions, ['poke', 'poke', 'poke'])
})

test('room page: poking her while she reads in bed replays the phone loop and says 等下', async () => {
  const ui = await page()
  settleTo(ui, sampleLife(Date.now(), { phase: 'sleep' }))
  ui.demo().incoming()
  playThrough(ui)
  assert.equal(ui.demo().place().anchor, WAKE)
  const [cx, cy] = center(ui)
  assert.equal(ui.demo().click(cx, cy), 'phone-busy')
  assert.equal(bubbleText(ui), WAKE_PHONE_LINE)
  assert.equal(clipping(ui).clip, 'clips/wake-loop.webm')
  assert.deepEqual(ui.interactions, ['poke'])
  assert.notEqual(ui.demo().at(...spot('phone')), 'phone', '手机在她手里：床头柜上没有手机可点（替身没有像素，这里命中的是她的矩形）')
})

test('room page lamp: clicking toggles the glow and the desk dimming; awake she glances with a line; the user setting survives until the routine switches', async () => {
  const ui = await page({ sceneJson: bare() })
  const lampPt = spot('lamp')
  assert.ok(!ui.stage.classList.contains('lamp-off'))
  assert.equal(ui.demo().click(...lampPt), 'glance')
  assert.ok(ui.stage.classList.contains('lamp-off') && ui.lamp.classList.contains('off'), '关了')
  assert.ok(LAMP_LINES.off.includes(bubbleText(ui)))
  assert.equal(clipping(ui).kind, 'loop', '看一眼：复用这一处的片（没有被戳片就是循环）')
  assert.deepEqual(ui.interactions, ['lamp'])
  playThrough(ui)
  assert.ok(ui.stage.classList.contains('lamp-off'), '她在别处：灯保持你设的')
  ui.demo().life(sampleLife(Date.now(), { phase: 'day', kind: 'idle' }))
  assert.ok(ui.stage.classList.contains('lamp-off'), '作息没切换（一直醒着）：还关着')
  assert.equal(ui.demo().click(...lampPt), 'glance')
  assert.ok(!ui.stage.classList.contains('lamp-off'))
  assert.ok(LAMP_LINES.on.includes(bubbleText(ui)))
  playThrough(ui)
  ui.demo().click(...lampPt) // 关
  playThrough(ui)
  assert.equal(ui.demo().lamp().user, false)
  settleTo(ui, sampleLife(Date.now(), { phase: 'sleep' }))
  assert.equal(ui.demo().lamp().user, null, '入睡：作息切换，用户设的失效')
  assert.ok(ui.stage.classList.contains('lamp-off'))
})

test('room page lamp: switched off while she works at the desk → 「黑着怎么干活」 and she presses it back on (lamp clip when registered, with the toggle at toggleMs)', async () => {
  const ui = await page({ sceneJson: { ...bare(), lamp: DESK_LAMP } })
  settleTo(ui, sampleLife(Date.now(), { phase: 'day', kind: 'reply' }))
  assert.equal(ui.demo().place().anchor, 'desk')
  assert.equal(ui.demo().click(...spot('lamp')), 'press-back')
  assert.ok(ui.stage.classList.contains('lamp-off'))
  assert.equal(bubbleText(ui), LAMP_DESK_LINE)
  assert.deepEqual([clipping(ui).clip, clipping(ui).kind], ['clips/desk-lamp.webm', 'loop'], '伸手按灯的片')
  assert.equal(ui.stage.dataset.clipDesk, '1', '没登记按灯的灯灭版时保留书桌滤镜')
  ui.clip.fire('canplay')
  ui.time.advance(DESK_LAMP.toggleMs - 10)
  assert.ok(ui.stage.classList.contains('lamp-off'), '手还没碰到灯')
  ui.time.advance(20)
  assert.ok(!ui.stage.classList.contains('lamp-off'), '碰到灯的那一帧亮了')
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(clipping(ui), null)
  assert.equal(ui.demo().place().anchor, 'desk')
  // 没登记按灯片：等一下直接亮
  const plainUi = await page({ sceneJson: bare() })
  settleTo(plainUi, sampleLife(Date.now(), { phase: 'day', kind: 'reply' }))
  assert.equal(plainUi.demo().click(...spot('lamp')), 'press-back')
  assert.ok(plainUi.stage.classList.contains('lamp-off'))
  plainUi.time.advance(LAMP_PRESS_FALLBACK_MS + 10)
  assert.ok(!plainUi.stage.classList.contains('lamp-off'))
})

for (const kind of ['loop', 'reaction']) {
  test(`room page lamp without off variants: switched off during a desk ${kind} → the lamp stays off, she reaches for it once that clip ends (no silent re-light)`, async () => {
    const ui = await page({ sceneJson: withoutOff({ ...raw(), lamp: DESK_LAMP }) })
    settleTo(ui, sampleLife(Date.now(), { phase: 'day', kind: 'reply' }))
    assert.ok(kind === 'loop' ? ui.demo().loop() : ui.demo().poke(), '书桌前的原地片播起来')
    ui.clip.fire('canplay')
    const loopClip = clipping(ui).clip
    assert.notEqual(loopClip, DESK_LAMP.clip)
    assert.equal(ui.demo().click(...spot('lamp')), 'press-back')
    assert.equal(bubbleText(ui), LAMP_DESK_LINE)
    ui.time.advance(LAMP_PRESS_FALLBACK_MS + 200)
    assert.ok(ui.stage.classList.contains('lamp-off'), '循环还在播：灯不能自己亮回来')
    assert.equal(clipping(ui).clip, loopClip, '不打断正在播的这段')
    assert.equal(clipping(ui).phase, 'playing')
    assert.equal(ui.stage.dataset.clipDesk, '1')
    assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'on', '旧姿势图由滤镜压暗')
    ui.clip.fire('ended')
    ui.time.advance(CLIP_FADE_MS + FADE_MS)
    assert.deepEqual([clipping(ui)?.clip, clipping(ui)?.kind], [DESK_LAMP.clip, 'loop'], '循环播完：接着播伸手按灯')
    assert.ok(ui.stage.classList.contains('lamp-off'))
    ui.clip.fire('canplay')
    ui.time.advance(DESK_LAMP.toggleMs + 10)
    assert.ok(!ui.stage.classList.contains('lamp-off'), '手碰到灯才亮')
    playThroughEnd(ui)
    assert.equal(clipping(ui), null)
  })
}

for (const kind of ['loop', 'reaction']) {
  test(`room page lamp with off poses: switching off during a desk ${kind} finishes it immediately and starts the press after the fade`, async () => {
    const ui = await page()
    settleTo(ui, sampleLife(0, { phase: 'day', kind: 'reply' }))
    assert.ok(kind === 'loop' ? ui.demo().loop() : ui.demo().poke())
    ui.clip.fire('canplay')
    ui.time.advance(CLIP_FADE_MS + 1)
    const file = kind === 'loop' ? 'clips/desk-loop.webm' : 'clips/desk-poke.webm'
    assert.equal(clipping(ui).file, file)
    assert.equal(ui.demo().tap('lamp'), 'press-back')
    assert.equal(bubbleText(ui), LAMP_DESK_LINE)
    assert.equal(clipping(ui).phase, 'ending', '无需 ended 事件就收掉正在播的片')
    assert.equal(ui.things()['pose-desk'].shown, '../assets/room2/poses/desk-off.png')
    assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'off')
    ui.time.advance(CLIP_FADE_MS - 1)
    assert.equal(clipping(ui).file, file, '先等收片的淡出')
    ui.time.advance(1)
    assert.equal(clipping(ui).file, 'clips/desk-lamp.off.webm', '收片后马上接着按灯，不等原片的片长')
    assert.equal(ui.clip.src, '../assets/room2/clips/desk-lamp.off.webm')
    assert.equal(ui.stage.dataset.clip, 'clips/desk-lamp.off.webm')
    assert.equal(ui.stage.dataset.clipDesk, '0')
    assert.equal(ui.stage.dataset.lamp, 'off')
    ui.clip.fire('canplay')
    ui.time.advance(scene.lamp.toggleMs - 1)
    assert.equal(ui.stage.dataset.lamp, 'off')
    ui.time.advance(1)
    assert.equal(ui.stage.dataset.lamp, 'on')
    assert.equal(clipping(ui).phase, 'playing', '切灯不打断带 toggleMs 的按灯片')
    assert.equal(clipping(ui).file, 'clips/desk-lamp.off.webm')
    playThroughEnd(ui)
    assert.equal(clipping(ui), null)
    assert.equal(ui.things()['pose-desk'].shown, '../assets/room2/poses/desk.png')
    assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'on')
  })

  for (const hasOffPose of [true, false]) {
    test(`room page lamp: switching on during a desk ${kind} ${hasOffPose ? 'finishes an off pose clip' : 'keeps an unregistered pose clip playing'}`, async () => {
      const json = raw()
      if (!hasOffPose) delete json.poses.desk.off // 片子仍登记 off：中断的条件是姿势图，而不是片子。
      const ui = await page({ sceneJson: json })
      ui.demo().tap('lamp'); playThrough(ui)
      ui.demo().go('desk'); playThrough(ui)
      assert.ok(kind === 'loop' ? ui.demo().loop() : ui.demo().poke())
      ui.clip.fire('canplay')
      ui.time.advance(CLIP_FADE_MS + 1)
      assert.equal(ui.demo().tap('lamp'), 'glance')
      assert.equal(ui.stage.dataset.lamp, 'on')
      assert.equal(clipping(ui).phase, hasOffPose ? 'ending' : 'playing')
      if (hasOffPose) {
        assert.equal(ui.things()['pose-desk'].shown, '../assets/room2/poses/desk.png')
        assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'on')
        ui.time.advance(CLIP_FADE_MS)
        assert.equal(clipping(ui), null)
      } else {
        ui.time.advance(LAMP_PRESS_FALLBACK_MS + 200)
        assert.equal(clipping(ui).phase, 'playing', '没登记姿势灯灭图，仍等 ended')
        playThroughEnd(ui)
      }
    })
  }
}

test('room page lamp: a failed lamp.off is remembered and the next press uses lamp.clip and the old desk filter', async () => {
  const ui = await page()
  settleTo(ui, sampleLife(0, { phase: 'day', kind: 'reply' }))
  ui.demo().tap('lamp')
  assert.equal(clipping(ui).file, 'clips/desk-lamp.off.webm')
  ui.clip.fire('error')
  assert.deepEqual([...ui.demo().failedClips()], ['clips/desk-lamp.off.webm'])
  assert.equal(ui.stage.dataset.lamp, 'off')
  ui.demo().tap('lamp'); playThrough(ui) // 自己点亮，再关，触发下一次伸手。
  assert.equal(ui.demo().tap('lamp'), 'press-back')
  assert.equal(clipping(ui).file, 'clips/desk-lamp.webm')
  assert.equal(ui.stage.dataset.clip, 'clips/desk-lamp.webm')
  assert.equal(ui.clip.src, '../assets/room2/clips/desk-lamp.webm')
  assert.equal(ui.stage.dataset.clipDesk, '1')
  ui.clip.fire('canplay')
  ui.time.advance(scene.lamp.toggleMs - 1)
  assert.equal(ui.stage.dataset.lamp, 'off')
  ui.time.advance(1)
  assert.equal(ui.stage.dataset.lamp, 'on')
  assert.equal(clipping(ui).phase, 'playing')
})

/** 从真正的「开灯干嘛」差事走到书桌，让灯亮着开始按（不用访问内部的 pressLamp）。 */
async function lampStoryAtDesk(sceneJson) {
  const ui = await page({ sceneJson })
  settleTo(ui, sampleLife(0, { phase: 'sleep' }))
  assert.equal(ui.demo().tap('lamp'), 'story')
  advanceWithLoops(ui, (LAMP_STORY_DELAY_MS[0] + LAMP_STORY_DELAY_MS[1]) / 2 + 5000)
  assert.equal(clipping(ui)?.to, HOME)
  playThrough(ui)
  assert.equal(clipping(ui)?.to, 'desk')
  playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'desk')
  return ui
}

for (const variant of ['registered', 'missing', 'failed']) {
  test(`room page lamp story: ${variant} lamp.toOff selects the correct file and switches only at toggleMs`, async () => {
    const json = raw()
    if (variant === 'missing') delete json.lamp.toOff
    const ui = await lampStoryAtDesk(json)
    if (variant === 'failed') {
      assert.equal(clipping(ui).file, 'clips/desk-lamp.to-off.webm')
      ui.clip.fire('error')
      assert.deepEqual([...ui.demo().failedClips()], ['clips/desk-lamp.to-off.webm'])
      // 失败后先走回去，等冷却过去，再走一次同样的差事。
      for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui)
      assert.equal(ui.demo().place().anchor, 'sleep')
      assert.equal(ui.stage.dataset.lamp, 'on', '坏片不能提前触发按灯的时刻')
      advanceWithLoops(ui, LAMP_STORY_COOLDOWN_MS + 1)
      ui.demo().tap('lamp'); playThrough(ui) // 关掉仍亮着的灯。
      assert.equal(ui.demo().tap('lamp'), 'story')
      advanceWithLoops(ui, (LAMP_STORY_DELAY_MS[0] + LAMP_STORY_DELAY_MS[1]) / 2 + 5000)
      playThrough(ui); playThrough(ui)
    }
    const file = variant === 'registered' ? 'clips/desk-lamp.to-off.webm' : 'clips/desk-lamp.webm'
    assert.equal(clipping(ui).file, file)
    assert.equal(ui.stage.dataset.clip, file)
    assert.equal(ui.clip.src, `../assets/room2/${file}`)
    assert.equal(ui.stage.dataset.clipDesk, variant === 'registered' ? '0' : '1')
    assert.equal(ui.stage.dataset.lamp, 'on')
    ui.clip.fire('canplay')
    ui.time.advance(scene.lamp.toggleMs - 1)
    assert.equal(ui.stage.dataset.lamp, 'on')
    ui.time.advance(1)
    assert.equal(ui.stage.dataset.lamp, 'off')
    assert.equal(clipping(ui).phase, 'playing', '按灭的片也不会被切灯动作打断')
    assert.equal(clipping(ui).file, file)
    playThroughEnd(ui)
  })
}

test('room page lamp: queued press is dropped when you switch the lamp back on yourself; clicked again mid-press she does not switch it off', async () => {
  const ui = await page({ sceneJson: withoutOff({ ...bare(), lamp: DESK_LAMP }) })
  settleTo(ui, sampleLife(Date.now(), { phase: 'day', kind: 'reply' }))
  assert.ok(ui.demo().loop())
  ui.clip.fire('canplay')
  assert.equal(ui.demo().click(...spot('lamp')), 'press-back')
  assert.equal(ui.demo().click(...spot('lamp')), 'glance', '你自己又点亮了')
  assert.ok(!ui.stage.classList.contains('lamp-off'))
  playThroughEnd(ui)
  assert.equal(clipping(ui), null, '灯已经亮了：不再伸手')
  // 她伸手到一半（还没碰到灯）你先点亮了：手碰到灯那一刻不能再把它按灭
  assert.equal(ui.demo().click(...spot('lamp')), 'press-back')
  assert.equal(clipping(ui).clip, DESK_LAMP.clip)
  ui.clip.fire('canplay')
  ui.time.advance(DESK_LAMP.toggleMs / 2)
  assert.equal(ui.demo().click(...spot('lamp')), 'glance')
  ui.time.advance(DESK_LAMP.toggleMs)
  assert.ok(!ui.stage.classList.contains('lamp-off'), '还亮着')
})

test('room page lamp: switched off while she is sitting down at the desk → she presses it once seated; while she is getting up to leave → it just stays off', async () => {
  const ui = await page({ sceneJson: { ...bare(), lamp: DESK_LAMP } })
  ui.demo().life(sampleLife(Date.now(), { phase: 'day', kind: 'reply' }))
  assert.deepEqual([clipping(ui).to, clipping(ui).kind], ['desk', 'transition'], '正往书桌坐')
  ui.clip.fire('canplay')
  assert.equal(ui.demo().click(...spot('lamp')), 'press-back')
  ui.time.advance(LAMP_PRESS_FALLBACK_MS + 200)
  assert.ok(ui.stage.classList.contains('lamp-off'))
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(clipping(ui)?.clip, DESK_LAMP.clip, '坐定了就伸手')
  ui.clip.fire('canplay')
  ui.time.advance(DESK_LAMP.toggleMs + 10)
  assert.ok(!ui.stage.classList.contains('lamp-off'))
  playThroughEnd(ui)
  // 起身离开的片播着时关灯：她走她的，灯保持关着
  ui.demo().life(sampleLife(Date.now(), { phase: 'day', kind: 'idle' }))
  assert.deepEqual([clipping(ui).from, clipping(ui).kind], ['desk', 'transition'], '正离开书桌')
  ui.clip.fire('canplay')
  assert.equal(ui.demo().click(...spot('lamp')), 'glance')
  ui.time.advance(LAMP_PRESS_FALLBACK_MS + 200)
  assert.ok(ui.stage.classList.contains('lamp-off'))
  playThroughEnd(ui)
  assert.notEqual(clipping(ui)?.clip, DESK_LAMP.clip)
  assert.ok(ui.stage.classList.contains('lamp-off'), '没人按：一直关着')
})

test('room page debug go: the tray can send her to the window / the rug and she stays there over the routine; null hands her back; unknown anchors are ignored', async () => {
  const ui = await page({ sceneJson: bare() })
  const working = sampleLife(Date.now(), { phase: 'day', kind: 'reply' })
  settleTo(ui, working)
  assert.equal(ui.demo().place().anchor, 'desk', '作息：在书桌干活')
  ui.send('RoomGo', { target: 'window' })
  assert.equal(ui.demo().going(), 'window')
  for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'window', '书桌 → 床沿 → 窗边，两段片接着播')
  ui.demo().life(working) // 作息再推一次：不把她叫回书桌
  advanceWithLoops(ui, 20 * 60_000)
  assert.equal(ui.demo().place().anchor, 'window', '一直留在窗边，不会自己逛走')
  ui.send('RoomGo', { target: 'rug' })
  for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'rug', '看书')
  ui.send('RoomGo', { target: 'nowhere' })
  assert.equal(ui.demo().going(), null, '场景里没有的锚点：当成交还')
  for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'desk', '交还给作息：回书桌')
  // 她在睡觉也叫得动（调试用）
  settleTo(ui, sampleLife(Date.now(), { phase: 'sleep' }))
  assert.equal(ui.demo().place().anchor, 'sleep')
  ui.send('RoomGo', { target: 'window' })
  for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'window')
  ui.send('RoomGo', { target: null })
  for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'sleep')
})

test('room page lamp story: lit while she sleeps → 20–60 s later she sits up (「开灯干嘛？」), walks to the desk, switches it off, walks back and lies down; lit again within 10 min → only a grumble', async () => {
  const ui = await page({ sceneJson: bare() })
  settleTo(ui, sampleLife(Date.now(), { phase: 'sleep' }))
  assert.ok(ui.stage.classList.contains('lamp-off'))
  const lampPt = spot('lamp')
  assert.equal(ui.demo().click(...lampPt), 'story')
  assert.ok(!ui.stage.classList.contains('lamp-off'), '灯亮了')
  assert.equal(ui.demo().lamp().story.phase, 'waiting')
  assert.equal(clipping(ui), null, '她还睡着')
  const delay = (LAMP_STORY_DELAY_MS[0] + LAMP_STORY_DELAY_MS[1]) / 2
  const waited = advanceWithLoops(ui, delay + 5000) // 等着的时候睡觉循环照播
  assert.ok(waited >= delay - 1500 && waited <= delay + 1500, `等了约 40 秒（${waited}）`)
  assert.deepEqual(plain(ui.demo().errand()), { kind: 'lamp', index: 0, target: HOME })
  assert.deepEqual([clipping(ui).from, clipping(ui).to], ['sleep', HOME])
  playThrough(ui)
  assert.equal(bubbleText(ui), LAMP_STORY_LINE)
  assert.deepEqual([clipping(ui).from, clipping(ui).to], [HOME, 'desk'])
  playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'desk')
  assert.ok(!ui.stage.classList.contains('lamp-off'), '还亮着（没有按灯片，等一下）')
  ui.time.advance(LAMP_PRESS_FALLBACK_MS + 10)
  assert.ok(ui.stage.classList.contains('lamp-off'), '按灭了')
  assert.deepEqual([clipping(ui).from, clipping(ui).to], ['desk', HOME])
  playThrough(ui)
  assert.deepEqual([clipping(ui).from, clipping(ui).to], [HOME, 'sleep'])
  playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'sleep')
  assert.equal(ui.demo().errand(), null)
  assert.equal(ui.demo().lamp().story, null)
  assert.ok(ui.stage.classList.contains('lamp-off'))
  // 10 分钟内再开：翻身「……」，灯留着亮
  assert.equal(ui.demo().click(...lampPt), 'grumble')
  assert.equal(bubbleText(ui), LAMP_GRUMBLE_LINE)
  assert.ok(!ui.stage.classList.contains('lamp-off'))
  assert.equal(clipping(ui).clip, 'clips/sleep-loop.webm')
  playThrough(ui)
  advanceWithLoops(ui, LAMP_STORY_COOLDOWN_MS)
  assert.equal(clipping(ui), null, '没起来')
  assert.ok(!ui.stage.classList.contains('lamp-off'), '灯留着亮到她自然醒')
  assert.equal(ui.demo().errand(), null)
  assert.deepEqual(ui.interactions, ['lamp', 'lamp'])
})

test('room page: the phone lights up for 5 s with the time and the latest message; the laptop shows her task or the desktop; the window toggles the rain sound only while it rains', async () => {
  const ui = await page({ sceneJson: bare() })
  ui.send('ChatLatest', { at: '2026-11-09T01:00:00.000Z', owner: '啾啾，在房间里干嘛呢', fish: '在书桌前看平板呢' })
  assert.equal(ui.demo().click(...spot('phone')), 'phone')
  assert.ok(ui.els['phone-screen'].classList.contains('show'))
  assert.match(ui.screenParts.time.textContent, /^\d\d:\d\d$/)
  assert.equal(ui.screenParts.msg.textContent, '啾啾，在房间里干嘛呢')
  assert.equal(ui.screenParts.msg.hidden, false)
  assert.ok(PHONE_LINES.includes(bubbleText(ui)), '醒着：看一眼 + 一句')
  assert.equal(clipping(ui).kind, 'loop')
  ui.time.advance(PHONE_SCREEN_MS + 10)
  assert.ok(!ui.els['phone-screen'].classList.contains('show'), '5 秒后收起')
  playThrough(ui)
  ui.send('ChatLatest', null)
  ui.demo().click(...spot('phone'))
  assert.equal(ui.screenParts.msg.hidden, true, '没有消息只显示时间')
  playThrough(ui)
  // 笔记本：闲着是桌面；有活显示一句
  assert.equal(ui.demo().click(...spot('laptop')), 'laptop-desktop')
  assert.ok(ui.els['laptop-screen'].classList.contains('show') && ui.els['laptop-screen'].classList.contains('desktop'))
  assert.ok(!ui.els['phone-screen'].classList.contains('show'), '两块屏不同时亮')
  // 她在回话（live replying → 趴床玩手机，不挡着笔记本）：屏幕上显示这一句
  const iso = new Date().toISOString()
  ui.demo().life({ ...sampleLife(Date.now(), { phase: 'day', kind: 'idle' }), live: { phase: 'replying', tool: null, detail: '在写回复', since: iso, at: iso } })
  for (let i = 0; i < 4 && clipping(ui); i++) playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'phone')
  assert.equal(ui.demo().click(...spot('laptop')), 'laptop-task')
  assert.equal(ui.screenParts.task.textContent, '在写回复')
  assert.ok(!ui.els['laptop-screen'].classList.contains('desktop'))
  ui.time.advance(LAPTOP_SCREEN_MS + 10)
  assert.ok(!ui.els['laptop-screen'].classList.contains('show'))
  // 窗户：下雨（没有天气照旧下雨）→ 切雨声；晴天没反应
  assert.equal(ui.demo().click(...spot('window')), 'rain-on')
  assert.ok(ui.stage.classList.contains('rain-sound'))
  assert.equal(ui.demo().click(...spot('window')), 'rain-off')
  ui.demo().click(...spot('window'))
  ui.demo().life(sampleLife(Date.now(), { phase: 'day', kind: 'idle', weather: 'clear' }))
  assert.ok(!ui.demo().sound().rain, '天晴了雨声停')
  assert.equal(ui.demo().click(...spot('window')), 'no-rain')
  assert.deepEqual(ui.interactions, ['phone', 'phone', 'laptop', 'laptop', 'window', 'window', 'window'])
})

test('room page: registered actions rotate without repeating; the sound switch and focus set the gain (half while asleep)', async () => {
  const ui = await page({ sceneJson: { ...raw(), actions: { bed: [STRETCH, WHALE] } } })
  ui.demo().roam(HOME, 600_000) // 一直坐在床沿，别出门
  const names = []
  for (let i = 0; i < 4; i++) {
    for (let t = 0; t <= LOOP_GAP_MS[1] && !clipping(ui); t += 500) ui.time.advance(500)
    assert.ok(clipping(ui) && clipping(ui).kind === 'loop', `第 ${i + 1} 次小动作来了`)
    names.push(clipping(ui).clip)
    playThrough(ui)
  }
  for (let i = 1; i < names.length; i++) assert.notEqual(names[i], names[i - 1], '不连播同一段')
  assert.ok(names.every((n) => ['clips/bed-stretch.webm', 'clips/bed-whale.webm'].includes(n)))
  assert.ok(LOOP_GAP_MS[0] === 15_000 && LOOP_GAP_MS[1] === 45_000 && ROAM_DELAY_MS[0] === 30_000 && ROAM_DELAY_MS[1] === 90_000)
  // 音效
  assert.deepEqual(plain(ui.demo().sound()), { enabled: true, gain: SOUND_VOLUME, rain: false })
  ui.send('RoomSound', { enabled: false })
  assert.equal(ui.demo().sound().gain, 0)
  ui.send('RoomSound', { enabled: true })
  ui.demo().focused(false)
  assert.equal(ui.demo().sound().gain, 0, '不在前台不出声')
  ui.demo().focused(true)
  ui.demo().life(sampleLife(Date.now(), { phase: 'sleep' }))
  assert.equal(ui.demo().sound().gain, SOUND_VOLUME / 2, '睡着的时段减半')
})

// ───────── 主进程 ─────────

function mainWith(stored = { x: 600, y: 200, room: { x: 50, y: 60, width: 1000, height: 700 } }) {
  const ui = renderer()
  const app = main(ui)
  app.run(`
    stored = ${JSON.stringify(stored)}
    realRead = fs.readFileSync
    fs.readFileSync = (file, ...rest) => String(file).endsWith('widget.json') ? JSON.stringify(stored) : realRead(file, ...rest)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
    screen = { on() {}, getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1280, height: 800 } }], getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }), getCursorScreenPoint: () => ({ x: 0, y: 0 }) }
    tray = null
    win.getPosition = () => [600, 200]
    win.isVisible = () => true
    requests = []
    readBridgeKey = () => 'k3y'
    replyWith = () => ({ ok: true, status: 200, json: async () => ({ ok: true, total: 3, credited: 3 }) })
    fetch = async (url, options) => { requests.push({ url, method: options.method ?? 'GET', key: options.headers['X-Desk-Fish-Key'], body: options.body ? JSON.parse(options.body) : null }); return replyWith(url) }
    floating = initialPosition()
    Menu = { buildFromTemplate: (items) => ({ items, popup() {} }) }
  `)
  app.handlers['fish:open-room']()
  app.handlers['room:ready']({}, { hasScene: true })
  return { ui, app, room: app.windows[0], stored: () => plain(app.run('stored')), requests: () => plain(app.run('requests')) }
}
const menuItems = (app) => plain(app.run('buildMenu().items'))

test('main: the tray has a 「房间音效」 checkbox (on by default) that is saved in widget.json and pushed to the room; a saved false comes back on restart', () => {
  const { app, room, stored } = mainWith()
  const item = menuItems(app).find((i) => i.label === '房间音效')
  assert.deepEqual([item.type, item.checked], ['checkbox', true])
  assert.deepEqual(plain(room.sent.find(([ch]) => ch === 'fish:room-sound')[1]), { enabled: true }, '房间页 ready 时推开关')
  app.run(`buildMenu().items.find((i) => i.label === '房间音效').click({ checked: false })`)
  assert.deepEqual(stored().sound, { enabled: false })
  assert.deepEqual(plain(room.sent.filter(([ch]) => ch === 'fish:room-sound').at(-1)[1]), { enabled: false })
  assert.equal(menuItems(app).find((i) => i.label === '房间音效').checked, false)
  const again = mainWith({ x: 1, y: 2, sound: { enabled: false } })
  assert.equal(menuItems(again.app).find((i) => i.label === '房间音效').checked, false)
  assert.deepEqual(plain(again.room.sent.find(([ch]) => ch === 'fish:room-sound')[1]), { enabled: false })
})

test('main: 调试 has 「房间：去窗边 / 去地毯上看书 / 去书桌 / 回床沿」 radios that push room:go to the room; 恢复自动 and 「她自己定去哪」 clear it; a room opened later gets the current one', () => {
  const { app, room } = mainWith()
  const debug = () => menuItems(app).find((i) => i.label === '调试').submenu
  const click = (label) => app.run(`buildMenu().items.find((i) => i.label === '调试').submenu.find((i) => i.label === ${JSON.stringify(label)}).click()`)
  const sent = () => plain(room.sent.filter(([ch]) => ch === 'room:go').map(([, p]) => p))
  assert.deepEqual(debug().filter((i) => i.label?.startsWith('房间：')).map((i) => [i.label, i.type, i.checked]), [
    ['房间：她自己定去哪', 'radio', true], ['房间：去窗边', 'radio', false], ['房间：去地毯上看书', 'radio', false], ['房间：去书桌', 'radio', false], ['房间：回床沿', 'radio', false],
  ])
  assert.deepEqual(sent(), [], '没指定去处：房间页 ready 时不多推')
  click('房间：去窗边')
  assert.deepEqual(sent().at(-1), { target: 'window' })
  assert.equal(debug().find((i) => i.label === '房间：去窗边').checked, true)
  click('房间：去地毯上看书')
  assert.deepEqual(sent().at(-1), { target: 'rug' })
  app.handlers['room:ready']({}, { hasScene: true }) // 房间页重新加载：再拿到一次
  assert.deepEqual(sent().at(-1), { target: 'rug' })
  click('恢复自动（跟随 DSH）')
  assert.deepEqual(sent().at(-1), { target: null })
  assert.equal(debug().find((i) => i.label === '房间：她自己定去哪').checked, true)
  click('房间：回床沿')
  click('房间：她自己定去哪')
  assert.deepEqual(sent().slice(-2), [{ target: 'bed' }, { target: null }])
})

test('main: room:interact is debounced into one POST /desk-fish/interact with the counts; when the bridge is down the counts wait in widget.json and go out later', async () => {
  const { ui, app, stored, requests } = mainWith()
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  for (let i = 0; i < 3; i++) app.handlers['room:interact']({}, 'poke')
  app.handlers['room:interact']({}, 'lamp')
  app.handlers['room:interact']({}, 'bogus')
  assert.equal(requests().length, 0, '还在去抖')
  ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  const sent = requests()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, 'http://127.0.0.1:57544/desk-fish/interact')
  assert.deepEqual([sent[0].method, sent[0].key], ['POST', 'k3y'])
  assert.deepEqual(sent[0].body.counts, { poke: 3, lamp: 1 })
  assert.equal(stored().interact, undefined, '报出去了就不留')
  // 桥不在线：留着，写进 widget.json，一分钟后再试；重启后读回来接着报
  app.run('replyWith = () => { throw Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) }')
  app.handlers['room:interact']({}, 'phone')
  ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  assert.equal(requests().length, 2)
  assert.deepEqual(stored().interact, { phone: 1 }, '没报出去的写进 widget.json')
  app.handlers['room:interact']({}, 'window')
  ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  assert.equal(requests().length, 3)
  assert.deepEqual(requests()[2].body.counts, { phone: 1, window: 1 }, '连上次没报出去的一起')
  app.run('replyWith = () => ({ ok: true, status: 200, json: async () => ({ ok: true, total: 5, credited: 5 }) })')
  ui.time.advance(INTERACT_RETRY_MS + 10)
  await settle()
  assert.equal(requests().length, 4, '一分钟后重试')
  assert.equal(stored().interact, undefined)
  const again = mainWith({ x: 1, y: 2, interact: { poke: 2, nope: 9 } })
  again.app.handlers['room:interact']({}, 'poke')
  again.ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  assert.deepEqual(again.requests()[0].body.counts, { poke: 3 }, '重启后读回攒着的')
  // 纯函数
  assert.deepEqual(normalizeInteractions({ poke: '2', lamp: 0, nope: 3, phone: 1.9 }), { poke: 2, phone: 1 })
  assert.deepEqual(addInteraction({}, 'poke'), { poke: 1 })
  assert.deepEqual(addInteraction({ poke: 1 }, 'nope'), { poke: 1 })
  assert.deepEqual(mergeInteractions({ poke: 1 }, { poke: 2, lamp: 1 }), { poke: 3, lamp: 1 })
  assert.equal(hasInteractions({}), false)
})

test('main: chat.latest is pushed to the room as fish:chat-latest when it changes (and once when the room is ready)', async () => {
  const { app, room } = mainWith()
  Object.assign(app.run('globalThis'), { mapStatus, extractNote, statusLive })
  const latest = (n) => plain(room.sent.filter(([ch]) => ch === 'fish:chat-latest').map(([, v]) => v).at(n))
  assert.equal(latest(-1), null, '房间刚开：还没有消息也推一次（null）')
  const status = (owner) => ({ ok: true, at: '2026-11-09T01:00:00.000Z', fish: { name: '啾啾', state: 'awake', lastLog: null, night: null }, chat: { lastIncomingAt: null, latest: { at: '2026-11-09T00:59:00.000Z', channel: '挂件', bv: null, owner, fish: '在呢' } }, plans: [] })
  app.run(`replyWith = () => ({ ok: true, status: 200, json: async () => (${JSON.stringify(status('啾啾在干嘛'))}) })`)
  await app.run('poll()')
  assert.deepEqual(latest(-1), { at: '2026-11-09T00:59:00.000Z', owner: '啾啾在干嘛', fish: '在呢' })
  const count = room.sent.filter(([ch]) => ch === 'fish:chat-latest').length
  await app.run('poll()')
  assert.equal(room.sent.filter(([ch]) => ch === 'fish:chat-latest').length, count, '没变不重推')
  app.run(`replyWith = () => ({ ok: true, status: 200, json: async () => (${JSON.stringify(status('换一句'))}) })`)
  await app.run('poll()')
  assert.equal(latest(-1).owner, '换一句')
})
