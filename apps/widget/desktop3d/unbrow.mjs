// 模型上原来的眉毛是凸起来的几条：头发上三条，额头上两条，和 face.mjs 画的眉毛叠在一起。载入时把它们抹平。
// 沿着每条的中线往上、往下各退开一点，那两处的表面没有凸起，中间连起来就是抹平以后的样子。
// 有一截悬空架在两绺刘海中间，上下都没有头发，整段去掉。原来的睫毛梢也从鬓发上戳出来一点，一起收拾。
// 单位和 portrait.mjs 一样，见 face.mjs。
import { BufferAttribute } from '../spike3d/vendor/three.module.js'

const { min, max, hypot, sign } = Math

export const arch = [[50, 438], [58, 433.5], [70, 430.5], [84, 430], [100, 432], [118, 437], [140, 446]]
// 每块网格上有哪几条，中线两侧各多宽。
const ridges = {
  27: [4.6, [[-98, 431], [-104, 433.5], [-120, 438], [-135, 444.5], [-153, 455]]],
  '03': [4.6, [[-78, 427.5], [-60, 427], [-49, 429], [-39, 435]], [[45, 432.5], [54, 429.5], [66, 427.5], [82, 428], [100, 431.5], [120, 440], [138, 449], [153, 456]],
    [[48, 435], [64, 442]], [[181, 510], [172, 513], [166, 516]]],
  '07': [4.6, [[-181, 510], [-172, 513], [-166, 516]]],
  '09': [6, arch, arch.map(([x, y]) => [-x, y])],
}
// 发梢上挂着的两粒碎渣，在哪儿、多大。
const crumbs = { 27: [-152, 502.5, 4.4], '03': [152.5, 502.5, 6.5] }

// 中线上离这一点最近的地方，和它在中线的哪一侧、多远。
function nearest(line, x, y) {
  let best = { d: Infinity }
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay, l = hypot(dx, dy)
    const k = min(1, max(0, ((x - ax) * dx + (y - ay) * dy) / l / l)), cx = ax + k * dx, cy = ay + k * dy, d = hypot(x - cx, y - cy)
    if (d < best.d) best = { d, cx, cy, nx: -dy / l * sign(dx), ny: dx / l * sign(dx) }
  }
  best.side = (x - best.cx) * best.nx + (y - best.cy) * best.ny
  return best
}

export function smoothBrows(mesh) {
  const found = ridges[mesh.name.slice(0, 2)]
  if (!found) return
  const [wide, ...lines] = found, g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal
  const x = Float64Array.from({ length: P.count }, (_, i) => P.getX(i) * 200)
  const y = Float64Array.from({ length: P.count }, (_, i) => 701 - P.getY(i) * 200)
  const z = Float64Array.from({ length: P.count }, (_, i) => P.getZ(i) * 200)
  // 一个三角从正前方看有多大，翻到背面时是负的。
  const facing = (a, b, c) => (x[c] - x[a]) * (y[b] - y[a]) - (x[b] - x[a]) * (y[c] - y[a])
  let index = [...g.index.array]
  // 抹平的每一点，是照旁边哪几个顶点、各占几成补出来的。
  const filled = new Map()
  for (const line of lines) {
    const reach = 3 * wide, xs = line.map(at => at[0]), ys = line.map(at => at[1])
    const box = [min(...xs) - reach, max(...xs) + reach, min(...ys) - reach, max(...ys) + reach]
    const faces = []
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.slice(i, i + 3), size = facing(a, b, c)
      const west = min(x[a], x[b], x[c]), east = max(x[a], x[b], x[c]), north = min(y[a], y[b], y[c]), south = max(y[a], y[b], y[c])
      if (east > box[0] && west < box[1] && south > box[2] && north < box[3]) faces.push({ a, b, c, size, west, east, north, south })
    }
    // 从正前方往里看，先碰到的是哪里。
    const probe = (px, py) => {
      let hit
      for (const { a, b, c, size, west, east, north, south } of faces) {
        if (px < west || px > east || py < north || py > south || !size) continue
        const u = ((x[c] - x[a]) * (py - y[a]) - (px - x[a]) * (y[c] - y[a])) / size, v = ((px - x[a]) * (y[b] - y[a]) - (x[b] - x[a]) * (py - y[a])) / size
        if (u < 0 || v < 0 || u + v > 1) continue
        const deep = z[a] + u * (z[b] - z[a]) + v * (z[c] - z[a])
        if (!hit || deep > hit.deep) hit = { deep, a, b, c, u, v }
      }
      if (!hit) return
      const { deep, a, b, c, u, v } = hit, from = [[a, 1 - u - v], [b, u], [c, v]]
      return { from, at: [deep, ...['getX', 'getY', 'getZ'].map(get => from.reduce((sum, [i, w]) => sum + N[get](i) * w, 0))] }
    }
    const flat = new Map(), bare = new Set()
    for (const i of new Set(faces.flatMap(({ a, b, c }) => [a, b, c]))) {
      const { d, cx, cy, nx, ny, side } = nearest(line, x[i], y[i]), step = wide + .6
      if (d > wide) continue
      // 退开的那一点落在发绺的缝里时，看到的是脑后的头发，不能算。
      const [above, below] = [-step, step].map(k => probe(cx + nx * k, cy + ny * k)).map(hit => hit?.at[0] > z[i] - 45 ? hit : undefined)
      if (!above && !below) { bare.add(i); continue }
      const k = min(1, max(0, .5 + side / step / 2)), up = above ?? below, down = below ?? above, at = up.at.map((v, j) => v + (down.at[j] - v) * k)
      // 一绺头发有前有后，只动前面这一层。
      if (z[i] > at[0] - 14) {
        flat.set(i, at)
        filled.set(i, [...up.from.map(([i, w]) => [i, w * (1 - k)]), ...down.from.map(([i, w]) => [i, w * k])])
      }
    }
    for (const [i, [deep, ...n]] of flat) {
      const l = hypot(...n)
      P.setZ(i, (z[i] = deep) / 200)
      N.setXYZ(i, ...n.map(v => v / l))
    }
    // 侧壁压平以后折到了背面，留着会在描边上露出黑块。
    index = index.filter((_, i) => {
      const [a, b, c] = index.slice(i - i % 3, i - i % 3 + 3)
      if (bare.has(a) || bare.has(b) || bare.has(c)) return false
      return !(flat.has(a) && flat.has(b) && flat.has(c)) || facing(a, b, c) > .01
    })
  }
  if (mesh.name.slice(0, 2) in crumbs) {
    const [cx, cy, r] = crumbs[mesh.name.slice(0, 2)], crumb = i => hypot(x[i] - cx, y[i] - cy) < r
    index = index.filter((_, i) => !index.slice(i - i % 3, i - i % 3 + 3).every(crumb))
  }
  g.setIndex(new BufferAttribute(new g.index.array.constructor(index), 1))
  g.userData.filled = filled
  P.needsUpdate = N.needsUpdate = true
}
