import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import {
  SCENE_FILE, SCENE_DIR, HOME, FADE_MS, CLIP_FADE_MS, LIFE_IDLE_SPOTS, SPOT, WAKE, WAKE_READ_MS, REPLY_MS,
  parseScene, roamTargets, lifeTarget, sampleLife, sceneClips, sceneComponentImages, componentImages, poseHole,
} from '../room/lib/scene.mjs'
import { here, read, roomRenderer } from './harness.mjs'
import { clipTintAt, lampTintValues, LAMP_TINT, CLIP_TINT_EASE_MS, CLIP_TINT_RAMP_MS } from '../room/lib/interact.mjs'

// 2026-11-08 起提交的 scene2.json：房间动画全是首尾帧片子（tools/clips/room.mjs kf-import），六处停留画面，床沿是中心。
// 2026-11-09 加了第七处 wake（睡着时来消息，躺着拿床头柜上的手机看）：只从睡觉过去，回睡觉或者去床沿。
// 灯灭版的路径校验、素材清单、姿势图和播片回退；页面使用假 DOM / video 和 harness 的可控时钟，不加载真实媒体。
const raw = () => JSON.parse(read(SCENE_FILE))
/** 保留灯灭底图，只去掉片子和姿势图的灯灭版，复查旧场景的滤镜路径。 */
const withoutOff = () => {
  const json = raw()
  for (const entry of [...json.transitions, ...Object.values(json.loops), ...Object.values(json.reactions), ...Object.values(json.actions ?? {}).flat(), json.lamp]) {
    delete entry.off; delete entry.toOff
  }
  for (const pose of Object.values(json.poses)) delete pose.off
  return json
}
const scene = parseScene(raw())
const exists = (p) => existsSync(path.join(here, SCENE_DIR, p))
const PLACES = ['bed', 'sleep', 'phone', 'desk', 'rug', 'window', WAKE]

test('scene off variants: every clip entry checks relative webm paths, including lamp.toOff', () => {
  const entryAt = (json) => {
    json.actions = { desk: [{ ...json.loops.desk, name: 'stretch' }] }
    return [
      ['transition', json.transitions[0], 'off', (s) => s.transitions[0]],
      ['loop', json.loops.desk, 'off', (s) => s.loops.desk],
      ['reaction', json.reactions.desk, 'off', (s) => s.reactions.desk],
      ['action', json.actions.desk[0], 'off', (s) => s.actions.desk[0]],
      ['lamp', json.lamp, 'off', (s) => s.lamp],
      ['lamp', json.lamp, 'toOff', (s) => s.lamp],
    ]
  }
  for (let i = 0; i < 6; i++) {
    for (const value of ['clips/night.off.webm', 'clips/night.WEBM', 'clips/a..b.webm', undefined]) {
      const json = raw(), [name, entry, field, parsedEntry] = entryAt(json)[i]
      entry[field] = value
      assert.equal(parsedEntry(parseScene(json))[field], value, `${name}.${field} 接受相对路径或省略`)
    }
    for (const value of ['', false, 1, {}, [], 'clips/night.mp4', '/tmp/x.webm', '\\tmp\\x.webm', 'C:\\tmp\\x.webm', 'https://x/y.webm', 'file:x.webm', '../x.webm', 'clips/../x.webm', 'clips\\..\\x.webm']) {
      const json = raw(), [name, entry, field] = entryAt(json)[i]
      entry[field] = value
      assert.throws(() => parseScene(json), new RegExp(`的 ${field} 要是 assets/room2 下的 \\.webm 相对路径`), `${name}.${field}: ${JSON.stringify(value)}`)
    }
  }
})

test('scene off variants: pose names are checked; clip and image inventories include variants once', () => {
  for (const off of ['', false, 1, {}, []]) {
    const json = raw(); json.poses.desk.off = off
    assert.throws(() => parseScene(json), /poses\.desk 的 off 要是图名/)
  }
  const json = withoutOff()
  json.transitions = [{ from: 'bed', to: 'desk', clip: 'clips/walk.webm', off: 'clips/walk.off.webm', ms: 5000 }]
  json.loops = { desk: { clip: 'clips/idle.webm', off: 'clips/shared.off.webm', ms: 5000 } }
  json.reactions = { desk: { clip: 'clips/poke.webm', off: 'clips/shared.off.webm', ms: 5000, peakMs: 2000 } }
  json.actions = { desk: [{ clip: 'clips/stretch.webm', off: 'clips/stretch.off.webm', ms: 5000 }] }
  json.lamp = { clip: 'clips/lamp.webm', off: 'clips/lamp.off.webm', toOff: 'clips/lamp.to-off.webm', ms: 4000, toggleMs: 1800 }
  json.poses.desk.off = 'poses/shared-off'
  json.poses.bed.off = 'poses/shared-off'
  const sc = parseScene(json)
  assert.equal(sc.poses.desk.off, 'poses/shared-off')
  assert.deepEqual(sceneClips(sc).sort(), [
    'clips/walk.webm', 'clips/walk.off.webm', 'clips/idle.webm', 'clips/poke.webm', 'clips/shared.off.webm',
    'clips/stretch.webm', 'clips/stretch.off.webm', 'clips/lamp.webm', 'clips/lamp.off.webm', 'clips/lamp.to-off.webm',
  ].sort())
  assert.deepEqual(sceneComponentImages(sc).sort(), [
    'rug-empty', 'desk-empty', 'bed-empty', 'poses/shared-off',
    ...PLACES.flatMap((name) => [`poses/${name}`, `poses/${name}-empty`]),
  ].sort())
  assert.deepEqual(sceneClips(null), [])
})

test('componentImages: only the seated pose with an off image switches to dark; empty and unregistered poses keep their old views', () => {
  assert.deepEqual(componentImages(scene, 'desk', { lampOff: true })['pose-desk'], { image: 'poses/desk-off', scale: 1, composite: true, dark: true })
  for (const options of [undefined, { lampOff: false }]) {
    assert.deepEqual(componentImages(scene, 'desk', options)['pose-desk'], { image: 'poses/desk', scale: 1, composite: true })
  }
  assert.deepEqual(componentImages(scene, null, { lampOff: true })['pose-desk'], { image: 'poses/desk-empty', scale: 1, composite: false })
  assert.deepEqual(componentImages(scene, 'bed', { lampOff: true })['pose-bed'], { image: 'poses/bed', scale: 1, composite: true })
  assert.deepEqual(componentImages(scene, 'bed', { lampOff: true })['pose-desk'], { image: 'poses/desk-empty', scale: 1, composite: false })
  assert.deepEqual(componentImages(parseScene(withoutOff()), 'desk', { lampOff: true })['pose-desk'], { image: 'poses/desk', scale: 1, composite: true })
})

test('committed scene: seven places, each a pose image with a loop; no free roaming; every clip and pose file exists', () => {
  assert.deepEqual(Object.keys(scene.anchors).sort(), [...PLACES].sort())
  assert.ok(!scene.anchors[SPOT] && !scene.floor, '先不自由走动（没有 floor、没有 spot）')
  for (const name of PLACES) {
    const pose = scene.poses[name]
    assert.ok(pose, `${name} 有姿势图`)
    assert.ok(exists(`${pose.image}.png`) && exists(`${pose.image}-empty.png`), `${pose.image}.png 和 -empty.png 都在`)
    if (pose.off) assert.ok(exists(`${pose.off}.png`), `${name} 的灯灭姿势图在`)
    assert.ok(scene.loops[name], `${name} 有原地循环`)
  }
  for (const clip of sceneClips(scene)) assert.ok(exists(clip), `${clip} 在`)
  // 片子和姿势图都只有她（透明背景）：窗外提亮、雨丝这些叠加效果不会被一块矩形盖住
  for (const t of [...scene.transitions, ...Object.values(scene.loops)]) assert.equal(t.alpha, true, `${t.clip} 带透明通道`)
  for (const name of PLACES) {
    const png = readFileSync(path.join(here, SCENE_DIR, `${scene.poses[name].image}.png`))
    assert.equal(png[25], 6, `${scene.poses[name].image}.png 是 RGBA（PNG color type 6）`)
  }
})

test('committed scene: the bed is the hub — every other place has a clip from the bed and back to it', () => {
  const has = (from, to) => scene.transitions.some((t) => t.from === from && t.to === to)
  for (const name of PLACES.filter((n) => n !== HOME)) {
    if (name !== WAKE) assert.ok(has(HOME, name), `${HOME} → ${name}`) // 拿手机只从睡觉过去
    assert.ok(has(name, HOME), `${name} → ${HOME}`)
  }
  assert.ok(has('sleep', WAKE) && has(WAKE, 'sleep'), '睡觉 ⇄ 拿手机')
})

test('committed scene: wandering and her daily routine only ever pick places the scene has', () => {
  for (const t of roamTargets(scene)) assert.ok(scene.anchors[t], `闲逛去的 ${t} 在场景里`)
  for (const t of LIFE_IDLE_SPOTS) assert.ok(scene.anchors[t], `发呆轮换的 ${t} 在场景里`)
  const anchors = Object.keys(scene.anchors)
  const now = Date.now()
  const lives = [
    sampleLife(now, { phase: 'sleep' }),
    sampleLife(now, { phase: 'morning', wakeAgoMs: 60_000 }),
    sampleLife(now, { phase: 'morning', wakeAgoMs: 3 * 3600_000 }),
    sampleLife(now, { phase: 'day', kind: 'idle' }),
    sampleLife(now, { phase: 'day', kind: 'watch' }),
    sampleLife(now, { phase: 'evening', kind: 'idle' }),
  ]
  for (const life of lives) for (const state of ['idle', 'sleep', 'watch', 'chat']) {
    const t = lifeTarget(life, state, { now, anchors })
    if (t !== null) assert.ok(scene.anchors[t], `${JSON.stringify(life.clock?.phase)} / ${state} → ${t} 在场景里`)
  }
})

test('room page with the committed scene: starts on the bed pose; going to the window plays the clip; window → desk goes through the bed', async () => {
  const ui = roomRenderer({ sceneJson: raw(), random: () => 0.5 })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(ui.demo().place().anchor, HOME)
  assert.ok(ui.demo().seated())
  assert.equal(ui.things()['pose-bed'].shown, '../assets/room2/poses/bed.png')
  const clipping = () => { const c = ui.demo().clipping(); return c ? { from: c.from, to: c.to } : null }
  const playThrough = () => { ui.clip.fire('canplay'); ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS + FADE_MS) }
  ui.demo().roam('window', 600_000)
  assert.deepEqual(clipping(), { from: 'bed', to: 'window' })
  playThrough()
  assert.equal(ui.demo().place().anchor, 'window')
  assert.equal(ui.things()['pose-window'].shown, '../assets/room2/poses/window.png')
  ui.demo().roam('desk', 600_000)
  assert.deepEqual(clipping(), { from: 'window', to: 'bed' }, '没有窗边 → 书桌的片：先回床沿')
  playThrough()
  assert.deepEqual(clipping(), { from: 'bed', to: 'desk' })
  playThrough()
  assert.equal(ui.demo().place().anchor, 'desk')
  assert.ok(!ui.demo().walking(), '全程没走路')
})

test('room page, alpha clips: once the clip has faded in she is hidden underneath (only the clip shows her); the lamp being off does not block them; the window sky is not lifted above them', async () => {
  const ui = roomRenderer({ sceneJson: raw(), random: () => 0.5 })
  await new Promise((resolve) => setTimeout(resolve, 5))
  ui.demo().roam('rug', 600_000)
  assert.equal(ui.demo().clipping().to, 'rug')
  assert.ok(ui.stage.classList.contains('clip-alpha'), '舞台标上 clip-alpha（CSS 不把窗外提亮和雨丝提到片子上面）')
  ui.clip.fire('canplay')
  assert.equal(ui.things()['pose-bed'].shown, '../assets/room2/poses/bed.png', '淡入时底下还是她（首帧和姿势图一样）')
  ui.time.advance(CLIP_FADE_MS + 10)
  assert.equal(ui.things()['pose-bed'].shown, '../assets/room2/poses/bed-empty.png', '淡入完底下就不画她了')
  assert.ok(ui.actor.classList.contains('hidden'))
  ui.clip.fire('ended')
  assert.equal(ui.things()['pose-rug'].shown, '../assets/room2/poses/rug.png', '播完底下换成地毯上的她')
  assert.ok(!ui.actor.classList.contains('hidden'))
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.ok(!ui.stage.classList.contains('clip-alpha'))
  // 熄灯（作息睡觉）：去床上睡照样播片（片子只有她，书桌在底下照样压暗）
  ui.demo().life(sampleLife(Date.now(), { phase: 'sleep' }))
  assert.ok(ui.stage.classList.contains('lamp-off'))
  const c = ui.demo().clipping()
  assert.deepEqual(c ? { from: c.from, to: c.to } : null, { from: 'rug', to: 'bed' }, '熄灯也先回床沿（播片，不走路）')
  assert.ok(!ui.demo().walking())
})

test('room page with the committed scene: a message while she sleeps → picks up the phone in bed, types, reply → phone back to sleep; needing the computer → phone back, bed, desk', async () => {
  const ui = roomRenderer({ sceneJson: raw(), random: () => 0.5 })
  await new Promise((resolve) => setTimeout(resolve, 5))
  const clipping = () => { const c = ui.demo().clipping(); return c ? { from: c.from, to: c.to } : null }
  const playThrough = () => { ui.clip.fire('canplay'); ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS + FADE_MS) }
  ui.demo().life(sampleLife(Date.now(), { phase: 'sleep' }))
  assert.deepEqual(clipping(), { from: 'bed', to: 'sleep' })
  playThrough()
  assert.equal(ui.demo().place().anchor, 'sleep')
  ui.demo().incoming()
  assert.deepEqual(clipping(), { from: 'sleep', to: WAKE }, '睁眼拿床头柜上的手机')
  playThrough()
  assert.equal(ui.demo().place().anchor, WAKE)
  assert.equal(ui.things()['pose-wake'].shown, '../assets/room2/poses/wake.png')
  assert.ok(ui.stage.classList.contains('lamp-off'), '躺着看手机不开灯')
  ui.demo().reply('收到～')
  assert.equal(clipping(), null, '回话的气泡那几秒还拿着手机')
  ui.time.advance(REPLY_MS + 10)
  assert.deepEqual(clipping(), { from: WAKE, to: 'sleep' }, '放回手机接着睡')
  playThrough()
  assert.equal(ui.demo().place().anchor, 'sleep')
  // 要用电脑：先拿着手机看够 WAKE_READ_MS，再放回手机、经床沿去书桌
  ui.demo().incoming()
  playThrough()
  const wall = Date.now()
  const iso = new Date(wall).toISOString()
  ui.demo().life({ ...sampleLife(wall, { phase: 'sleep' }), live: { phase: 'researching', tool: null, detail: '在看 GitHub 项目', since: iso, at: iso } })
  assert.equal(clipping(), null, '还没看够')
  ui.time.advance(WAKE_READ_MS)
  assert.deepEqual(clipping(), { from: WAKE, to: HOME }, '放回手机坐到床沿')
  playThrough()
  assert.deepEqual(clipping(), { from: HOME, to: 'desk' }, '接着去书桌')
  playThrough()
  assert.equal(ui.demo().place().anchor, 'desk')
  assert.ok(!ui.demo().walking(), '全程没走路')
})

test('poseHole: a clip that does not cover the whole pose image only cuts its own part out of the pose; a clip that covers it hides it whole', () => {
  // 趴床玩手机：姿势图从床头柜（空充电座）开始，原地循环片的框只到她身边
  assert.deepEqual(poseHole([824, 294, 552, 452], [906, 276, 502, 502]), { x1: 82, y1: 0, x2: 552, y2: 452, w: 552, h: 452 })
  assert.equal(poseHole([824, 294, 552, 452], [756, 248, 654, 530]), null) // 被戳的片子盖得住
  assert.equal(poseHole([824, 294, 552, 452], [0, 0, 100, 100]), null) // 不挨着
  assert.equal(poseHole(null, [0, 0, 10, 10]), null)
  assert.equal(poseHole([0, 0, 10, 10], null), null)
})

test('room page, phone loop: the loop clip stops short of the bedside table, so the pose image stays (with the clip area cut out) and the empty charging dock does not turn back into a phone', async () => {
  const ui = roomRenderer({ sceneJson: raw(), random: () => 0.5 })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.ok(ui.demo().clip('bed', 'phone'))
  ui.clip.fire('canplay')
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(ui.demo().place().anchor, 'phone')
  assert.equal(ui.things()['pose-phone'].shown, '../assets/room2/poses/phone.png')
  assert.ok(ui.demo().loop(), '趴着玩手机时播原地循环')
  ui.clip.fire('canplay')
  ui.time.advance(CLIP_FADE_MS + 10)
  assert.equal(ui.things()['pose-phone'].shown, '../assets/room2/poses/phone.png', '片子盖不住整张姿势图：姿势图留着（空充电座那块还在）')
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(ui.things()['pose-phone'].shown, '../assets/room2/poses/phone.png')
})

test('lamp off: the scene registers a picture of the desk with the lamp out; the room page lays it over the backdrop and shows it whenever the lamp is off', async () => {
  const off = scene.ambient.lamp.off
  assert.deepEqual(off, { image: 'lamp-off', rect: [0, 0, 776, 687] })
  assert.ok(exists(`${off.image}.png`), '灯灭的图在素材目录里')
  // 写错了要报错，不能悄悄不显示
  const bad = raw(); bad.ambient.lamp.off = { image: 'lamp-off', rect: [0, 0, 776] }
  assert.throws(() => parseScene(bad), /ambient\.lamp\.off\.rect/)
  const noImage = raw(); noImage.ambient.lamp.off = { rect: [0, 0, 1, 1] }
  assert.throws(() => parseScene(noImage), /ambient\.lamp\.off\.image/)
  // 没登记就只收光晕，不摆这张图
  const none = raw(); delete none.ambient.lamp.off
  assert.equal(parseScene(none).ambient.lamp.off, undefined)

  const ui = roomRenderer({ sceneJson: raw(), random: () => 0.5 })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(ui.lampOff.hidden, false)
  assert.equal(ui.lampOff.src, '../assets/room2/lamp-off.png')
  assert.deepEqual(['--ox', '--oy', '--ow', '--oh'].map((k) => ui.lampOff.properties[k]), ['0px', '0px', '776px', '687px'])
  assert.ok(!ui.stage.classList.contains('lamp-off'), '醒着：灯亮')
  // 她在书桌前，老大把灯关了：换灯灭姿势图，伸手按回来的片子自带光照，不再压暗。
  assert.ok(ui.demo().clip('bed', 'desk'))
  assert.equal(ui.stage.dataset.clip, 'clips/bed-to-desk.webm', '灯亮时仍播灯亮版过渡')
  assert.equal(ui.clip.src, '../assets/room2/clips/bed-to-desk.webm')
  assert.equal(ui.demo().clipping().file, 'clips/bed-to-desk.webm')
  assert.equal(ui.stage.dataset.clipDesk, 'ramp')
  ui.clip.fire('canplay'); ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(ui.demo().tap('lamp'), 'press-back')
  assert.ok(ui.stage.classList.contains('lamp-off'))
  assert.equal(ui.things()['pose-desk'].shown, '../assets/room2/poses/desk-off.png')
  assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'off')
  assert.equal(ui.stage.dataset.clip, 'clips/desk-lamp.off.webm')
  assert.equal(ui.clip.src, '../assets/room2/clips/desk-lamp.off.webm')
  assert.equal(ui.stage.dataset.clipDesk, '0', '灯灭版的按灯片自带光照')
  ui.clip.fire('canplay')
  ui.time.advance(scene.lamp.toggleMs + 5)
  assert.ok(!ui.stage.classList.contains('lamp-off'), '手按到灯：亮了')
  ui.clip.fire('ended')
  assert.equal(ui.things()['pose-desk'].shown, '../assets/room2/poses/desk.png')
  assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'on')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(ui.stage.dataset.clipDesk, undefined)
  // 离开书桌的片子：开头是那张带着亮桌面的姿势图，标 ramp（色调按播放进度放开，见下面的测试）
  ui.demo().roam('window', 600_000)
  assert.equal(ui.stage.dataset.clipDesk, 'ramp')
})

// 2026-11-12：灯灭着走到书桌，片子最后半秒渐变成姿势图那一团（亮着的桌面和笔记本），切到压暗的姿势图又一下子暗下去。
// 过渡片的色调改成按播放进度渐渐压上去 / 放开（lib/interact.mjs 的 clipTintAt / lampTintValues）。
test('lamp off without variants: a clip that walks to the desk darkens to the pose tint before its tail, one that leaves starts tinted and brightens; other clips are left alone', async () => {
  const IDENTITY = lampTintValues(0), FULL = lampTintValues(1)
  const ui = roomRenderer({ sceneJson: withoutOff(), random: () => 0.5 })
  await ui.settled()
  const t = scene.transitions.find((c) => c.from === 'bed' && c.to === 'desk')
  // 先让她坐到床沿（路上要播的片子直接放完），老大关了灯，然后她去书桌
  const settle = () => { for (let n = 0; n < 4 && ui.stage.dataset.clip; n++) { ui.clip.fire('canplay'); ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS + FADE_MS) } }
  ui.demo().go('bed'); settle()
  ui.demo().tap('lamp'); settle() // 她会抬头看一眼灯（一段反应片），放完
  assert.ok(ui.stage.classList.contains('lamp-off'))
  ui.demo().go('desk')
  assert.equal(ui.stage.dataset.clipDesk, 'ramp')
  assert.equal(ui.tintClip.attributes.values, IDENTITY, '还没开始播：不压')
  ui.clip.fire('canplay')
  ui.time.advance(t.ms - CLIP_TINT_EASE_MS - CLIP_TINT_RAMP_MS - 40)
  assert.equal(ui.tintClip.attributes.values, IDENTITY, '走在路上：不压')
  ui.time.advance(40 + CLIP_TINT_RAMP_MS / 2)
  const mid = ui.tintClip.attributes.values.split(' ').map(Number)
  assert.ok(mid[0] < 0.95 && mid[0] > FULL.split(' ').map(Number)[0] + 0.05, `压到一半：${mid[0]}`)
  ui.time.advance(CLIP_TINT_RAMP_MS / 2 + 40)
  assert.equal(ui.tintClip.attributes.values, FULL, '片尾渐变成姿势图之前已经压满')
  ui.clip.fire('ended')
  assert.equal(ui.tintClip.attributes.values, FULL)
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  assert.equal(ui.stage.dataset.clipDesk, undefined)
  // 离开书桌：开头压满，渐变那半秒过后放开
  ui.demo().go('bed')
  assert.equal(ui.stage.dataset.clipDesk, 'ramp')
  assert.equal(ui.tintClip.attributes.values, FULL, '第一帧就是压暗的姿势图')
  ui.clip.fire('canplay')
  ui.time.advance(CLIP_TINT_EASE_MS - 40)
  assert.equal(ui.tintClip.attributes.values, FULL)
  ui.time.advance(40 + CLIP_TINT_RAMP_MS + 40)
  assert.equal(ui.tintClip.attributes.values, IDENTITY, '走开以后不压')
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  // 和书桌没关系的片子不碰这个滤镜
  ui.demo().go('rug')
  assert.equal(ui.stage.dataset.clipDesk, '0')
  ui.clip.fire('canplay')
  ui.time.advance(3000)
  assert.equal(ui.tintClip.attributes.values, IDENTITY)
})

/** 用可控时钟完成淡出；不等真实视频，也不等待真实时间。 */
const playThrough = (ui) => { ui.clip.fire('canplay'); ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS + FADE_MS) }
async function darkRoom(sceneJson = raw()) {
  const ui = roomRenderer({ sceneJson, random: () => 0.5 })
  await ui.settled()
  assert.equal(ui.demo().tap('lamp'), 'glance')
  playThrough(ui)
  assert.equal(ui.stage.dataset.lamp, 'off')
  return ui
}
const assertFile = (ui, file, desk) => {
  assert.equal(ui.stage.dataset.clip, file)
  assert.equal(ui.clip.src, `../assets/room2/${file}`)
  assert.equal(ui.demo().clipping()?.file, file, '调试接口给实际播放的文件')
  assert.equal(ui.stage.dataset.clipDesk, desk)
}

test('lamp off: registered transitions use their off files in both directions without a tint ramp; demo only allows registered off transitions', async () => {
  const ui = await darkRoom()
  assert.equal(ui.demo().clip('bed', 'window'), false, '没有灯灭版的过渡不开放给手动演示')
  assert.equal(ui.demo().clipping(), null)
  assert.equal(ui.demo().clip('bed', 'desk'), true)
  assertFile(ui, 'clips/bed-to-desk.off.webm', '0')
  assert.equal(ui.demo().clipping().clip, 'clips/bed-to-desk.webm', '登记文件和实际文件分开报告')
  ui.clip.fire('canplay')
  ui.time.advance(scene.transitions.find((t) => t.to === 'desk').ms - 100)
  assert.equal(ui.tintClip.attributes.values, undefined, '片尾也不启动色调矩阵')
  ui.clip.fire('ended')
  assert.equal(ui.things()['pose-desk'].shown, '../assets/room2/poses/desk-off.png')
  assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'off')
  ui.time.advance(CLIP_FADE_MS + FADE_MS)
  ui.demo().go('bed')
  assertFile(ui, 'clips/desk-to-bed.off.webm', '0')
  ui.clip.fire('canplay')
  ui.time.advance(CLIP_TINT_EASE_MS + CLIP_TINT_RAMP_MS + 40)
  assert.equal(ui.tintClip.attributes.values, undefined, '离开书桌也不启动色调矩阵')
  ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS + FADE_MS)
  ui.demo().go('window')
  assertFile(ui, 'clips/bed-to-window.webm', '0') // 没登记 off 的正常去处照旧播原片。
})

for (const kind of ['loop', 'reaction', 'action']) {
  test(`lamp variants: ${kind} selects off in the dark and clip in the light`, async () => {
    const json = raw()
    if (kind === 'action') json.actions = { desk: [{ ...json.loops.desk, clip: 'clips/stretch.webm', off: 'clips/stretch.off.webm' }] }
    const ui = await darkRoom(json)
    ui.demo().go('desk'); playThrough(ui)
    const start = () => kind === 'reaction' ? ui.demo().poke() : ui.demo().loop()
    const base = kind === 'reaction' ? 'desk-poke' : kind === 'action' ? 'stretch' : 'desk-loop'
    assert.ok(start())
    assertFile(ui, `clips/${base}.off.webm`, '0')
    playThrough(ui)
    assert.equal(ui.demo().tap('lamp'), 'glance', '在书桌前自己点亮')
    assert.equal(ui.things()['pose-desk'].shown, '../assets/room2/poses/desk.png')
    assert.equal(ui.things()['pose-desk'].el.dataset.lampPose, 'on')
    // 点灯会看一眼（反应片），先放完再单独触发待测的片。
    playThrough(ui)
    assert.ok(start())
    assertFile(ui, `clips/${base}.webm`, '1')
  })
}

for (const phase of ['loading', 'playing']) {
  for (const [from, to] of [['bed', 'desk'], ['desk', 'bed']]) {
    test(`lamp off: ${from} → ${to} error while ${phase} records the off file and retries clip with a ramp`, async () => {
      const ui = await darkRoom()
      if (from === 'desk') { ui.demo().go('desk'); playThrough(ui) }
      ui.demo().go(to)
      const base = `clips/${from}-to-${to}`
      assertFile(ui, `${base}.off.webm`, '0')
      if (phase === 'playing') ui.clip.fire('canplay')
      ui.clip.fire('error')
      assert.deepEqual([...ui.demo().failedClips()], [`${base}.off.webm`])
      if (phase === 'playing') {
        ui.time.advance(CLIP_FADE_MS + FADE_MS)
        ui.demo().go(from); playThrough(ui)
        ui.demo().go(to)
      }
      assertFile(ui, `${base}.webm`, 'ramp')
      assert.equal(ui.tintClip.attributes.values, lampTintValues(from === 'desk' ? 1 : 0))
      ui.clip.fire('canplay')
      ui.time.advance(scene.transitions.find((t) => t.from === from && t.to === to).ms - 100)
      assert.equal(ui.tintClip.attributes.values, lampTintValues(to === 'desk' ? 1 : 0), '回退后恢复旧的片头 / 片尾色调渐变')
    })
  }
  for (const kind of ['loop', 'reaction']) {
    test(`lamp off: ${kind} error while ${phase} falls back to clip with desk filtering on its next start`, async () => {
      const ui = await darkRoom()
      ui.demo().go('desk'); playThrough(ui)
      const start = () => kind === 'loop' ? ui.demo().loop() : ui.demo().poke()
      const base = kind === 'loop' ? 'desk-loop' : 'desk-poke'
      assert.ok(start())
      assertFile(ui, `clips/${base}.off.webm`, '0')
      if (phase === 'playing') ui.clip.fire('canplay')
      ui.clip.fire('error')
      if (phase === 'playing') ui.time.advance(CLIP_FADE_MS + FADE_MS)
      assert.deepEqual([...ui.demo().failedClips()], [`clips/${base}.off.webm`])
      assert.ok(start())
      assertFile(ui, `clips/${base}.webm`, '1')
    })
  }
}

test('clipTintAt / lampTintValues: how much to tint at a given moment, and the matrix it turns into', () => {
  const to = { from: 'bed', to: 'desk' }, away = { from: 'desk', to: 'bed' }
  assert.equal(clipTintAt(0, 5000, to), 0)
  assert.equal(clipTintAt(4000, 5000, to), 0)
  assert.equal(clipTintAt(4250, 5000, to), 0.5)
  assert.equal(clipTintAt(4500, 5000, to), 1)
  assert.equal(clipTintAt(9999, 5000, to), 1)
  assert.equal(clipTintAt(0, 5000, away), 1)
  assert.equal(clipTintAt(500, 5000, away), 1)
  assert.equal(clipTintAt(750, 5000, away), 0.5)
  assert.equal(clipTintAt(1000, 5000, away), 0)
  assert.equal(clipTintAt(4800, 5000, { from: 'bed', to: 'rug' }), 0, '两头都不是书桌')
  assert.equal(clipTintAt(100, 5000, { from: 'desk', to: 'desk' }), 0, '原地的片子另有规则')
  assert.equal(clipTintAt(4500, 5000, { from: 'bed', to: 'nook', anchor: 'nook' }), 1, '台灯的锚点可以换')
  assert.equal(lampTintValues(0), '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0')
  const full = lampTintValues(1).split(' ').map(Number)
  assert.equal(full.length, 20)
  // 和 CSS 的 saturate(0.5) 再过 #lamp-off-tint（0.50 / 0.58 / 0.82）是一回事：拿一个颜色两种算法对一下
  const rgb = [200, 120, 60]
  const sat = [0.6065 * rgb[0] + 0.3575 * rgb[1] + 0.036 * rgb[2], 0.1065 * rgb[0] + 0.8575 * rgb[1] + 0.036 * rgb[2], 0.1065 * rgb[0] + 0.3575 * rgb[1] + 0.536 * rgb[2]]
  const want = [sat[0] * 0.5, sat[1] * 0.58, sat[2] * 0.82]
  const got = [0, 1, 2].map((r) => full[r * 5] * rgb[0] + full[r * 5 + 1] * rgb[1] + full[r * 5 + 2] * rgb[2])
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(got[c] - want[c]) < 0.1, `通道 ${c}：${got[c]} vs ${want[c]}`)
  assert.equal(LAMP_TINT.length, 9)
  // 白色过了以后：红压得最多、蓝压得最少（暖光没了）
  const white = [0, 1, 2].map((r) => full[r * 5] + full[r * 5 + 1] + full[r * 5 + 2])
  assert.ok(white[0] < white[1] && white[1] < white[2])
  assert.equal(lampTintValues(2), lampTintValues(1), 'k 夹在 0..1')
})

test('lamp off without the picture: a scene that has no ambient.lamp.off keeps the overlay hidden', async () => {
  const json = raw(); delete json.ambient.lamp.off
  const ui = roomRenderer({ sceneJson: json, random: () => 0.5 })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(ui.lampOff.hidden, true)
})

