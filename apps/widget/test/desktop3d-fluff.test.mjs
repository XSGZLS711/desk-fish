// 头发蓬得对不对：整头往外鼓一点，不裂开，发带、鳍耳和脖子边上的不动，压在里头的记得深。
// 拿一个圆壳当头发、一圈布当发带，不读模型。最后一条在真的头发上查，要用本地站姿模型。不开窗口。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BufferAttribute, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SkinnedMesh, SphereGeometry, Vector3,
} from '../spike3d/vendor/three.module.js'
import { comb } from '../desktop3d/comb.mjs'
import { fluff } from '../desktop3d/fluff.mjs'
import { FRINGE, TEMPLE } from '../desktop3d/haircut.mjs'

const { abs, max } = Math
// 头的正中，圆壳照它来。
const MIDDLE = new Vector3(0, 1.38, .32)
const spot = (mesh, i) => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)
const spots = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => spot(mesh, i))
const mean = list => list.reduce((sum, x) => sum + x, 0) / list.length
/** 一个半径是 radius 的圆壳。around 是只要哪半边，从哪转到哪。 */
const shell = (radius, ...around) => new SphereGeometry(radius, 64, 48, ...around).translate(...MIDDLE)
/** 从左耳绕过头顶到右耳的一圈发带，宽 .3，厚厚的几层。 */
const strap = name => [1, 1.06, 1.12, 1.18, 1.24].map(radius => [name, new CylinderGeometry(radius, radius, .3, 64, 4, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(...MIDDLE)])
/** 几块头发、几样戴着的穿在一个人身上，蓬起来。返回每块头发和它原来在哪。 */
function dress(geometries, worn = []) {
  const root = new Group(), hair = geometries.map(geometry => {
    comb(geometry)
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial())
    mesh.name = '长发'
    mesh.skeleton = {}
    root.add(mesh)
    return { mesh, was: spots(mesh) }
  })
  for (const [name, geometry] of worn) root.add(Object.assign(new Mesh(geometry), { name }))
  fluff(root)
  return hair
}
/** 连着的两点动得最不一样的有多不一样，照它们隔多远算。1 就是撕开了一倍。 */
function steepest(hair) {
  let most = 0
  for (const { mesh, was } of hair) {
    const { index } = mesh.geometry, off = spots(mesh).map((p, i) => p.sub(was[i]))
    for (let k = 0; k < index.count; k++) {
      const i = index.getX(k), j = index.getX(k % 3 === 2 ? k - 2 : k + 1), apart = was[i].distanceTo(was[j])
      if (apart > .01) most = max(most, off[i].distanceTo(off[j]) / apart)
    }
  }
  return most
}
/** 从上往下的一片叶子，照 tresses.mjs 记着是第几绺、走了几成、横着在哪、多宽。一排 9 点，正中是第 5 点。 */
const ROWS = 40, WIDE = 9
function leaf(place, number = 1) {
  const sheet = new PlaneGeometry(1, 1, WIDE - 1, ROWS), { position } = sheet.attributes, lockAt = new Float32Array(4 * position.count)
  for (let i = 0; i < position.count; i++) {
    const across = 2 * position.getX(i), down = .5 - position.getY(i)
    lockAt.set([number, down, across, .2], 4 * i)
    position.setXYZ(i, ...place(down, across))
  }
  sheet.setAttribute('lockAt', new BufferAttribute(lockAt, 4))
  return sheet
}

test('整头往外蓬一点，挨着的点跟着一起动，两块头发的接缝不裂开', () => {
  // 左右各半个，中间那一圈两边都有。
  const halves = dress([shell(1.1, 0, Math.PI), shell(1.1, Math.PI, Math.PI)]), moved = new Map()
  let raised = 0
  for (const { mesh, was } of halves) {
    const off = spots(mesh).map((p, i) => p.sub(was[i]))
    was.forEach((from, i) => {
      const out = from.clone().sub(MIDDLE).normalize()
      assert.ok(off[i].length() < .12, '蓬了 ' + off[i].length())
      // 头两侧和后脑勺都鼓出去，方向朝外。脸前面到眉毛往下的是刘海的梢，留在原处。
      if (from.y > .9 && from.y < 2 && from.z < .5) { raised++; assert.ok(off[i].length() > .05 && off[i].dot(out) > .9 * off[i].length(), from.toArray() + ' 只蓬了 ' + off[i].length()) }
      if (from.y < 1.4 && from.z > 1.1) assert.ok(off[i].length() < 1e-6)
      const key = from.toArray().map(x => x.toFixed(5)).join()
      if (moved.has(key)) assert.ok(moved.get(key).distanceTo(off[i]) < 1e-6, '接缝裂开了 ' + key)
      moved.set(key, off[i])
    })
  }
  assert.ok(raised > 500)
  assert.ok(steepest(halves) < .4, '挨着的两点动得不一样 ' + steepest(halves))
})

test('垂到肩膀以下的、贴着脖子的都不动，低头、躺下时不会从脖子前面戳出来', () => {
  const tube = (x, z, top, low) => new CylinderGeometry(.12, .12, top - low, 12, 20).translate(x, (top + low) / 2, z)
  for (const geometry of [tube(1.1, 0, .2, -1.5), tube(.1, .13, 1.1, 0)]) {
    const [{ mesh, was }] = dress([geometry])
    spots(mesh).forEach((p, i) => assert.ok(p.distanceTo(was[i]) < 1e-6))
  }
})

test('发带勒着的地方头发不鼓，旁边的慢慢伏下去，不裂开；鳍耳只管贴着它的那一小块', () => {
  // 头两侧离发带正中 near 到 far 的那些点，平均蓬了多少。
  const rise = ([{ mesh, was }], near, far) => mean(spots(mesh).map((p, i) => [p.distanceTo(was[i]), was[i]]).filter(([, { y, z }]) => y > 1.45 && y < 2.1 && abs(z - MIDDLE.z) >= near && abs(z - MIDDLE.z) < far).map(([off]) => off))
  assert.ok(rise(dress([shell(1.1)]), 0, .06) > .09)
  // 桌面上几块布并成一块，发带的名字跟在别的后面。
  for (const name of ['13__白色发带', '08__腰结、13__白色发带', '18__发带右', '蝴蝶结']) {
    const hair = dress([shell(1.1)], strap(name))
    assert.ok(rise(hair, 0, .06) < .02, name + '：底下还鼓着 ' + rise(hair, 0, .06))
    assert.ok(rise(hair, .4, .5) > .07, name + '：离得远的也没蓬起来')
    assert.ok(steepest(hair) < .7, name + '：伏得太急 ' + steepest(hair))
  }
  // 左耳上伸出来的一片鳍。
  const fin = new SphereGeometry(.15, 24, 16).translate(1.2, 1.4, .2), [{ mesh, was }] = dress([shell(1.1)], [['左鳍耳', fin]])
  const around = (near, far) => mean(spots(mesh).map((p, i) => [p.distanceTo(was[i]), was[i].distanceTo(new Vector3(1.1, 1.4, .2))]).filter(([, d]) => d >= near && d < far).map(([off]) => off))
  assert.ok(around(0, .08) < .02 && around(.4, .6) > .06, `贴着的动了 ${around(0, .08)}，旁边的动了 ${around(.4, .6)}`)
})

test('挨着发带的一绺两边往里掖，绺和绺中间不漏白；离得远了两边和正中一样高', () => {
  // 一绺从头顶顺着头往前垂，发根在发带边上。
  const curl = (down, across) => { const a = .1 + 1.2 * down; return [.2 * across, MIDDLE.y + 1.1 * Math.cos(a), MIDDLE.z + 1.1 * Math.sin(a)] }
  const [{ mesh, was }] = dress([leaf(curl)], strap('13__白色发带'))
  // 第 row 排横着第 column 点，比原来高了多少，从头的正中往外算。
  const up = (row, column) => { const i = row * WIDE + column; return spot(mesh, i).distanceTo(MIDDLE) - was[i].distanceTo(MIDDLE) }
  for (const side of [0, WIDE - 1]) {
    assert.ok(up(0, 4) - up(0, side) > .03, `发根正中 ${up(0, 4)}，边上 ${up(0, side)}`)
    assert.ok(abs(up(ROWS / 2, 4) - up(ROWS / 2, side)) < .01, `半路上正中 ${up(ROWS / 2, 4)}，边上 ${up(ROWS / 2, side)}`)
  }
})

test('压在里面的头发记得比外面的深，越往里越深', () => {
  const layers = dress([.8, .95, 1.1].map(radius => shell(radius))).map(({ mesh, was }) => {
    const { deep } = mesh.geometry.attributes
    assert.ok(deep.array.every(x => x >= 0 && x <= 1))
    return mean(was.map((p, i) => [p, deep.getX(i)]).filter(([p]) => p.y > 1 && p.y < 1.8).map(([, x]) => x))
  })
  assert.ok(layers[0] > layers[1] + .1 && layers[1] > layers[2] + .1 && layers[2] < .1, layers.join('、'))
})

test('耳后的几绺，发根跟着旁边的一起蓬，垂下来的那一截贴着耳根不动，她拢头发时指尖才从边上过得去', () => {
  // 头侧面垂下来的一绺，除了名字全都一样。
  const names = [FRINGE, TEMPLE, TEMPLE].flatMap(Object.keys), hang = (down, across) => [1.1, 2 - 1.1 * down, .1 + .2 * across]
  for (const [name, still] of [['耳后一', true], ['耳后二', true], ['耳下二', true], ['耳前一', false], ['耳下一', false], ['贴脸', false]]) {
    const both = names.flatMap((other, i) => other === name ? i + 1 : [])
    assert.equal(both.length, 2, name + '左右各一绺')
    for (const number of both) {
      const [{ mesh, was }] = dress([leaf(hang, number)]), off = (from, to) => spots(mesh).flatMap((p, i) => was[i].y >= from && was[i].y <= to ? p.distanceTo(was[i]) : [])
      assert.ok(mean(off(1.7, 2)) > .08, `${name}的发根只蓬了 ${mean(off(1.7, 2))}`)
      if (still) assert.ok(max(...off(0, 1.3)) < 1e-6, `${name}垂下来的动了 ${max(...off(0, 1.3))}`)
      else assert.ok(mean(off(1.1, 1.3)) > .08, `${name}只蓬了 ${mean(off(1.1, 1.3))}`)
    }
  }
})

test('垫底的几片藏得再深也不太暗：前面的头发晃开，露出来的不像破了个洞', () => {
  const names = [FRINGE, TEMPLE, TEMPLE].flatMap(Object.keys)
  // 同一处，两层头发底下，放第 number 绺。
  const depth = number => {
    const [, , { mesh }] = dress([shell(1.1), shell(.95), leaf((down, across) => [.2 * across, 1.7 - .5 * down, MIDDLE.z + .8], number)])
    return mean([...mesh.geometry.attributes.deep.array])
  }
  const plain = depth(1 + names.indexOf('贴脸'))
  assert.ok(plain > .5, '普通的一绺只有 ' + plain)
  for (const [i, name] of names.entries()) if (/底$/.test(name)) assert.ok(depth(i + 1) < plain - .15 && depth(i + 1) > .2, `第 ${i + 1} 绺${name} ${depth(i + 1)}，普通的 ${plain}`)
})

test('发辫是编紧的，不动。没带骨头的、空的也不动', () => {
  const root = new Group(), empty = new BufferGeometry(), braid = new SkinnedMesh(shell(1.1), new MeshBasicMaterial()), still = new Mesh(shell(1.1))
  braid.name = '发辫'
  braid.skeleton = {}
  comb(empty)
  for (const mesh of [braid, still]) comb(mesh.geometry)
  root.add(braid, still, new SkinnedMesh(empty))
  const was = [braid, still].map(spots)
  fluff(root)
  ;[braid, still].forEach((mesh, k) => spots(mesh).forEach((p, i) => assert.ok(p.distanceTo(was[k][i]) < 1e-9)))
})

/** 真的她：头发梳好、分好绺、蓬起来，站着建模姿势。返回每块头发和它原来在哪，带着发带的那几块布，还有怎么摆她。 */
async function real() {
  const { open, seated } = await import('./models.mjs'), { paintPortrait } = await import('../desktop3d/portrait.mjs'), { weld } = await import('../desktop3d/weld.mjs')
  const model = await open(), hair = [], bands = [], pose = seated(model)
  paintPortrait(model.scene)
  weld(model.scene)
  model.scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return
    if (/^夜蓝/.test(mesh.material.name)) { comb(mesh.geometry); hair.push({ mesh, was: spots(mesh) }) }
    else if (/(^|、)(13|18)__/.test(mesh.name)) bands.push(mesh)
  })
  fluff(model.scene)
  return { hair, bands, pose, scene: model.scene }
}

test('真的头发上，头顶到两侧都蓬起来，接缝不裂开，发带还露在外面', async () => {
  const { hair, bands } = await real(), band = bands.flatMap(spots).filter(p => p.y > 2), seams = new Map(), sides = []
  for (const { mesh, was } of hair) {
    const { lockAt } = mesh.geometry.attributes
    was.forEach((from, i) => {
      const off = spot(mesh, i).sub(from)
      // 往外最多鼓两厘米。挨着发带的，绺边往里掖，最多三厘米多。
      assert.ok(off.length() < (abs(lockAt.getZ(i)) > .7 ? .17 : .12), `第 ${lockAt.getX(i)} 绺挪了 ${off.length()}`)
      if (abs(from.x) > .9 && from.y > 1 && from.y < 1.8) sides.push(off.x * Math.sign(from.x))
      // 分了绺的各是各的，两边会往里掖，不和别人接着。
      if (lockAt.getX(i)) return
      const key = from.toArray().map(x => x.toFixed(4)).join(), other = seams.get(key)
      if (other) assert.ok(other.distanceTo(off) < 1e-3, '接缝裂开了 ' + key)
      seams.set(key, off)
    })
  }
  // 发带两头接长了，一直垂到耳朵上面，挨着它的那几绺伏着，两侧平均下来少一点。
  assert.ok(sides.length > 500 && mean(sides) > .035, `两侧平均蓬了 ${mean(sides)}`)
  // 发带上朝天的那一圈，正上方没有头发盖着。
  assert.ok(band.length > 50)
  const tall = new Map(), cell = p => Math.round(p.x / .06) + ',' + Math.round(p.z / .06)
  for (const { mesh } of hair) for (const p of spots(mesh)) if (p.y > 1.8 && !/呆毛/.test(mesh.name)) tall.set(cell(p), max(tall.get(cell(p)) ?? -9, p.y))
  const covered = band.filter(p => (tall.get(cell(p)) ?? -9) > p.y + .02)
  assert.ok(covered.length < .5 * band.length, `${band.length} 点里盖住了 ${covered.length}`)
})

/** 从 view 看过去，头发缝里漏出发带的有多少格。看得见发带的一片片，四周都是头发的就是缝。只看头，围裙也在这几块布里。 */
async function leaks(hair, bands, view) {
  const { depths } = await import('../desktop3d/measure.mjs'), dark = depths(hair, view), white = depths(bands, view)
  const seen = new Set(), key = (u, v) => 1e4 * v + u, shown = (u, v) => white(u, v) > dark(u, v)
  let leak = 0
  for (let v = 100; v < 420; v++) for (let u = -300; u < 300; u++) {
    if (seen.has(key(u, v)) || !shown(u, v)) continue
    const patch = [[u, v]]
    let open = false
    seen.add(key(u, v))
    for (const [a, b] of patch) for (const [x, y] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) {
      if (seen.has(key(x, y))) continue
      if (shown(x, y)) { seen.add(key(x, y)); patch.push([x, y]) }
      else if (dark(x, y) === -Infinity) open = true
    }
    if (!open && patch.length < 900) leak += patch.length
  }
  return leak
}

test('真的头发上，从前面和两边看，绺和绺中间都不漏出发带的白', async () => {
  const { facing } = await import('../desktop3d/measure.mjs'), { hair, bands } = await real()
  for (const angle of [[-35, 5], [-20, -5], [-8, 12], [8, -5], [8, 12], [20, -5], [35, 5], [20, 30]]) {
    const leak = await leaks(hair.map(({ mesh }) => mesh), bands, facing(angle))
    assert.ok(leak < 6, `转 ${angle[0]} 度、抬 ${angle[1]} 度，漏了 ${leak} 格`)
  }
})

test('她左右看看、伸懒腰时，头发荡开了也不漏：照桌面的镜头，绺和绺中间看不见发带的白', async () => {
  const { facing } = await import('../desktop3d/measure.mjs'), { idleMotion } = await import('../desktop3d/idle.mjs')
  const { hair, bands, pose, scene } = await real(), view = facing([20, 6]), spot = new Vector3()
  // 这一刻她每一块网格摆在哪，照原样抄一份。
  const now = mesh => {
    const at = new Float32Array(3 * mesh.geometry.attributes.position.count)
    for (let i = 0; i < at.length / 3; i++) mesh.getVertexPosition(i, spot).applyMatrix4(mesh.matrixWorld).toArray(at, 3 * i)
    return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)).setIndex(mesh.geometry.index))
  }
  // 一格一格从头走过来，头发才荡得和她真动时一样，只挑几刻看。
  for (const [k, [name, act, moments]] of [['左右看看', 'glance', [0, .6, 1.2, 1.8, 2.4, 3, 3.5]], ['伸懒腰', 'stretch', [2.4, 2.5, 2.6, 2.7]]].entries()) {
    const from = 5000 + 100 * k
    for (let i = -24; i <= 24 * moments.at(-1); i++) {
      const t = i / 24
      pose(from + t, { face: {}, ...idleMotion(from + t, -Infinity, { act: t < 0 ? null : { name: act, t }, since: t < 0 ? 20 + t : t, stand: 20 + t, seed: 14 }) })
      if (!moments.some(at => Math.round(24 * at) === i)) continue
      scene.updateMatrixWorld(true)
      for (const mesh of [...hair.map(({ mesh }) => mesh), ...bands]) mesh.skeleton.update()
      const leak = await leaks(hair.map(({ mesh }) => now(mesh)), bands.map(now), view)
      assert.equal(leak, 0, `${name}第 ${t.toFixed(2)} 秒漏了 ${leak} 格`)
    }
  }
})
