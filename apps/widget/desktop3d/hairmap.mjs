// 头发的一张地图。长薄发束（wisps.mjs）时一边走一边问它：这一处头发朝哪边、往哪走，上头压着什么，藏得多深，能往外蓬多少。
const { floor, hypot, max, min, round, sqrt } = Math
export const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x) }
export const unit = ([x, y, z]) => { const l = sqrt(x * x + y * y + z * z) || 1; return [x / l, y / l, z / l] }

// 都是模型的单位，一格二十厘米。离得多近的顶点算在附近，上头的东西高过多少就碍不着。
const NEAR = .075
export const HIGH = .08

/** 把几块头发和戴在上面的东西的顶点收到一起，附近的挨着放，好找。头发要先过 comb.mjs 的 comb()。 */
export function gather(hair, worn) {
  const all = [...hair, ...worn], count = all.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0)
  const raw = [new Float32Array(3 * count), new Float32Array(3 * count), new Float32Array(3 * count)], tie = new Int32Array(count), from = new Int32Array(2 * count)
  let n = 0
  all.forEach(({ geometry: { attributes: { position, normal, strand, lockAt } } }, mesh) => {
    for (let i = 0; i < position.count; i++, n++) {
      [position, normal, strand].forEach((list, k) => { if (list) { raw[k][3 * n] = list.getX(i); raw[k][3 * n + 1] = list.getY(i); raw[k][3 * n + 2] = list.getZ(i) } })
      // 剪开的头发一绺归一绺，走线时不跨过去。不是头发的记 -1。
      tie[n] = mesh < hair.length ? 256 * mesh + (lockAt ? round(lockAt.getX(i)) : 0) : -1
      from[2 * n] = mesh; from[2 * n + 1] = i
    }
  })
  const low = [0, 1, 2].map(k => raw[0].reduce((least, x, i) => i % 3 === k ? min(least, x) : least, Infinity) - 2 * NEAR)
  const wide = [0, 1, 2].map(k => floor((raw[0].reduce((most, x, i) => i % 3 === k ? max(most, x) : most, -Infinity) - low[k]) / NEAR) + 3)
  const cell = (x, k) => min(wide[k] - 2, max(1, floor((x - low[k]) / NEAR)))
  const box = i => (cell(raw[0][3 * i + 2], 2) * wide[1] + cell(raw[0][3 * i + 1], 1)) * wide[0] + cell(raw[0][3 * i], 0)
  const first = new Int32Array(wide[0] * wide[1] * wide[2] + 1), where = Int32Array.from({ length: count }, (_, i) => box(i))
  for (const b of where) first[b + 1]++
  for (let b = 1; b < first.length; b++) first[b] += first[b - 1]
  const free = first.slice(), order = new Int32Array(count)
  where.forEach((b, i) => { order[free[b]++] = i })
  const [at, up, way] = raw.map(list => Float32Array.from({ length: 3 * count }, (_, i) => list[3 * order[floor(i / 3)] + i % 3]))
  const own = Int32Array.from(order, i => tie[i]), home = Int32Array.from({ length: 2 * count }, (_, i) => from[2 * order[i >> 1] + (i & 1)])

  // 离这一处不到 r 的顶点都在哪几段里，一段一段记进 span，返回记了几个数。只看旁边一格，r 不能比 NEAR 大太多。
  const span = new Int32Array(18), beyond = (x, c, k, step) => step ? max(0, step * (low[k] + (c + (step > 0)) * NEAR - x)) : 0
  function around(x, y, z, r) {
    const a = cell(x, 0), b = cell(y, 1), c = cell(z, 2), left = beyond(x, a, 0, -1) < r ? 1 : 0, right = beyond(x, a, 0, 1) < r ? 2 : 1
    let n = 0
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) {
      const dz = beyond(z, c, 2, k), dy = beyond(y, b, 1, j)
      if (dy * dy + dz * dz >= r * r) continue
      const row = ((c + k) * wide[1] + b + j) * wide[0] + a
      span[n++] = first[row - left]; span[n++] = first[row + right]
    }
    return n
  }

  // 附近同一绺、朝着同一边的那一片：在哪、朝哪、发丝往哪走、走向齐不齐，离得最近的是哪个顶点、有多近。写在 felt 里，没有就返回 false。
  const felt = { at: new Float64Array(3), up: new Float64Array(3), way: new Float64Array(3), agree: 0, who: -1, gap: 0 }
  function feel(x, y, z, nx, ny, nz, lock) {
    let all = 0, near = NEAR * NEAR, px = 0, py = 0, pz = 0, ux = 0, uy = 0, uz = 0, wx = 0, wy = 0, wz = 0
    felt.who = -1
    for (let s = 0, n = around(x, y, z, NEAR); s < n; s += 2) for (let v = span[s]; v < span[s + 1]; v++) {
      if (own[v] !== lock) continue
      const a = at[3 * v], b = at[3 * v + 1], c = at[3 * v + 2], far = (a - x) * (a - x) + (b - y) * (b - y) + (c - z) * (c - z)
      if (far >= NEAR * NEAR) continue
      const same = up[3 * v] * nx + up[3 * v + 1] * ny + up[3 * v + 2] * nz
      if (same < .15) continue
      const close = 1 - far / (NEAR * NEAR), w = close * close * same
      all += w
      px += w * a; py += w * b; pz += w * c
      ux += w * up[3 * v]; uy += w * up[3 * v + 1]; uz += w * up[3 * v + 2]
      wx += w * way[3 * v]; wy += w * way[3 * v + 1]; wz += w * way[3 * v + 2]
      if (far < near) { near = far; felt.who = v }
    }
    if (felt.who < 0) return false
    const u = sqrt(ux * ux + uy * uy + uz * uz) || 1, w = sqrt(wx * wx + wy * wy + wz * wz) || 1
    felt.at[0] = px / all; felt.at[1] = py / all; felt.at[2] = pz / all
    felt.up[0] = ux / u; felt.up[1] = uy / u; felt.up[2] = uz / u
    felt.way[0] = wx / w; felt.way[1] = wy / w; felt.way[2] = wz / w
    felt.agree = w / all; felt.gap = sqrt(near)
    return true
  }
  // 这一处近旁有没有头发，r 不能比 NEAR 大。
  function touch(x, y, z, r) {
    for (let s = 0, n = around(x, y, z, r); s < n; s += 2) for (let v = span[s]; v < span[s + 1]; v++) {
      const a = at[3 * v] - x, b = at[3 * v + 1] - y, c = at[3 * v + 2] - z
      if (a * a + b * b + c * c < r * r) return true
    }
    return false
  }
  // 上头压着别的东西没有，另一绺头发也好，发带也好。返回离它还有多高，往旁边错开的算高一点，最多 HIGH。发带薄，挨着它就算没有地方了。
  function room([x, y, z], [nx, ny, nz], lock) {
    let high = HIGH
    for (let s = 0, n = around(x, y, z, 1.04 * HIGH); s < n; s += 2) for (let v = span[s]; v < span[s + 1]; v++) {
      if (own[v] === lock) continue
      const a = at[3 * v] - x, b = at[3 * v + 1] - y, c = at[3 * v + 2] - z, h = a * nx + b * ny + c * nz, far = a * a + b * b + c * c
      if (h > .004) high = min(high, own[v] < 0 ? 3 * max(0, sqrt(far) - .04) : h + 3 * max(0, sqrt(max(0, far - h * h)) - .02))
    }
    return high
  }
  // 顺着朝向往外探，碰到别的头发就是盖住了，外头看不见。
  const seen = v => [.14, .22, .32, .44].every(r => !touch(at[3 * v] + r * up[3 * v], at[3 * v + 1] + r * up[3 * v + 1], at[3 * v + 2] + r * up[3 * v + 2], .07))
  return { count, at, up, way, own, home, felt, feel, touch, room, seen }
}

// 把几块网格的顶点铺进一格格的方块里，抹匀 again 遍，随便问哪一处都答得出那里有多满，0 到 1。不用一根根去查。
const CELL = .06
export function cloud(meshes, again) {
  const spots = meshes.map(({ geometry }) => geometry.attributes.position), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], edge = again + 1
  const each = put => { for (const list of spots) for (let i = 0; i < list.count; i++) put(list.getX(i), list.getY(i), list.getZ(i)) }
  each((...p) => p.forEach((x, k) => { low[k] = min(low[k], x); high[k] = max(high[k], x) }))
  if (low[0] > high[0]) return () => 0
  const [x0, y0, z0] = low.map(x => x - edge * CELL), [w, h, d] = high.map((x, k) => floor((x - low[k]) / CELL) + 2 * edge + 2), up = w * h
  let full = new Float32Array(up * d)
  each((x, y, z) => { full[floor((x - x0) / CELL) + floor((y - y0) / CELL) * w + floor((z - z0) / CELL) * up] = 1 })
  for (let n = 0; n < again; n++) for (const step of [1, w, up]) {
    const was = full
    full = was.map((x, i) => .5 * x + .25 * ((was[i - step] ?? 0) + (was[i + step] ?? 0)))
  }
  return (x, y, z) => {
    const a = (x - x0) / CELL - .5, b = (y - y0) / CELL - .5, c = (z - z0) / CELL - .5, i = floor(a), j = floor(b), k = floor(c)
    if (i < 0 || j < 0 || k < 0 || i > w - 2 || j > h - 2 || k > d - 2) return 0
    const n = i + j * w + k * up, u = a - i, v = b - j, t = c - k
    return (1 - t) * ((1 - v) * ((1 - u) * full[n] + u * full[n + 1]) + v * ((1 - u) * full[n + w] + u * full[n + w + 1]))
      + t * ((1 - v) * ((1 - u) * full[n + up] + u * full[n + up + 1]) + v * ((1 - u) * full[n + up + w] + u * full[n + up + w + 1]))
  }
}

// 从正中到这一处：头上从头的正中量，垂下来的从身子量。
const centred = ([x, y, z]) => {
  const top = ease((y - .5) / 1.2)
  return [x, top * (y - 1.38), z - .1 - .22 * top]
}
/** 每一处往外是哪边。 */
export const outward = p => unit(centred(p))
// 藏得多深：往外、往斜上方看，前面挡着的头发越多越深，0 是最外面，1 是最里头。照每一处自己的朝向看，挨着的几点差得太多，会看出一块块三角。
const GAZE = [[.15, .48], [.24, .48], [.35, .40], [.50, .24]]
export const buried = packed => p => {
  const [x, y, z] = p, [a, b, c] = outward(p), [e, f, g] = unit([a, b + 1, c])
  let sum = 0
  for (const [far, share] of GAZE) sum += share * (packed(x + far * a, y + far * b, z + far * c) + packed(x + far * e, y + far * f, z + far * g))
  return min(1, sum)
}
// 蓬起来多少：整头往外鼓一点，头顶、两侧和后脑勺都不贴着头皮。发带、鳍耳、发辫压着的地方不动，刘海的梢和搭在肩上往下的也不动。
// 挨着脖子的那几层也不动，不然躺下、低头时会从脖子前面戳出来。
const PUFF = .10
export const lifted = held => p => {
  const [x, y, z] = p, from = centred(p), [a, b, c] = unit(from), front = ease((z - .55) / .45) * (1 - ease((y - 1.45) / .8))
  const much = PUFF * ease((y - .25) / .6) * (1 - front) * (1 - ease((y - 2.62) / .2)) * ease((hypot(...from) - .4) / .4) * (1 - min(1, 5 * held(x, y, z)))
  return [x + much * a, y + much * b, z + much * c]
}
