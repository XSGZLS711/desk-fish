import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import {
  SCENE_FILE, SCENE_DIR, HOME, FADE_MS, CLIP_FADE_MS, LIFE_IDLE_SPOTS, SPOT,
  parseScene, roamTargets, lifeTarget, sampleLife, sceneClips,
} from '../room/lib/scene.mjs'
import { here, read, roomRenderer } from './harness.mjs'

// 2026-11-08 起提交的 scene2.json：房间动画全是首尾帧片子（tools/clips/room.mjs kf-import），六处停留画面，床沿是中心。
const raw = () => JSON.parse(read(SCENE_FILE))
const scene = parseScene(raw())
const exists = (p) => existsSync(path.join(here, SCENE_DIR, p))
const PLACES = ['bed', 'sleep', 'phone', 'desk', 'rug', 'window']

test('committed scene: six places, each a pose image with a loop; no free roaming; every clip and pose file exists', () => {
  assert.deepEqual(Object.keys(scene.anchors).sort(), [...PLACES].sort())
  assert.ok(!scene.anchors[SPOT] && !scene.floor, '先不自由走动（没有 floor、没有 spot）')
  for (const name of PLACES) {
    const pose = scene.poses[name]
    assert.ok(pose, `${name} 有姿势图`)
    assert.ok(exists(`${pose.image}.png`) && exists(`${pose.image}-empty.png`), `${pose.image}.png 和 -empty.png 都在`)
    assert.ok(scene.loops[name], `${name} 有原地循环`)
  }
  for (const clip of sceneClips(scene)) assert.ok(exists(clip), `${clip} 在`)
})

test('committed scene: the bed is the hub — every other place has a clip from the bed and back to it', () => {
  const has = (from, to) => scene.transitions.some((t) => t.from === from && t.to === to)
  for (const name of PLACES.filter((n) => n !== HOME)) {
    assert.ok(has(HOME, name), `${HOME} → ${name}`)
    assert.ok(has(name, HOME), `${name} → ${HOME}`)
  }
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
