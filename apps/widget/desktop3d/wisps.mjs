// 头发面上的一层薄发束。头发原来是光滑的一整块，边齐、梢厚，再怎么打光都像塑料片。
// 这里顺着 comb.mjs 量好的走向，从发根往发梢描出一条条线，每条线长成一片又细又薄的小绺，盖在原来那一块外面，梢头散开，再飘几根碎发。
// 每一片的骨头和颜色都抄脚下那个顶点的，头发怎么动它就怎么动。桌面挂件和灯塔画室用同一份，换了发型会自己重新长。
import { BufferAttribute, BufferGeometry, SkinnedMesh, Sphere } from '../spike3d/vendor/three.module.js'
import { buried, cloud, ease, gather, HIGH, lifted, outward, unit } from './hairmap.mjs'

const { abs, floor, hypot, imul, max, min, PI, round, sin, sqrt } = Math
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x]
// 固定的随机数，每次长出来的都一样。
const dice = seed => () => {
  let t = imul((seed = seed + 0x6d2b79f5 | 0) ^ seed >>> 15, 1 | seed)
  t = t + imul(t ^ t >>> 7, 61 | t) ^ t
  return ((t ^ t >>> 14) >>> 0) / 2 ** 32
}

// 都是模型的单位，一格二十厘米。描线时一步走多远。
const STEP = .05
// 底下那一层往里收多少，和 strands.mjs 里的一样。上头压着东西时，薄发束要比它再低多少才不会冒出来。
const SINK = .014, PRESS = .034

// 从顶点 v 出发，顺着发丝一步步走，side 是 1 往发梢，是 -1 往发根，最多走 most 步。
// 每一步记下在哪、朝哪、往发梢是哪边、脚下是哪个顶点。done 说是不是真的走到了头，前面再没有头发。
function walk({ at, up, way, own, felt, feel, touch }, v, side, most) {
  const line = [], { at: here, up: face, way: go } = felt
  let x = at[3 * v], y = at[3 * v + 1], z = at[3 * v + 2], nx = up[3 * v], ny = up[3 * v + 1], nz = up[3 * v + 2], dx = side * way[3 * v], dy = side * way[3 * v + 1], dz = side * way[3 * v + 2]
  while (line.length < most) {
    if (!feel(x, y, z, nx, ny, nz, own[v])) return { line, done: true }
    if (felt.agree < .35 || line.length && side * (go[0] * dx + go[1] * dy + go[2] * dz) < .55) return { line, done: !touch(x + .12 * dx, y + .12 * dy, z + .12 * dz, .06) }
    if (line.length && felt.gap > .055) return { line, done: true }
    nx = face[0]; ny = face[1]; nz = face[2]
    // 贴回面上，方向也拧到贴着面。
    const off = (x - here[0]) * nx + (y - here[1]) * ny + (z - here[2]) * nz
    x -= off * nx; y -= off * ny; z -= off * nz
    dx = .4 * dx + .6 * side * go[0]; dy = .4 * dy + .6 * side * go[1]; dz = .4 * dz + .6 * side * go[2]
    const lean = dx * nx + dy * ny + dz * nz
    dx -= lean * nx; dy -= lean * ny; dz -= lean * nz
    const l = sqrt(dx * dx + dy * dy + dz * dz) || 1
    dx /= l; dy /= l; dz /= l
    line.push({ p: [x, y, z], n: [nx, ny, nz], d: [side * dx, side * dy, side * dz], who: felt.who })
    x += STEP * dx; y += STEP * dy; z += STEP * dz
  }
  return { line, done: false }
}
// 穿过顶点 v 的那一整根，从发根到发梢。每一步记下头顶上还有多高，前后抹匀，伏下去、再起来都是慢慢的。两头整段压在别的头发底下的不要。
function whole(field, v) {
  const up = walk(field, v, -1, 160).line.reverse(), down = walk(field, v, 1, 160), line = [...up.slice(0, -1), ...down.line], end = line.length - 1
  const high = line.map(({ p, n }) => field.room(p, n, field.own[v]))
  const low = high.map((_, i) => { let least = HIGH; for (let k = max(0, i - 2); k <= min(end, i + 2); k++) least = min(least, high[k]); return least })
  line.forEach((spot, i) => { spot.high = 0; for (let k = -2; k <= 2; k++) spot.high += .2 * low[min(end, max(0, i + k))] })
  const out = ({ high }) => high > PRESS - SINK, last = line.findLastIndex(out)
  return { line: line.slice(max(0, line.findIndex(out)), last + 1), done: down.done && last === end }
}

// 刘海和鬓角的梢都落在脸前面，呆毛的在头顶上。这几处的尖由原来那一块定，薄发束到尖以前就收住，伸出去会交叉成一团。
const tight = ({ p: [, y, z] }) => z > .42 && y > .35 && y < 1.9 || y > 2.9
// 鬓角垂在胸前的那一截，躺下时搭在枕头上，梢头伸得短些才不乱。
const free = ({ p: [, y, z] }) => z > .3 && y > -.4 ? .45 : 1
const crown = 2.35
// 越到梢越细，最后一下子收住。收得太早，半截都不到一个像素宽，远看是一串断断续续的点。
const sharp = x => 1 - max(0, x) ** 2.2

// 长一片要知道：沿着哪条线，梢头伸出去多长、往哪边卷，走到 t 成（0 是根，1 是梢）时有多宽、离面多高、往旁边偏多少。
// tone 是这一片的深浅，从 0 到 1。浅的离面高，深的压在底下，挨着的几片才分得出上下，不会你中有我、断成一块块鳞片。
const layers = [
  // 盖在面上的薄绺，长短不齐，尖才散得开。根上也从零慢慢变宽，齐着冒出来就像鳞片。头顶上的挤在一起，宽得快一点。
  {
    seed: 11, gap: .046,
    grow({ line }, roll, tone) {
      const close = tight(line.at(-1)), top = line[0].p[1] > crown, wide = .016 + .024 * roll(), sit = .002 + .014 * tone, rise = (close ? .008 : .030) * tone
      const sway = .02 * (roll() - .5), waves = 2 * PI * (.6 + 1.2 * roll()), phase = 2 * PI * roll(), keep = close ? .78 + .22 * roll() : .74 + .26 * roll(), full = !close && keep > .9
      return {
        line: full ? line : line.slice(0, max(6, round(keep * line.length))), tail: full ? free(line.at(-1)) * (.02 + .09 * roll()) : 0, curl: roll() - .5,
        width: t => wide * ease(t / (top ? .12 : .30)) * sharp((t - .35) / .65),
        lift: t => (sit + .004) * ease(t / .2) - .004 + rise * ease(t) * (full ? 1 : 1 - ease((t - .7) / .3)),
        drift: t => sway * sin(waves * t + phase) * ease(3 * t),
      }
    },
  },
  // 散开的发梢，只在梢头那一截，顺着原来的卷再伸出去一点。
  {
    seed: 23, gap: .055, tips: true,
    grow({ line }, roll) {
      const close = tight(line.at(-1)), wide = (close ? .6 : 1) * (.012 + .020 * roll()), sit = .012 * roll() - .004, rise = (close ? .006 : .03) * roll(), sway = (close ? .008 : .03) * (roll() - .5), phase = 2 * PI * roll()
      if (close && roll() > .25) return
      return {
        line: line.slice(-12 - floor(12 * roll())), tail: (close ? .22 : free(line.at(-1))) * (.03 + .17 * roll() ** 1.6), curl: (close ? .2 : 1.2) * (roll() - .5),
        width: t => wide * ease(t / .3) * sharp((t - .3) / .7), lift: t => sit + rise * ease(t), drift: t => sway * ease(t) * sin(2.4 * t + phase),
      }
    },
  },
  // 碎发，少而长，离开面一点。
  {
    seed: 37, gap: .09, most: 600,
    grow({ line }, roll) {
      const close = tight(line.at(-1)), from = floor(.45 * roll() * line.length), long = max(10, floor((.5 + .5 * roll()) * (close ? .85 : 1) * (line.length - from)))
      const wide = (close ? 1 : 1.4) * (.013 + .006 * roll()), rise = (close ? .3 : 1) * (.02 + .13 * roll() ** 1.6), sway = (close ? .4 : 1) * .07 * (roll() - .5), waves = 2 * PI * (.3 + .7 * roll()), phase = 2 * PI * roll()
      return {
        loose: !close, line: line.slice(from, from + long), tail: close ? 0 : free(line.at(-1)) * (.05 + .2 * roll()), curl: 1.4 * (roll() - .5),
        width: t => wide * ease(t / .1 + .2) * sharp((t - .4) / .6), lift: t => .004 + rise * ease(1.1 * t), drift: t => sway * ease(t) * sin(waves * t + phase),
      }
    },
  },
  // 从半路翘出来的短碎发，拱出去再弯回来一点，轮廓外面才看得见几根。一直往外伸就像扎着几根草。脸前面的不要。
  {
    seed: 53, gap: .12, most: 420,
    grow({ line }, roll) {
      const from = floor((.15 + .55 * roll()) * line.length), long = 14 + floor(16 * roll()), wide = .018 + .008 * roll(), rise = STEP * long * (.07 + .11 * roll()), sway = .10 * (roll() - .5), curl = 5 * (roll() - .5)
      if (tight(line.at(-1)) || free(line.at(-1)) < 1) return
      return {
        loose: true, line: line.slice(from, from + long), tail: .03 + .09 * roll(), curl,
        width: t => wide * ease(t / .1 + .2) * sharp((t - .3) / .7), lift: t => .004 + rise * ease(t / .55) * (1 - .55 * ease((t - .5) / .5)), drift: t => sway * t * t,
      }
    },
  },
]

// 描线。随便挑一处，附近还没有线经过就描一根，直到整头都盖满。
function* draw(field, { seed, gap, most = Infinity, tips }) {
  const { count, at, up, own, seen, room } = field, three = (list, v) => [list[3 * v], list[3 * v + 1], list[3 * v + 2]]
  // 一绺归一绺算，叠在上面的那一绺也要盖满。
  const taken = new Map(), spot = ([x, y, z]) => ((floor(x / gap) + 512) * 1024 + floor(y / gap) + 512) * 1024 + floor(z / gap) + 512
  const order = Int32Array.from({ length: count }, (_, i) => i), shuffle = dice(seed)
  for (let i = count - 1; i > 0; i--) { const j = floor(shuffle() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  for (const v of order) {
    if (!most) return
    const p = three(at, v), lock = own[v]
    // 后脑勺里头也有断开的地方，那不是发梢。
    if (lock < 0 || tips && !(p[1] < .95 || p[2] > .55 || p[1] > crown) || taken.get(lock)?.has(spot(p))) continue
    if (room(p, three(up, v), lock) < PRESS || !seen(v) || tips && !walk(field, v, 1, 8).done) continue
    const strand = whole(field, v)
    if (strand.line.length < 14) continue
    if (!taken.has(lock)) taken.set(lock, new Set())
    for (const { p } of strand.line) taken.get(lock).add(spot(p))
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
// 离开面的几根不跟着面上的坑坑洼洼走，前后抹匀，一律朝外翘，弯得才顺。照那一处的朝向翘，绕过一绺的边时会折出一个角。
const calm = line => line.map((spot, i) => {
  const beside = line.slice(max(0, i - 4), i + 5), mean = key => [0, 1, 2].map(k => beside.reduce((sum, near) => sum + near[key][k] / beside.length, 0)), p = mean('p')
  return { ...spot, p, n: outward(p), d: unit(mean('d')) }
})
// 直的地方用不着那么多点，弯的地方多留几个。中间的点离直线不到半毫米就省掉。碎发自己要拱起来，鬓角躺下时要在枕头上弯，多留些才弯得圆。
function* sparse(line, loose) {
  const most = loose ? 1 : free(line.at(-1)) < 1 ? 2 : 6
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

// 底下那一块，长好以后跟着改。分好绺的边上不往里收，不然两绺中间会裂开一道，露出额头。梢头薄，也收不了那么多，前后两层会翻过来。
// 分好绺的，梢上那一截收窄，剩下的由薄发束一根根散着。鬓角的梢盖着脸的边，不收，收了会露出毛边。
function settle({ attributes: { position, wisp, lockAt } }, depth, raise) {
  const middle = new Map(), row = (i, down = lockAt.getY(i)) => 4096 * lockAt.getX(i) + round(4095 * down)
  for (let i = 0; lockAt && i < wisp.count; i++) if (lockAt.getX(i)) {
    const at = middle.get(row(i)) ?? middle.set(row(i), [0, 0, 0, 0]).get(row(i))
    at[0] += position.getX(i); at[1] += position.getY(i); at[2] += position.getZ(i); at[3]++
  }
  for (let i = 0; i < wisp.count; i++) {
    let p = [position.getX(i), position.getY(i), position.getZ(i)], keep = 0
    const deep = depth(p)
    if (lockAt?.getX(i)) {
      const at = middle.get(row(i)), end = middle.get(row(i, 1)), thin = .62 * ease((end[1] / end[3] - .78) / .2) * ease((lockAt.getY(i) - .42) / .5)
      keep = 1 - (1 - lockAt.getZ(i) ** 4) * min(1, 8 * lockAt.getW(i))
      p = p.map((x, k) => x + thin * (at[k] / at[3] - x))
    }
    wisp.setXYZW(i, -1, 0, keep, deep)
    position.setXYZ(i, ...raise(p))
  }
  position.needsUpdate = true
}

const grouped = ({ material, skeleton, morphTargetInfluences, uuid }) => [material.uuid, skeleton.uuid, morphTargetInfluences && uuid].join()

/**
 * 在她头上长出一层薄发束，root 是她整个人。过了 comb.mjs 的 comb()、带好了骨头的头发外面都长，发辫是编紧的，不长。
 * 骨头怎么带、碰到枕头靠垫怎么让，都抄脚下那块头发的，所以要等头发上样样都记好了再长。材质一样、骨架一样的长在一块网格里，返回这些新的网格。
 * 底下那一块跟着改：整头往外蓬一点，分好绺的梢上收窄，尖由薄发束一根根散开。
 * 每个顶点多记一样 wisp，怎么画见 strands.mjs：
 * - 薄发束上，依次是从根到梢走了几成（1 到 2）、这一片比旁边浅还是深（-.5 到 .5）、从这边到那边（-1 到 1）、藏得多深（0 是最外面，1 是最里头）；
 * - 底下被盖住的那一块，第一个数是 -1，第三个数是不许往里收几成（0 到 1），第四个一样是藏得多深；
 * - 没有盖薄发束的都是 0。
 */
export function sprout(root) {
  const hair = [], worn = [], tied = []
  root.traverse(mesh => {
    if (mesh.skeleton && mesh.geometry.attributes.strand && mesh.name !== '发辫') hair.push(mesh)
    // 发带压着头发，底下的薄发束要伏下去，不然会从发带里穿出来。桌面上几块布并成了一块，名字也连在一起。
    if (/(^|、)(13|18)__/.test(mesh.name)) worn.push(mesh)
    if (/^发辫|蝴蝶结|鳍耳/.test(mesh.name)) tied.push(mesh)
  })
  if (!hair.length) return []
  const field = gather(hair, worn), { up, home } = field, held = cloud([...worn, ...tied], 3), depth = buried(cloud(hair, 1)), raise = lifted(held), groups = new Map()
  // 压在别的头发底下的、落在一绺边上的，也算藏得深，一绺和一绺才分得开。
  const beneath = ({ p, high, who }) => {
    const { lockAt } = hair[home[2 * who]].geometry.attributes, i = home[2 * who + 1], rim = lockAt?.getX(i) ? abs(lockAt.getZ(i)) ** 3 : 0
    return min(1, depth(p) + .5 * (1 - (max(PRESS, high) - PRESS) / (HIGH - PRESS)) + .35 * rim)
  }
  for (const mesh of hair) {
    // 右边鬓角另有让开枕头的形变，自己长一块，好跟着变。
    const key = grouped(mesh)
    if (!groups.has(key)) groups.set(key, { mesh, rows: [], copied: Object.entries(mesh.geometry.attributes).filter(([name]) => !['position', 'normal', 'strand', 'postEven', 'postOdd', 'wisp', 'lockAt'].includes(name)) })
  }
  for (const layer of layers) {
    const roll = dice(layer.seed + 1)
    for (const strand of draw(field, layer)) {
      const tone = roll(), wisp = layer.grow(strand, roll, tone)
      if (!wisp || wisp.line.length < 4) continue
      const { loose } = wisp, grown = extend(wisp.line, wisp.tail, wisp.curl), seat = [3 * roll(), 3 * roll(), 3 * roll()], half = .5 * wisp.width(.4)
      // 碎发只从上头什么也没有的地方翘出来。发带、辫子跟前和鳍耳前面不要，横在上面像划了一道。
      if (loose && grown.some(({ p, n, high }) => high < .07 || dot(n, outward(p)) < .2 || held(...p) > .03 || p[1] > 1.1 && p[2] > -.3)) continue
      const line = loose ? calm(grown) : grown, last = line.length - 1, { rows } = groups.get(grouped(hair[home[2 * line[0].who]]))
      let first = true
      for (const i of sparse(line, loose)) {
        const spot = line[i], { p, n, d, who, high } = spot, t = i / last, h = loose ? wisp.lift(t) : min(wisp.lift(t), high - PRESS), flat = cross(d, n)
        // 伏到底下去的时候也收成尖的，再露出来不会是齐头的一刀。
        const w = .5 * wisp.width(t) * ease(1 + h / SINK)
        // 离开面的几根斜着放，不管从哪边看都有宽窄，轮廓外面的才不会断成一串点。
        const side = loose ? unit(flat.map((x, k) => x + n[k])) : flat
        rows.push({ first, p: raise(p), n, d, who, t, w, h, s: wisp.drift(t), side, tone, seat, half, deep: beneath(spot) })
        first = false
      }
    }
  }
  for (const { geometry } of hair) settle(geometry, depth, raise)
  return [...groups.values()].filter(({ rows }) => rows.length).map(({ mesh, rows, copied }) => {
    const count = 2 * rows.length, list = wide => new Float32Array(wide * count), position = list(3), normal = list(3), strand = list(4), post = list(4), wisp = list(4), index = []
    const put = (to, v, a, b, c, d) => { to[4 * v] = a; to[4 * v + 1] = b; to[4 * v + 2] = c; to[4 * v + 3] = d }
    const bends = (mesh.geometry.morphAttributes.position ?? []).map(from => ({ from, to: list(3) }))
    const extra = copied.map(([name, { array, itemSize, normalized }]) => [name, itemSize, normalized, new array.constructor(itemSize * count)])
    rows.forEach(({ first, p, n, d, who, t, w, h, s, side, tone, seat, half, deep }, r) => {
      const { geometry: { attributes } } = hair[home[2 * who]], from = home[2 * who + 1]
      for (const u of [-1, 1]) {
        const v = 2 * r + (u > 0)
        // 朝向一多半听脚下那个顶点的，一绺一绺的沟才看得见，两边再各往外偏一点，薄薄一片也是鼓的。
        const face = unit([.35 * n[0] + .65 * up[3 * who] + .45 * u * side[0], .35 * n[1] + .65 * up[3 * who + 1] + .45 * u * side[1], .35 * n[2] + .65 * up[3 * who + 2] + .45 * u * side[2]])
        for (let k = 0; k < 3; k++) {
          position[3 * v + k] = p[k] + h * n[k] + (s + u * w) * side[k]
          normal[3 * v + k] = face[k]
        }
        put(strand, v, d[0], d[1], d[2], 0)
        // 一片里的几根从根到梢一个深浅，越到尖上靠得越拢。
        put(post, v, seat[0] + u * half, seat[1] + .12 * t, seat[2], 1)
        put(wisp, v, 1 + t, tone - .5, u, deep)
        for (const { from: bend, to } of bends) { to[3 * v] = bend.getX(from); to[3 * v + 1] = bend.getY(from); to[3 * v + 2] = bend.getZ(from) }
        for (const [name, wide, , to] of extra) for (let k = 0; k < wide; k++) to[wide * v + k] = attributes[name].array[wide * from + k]
      }
      if (!first) index.push(2 * r - 2, 2 * r - 1, 2 * r, 2 * r - 1, 2 * r + 1, 2 * r)
    })
    const geometry = new BufferGeometry(), posts = new BufferAttribute(post, 4)
    const made = { position: [position, 3], normal: [normal, 3], strand: [strand, 4], wisp: [wisp, 4] }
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
    // 贴着头发长的，影子和点选都有底下那一块，这二十来万个点不用再算一遍。
    layer.boundingSphere = new Sphere()
    layer.raycast = layer.computeBoundingSphere = () => {}
    mesh.parent.add(layer)
    layer.bind(mesh.skeleton, mesh.bindMatrix)
    return layer
  })
}
