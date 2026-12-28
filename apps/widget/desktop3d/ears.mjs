// 两只耳朵，照视频里的大肥鱼做（「大肥鱼火鸡面」为准，「欢迎光临麦当当」作补充）：长在眼睛旁边，从鬓角后面伸出来，
// 往外、往后、往下斜着，到尖上收细。上面是一张深色的皮，底下一条白绒，下沿一道浅浅的波浪。头箍两头各别一只蓝蝴蝶结，正好盖在耳根上。
// 桌面挂件和灯塔画室用同一份，模型文件不用改。单位是模型里的 1，合二十厘米。
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { bind, graft, regrow } from './graft.mjs'

const { abs, ceil, cos, exp, hypot, max, min, sin, sqrt, tanh, PI } = Math
const mix = (a, b, t) => a + (b - a) * t
const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x) }

// 先在摊平的一张图上描左耳：横着从耳根往尖上数，竖着就是模型里的高度。照视频里正对着镜头的六格，按两只眼珠对齐了量的，左右耳取中间。
// 皮的上沿，从蝴蝶结底下斜着往外落，到尖上绕一个小圆头。根上多往上长一截，藏在蝴蝶结后面，低头、抬耳朵时中间才不会漏一块。
const TOP = [[-.21, 1.61], [0, 1.575], [.137, 1.495], [.256, 1.392], [.375, 1.297], [.495, 1.203], [.614, 1.110], [.733, 1.022], [.828, .960], [.905, .913], [.948, .888], [.957, .873], [.944, .864]]
// 皮和白绒的交界，也往下斜，缓一点。
const SEAM = [[-.21, 1.145], [0, 1.112], [.137, 1.070], [.256, 1.032], [.375, 1.000], [.495, .975], [.614, .953], [.733, .930], [.828, .908], [.905, .884], [.944, .864]]
// 白绒的下沿，差不多是平的，所以白绒在耳根最宽，到尖上收没了。
const HEM = [[-.21, .888], [0, .872], [.137, .842], [.256, .820], [.375, .806], [.495, .800], [.614, .805], [.733, .821], [.828, .839], [.905, .856], [.944, .864]]
// 下沿的波浪：两片之间的缺口横着在哪，一片比一片宽窄不一样才自然。皮的下沿也有几道，更浅。
const WAVES = [-.09, .05, .17, .30, .47, .62, .78, .944], FOLDS = [-.21, .03, .20, .40, .58, .76, .944]
// 皮有多厚，从耳根到尖上。
const THICK = [.080, .022]

const trail = points => {
  const curve = new CatmullRomCurve3(points.map(([a, y]) => new Vector3(a, y, 0)), false, 'centripetal')
  return t => { const { x, y } = curve.getPointAt(min(1, max(0, t))); return [x, y] }
}
// 一条线横着到 a 的那一点有多高。
const heightOf = points => {
  const at = trail(points), spots = Array.from({ length: 161 }, (_, i) => at(i / 160))
  return a => {
    if (a >= spots.at(-1)[0]) return spots.at(-1)[1]
    const i = max(1, spots.findIndex(([x]) => x >= a)), [b, c] = [spots[i - 1], spots[i]]
    return mix(b[1], c[1], min(1, max(0, (a - b[0]) / (c[0] - b[0]))))
  }
}
const seamAt = heightOf(SEAM), hemAt = heightOf(HEM)
// 横着到 a 时在第几片的哪里，0 是贴着耳根的那头，1 是朝尖的那头；还有往下鼓多少，缺口处是 0。
const waveAt = (cuts, a) => {
  const k = max(1, cuts.findIndex(x => x >= a)), s = min(1, max(0, (a - cuts[k - 1]) / (cuts[k] - cuts[k - 1])))
  return [s, max(0, sin(PI * s ** 1.15)) ** .6]
}

const LONG = .957, COLUMNS = 40
// 横过一片皮：从交界卷进去的一点唇边起，往上到上沿，再翻到背后。
const FRONT = [1.05, 1, .86, .7, .54, .40, .27, .16, .08, .025], BACK = [.025, .08, .16, .28, .44, .62, .8, 1, 1.05]
const STEPS = 7, DOWN = [-.22, 0, .18, .38, .58, .78, .92, 1], UP = [.92, .74, .5, .25]

/** 一只耳朵摊开来的样子：每个点 [往尖上多远, 多高, 朝前鼓出来多少]，三角形，还有画画要用的 plume。 */
function pattern() {
  const spots = [], faces = [], plume = []
  // rows 行，每行一样长，连成一张。
  const sheet = (rows, flip) => {
    const first = spots.length, w = rows[0].length
    rows.forEach((row, i) => row.forEach(([at, mark], j) => {
      spots.push(at)
      plume.push(mark)
      if (!i || !j) return
      const d = first + i * w + j, c = d - 1, b = d - w, a = b - 1
      faces.push(...flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d])
    }))
  }
  const top = trail(TOP)
  // 皮。尖上转得急，那里的格子要密，不然看得出是折线。
  sheet(Array.from({ length: COLUMNS + 1 }, (_, i) => {
    const t = 1 - (1 - i / COLUMNS) ** 1.35, up = top(t), a = mix(SEAM[0][0], SEAM.at(-1)[0], ease(t * .985) * .35 + t * .65), low = [a, seamAt(a)]
    const tall = hypot(up[0] - low[0], up[1] - low[1]), thick = mix(...THICK, ease(up[0] / LONG)) * (1 - exp(-tall / .035)), round = v => sqrt(1 - (1 - min(1, v / .45)) ** 2)
    const fold = .017 * waveAt(FOLDS, a)[1] * ease(tall / .22), along = up[0] / LONG
    // 背后的皮往下多盖一截，从后面看，白绒只露一道边。
    const deep = .6 * max(0, low[1] - hemAt(low[0]))
    return [
      ...FRONT.map(v => [[mix(up[0], low[0], min(1, v)), mix(up[1], low[1] - fold, v > 1 ? .97 : v), thick * (v > 1 ? .55 : round(v) * (1 + .12 * v))], [along, min(1, v), 0, 1]]),
      [[...up, 0], [along, 0, 0, 1]],
      ...BACK.map(v => [[mix(up[0], low[0], min(1, v)), mix(up[1], low[1] - deep, min(1, v)), -(v > 1 ? .2 : .72 * round(v)) * thick], [along, min(1, v), 0, 0]]),
    ]
  }))
  // 白绒，一片一片各铺各的，挨着的两片在缺口上碰头。
  WAVES.slice(1).forEach((end, k) => {
    const start = WAVES[k]
    sheet(Array.from({ length: STEPS + 1 }, (_, i) => {
      const s = i / STEPS, a = mix(start, end, s), belly = waveAt(WAVES, mix(start, end, min(.9999, max(.0001, s))))[1], tall = seamAt(a) - hemAt(a)
      const low = [a, hemAt(a) + (.62 - belly) * .036 * min(1, tall / .10)], high = [a, seamAt(a)], along = a / LONG
      const thick = mix(...THICK, ease(along)), full = .0035 * sin(PI * s)
      const out = w => mix(.80 * thick, .010, ease(max(0, w)) * .9) + full * ease(w * 1.6) * min(1, (1 - w) * 5 + .15)
      return [
        ...DOWN.map(w => [[a, mix(high[1], low[1], w), out(w)], [along, 1 + max(0, w), s, 1]]),
        ...UP.map(w => [[a, mix(high[1], low[1], w), out(w) - .026 * min(1, (1 - w) * 5)], [along, 1 + w, s, 0]]),
      ]
    }), true)
  })
  return { spots, faces, plume }
}

// 左耳根在哪，朝哪边长。往外，也往后斜，从侧面看才是一整只。
const ROOT = new Vector3(1.235, 0, .10), WAY = new Vector3(.839, 0, -.545).normalize(), FACE = new Vector3(-WAY.z, 0, WAY.x)

/** 一只耳朵的网格。side 是哪一边，左 1，右 -1。plume 记着每一点离耳根多远、横着在哪（皮 0 到 1，白绒 1 到 2）、在一片绒的哪里、是不是正面。 */
export function earShape(side) {
  const { spots, faces, plume } = pattern(), at = new Vector3()
  const position = new Float32Array(3 * spots.length)
  spots.forEach(([a, y, n], i) => {
    at.copy(ROOT).addScaledVector(WAY, a).addScaledVector(FACE, n)
    position.set([side * at.x, y, at.z], 3 * i)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('plume', new BufferAttribute(new Float32Array(plume.flat()), 4))
  // 照着右边的，里外要翻过来。
  geometry.setIndex(side > 0 ? faces : faces.map((_, i) => faces[i - i % 3 + [0, 2, 1][i % 3]]))
  geometry.computeVertexNormals()
  return geometry
}

// 旧耳朵长在头箍旁边，两侧的长发从它底下兜出来，正好占着新耳朵的地方。这里把它们收到耳朵后面，贴着头垂下去，过了耳朵再往外飘。
const BESIDE = { from: 1.24, keep: .18, low: [.08, .56], high: [1.5, 1.95] }
/** 旁边头发上的一点收到哪里去，直接改 at。 */
export function besideEar(at) {
  const { from, keep, low, high } = BESIDE, out = abs(at.x) - from
  if (out <= 0) return at
  const near = ease((at.y - low[0]) / (low[1] - low[0])) * (1 - ease((at.y - high[0]) / (high[1] - high[0])))
  at.x -= Math.sign(at.x) * out * near * (1 - keep)
  return at
}
/** 长发的网格照 besideEar 收一收。法线跟着转，不重新算，块和块的接缝才看不出来。 */
export function tuck(geometry) {
  const { position: p, normal: n } = geometry.attributes, at = new Vector3(), way = new Vector3(), u = new Vector3(), v = new Vector3(), q = new Vector3()
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i)
    besideEar(q.copy(at))
    if (q.equals(at)) continue
    // 在这一点的切面上取两小步，看各走到哪里，叉乘就是新的朝向。
    way.fromBufferAttribute(n, i)
    u.set(-way.y, way.x, 0)
    if (u.lengthSq() < .01) u.set(0, -way.z, way.y)
    u.normalize()
    v.crossVectors(way, u)
    const [a, b] = [u, v].map(step => besideEar(step.multiplyScalar(.004).add(at)).sub(q))
    way.crossVectors(a, b).normalize()
    p.setXYZ(i, q.x, q.y, q.z)
    n.setXYZ(i, way.x, way.y, way.z)
  }
  p.needsUpdate = n.needsUpdate = true
}

// 头箍原来到旧耳朵跟前就断了。把它最完整的一片花边照样接下去，一片比一片窄，顺着鬓角后面一直垂到蝴蝶结底下。
// 花边绕着头箍的圆心量：turn 是从头顶往旁边转了几度，low 是贴着头的那条边离圆心多远，front 是那条边在前后哪里。
const HOOP = 1.55, SCALLOP = [36, 57.4]
const along = (points, x) => {
  const i = min(points.length - 1, max(1, points.findIndex(([at]) => at >= x) < 0 ? points.length - 1 : points.findIndex(([at]) => at >= x))), [a, b] = [points[i - 1], points[i]], t = (x - a[0]) / (b[0] - a[0])
  return a.slice(1).map((v, k) => mix(v, b[k + 1], t))
}
const RIM = [[34, 1.074, .592], [57, 1.096, .462], [72, 1.100, .398], [82, 1.146, .366], [92, 1.206, .345]]
// 每一片从几度起，长短是原来的几成，头尾各有多宽。
const PLEATS = [[57.4, .84, 1, .84], [75.4, .70, .84, .60]]
export function band(mesh) {
  const side = /左/.test(mesh.name) ? 1 : -1, g = mesh.geometry, { position: p, normal: n } = g.attributes, count = p.count
  const polar = Array.from({ length: count }, (_, i) => {
    const x = side * p.getX(i), y = p.getY(i) - HOOP
    return [Math.atan2(x, y) * 180 / PI, hypot(x, y), p.getZ(i)]
  })
  const faces = g.index ? [...g.index.array] : Array.from({ length: count }, (_, i) => i), kept = [], piece = []
  for (let i = 0; i < faces.length; i += 3) {
    // 接头两边都多留半格，叠着一点，才不会裂开。
    const face = faces.slice(i, i + 3), middle = face.reduce((sum, k) => sum + polar[k][0] / 3, 0)
    if (middle < SCALLOP[1] + .5) kept.push(...face)
    if (middle > SCALLOP[0] - .5 && middle < SCALLOP[1] + .5) piece.push(...face)
  }
  const used = [...new Set(piece)], order = new Map(used.map((k, i) => [k, i])), source = used
  const spots = [], ways = []
  PLEATS.forEach(([start, scale, from, to], k) => {
    const first = count + k * used.length, last = k === PLEATS.length - 1
    for (const i of used) {
      // 最后一片到头收圆，不留下剪断的毛边。
      const [, r, z] = polar[i], turn = last ? min(polar[i][0], SCALLOP[1]) : polar[i][0], t = (turn - SCALLOP[0]) / (SCALLOP[1] - SCALLOP[0]), there = start + (turn - SCALLOP[0]) * scale
      const round = last ? sqrt(1 - max(0, (t - .6) / .4) ** 2) : 1
      const [low, front] = along(RIM, polar[i][0]), [low2, front2] = along(RIM, there), wide = mix(from, to, t) * round, out = low2 + (r - low) * wide, a = there * PI / 180
      spots.push(side * out * sin(a), HOOP + out * cos(a), front2 + (z - front) * wide)
      const by = (there - turn) * PI / 180, nx = side * n.getX(i), ny = n.getY(i)
      ways.push(side * (nx * cos(by) + ny * sin(by)), ny * cos(by) - nx * sin(by), n.getZ(i))
    }
    kept.push(...piece.map(i => first + order.get(i)))
  })
  // 位置和朝向是新的，颜色、跟着哪根骨头照抄原来那一片。
  const whole = new BufferGeometry()
  for (const [name, old] of Object.entries(g.attributes)) {
    const { itemSize: size, array, normalized } = old, extra = PLEATS.length * used.length, all = new array.constructor((count + extra) * size)
    for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) all[i * size + c] = array[old.isInterleavedBufferAttribute ? i * old.data.stride + old.offset + c : i * size + c]
    PLEATS.forEach((_, k) => source.forEach((i, j) => { for (let c = 0; c < size; c++) all[(count + k * used.length + j) * size + c] = all[i * size + c] }))
    if (name === 'position') all.set(spots, 3 * count)
    if (name === 'normal') all.set(ways, 3 * count)
    whole.setAttribute(name, new BufferAttribute(all, size, normalized))
  }
  whole.setIndex(kept)
  whole.userData = g.userData
  whole.computeBoundingSphere()
  mesh.geometry = whole
}

// 蝴蝶结用她胸前那一只的形状，换个颜色，扣在头箍的头上。先把它在胸口上的仰角放平，飘带收短，只在底下露一点。
const KNOT = { at: [0, .077, .868], lean: .31, size: [.95, 1.24, .95], tail: [-.105, .30, .80] }
// 左边那只的正中，朝外转多少，外头那半翘起来多少。
const PIN = { at: [1.455, 1.475, .345], turn: .52, tilt: .25 }
const BLUE = [97, 122, 182].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
export function ribbons(root) {
  let bow
  root.traverse(mesh => { if (mesh.isSkinnedMesh && /^23__/.test(mesh.name)) bow = mesh })
  if (!bow) return
  const head = bow.skeleton.bones.findIndex(({ name }) => name === 'Head'), { position: p, normal: n, color: c } = bow.geometry.attributes
  const flat = new Matrix4().makeRotationX(KNOT.lean), [low, short, narrow] = KNOT.tail, at = new Vector3(), way = new Vector3()
  // 原来那一只上深浅的变化留着，褶子才看得见。
  const glow = i => c.getX(i) * .3 + c.getY(i) * .5 + c.getZ(i) * .2, usual = Array.from({ length: c.count }, (_, i) => glow(i)).reduce((a, b) => a + b) / c.count
  for (const side of [1, -1]) {
    const geometry = bow.geometry.clone(), { position, normal, color, skinIndex, skinWeight } = geometry.attributes
    const pose = new Matrix4().makeTranslation(side * PIN.at[0], PIN.at[1], PIN.at[2]).multiply(new Matrix4().makeRotationY(side * PIN.turn)).multiply(new Matrix4().makeRotationZ(side * PIN.tilt))
    const spin = pose.clone().multiply(new Matrix4().makeScale(...KNOT.size.map(v => 1 / v))).multiply(flat)
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i).sub(way.set(...KNOT.at)).applyMatrix4(flat)
      if (at.y < low) at.set(at.x * mix(1, narrow, ease((low - at.y) / .06)), low + (at.y - low) * short, at.z)
      at.multiply(way.set(...KNOT.size)).applyMatrix4(pose)
      position.setXYZ(i, at.x, at.y, at.z)
      way.fromBufferAttribute(n, i).transformDirection(spin)
      normal.setXYZ(i, way.x, way.y, way.z)
      const own = (glow(i) / usual) ** .8
      color.setXYZ(i, ...BLUE.map(v => min(1, v * own)))
      skinIndex.setXYZW(i, head, 0, 0, 0)
      skinWeight.setXYZW(i, 1, 0, 0, 0)
    }
    geometry.computeBoundingSphere()
    const mesh = bow.clone(false)
    mesh.geometry = geometry
    mesh.name = side > 0 ? '40__左耳蝴蝶结' : '41__右耳蝴蝶结'
    bow.parent.add(mesh)
  }
}

/** 换上新耳朵，收好旁边的头发，接长头箍，别上蝴蝶结。要在头发梳好以后、给头发接骨头以前调用。灯塔画室的长发是另一个文件里的，自己再调一次 tuck。 */
export function growEars(root) {
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return
    if (/^(00|01|04|11|14|22)__/.test(mesh.name)) tuck(mesh.geometry)
    if (/^(13|18)__/.test(mesh.name)) band(mesh)
    if (!/^(16|17)__/.test(mesh.name)) return
    const geometry = earShape(mesh.name.includes('左') ? 1 : -1), n = geometry.attributes.position.count, old = mesh.geometry
    // 底色由 paint.mjs 的 paintFin 画，这里留白。
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(4 * n).fill(1), 4))
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * n), 4))
    geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(4 * n), 4))
    geometry.computeBoundingSphere()
    mesh.geometry = geometry
    old.dispose()
  })
  ribbons(root)
}

// —— 怎么动 ——
// 三节骨头，从耳根到尖上。每一节从哪里起，有多高。
const KNEES = [[0, 1.20], [.34, 1.06], [.64, .955], [LONG, .873]]
// 抬起、垂下时每一节各转几成。抬起来是往上翘着弯的，垂下去整只从根上落。
const RAISE = [.62, .62, .56], DROOP = [.98, .30, .08]
// 心情、动作、甩头加在一起，最多抬起、垂下这么多，再多就竖到蝴蝶结后面、贴到脖子上去了。
const MOST = [.62, .80]
// 头一转，耳朵落在后面，越到尖上落得越多。
const TRAIL = [.22, .34, .50]
// 耳朵自己一秒荡几个来回、多快停下来，落后最多这么多弧度。
const SPRING = { beat: 2.3, calm: .34, air: 1.6, most: .5 }
const turned = (axis, angle) => new Quaternion().setFromAxisAngle(axis, angle)

/** 从脸上的样子读出耳朵该抬起几成，负的是垂下。一惊、一生气就竖起来，难过就耷拉着。face 是 face.mjs 的那几个量。 */
export function moodOf({ browL = 0, browR = 0, knitL = 0, knitR = 0, lidL = 0, lidR = 0, lift = 0, arc = 0 } = {}) {
  const cross = max(0, knitL + knitR) / 2, raised = max(0, browL + browR) / 2, wide = max(0, -lidL - lidR) / 2, low = max(0, -lift)
  return tanh(.90 * cross * min(1, low / 8 + .4) + 2.2 * wide + .012 * raised + .16 * arc - .056 * low * (1 - min(1, cross)))
}

/**
 * 给两只耳朵接上骨头。要在接成整块之前、骨架还是建模姿势的时候调用。
 * 返回的函数在每次摆好头以后调用：t 是时刻，up 是左右各抬起多少弧度，fold 是左右各贴着头收起几成。
 */
export function wagging(root, bones) {
  const ears = []
  root.traverse(mesh => { if (mesh.isSkinnedMesh && /^(16|17)__/.test(mesh.name)) ears.push(mesh) })
  if (ears.length < 2) return () => {}
  const { skeleton } = ears[0], head = skeleton.bones.indexOf(bones.Head), from = skeleton.boneInverses[head].clone().invert()
  const chains = ears.map(mesh => {
    const left = mesh.name.includes('左'), side = left ? 1 : -1
    const points = KNEES.map(([a, y]) => new Vector3().copy(ROOT).addScaledVector(WAY, a).setY(y)).map(at => (at.x *= side, at))
    const { first, chain } = graft(skeleton, left ? '左耳' : '右耳', bones.Head, points, from)
    const { position } = mesh.geometry.attributes, spot = new Vector3()
    bind(mesh, i => {
      spot.fromBufferAttribute(position, i)
      const a = (side * spot.x - ROOT.x) * WAY.x + (spot.z - ROOT.z) * WAY.z
      const held = 1 - ease((a + .13) / .15), one = ease((a - .22) / .24), two = ease((a - .53) / .22)
      return [[head, held], [first, (1 - held) * (1 - one)], [first + 1, (1 - held) * one * (1 - two)], [first + 2, (1 - held) * one * two]]
    })
    return { side, chain, rest: chain.map(bone => bone.quaternion.clone()), face: new Vector3(side * FACE.x, 0, FACE.z), way: new Vector3(side * WAY.x, 0, WAY.z) }
  })
  regrow(skeleton)

  // 跟在头后面的一个影子：头转过去，它晚一点才到，到了再荡一荡。
  const now = new Quaternion(), was = new Quaternion(), step = new Quaternion(), shadow = new Quaternion(), gap = new Quaternion()
  const speed = new Vector3(), pull = new Vector3(), turn = new Vector3(), late = new Vector3(), up = new Vector3(0, 1, 0)
  let clock
  const around = (q, to) => {
    const s = q.w < 0 ? -1 : 1, l = hypot(q.x, q.y, q.z)
    return to.set(q.x, q.y, q.z).multiplyScalar(l < 1e-6 ? 2 * s : 2 * s * Math.atan2(l, s * q.w) / l)
  }
  function follow(t) {
    bones.Head.getWorldQuaternion(now)
    const dt = t - clock
    clock = t
    if (!(dt > 0 && dt < .3)) { shadow.copy(now); was.copy(now); speed.set(0, 0, 0); return late.set(0, 0, 0) }
    const { beat, calm, air, most } = SPRING, k = (2 * PI * beat) ** 2, c = 2 * calm * 2 * PI * beat, n = ceil(dt * 120), h = dt / n
    around(gap.copy(was).invert().premultiply(now), turn).divideScalar(dt)
    for (let i = 1; i <= n; i++) {
      step.slerpQuaternions(was, now, i / n)
      around(gap.copy(shadow).invert().premultiply(step), pull)
      speed.addScaledVector(pull, k * h).addScaledVector(turn, c * h).multiplyScalar(1 / (1 + (c + air) * h))
      const l = speed.length() * h
      if (l > 1e-9) shadow.premultiply(gap.setFromAxisAngle(pull.copy(speed).normalize(), l)).normalize()
    }
    was.copy(now)
    around(gap.copy(now).invert().multiply(shadow), late)
    const far = late.length()
    return far > 1e-6 ? late.multiplyScalar(most * tanh(far / most) / far) : late
  }
  const q = new Quaternion(), axis = new Vector3(), upright = chains[0].rest[0].clone().conjugate()
  return (t, { L = 0, R = 0 } = {}, fold = {}) => {
    // 头骨在建模姿势里不一定是正的，换到模型的方向上再转。
    const far = follow(t).applyQuaternion(upright).length()
    for (const { side, chain, rest, face, way } of chains) {
      const asked = side > 0 ? L : R, end = MOST[asked > 0 ? 0 : 1], raise = end * tanh(asked / end), share = raise > 0 ? RAISE : DROOP
      const shut = fold[side > 0 ? 'L' : 'R'] ?? 0
      chain.forEach((bone, k) => {
        q.copy(rest[k])
        // 收起来时绕着头往后折，贴着头发。
        if (shut) q.multiply(turned(up, side * shut * [.62, .22, .10][k]))
        if (far > 1e-6) q.multiply(turned(axis.copy(late).divideScalar(far), far * TRAIL[k]))
        q.multiply(turned(face, side * raise * share[k]))
        // 抬起来时底下翻到前面，白绒露得多一点。
        if (raise > 0) q.multiply(turned(way, side * raise * [.42, .16, .06][k]))
        bone.quaternion.copy(q)
      })
    }
  }
}
