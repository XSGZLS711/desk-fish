// 她前面的头发：刘海和两鬓，一绺一绺分开的发片。
// 模型上这几块各是连成一整张的面，怎么晃都是一块板。载入时照着它重新铺一遍：每一绺的左右两条边记在 haircut.mjs 里，
// 深浅从模型的表面上量，铺成前后两层、边上合拢的一片长叶子。站着不动时和原来的发型一样，动起来各走各的，见 dangle.mjs。
// 桌面挂件和灯塔画室共用这一份，模型文件不用改。单位和 portrait.mjs 一样，200 个单位是模型里的 1。
import { BufferAttribute, BufferGeometry } from '../spike3d/vendor/three.module.js'
import { ANGLES, FRINGE, TEMPLE } from './haircut.mjs'
import { smooth } from './motion.mjs'

const { abs, ceil, cos, floor, hypot, max, min, round, sin, sqrt, PI } = Math

// 顺着头发每隔多远一排点，横着分几格。
const EVERY = 13, ACROSS = 8
// 叶子的边往里卷多深、中间多厚，按半边的宽算，最多这么多个单位。
const CURL = [.22, 8], THICK = [.3, 8]
// 发根那一段铺宽一点，和旁边的叠着，头顶才不露缝。
const SPREAD = .16

// 从某个角度平着看：画面往右、往下、朝着看的人，各是哪个方向。
function facing([turn, lift]) {
  const a = turn * PI / 180, e = lift * PI / 180
  const right = [cos(a), 0, -sin(a)], down = [sin(a) * sin(e), cos(e), cos(a) * sin(e)], out = [sin(a) * cos(e), -sin(e), cos(a) * cos(e)]
  return {
    out,
    flat: (x, y, z) => [right, down, out].map(([a, b, c], k) => x * a + (y - 701) * b + z * c + (k === 1 ? 701 : 0)),
    solid: (u, v, d) => [0, 1, 2].map(k => u * right[k] + (v - 701) * down[k] + d * out[k] + (k === 1 ? 701 : 0)),
  }
}

// 从这个角度看，画面上每一处最靠前的那一面有多近。一个单位一格。
function depths(meshes, { flat }) {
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
function measure({ rows, end, tuck = [0, 0], sink = [], skip = [0, 0], span = [-1, 1] }, right, deepest) {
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
    const wider = 1 + SPREAD * (1 - smooth((i / n - .15) / .3))
    return row.map((v, k) => k > 2 && k < 6 ? wider * v : v)
  })
}

// 叶子上的一点。a 是横着的位置，back 是背面。
const spot = (row, a, back) => {
  const wide = hypot(row[3], row[4], row[5])
  const deep = min(CURL[1], CURL[0] * wide) * a ** 4 + (back ? min(THICK[1], THICK[0] * wide) * (1 - a * a) : 0)
  return [0, 1, 2].map(k => row[k] + a * row[3 + k] + a * a * row[6 + k] - deep * row[9 + k])
}

// 原来的网格上，离某处最近的几点各占多少：[[第几个点, 份量], …]，份量加起来是一。颜色和形变都照它们匀。
function around({ geometry: { attributes: { position: p } } }) {
  const cells = new Map(), key = (x, y, z) => [x, y, z].map(v => floor(v / 24)).join()
  for (let i = 0; i < p.count; i++) {
    const at = [200 * p.getX(i), 701 - 200 * p.getY(i), 200 * p.getZ(i)], cell = key(...at)
    if (!cells.has(cell)) cells.set(cell, [])
    cells.get(cell).push([i, at])
  }
  return ([x, y, z]) => {
    const near = []
    for (let far = 24; !near.length; far *= 2) for (let i = -far; i <= far; i += 24) for (let j = -far; j <= far; j += 24) for (let k = -far; k <= far; k += 24) {
      for (const [n, at] of cells.get(key(x + i, y + j, z + k)) ?? []) near.push([n, 1 / (4 + (at[0] - x) ** 2 + (at[1] - y) ** 2 + (at[2] - z) ** 2) ** 2])
    }
    const total = near.reduce((sum, [, w]) => sum + w, 0)
    return near.map(([n, w]) => [n, w / total])
  }
}

// 叶子上这一点朝哪边。到了边上慢慢转向两旁，前后两层接得圆，一绺才像有厚度。发梢缩成一点，照上一排。
function upright(grid, i, j, across, back) {
  const r = min(i, grid.length - 2), [a, b] = [grid[max(0, r - 1)][j], grid[r + 1][j]], [c, d] = [grid[r][max(0, j - 1)], grid[r][min(ACROSS, j + 1)]]
  const p = b.map((v, k) => v - a[k]), q = d.map((v, k) => v - c[k]), up = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
  const rim = across ** 4, face = (back ? 1 : -1) * (1 - rim) / (hypot(...up) || 1), side = (across > 0 ? rim : -rim) / (hypot(...q) || 1)
  const [x, y, z] = up.map((v, k) => face * v + side * q[k]), l = hypot(x, y, z) || 1
  return [x / l, -y / l, z / l]
}

// 几绺并成一块网格。每个顶点的 lockAt 记着它是哪一绺（从 1 数）、离发根多远（0 到 1）、横着在哪（-1 到 1）、这里有多宽（模型里的长度）。
function weave(locks, source, head) {
  const { attributes: { color: dye }, morphAttributes: { position: bends = [] } } = source.geometry
  const spots = locks.reduce((sum, { rows }) => sum + 2 * rows.length * (ACROSS + 1), 0)
  const position = new Float32Array(3 * spots), normal = new Float32Array(3 * spots), color = new Uint16Array(4 * spots), lockAt = new Float32Array(4 * spots)
  const faces = [], near = around(source), moves = bends.map(() => new Float32Array(3 * spots))
  let next = 0
  for (const lock of locks) {
    const { rows, number } = lock, n = rows.length - 1, w = ACROSS + 1
    lock.first = next
    for (const back of [0, 1]) {
      const grid = rows.map(row => Array.from({ length: w }, (_, j) => spot(row, 2 * j / ACROSS - 1, back)))
      grid.forEach((line, i) => line.forEach((at, j) => {
        const across = 2 * j / ACROSS - 1
        position.set([at[0] / 200, (701 - at[1]) / 200, at[2] / 200], 3 * next)
        normal.set(upright(grid, i, j, across, back), 3 * next)
        const some = near(at), mean = (from, k) => some.reduce((sum, [n, w]) => sum + w * from.getComponent(n, k), 0)
        color.set([0, 1, 2, 3].map(k => round(65535 * mean(dye, k))), 4 * next)
        moves.forEach((move, m) => move.set([0, 1, 2].map(k => mean(bends[m], k)), 3 * next))
        lockAt.set([number, i / n, across, hypot(rows[i][3], rows[i][4], rows[i][5]) / 100], 4 * next)
        if (i < n && j < ACROSS) {
          const [a, b, c, d] = [next, next + 1, next + w, next + w + 1]
          faces.push(...back ? [a, b, c, b, d, c] : [a, c, b, b, c, d])
        }
        next++
      }))
    }
    lock.count = next - lock.first
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3))
  geometry.setAttribute('color', new BufferAttribute(color, 4, true))
  geometry.setAttribute('lockAt', new BufferAttribute(lockAt, 4))
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * spots).map((_, i) => i % 4 ? 0 : head), 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(4 * spots).map((_, i) => i % 4 ? 0 : 1), 4))
  geometry.setIndex(faces)
  // 右边的鬓角有一个往耳后让的形变，跟着搬过来。
  if (moves.length) {
    geometry.morphTargetsRelative = true
    geometry.morphAttributes.position = moves.map(move => new BufferAttribute(move, 3))
  }
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * 把模型上的刘海和两鬓换成一绺一绺的发片。要在头发梳好、旧眉毛抹平以后，接成整块之前调用。
 * 部件的名字、材质和骨架都不变，只换网格。返回每一绺：叫什么、在哪一侧（左 1，右 -1，刘海 0）、骨架、在哪块网格上从第几个点起有几个点。
 */
export function tresses(root) {
  const parts = {}
  root.traverse(o => { if (o.isSkinnedMesh && /^(03|07|27)__/.test(o.name)) parts[o.name.slice(0, 2)] = o })
  if (!parts['03'] || !parts['07'] || !parts['27']) return []
  const seen = new Map()
  // 左右两鬓在头顶正中交界，那里两块一起量。
  const deepest = names => (from, turn, lift) => {
    const some = from === 'T' && names === 'temple' ? ['03', '07'] : [names === 'temple' ? turn < 0 ? '07' : '03' : names], key = some + turn + ',' + lift
    if (!seen.has(key)) seen.set(key, depths(some.map(name => parts[name]), facing([turn, lift])))
    return seen.get(key)
  }
  const locks = [
    ...Object.entries(FRINGE).map(([name, cut]) => ({ name, side: 0, on: cut.on ?? '03', rows: measure(cut, false, deepest(cut.on ?? '03')) })),
    ...[1, -1].flatMap(side => Object.entries(TEMPLE).map(([name, cut]) => ({ name, side, on: side > 0 ? '03' : '07', rows: measure(cut, side < 0, deepest('temple')) }))),
  ]
  locks.forEach((lock, i) => { lock.number = i + 1; lock.long = EVERY * (lock.rows.length - 1); lock.mesh = parts[lock.on] })
  for (const [name, mesh] of Object.entries(parts)) {
    const { geometry, skeleton } = mesh, whole = weave(locks.filter(({ on }) => on === name), mesh, skeleton.bones.findIndex(bone => bone.name === 'Head'))
    geometry.dispose()
    mesh.geometry = whole
    mesh.updateMorphTargets()
  }
  // 后面的长发和呆毛是同一种颜料，要和刘海接成一整块画（见 weld.mjs），每个顶点上记的东西得一样。
  root.traverse(({ isSkinnedMesh, name, geometry }) => {
    if (!isSkinnedMesh || !/^(00|01|04|11|14|15|22)__/.test(name)) return
    const { position: { count }, skinIndex } = geometry.attributes
    geometry.setAttribute('lockAt', new BufferAttribute(new Float32Array(4 * count), 4))
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(skinIndex.array), 4))
  })
  return locks
}
