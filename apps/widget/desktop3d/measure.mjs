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
    // 给了 to 就写进去，从第 at 格起。
    flat(x, y, z, to = [], at = 0) {
      to[at] = x * right[0] + (y - 701) * right[1] + z * right[2]
      to[at + 1] = x * down[0] + (y - 701) * down[1] + z * down[2] + 701
      to[at + 2] = x * out[0] + (y - 701) * out[1] + z * out[2]
      return to
    },
    solid: (u, v, d) => [0, 1, 2].map(k => u * right[k] + (v - 701) * down[k] + d * out[k] + (k === 1 ? 701 : 0)),
  }
}

/** 从这个角度看，画面上每一处最靠前的那一面有多近。一个单位一格。只用得上画面的一块时，within 是那一块的左、上、右、下，别处不画。 */
export function depths(meshes, { flat }, within) {
  // 一张图要画几万个三角，不建新数组。at 是点，三个数一组，soup 是三角，记着三个角各从第几格起。
  const parts = meshes.map(({ geometry: { index, attributes: { position } } }) => ({ index, position }))
  const at = new Float64Array(3 * parts.reduce((sum, { position }) => sum + position.count, 0)), soup = new Uint32Array(parts.reduce((sum, { index }) => sum + index.count, 0))
  let [left, top, right, low] = within ?? [Infinity, Infinity, -Infinity, -Infinity], points = 0, corners = 0
  for (const { index, position: p } of parts) {
    for (let i = 0; i < index.count; i++) soup[corners++] = points + 3 * index.getX(i)
    for (let i = 0; i < p.count; i++, points += 3) {
      flat(200 * p.getX(i), 701 - 200 * p.getY(i), 200 * p.getZ(i), at, points)
      if (within) continue
      left = min(left, at[points]); right = max(right, at[points])
      top = min(top, at[points + 1]); low = max(low, at[points + 1])
    }
  }
  left = floor(left); top = floor(top); right = ceil(right); low = ceil(low)
  const wide = right - left + 1, high = low - top + 1, near = new Float32Array(wide * high).fill(-Infinity)
  for (let t = 0; t < corners; t += 3) {
    const i = soup[t], j = soup[t + 1], k = soup[t + 2], au = at[i], av = at[i + 1], ad = at[i + 2]
    const bu = at[j] - au, bv = at[j + 1] - av, bd = at[j + 2] - ad, cu = at[k] - au, cv = at[k + 1] - av, cd = at[k + 2] - ad, area = bu * cv - cu * bv
    if (abs(area) < 1e-6) continue
    const from = max(left, floor(min(au, at[j], at[k]))), to = min(right, ceil(max(au, at[j], at[k]))), end = min(low, ceil(max(av, at[j + 1], at[k + 1])))
    for (let v = max(top, floor(min(av, at[j + 1], at[k + 1]))); v <= end; v++) {
      const row = (v - top) * wide - left, across = cu * (v - av), along = bu * (v - av)
      for (let u = from; u <= to; u++) {
        const b = ((u - au) * cv - across) / area
        if (b < -.02) continue
        const c = (along - (u - au) * bv) / area
        if (c < -.02 || b + c > 1.02) continue
        const d = ad + b * bd + c * cd
        if (d > near[row + u]) near[row + u] = d
      }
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

const det = (a, b, c, d, e, f, g, h, i) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)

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
  let p, q, r
  for (let again = 0; again < 4; again++) {
    const m = [0, 0, 0, 0, 0], b = [0, 0, 0]
    for (const [a, d] of spots) {
      const low = again ? max(0, p + q * a + r * a * a - d) : 0
      let w = (1 - .8 * a * a) / (1 + low * low / 9)
      for (let k = 0; k < 5; k++, w *= a) { m[k] += w; if (k < 3) b[k] += w * d }
    }
    const [m0, m1, m2, m3] = m, e = m2 + .01 * m0, i = m[4] + .03 * m0, whole = det(m0, m1, m2, m1, e, m3, m2, m3, i)
    p = det(b[0], m1, m2, b[1], e, m3, b[2], m3, i) / whole
    q = det(m0, b[0], m2, m1, b[1], m3, m2, b[2], i) / whole
    r = det(m0, m1, b[0], m1, e, b[1], m2, m3, b[2]) / whole
  }
  return [p, q, max(-30, min(1, r))]
}

/**
 * 量一绺，返回从发根到发梢一排一排的骨架，排和排隔得一样远。
 * 一排十二个数：正中在哪，从正中到右边，往后弯多少，哪边是外面，各三个数。
 */
export function measure({ rows, end, root, tuck = [0, 0], sink = [], skip = [0, 0], span = [-1, 1] }, right, deepest) {
  // 右边的照左边翻过来：左右对调，转的方向也反过来。
  if (right) {
    rows = rows.map(([from, a, b, c, d, l, r, m]) => [from, -c, d, -a, b, r, l, m])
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
      const [ua, va, ub, vb, low] = path(k / 3), [[, , , , , l, r, m = (l + r) / 2], after] = [floor, ceil].map(to => rows[i + to(k / 3)])
      // 写明了多近的照写的来，它和下一行之间不量。
      const arc = k % 3 === 0 && l ? [m, (r - l) / 2, min(-2, (l + r) / 2 - m)] : !l && !after[5] && !(va > skip[0] && va < skip[1]) && bow(deep, [ua, va, ub, vb], span)
      if (!arc) continue
      const a = solid(ua, va, arc[0] - arc[1] + low + tuck[0]), b = solid(ub, vb, arc[0] + arc[1] + low + tuck[1])
      found.push([...a.map((v, k) => (v + b[k]) / 2), ...a.map((v, k) => (b[k] - v) / 2), ...out.map(v => arc[2] * v), ...out])
    }
  }
  found.push([...end, 0, 0, 0, 0, 0, 0, ...found.at(-1).slice(9)])
  // 按走过的长度重新分排，再顺着抹几遍。发根和发梢不动。
  const path = curve(found, 3), fine = Array.from({ length: 241 }, (_, i) => path(i / 240 * (found.length - 1))), gone = [0]
  for (let i = 1; i < fine.length; i++) gone.push(gone[i - 1] + hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1], fine[i][2] - fine[i - 1][2]))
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

/** 叶子上的一点。row 是骨架的一排，a 是横着的位置，左边 -1，右边 1，back 是背面。给了 to 就写进去，从第 at 格起。 */
export function spot(row, a, back, to = [], at = 0) {
  const wide = hypot(row[3], row[4], row[5])
  const deep = min(CURL[1], CURL[0] * wide) * a ** 4 + (back ? min(THICK[1], THICK[0] * wide) * (1 - a * a) : 0)
  for (let k = 0; k < 3; k++) to[at + k] = row[k] + a * row[3 + k] + a * a * row[6 + k] - deep * row[9 + k]
  return to
}
/** 换成模型里的位置。 */
export const model = ([x, y, z], to = new Vector3()) => to.set(x / 200, (701 - y) / 200, z / 200)
