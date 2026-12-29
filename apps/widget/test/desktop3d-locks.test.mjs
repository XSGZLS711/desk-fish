/**
 * 几个小动作里，胳膊和手有没有从头发、裙子、自己的袖子里穿过去，脸边那绺鬓发让开和落回时干不干净，头发荡开以后脸上有没有破洞，
 * 不动时鬓发把脸围得圆不圆。
 * 用实际蒙皮后的网格，从桌面镜头看过去量。只加载本地站姿，不开窗口，不连接桥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../spike3d/vendor/three.module.js'
import { FRINGE, TEMPLE } from '../desktop3d/haircut.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { depths, facing } from '../desktop3d/measure.mjs'
import { player } from '../desktop3d/player.mjs'
import { SETTLED, turnAt } from '../desktop3d/sway.mjs'
import { deskView, FAR } from '../desktop3d/view.mjs'
import { owners } from './arms.mjs'
import { holes } from './holes.mjs'
import { open, seated } from './models.mjs'

const model = await open(), pose = seated(model), view = deskView().matrixWorldInverse
const meshes = names => { const found = []; model.scene.traverse(o => { if (o.isSkinnedMesh && names.test(o.name)) found.push(o) }); return found }
const hair = meshes(/^(00|01|03|04|07|11|14|22|27)__/), [face] = meshes(/^09__/), [arm] = meshes(/^30__/), [sleeve] = meshes(/^21__/), [lock] = meshes(/^07__/), ears = meshes(/^(16|17)__/)
const [armL] = meshes(/^31__/), sleeveL = meshes(/^19__/), clothes = meshes(/^(02|05|06|08|23|24|25|26|33|34)__/)
const { abs, max, min } = Math
// 两鬓里名字对得上的是第几绺，左右都算。
const names = Object.keys(TEMPLE), numbers = fits => new Set([0, names.length].flatMap(from => names.flatMap((name, i) => fits(name) ? [Object.keys(FRINGE).length + from + i + 1] : [])))
// 垫在脸边最里面的那几片，头发让开以后看着就是皮肤，不算头发。
const pads = numbers(name => name.endsWith('底'))
// 肩上那两绺平时就搭在泡泡袖前头，袖口从它们后面抬起来，隔着半个手掌远。手和胳膊碰没碰着它们，在 desktop3d-dangle 里真的求交。
const hanging = numbers(name => /底$|^垂肩/.test(name))

// 几个点此刻在镜头里的左右、上下、远近，三个数一组。近的大、远的小，左右上下照离镜头 FAR 那么远时算。不给 list 就是整块网格。
const v = new Vector3()
const eye = v => { v.applyMatrix4(view); v.x *= -FAR / v.z; v.y *= -FAR / v.z; return v }
function project(mesh, list) {
  mesh.skeleton.update()
  const n = list?.length ?? mesh.geometry.attributes.position.count, at = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) eye(mesh.getVertexPosition(list?.[i] ?? i, v).applyMatrix4(mesh.matrixWorld)).toArray(at, 3 * i)
  return at
}
// 从镜头朝每个点看过去，这几块网格最靠前的一面有多近，skip 里的几绺不算。数越大越近，那里没有网格就是负无穷。
function front(points, meshes, skip = pads) {
  const near = new Float32Array(points.length / 3).fill(-Infinity), xs = points.filter((_, i) => i % 3 === 0), ys = points.filter((_, i) => i % 3 === 1)
  const [left, right, low, high] = [min(...xs), max(...xs), min(...ys), max(...ys)]
  for (const mesh of meshes) {
    const at = project(mesh), index = mesh.geometry.index.array, { lockAt } = mesh.geometry.attributes
    for (let f = 0; f < index.length; f += 3) {
      if (skip.has(lockAt?.getX(index[f]))) continue
      const [a, b, c] = [3 * index[f], 3 * index[f + 1], 3 * index[f + 2]], ax = at[a], ay = at[a + 1], bx = at[b] - ax, by = at[b + 1] - ay, cx = at[c] - ax, cy = at[c + 1] - ay
      const x0 = ax + min(0, bx, cx), x1 = ax + max(0, bx, cx), y0 = ay + min(0, by, cy), y1 = ay + max(0, by, cy), area = bx * cy - cx * by
      if (x1 < left || x0 > right || y1 < low || y0 > high || !area) continue
      for (let i = 0; i < near.length; i++) {
        const x = xs[i] - ax, y = ys[i] - ay
        if (x < x0 - ax || x > x1 - ax || y < y0 - ay || y > y1 - ay) continue
        const u = (x * cy - cx * y) / area, w = (bx * y - x * by) / area
        if (u >= 0 && w >= 0 && u + w <= 1) near[i] = max(near[i], at[a + 2] + u * (at[b + 2] - at[a + 2]) + w * (at[c + 2] - at[a + 2]))
      }
    }
  }
  return near
}
const every = (list, n) => list.filter((_, i) => i % n === 0)
// 露在袖口外面的一截上臂、小臂和手。
const skin = every(owners(arm).flatMap((name, i) => /^Clav/.test(name) ? [] : [i]), 60)
// 袖子上离肩膀最远的一圈是袖口。
const cuff = (() => {
  const at = sleeve.geometry.attributes.position, joint = new Vector3(-.62, 0, .49), far = Array.from({ length: at.count }, (_, i) => v.fromBufferAttribute(at, i).distanceTo(joint))
  const edge = [...far].sort((a, b) => a - b)[Math.floor(.75 * at.count)]
  return every(far.flatMap((d, i) => d > edge ? [i] : []), 8)
})()
const parts = [['袖口', sleeve, cuff], ['胳膊和手', arm, skin]]
// 左手，从手腕到指尖。
const palm = every(owners(armL).flatMap((name, i) => /^(Hand|Thumb|Index|Middle|Ring|Little)/.test(name) ? [i] : []), 12)

// 从手垂着站定的时候开始，把小动作从头演一遍，每隔几格看一眼。弹簧骨要一格一格走过来。
function act(name, seed, gap, look) {
  let turn = turnAt(0, seed)
  while (turn.hold !== '') turn = turnAt(turn.to + .01, seed)
  const base = turn.from + SETTLED
  for (let k = -20; k <= 30 * seconds(name); k++) {
    const t = k / 30
    pose(base + t, idleMotion(base + t, -Infinity, t > 0 ? { act: { name, t }, since: t, seed } : { seed }))
    if (k >= 0 && k % gap === 0) look(t)
  }
}

test('理头发、伸懒腰、打哈欠时，右胳膊从袖口到指尖都在头发外面，不从里面穿过去', () => {
  for (const [name, seed] of [['tidy', 3], ['tidy', 14], ['stretch', 3], ['yawn', 3]]) act(name, seed, 9, t => {
    const points = Float32Array.from(parts.flatMap(([, mesh, list]) => [...project(mesh, list)])), own = front(points, [arm, sleeve])
    // 伸懒腰时头朝举高的右胳膊歪过去，胳膊有一截在脸的后面，那是对的，不算。
    for (const [what, by] of [['头发', hair], ...name === 'stretch' ? [] : [['脸', [face]]]]) {
      const cover = front(points, by, hanging)
      let from = 0
      for (const [part, , list] of parts) {
        const share = list.filter((_, i) => cover[from + i] > max(own[from + i], points[3 * (from + i) + 2]) + 1e-4).length / list.length
        assert.ok(share < .02, `${name} 第 ${t.toFixed(1)} 秒，${part}有 ${Math.round(100 * share)}% 陷在${what}里`)
        from += list.length
      }
    }
  })
})

test('理头发时手先贴到鬓角，再顺着头发往下捋到肩边', () => {
  const tips = ['Index03R', 'Middle03R', 'Ring03R'].map(name => model.scene.getObjectByName(name)), heights = []
  let touch = Infinity
  act('tidy', 3, 6, t => {
    if (t < 1 || t > 2.9) return
    const points = new Float32Array(tips.flatMap(tip => eye(tip.getWorldPosition(v)).toArray()))
    // 耳朵就长在鬓角后面，捋过去时指尖有一阵子搭在耳根前面，也算。
    front(points, [...hair, ...ears]).forEach((near, i) => assert.ok(near > -Infinity && near < points[3 * i + 2], `第 ${t.toFixed(1)} 秒指尖不在头发上`))
    if (t < 1.3) for (const mesh of hair) { const at = project(mesh); for (let i = 0; i < at.length; i += 3) for (let k = 0; k < 9; k += 3) touch = min(touch, Math.hypot(at[i] - points[k], at[i + 1] - points[k + 1], at[i + 2] - points[k + 2])) }
    heights.push(points[4])
  })
  // 量的是最末一节指骨到头发上最近的一个顶点，指头的皮肤还要往外近一截。
  assert.ok(touch < .15, '手没有碰到鬓角 ' + touch)
  assert.ok(heights[0] - heights.at(-1) > .5 && heights.every((y, i) => !i || y < heights[i - 1] + .03), '没有顺着往下 ' + heights.map(y => y.toFixed(2)))
})

test('叉腰、伸懒腰时，左手在裙子、围裙和自己的袖子外面，不陷进布里', () => {
  // 从手离开身侧看到放回去。
  for (const [name, from, to, what, by] of [['akimbo', 1.5, 7.5, '裙子和围裙', clothes], ['stretch', 1, 4, '袖子', sleeveL]]) for (const seed of [3, 14]) act(name, seed, 7, t => {
    if (t < from || t > to) return
    const points = project(armL, palm), own = front(points, [armL]), cover = front(points, by)
    const share = palm.filter((_, i) => cover[i] > max(own[i], points[3 * i + 2]) + 1e-4).length / palm.length
    assert.ok(share < .03, `${name} 第 ${t.toFixed(1)} 秒，左手有 ${Math.round(100 * share)}% 陷在${what}里`)
  })
})

test('叉腰时手搭在胯边的裙子上，喘气、扭身时跟着胯走，不在布上滑', () => {
  const skirt = meshes(/^(02|06)__/), hips = model.scene.getObjectByName('Hips'), hand = model.scene.getObjectByName('HandL'), places = []
  act('akimbo', 3, 6, t => {
    if (t < 3 || t > 6) return
    const points = project(armL, every(palm, 3))
    let gap = Infinity
    for (const mesh of skirt) { const cloth = project(mesh); for (let i = 0; i < cloth.length; i += 3) for (let k = 0; k < points.length; k += 3) gap = min(gap, Math.hypot(cloth[i] - points[k], cloth[i + 1] - points[k + 1], cloth[i + 2] - points[k + 2])) }
    assert.ok(gap < .06, `第 ${t.toFixed(1)} 秒手离开了裙子 ${gap}`)
    places.push(hips.worldToLocal(hand.getWorldPosition(new Vector3())))
  })
  const slid = max(...places.map(at => at.distanceTo(places[0])))
  assert.ok(places.length > 10 && slid < .03, '手在裙子上滑 ' + slid)
})

test('鬓发让到耳后时，脸颊上不剩一截头发，也不露出缝', () => {
  const { position } = face.geometry.attributes
  // 鬓发的弯梢搭着的那片脸颊：眼睛以下，一直到下巴边上。
  const cheek = every(Array.from({ length: position.count }, (_, i) => i).filter(i => position.getX(i) < -.52 && position.getX(i) > -.7 && position.getY(i) > .42 && position.getY(i) < .72 && position.getZ(i) > .85), 3)
  const p = idleMotion(3, -Infinity, { seed: 3 }), covered = tuckR => {
    pose(3, { ...p, tuckR })
    const points = project(face, cheek)
    return front(points, [lock]).filter((near, i) => near > points[3 * i + 2]).length / cheek.length
  }
  assert.ok(covered(0) > .2, '垂着时弯梢本来就搭在脸颊上')
  for (const k of [.3, .6, 1]) assert.ok(covered(k) < .02, `让开 ${k} 时脸颊上还盖着 ${covered(k)}`)
})

test('从正前方看，弯梢搭着的两颊从眼睛到下巴一路往里收，脸不露出直直的两道边', () => {
  const straight = facing([0, 0]), skin = depths([face], straight), over = depths(hair, straight)
  // 一个高度上，脸露出来的最边上离鼻子多远。左右两边都数。
  const edge = (side, y) => { for (let x = 170; x > 60; x--) if (skin(side * x, y) > over(side * x, y)) return x }
  for (const side of [1, -1]) {
    const wide = []
    for (let y = 545; y <= 610; y += 5) wide.push(edge(side, y))
    // 头发直直垂着，到发梢又露出一截脸，看着就是一张方脸。
    wide.slice(1).forEach((x, i) => assert.ok(x < wide[i] + 1.5 && x > wide[i] - 9, `${side > 0 ? '左' : '右'}边脸颊往下一格从 ${wide[i]} 变成 ${x}`))
    assert.ok(wide.at(-1) < .8 * wide[0], `${side > 0 ? '左' : '右'}边从 ${wide[0]} 只收到 ${wide.at(-1)}`)
  }
})

test('从头里往外看，下巴到眼尾、鼻梁到鬓角，每个方向都有皮肤或眼睛挡着，望不穿', () => {
  // 脸、补的脸颊、眼皮、眼珠、睫毛叠在一起才是一张脸，哪一块自己有豁口都不要紧，合起来不能有缝。
  const parts = meshes(/^09__|脸颊$|^[上下]眼睑_|^3[67]__|^睫毛根部/).filter(({ visible }) => visible), step = Math.PI / 240, all = new Set()
  assert.equal(parts.length, 11)
  for (const { geometry: { index, attributes: { position: p } } } of parts) for (const side of [1, -1]) {
    // 一个点在哪个方向：横着从耳朵数到鼻梁，竖着从下往上，一格四分之三度。
    const spots = Array.from({ length: p.count }, (_, i) => {
      const x = side * p.getX(i), y = p.getY(i) - 1, z = p.getZ(i) - .4
      return x > -.05 && z > -.2 && [Math.atan2(z, x) / step, Math.asin(y / Math.hypot(x, y, z)) / step]
    })
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => spots[index.getX(t + k)])
      const area = a && b && c && (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
      if (!area) continue
      for (let j = Math.ceil(min(a[1], b[1], c[1])); j <= max(a[1], b[1], c[1]); j++) for (let i = Math.ceil(min(a[0], b[0], c[0])); i <= max(a[0], b[0], c[0]); i++) {
        const s = ((i - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (j - a[1])) / area, w = ((b[0] - a[0]) * (j - a[1]) - (i - a[0]) * (b[1] - a[1])) / area
        if (s > -1e-6 && w > -1e-6 && s + w < 1 + 1e-6) all.add(side + '/' + i + '/' + j)
      }
    }
  }
  const open = []
  for (const side of [1, -1]) for (let j = -40; j <= 0; j++) for (let i = j < -30 ? 46 : 38; i < 114; i++) if (!all.has(side + '/' + i + '/' + j)) open.push([side, i, j].join('/'))
  assert.deepEqual(open, [], '脸上望得穿')
})

test('眼角后面、左边眉梢底下和眉心的六个针眼都合上了，刘海荡开时不会露出一粒黑点', async () => {
  // 眉毛抹平以后，额头上会挤出几道看不见的细缝，不算。
  const pins = ({ geometry }) => holes(geometry).filter(({ size, y }) => size < .2 && y < 1.2), { scene } = await open()
  assert.equal(pins(scene.getObjectByName(face.name)).length, 6, '模型上本来有六个')
  assert.deepEqual(pins(face), [])
})

test('动作做到一半被点到，鬓发和手一起慢慢放下来，不会一下子跳回去', () => {
  for (const [name, at] of [['tidy', 2.4], ['stretch', 4], ['yawn', 3]]) {
    const show = player(name, { random: () => .5 }), swept = lock.morphTargetInfluences
    let t = 0, before, last = 0
    while (t < at) { show.advance(1 / 30); pose(show.clock, show.frame()); if (show.small) t += 1 / 30 }
    before = swept[0]
    assert.ok(before > .95, `${name} 鬓发没有让开`)
    show.touch()
    for (let k = 1; k <= 45; k++) {
      show.advance(1 / 30)
      pose(show.clock, show.frame())
      assert.ok(abs(swept[0] - before) < .1, `${name} 打断后第 ${k} 格鬓发跳了 ${before} ${swept[0]}`)
      if (swept[0] > 0) last = k
      before = swept[0]
    }
    assert.ok(last > 15 && last < 40, `${name} 过了 ${last} 格才落回去`)
  }
})
