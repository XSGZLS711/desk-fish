/**
 * 两只耳朵、头箍两头的蝴蝶结和头顶的呆毛，照视频里的大肥鱼：耳朵往外往下斜着收尖，底下露一条白绒，跟着心情抬起、垂下，头一转晚一点才到。
 * 前几条只用 ears.mjs 自己铺出来的耳朵和一根头骨，不读模型。后几条用本地站姿模型和手动推进的时钟，每一格真的求交。不开窗口。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Bone, BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Vector3 } from '../spike3d/vendor/three.module.js'
import { besideEar, earShape, moodOf, wagging } from '../desktop3d/ears.mjs'
import { faceOf, recipes } from '../desktop3d/express.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { player } from '../desktop3d/player.mjs'
import { open, seated } from './models.mjs'
import { crossed, surface } from './touching.mjs'

const { abs, cos, max, min, PI } = Math
const smooth = u => (1 - cos(PI * min(1, max(0, u)))) / 2

test('耳朵往外往下斜着收尖，底下露一条白绒；左右照镜子一样，正面朝前，背面朝后', () => {
  const [left, right] = [earShape(1), earShape(-1)], { position: p, normal: n, plume } = left.attributes, other = right.attributes.position
  const rows = new Map()
  for (let i = 0; i < p.count; i++) {
    assert.deepEqual([other.getX(i), other.getY(i), other.getZ(i)], [-p.getX(i), p.getY(i), p.getZ(i)])
    // plume 记着横着在哪：皮从 0 到 1，白绒从 1 到 2。只看正面，按离耳根多远分成二十段。
    const [along, across, , front] = [0, 1, 2, 3].map(k => plume.getComponent(i, k)), key = Math.round(20 * along)
    if (!front || along < 0) continue
    // 上沿、下沿卷到背后去，皮的下边包进来一点，别处都朝前。
    if (across > .2 && across < 1.8 && abs(across - 1) > .1) assert.ok(n.getZ(i) > 0, `正面 ${along}, ${across} 朝着 ${n.getZ(i)}`)
    const row = rows.get(key) ?? { top: -Infinity, seam: [], low: Infinity }
    row.top = max(row.top, p.getY(i))
    row.low = min(row.low, p.getY(i))
    if (across === 1) row.seam.push(p.getY(i))
    rows.set(key, row)
  }
  const row = k => rows.get(k), tall = k => row(k).top - row(k).low
  for (let k = 1; k <= 20; k++) assert.ok(row(k).top < row(k - 1).top, `上沿到第 ${k} 段又翘起来了`)
  // 尖比根低一大截，一路收细，到头是尖的。
  assert.ok(row(0).top - row(20).top > .6 && tall(10) < .75 * tall(0) && tall(19) < .2 * tall(0) && tall(20) < .1, `${tall(0)} ${tall(10)} ${tall(19)} ${tall(20)}`)
  // 白绒从耳根一直露到快到尖上，不到整只的一半。
  for (let k = 0; k <= 16; k++) {
    const seam = row(k).seam.reduce((a, b) => a + b) / row(k).seam.length, white = (seam - row(k).low) / tall(k)
    assert.ok(white > .25 && white < .62, `第 ${k} 段白绒占了 ${white}`)
  }
  // 三角的正面朝外：照着朝向算出来的体积，两边都是正的。
  for (const { attributes: { position }, index } of [left, right]) {
    const [a, b, c] = [0, 1, 2].map(() => new Vector3())
    let volume = 0
    for (let t = 0; t < index.count; t += 3) {
      for (const [k, corner] of [a, b, c].entries()) corner.fromBufferAttribute(position, index.getX(t + k)).setX(corner.x - Math.sign(corner.x) * 1.6).setY(corner.y - 1.1)
      volume += a.dot(b.cross(c)) / 6
    }
    assert.ok(volume > .005 && volume < .2, '体积 ' + volume)
  }
})

test('旁边的头发收到耳朵后面，头顶和耳朵底下的不动，收过去不打折', () => {
  const at = (x, y) => besideEar(new Vector3(x, y, -.2)).x
  for (let y = -1; y <= 2.4; y += .05) {
    let last = -Infinity
    for (let x = 0; x <= 2.2; x += .02) {
      const now = at(x, y)
      assert.equal(at(-x, y) + now, 0)
      // 越往外的还是越往外，隔壁两点最多挤到原来的一成多。
      assert.ok(now > last && now <= x + 1e-9, `(${x.toFixed(2)}, ${y.toFixed(2)}) 收到了 ${now}`)
      if (x < 1.2 || y < .05 || y > 2) assert.equal(now, x)
      last = now
      // 上下挨着的两点也挨着。
      const above = at(x, y + .05)
      assert.ok(abs(above - now) < .16, `(${x.toFixed(2)}, ${y.toFixed(2)}) 上下错开 ${abs(above - now)}`)
    }
  }
  // 耳朵中间那一段，最宽的头发也收到耳根里头。
  assert.ok(at(1.8, 1) < 1.36, at(1.8, 1))
})

test('生气、吓一跳、笑开了耳朵抬起来，委屈、没劲时垂下去，平平淡淡就不动', () => {
  const mood = name => moodOf(faceOf(recipes[name].shapes))
  for (const name of ['cross', 'scream', 'flush', 'bright', 'laugh']) assert.ok(mood(name) > .15, `${name} ${mood(name)}`)
  for (const name of ['plead', 'bored']) assert.ok(mood(name) < -.5, `${name} ${mood(name)}`)
  assert.ok(mood('cross') > mood('laugh'))
  assert.ok(abs(mood('smile')) < .1 && abs(mood('wink')) < .1 && moodOf() === 0)
  for (const name in recipes) assert.ok(abs(mood(name)) < 1)
})

/** 一根头骨上长两只耳朵。tip(L) 是耳尖此刻在头的坐标里的哪里。 */
function pair() {
  const root = new Group(), Head = new Bone(), sides = {}
  Head.name = 'Head'
  Head.position.set(0, .4, .1)
  root.add(Head)
  root.updateMatrixWorld(true)
  const skeleton = new Skeleton([Head])
  for (const [k, name, side] of [['L', '17__左鳍耳', 1], ['R', '16__右鳍耳', -1]]) {
    const geometry = earShape(side), { position } = geometry.attributes, n = position.count
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * n), 4))
    geometry.setAttribute('skinWeight', new BufferAttribute(Float32Array.from({ length: 4 * n }, (_, i) => +(i % 4 === 0)), 4))
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial())
    mesh.name = name
    root.add(mesh)
    mesh.bind(skeleton)
    let end = 0
    for (let i = 0; i < n; i++) if (abs(position.getX(i)) > abs(position.getX(end))) end = i
    sides[k] = { mesh, end }
  }
  const wag = wagging(root, { Head })
  return { Head, wag, tip(k) {
    const { mesh, end } = sides[k]
    root.updateMatrixWorld(true)
    skeleton.update()
    return Head.worldToLocal(mesh.getVertexPosition(end, new Vector3()).applyMatrix4(mesh.matrixWorld))
  } }
}

test('抬起、垂下左右各管各的，抬到头也不竖到头顶上，垂到底也不贴到脖子上', () => {
  const { wag, tip } = pair()
  wag(0)
  const rest = { L: tip('L'), R: tip('R') }
  // 照脸的大小算：耳根在头两侧 1.24，头箍的顶在 2.1 往上，下巴在 .27。这里的高度是从头骨量的，头骨在 .4。
  const at = (L, R, t) => { wag(t, { L, R }); return [tip('L'), tip('R')] }
  const [up, still] = at(.3, 0, .01)
  assert.ok(up.y - rest.L.y > .2 && still.distanceTo(rest.R) < 1e-6)
  const [high] = at(5, 5, .02), [low] = at(-5, -5, .03)
  assert.ok(high.y < 1.4 && high.x > 1.8, `抬到 ${high.toArray()}`)
  assert.ok(low.y > -.4 && low.x > 1.35, `垂到 ${low.toArray()}`)
  for (let k = -20; k < 20; k++) {
    const [a] = at(k / 20, 0, 1 + k / 1000), [b] = at((k + 1) / 20, 0, 1 + k / 1000 + 5e-4)
    assert.ok(b.y > a.y, `要多抬一点，到 ${k / 20} 反而低了`)
  }
})

test('头一转，耳尖落在后面，再甩过头，一秒多就停住；每秒画十二张和一百二十张差不多', () => {
  const { Head, wag, tip } = pair(), runs = [120, 60, 30, 12].map((fps, run) => {
    const from = 100 * (run + 1), row = []
    Head.rotation.y = 0
    wag(from)
    const rest = tip('L')
    for (let i = 1; i <= 2 * fps; i++) {
      // 往她的左手边转，左耳就落在身后那一边。
      Head.rotation.y = .6 * smooth(i / fps / .3)
      wag(from + i / fps)
      if (i % (fps / 6) === 0) row.push(tip('L').sub(rest).z)
    }
    return row
  })
  assert.ok(max(...runs[0].slice(0, 3)) > .03 && min(...runs[0].slice(1, 6)) < -.03, runs[0])
  assert.ok(max(...runs[0].slice(9).map(abs)) < .004, runs[0])
  for (const row of runs) row.forEach((far, i) => assert.ok(abs(far - runs[0][i]) < .012, `${far} ${runs[0][i]}`))
})

test('时钟跳过一段、退回去一点，耳朵都从原样重新开始，不会甩一下', () => {
  const { Head, wag, tip } = pair()
  wag(0)
  const rest = tip('L')
  for (const t of [50, 49.8]) {
    Head.rotation.set(.2, t / 50, 0)
    wag(t)
    assert.ok(tip('L').distanceTo(rest) < 1e-6)
  }
})

// 真模型只开一次，摆好站着的样子。要私有素材。
let whole
const dressed = () => whole ??= (async () => {
  const model = await open(), pose = seated(model), { scene } = model, skins = []
  pose(0, idleMotion(0))
  scene.updateMatrixWorld(true)
  scene.traverse(o => { if (o.isSkinnedMesh) skins.push(o) })
  return { scene, pose, part: key => skins.find(({ name }) => name.startsWith(key)) }
})()
const HEAD = ['13__', '18__', '15__', '16__', '17__', '42__', '43__']

test('耳根埋在旁边的头发里，头箍一直接到蝴蝶结跟前，中间不断；呆毛往她右手边弯，尖朝下', async () => {
  const { part } = await dressed(), [bandL, bandR, tuft, earR, earL, bowL, bowR] = HEAD.map(part)
  for (const [side, band, ear, bow, locks] of [[1, bandL, earL, bowL, ['03__', '07__', '00__', '01__', '04__', '11__', '14__', '22__']], [-1, bandR, earR, bowR, ['03__', '07__', '00__', '01__', '04__', '11__', '14__', '22__']]]) {
    const own = surface(ear)
    assert.ok(locks.some(key => part(key) && crossed(own, surface(part(key))) > 20), `${ear.name}和头发之间空着`)
    // 绕着头箍的圆心，从头顶往旁边每两度都有花边。
    const p = band.geometry.attributes.position, turns = Array.from({ length: p.count }, (_, i) => Math.atan2(side * p.getX(i), p.getY(i) - 1.55) * 180 / PI)
    for (let a = 12; a < 90; a += 2) assert.ok(turns.some(turn => turn >= a && turn < a + 2), `${band.name}在 ${a} 度断开了`)
    // 蝴蝶结扣在头箍的头上：头箍最末那一截离它不到两厘米。
    const last = turns.indexOf(max(...turns)), end = new Vector3().fromBufferAttribute(p, last), q = new Vector3()
    let near = Infinity
    for (let i = 0; i < bow.geometry.attributes.position.count; i++) near = min(near, end.distanceTo(q.fromBufferAttribute(bow.geometry.attributes.position, i)))
    assert.ok(near < .1, `${bow.name}离头箍 ${near}`)
  }
  const { position: t } = tuft.geometry.attributes, spots = Array.from({ length: t.count }, (_, i) => new Vector3().fromBufferAttribute(t, i))
  const root = spots.reduce((a, b) => b.y < a.y && abs(b.x) < .2 ? b : a), tip = spots.reduce((a, b) => b.x < a.x ? b : a), top = max(...spots.map(({ y }) => y))
  assert.ok(tip.x < root.x - .6 && tip.y < top - .3, `根在 ${root.toArray()}，尖在 ${tip.toArray()}`)
})

test('抬手、哈欠、理头发、画画、睡觉时，耳朵、头箍、蝴蝶结和呆毛都不碰胳膊、袖子、衣服和手里的东西', async () => {
  const { scene, pose, part } = await dressed(), mine = HEAD.map(key => surface(part(key))), others = new Map(), touched = []
  // 量法先对一下：头箍左右两半在头顶叠着，量得出来。
  assert.ok(crossed(mine[0], mine[1]) > 0)
  const things = []
  scene.traverse(o => { if (o.isMesh && !/^(00|01|03|04|07|09|11|13|14|15|16|17|18|22|27|36|37|42|43)__|颈|脸|眼|睫|唇|嘴|眉|面颊|鼻|裙|袜|鞋|腿/.test(o.name)) things.push(o) })
  const shown = o => !o || o.visible && shown(o.parent)
  let clock = 0, looked = 0
  const check = label => {
    scene.updateMatrixWorld(true)
    for (const one of mine) one.refresh()
    looked++
    for (const o of things) if (shown(o)) {
      if (others.has(o)) others.get(o).refresh()
      else others.set(o, surface(o))
      for (const one of mine) if (crossed(one, others.get(o))) touched.push(`${label} ${one.mesh.name} 碰到 ${o.name}`)
    }
  }
  for (const name of ['ear', 'yawn', 'tidy']) for (let i = 0, t; (t = i / 60) < seconds(name); i++) {
    pose(clock += 1 / 60, idleMotion(1000 + t, -Infinity, { act: { name, t }, since: t, stand: 21, seed: 14 }))
    if (i % 15 === 0) check(`${name} ${t.toFixed(2)}`)
  }
  for (const [name, from, to] of [['sleep', 1, 8], ['draw', 6, 9]]) {
    const show = player(name)
    for (let i = 0; i < 60 * to; i++) {
      show.advance(1 / 60)
      if (i < 60 * (from - 1)) continue
      pose(clock += 1 / 60, show.frame())
      if (i >= 60 * from && i % 20 === 0) check(`${name} ${(i / 60).toFixed(2)}`)
    }
  }
  assert.ok(looked > 60 && others.size > 15, `看了 ${looked} 格、${others.size} 件`)
  assert.deepEqual(touched, [])
})
