/**
 * 照视频重做的头箍：从头顶到耳边是不是一道顺的圆弧，花边往两侧收不收得下来，箍跟前的头发压不压得到箍底下去。
 * 前几条只量算出来的网格，最后一条用本地站姿模型，走一遍挂件画头发前的几步。不开窗口。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { comb } from '../desktop3d/comb.mjs'
import { fluff } from '../desktop3d/fluff.mjs'
import { headband, settle } from '../desktop3d/headband.mjs'
import { depths, facing } from '../desktop3d/measure.mjs'
import { open, seated } from './models.mjs'

const { abs, atan2, cos, hypot, max, min, sin, PI } = Math
// 头箍绕着头里这一点弯。
const MIDDLE = 1.25
const degrees = (x, y) => atan2(abs(x), y - MIDDLE) * 180 / PI
/** 从正前方看，头箍每隔 STEP 度最里面、最外面离正中多远，edge 是最里面的那一点在哪。 */
const STEP = 3
function profile(geometry) {
  const { position: p } = geometry.attributes, inner = [], outer = [], edge = []
  for (let i = 0; i < p.count; i++) {
    const x = abs(p.getX(i)), y = p.getY(i) - MIDDLE, k = Math.floor(degrees(x, y + MIDDLE) / STEP), far = hypot(x, y)
    if (far < (inner[k] ?? Infinity)) { inner[k] = far; edge[k] = [x, y] }
    outer[k] = max(outer[k] ?? 0, far)
  }
  return { inner, outer, edge }
}
/** 顺着一串点走，每走一个单位拐多少度，正的都是往下拐。 */
const bends = points => points.slice(2).map((c, i) => {
  const [a, b] = [points[i], points[i + 1]], u = atan2(b[1] - a[1], b[0] - a[0]), v = atan2(c[1] - b[1], c[0] - b[0])
  return (u - v) * 180 / PI / ((hypot(b[0] - a[0], b[1] - a[1]) + hypot(c[0] - b[0], c[1] - b[1])) / 2)
})

test('头箍从头顶到耳边是一道顺的圆弧，两侧不鼓出角；花边头顶最高，往耳边越来越矮', () => {
  const { inner, outer, edge } = profile(headband(1)), arc = edge.slice(0, 75 / STEP)
  // 一路都往下弯，弯得差不多匀。方的头顶在正中是平的，到两侧猛地拐下去。
  const turns = bends(arc), usual = turns.reduce((a, b) => a + b) / turns.length
  for (const [i, turn] of turns.entries()) assert.ok(turn > .5 * usual && turn < 1.7 * usual, `${(i + 1.5) * STEP} 度那里弯得是平均的 ${(turn / usual).toFixed(2)} 倍`)
  assert.ok(arc.at(-1)[0] > 1.1 && arc.at(-1)[1] < .5, `只弯到 ${arc.at(-1)}`)
  const tall = from => outer.slice(from / STEP, from / STEP + 5).reduce((a, b, k) => max(a, b - inner[from / STEP + k]), 0), steps = [0, 15, 30, 45, 60].map(tall)
  assert.ok(steps[0] > .3 && steps[0] < .5, `头顶的花边高 ${steps[0]}`)
  for (let i = 2; i < steps.length; i++) assert.ok(steps[i] < steps[i - 1] - .02, `花边从头顶往下各高 ${steps.map(v => v.toFixed(2))}`)
  assert.ok(steps.at(-1) < .7 * steps[0], `耳边的花边还有头顶的 ${(steps.at(-1) / steps[0]).toFixed(2)}`)
})

test('左右两半在头顶正中合得上，网格朝外，花边的外沿不打折', () => {
  const [left, right] = [1, -1].map(headband)
  // 正中那一排，左右是同一处。
  const middle = ({ attributes: { position: p } }) => Array.from({ length: p.count }, (_, i) => i).filter(i => abs(p.getX(i)) < 1e-6).map(i => [p.getY(i), p.getZ(i)]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const [a, b] = [left, right].map(middle)
  assert.ok(a.length > 20 && a.length === b.length)
  // 褶子左右错开着用，高矮差一点，底下的箍要严丝合缝。
  const hoop = list => list.filter(([y]) => y < MIDDLE + 1.44)
  assert.ok(hoop(a).length > 5)
  hoop(a).forEach((spot, i) => assert.ok(hypot(spot[0] - hoop(b)[i][0], spot[1] - hoop(b)[i][1]) < 1e-5, `箍的正中差了 ${spot} ${hoop(b)[i]}`))
  for (const geometry of [left, right]) {
    const { position: p, normal: n } = geometry.attributes, index = geometry.index.array
    // 从正前方看得见的那一面，三角都朝着前面。反了的话，描边会画到正面上来。
    let toward = 0, away = 0
    for (let t = 0; t < index.length; t += 3) {
      const [i, j, k] = index.subarray(t, t + 3), area = (p.getX(j) - p.getX(i)) * (p.getY(k) - p.getY(i)) - (p.getX(k) - p.getX(i)) * (p.getY(j) - p.getY(i))
      // 箍的正面：整个三角都在箍最靠前的那一层上。
      if ([i, j, k].every(v => n.getZ(v) > .5)) area > 0 ? toward++ : away++
    }
    assert.ok(toward > 500 && away < .02 * toward, `朝前 ${toward}，朝后 ${away}`)
    for (let i = 0; i < p.count; i++) assert.ok(abs(hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-4 && Number.isFinite(p.getX(i)))
  }
})

test('箍跟前的头发压到箍底下，几层的先后不变，挨着的点不裂开；离得远的、箍后面的不动', () => {
  const at = (turn, far, z) => [far * sin(turn * PI / 180), MIDDLE + far * cos(turn * PI / 180), z], out = ([x, y]) => hypot(x, y - MIDDLE)
  const { inner } = profile(headband(1))
  for (const turn of [0, 20, 35, 50, 65]) for (const z of [.8, 1.1, 1.4]) {
    const low = inner[Math.floor(turn / STEP)]
    let last = 0
    for (let far = .9; far < 1.9; far += .01) {
      const was = at(turn, far, z), is = settle([...was]), now = out(is)
      assert.equal(is[2], z)
      assert.ok(abs(degrees(...is) - turn) < 1e-6, '往旁边挪了')
      // 箍的前沿比最里面的那条边高出三毫米，头发顶多和它一般高。
      assert.ok(now < low + .02 && now <= far + 1e-9, `${turn} 度，离正中 ${far.toFixed(2)} 的压到 ${now.toFixed(3)}，箍在 ${low.toFixed(3)}`)
      assert.ok(now > last - 1e-9, '里外的先后倒过来了')
      last = now
      if (far < low - .08) assert.deepEqual(is, was)
    }
  }
  // 从耳朵往下、箍后面高起来的后脑勺，都不归它管。
  for (const spot of [at(95, 1.5, .9), [.9, .4, .8], at(30, 1.45, .1)]) assert.deepEqual(settle([...spot]), spot)
  for (let turn = 0; turn < 90; turn++) for (let z = .2; z < 1.4; z += .05) {
    const [p, q, r] = [at(turn, 1.42, z), at(turn + .5, 1.42, z), at(turn, 1.42, z + .01)], [a, b, c] = [p, q, r].map(spot => settle([...spot]))
    for (const [from, to, near, far] of [[a, b, p, q], [a, c, p, r]]) {
      const moved = hypot(...from.map((v, k) => v - to[k])), usual = hypot(...near.map((v, k) => v - far[k]))
      assert.ok(moved < usual + .02, `${turn} 度，前后 ${z.toFixed(2)}：挨着的两点扯开了 ${moved.toFixed(3)}`)
    }
  }
})

test('真的头发上，从前面和两边看，头箍整条露在头发外面，只有呆毛的根从它前头过', async () => {
  const model = await open(), hair = [], hoop = [], tuft = []
  seated(model)
  model.scene.traverse(o => { if (o.isMesh && /发丝/.test(o.material.name)) comb(o.geometry) })
  fluff(model.scene)
  model.scene.traverse(o => {
    if (!o.isSkinnedMesh) return
    if (/^1[38]__/.test(o.name)) hoop.push(o)
    else if (/^15__/.test(o.name)) tuft.push(o)
    else if (o.geometry.attributes.deep) hair.push(o)
  })
  assert.ok(hoop.length === 2 && tuft.length === 1 && hair.length > 5)
  for (const angle of [[0, 0], [20, 6], [-20, 6], [0, 25]]) {
    const view = facing(angle), [band, over, curl] = [hoop, hair, tuft].map(meshes => depths(meshes, view))
    let seen = 0, hidden = 0
    for (const { geometry: { attributes: { position: p } } } of hoop) for (let i = 0; i < p.count; i++) {
      const x = 200 * p.getX(i), y = 701 - 200 * p.getY(i), z = 200 * p.getZ(i), [u, v, near] = view.flat(x, y, z)
      // 只看箍和花边朝着这边、到耳朵上方为止的点。
      if (degrees(p.getX(i), p.getY(i)) > 60 || near < band(u, v) - 2 || curl(u, v) > near) continue
      seen++
      hidden += +(over(u, v) > near + 1)
    }
    assert.ok(seen > 700 && hidden < .04 * seen, `转 ${angle}：${seen} 点里让头发盖住 ${hidden}`)
  }
})
