import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {
  SCENE_FILE, WALK_SPEED, HOME, ROAM_TARGETS, ROAM_DELAY_MS, ROAM_STAY_MS, READING_MS, REPLY_MS, HANDOFF_MS, FADE_MS,
  parseScene, sceneSpriteNames, spriteCandidates, missingSprites, depth, heightAt, anchorHeight, walkGraph, onWalkGraph, planPath,
  walkDurationMs, walkPosition, occluderVisible, visibleOccluders, clipPolygon, isSeated, poseFor,
  createBehavior, behaviorStep, destinationFor, nextWakeAt, roamDelay, roamStay,
} from '../room/lib/scene.mjs'
import { here, read, renderer, main, roomRenderer } from './harness.mjs'

const raw = () => JSON.parse(read(SCENE_FILE))
const scene = parseScene(raw())
const exists = (p) => existsSync(path.join(here, p))
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} ≠ ${b}`)
const polylineLength = (pts) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0)

// ───────── scene.json 校验 ─────────

test('the committed scene.json parses, every sprite it names exists on disk and every occluder refers to real anchors', () => {
  assert.equal(scene.width, 1536)
  assert.equal(scene.height, 1024)
  assert.ok(exists(`assets/room/${scene.image}`), '背景图在仓库里')
  assert.deepEqual(Object.keys(scene.anchors).sort(), ['bed', 'bookshelf', 'desk', 'front', 'phone', 'sleep', 'window'])
  assert.ok(scene.anchors[HOME], '待机位 bed 存在')
  for (const target of ROAM_TARGETS) assert.ok(scene.anchors[target], `偶尔去的 ${target} 存在`)
  assert.deepEqual(missingSprites(scene, exists), [], '每个锚点的 sprite 和动画帧都找得到')
  for (const name of sceneSpriteNames(scene)) assert.ok(spriteCandidates(name, '').some(exists), name)
  for (const oc of scene.occluders) for (const ref of oc.over) assert.ok(ref === '*' || scene.anchors[ref], `${oc.name} over ${ref}`)
  assert.ok(scene.occluders.some((oc) => oc.over.includes('*')), '柜子和杯子永远在最前')
  assert.equal(scene.animations.walk.frames.length, 4)
  assert.equal(scene.animations.sit.frames.length, 4)
  assert.equal(scene.animations.walk.fps, 6)
  assert.equal(scene.animations.sit.fps, 8)
  assert.ok(scene.ambient.window && scene.ambient.lamp && scene.ambient.mug)
  assert.ok(!('comment' in scene) && !('comment' in scene.anchors.front), 'comment 字段被去掉')
})

test('corridor and spurs are connected: every spur starts on the corridor and every anchor reaches every other anchor', () => {
  const graph = walkGraph(scene)
  for (const [name, spur] of Object.entries(scene.walk.spurs)) assert.ok(scene.walk.corridor.some(([x, y]) => x === spur[0][0] && y === spur[0][1]), `${name} 的支路接在走廊上`)
  const names = Object.keys(scene.anchors)
  for (const from of names) for (const to of names) {
    const route = planPath(scene, from, to)
    assert.ok(route.points.length >= 1, `${from}→${to}`)
    assert.equal(Number.isFinite(route.length), true)
  }
  assert.equal(graph.anchorNode.front, '760,900')
  assert.ok(graph.edges.get('760,900').some((e) => e.to === '760,860'), 'front 没有支路，接最近的走廊点 (760,860)')
})

test('parseScene rejects bad files with Chinese messages', () => {
  const bad = (mutate, pattern) => {
    const json = raw()
    mutate(json)
    assert.throws(() => parseScene(json), pattern)
  }
  bad((j) => { delete j.image }, /缺 image/)
  bad((j) => { j.width = 0 }, /width 要是正数/)
  bad((j) => { j.depth.floorFar = 2000 }, /floorFar 要小于/)
  bad((j) => { delete j.anchors.bed.sprite }, /锚点 bed 缺 sprite/)
  bad((j) => { j.anchors.bed.heightPx = -1 }, /heightPx 要是正数/)
  bad((j) => { j.occluders[0].over = ['nowhere'] }, /不存在的锚点 "nowhere"/)
  bad((j) => { j.occluders[0].polygon = [[0, 0], [1, 1]] }, /至少要 3 个点/)
  bad((j) => { j.walk.spurs.ghost = [[400, 830], [1, 1]] }, /spurs\.ghost 不是锚点/)
  bad((j) => { j.walk.spurs.window[0] = [1, 1] }, /spurs\.window 的第一个点 \[1,1\] 不在走廊上/)
  bad((j) => { j.walk.corridor = [[1, 1]] }, /corridor 至少要 2 个点/)
  bad((j) => { j.animations.walk.frames = [] }, /animations\.walk 缺 frames/)
  assert.throws(() => parseScene(null), /不是对象/)
  assert.deepEqual(missingSprites(scene, () => false), sceneSpriteNames(scene))
})

// ───────── 近大远小 ─────────

test('depth is far at floorFar, near at floorNear, linear in between and clamped outside', () => {
  const { floorFar, floorNear, far, near } = scene.depth
  close(depth(scene, floorFar), far)
  close(depth(scene, floorNear), near)
  close(depth(scene, (floorFar + floorNear) / 2), (far + near) / 2)
  close(depth(scene, floorFar - 500), far, '上面夹住')
  close(depth(scene, floorNear + 500), near, '下面夹住')
  close(heightAt(scene, floorNear), scene.baseHeight)
  assert.ok(heightAt(scene, 620) < heightAt(scene, 900), '窗边比地毯上小')
  assert.equal(anchorHeight(scene, scene.anchors.desk), 310, 'heightPx 优先')
  assert.equal(anchorHeight(scene, scene.anchors.sleep), 170)
  close(anchorHeight(scene, scene.anchors.front), scene.baseHeight * depth(scene, 900))
})

// ───────── 路径规划 ─────────

test('planPath walks anchor → spur → corridor → spur → anchor, never leaving the corridor, with the right total length', () => {
  const route = planPath(scene, 'bed', 'desk')
  const xy = route.points.map((p) => [p.x, p.y])
  assert.deepEqual(xy, [[430, 800], [400, 830], [620, 850], [760, 860], [950, 830], [1130, 800], [1150, 640], [1150, 600]])
  close(route.length, polylineLength(route.points), '总长度 = 各段相加')
  for (const p of route.points) assert.ok(onWalkGraph(scene, [p.x, p.y]), `${p.x},${p.y} 在走廊/支路上`)
  // 反过来走是同一条路倒过来
  assert.deepEqual(planPath(scene, 'desk', 'bed').points.map((p) => [p.x, p.y]), xy.slice().reverse())
  // 任意两锚点之间：首尾是锚点、全程在走廊上、长度对
  for (const from of Object.keys(scene.anchors)) for (const to of Object.keys(scene.anchors)) {
    const r = planPath(scene, from, to)
    assert.deepEqual([r.points[0].x, r.points[0].y], [scene.anchors[from].x, scene.anchors[from].y])
    assert.deepEqual([r.points.at(-1).x, r.points.at(-1).y], [scene.anchors[to].x, scene.anchors[to].y])
    close(r.length, polylineLength(r.points))
    for (const p of r.points) assert.ok(onWalkGraph(scene, [p.x, p.y]), `${from}→${to} 经过 ${p.x},${p.y}`)
    if (from === to) assert.equal(r.length, 0)
  }
  // 床到书桌不能抄近路穿过地毯：路线必须经过走廊上的 (760,860)
  assert.ok(xy.some(([x, y]) => x === 760 && y === 860))
})

test('planPath from a point mid-walk projects onto the nearest corridor segment and continues from there', () => {
  // 正好站在走廊上：第一个点就是自己
  const onCorridor = planPath(scene, { x: 700, y: 855.7142857142857 }, 'desk')
  close(onCorridor.points[0].x, 700)
  assert.deepEqual([onCorridor.points[1].x, onCorridor.points[1].y], [760, 860])
  // 离走廊一点：先走到投影点再上路，长度加上这段
  const off = planPath(scene, { x: 700, y: 900 }, 'bookshelf')
  assert.deepEqual([off.points[0].x, off.points[0].y], [700, 900])
  assert.ok(onWalkGraph(scene, [off.points[1].x, off.points[1].y]), '第二个点是走廊上的投影点')
  assert.ok(off.points[1].y < 900 && off.points[1].y > 850)
  for (const p of off.points.slice(1)) assert.ok(onWalkGraph(scene, [p.x, p.y]))
  close(off.length, polylineLength(off.points))
  assert.deepEqual([off.points.at(-1).x, off.points.at(-1).y], [985, 690])
  // 在支路上往窗走到一半改去床：从支路退回来
  const spur = planPath(scene, { x: 615, y: 745 }, 'bed')
  assert.deepEqual([spur.points.at(-1).x, spur.points.at(-1).y], [430, 800])
  assert.ok(spur.points.some((p) => p.x === 620 && p.y === 850), '先回到走廊')
  assert.throws(() => planPath(scene, 'bed', 'attic'), /没有这个锚点/)
  assert.throws(() => planPath(scene, { x: 'a' }, 'bed'), /出发点 x 要是数字/)
})

// ───────── 走动插值 ─────────

test('walkPosition moves at WALK_SPEED, scales height by depth and faces the horizontal direction of travel', () => {
  const route = planPath(scene, 'bed', 'desk')
  const start = walkPosition(scene, route, 0)
  assert.deepEqual([start.x, start.y, start.done, start.progress], [430, 800, false, 0])
  close(start.height, heightAt(scene, 800))
  assert.equal(start.facing, -1, '第一段 (430,800)→(400,830) 往左')
  const after1s = walkPosition(scene, route, 1000)
  const walked = Math.hypot(430 - 400, 800 - 830) + Math.hypot(after1s.x - 400, after1s.y - 830)
  close(walked, WALK_SPEED, '1 秒走 180 像素')
  assert.equal(after1s.facing, 1, '走廊段往右')
  close(after1s.height, heightAt(scene, after1s.y), '高度随脚底 y')
  assert.ok(after1s.height > heightAt(scene, 600), '走廊比窗边近，人更大')
  const ms = walkDurationMs(route.length)
  close(ms, (route.length / WALK_SPEED) * 1000)
  const end = walkPosition(scene, route, ms + 1)
  assert.deepEqual([end.x, end.y, end.done, end.progress], [1150, 600, true, 1])
  assert.equal(end.height, heightAt(scene, 600))
  // 最后两段 (1130,800)→(1150,640)→(1150,600) 几乎竖直：沿用之前的朝向
  const nearEnd = walkPosition(scene, route, ms - 100)
  assert.equal(nearEnd.facing, 1)
  assert.equal(nearEnd.done, false)
  // 从书桌往床：全程往左
  const back = planPath(scene, 'desk', 'bed')
  assert.equal(walkPosition(scene, back, walkDurationMs(back.length) / 2).facing, -1)
  // 竖直第一段用 initialFacing
  const up = planPath(scene, 'window', 'bed')
  assert.equal(walkPosition(scene, up, 10, WALK_SPEED, -1).facing, -1)
  // 原地：立刻 done
  const still = walkPosition(scene, planPath(scene, 'bed', 'bed'), 0)
  assert.equal(still.done, true)
  assert.equal(walkDurationMs(0), 0)
})

// ───────── 遮挡 ─────────

test('occluders show only for the anchors they list, * always, none anchor-specific while walking', () => {
  assert.deepEqual(visibleOccluders(scene, 'desk'), ['chair', 'dresser', 'mug'])
  assert.deepEqual(visibleOccluders(scene, 'sleep'), ['bed-cover', 'dresser', 'mug'])
  assert.deepEqual(visibleOccluders(scene, 'phone'), ['bed-cover-low', 'dresser', 'mug'])
  assert.deepEqual(visibleOccluders(scene, 'bed'), ['dresser', 'mug'])
  assert.deepEqual(visibleOccluders(scene, null), ['dresser', 'mug'], '走路时只有永远在前的')
  assert.equal(occluderVisible({ over: ['desk'] }, 'desk'), true)
  assert.equal(occluderVisible({ over: ['desk'] }, 'bed'), false)
  assert.equal(occluderVisible({ over: ['*'] }, undefined), true)
  assert.equal(clipPolygon([[0, 0], [768, 0], [768, 512]], 1536, 1024), 'polygon(0% 0%, 50% 0%, 50% 50%)')
  assert.equal(clipPolygon([[1, 3]], 3, 7), 'polygon(33.33% 42.86%)')
})

// ───────── 姿势 ─────────

test('poseFor: handoff > happy > anchor sprite > state image; seated poses are sit-* and hug-*', () => {
  assert.equal(poseFor({ state: 'idle', anchor: scene.anchors.bed }), 'sit-edge')
  assert.equal(poseFor({ state: 'sleep', anchor: scene.anchors.sleep }), 'lie-sleep')
  assert.equal(poseFor({ state: 'happy', anchor: scene.anchors.bed }), 'happy')
  assert.equal(poseFor({ state: 'idle', handoff: true, anchor: scene.anchors.desk }), 'done')
  assert.equal(poseFor({ state: 'sleep', anchor: null }), 'sleep')
  assert.equal(poseFor({ state: 'translate' }), 'write')
  assert.equal(poseFor({ state: 'nope' }), 'idle')
  assert.equal(poseFor(), 'idle')
  for (const name of ['sit-edge', 'sit-back', 'sit-read', 'hug-knees', 'sit-phone']) assert.ok(isSeated(name), name)
  for (const name of ['lie-sleep', 'lie-phone', 'stand-back-up', 'walk-1', 'sit', undefined]) assert.ok(!isSeated(name), String(name))
  assert.deepEqual(spriteCandidates('sit-edge'), ['../assets/sprites-room2/sit-edge.png', '../assets/sprites-anim/sit-edge.png', '../assets/sprites-v2/sit-edge.png', '../assets/sprites-room/sit-edge.png'])
})

// ───────── 行为状态机 ─────────

test('behaviour: state → destination, happy stays put, sleep/desk cancel roaming', () => {
  const rnd = () => 0 // 最短间隔
  let b = createBehavior(0, rnd)
  assert.equal(b.destination, HOME)
  assert.equal(b.nextRoamAt, ROAM_DELAY_MS[0])
  b = behaviorStep(b, { type: 'state', state: 'sleep' }, 1000, rnd)
  assert.equal(b.destination, 'sleep')
  b = behaviorStep(b, { type: 'state', state: 'watch' }, 2000, rnd)
  assert.equal(b.destination, 'desk')
  b = behaviorStep(b, { type: 'state', state: 'translate' }, 3000, rnd)
  assert.equal(b.destination, 'desk')
  b = behaviorStep(b, { type: 'state', state: 'happy' }, 4000, rnd)
  assert.equal(b.destination, 'desk', 'happy 原地不动')
  b = behaviorStep(b, { type: 'state', state: 'idle' }, 5000, rnd)
  assert.equal(b.destination, HOME)
  assert.equal(b.nextRoamAt, 5000 + ROAM_DELAY_MS[0], '刚回到 idle 重新计时，不会马上出门')
  b = behaviorStep(b, { type: 'state', state: 'offline' }, 6000, rnd)
  assert.equal(b.destination, HOME)
  b = behaviorStep(b, { type: 'state', state: 'wait' }, 7000, rnd)
  assert.equal(b.destination, HOME, 'wait 只是角标')
  assert.equal(destinationFor({ state: 'happy' }), HOME, '没有上一个目的地时回床')
})

test('behaviour: a message sends her to the phone, the reply sends her back, reading times out after a minute', () => {
  const rnd = () => 0.5
  let b = createBehavior(0, rnd)
  b = behaviorStep(b, { type: 'state', state: 'watch' }, 0, rnd)
  b = behaviorStep(b, { type: 'incoming' }, 1000, rnd)
  assert.equal(b.destination, 'phone')
  assert.equal(b.readingUntil, 1000 + READING_MS)
  b = behaviorStep(b, { type: 'state', state: 'watch', badge: true }, 5000, rnd)
  assert.equal(b.destination, 'phone', '轮询不打断看手机')
  b = behaviorStep(b, { type: 'reply' }, 9000, rnd)
  assert.equal(b.reading, false)
  assert.equal(b.destination, 'desk', '回复到了回原来的位置')
  assert.equal(b.replyUntil, 9000 + REPLY_MS)
  assert.equal(nextWakeAt(b), 9000 + REPLY_MS)
  b = behaviorStep(b, { type: 'tick' }, 9000 + REPLY_MS, rnd)
  assert.equal(b.replyUntil, null)
  // 超时：一分钟没回复就放下手机
  b = behaviorStep(b, { type: 'state', state: 'idle' }, 20_000, rnd)
  b = behaviorStep(b, { type: 'incoming' }, 21_000, rnd)
  assert.equal(nextWakeAt(b), 21_000 + READING_MS)
  b = behaviorStep(b, { type: 'tick' }, 21_000 + READING_MS - 1, rnd)
  assert.equal(b.destination, 'phone')
  b = behaviorStep(b, { type: 'tick' }, 21_000 + READING_MS, rnd)
  assert.equal(b.destination, HOME)
  assert.equal(b.reading, false)
  // 看手机期间不出门，睡觉也要等看完
  b = behaviorStep(b, { type: 'incoming' }, 100_000, rnd)
  b = behaviorStep(b, { type: 'state', state: 'sleep' }, 100_500, rnd)
  assert.equal(b.destination, 'phone')
  b = behaviorStep(b, { type: 'reply' }, 101_000, rnd)
  assert.equal(b.destination, 'sleep')
})

test('behaviour: idle roaming every 2–5 minutes to front/window/bookshelf for 1–2 minutes, then back to bed, never twice in a row', () => {
  const picks = []
  let seed = 0
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  let b = createBehavior(0, rnd)
  assert.ok(b.nextRoamAt >= ROAM_DELAY_MS[0] && b.nextRoamAt <= ROAM_DELAY_MS[1])
  assert.equal(nextWakeAt(b), b.nextRoamAt)
  let now = 0
  for (let i = 0; i < 12; i++) {
    now = nextWakeAt(b)
    b = behaviorStep(b, { type: 'tick' }, now, rnd)
    assert.ok(ROAM_TARGETS.includes(b.roam), `出门去 ${b.roam}`)
    assert.equal(b.destination, b.roam)
    assert.ok(b.roamUntil - now >= ROAM_STAY_MS[0] && b.roamUntil - now <= ROAM_STAY_MS[1], '待 1–2 分钟')
    picks.push(b.roam)
    const tooEarly = behaviorStep(b, { type: 'tick' }, b.roamUntil - 1, rnd)
    assert.equal(tooEarly.destination, b.roam, '没到时间不回')
    now = b.roamUntil
    b = behaviorStep(b, { type: 'tick' }, now, rnd)
    assert.equal(b.destination, HOME, '时间到回床')
    assert.ok(b.nextRoamAt - now >= ROAM_DELAY_MS[0] && b.nextRoamAt - now <= ROAM_DELAY_MS[1], '下次 2–5 分钟后')
  }
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i], picks[i - 1])
  assert.ok(new Set(picks).size === 3, '三个地方都去过')
  // 出门时来了消息：先看手机，之后不再接着逛
  b = behaviorStep(b, { type: 'tick' }, nextWakeAt(b), rnd)
  assert.ok(b.roam)
  b = behaviorStep(b, { type: 'incoming' }, nextWakeAt(b) - 10, rnd)
  assert.equal(b.roam, null)
  assert.equal(b.destination, 'phone')
  // 演示/截图：指定去哪、待多久
  b = behaviorStep(b, { type: 'reply' }, 1e6, rnd)
  b = behaviorStep(b, { type: 'roam', target: 'window', stayMs: 5000 }, 1e6, rnd)
  assert.equal(b.destination, 'window')
  assert.equal(b.roamUntil, 1e6 + 5000)
  b = behaviorStep(b, { type: 'roam', target: null }, 1e6 + 1, rnd)
  assert.equal(b.destination, HOME)
  // 睡着了就不出门
  b = behaviorStep(b, { type: 'state', state: 'sleep' }, 2e6, rnd)
  assert.equal(nextWakeAt(b), null)
  for (const r of [0, 1]) {
    assert.ok(roamDelay(() => r) === ROAM_DELAY_MS[r] && roamStay(() => r) === ROAM_STAY_MS[r])
  }
})

// ───────── 房间页（room/room.js 在替身里跑） ─────────

async function roomPage(options) {
  const ui = roomRenderer(options)
  await new Promise((resolve) => setTimeout(resolve, 5)) // fetch/preload 的微任务
  return ui
}

test('room page: loads scene.json, sits on the bed with the right height, builds occluders/rain/lamp/steam and reports ready', async () => {
  const ui = await roomPage()
  assert.deepEqual(ui.readyInfo, [{ hasScene: true, hasSprites: true, demo: false }])
  assert.equal(ui.documentElement.properties['--stage-w'], '1536px')
  assert.equal(ui.documentElement.properties['--scale'], String(Math.min(960 / 1536, 640 / 1024)))
  assert.deepEqual(ui.place(), { x: 430, y: 800, height: anchorHeight(scene, scene.anchors.bed), facing: 1 })
  assert.equal(ui.shown(), '../assets/sprites-room2/sit-edge.png')
  assert.equal(ui.actor.dataset.sprite, 'sit-edge')
  assert.deepEqual(ui.occluders.children.map((el) => el.dataset.name), scene.occluders.map((oc) => oc.name))
  assert.deepEqual(ui.visibleOccluders(), ['dresser', 'mug'])
  assert.equal(ui.occluders.children[0].properties['clip-path'], clipPolygon(scene.occluders[0].polygon, 1536, 1024))
  assert.equal(ui.rain.children.length, 48)
  assert.equal(ui.rain.properties['clip-path'], clipPolygon(scene.ambient.window.polygon, 1536, 1024))
  assert.equal(ui.lamp.properties['--lx'], '1300px')
  assert.equal(ui.lamp.properties['--r'], '170px')
  assert.equal(ui.steam.properties['--mx'], '1285px')
  assert.ok(!ui.lamp.classList.contains('off'))
  assert.equal(ui.stage.dataset.state, 'idle')
  // 预加载了场景用到的每张图
  const preloaded = ui.created.filter((el) => el.tag === 'img').map((el) => el.src)
  for (const name of sceneSpriteNames(scene)) assert.ok(preloaded.includes(spriteCandidates(name)[0]), name)
  // 气泡在头顶
  assert.equal(ui.bubble.properties['--bx'], '430px')
  assert.equal(ui.bubble.properties['--by'], `${800 - anchorHeight(scene, scene.anchors.bed) - 14}px`)
})

test('room page: watch walks bed → desk along the corridor after standing up, height follows depth, chair appears only when seated', async () => {
  const ui = await roomPage()
  ui.send('State', { state: 'watch' })
  // 先倒放 sit（坐着起身），4 帧 8fps = 500 ms
  assert.equal(ui.actor.dataset.sprite, 'sit-4')
  assert.ok(!ui.demo().walking())
  ui.time.advance(125)
  assert.equal(ui.actor.dataset.sprite, 'sit-3')
  ui.time.advance(400)
  assert.ok(ui.demo().walking(), '起身后开始走')
  assert.ok(ui.actor.classList.contains('walking'))
  assert.match(ui.actor.dataset.sprite, /^walk-[1-4]$/)
  assert.deepEqual(ui.visibleOccluders(), ['dresser', 'mug'], '走路时椅子不挡')
  const route = planPath(scene, 'bed', 'desk')
  const seen = []
  for (let i = 0; i < 8; i++) { ui.time.advance(500); seen.push(ui.place()) }
  // 每一帧都在走廊上，高度 = depth(y) × baseHeight，朝右
  for (const p of seen) {
    assert.ok(onWalkGraph(scene, [p.x, p.y], 1), `${p.x},${p.y} 在走廊上`)
    close(p.height, heightAt(scene, p.y))
  }
  assert.ok(seen.at(-1).x > seen[0].x && seen.some((p) => p.facing === 1))
  assert.ok(ui.actor.dataset.sprite.startsWith('walk-'))
  assert.equal(ui.bubble.properties['--bx'], `${seen.at(-1).x}px`, '气泡跟着走')
  for (let guard = 0; ui.demo().walking() && guard < 200; guard++) ui.time.advance(50)
  assert.ok(!ui.demo().walking(), '到了')
  assert.ok(ui.time.now() > walkDurationMs(route.length), '走了整条路的时间')
  // 到了书桌：先播 sit 过渡（sit-1..4），再换成 sit-back
  assert.match(ui.actor.dataset.sprite, /^sit-[1-4]$/)
  assert.deepEqual(ui.visibleOccluders(), ['chair', 'dresser', 'mug'], '坐下椅背挡住她')
  ui.time.advance(600)
  assert.equal(ui.actor.dataset.sprite, 'sit-back')
  assert.deepEqual(ui.place(), { x: 1150, y: 600, height: 310, facing: 1 })
  // 交叉淡入淡出：换到另一张 <img>
  const active = ui.poses.filter((p) => p.classList.contains('active'))
  assert.equal(active.length, 1)
  assert.equal(active[0].src, '../assets/sprites-room2/sit-back.png')
})

test('room page: a state change mid-walk re-routes from the current spot without teleporting', async () => {
  const ui = await roomPage()
  ui.send('State', { state: 'watch' })
  ui.time.advance(2500)
  const before = ui.place()
  assert.ok(ui.demo().walking())
  ui.send('State', { state: 'sleep' })
  assert.ok(ui.demo().walking(), '没有打断，只换目的地')
  const after = ui.place()
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1, '从当前位置继续')
  ui.time.advance(300)
  assert.equal(ui.place().facing, -1, '掉头往左走')
  assert.ok(ui.actor.dataset.sprite.startsWith('walk-'))
  ui.time.advance(8000)
  assert.ok(!ui.demo().walking())
  assert.equal(ui.actor.dataset.sprite, 'lie-sleep', '躺姿没有坐下过渡')
  assert.deepEqual(ui.place(), { x: 330, y: 642, height: 170, facing: 1 })
  assert.deepEqual(ui.visibleOccluders(), ['bed-cover', 'dresser', 'mug'])
  assert.ok(ui.stage.classList.contains('sleep'))
  assert.ok(ui.lamp.classList.contains('off'), '睡觉熄灯')
  ui.send('State', { state: 'offline' })
  assert.ok(ui.stage.classList.contains('offline') && !ui.stage.classList.contains('sleep'))
  assert.ok(ui.lamp.classList.contains('off'))
  ui.send('State', { state: 'idle' })
  assert.ok(!ui.lamp.classList.contains('off'))
  assert.ok(ui.demo().walking(), '离线回到床')
})

test('room page: a message sends her to lie on the bed with the phone, the reply bubbles for eight seconds and she returns', async () => {
  const ui = await roomPage()
  ui.send('State', { state: 'watch' })
  ui.time.advance(12_000)
  assert.equal(ui.actor.dataset.sprite, 'sit-back')
  ui.send('ChatIncoming', {})
  ui.time.advance(12_000)
  assert.equal(ui.actor.dataset.sprite, 'lie-phone')
  assert.deepEqual(ui.visibleOccluders(), ['bed-cover-low', 'dresser', 'mug'], '趴着时被子只盖到腰')
  ui.send('State', { state: 'watch', badge: true })
  ui.time.advance(1000)
  assert.equal(ui.actor.dataset.sprite, 'lie-phone', '轮询不打断看手机')
  ui.send('ChatReply', { fish: '收到啦' })
  assert.ok(ui.bubble.classList.contains('show'))
  assert.equal(ui.text.textContent, '收到啦')
  assert.ok(ui.demo().walking(), '放下手机回书桌')
  ui.time.advance(REPLY_MS - 1)
  assert.ok(ui.bubble.classList.contains('show'))
  ui.time.advance(1)
  assert.ok(!ui.bubble.classList.contains('show'))
  ui.time.advance(10_000)
  assert.equal(ui.actor.dataset.sprite, 'sit-back')
  // happy / 递文件在原地换图
  ui.send('State', { state: 'happy' })
  assert.equal(ui.actor.dataset.sprite, 'happy')
  assert.ok(!ui.demo().walking())
  ui.send('TranslateDone')
  assert.equal(ui.actor.dataset.sprite, 'done')
  ui.time.advance(HANDOFF_MS)
  assert.equal(ui.actor.dataset.sprite, 'happy')
  ui.send('State', { state: 'idle' })
  assert.ok(ui.demo().walking(), '翻完回床')
  ui.send('Bubble', { text: '翻好了', ms: 1000 })
  assert.equal(ui.text.textContent, '翻好了')
  ui.time.advance(1000)
  assert.ok(!ui.bubble.classList.contains('show'))
})

test('room page: idle roaming goes to front/window/bookshelf and comes back; reduced motion skips frames', async () => {
  const ui = await roomPage()
  ui.run('Math.random = () => 0')
  // 刚回到 idle 时重新计时（最短 2 分钟）：先去书桌再回来
  ui.send('State', { state: 'watch' })
  ui.time.advance(12_000)
  ui.send('State', { state: 'idle' })
  const idleAt = ui.time.now()
  ui.time.advance(12_000)
  assert.equal(ui.demo().place().anchor, HOME)
  assert.ok(!ui.demo().walking())
  ui.time.advance(idleAt + ROAM_DELAY_MS[0] - ui.time.now() - 1)
  assert.ok(!ui.demo().walking(), '2 分钟内不出门')
  ui.time.advance(2)
  const target = ui.demo().behavior().roam
  assert.ok(ROAM_TARGETS.includes(target), '到点出门')
  assert.match(ui.actor.dataset.sprite, /^sit-[1-4]$/, '坐在床沿先起身')
  ui.time.advance(600)
  assert.ok(ui.demo().walking())
  ui.time.advance(10_000)
  assert.equal(ui.demo().place().anchor, target)
  assert.equal(ui.actor.dataset.sprite, scene.anchors[target].sprite)
  ui.time.advance(ROAM_STAY_MS[0] + 10_000)
  assert.equal(ui.demo().place().anchor, HOME, '待够了回床')
  const calm = await roomPage({ reduced: true })
  assert.ok(calm.stage.classList.contains('reduced'))
  calm.send('State', { state: 'watch' })
  assert.ok(calm.demo().walking(), '减少动态效果时不播起身帧，直接走')
  calm.time.advance(10_000)
  assert.equal(calm.actor.dataset.sprite, 'sit-back', '也不播坐下帧')
})

test('room page: settle() finishes the walk at once for screenshots; demo mode runs without window.fish', async () => {
  const ui = await roomPage()
  ui.send('State', { state: 'watch' })
  ui.time.advance(1500)
  assert.ok(ui.demo().walking())
  ui.demo().settle()
  assert.ok(!ui.demo().walking())
  assert.equal(ui.actor.dataset.sprite, 'sit-back')
  assert.deepEqual(ui.visibleOccluders(), ['chair', 'dresser', 'mug'])
  // 浏览器直接打开：?state=sleep&demo=1
  const demo = await roomPage({ fish: null, search: '?state=sleep&demo=1&bubble=你好' })
  assert.equal(demo.readyInfo.length, 0, '没有 window.fish 也不报错')
  assert.equal(demo.stage.dataset.state, 'sleep')
  assert.equal(demo.text.textContent, '你好')
  demo.time.advance(1600)
  assert.equal(demo.demo().behavior().roam, 'window', '演示：先去窗边')
  demo.time.advance(16_000)
  assert.equal(demo.demo().behavior().reading, true, '演示：收到消息')
  demo.time.advance(7_000)
  assert.ok(demo.bubble.classList.contains('show'), '演示：回复气泡')
  assert.equal(demo.demo().behavior().reading, false)
  // Electron 里 --room-demo（有 window.fish 且 demo=1）时主进程推的状态不打断演示
  const electronDemo = await roomPage({ search: '?demo=1' })
  assert.deepEqual(electronDemo.readyInfo, [{ hasScene: true, hasSprites: true, demo: true }])
  assert.equal(electronDemo.callbacks.State, undefined)
})

test('room page: falls back to window.fish.sceneConfig when fetch fails and reports hasScene=false when neither works', async () => {
  const viaIpc = await roomPage({ fetchOk: false })
  assert.deepEqual(viaIpc.readyInfo, [{ hasScene: true, hasSprites: true, demo: false }])
  assert.equal(viaIpc.actor.dataset.sprite, 'sit-edge')
  // 主进程给了图的目录表：直接用它的路径，不逐个目录试
  const indexed = await roomPage({ fish: { sceneConfig: async () => ({ scene: raw(), sprites: { 'sit-edge': 'assets/sprites-room2/sit-edge.png', 'walk-1': 'assets/sprites-anim/walk-1.png' } }) } })
  assert.equal(indexed.shown(), '../assets/sprites-room2/sit-edge.png')
  const imgs = indexed.created.filter((el) => el.tag === 'img').map((el) => el.src)
  assert.ok(imgs.includes('../assets/sprites-anim/walk-1.png'))
  assert.ok(!imgs.includes('../assets/sprites-room2/walk-1.png'), '知道在哪就不试别的目录')
  const none = await roomPage({ fetchOk: false, sceneJson: null })
  assert.deepEqual(none.readyInfo, [{ hasScene: false, hasSprites: false, demo: false }])
  assert.equal(none.occluders.children.length, 0)
  none.send('State', { state: 'watch' }) // 没场景也不炸
  const broken = await roomPage({ sceneJson: { width: 1 } })
  assert.equal(broken.readyInfo[0].hasScene, false)
})

// ───────── 主进程 ─────────

function mainWithRoom(ui, argv) {
  const app = main(ui, argv)
  app.run(`
    stored = { x: 600, y: 200, mode: 'compact', room: { x: 50, y: 60, width: 1000, height: 700 } }
    realRead = fs.readFileSync
    fs.readFileSync = (file, ...rest) => String(file).endsWith('widget.json') ? JSON.stringify(stored) : realRead(file, ...rest)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
    screen = {
      on() {},
      getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }],
      getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }),
      getDisplayMatching: () => ({ workArea: { x: 0, y: 25, width: 1280, height: 807 } }),
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    }
    win.getPosition = () => [600, 200]
    tray = null
  `)
  return app
}

test('main: compact is the default mode, clicking her opens the room window, which remembers its bounds and only hides on close', () => {
  const ui = renderer(), app = mainWithRoom(ui)
  assert.equal(app.run('mode'), 'compact', '没有 --mode 时默认紧凑')
  app.run('floating = initialPosition()')
  assert.equal(app.run('mode'), 'compact')
  assert.deepEqual(JSON.parse(JSON.stringify(app.run('roomBounds'))), { x: 50, y: 60, width: 1000, height: 700 })
  assert.equal(app.windows.length, 0)
  app.handlers['fish:open-room']()
  assert.equal(app.windows.length, 1)
  const room = app.windows[0]
  assert.deepEqual(room.bounds, { x: 50, y: 60, width: 1000, height: 700 }, '用记住的大小位置')
  assert.equal(room.options.frame, undefined, '普通窗口，有标题栏')
  assert.equal(room.options.transparent, undefined)
  assert.ok(!('resizable' in room.options) || room.options.resizable !== false, '可缩放')
  assert.equal(room.options.title, '啾啾的房间')
  assert.ok(room.loaded.file.endsWith(path.join('room', 'index.html')))
  assert.equal(room.loaded.options, undefined)
  assert.ok(room.options.webPreferences.preload.endsWith('preload.cjs'), '同一个 preload')
  assert.equal(room.options.webPreferences.contextIsolation, true)
  room.emit('ready-to-show')
  assert.equal(room.visible, true)
  // 关闭只是隐藏
  const event = room.close()
  assert.equal(event.prevented, true)
  assert.equal(room.visible, false)
  assert.equal(room.destroyed, false)
  app.handlers['fish:open-room']()
  assert.equal(app.windows.length, 1, '再开不新建')
  assert.equal(room.visible, true)
  // 大小位置存进 widget.json 的 room 字段
  room.setBounds({ x: 10, y: 20, width: 800, height: 500 })
  room.emit('resize')
  ui.time.advance(500)
  assert.deepEqual(JSON.parse(JSON.stringify(app.run('stored'))), { x: 600, y: 200, mode: 'compact', room: { x: 10, y: 20, width: 800, height: 500 } })
  // 退出时才真的关
  app.appHandlers['before-quit']()
  assert.equal(room.close().prevented, false)
  assert.equal(room.destroyed, true)
  assert.equal(app.run('roomWin'), null)
  // 记住的位置不在任何屏幕上：放主屏中间
  app.run('roomBounds = { x: 9000, y: 9000, width: 500, height: 400 }')
  assert.deepEqual(JSON.parse(JSON.stringify(app.run('initialRoomBounds()'))), { x: 160, y: 109, width: 960, height: 640 })
})

test('main: send() reaches both windows after room:ready, scene-config serves the validated scene, tray has 打开房间', async () => {
  const ui = renderer(), app = mainWithRoom(ui)
  app.handlers['fish:open-room']()
  const room = app.windows[0]
  app.run("bubble('你好', 1000)")
  assert.equal(ui.text.textContent, '你好', '挂件窗口收到')
  assert.deepEqual(room.sent, [], '房间页还没 ready 不发')
  app.handlers['room:ready']({}, { hasScene: true, hasSprites: true })
  assert.ok(app.logs.some((s) => s.includes('[room] 房间页就绪')))
  assert.ok(room.sent.some(([ch]) => ch === 'fish:state'), 'ready 后立刻推一次状态')
  app.run("bubble('再来', 1000)")
  const plain = (v) => JSON.parse(JSON.stringify(v)) // vm 那边的对象原型不同，比内容
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:bubble', { text: '再来', ms: 1000 }])
  app.run("chatIncoming({ demo: true })")
  assert.ok(room.sent.some(([ch]) => ch === 'fish:chat-incoming'))
  assert.ok(ui.body.classList.contains('reading'), '挂件也收到')
  app.run("chatReply({ fish: '收到' })")
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:chat-reply', { fish: '收到' }])
  for (const channel of ['fish:writing-phase', 'fish:translate-done']) { app.run(`send('${channel}', { stage: 'x' })`); assert.equal(room.sent.at(-1)[0], channel) }
  const config = await app.handlers['fish:scene-config']()
  assert.equal(config.scene.width, 1536)
  assert.equal(config.scene.anchors.bed.sprite, 'sit-edge')
  assert.equal(config.error, null)
  assert.equal(config.sprites['sit-edge'], 'assets/sprites-room2/sit-edge.png')
  assert.equal(config.sprites['walk-1'], 'assets/sprites-anim/walk-1.png')
  assert.equal(config.sprites.happy, 'assets/sprites-v2/happy.png')
  app.run("fs.readFileSync = () => '{ nope'")
  const broken = await app.handlers['fish:scene-config']()
  assert.equal(broken.scene, null)
  assert.match(broken.error, /scene\.json 失败/)
  const source = read('main.mjs')
  assert.match(source, /label: .*打开房间/)
  assert.match(source, /'打开 DSH', click: openDsh/)
  assert.match(source, /ROOM_SHOTS/)
  for (const name of ['room-bed', 'room-desk', 'room-sleep', 'room-phone', 'room-reply', 'room-walking']) assert.ok(source.includes(`'${name}'`), name)
})

test('main: --smoke also opens a hidden room window and waits for room:ready with hasScene; --room-demo loads ?demo=1', async () => {
  const ui = renderer(), app = mainWithRoom(ui, ['electron', '.', '--smoke'])
  app.run('loadTranslator = async () => ({ fake: true })')
  const ready = app.onceHandlers['fish:ready']({}, { hasFish: true, hasRoom: true, hasAnchors: false })
  await new Promise(setImmediate)
  assert.equal(app.windows.length, 1)
  assert.equal(app.windows[0].options.show, false)
  app.windows[0].emit('ready-to-show')
  assert.equal(app.windows[0].visible, false, 'smoke 时房间窗口不显示')
  assert.deepEqual(app.exits, [])
  app.handlers['room:ready']({}, { hasScene: true, hasSprites: true })
  await ready
  assert.deepEqual(app.exits, [0])
  assert.ok(app.logs.includes('smoke ok'))
  assert.ok(app.logs.some((s) => s.includes('房间=有')))
  // 房间页读不到 scene.json：smoke 失败
  const bad = renderer(), badApp = mainWithRoom(bad, ['electron', '.', '--smoke'])
  const badReady = badApp.onceHandlers['fish:ready']({}, { hasFish: true, hasRoom: true })
  await new Promise(setImmediate)
  badApp.handlers['room:ready']({}, { hasScene: false })
  await badReady
  assert.deepEqual(badApp.exits, [1])
  assert.ok(badApp.logs.some((s) => s.includes('smoke fail') && s.includes('scene.json')))
  // --room-demo
  const demoUi = renderer(), demo = mainWithRoom(demoUi, ['electron', '.', '--room-demo'])
  demo.run("openRoom({ demo: true })")
  assert.deepEqual(JSON.parse(JSON.stringify(demo.windows[0].loaded.options)), { query: { demo: '1' } })
  demo.run('rendererReady = true; pollTimer = null; startPolling()')
  assert.equal(demo.run('pollTimer'), null, '演示时不轮询')
})

test('preload exposes openRoom, sceneConfig and roomReady; room page files exist and keep the layer order', () => {
  let api
  vm.runInNewContext(read('preload.cjs'), {
    require: () => ({ contextBridge: { exposeInMainWorld: (_name, value) => { api = value } }, ipcRenderer: { on() {}, removeListener() {}, send() {}, invoke() {} } }),
  })
  for (const method of ['openRoom', 'sceneConfig', 'roomReady']) assert.equal(typeof api[method], 'function', method)
  const preload = read('preload.cjs')
  assert.match(preload, /openRoom: \(\) => ipcRenderer\.send\('fish:open-room'\)/)
  assert.match(preload, /roomReady: \(info\) => ipcRenderer\.send\('room:ready', info \?\? \{\}\)/)
  const html = read('room/index.html')
  const order = ['<img id="bg"', '<div id="actor"', '<div id="occluders"', '<div id="ambient"', '<div id="night"', '<div id="bubble"']
  const positions = order.map((token) => html.indexOf(token))
  assert.ok(positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1])), '背景 → 人物 → 遮挡 → 环境 → 暗蓝层 → 气泡')
  assert.match(html, /<script src="room\.js" type="module">/)
  assert.doesNotMatch(html.replace(/<!--[\s\S]*?-->/g, ''), /debug|调试/i, '页面上没有调试文字（注释不算）')
  const css = read('room/room.css')
  for (const token of ['transform: translate(-50%, -50%) scale(var(--scale))', 'object-position: 50% 100%', 'clip-path', 'prefers-reduced-motion', 'grayscale(1)', 'radial-gradient', '#rain i', '#steam i', 'opacity var(--fade-ms)']) assert.ok(css.includes(token), `room.css 缺 ${token}`)
  assert.equal(FADE_MS, 400)
  assert.match(read('room/room.js'), /requestAnimationFrame/)
  assert.match(read('renderer.js'), /api\.openRoom/)
})
