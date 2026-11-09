/**
 * 自由走动：scene2.json 的 floor（地板多边形）、地板寻路（A* + 拉直 + 圆角 + 随机弯一点）、随便挑个空地（spot）、
 * 梯形速度和近大远小的 walkMotion、行为状态机的“逛”，以及房间页（room/room.js 在替身里跑）真的走到空地、一处接一处地逛。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SCENE_FILE, HOME, FADE_MS, WALK_SPEED, WALK_RAMP_MS, SPOT, FLOOR_CLEARANCE, WANDER_MIN_DIST, WANDER_STAY_MS, WANDER_SHARE, ROAM_STAY_MS, PASSBY_TARGET, PASSBY_STAY_MS,
  parseScene, standPoint, depth, heightAt, onFloor, pointInPolygon, planPath, planFloorPath, roundCorners, randomSpot, withSpot,
  walkDurationMs, walkDistanceAt, walkSpeedAt, walkMotion, roamTargets, createBehavior, behaviorStep, nextWakeAt,
} from '../room/lib/scene.mjs'
import { read, roomRenderer, CLASSIC_SCENE } from './harness.mjs'

const raw2 = () => JSON.parse(read(CLASSIC_SCENE)) // 旧的整套场景，见 harness 的 CLASSIC_SCENE
const scene2 = parseScene(raw2())
const close = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≠ ${b}`)
const at = (p) => [p.x, p.y]
const polylineLength = (pts) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0)
const seeded = (seed = 1) => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
/** 折线每一段都在地板里（每 4 像素取一个点）。 */
function insideFloor(scene, points) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4))
    for (let k = 0; k <= n; k++) if (!onFloor(scene, [a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n])) return false
  }
  return true
}

// ───────── 场景 ─────────

test('floor: scene2.json has a walkable floor; every stand point is on it; spot exists only with a floor', () => {
  assert.ok(scene2.floor?.polygon.length >= 3, '有地板多边形')
  assert.ok(!('comment' in scene2.floor))
  for (const name of Object.keys(scene2.anchors)) {
    const p = standPoint(scene2, name)
    assert.ok(onFloor(scene2, at(p)), `${name} 的站位 ${p.x},${p.y} 在地板上`)
  }
  assert.ok(scene2.anchors[SPOT]?.spot, '有 floor：parseScene 加了 spot')
  assert.equal(scene2.anchors[SPOT].sprite, undefined, 'spot 站着用站姿')
  const noFloor = raw2()
  delete noFloor.floor
  assert.equal(parseScene(noFloor).anchors[SPOT], undefined, '没有 floor 就没有 spot')
  // 坏的 floor、和 spot 重名
  const bad = raw2()
  bad.floor.polygon = [[0, 0], [1, 1]]
  assert.throws(() => parseScene(bad), /floor\.polygon 至少要 3 个点/)
  const clash = raw2()
  clash.anchors.spot = { x: 700, y: 800, sprite: 'hug-knees' }
  assert.throws(() => parseScene(clash), /锚点名 spot 留给自由走动用/)
  assert.equal(pointInPolygon([[0, 0], [10, 0], [10, 10], [0, 10]], [5, 5]), true)
  assert.equal(pointInPolygon([[0, 0], [10, 0], [10, 10], [0, 10]], [15, 5]), false)
})

// ───────── 寻路 ─────────

test('planFloorPath: between every pair of anchors, from stand point to stand point, never leaving the floor (with and without the random bend)', () => {
  const names = Object.keys(scene2.anchors).filter((n) => n !== SPOT)
  const rnd = seeded(7)
  for (const from of names) for (const to of names) {
    for (const random of [null, rnd]) {
      const r = planPath(scene2, from, to, random)
      assert.deepEqual(at(r.points[0]), at(standPoint(scene2, from)), `${from}→${to} 从站位出发`)
      assert.deepEqual(at(r.points.at(-1)), at(standPoint(scene2, to)), `${from}→${to} 停在站位`)
      close(r.length, polylineLength(r.points), 1e-6, `${from}→${to} 长度`)
      assert.ok(insideFloor(scene2, r.points), `${from}→${to} 一直在地板上`)
    }
  }
  assert.equal(planPath(scene2, 'bed', 'sleep').length, 0, '床上换姿势不用走')
  // 随机弯一点：比直线长一点点，但不会绕远
  const straight = planPath(scene2, 'front', 'rug')
  const bent = planPath(scene2, 'front', 'rug', () => 0.9)
  assert.equal(straight.points.length, 2, '一眼能到：直线')
  assert.ok(bent.points.length > 2 && bent.length > straight.length && bent.length < straight.length * 1.1, '弯一点')
  // 床到书桌：直线会擦过床的左前方（被床挡住的地方），绕开走
  const bedDesk = planPath(scene2, 'bed', 'desk')
  assert.ok(bedDesk.points.length > 2, '不走直线')
  assert.ok(bedDesk.points.every((p) => !(p.x > 925 && p.y < 828)), '不进床左前方')
  assert.throws(() => planFloorPath(scene2, 'bed', 'attic'), /没有这个锚点/)
  assert.throws(() => planFloorPath(scene2, { x: 'a' }, 'bed'), /出发点 x 要是数字/)
})

test('planFloorPath: goes around a corner of an L-shaped floor with a rounded turn; starts off the floor walk straight in', () => {
  // L 形地板：左边一竖、下面一横，右上角是家具
  const json = raw2()
  json.floor.polygon = [[100, 500], [400, 500], [400, 800], [1400, 800], [1400, 1000], [100, 1000]]
  json.anchors.a = { x: 250, y: 560, sprite: 'hug-knees' }
  json.anchors.b = { x: 1300, y: 900, sprite: 'hug-knees' }
  const sc = parseScene(json)
  const r = planPath(sc, 'a', 'b')
  assert.ok(insideFloor(sc, r.points), '不穿过右上角的家具')
  assert.ok(r.points.length > 4, '拐角是圆弧（很多小段）')
  const straight = Math.hypot(1300 - 250, 900 - 560)
  assert.ok(r.length > straight && r.length < straight * 1.4, `绕过去但不绕远：${r.length.toFixed(0)}`)
  // 圆角切出地板时会缩小半径
  const corner = roundCorners(sc, [[250, 560], [250, 900], [1300, 900]], 400)
  assert.ok(insideFloor(sc, corner.map(([x, y]) => ({ x, y }))))
  // 从地板外面出发：第一段直线走进来
  const off = planPath(sc, { x: 700, y: 600 }, 'b')
  assert.deepEqual(at(off.points[0]), [700, 600])
  assert.ok(insideFloor(sc, off.points.slice(1)), '进来以后都在地板上')
})

test('randomSpot / withSpot: spots are on the floor away from the edge and away from where she stands; withSpot does not mutate', () => {
  const rnd = seeded(3)
  const from = standPoint(scene2, 'bed')
  for (let i = 0; i < 50; i++) {
    const p = randomSpot(scene2, rnd, from)
    assert.ok(onFloor(scene2, at(p), FLOOR_CLEARANCE), `${p.x},${p.y} 离边缘够远`)
    assert.ok(Math.hypot(p.x - from.x, p.y - from.y) >= WANDER_MIN_DIST, '不会挑脚边')
  }
  const noFloor = raw2()
  delete noFloor.floor
  assert.equal(randomSpot(parseScene(noFloor), rnd, from), null)
  const moved = withSpot(scene2, { x: 700, y: 900 })
  assert.deepEqual(at(moved.anchors[SPOT]), [700, 900])
  assert.notEqual(scene2.anchors[SPOT].x, 700, '原来的不动')
  assert.deepEqual(at(standPoint(moved, SPOT)), [700, 900])
  assert.equal(moved.floor, scene2.floor)
})

// ───────── 快慢 ─────────

test('walk timing: trapezoid speed — starts and ends at rest, full speed in the middle, short walks never reach full speed', () => {
  const L = 900
  const T = walkDurationMs(L, WALK_SPEED, WALK_RAMP_MS)
  close(T, (L / WALK_SPEED) * 1000 + WALK_RAMP_MS, 1e-6, '加速减速各多花半个 ramp')
  assert.equal(walkDistanceAt(0, L, WALK_SPEED, WALK_RAMP_MS), 0)
  close(walkDistanceAt(T, L, WALK_SPEED, WALK_RAMP_MS), L)
  assert.equal(walkDistanceAt(T + 500, L, WALK_SPEED, WALK_RAMP_MS), L, '不会走过头')
  assert.equal(walkSpeedAt(0, L, WALK_SPEED, WALK_RAMP_MS), 0, '起步是静止的')
  close(walkSpeedAt(T / 2, L, WALK_SPEED, WALK_RAMP_MS), WALK_SPEED, 1e-6, '中间全速')
  assert.ok(walkSpeedAt(T - 10, L, WALK_SPEED, WALK_RAMP_MS) < WALK_SPEED * 0.1, '到站前慢下来')
  let last = -1
  for (let t = 0; t <= T; t += 7) { const d = walkDistanceAt(t, L, WALK_SPEED, WALK_RAMP_MS); assert.ok(d >= last); last = d }
  // 很短的一段：三角形，到不了全速
  const s = 20
  const Ts = walkDurationMs(s, WALK_SPEED, WALK_RAMP_MS)
  assert.ok(walkSpeedAt(Ts / 2, s, WALK_SPEED, WALK_RAMP_MS) < WALK_SPEED)
  close(walkDistanceAt(Ts / 2, s, WALK_SPEED, WALK_RAMP_MS), s / 2, 1e-6)
  close(walkDistanceAt(Ts, s, WALK_SPEED, WALK_RAMP_MS), s)
  // ramp = 0：原来的匀速
  assert.equal(walkDurationMs(180), 1000)
  assert.equal(walkDistanceAt(500, 900), 90)
})

test('walkMotion: far away she covers less screen per second (perspective), pace ramps up and down, done at the end, mostly-vertical legs keep the facing', () => {
  const far = { points: [{ x: 500, y: 560 }, { x: 900, y: 560 }] }
  const near = { points: [{ x: 500, y: 980 }, { x: 900, y: 980 }] }
  const farT = walkDurationMs(400 / depth(scene2, 560), WALK_SPEED, WALK_RAMP_MS)
  const nearT = walkDurationMs(400 / depth(scene2, 980), WALK_SPEED, WALK_RAMP_MS)
  assert.ok(farT > nearT * 1.2, '同样 400 像素，远处要走得久')
  assert.equal(walkMotion(scene2, far, farT - 1).done, false)
  const end = walkMotion(scene2, far, farT)
  assert.deepEqual([end.x, end.y, end.done, end.progress, end.pace], [900, 560, true, 1, 0])
  const start = walkMotion(scene2, near, 0)
  assert.deepEqual([start.x, start.y, start.pace, start.travelled], [500, 980, 0, 0])
  close(start.height, heightAt(scene2, 980))
  assert.equal(walkMotion(scene2, near, nearT / 2).pace, 1, '中间全速')
  assert.equal(walkMotion(scene2, near, nearT / 2).facing, 1, '往右走')
  // 几乎竖直往下的一段沿用原来的朝向，往左的那段才转身
  const zig = { points: [{ x: 700, y: 600 }, { x: 710, y: 900 }, { x: 400, y: 920 }] }
  const zt = walkDurationMs(polylineLength(zig.points) / 0.85, WALK_SPEED, WALK_RAMP_MS)
  assert.equal(walkMotion(scene2, zig, 400, { initialFacing: -1 }).facing, -1, '竖直段不转身')
  assert.equal(walkMotion(scene2, zig, zt * 2).facing, -1, '最后一段往左')
  assert.equal(walkMotion(scene2, { points: [{ x: 1, y: 900 }] }, 0).done, true, '原地：立刻 done')
})

// ───────── 行为 ─────────

test('behaviour with a floor: wanders to spots most of the time, sometimes to the rug/window/…; one spot after another, now and then a rest on the bed', () => {
  const rnd = seeded(11)
  let b = createBehavior(0, rnd, roamTargets(scene2))
  assert.ok(b.roamTargets.includes(SPOT))
  const picks = []
  let homes = 0
  let lastSpotId = b.spotId
  for (let i = 0; i < 200; i++) {
    const now = nextWakeAt(b)
    b = behaviorStep(b, { type: 'tick' }, now, rnd)
    if (b.roam) {
      picks.push(b.roam)
      const stay = b.roamUntil - now
      if (b.roam === SPOT) {
        assert.ok(stay >= WANDER_STAY_MS[0] && stay <= WANDER_STAY_MS[1], '空地站一会儿')
        assert.equal(b.spotId, lastSpotId + 1, '每次去空地 spotId +1（页面靠它换个点）')
        lastSpotId = b.spotId
      } else if (b.passby) assert.ok(b.roam === PASSBY_TARGET && stay >= PASSBY_STAY_MS[0] && stay <= PASSBY_STAY_MS[1], '路过型：只去窗边站约 20 秒')
      else assert.ok(stay >= ROAM_STAY_MS[0] && stay <= ROAM_STAY_MS[1], `${b.roam} 待久一点`)
    } else { assert.equal(b.destination, HOME); homes++ }
  }
  const spots = picks.filter((p) => p === SPOT).length
  assert.ok(spots / picks.length > WANDER_SHARE - 0.15 && spots / picks.length < WANDER_SHARE + 0.15, `空地的比例 ${spots}/${picks.length}`)
  assert.ok(new Set(picks).size >= 4, `也去别的地方：${[...new Set(picks)].join(' / ')}`)
  assert.ok(homes > 5 && homes < 80, `偶尔回床上歇：${homes} 次`)
  // 指定去空地：spotId 也 +1；看手机打断逛
  const before = b.spotId
  b = behaviorStep(b, { type: 'roam', target: SPOT }, 1e7, rnd)
  assert.equal(b.destination, SPOT)
  assert.equal(b.spotId, before + 1)
  b = behaviorStep(b, { type: 'incoming' }, 1e7 + 10, rnd)
  assert.equal(b.destination, 'phone')
})

// ───────── 房间页 ─────────

const walkUntilStopped = (ui) => { for (let guard = 0; ui.demo().walking() && guard < 600; guard++) ui.time.advance(50) }

test('room page: wander → she gets up, walks (bobbing, frames by distance) to the spot and stands there; the next spot she walks to, never teleports', async () => {
  const ui = roomRenderer()
  await new Promise((resolve) => setTimeout(resolve, 5))
  ui.demo().wander(60_000)
  const spot = { ...ui.demo().scene().anchors[SPOT] }
  assert.ok(onFloor(scene2, at(spot), FLOOR_CLEARANCE), '挑的点在地板上')
  ui.time.advance(FADE_MS + 20)
  assert.ok(ui.demo().walking(), '起身后开始走')
  const trail = []
  const bobs = new Set()
  for (let guard = 0; ui.demo().walking() && guard < 600; guard++) {
    ui.time.advance(50)
    const p = ui.place()
    trail.push(p)
    bobs.add(ui.actor.properties['--bob'])
    assert.match(ui.actor.dataset.sprite ?? '', /^(walk-[1-4]|sit-1)$/)
  }
  for (let i = 1; i < trail.length; i++) {
    const jump = Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y)
    assert.ok(jump < WALK_SPEED * 0.1, `每 50ms 最多走一小步：${jump.toFixed(1)}`)
  }
  assert.ok(bobs.size > 3, '走路时身体有起伏')
  assert.equal(ui.actor.properties['--bob'], '0', '停下来不起伏')
  assert.deepEqual([ui.demo().place().x, ui.demo().place().y], at(spot), '停在空地上')
  assert.equal(ui.demo().place().anchor, SPOT)
  assert.equal(ui.actor.dataset.sprite, 'sit-1', '站姿')
  // 下一块空地：锚点名一样，坐标换了，要走过去
  ui.demo().wander(60_000)
  const next = { ...ui.demo().scene().anchors[SPOT] }
  assert.ok(Math.hypot(next.x - spot.x, next.y - spot.y) > 1)
  ui.time.advance(20)
  assert.ok(ui.demo().walking(), '从空地走到下一块空地')
  const first = ui.place()
  assert.ok(Math.hypot(first.x - spot.x, first.y - spot.y) < 5, '从刚才站的地方出发，不是瞬移')
  // 走到一半又换了一块空地：从当前位置改道
  ui.time.advance(600)
  const mid = ui.place()
  ui.demo().wander(60_000)
  const third = { ...ui.demo().scene().anchors[SPOT] }
  ui.time.advance(20)
  assert.ok(Math.hypot(ui.place().x - mid.x, ui.place().y - mid.y) < 10, '改道不瞬移')
  walkUntilStopped(ui)
  assert.deepEqual([ui.demo().place().x, ui.demo().place().y], at(third))
})
