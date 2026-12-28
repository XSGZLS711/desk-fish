// 量一绺头发：照 haircut.mjs 记的左右两条边，从模型的表面上量出深浅，排成从发根到发梢一排一排的骨架。
// 单位和 portrait.mjs 一样，200 个单位是模型里的 1。
import { Vector3 } from '../spike3d/vendor/three.module.js'
import { ANGLES } from './haircut.mjs'
import { smooth } from './motion.mjs'

const { abs, ceil, cos, floor, hypot, max, min, round, sin, sqrt, PI } = Math

// 顺着头发每隔多远一排。
const EVERY = 13
// 叶子的边往里卷多深、中间多厚，按半边的宽算，最多这么多个单位。
const CURL = [.22, 8], THICK = [.3, 8]
// 发根那一段铺宽一点，和旁边的叠着，头顶才不露缝。从别的头发底下长出来的反过来，发根收窄到 NARROW，晃开时像从里面抽出来的一绺，不是切齐的一头。
const SPREAD = .16, NARROW = .3

/** 从某个角度平着看：画面往右、往下、朝着看的人，各是哪个方向。 */
export function facing([turn, lift]) {
  const a = turn * PI / 180, e = lift * PI / 180
  const right = [cos(a), 0, -sin(a)], down = [sin(a) * sin(e), cos(e), cos(a) * sin(e)], out = [sin(a) * cos(e), -sin(e), cos(a) * cos(e)]
  return {
    out,
    flat: (x, y, z) => [right, down, out].map(([a, b, c], k) => x * a + (y - 701) * b + z * c + (k === 1 ? 701 : 0)),
    solid: (u, v, d) => [0, 1, 2].map(k => u * right[k] + (v - 701) * down[k] + d * out[k] + (k === 1 ? 701 : 0)),
  }
}

/** 从这个角度看，画面上每一处最靠前的那一面有多近。一个单位一格。 */
export function depths(meshes, { flat }) {
  const soup = []
  let box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { geometry: { index, attributes: { position: p } } } of meshes) {
    const spots = Array.from({ length: p.count }, (_, i) => flat(200 * p.getX(i), 701 - 200 * p.getY(i), 200 * p.getZ(i)))
    for (const [u, v] of spots) box = [min(box[0], u), min(box[1], v), max(box[2], u), max(box[3], v)]
    for (let t = 0; t < index.count; t += 3) soup.push(spots[index.getX(t)], spots[index.getX(t + 1)], spots[index.getX(t + 2)])
  }
  const [left, top] = [floor(box[0]), floor(box[1])], wide = ceil(box[2]) - left + 1, high = ceil(box[3]) - top + 1
  const near = new Float32Array(wide * high).fill(-Infinity)
  for (let t = 0; t < soup.length; t += 3) {
    const [[au, av, ad], [bu, bv, bd], [cu, cv, cd]] = [soup[t], soup[t + 1], soup[t + 2]]
    const area = (bu - au) * (cv - av) - (cu - au) * (bv - av)
    if (abs(area) < 1e-6) continue
    for (let v = max(top, floor(min(av, bv, cv))); v <= ceil(max(av, bv, cv)); v++) for (let u = floor(min(au, bu, cu)); u <= ceil(max(au, bu, cu)); u++) {
      const b = ((u - au) * (cv - av) - (cu - au) * (v - av)) / area, c = ((bu - au) * (v - av) - (u - au) * (bv - av)) / area
      if (b < -.02 || c < -.02 || b + c > 1.02) continue
      const k = (v - top) * wide + u - left, d = ad + b * (bd - ad) + c * (cd - ad)
      if (d > near[k]) near[k] = d
    }
  }
  return (u, v) => {
    const i = round(u) - left, j = round(v) - top
    return i < 0 || j < 0 || i >= wide || j >= high ? -Infinity : near[j * wide + i]
  }
}

// 过每一行的光滑曲线（Catmull–Rom，按行与行离多远分配），dims 是拿前几个数算远近。
function curve(rows, dims) {
  const n = rows.length, t = [0]
  for (let i = 1; i < n; i++) t.push(t[i - 1] + max(.03, sqrt(hypot(...rows[i].slice(0, dims).map((v, k) => v - rows[i - 1][k])))))
  const slope = rows.map((row, i) => {
    const a = max(0, i - 1), b = min(n - 1, i + 1)
    return row.map((_, k) => (rows[b][k] - rows[a][k]) / (t[b] - t[a]))
  })
  return q => {
    const i = max(0, min(n - 2, floor(q))), f = q - i, h = t[i + 1] - t[i], f2 = f * f, f3 = f2 * f
    return rows[i].map((v, k) => (2 * f3 - 3 * f2 + 1) * v + (f3 - 2 * f2 + f) * h * slope[i][k] + (3 * f2 - 2 * f3) * rows[i + 1][k] + (f3 - f2) * h * slope[i + 1][k])
  }
}

const solve = (m, b) => {
  const det = ([[a, b, c], [d, e, f], [g, h, i]]) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g), whole = det(m)
  return [0, 1, 2].map(k => det(m.map((row, i) => row.map((v, j) => j === k ? b[i] : v))) / whole)
}

// 横着量十七处，配一条往后弯的弧：深浅 = p + q·a + r·a²，a 从左边的 -1 到右边的 1。落在缝里的、量到后面那一层的点不算数。
function bow(deep, [ua, va, ub, vb], [from, to]) {
  let spots = []
  for (let k = -8; k <= 8; k++) {
    const a = k / 8, d = deep(ua + (ub - ua) * (a + 1) / 2, va + (vb - va) * (a + 1) / 2)
    if (a >= from && a <= to && d > -Infinity) spots.push([a, d])
  }
  const middle = spots.map(([, d]) => d).sort((a, b) => b - a)[floor(.35 * spots.length)]
  spots = spots.filter(([, d]) => abs(d - middle) < 26)
  if (spots.length < 4) return
  let arc
  for (let again = 0; again < 4; again++) {
    const m = [0, 0, 0, 0, 0], b = [0, 0, 0]
    for (const [a, d] of spots) {
      const low = arc ? max(0, arc[0] + arc[1] * a + arc[2] * a * a - d) : 0
      let w = (1 - .8 * a * a) / (1 + low * low / 9)
      for (let k = 0; k < 5; k++, w *= a) { m[k] += w; if (k < 3) b[k] += w * d }
    }
    arc = solve([[m[0], m[1], m[2]], [m[1], m[2] + .01 * m[0], m[3]], [m[2], m[3], m[4] + .03 * m[0]]], b)
  }
  return [arc[0], arc[1], max(-30, min(1, arc[2]))]
}

/**
 * 量一绺，返回从发根到发梢一排一排的骨架，排和排隔得一样远。
 * 一排十二个数：正中在哪，从正中到右边，往后弯多少，哪边是外面，各三个数。
 */
export function measure({ rows, end, root, tuck = [0, 0], sink = [], skip = [0, 0], span = [-1, 1] }, right, deepest) {
  // 右边的照左边翻过来：左右对调，转的方向也反过来。
  if (right) {
    rows = rows.map(([from, a, b, c, d, l, r]) => [from, -c, d, -a, b, r, l])
    tuck = [tuck[1], tuck[0]]
    span = [-span[1], -span[0]]
    end = [-end[0], end[1], end[2]]
  }
  const found = []
  for (let i = 0, j; i < rows.length; i = j) {
    // 同一个角度的几行先连成顺滑的两条边，再在行与行之间多量几处。
    const from = rows[i][0]
    for (j = i; j < rows.length && rows[j][0] === from; j++);
    const [turn, lift] = ANGLES[from], { out, solid } = facing([right ? -turn : turn, lift]), deep = deepest(from, right ? -turn : turn, lift)
    const part = rows.slice(i, j).map(([, ua, va, ub, vb], k) => [ua, va, ub, vb, sink[i + k] ?? 0]), path = part.length > 1 ? curve(part, 4) : () => part[0]
    for (let k = 0; k <= 3 * (part.length - 1); k++) {
      const [ua, va, ub, vb, low] = path(k / 3), [[, , , , , l, r], after] = [floor, ceil].map(to => rows[i + to(k / 3)])
      // 写明了多近的照写的来，它和下一行之间不量。
      const arc = k % 3 === 0 && l ? [(l + r) / 2, (r - l) / 2, -2] : !l && !after[5] && !(va > skip[0] && va < skip[1]) && bow(deep, [ua, va, ub, vb], span)
      if (!arc) continue
      const a = solid(ua, va, arc[0] - arc[1] + low + tuck[0]), b = solid(ub, vb, arc[0] + arc[1] + low + tuck[1])
      found.push([...a.map((v, k) => (v + b[k]) / 2), ...a.map((v, k) => (b[k] - v) / 2), ...out.map(v => arc[2] * v), ...out])
    }
  }
  found.push([...end, 0, 0, 0, 0, 0, 0, ...found.at(-1).slice(9)])
  // 按走过的长度重新分排，再顺着抹几遍。发根和发梢不动。
  const path = curve(found, 3), fine = Array.from({ length: 241 }, (_, i) => path(i / 240 * (found.length - 1))), gone = [0]
  for (let i = 1; i < fine.length; i++) gone.push(gone[i - 1] + hypot(...[0, 1, 2].map(k => fine[i][k] - fine[i - 1][k])))
  const long = gone.at(-1), n = round(long / EVERY)
  let even = Array.from({ length: n + 1 }, (_, k) => {
    const want = long * k / n, i = max(1, gone.findIndex(l => l >= want - 1e-6)), f = (want - gone[i - 1]) / (gone[i] - gone[i - 1])
    return fine[i].map((v, k) => fine[i - 1][k] + f * (v - fine[i - 1][k]))
  })
  for (let again = 0; again < 3; again++) even = even.map((row, i) => i && i < n ? row.map((v, k) => .5 * v + .25 * (even[i - 1][k] + even[i + 1][k])) : row)
  return even.map((row, i) => {
    const wider = root ? NARROW + (1 - NARROW) * smooth(i / n / .22) : 1 + SPREAD * (1 - smooth((i / n - .15) / .3))
    return row.map((v, k) => k > 2 && k < 6 ? wider * v : v)
  })
}

/** 叶子上的一点。row 是骨架的一排，a 是横着的位置，左边 -1，右边 1，back 是背面。 */
export const spot = (row, a, back) => {
  const wide = hypot(row[3], row[4], row[5])
  const deep = min(CURL[1], CURL[0] * wide) * a ** 4 + (back ? min(THICK[1], THICK[0] * wide) * (1 - a * a) : 0)
  return [0, 1, 2].map(k => row[k] + a * row[3 + k] + a * a * row[6 + k] - deep * row[9 + k])
}
/** 换成模型里的位置。 */
export const model = ([x, y, z], to = new Vector3()) => to.set(x / 200, (701 - y) / 200, z / 200)
