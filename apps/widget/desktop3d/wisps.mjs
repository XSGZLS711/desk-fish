// 头发面上的一层薄发束。头发原来是光滑的一整块，边齐、梢厚，再怎么打光都像塑料片。
// 这里顺着 comb.mjs 量好的走向，从发根往发梢描出一条条线，每条线长成一片又细又薄的小绺，盖在原来那一块外面，梢头散开，再飘几根碎发。
// 每一片的骨头和颜色都抄脚下那个顶点的，头发怎么动它就怎么动。桌面挂件和灯塔画室用同一份，换了发型会自己重新长。
import { BufferAttribute, BufferGeometry, SkinnedMesh, Sphere } from '../spike3d/vendor/three.module.js'

const { ceil, floor, hypot, imul, max, min, PI, round, sin } = Math
const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x) }
// 固定的随机数，每次长出来的都一样。
const dice = seed => () => {
  let t = imul((seed = seed + 0x6d2b79f5 | 0) ^ seed >>> 15, 1 | seed)
  t = t + imul(t ^ t >>> 7, 61 | t) ^ t
  return ((t ^ t >>> 14) >>> 0) / 2 ** 32
}

// 都是模型的单位，一格二十厘米。离得多近的顶点算在附近，描线时一步走多远。
const NEAR = .075, STEP = .05, HIGH = .08
// 底下那一层往里收多少，和 strands.mjs 里的一样。上头压着东西时，薄发束要比它再低多少才不会冒出来。
const SINK = .014, PRESS = .034

// 把几块头发和戴在上面的东西的顶点收到一起，附近的挨着放，好找。
function gather(hair, worn) {
  const count = [...hair, ...worn].reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0)
  const raw = [new Float32Array(3 * count), new Float32Array(3 * count), new Float32Array(3 * count)], tie = new Int32Array(count), from = new Int32Array(2 * count)
  let n = 0
  ;[...hair, ...worn].forEach(({ geometry: { attributes: { position, normal, strand, lockAt } } }, mesh) => {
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
  const box = (x, y, z) => (cell(z, 2) * wide[1] + cell(y, 1)) * wide[0] + cell(x, 0)
  const first = new Int32Array(wide[0] * wide[1] * wide[2] + 1), where = Int32Array.from({ length: count }, (_, i) => box(raw[0][3 * i], raw[0][3 * i + 1], raw[0][3 * i + 2]))
  for (const b of where) first[b + 1]++
  for (let b = 1; b < first.length; b++) first[b] += first[b - 1]
  const free = first.slice(), order = new Int32Array(count)
  where.forEach((b, i) => { order[free[b]++] = i })
  const [at, up, way] = raw.map(list => Float32Array.from({ length: 3 * count }, (_, i) => list[3 * order[floor(i / 3)] + i % 3]))
  const own = Int32Array.from(order, i => tie[i]), home = Int32Array.from({ length: 2 * count }, (_, i) => from[2 * order[i >> 1] + (i & 1)])

  // 附近同一绺、朝着同一边的那一片：在哪、朝哪、发丝往哪走、走向齐不齐，离得最近的是哪个顶点、有多近。写在 felt 里，没有就返回 false。
  const felt = { at: new Float64Array(3), up: new Float64Array(3), way: new Float64Array(3), agree: 0, who: -1, gap: 0 }
  function feel([x, y, z], [nx, ny, nz], lock) {
    let all = 0, near = NEAR * NEAR, px = 0, py = 0, pz = 0, ux = 0, uy = 0, uz = 0, wx = 0, wy = 0, wz = 0
    felt.who = -1
    const c = box(x, y, z)
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) {
      const row = c + (k * wide[1] + j) * wide[0]
      for (let v = first[row - 1]; v < first[row + 2]; v++) {
        if (own[v] !== lock) continue
        const a = at[3 * v], b = at[3 * v + 1], d = at[3 * v + 2], far = (a - x) ** 2 + (b - y) ** 2 + (d - z) ** 2
        if (far >= NEAR * NEAR) continue
        const same = up[3 * v] * nx + up[3 * v + 1] * ny + up[3 * v + 2] * nz
        if (same < .15) continue
        const w = (1 - far / (NEAR * NEAR)) ** 2 * same
        all += w
        px += w * a; py += w * b; pz += w * d
        ux += w * up[3 * v]; uy += w * up[3 * v + 1]; uz += w * up[3 * v + 2]
        wx += w * way[3 * v]; wy += w * way[3 * v + 1]; wz += w * way[3 * v + 2]
        if (far < near) { near = far; felt.who = v }
      }
    }
    if (felt.who < 0) return false
    const u = hypot(ux, uy, uz) || 1, w = hypot(wx, wy, wz) || 1
    felt.at[0] = px / all; felt.at[1] = py / all; felt.at[2] = pz / all
    felt.up[0] = ux / u; felt.up[1] = uy / u; felt.up[2] = uz / u
    felt.way[0] = wx / w; felt.way[1] = wy / w; felt.way[2] = wz / w
    felt.agree = w / all; felt.gap = near ** .5
    return true
  }
  // 这一处近旁有没有头发，r 不能比 NEAR 大。
  function touch(x, y, z, r) {
    const c = box(x, y, z)
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) {
      const row = c + (k * wide[1] + j) * wide[0]
      for (let v = first[row - 1]; v < first[row + 2]; v++) if ((at[3 * v] - x) ** 2 + (at[3 * v + 1] - y) ** 2 + (at[3 * v + 2] - z) ** 2 < r * r) return true
    }
    return false
  }
  // 上头压着别的东西没有，另一绺头发也好，发带也好。返回离它还有多高，往旁边错开的算高一点，最多 HIGH。发带薄，挨着它就算没有地方了。
  function room({ p: [x, y, z], n: [nx, ny, nz], who }) {
    let high = HIGH
    const lock = own[who]
    const c = box(x, y, z)
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) {
      const row = c + (k * wide[1] + j) * wide[0]
      for (let v = first[row - 1]; v < first[row + 2]; v++) {
        if (own[v] === lock) continue
        const a = at[3 * v] - x, b = at[3 * v + 1] - y, d = at[3 * v + 2] - z, h = a * nx + b * ny + d * nz
        if (h > .004) high = min(high, own[v] < 0 ? 3 * max(0, hypot(a, b, d) - .04) : h + 3 * max(0, max(0, a * a + b * b + d * d - h * h) ** .5 - .02))
      }
    }
    return high
  }
  // 顺着朝向往外探，碰到别的头发就是盖住了，外头看不见。
  const seen = v => [.14, .22, .32, .44].every(r => !touch(at[3 * v] + r * up[3 * v], at[3 * v + 1] + r * up[3 * v + 1], at[3 * v + 2] + r * up[3 * v + 2], .07))
  return { count, at, up, way, own, home, felt, feel, touch, room, seen }
}

// 从顶点 v 出发，顺着发丝一步步走，side 是 1 往发梢，是 -1 往发根，最多走 most 步。
// 每一步记下在哪、朝哪、往发梢是哪边、脚下是哪个顶点。done 说是不是真的走到了头，前面再没有头发。
function walk({ at, up, way, own, felt, feel, touch }, v, side, most) {
  const three = list => [list[3 * v], list[3 * v + 1], list[3 * v + 2]], line = []
  let p = three(at), n = three(up), d = three(way).map(x => side * x)
  const over = () => !touch(p[0] + .12 * d[0], p[1] + .12 * d[1], p[2] + .12 * d[2], .06)
  while (line.length < most) {
    if (!feel(p, n, own[v])) return { line, done: true }
    const turn = side * (felt.way[0] * d[0] + felt.way[1] * d[1] + felt.way[2] * d[2])
    if (felt.agree < .35 || line.length && turn < .55) return { line, done: over() }
    if (line.length && felt.gap > .055) return { line, done: true }
    n = [...felt.up]
    // 贴回面上，方向也拧到贴着面。
    const off = (p[0] - felt.at[0]) * n[0] + (p[1] - felt.at[1]) * n[1] + (p[2] - felt.at[2]) * n[2]
    p = p.map((x, k) => x - off * n[k])
    d = d.map((x, k) => .4 * x + .6 * side * felt.way[k])
    const lean = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]
    d = d.map((x, k) => x - lean * n[k])
    const l = hypot(...d) || 1
    d = d.map(x => x / l)
    line.push({ p, n, d: d.map(x => side * x), who: felt.who })
    p = p.map((x, k) => x + STEP * d[k])
  }
  return { line, done: false }
}
// 穿过顶点 v 的那一整根，从发根到发梢。每一步记下头顶上还有多高，前后抹匀，伏下去、再起来都是慢慢的。两头整段压在别的头发底下的不要。
function whole(field, v) {
  const up = walk(field, v, -1, 160).line.reverse(), down = walk(field, v, 1, 160), line = [...up.slice(0, -1), ...down.line]
  const beside = (list, i) => [-2, -1, 0, 1, 2].map(k => list[min(list.length - 1, max(0, i + k))])
  const high = line.map(field.room), low = high.map((_, i) => min(...beside(high, i)))
  line.forEach((spot, i) => { spot.high = beside(low, i).reduce((sum, x) => sum + x / 5, 0) })
  const out = ({ high }) => high > PRESS - SINK, last = line.findLastIndex(out)
  return { line: line.slice(max(0, line.findIndex(out)), last + 1), done: down.done && last === line.length - 1 }
}

// 刘海和鬓角的梢都落在脸前面，呆毛的在头顶上。这几处的尖由原来那一块定，薄发束到尖以前就收住，伸出去会交叉成一团。
const tight = ({ p: [, y, z] }) => z > .42 && y > .35 && y < 1.9 || y > 2.9
// 鬓角垂在胸前的那一截，躺下时搭在枕头上，梢头伸得短些才不乱。
const free = ({ p: [, y, z] }) => z > .3 && y > -.4 ? .45 : 1
const crown = 2.35

// 长一片要知道：沿着哪条线，梢头伸出去多长、往哪边卷，走到 t 成（0 是根，1 是梢）时有多宽、离面多高、往旁边偏多少。
// tone 是这一片的深浅，从 0 到 1。浅的离面高，深的压在底下，挨着的几片才分得出上下，不会你中有我、断成一块块鳞片。
const layers = [
  // 盖在面上的薄绺，长短不齐，尖才散得开。根上也从零慢慢变宽，齐着冒出来就像鳞片。头顶上的挤在一起，宽得快一点。
  {
    seed: 11, gap: .07, reach: 160,
    grow({ line }, roll, tone) {
      const close = tight(line.at(-1)), top = line[0].p[1] > crown, wide = .034 + .040 * roll(), sit = .002 + .014 * tone, rise = (close ? .006 : .014) * tone
      const sway = .02 * (roll() - .5), waves = 2 * PI * (.6 + 1.2 * roll()), phase = 2 * PI * roll(), keep = close ? .72 + .20 * roll() : .74 + .26 * roll(), full = !close && keep > .9
      return {
        line: full ? line : line.slice(0, max(6, round(keep * line.length))), tail: full ? free(line.at(-1)) * (.02 + .09 * roll()) : 0, curl: roll() - .5,
        width: t => wide * ease(t / (top ? .12 : .30)) * (1 - ease((t - .44) / .56)),
        lift: t => (sit + .004) * ease(t / .2) - .004 + rise * ease(t) * (full ? 1 : 1 - ease((t - .7) / .3)),
        drift: t => sway * sin(waves * t + phase) * ease(3 * t),
      }
    },
  },
  // 散开的发梢，只在梢头那一截，顺着原来的卷再伸出去一点。
  {
    seed: 23, gap: .075, tips: true,
    grow({ line }, roll) {
      const close = tight(line.at(-1)), wide = (close ? .4 : 1) * (.022 + .030 * roll()), sit = .012 * roll() - .004, rise = (close ? .006 : .03) * roll(), sway = (close ? .008 : .03) * (roll() - .5), phase = 2 * PI * roll()
      if (close && roll() > .25) return
      return {
        line: line.slice(-12 - floor(12 * roll())), tail: (close ? .22 : free(line.at(-1))) * (.03 + .17 * roll() ** 1.6), curl: (close ? .2 : 1.2) * (roll() - .5),
        width: t => wide * ease(t / .3) * (1 - ease((t - .3) / .7)), lift: t => sit + rise * ease(t), drift: t => sway * ease(t) * sin(2.4 * t + phase),
      }
    },
  },
  // 碎发，少而长，离开面一点。
  {
    seed: 37, gap: .2, most: 120,
    grow({ line }, roll) {
      const close = tight(line.at(-1)), from = floor(.45 * roll() * line.length), long = max(10, floor((.5 + .5 * roll()) * (close ? .85 : 1) * (line.length - from)))
      const wide = .010 + .007 * roll(), rise = (close ? .3 : 1) * (.02 + .07 * roll() ** 1.4), sway = (close ? .4 : 1) * .07 * (roll() - .5), waves = 2 * PI * (.3 + .7 * roll()), phase = 2 * PI * roll()
      return {
        line: line.slice(from, from + long), tail: close ? 0 : free(line.at(-1)) * (.05 + .2 * roll()), curl: 1.4 * (roll() - .5),
        width: t => wide * ease(t / .1 + .2) * (1 - ease((t - .5) / .5)), lift: t => .004 + rise * ease(1.1 * t), drift: t => sway * ease(t) * sin(waves * t + phase),
      }
    },
  },
]

// 描线。随便挑一处，附近还没有线经过就描一根，直到整头都盖满。
function* draw(field, { seed, gap, most = Infinity, tips }, roll) {
  const { count, at, up, own, seen, room } = field, three = (list, v) => [list[3 * v], list[3 * v + 1], list[3 * v + 2]]
  // 一绺归一绺算，叠在上面的那一绺也要盖满。
  const taken = new Set(), spot = ([x, y, z], v) => own[v] + ',' + floor(x / gap) + ',' + floor(y / gap) + ',' + floor(z / gap)
  const order = Int32Array.from({ length: count }, (_, i) => i), shuffle = dice(seed)
  for (let i = count - 1; i > 0; i--) { const j = floor(shuffle() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  for (const v of order) {
    if (!most) return
    if (own[v] < 0 || taken.has(spot(three(at, v), v)) || room({ p: three(at, v), n: three(up, v), who: v }) < PRESS) continue
    // 后脑勺里头也有断开的地方，那不是发梢。
    if (tips && !(at[3 * v + 1] < .95 || at[3 * v + 2] > .55 || at[3 * v + 1] > crown)) continue
    if (!seen(v) || tips && !walk(field, v, 1, 8).done) continue
    const strand = whole(field, v)
    if (strand.line.length < 14) continue
    for (const { p } of strand.line) taken.add(spot(p, v))
    most--
    yield strand
  }
}

// 梢头再伸出去一截，照原来卷的势头接着卷，微微往下坠。
function extend(line, tail, curl) {
  const more = round(tail / STEP), last = line.slice(-7), spin = [0, 0, 0]
  if (!more) return line
  for (let i = 1; i < last.length; i++) {
    const [a, b, c] = last[i - 1].d, [x, y, z] = last[i].d
    spin[0] += (b * z - c * y) / 6; spin[1] += (c * x - a * z) / 6; spin[2] += (a * y - b * x) / 6
  }
  const { p, n, who } = line.at(-1), added = []
  let at = p, d = line.at(-1).d
  for (let i = 0; i < more; i++) {
    const side = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]
    const go = [spin[1] * d[2] - spin[2] * d[1], spin[2] * d[0] - spin[0] * d[2], spin[0] * d[1] - spin[1] * d[0]]
    d = d.map((x, k) => x + .92 * go[k] + curl * STEP * (.7 * side[k] + .35 * n[k]) - (k === 1 ? .05 * STEP : 0))
    const l = hypot(...d)
    d = d.map(x => x / l)
    at = at.map((x, k) => x + STEP * d[k])
    added.push({ p: at, n, d, who, high: HIGH })
  }
  return [...line, ...added]
}
// 直的地方用不着那么多点，弯的地方多留几个。中间的点离直线不到半毫米就省掉。鬓角躺下时要在枕头上弯，多留些才弯得圆。
function* sparse(line) {
  const most = free(line.at(-1)) < 1 ? 2 : 6
  let kept = 0
  yield 0
  for (let i = 2; i < line.length; i++) {
    const { p: a, n: from } = line[kept], { p: b, n: to } = line[i], ab = b.map((x, k) => x - a[k]), l = hypot(...ab) || 1
    const strays = i - kept > most || from[0] * to[0] + from[1] * to[1] + from[2] * to[2] < .9 || line.slice(kept + 1, i).some(({ p }) => {
      const ap = p.map((x, k) => x - a[k]), t = (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l
      return hypot(...ap) ** 2 - t * t > .002 ** 2
    })
    if (strays) yield kept = i - 1
  }
  yield line.length - 1
}

const grouped = ({ material, skeleton, morphTargetInfluences, uuid }) => [material.uuid, skeleton.uuid, morphTargetInfluences && uuid].join()

/**
 * 在她头上长出一层薄发束，root 是她整个人。过了 comb.mjs 的 comb()、带好了骨头的头发外面都长，发辫是编紧的，不长。
 * 骨头怎么带、碰到枕头靠垫怎么让，都抄脚下那块头发的，所以要等头发上样样都记好了再长。材质一样、骨架一样的长在一块网格里，返回这些新的网格。
 * 每个顶点多记一样 wisp：第一个数是 1 到 2，从根到梢走了几成，第二个是这一片比旁边深还是浅，第三个是 -1 到 1，从这边到那边。
 * 底下被盖住的那一层，第一个数记 -1，第三个数是 0 到 1，不许往里收几成。没有盖薄发束的都是 0。怎么画见 strands.mjs。
 */
export function sprout(root) {
  const hair = [], worn = []
  root.traverse(mesh => {
    if (mesh.skeleton && mesh.geometry.attributes.strand && mesh.name !== '发辫') hair.push(mesh)
    // 发带压着头发，底下的薄发束要伏下去，不然会从发带里穿出来。
    if (/^(13|18)__/.test(mesh.name)) worn.push(mesh)
  })
  if (!hair.length) return []
  const field = gather(hair, worn), { up, home } = field, groups = new Map()
  for (const mesh of hair) {
    // 右边鬓角另有让开枕头的形变，自己长一块，好跟着变。
    const key = grouped(mesh)
    if (!groups.has(key)) groups.set(key, { mesh, rows: [], copied: Object.entries(mesh.geometry.attributes).filter(([name]) => !['position', 'normal', 'strand', 'postEven', 'postOdd', 'wisp', 'lockAt'].includes(name)) })
  }
  for (const layer of layers) {
    const roll = dice(layer.seed + 1)
    for (const strand of draw(field, layer, roll)) {
      const tone = roll(), wisp = layer.grow(strand, roll, tone)
      if (!wisp || wisp.line.length < 4) continue
      const line = extend(wisp.line, wisp.tail, wisp.curl), last = line.length - 1, seat = [3 * roll(), 3 * roll(), 3 * roll()], half = .5 * wisp.width(.4)
      const { rows } = groups.get(grouped(hair[home[2 * line[0].who]]))
      let first = true
      for (const i of sparse(line)) {
        const { p, n, d, who, high } = line[i], t = i / last, h = min(wisp.lift(t), high - PRESS), s = wisp.drift(t)
        // 伏到底下去的时候也收成尖的，再露出来不会是齐头的一刀。
        const w = .5 * wisp.width(t) * ease(1 + h / SINK)
        const side = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]
        rows.push({ first, p, n, d, who, t, w, h, s, side, tone, seat, half })
        first = false
      }
    }
  }
  // 底下那一层往里收。分好绺的边上不收，不然两绺中间会裂开一道，露出额头。梢头薄，也收不了那么多，前后两层会翻过来。
  for (const { geometry } of hair) {
    const { wisp, lockAt } = geometry.attributes
    for (let i = 0; i < wisp.count; i++) wisp.setXYZ(i, -1, 0, lockAt?.getX(i) ? 1 - (1 - lockAt.getZ(i) ** 4) * min(1, 8 * lockAt.getW(i)) : 0)
  }
  return [...groups.values()].filter(({ rows }) => rows.length).map(({ mesh, rows, copied }) => {
    const count = 2 * rows.length, list = wide => new Float32Array(wide * count), position = list(3), normal = list(3), strand = list(4), post = list(4), wisp = list(3), index = []
    const bends = (mesh.geometry.morphAttributes.position ?? []).map(from => ({ from, to: list(3) }))
    const extra = copied.map(([name, { array, itemSize, normalized }]) => [name, itemSize, normalized, new array.constructor(itemSize * count)])
    rows.forEach(({ first, p, n, d, who, t, w, h, s, side, tone, seat, half }, r) => {
      const { geometry: { attributes } } = hair[home[2 * who]], from = home[2 * who + 1]
      for (const u of [-1, 1]) {
        const v = 2 * r + (u > 0)
        // 朝向一多半听脚下那个顶点的，一绺一绺的沟才看得见，两边再各往外偏一点，薄薄一片也是鼓的。
        const face = n.map((x, k) => .35 * x + .65 * up[3 * who + k] + .45 * u * side[k]), l = hypot(...face)
        for (let k = 0; k < 3; k++) {
          position[3 * v + k] = p[k] + h * n[k] + (s + u * w) * side[k]
          normal[3 * v + k] = face[k] / l
          strand[4 * v + k] = d[k]
        }
        // 一片里的几根从根到梢一个深浅，越到尖上靠得越拢。
        post.set([seat[0] + u * half, seat[1] + .12 * t, seat[2], 1], 4 * v)
        wisp.set([1 + t, tone - .5, u], 3 * v)
        for (const { from: bend, to } of bends) to.set([bend.getX(from), bend.getY(from), bend.getZ(from)], 3 * v)
        for (const [name, wide, , to] of extra) for (let k = 0; k < wide; k++) to[wide * v + k] = attributes[name].array[wide * from + k]
      }
      if (!first) index.push(2 * r - 2, 2 * r - 1, 2 * r, 2 * r - 1, 2 * r + 1, 2 * r)
    })
    const geometry = new BufferGeometry(), posts = new BufferAttribute(post, 4)
    const made = { position: [position, 3], normal: [normal, 3], strand: [strand, 4], wisp: [wisp, 3] }
    for (const [name, [array, wide]] of Object.entries(made)) geometry.setAttribute(name, new BufferAttribute(array, wide))
    geometry.setAttribute('postEven', posts)
    geometry.setAttribute('postOdd', posts)
    for (const [name, wide, normalized, array] of extra) geometry.setAttribute(name, new BufferAttribute(array, wide, normalized))
    geometry.setIndex(index)
    if (bends.length) {
      geometry.morphTargetsRelative = true
      geometry.morphAttributes.position = bends.map(({ to }) => new BufferAttribute(to, 3))
    }
    const layer = new SkinnedMesh(geometry, mesh.material)
    if (bends.length) layer.morphTargetInfluences = mesh.morphTargetInfluences
    layer.name = '薄发束'
    layer.frustumCulled = false
    layer.receiveShadow = true
    layer.renderOrder = mesh.renderOrder
    // 贴着头发长的，影子和点选都有底下那一块，这十来万个点不用再算一遍。
    layer.boundingSphere = new Sphere()
    layer.raycast = layer.computeBoundingSphere = () => {}
    mesh.parent.add(layer)
    layer.bind(mesh.skeleton, mesh.bindMatrix)
    return layer
  })
}
