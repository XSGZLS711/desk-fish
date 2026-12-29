// 量头发：每一处的发丝往哪边走，这一根前前后后经过哪里。桌面挂件和灯塔画室用同一份，模型不用改，换了发型会自己重新量。
// 一绺头发像一根弯着的圆条，绕着它走，朝向转得快，顺着它走，朝向几乎不变。所以附近的朝向都和哪个方向垂直，发丝就往哪边走。
// 走向有了，再顺着头发每隔一段立一排桩。每个顶点沿着自己那一根，往前往后各摸到一根桩，记下摸到的是哪一处。
// 同一根上的顶点摸到的是同一处，拿它去查颜色，从发根到发梢就是连着的一根，不管这一绺怎么弯。怎么画见 strands.mjs。
import { BufferAttribute } from '../spike3d/vendor/three.module.js'

const { abs, atan2, cos, floor, hypot, max, min, round, sign, sin, sqrt } = Math
const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x) }
// 走一根、量一条棱都要用，总共几百万回，自带的 hypot 太慢。
const long = (x, y, z) => sqrt(x * x + y * y + z * z)

// 都是模型的单位，一格二十厘米。离得多近的顶点当成一个，桩和桩隔多远。
const CLOSE = .024, SPAN = .6
// 头在哪。刘海从头顶偏前的一处散开，后面的从偏后的一处散开。
const head = (x, y, z) => hypot(x, y - 1.38, z - .32)
const whorl = z => { const k = ease((z - .15) / .6); return [-.05 * k, 2.85 - .27 * k, .35 + .6 * k] }
// 发带后面凹下去的一块，朝向跟着凹坑走，不算数，照发旋往下梳。
const dent = (x, y, z) => ease((1 - hypot(x, y - 2.25, z + .6)) / .4)

/** 量一块头发的网格。每个顶点多记几样：strand 是发丝的走向和走了几根桩远，postEven、postOdd 是前后两根桩在哪、量得准不准。没有分绺的，lockAt 全是 0。 */
export function comb(geometry) {
  const { position, normal, lockAt } = geometry.attributes, n = position?.count ?? 0
  if (!n) return
  const strand = new Float32Array(4 * n), loose = new Uint8Array(n)
  let even = new Float32Array(4 * n), odd = new Float32Array(4 * n)
  // 分好了绺的后面另有办法，整块都分好了就不用量。
  for (let i = 0; i < n; i++) loose[i] = lockAt?.getX(i) ? 0 : 1
  if (loose.includes(1)) {
    const at = new Float32Array(3 * n), up = new Float32Array(3 * n), corners = geometry.index.array
    for (let i = 0; i < n; i++) {
      at[3 * i] = position.getX(i); at[3 * i + 1] = position.getY(i); at[3 * i + 2] = position.getZ(i)
      up[3 * i] = normal.getX(i); up[3 * i + 1] = normal.getY(i); up[3 * i + 2] = normal.getZ(i)
    }
    const net = knit(at, up, corners), way = lean(net), far = reach(net, way);
    [even, odd] = plant(at, corners, net.own, way, far, loose)
    for (let i = 0; i < n; i++) {
      const a = net.own[i]
      for (let k = 0; k < 3; k++) strand[4 * i + k] = way[3 * a + k]
      strand[4 * i + 3] = far[a] / SPAN
    }
  }
  // 原来的眉毛抹平以后（unbrow.mjs）留下些碎片，自己量不准，照补它的那几个顶点来。隔着一根桩的不能混在一起，只取占得最多的那一边。
  // 补它的多半也是抹平过的，多走几遍才和旁边接得上。
  const leg = i => floor(strand[4 * i + 3]), mean = (list, from, k) => from.reduce((sum, [j, w]) => sum + w * list[4 * j + k], 0) / from.reduce((sum, [, w]) => sum + w, 0)
  for (let again = 0; again < 8; again++) for (const [i, from] of geometry.userData.filled ?? []) {
    const [most] = from.reduce((a, b) => b[1] > a[1] ? b : a), near = from.filter(([j]) => leg(j) === leg(most))
    for (let k = 0; k < 4; k++) { even[4 * i + k] = mean(even, near, k); odd[4 * i + k] = mean(odd, near, k) }
    for (let k = 0; k < 4; k++) strand[4 * i + k] = mean(strand, from, k)
  }
  if (geometry.attributes.lockAt) part(geometry, strand, even, odd)
  else geometry.setAttribute('lockAt', new BufferAttribute(new Float32Array(4 * n), 4))
  for (const [name, list] of Object.entries({ strand, postEven: even, postOdd: odd })) geometry.setAttribute(name, new BufferAttribute(list, 4))
  // 藏得多深，由 fluff.mjs 来填。
  geometry.setAttribute('deep', new BufferAttribute(new Float32Array(n), 1))
}

// 刘海和两鬓已经分好了绺（tresses.mjs），每一点记着自己离发根多远、横着在哪，发丝就是横着不变的那条线，不用量。
// 桩也只用一根，立在横着的位置上，照这一绺最宽的地方算，越往梢头几根靠得越拢。
function part({ index, attributes: { position, lockAt } }, strand, even, odd) {
  const n = lockAt.count, way = new Float32Array(3 * n), wide = new Map()
  for (let i = 0; i < n; i++) wide.set(lockAt.getX(i), max(wide.get(lockAt.getX(i)) ?? 0, lockAt.getW(i)))
  for (let c = 0; c < index.count; c += 3) {
    const [a, b, d] = [0, 1, 2].map(k => index.getX(c + k))
    if (!lockAt.getX(a)) continue
    // 三角面上横着不变的方向，朝着发梢。
    const u = lockAt.getZ(d) - lockAt.getZ(a), v = lockAt.getZ(a) - lockAt.getZ(b), down = sign(u * (lockAt.getY(b) - lockAt.getY(a)) + v * (lockAt.getY(d) - lockAt.getY(a)))
    for (let k = 0; k < 3; k++) {
      const from = position.getComponent(a, k), go = down * (u * (position.getComponent(b, k) - from) + v * (position.getComponent(d, k) - from))
      for (const i of [a, b, d]) way[3 * i + k] += go
    }
  }
  for (let i = 0; i < n; i++) {
    const lock = lockAt.getX(i), l = hypot(way[3 * i], way[3 * i + 1], way[3 * i + 2])
    if (!lock) continue
    if (l > 1e-9) for (let k = 0; k < 3; k++) strand[4 * i + k] = way[3 * i + k] / l
    strand[4 * i + 3] = 0
    for (const post of [even, odd]) post.set([1.7 * lock + lockAt.getZ(i) * wide.get(lock), .9 * lock, .4 * lock, 1], 4 * i)
  }
}

// 落在同一格里的顶点算一处，照先来后到编号。cell 说一个坐标在第几格。
function gather(at, cell) {
  const own = new Int32Array(at.length / 3), grid = new Int32Array(at.length), size = 2 ** (32 - Math.clz32(2 * own.length)), first = new Int32Array(size).fill(-1)
  for (let k = 0; k < at.length; k++) grid[k] = cell(at[k])
  let count = 0
  for (let i = 0; i < own.length; i++) {
    const x = grid[3 * i], y = grid[3 * i + 1], z = grid[3 * i + 2]
    let h = Math.imul(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791), 0x9E3779B1) >>> 8 & size - 1, j
    while ((j = first[h]) >= 0 && (grid[3 * j] !== x || grid[3 * j + 1] !== y || grid[3 * j + 2] !== z)) h = h + 1 & size - 1
    if (j < 0) { first[h] = i; own[i] = count++ } else own[i] = own[j]
  }
  return { own, count }
}

// 靠得很近的顶点并成一处，记下每一处和哪几处连着：第 a 处的邻居是 who 里从 from[a] 到 from[a+1] 的那几个。
function knit(at, up, corners) {
  const { own, count } = gather(at, x => round(x / CLOSE)), spot = new Float32Array(3 * count), face = new Float32Array(3 * count), many = new Uint16Array(count)
  for (let i = 0; i < own.length; i++) {
    many[own[i]]++
    for (let k = 0; k < 3; k++) { spot[3 * own[i] + k] += at[3 * i + k]; face[3 * own[i] + k] += up[3 * i + k] }
  }
  for (let a = 0; a < count; a++) for (let k = 0; k < 3; k++) spot[3 * a + k] /= many[a]
  level(face)
  const from = new Int32Array(count + 1)
  const sides = put => {
    for (let c = 0; c < corners.length; c += 3) for (let k = 0; k < 3; k++) {
      const a = own[corners[c + k]], b = own[corners[c + (k + 1) % 3]]
      if (a !== b) { put(a, b); put(b, a) }
    }
  }
  sides(a => { from[a + 1]++ })
  for (let a = 0; a < count; a++) from[a + 1] += from[a]
  const who = new Int32Array(from[count]), next = from.slice()
  sides((a, b) => { who[next[a]++] = b })
  // 两个三角面共用一条棱，会记两遍，去掉重的。
  const mark = new Int32Array(count).fill(-1)
  let kept = 0
  for (let a = 0, i = 0; a < count; a++) {
    const end = from[a + 1]
    from[a] = kept
    for (; i < end; i++) if (mark[who[i]] !== a) { mark[who[i]] = a; who[kept++] = who[i] }
  }
  from[count] = kept
  return { own, count, spot, face, from, who }
}

// 每三个数当一个方向，长短收成 1。
function level(list) {
  for (let k = 0; k < list.length; k += 3) {
    const l = hypot(list[k], list[k + 1], list[k + 2]) || 1
    list[k] /= l; list[k + 1] /= l; list[k + 2] /= l
  }
}
// 每一处和连着的几处取平均。一处占六个数，或者三个数，三个数的可以用 close 说两处之间算几成。
function blur({ count, from, who }, now, wide, close) {
  const mean = new Float32Array(now.length), six = wide === 6
  for (let a = 0, i = 0; a < count; a++) {
    const at = wide * a, end = from[a + 1]
    let all = 1, x = now[at], y = now[at + 1], z = now[at + 2], u = six ? now[at + 3] : 0, v = six ? now[at + 4] : 0, w = six ? now[at + 5] : 0
    if (six) for (; i < end; i++) {
      const b = 6 * who[i]
      all++
      x += now[b]; y += now[b + 1]; z += now[b + 2]; u += now[b + 3]; v += now[b + 4]; w += now[b + 5]
    } else for (; i < end; i++) {
      const b = 3 * who[i], k = close ? close(a, who[i]) : 1
      all += k
      x += k * now[b]; y += k * now[b + 1]; z += k * now[b + 2]
    }
    mean[at] = x / all; mean[at + 1] = y / all; mean[at + 2] = z / all
    if (six) { mean[at + 3] = u / all; mean[at + 4] = v / all; mean[at + 5] = w / all }
  }
  return mean
}
// 每一处都要和邻居对得上：own[a]·x[a] 减去各个邻居的 tie·x，等于 want[a]。整头一起解，用共轭梯度，一百来步就稳了。
function settle({ count, from, who }, tie, own, want, x, steps) {
  const left = new Float64Array(count), go = new Float64Array(count), felt = new Float64Array(count)
  const pull = x => {
    let sum = 0
    for (let a = 0, i = 0; a < count; a++) {
      const end = from[a + 1]
      let v = own[a] * x[a]
      for (; i < end; i++) v -= tie[i] * x[who[i]]
      felt[a] = v
      sum += v * x[a]
    }
    return sum
  }
  pull(x)
  let was = 0
  for (let a = 0; a < count; a++) { left[a] = want[a] - felt[a]; go[a] = left[a] / own[a]; was += left[a] * go[a] }
  for (let step = 0; step < steps && was > 1e-9; step++) {
    const far = was / pull(go)
    let now = 0
    for (let a = 0; a < count; a++) { x[a] += far * go[a]; left[a] -= far * felt[a]; now += left[a] * left[a] / own[a] }
    const keep = now / was
    for (let a = 0; a < count; a++) go[a] = left[a] / own[a] + keep * go[a]
    was = now
  }
  return x
}

// 每一处的发丝往哪边走，从发根朝着发梢。
function lean(net) {
  const { count, spot, face, from, who } = net, line = new Float32Array(3)
  const flat = blur(net, blur(net, face, 3), 3)
  level(flat)
  // spread 记着附近的方向散成什么样（六个数，对称的三乘三）。贴着面，散得最开或者最收的是哪个方向，写进 line。返回两边差多少。
  let gap = 0, whole = 0
  const axis = (spread, a, most) => {
    const x = flat[3 * a], y = flat[3 * a + 1], z = flat[3 * a + 2], tilt = abs(y) < .9
    let u0 = tilt ? z : 0, u1 = tilt ? 0 : -z, u2 = tilt ? -x : y
    const l = hypot(u0, u1, u2); u0 /= l; u1 /= l; u2 /= l
    const v0 = y * u2 - z * u1, v1 = z * u0 - x * u2, v2 = x * u1 - y * u0
    const k = 6 * a, xx = spread[k], yy = spread[k + 1], zz = spread[k + 2], xy = spread[k + 3], xz = spread[k + 4], yz = spread[k + 5]
    const su0 = xx * u0 + xy * u1 + xz * u2, su1 = xy * u0 + yy * u1 + yz * u2, su2 = xz * u0 + yz * u1 + zz * u2
    const uu = su0 * u0 + su1 * u1 + su2 * u2, uv = su0 * v0 + su1 * v1 + su2 * v2
    const vv = xx * v0 * v0 + yy * v1 * v1 + zz * v2 * v2 + 2 * (xy * v0 * v1 + xz * v0 * v2 + yz * v1 * v2)
    const turn = .5 * atan2(2 * uv, uu - vv) + (most ? 0 : Math.PI / 2), c = cos(turn), s = sin(turn)
    line[0] = c * u0 + s * v0; line[1] = c * u1 + s * v1; line[2] = c * u2 + s * v2
    gap = hypot(uu - vv, 2 * uv); whole = uu + vv
  }
  const add = (spread, a, x, y, z, w) => {
    const k = 6 * a
    spread[k] += w * x * x; spread[k + 1] += w * y * y; spread[k + 2] += w * z * z
    spread[k + 3] += w * x * y; spread[k + 4] += w * x * z; spread[k + 5] += w * y * z
  }
  // 朝向散得最收的方向就是发丝。近处看一遍，远一点再看一遍，起伏越明显越算数。
  let spread = new Float32Array(6 * count), lines = new Float32Array(6 * count)
  const sure = new Float32Array(count), out = new Float32Array(3 * count)
  for (let a = 0; a < count; a++) add(spread, a, face[3 * a], face[3 * a + 1], face[3 * a + 2], 1)
  for (let round = 1; round <= 14; round++) {
    spread = blur(net, spread, 6)
    if (round === 3 || round === 14) for (let a = 0; a < count; a++) {
      axis(spread, a, false)
      const w = gap * gap / (whole + .02)
      add(lines, a, line[0], line[1], line[2], w)
      sure[a] += w
    }
  }
  // 平平一片看不出来，照离开发旋的方向补一点。
  for (let a = 0; a < count; a++) {
    const x = spot[3 * a], y = spot[3 * a + 1], z = spot[3 * a + 2], root = whorl(z), sunk = dent(x, y, z)
    let dx = x - root[0], dy = y - root[1], dz = z - root[2]
    out[3 * a] = dx; out[3 * a + 1] = dy; out[3 * a + 2] = dz
    const k = dx * flat[3 * a] + dy * flat[3 * a + 1] + dz * flat[3 * a + 2]
    dx -= k * flat[3 * a]; dy -= k * flat[3 * a + 1]; dz -= k * flat[3 * a + 2]
    const m = hypot(dx, dy, dz) || 1
    for (let j = 0; j < 6; j++) lines[6 * a + j] *= 1 - .97 * sunk
    add(lines, a, dx / m, dy / m, dz / m, .03 * max(0, 1 - 4 * sure[a]) + .002 + .2 * sunk)
  }
  for (let round = 0; round < 10; round++) lines = blur(net, lines, 6)
  let way = new Float32Array(3 * count)
  for (let a = 0; a < count; a++) { axis(lines, a, true); way.set(line, 3 * a) }
  // 到这里只知道是哪条线，还不知道哪头是发梢。单看一处会看错，发梢常常往上翘，所以整头一起商量：
  // 头顶的离开发旋，垂下来的往下，挨着的朝同一边。紧挨着发旋的地方看不出是离开还是靠近，听旁边的。
  const along = (a, b) => way[3 * a] * way[3 * b] + way[3 * a + 1] * way[3 * b + 1] + way[3 * a + 2] * way[3 * b + 2]
  const tie = new Float64Array(from[count]), [own, want, vote] = [0, 0, 0].map(() => new Float64Array(count))
  for (let a = 0; a < count; a++) {
    const y = spot[3 * a + 1], l = hypot(out[3 * a], out[3 * a + 1], out[3 * a + 2]) || 1
    const dx = out[3 * a] / l, dy = out[3 * a + 1] / l - 1.6 * min(1, max(0, (2.1 - y) / .7)), dz = out[3 * a + 2] / l
    const trust = ease(2 * l) * (y > 1.1 && head(spot[3 * a], y, spot[3 * a + 2]) < 1.5 ? .05 : .006) + 1e-4
    vote[a] = (dx * way[3 * a] + dy * way[3 * a + 1] + dz * way[3 * a + 2]) / (hypot(dx, dy, dz) || 1)
    want[a] = trust * vote[a] * abs(vote[a])
    own[a] = trust
    for (let i = from[a]; i < from[a + 1]; i++) {
      const d = along(a, who[i])
      tie[i] = max(0, 2 * abs(d) - 1) ** 2 * sign(d)
      own[a] += abs(tie[i])
    }
  }
  settle(net, tie, own, want, vote, 100)
  for (let a = 0; a < count; a++) if (vote[a] < 0) for (let k = 0; k < 3; k++) way[3 * a + k] *= -1
  // 顺着再抹几遍，贴回面上。
  for (let round = 0; round < 4; round++) way = blur(net, way, 3, (a, b) => max(0, along(a, b)))
  for (let a = 0; a < count; a++) {
    const k = way[3 * a] * flat[3 * a] + way[3 * a + 1] * flat[3 * a + 1] + way[3 * a + 2] * flat[3 * a + 2]
    for (let j = 0; j < 3; j++) way[3 * a + j] -= k * flat[3 * a + j]
  }
  level(way)
  return way
}

// 从发根走到每一处有多远。挨着的两处差多少照走向算，整头一起摊平。
function reach(net, way) {
  const { count, spot, from, who } = net, tie = new Float64Array(from[count]), [own, want, far] = [0, 0, 0].map(() => new Float64Array(count))
  for (let a = 0; a < count; a++) {
    const p = 3 * a, root = whorl(spot[p + 2])
    far[a] = hypot(spot[p] - root[0], spot[p + 1] - root[1], spot[p + 2] - root[2])
    for (let i = from[a]; i < from[a + 1]; i++) {
      const q = 3 * who[i]
      if (way[p] * way[q] + way[p + 1] * way[q + 1] + way[p + 2] * way[q + 2] < .3) continue
      tie[i] = 1
      own[a]++
      want[a] += .5 * ((spot[p] - spot[q]) * (way[p] + way[q]) + (spot[p + 1] - spot[q + 1]) * (way[p + 1] + way[q + 1]) + (spot[p + 2] - spot[q + 2]) * (way[p + 2] + way[q + 2]))
    }
    // 孤零零的一处没有谁可以商量，照直着量的来。
    if (!own[a]) { own[a] = 1; want[a] = far[a] }
  }
  return settle(net, tie, own, want, far, 150)
}

// 立桩。每个顶点沿着自己那一根，往回走到一根桩，再往前走到下一根，记下两处的位置，第四个数是准不准。
// 单数的桩和双数的桩分开记，画的时候这一根淡下去、下一根接上来，换桩的地方看不出来。loose 是没分好绺的，只替它们走。
function plant(at, corners, own, way, far, loose) {
  // 走的时候要踩着原来的三角面，只有真正重合的顶点才并起来。
  const { own: same, count } = gather(at, x => round(x * 16384)), spot = new Float32Array(3 * count), lead = new Float32Array(3 * count), deep = new Float32Array(count)
  for (let i = 0; i < own.length; i++) {
    const v = same[i], a = own[i]
    for (let k = 0; k < 3; k++) { spot[3 * v + k] = at[3 * i + k]; lead[3 * v + k] = way[3 * a + k] }
    deep[v] = far[a]
  }
  // 三角面按角记：第 i 个角在哪个顶点上，next、last 是同一面上后一个、前一个角。
  // fan 是绕着每个顶点的那些角。past 是从第 i 个角走到后一个角的这条棱，跨过去以后正对着的那个角，-1 是到边了。
  const corner = new Int32Array(corners.length)
  let kept = 0
  for (let c = 0; c < corners.length; c += 3) {
    const a = same[corners[c]], b = same[corners[c + 1]], d = same[corners[c + 2]]
    if (a === b || b === d || d === a) continue
    corner[kept++] = a; corner[kept++] = b; corner[kept++] = d
  }
  const next = i => i % 3 === 2 ? i - 2 : i + 1, last = i => i % 3 ? i - 1 : i + 2
  const from = new Int32Array(count + 1), fan = new Int32Array(kept), past = new Int32Array(kept).fill(-1)
  for (let i = 0; i < kept; i++) from[corner[i] + 1]++
  for (let v = 0; v < count; v++) from[v + 1] += from[v]
  const free = from.slice()
  for (let i = 0; i < kept; i++) fan[free[corner[i]]++] = i
  for (let i = 0; i < kept; i++) {
    const v = corner[i], w = corner[next(i)]
    for (let k = from[w]; k < from[w + 1]; k++) if (corner[next(fan[k])] === v) past[i] = last(fan[k])
  }
  // 要替谁走：没分好绺的，还有和它们挨着的，不然看不出准不准。
  const mine = new Uint8Array(count), near = new Uint8Array(count)
  for (let i = 0; i < own.length; i++) if (loose[i]) mine[same[i]] = near[same[i]] = 1
  for (let i = 0; i < kept; i++) if (mine[corner[i]]) near[corner[next(i)]] = near[corner[last(i)]] = 1
  const end = new Float32Array(3)
  // 从顶点 v 出发，side 是 1 往发梢走，是 -1 往发根走，走到离发根 goal 那么远的地方。走到哪写进 end。
  function walk(v, side, goal) {
    let x = spot[3 * v], y = spot[3 * v + 1], z = spot[3 * v + 2], l = deep[v], gone = 0
    // 眼下要么站在顶点 v 上，要么在一条棱上，正要跨进第 c 个角对面的那条棱里头，t 是从 a 到 b 走了几成。
    let c = -1, a = 0, b = 0, t = 0, dx = 0, dy = 0, dz = 0
    const step = (nx, ny, nz, nl) => {
      const there = side * (nl - goal) >= 0, k = there ? min(1, max(0, (goal - l) / (nl - l || 1))) : 1
      const mx = k * (nx - x), my = k * (ny - y), mz = k * (nz - z)
      x += mx; y += my; z += mz; l = nl; gone += long(mx, my, mz)
      return there || gone > 1.6 * SPAN
    }
    const stop = () => { end[0] = x; end[1] = y; end[2] = z }
    for (let steps = 0; steps < 160; steps++) {
      if (v >= 0) {
        dx = side * lead[3 * v]; dy = side * lead[3 * v + 1]; dz = side * lead[3 * v + 2]
        let most = 0, near = -1, close = .5, cross = -1
        for (let k = from[v]; k < from[v + 1]; k++) {
          const i = fan[k], p = corner[next(i)], q = corner[last(i)]
          const ux = spot[3 * p] - spot[3 * v], uy = spot[3 * p + 1] - spot[3 * v + 1], uz = spot[3 * p + 2] - spot[3 * v + 2]
          const wx = spot[3 * q] - spot[3 * v], wy = spot[3 * q + 1] - spot[3 * v + 1], wz = spot[3 * q + 2] - spot[3 * v + 2]
          const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, uw = ux * wx + uy * wy + uz * wz
          const du = dx * ux + dy * uy + dz * uz, dw = dx * wx + dy * wy + dz * wz, det = uu * ww - uw * uw
          if (du > close * sqrt(uu)) { close = du / sqrt(uu); near = p }
          if (dw > close * sqrt(ww)) { close = dw / sqrt(ww); near = q }
          const g = (du * ww - dw * uw) / det, h = (dw * uu - du * uw) / det
          if (det < 1e-14 || g < 0 || h < 0 || g * du + h * dw <= most) continue
          most = g * du + h * dw; cross = next(i); a = q; b = p; t = g / (g + h)
        }
        // 周围没有一面朝着这个方向，就沿着最顺的那条棱走。
        if (cross < 0) {
          if (near < 0) break
          if (step(spot[3 * near], spot[3 * near + 1], spot[3 * near + 2], deep[near])) return stop()
          v = near
          continue
        }
        v = -1; c = past[cross]
      } else {
        if (c < 0) break
        const o = corner[c]
        dx = side * (lead[3 * a] + t * (lead[3 * b] - lead[3 * a])); dy = side * (lead[3 * a + 1] + t * (lead[3 * b + 1] - lead[3 * a + 1])); dz = side * (lead[3 * a + 2] + t * (lead[3 * b + 2] - lead[3 * a + 2]))
        const ux = spot[3 * b] - spot[3 * a], uy = spot[3 * b + 1] - spot[3 * a + 1], uz = spot[3 * b + 2] - spot[3 * a + 2]
        const wx = spot[3 * o] - spot[3 * a], wy = spot[3 * o + 1] - spot[3 * a + 1], wz = spot[3 * o + 2] - spot[3 * a + 2]
        const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, uw = ux * wx + uy * wy + uz * wz
        const du = dx * ux + dy * uy + dz * uz, dw = dx * wx + dy * wy + dz * wz, det = uu * ww - uw * uw
        const g = (du * ww - dw * uw) / (det || 1), h = (dw * uu - du * uw) / (det || 1)
        // 走不进这一面，只能贴着棱走。
        if (det < 1e-14 || h <= 1e-6) {
          if (abs(du) < .3 * sqrt(uu)) break
          v = du > 0 ? b : a
          if (step(spot[3 * v], spot[3 * v + 1], spot[3 * v + 2], deep[v])) return stop()
          continue
        }
        // 先碰到哪条棱，就从哪条出去。
        const right = g + h > 0 ? (1 - t) / (g + h) : Infinity, left = g < 0 ? -t / g : Infinity
        if (right <= left) { t = 1 - min(1, h * right); a = o; c = past[last(c)] }
        else { t = min(1, h * left); b = o; c = past[c] }
      }
      if (step(spot[3 * a] + t * (spot[3 * b] - spot[3 * a]), spot[3 * a + 1] + t * (spot[3 * b + 1] - spot[3 * a + 1]), spot[3 * a + 2] + t * (spot[3 * b + 2] - spot[3 * a + 2]), deep[a] + t * (deep[b] - deep[a]))) return stop()
    }
    // 到边上就没有路了，照最后的方向直直地伸过去，挨着的几根才接得匀。
    if (v < 0) { dx = side * (lead[3 * a] + t * (lead[3 * b] - lead[3 * a])); dy = side * (lead[3 * a + 1] + t * (lead[3 * b + 1] - lead[3 * a + 1])); dz = side * (lead[3 * a + 2] + t * (lead[3 * b + 2] - lead[3 * a + 2])) }
    const more = min(SPAN, max(0, side * (goal - l)))
    x += more * dx; y += more * dy; z += more * dz
    stop()
  }
  const posts = [new Float32Array(4 * count), new Float32Array(4 * count)], which = [new Int16Array(count), new Int16Array(count)]
  for (let v = 0; v < count; v++) {
    if (!near[v]) continue
    const k = floor(deep[v] / SPAN), odd = abs(k % 2)
    walk(v, -1, k * SPAN); posts[odd].set(end, 4 * v); which[odd][v] = k
    walk(v, 1, (k + 1) * SPAN); posts[1 - odd].set(end, 4 * v); which[1 - odd][v] = k + 1
  }
  doubt(corner.subarray(0, kept), next, spot, lead, deep, posts, which)
  return posts.map(post => {
    const all = new Float32Array(4 * own.length)
    for (let i = 0; i < own.length; i++) for (let k = 0; k < 4; k++) all[4 * i + k] = post[4 * same[i] + k]
    return all
  })
}

// 每个顶点摸到的桩准不准，写在第四个数里，不准的地方不画发丝，免得画出锯齿。三种不准：
// 挨着的两处离发根的远近一下差很多；同一根上的两处摸到的不是一处；并排的几根全挤到了一处，中间会糊成一片。
function doubt(corner, next, spot, lead, deep, posts, which) {
  const count = deep.length, torn = new Uint8Array(count)
  for (const [odd, post] of posts.entries()) {
    // 顺着的和横着的分开量，各记总共差多少、量了多长。
    const leg = which[odd], slip = new Float32Array(count), run = new Float32Array(count), open = new Float32Array(count), wide = new Float32Array(count)
    for (let i = 0; i < corner.length; i++) {
      const a = corner[i], b = corner[next(i)], x = spot[3 * b] - spot[3 * a], y = spot[3 * b + 1] - spot[3 * a + 1], z = spot[3 * b + 2] - spot[3 * a + 2], l = long(x, y, z) || 1
      if (abs(deep[a] - deep[b]) > .05 + 2 * l) torn[a] = torn[b] = 1
      if (leg[a] !== leg[b]) continue
      const along = abs(x * (lead[3 * a] + lead[3 * b]) + y * (lead[3 * a + 1] + lead[3 * b + 1]) + z * (lead[3 * a + 2] + lead[3 * b + 2])) / (2 * l)
      const gap = long(post[4 * a] - post[4 * b], post[4 * a + 1] - post[4 * b + 1], post[4 * a + 2] - post[4 * b + 2]) / l
      if (along < .5) {
        const w = (1 - along) * l, far = min(1.5, gap) * w
        open[a] += far; open[b] += far; wide[a] += w; wide[b] += w
      } else {
        const w = along * along * l, far = max(0, gap - 1.3 * sqrt(max(0, 1 - along * along))) * w
        slip[a] += far; slip[b] += far; run[a] += w; run[b] += w
      }
    }
    for (let v = 0; v < count; v++) {
      const same = 1 - ease((slip[v] / (run[v] || 1) - .12) / .4), spread = wide[v] ? min(1, max(0, (open[v] / wide[v] - .12) / .4)) : 1
      post[4 * v + 3] = same * spread
    }
  }
  for (const post of posts) for (let v = 0; v < count; v++) if (torn[v]) post[4 * v + 3] = 0
}
