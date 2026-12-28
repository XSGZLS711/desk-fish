/**
 * 刘海的弹簧骨：不动时和原来的模型一样，头一转晚一拍跟着甩，停下来就收住，怎么甩都不裂开、不戳进额头。
 * 用本地站姿模型和手动推进的时钟，量每一点在她头上挪了多少，单位和 portrait.mjs 一样，200 是模型里的 1。不开窗口。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Quaternion, Euler, Vector3 } from '../spike3d/vendor/three.module.js'
import { driftMap } from '../desktop3d/facelight.mjs'
import { idleMotion } from '../desktop3d/idle.mjs'
import { player } from '../desktop3d/player.mjs'
import { smoothBrows } from '../desktop3d/unbrow.mjs'
import { open, seated } from './models.mjs'
const { swaying } = await import('../desktop3d/bangs.mjs')

const { abs, cos, hypot, max, min, sin, PI } = Math
const model = await open(), pose = seated(model), still = idleMotion(0)
// 五绺刘海的发梢，看着像 [x, y]：从她右手边到左手边，最后一个是她左边眉心上那根小弯。
const TIPS = [[-151, 499], [-14, 512], [10, 520], [111, 491], [97, 422]]

/** 把一个人的刘海拿出来量。rest 是每一点原来在头上的位置，now() 是此刻的位置，都在建模时的坐标里。 */
function measure(root) {
  const meshes = []
  root.traverse(o => { if (o.isSkinnedMesh && /^(03|27)__/.test(o.name)) meshes.push(o) })
  const { skeleton } = meshes[0], head = skeleton.bones.findIndex(({ name }) => name === 'Head')
  const list = meshes.flatMap(mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => ({ mesh, i })))
  const rest = list.map(({ mesh, i }) => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i))
  const back = new Matrix4()
  const now = (some = list) => {
    root.updateMatrixWorld(true)
    skeleton.update()
    back.copy(skeleton.bones[head].matrixWorld).multiply(skeleton.boneInverses[head]).invert()
    return some.map(({ mesh, i }) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(back))
  }
  const ends = TIPS.map(([x, y]) => {
    const far = rest.map(p => hypot(200 * p.x - x, 701 - 200 * p.y - y))
    return far.indexOf(min(...far))
  })
  const some = ends.map(k => list[k])
  // 五个发梢比原来挪开多少：往她的左手边、往下、往前。
  const swung = () => now(some).map((p, k) => p.sub(rest[ends[k]]).multiplyScalar(200)).map(({ x, y, z }) => new Vector3(x, -y, z))
  return { meshes, head: skeleton.bones[head], rest, now, swung }
}
const her = measure(model.scene)
let clock = 0
// 照 at(秒) 的样子走 length 秒，每张画完调一次 each。
function play(length, at, each, fps = 60) {
  for (let i = 1; i <= Math.round(length * fps); i++) { pose(clock += 1 / fps, at(i / fps)); each?.(i / fps, i) }
}
const smooth = u => (1 - cos(PI * min(1, max(0, u)))) / 2
const turned = much => ({ ...still, tiltY: still.tiltY + much })
// 使劲甩头：左右、点头、歪头一起来，每一样都比她平时的动作快。
const wild = t => ({ ...still, tiltY: still.tiltY + .5 * sin(7 * t), tiltX: still.tiltX + .3 * sin(9 * t + 1), tiltZ: still.tiltZ + .25 * sin(5.3 * t) })

test('刚出场时每一点都在原来的地方，站着时发梢轻轻地漂', () => {
  pose(clock, still)
  her.now().forEach((p, k) => assert.ok(p.distanceTo(her.rest[k]) < 1e-4, `第 ${k} 点挪了 ${p.distanceTo(her.rest[k])}`))
  const low = TIPS.map(() => Infinity), high = TIPS.map(() => -Infinity)
  let quick = 0, before
  play(20, () => still, t => {
    const now = her.swung()
    if (t > 2) now.forEach(({ x }, k) => { low[k] = min(low[k], x); high[k] = max(high[k], x) })
    if (t > 2) quick = max(quick, ...now.map((p, k) => p.distanceTo(before[k]) * 60))
    before = now
  })
  high.forEach((x, k) => assert.ok(x - low[k] > 10 && x - low[k] < 60, `第 ${k} 绺左右漂了 ${x - low[k]}`))
  assert.ok(quick < 90, '漂得太急 ' + quick)
})

test('头一转，刘海先落在后面，再甩过头，停下来一秒多就收住', () => {
  // 两趟的时刻一样，风就一样，差出来的全是转头带起来的。
  const from = clock + 100, plain = [], swung = []
  for (const [much, rows] of [[0, plain], [.5, swung]]) {
    pose(clock = from, still)
    play(1, () => still)
    play(2.5, t => turned(much * smooth(t / .35)), () => rows.push(her.swung()))
  }
  TIPS.forEach((_, k) => {
    const gap = swung.map((row, i) => row[k].clone().sub(plain[i][k])), side = gap.map(({ x }) => x), far = gap.map(v => v.length())
    // 往她的左手边转。
    assert.ok(min(...side.slice(0, 18)) < -3, `第 ${k} 绺没落在后面 ${min(...side.slice(0, 18))}`)
    assert.ok(max(...side.slice(12, 60)) > 8 && max(...far) < 70, `第 ${k} 绺甩了 ${max(...far)}`)
    assert.ok(max(...far.slice(90)) < 4, `第 ${k} 绺停不下来 ${max(...far.slice(90))}`)
  })
})

test('每秒画二十张和一百二十张，甩出来的样子差不多', () => {
  const from = clock + 100, runs = [120, 60, 30, 20].map(fps => {
    const rows = []
    pose(clock = from, still)
    play(1, () => still, null, fps)
    play(1.5, t => turned(.5 * smooth(t / .35)), (_, i) => { if (i % (fps / 10) === 0) rows.push(her.swung()) }, fps)
    return rows
  })
  for (const rows of runs.slice(1)) rows.forEach((row, i) => row.forEach((p, k) => {
    assert.ok(p.distanceTo(runs[0][i][k]) < 12, `第 ${(i + 1) / 10} 秒第 ${k} 绺差了 ${p.distanceTo(runs[0][i][k])}`)
  }))
})

test('使劲甩头，刘海也不裂开，不戳进额头', () => {
  const skin = new Map(), cell = (x, y) => Math.round(50 * x) + ',' + Math.round(50 * y)
  // 额头的皮肤：每个三角形上密密地取点，每四个单位一格，记最靠前的。
  model.scene.traverse(o => {
    if (!o.isSkinnedMesh || !/^09__/.test(o.name)) return
    const { position } = o.geometry.attributes, index = o.geometry.index
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index.getX(i + k)))
      if (max(a.z, b.z, c.z) < .7 || max(a.y, b.y, c.y) < .8) continue
      const n = Math.ceil(max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / .015)
      for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
        const p = a.clone().multiplyScalar(1 - (u + v) / n).addScaledVector(b, u / n).addScaledVector(c, v / n), key = cell(p.x, p.y)
        skin.set(key, max(skin.get(key) ?? -Infinity, p.z))
      }
    }
  })
  const over = p => 200 * (p.z - (skin.get(cell(p.x, p.y)) ?? -Infinity)), clear = her.rest.map(p => min(0, over(p)))
  // 网格里连着的两点，和两块网格挨着的地方。
  const pairs = new Map(), { rest } = her
  let start = 0
  for (const { geometry: { index, attributes: { position } } } of her.meshes) {
    for (let i = 0; i < index.count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const [from, to] = [start + index.getX(i + a), start + index.getX(i + b)].sort((a, b) => a - b)
      pairs.set(from + ',' + to, [from, to])
    }
    start += position.count
  }
  const first = her.meshes[0].geometry.attributes.position.count
  const seam = p => p.y > 1.625 && p.y < 2.33 && p.x > -.45 && p.x < -.05
  const beside = rest.flatMap((p, i) => i >= first && seam(p) ? [i] : []), touching = rest.flatMap((p, i) => {
    if (i >= first || !seam(p)) return []
    const near = beside.map(j => [i, j, p.distanceTo(rest[j])]).sort((a, b) => a[2] - b[2])[0]
    return near && near[2] < .02 ? [near] : []
  })
  assert.ok(skin.size > 500 && pairs.size > 10000 && touching.length > 20)
  let torn = 0, split = 0, deep = 0, far = 0
  pose(clock += 100, still)
  play(3, wild, (_, i) => {
    if (i % 6) return
    const now = her.now()
    for (const [a, b] of pairs.values()) torn = max(torn, 200 * (now[a].distanceTo(now[b]) - rest[a].distanceTo(rest[b])))
    for (const [a, b, was] of touching) split = max(split, 200 * (now[a].distanceTo(now[b]) - was))
    now.forEach((p, k) => {
      const moved = 200 * p.distanceTo(rest[k])
      far = max(far, moved)
      // 再往两边是贴着脸侧的头发，底下没有额头。
      if (moved > 2 && abs(p.x) < .6) deep = max(deep, clear[k] - over(p))
    })
  })
  assert.ok(far > 25 && far < 90, '最多挪了 ' + far)
  assert.ok(torn < 12, '拉长了 ' + torn)
  assert.ok(split < 6, '两片之间裂开了 ' + split)
  assert.ok(deep < 9, '戳进额头 ' + deep)
})

test('时钟跳过一段，从原来的发型重新开始；退回去一点，停在原处等着', () => {
  play(1, wild)
  const before = her.swung()
  pose(clock -= .3, wild(1))
  her.swung().forEach((p, k) => assert.ok(p.distanceTo(before[k]) < 1e-4))
  pose(clock += 50, turned(.6))
  her.now().forEach((p, k) => assert.ok(p.distanceTo(her.rest[k]) < 1e-4))
  let step = 0, last = her.swung()
  play(.5, () => turned(.6), () => { const now = her.swung(); step = max(step, ...now.map((p, k) => p.distanceTo(last[k]))); last = now })
  assert.ok(step < 2, '跳完以后一张动了 ' + step)
})

test('睡着以后刘海几乎不动，隔几格画好的两张叠起来没有重影', () => {
  const show = player('sleep'), from = clock + 100
  let most = 0, count = 0
  while (show.clock < 60) {
    const { still } = show, before = show.clock > 3 && still ? her.swung() : null
    show.advance(still || 1 / 20)
    pose(clock = from + show.clock, show.frame())
    if (!before) continue
    count++
    most = max(most, ...her.swung().map((p, k) => p.distanceTo(before[k])))
  }
  // 中号挂件上一个单位不到 .2 个像素。
  assert.ok(count > 100 && most < 2.5, `${count} 次里最多挪了 ${most}`)
})

test('侧着躺下，刘海往低的那一侧垂，搭着不再漂', async () => {
  const { scene } = await open()
  scene.updateMatrixWorld(true)
  smoothBrows(scene)
  const { head, swung } = measure(scene), sway = swaying(scene, { Head: head }), home = head.quaternion.clone()
  // 先往她的右手边倒，再往左手边倒。
  for (const side of [1, -1]) {
    const low = TIPS.map(() => Infinity), high = TIPS.map(() => -Infinity)
    for (let i = 0; i <= 15 * 60; i++) {
      head.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), side * PI / 2 * smooth(i / 60)).multiply(home)
      scene.updateMatrixWorld(true)
      sway(side * 100 + i / 60)
      if (i > 3 * 60) swung().forEach(({ x }, k) => { low[k] = min(low[k], side * x); high[k] = max(high[k], side * x) })
    }
    TIPS.forEach((_, k) => {
      assert.ok(low[k] < -5, `第 ${k} 绺垂了 ${low[k]}`)
      assert.ok(high[k] - low[k] < 6, `第 ${k} 绺还漂了 ${high[k] - low[k]}`)
    })
  }
})

test('屋里的她缩到五分之一，刘海照样甩，脸上的影子跟着它挪', async () => {
  const [big, small] = await Promise.all([open(), open()]), places = driftMap().places
  const [one, two] = [big, small].map(({ scene }) => {
    scene.updateMatrixWorld(true)
    smoothBrows(scene)
    const got = measure(scene), sway = swaying(scene, { Head: got.head })
    return { ...got, scene, sway, moved: sway.moved(places), home: got.head.quaternion.clone() }
  })
  // 接好以后才缩小。
  small.scene.scale.setScalar(.2)
  const nod = t => new Quaternion().setFromEuler(new Euler(.2 * sin(8 * t), .4 * sin(5 * t), 0))
  const drift = places.map(() => [0, 0]), k = places.findIndex(([x, y]) => abs(x) <= 10 && abs(y - 460) <= 10)
  const near = one.rest.flatMap((p, i) => hypot(200 * p.x - places[k][0], 701 - 200 * p.y - places[k][1]) < 14 ? [i] : [])
  let far = 0, most = 0
  for (let i = 0; i <= 120; i++) {
    for (const { scene, head, home, sway } of [one, two]) {
      head.quaternion.copy(home).multiply(nod(i / 60))
      scene.updateMatrixWorld(true)
      sway(i / 60)
    }
    if (i % 5) continue
    const swung = one.swung()
    far = max(far, ...swung.map(p => p.length()))
    two.swung().forEach((p, k) => assert.ok(p.distanceTo(swung[k]) < .01, `第 ${k} 绺差了 ${p.distanceTo(swung[k])}`))
    // 影子照头发中间那一片挪。
    two.moved((i, x, y) => { drift[i] = [x, y] })
    const now = one.now(), mean = 200 * near.reduce((sum, i) => sum + now[i].x - one.rest[i].x, 0) / near.length
    most = max(most, abs(mean))
    assert.ok(abs(drift[k][0] - mean) < .2 * abs(mean) + .5, `影子挪了 ${drift[k][0]}，头发挪了 ${mean}`)
  }
  assert.ok(far > 15 && most > 5, `发梢甩了 ${far}，中间挪了 ${most}`)
  // 周围没有头发的地方不挪。
  assert.ok(drift.every(([x, y], i) => places[i][1] < 600 || abs(x) + abs(y) < .5))
})
