/**
 * 代码动的她（2026-11-14）：room/lib/puppet.mjs 里不碰 WebGL 的那部分（权重、骨骼矩阵、变形、网格）、room/lib/motion.mjs 的表演
 * （固定种子的随机数、固定步长，结果可重复），scene.mjs 的 parseRigs，以及 assets/room2/rigs/ 下每份骨骼文件自己对得上
 * （父骨骼排在前面、动作和摆动只用到有的骨骼、cut.py 拆出来的图层都在）。没有替身：全是纯函数和仓库里的文件。
 * WebGL 画出来的样子不在这里测（无头 Chrome 里录过预览，见 STATUS.md）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { signedDistance, rawWeight, skinWeights, localMatrix, worldMatrices, deform, buildGrid, mixTint, NO_TINT } from '../room/lib/puppet.mjs'
import { createMotion, seeded, track, restFrame } from '../room/lib/motion.mjs'
import { parseRigs } from '../room/lib/scene.mjs'
import { here } from './harness.mjs'

const SQUARE = [[0, 0], [10, 0], [10, 10], [0, 10]]
const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps

test('signedDistance：多边形里面为正、外面为负，大小是到边的距离', () => {
  assert.ok(close(signedDistance(SQUARE, 5, 5), 5))
  assert.ok(close(signedDistance(SQUARE, 2, 5), 2))
  assert.ok(close(signedDistance(SQUARE, -3, 5), -3))
  assert.ok(close(signedDistance(SQUARE, 13, 14), -5))
})

test('rawWeight：羽化带里从 0 过渡到 1，边线上是一半；ramp 让梢上的权重降到 min', () => {
  const bone = { region: { poly: SQUARE, feather: 2 } }
  assert.equal(rawWeight(bone, 5, 5), 1)
  assert.equal(rawWeight(bone, -5, 5), 0)
  assert.ok(close(rawWeight(bone, 0, 5), 0.5))
  const ramped = { region: { poly: [[0, 0], [10, 0], [10, 100], [0, 100]], feather: 1 }, ramp: { from: [5, 0], to: [5, 100], min: 0.4 } }
  assert.ok(close(rawWeight(ramped, 5, 50), 1 - 0.6 * 0.5))
  assert.ok(rawWeight(ramped, 5, 98) < rawWeight(ramped, 5, 30))
  assert.equal(rawWeight({}, 1, 1), 0, '没有 region 的骨骼不管任何点')
})

test('skinWeights：后列的骨骼优先，一个点的权重加起来不超过 1，谁都不管的点全是 0（钉在原地）', () => {
  const bones = [
    { name: 'body', region: { poly: [[0, 0], [100, 0], [100, 100], [0, 100]], feather: 0.001 } },
    { name: 'head', region: { poly: [[0, 0], [100, 0], [100, 40], [0, 40]], feather: 0.001 } },
  ]
  const pts = new Float32Array([50, 20, 50, 70, 200, 200])
  const [body, head] = skinWeights(bones, pts)
  assert.deepEqual([body[0], head[0]], [0, 1], '头那块全归头')
  assert.deepEqual([body[1], head[1]], [1, 0], '身子那块全归身子')
  assert.deepEqual([body[2], head[2]], [0, 0], '外面的点谁都不管')
  for (let i = 0; i < 3; i++) assert.ok(body[i] + head[i] <= 1 + 1e-6)
})

test('localMatrix / worldMatrices：绕 pivot 转，pivot 本身不动；子骨骼跟着父骨骼转', () => {
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
  const m = localMatrix([10, 10], { rot: 90 })
  assert.ok(apply(m, 10, 10).every((v, i) => close(v, [10, 10][i])))
  const [x, y] = apply(m, 20, 10) // 屏幕坐标 y 朝下，顺时针 90°：右边的点转到下面
  assert.ok(close(x, 10) && close(y, 20), `${x},${y}`)
  const t = apply(localMatrix([0, 0], { tx: 3, ty: -2, sx: 2, sy: 1 }), 1, 1)
  assert.deepEqual(t.map((v) => Math.round(v)), [5, -1])
  const bones = [{ name: 'a', parent: null, pivot: [0, 0] }, { name: 'b', parent: 'a', pivot: [10, 0] }]
  const [, wb] = worldMatrices(bones, { a: { rot: 90 } })
  const [bx, by] = apply(wb, 10, 0)
  assert.ok(close(bx, 0) && close(by, 10), '父骨骼转 90°，子骨骼的 pivot 跟着转到 (0, 10)')
})

test('deform：没有参数时每个点原地不动；全归某根骨骼的点按它的矩阵走', () => {
  const bones = [{ name: 'a', parent: null, pivot: [0, 0], region: { poly: [[0, 0], [20, 0], [20, 20], [0, 20]], feather: 0.001 } }]
  const rest = new Float32Array([5, 5, 50, 50])
  const weights = skinWeights(bones, rest)
  const out = new Float32Array(4)
  deform(rest, weights, worldMatrices(bones, {}), out)
  assert.deepEqual([...out], [5, 5, 50, 50])
  deform(rest, weights, worldMatrices(bones, { a: { tx: 4 } }), out)
  assert.deepEqual([...out], [9, 5, 50, 50], '骨骼外面的点不动')
})

test('buildGrid：只留有她（透明度 > 0）的格子，uv 是 0~1', () => {
  const w = 12, h = 12
  const alpha = new Uint8Array(w * h)
  alpha[2 * w + 2] = 255 // 左上那一格里有一个像素
  const g = buildGrid(alpha, w, h, 6)
  assert.equal(g.indices.length, 6, '一格两个三角形')
  assert.ok([...g.uvs].every((v) => v >= 0 && v <= 1))
  assert.equal(buildGrid(new Uint8Array(w * h), w, h, 6).indices.length, 0, '全透明就没有网格')
})

test('mixTint：0 是原色，1 是目标色调，中间按比例', () => {
  const target = NO_TINT.map((v) => v / 2)
  assert.deepEqual(mixTint(NO_TINT, target, 0), NO_TINT)
  assert.deepEqual(mixTint(NO_TINT, target, 1), target)
  assert.equal(mixTint(NO_TINT, target, 0.5)[0], 0.75)
})

test('track：关键帧之间缓入缓出，两头之外取端点值', () => {
  const keys = [[0, 0], [1, 10], [2, 0]]
  assert.equal(track(keys, -1), 0)
  assert.equal(track(keys, 1), 10)
  assert.equal(track(keys, 0.5), 5)
  assert.ok(track(keys, 0.25) < 2.5, '缓入：前四分之一走得比匀速少')
  assert.equal(track(keys, 5), 0)
})

const BED_LIKE = {
  breathe: { bone: 'body', period: 3, sy: 0.01, ty: -0.5 },
  look: { bone: 'head', angles: [-4, 4], every: [1, 2], turn: [0.3, 0.5] },
  follow: [{ bone: 'hair', k: 0.6 }],
  blink: { every: [1, 2], dur: 0.16 },
  actions: { poke: { 'head.rot': [[0, 0], [0.2, 8], [0.6, 0]], blink: [[0, 0], [0.1, 1], [0.5, 1], [0.6, 0]] } },
}

test('createMotion：同一个种子、同样的步长，结果一模一样；换种子就不一样', () => {
  const run = (seed) => { const m = createMotion(BED_LIKE, { random: seeded(seed) }); return Array.from({ length: 200 }, () => m.step(1 / 30)) }
  assert.deepEqual(run(7), run(7))
  assert.notDeepEqual(run(7), run(8))
})

test('createMotion：呼吸在 1 上下起伏；几秒内一定会转头、会眨眼，眨眼值在 0~1', () => {
  const m = createMotion(BED_LIKE, { random: seeded(3) })
  const frames = Array.from({ length: 6 * 30 }, () => m.step(1 / 30))
  const sy = frames.map((f) => f.bones.body.sy)
  assert.ok(Math.min(...sy) < 1 && Math.max(...sy) > 1)
  assert.ok(sy.every((v) => Math.abs(v - 1) <= 0.0100001))
  const rots = frames.map((f) => f.bones.head.rot)
  assert.ok(Math.max(...rots.map(Math.abs)) > 2, '转过头')
  const blinks = frames.map((f) => f.blink)
  assert.ok(Math.max(...blinks) > 0.9, '眨过眼')
  assert.ok(blinks.every((b) => b >= 0 && b <= 1))
  assert.ok(frames.some((f) => Math.abs(f.bones.hair.rot) > 0.1), '头发跟着头慢半拍')
})

test('createMotion：play 一次性动作叠加在上面、播完就没了；没登记的动作返回 false', () => {
  const quiet = { actions: BED_LIKE.actions }
  const m = createMotion(quiet, { random: seeded(1) })
  assert.equal(m.play('nope'), false)
  assert.equal(m.play('poke'), true)
  const frames = Array.from({ length: 30 }, () => m.step(1 / 30))
  assert.ok(Math.max(...frames.map((f) => f.bones.head?.rot ?? 0)) > 7, '歪头到 8° 附近')
  assert.equal(Math.max(...frames.map((f) => f.blink)), 1, '眯着眼')
  const after = m.step(1 / 30)
  assert.equal(after.bones.head, undefined, '播完不再有偏移')
  assert.equal(after.blink, 0)
})

test('restFrame：k = 1 原样，k = 0 回到静止（转角、平移是 0，缩放是 1，不眨眼）', () => {
  const f = { bones: { body: { sy: 1.02, ty: -1 }, head: { rot: 5 } }, blink: 1 }
  assert.deepEqual(restFrame(f, 1), f)
  assert.deepEqual(restFrame(f, 0), { bones: { body: { sy: 1, ty: -0 }, head: { rot: 0 } }, blink: 0 })
})

test('parseRigs：只能挂在有姿势图的锚点上，名字只能是字母数字和 -；comment 跳过；没有就是空对象', () => {
  const poses = { bed: {}, desk: {} }
  assert.deepEqual(parseRigs(undefined, poses), {})
  assert.deepEqual(parseRigs({ comment: 'x', bed: 'bed', desk: 'desk-2' }, poses), { bed: 'bed', desk: 'desk-2' })
  assert.throws(() => parseRigs({ rug: 'rug' }, poses), /rigs\.rug/)
  assert.throws(() => parseRigs({ bed: '../x' }, poses), /骨骼名/)
  assert.throws(() => parseRigs([], poses), /对象/)
})

const ASSETS = path.join(here, 'assets', 'room2')
const SCENE = JSON.parse(fs.readFileSync(path.join(ASSETS, 'scene2.json'), 'utf8'))

test('scene2.json 登记的每份骨骼：文件和 cut.py 拆出来的图层都在，rect 和姿势图一致', () => {
  const rigs = parseRigs(SCENE.rigs, SCENE.poses)
  assert.ok(Object.keys(rigs).length >= 7, '七处原地姿势都由代码动')
  for (const [anchor, name] of Object.entries(rigs)) {
    const rig = JSON.parse(fs.readFileSync(path.join(ASSETS, 'rigs', `${name}.json`), 'utf8'))
    assert.deepEqual(rig.rect, SCENE.poses[anchor].rect, `${name} 的 rect`)
    assert.equal(rig.pose, SCENE.poses[anchor].image, `${name} 的姿势图`)
    const need = [`${name}.her.png`, `${name}.hole.png`]
    if (rig.eyes?.closed) need.push(path.basename(rig.eyes.closed))
    if (rig.cut?.front) need.push(`${name}.front.png`, ...(rig.off ? [`${name}.front-off.png`] : []))
    for (const f of need) assert.ok(fs.existsSync(path.join(ASSETS, 'rigs', f)), `${name} 缺 ${f}`)
    if (rig.off) assert.equal(rig.off, SCENE.poses[anchor].off, `${name} 的灯灭版和场景登记的一致`)
  }
})

test('每份骨骼自己对得上：父骨骼排在前面，表演里用到的骨骼都有，动作的关键帧按时间排好', () => {
  for (const name of Object.values(parseRigs(SCENE.rigs, SCENE.poses))) {
    const rig = JSON.parse(fs.readFileSync(path.join(ASSETS, 'rigs', `${name}.json`), 'utf8'))
    const seen = new Set()
    for (const b of rig.bones) {
      if (b.parent) assert.ok(seen.has(b.parent), `${name}.${b.name} 的父骨骼 ${b.parent} 要排在前面`)
      assert.ok(b.region?.poly?.length >= 3, `${name}.${b.name} 的 region`)
      seen.add(b.name)
    }
    const m = rig.motion ?? {}
    const used = [m.breathe?.bone, m.look?.bone, ...(m.follow ?? []).map((f) => f.bone), ...(m.flap?.bones ?? []), m.swing?.bone, ...(m.sway ?? []).map((w) => w.bone)].filter(Boolean)
    for (const [act, tracks] of Object.entries(m.actions ?? {})) {
      for (const [key, keys] of Object.entries(tracks)) {
        if (key !== 'blink') used.push(key.split('.')[0])
        for (let i = 1; i < keys.length; i++) assert.ok(keys[i][0] > keys[i - 1][0], `${name}.${act}.${key} 的关键帧要按时间排`)
      }
    }
    for (const b of used) assert.ok(seen.has(b), `${name} 的表演用到了没有的骨骼 ${b}`)
    for (const n of m.idle?.names ?? []) assert.ok(m.actions?.[n], `${name} 的 idle 动作 ${n} 没登记`)
    if (m.blink) assert.ok(rig.eyes?.closed, `${name} 会眨眼就得有闭眼图`)
    assert.ok(m.actions?.poke, `${name} 要有被戳的动作（不再播被戳的片子）`)
    // 跑一段：每一帧都是有限的数
    const motion = createMotion(m, { random: seeded(2) })
    motion.play('poke')
    for (let i = 0; i < 120; i++) {
      const f = motion.step(1 / 30)
      for (const p of Object.values(f.bones)) for (const v of Object.values(p)) assert.ok(Number.isFinite(v), `${name} 第 ${i} 帧有 NaN`)
    }
  }
})
