// 头发往外蓬一点，再记下哪里藏在里头。头发原来贴着头皮扣成一整块，像塑料帽子，里外几层也分不开。
// 桌面挂件和灯塔画室用同一份，换了发型会自己重新算。
import { FRINGE, TEMPLE, lining } from './haircut.mjs'

const { floor, hypot, max, min } = Math
const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x) }
const unit = p => { const l = hypot(...p) || 1; return p.map(x => x / l) }

// 都是模型的单位，一格二十厘米。
const CELL = .06
/** 把几块网格的顶点铺进一格格的方块里，抹匀 again 遍，随便问哪一处都答得出那里有多满，0 到 1。不用一个个顶点去找。 */
function cloud(meshes, again) {
  const spots = meshes.map(({ geometry }) => geometry.attributes.position), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], edge = again + 1
  const each = put => { for (const list of spots) for (let i = 0; i < list.count; i++) put(list.getX(i), list.getY(i), list.getZ(i)) }
  each((...p) => p.forEach((x, k) => { low[k] = min(low[k], x); high[k] = max(high[k], x) }))
  if (low[0] > high[0]) return () => 0
  const [x0, y0, z0] = low.map(x => x - edge * CELL), [w, h, d] = high.map((x, k) => floor((x - low[k]) / CELL) + 2 * edge + 2), up = w * h
  let full = new Float32Array(up * d)
  each((x, y, z) => { full[floor((x - x0) / CELL) + floor((y - y0) / CELL) * w + floor((z - z0) / CELL) * up] = 1 })
  // 四周空着的那几格够抹开了，最外面的总是 0。
  for (let n = 0; n < again; n++) for (const step of [1, w, up]) {
    const was = full
    full = new Float32Array(was.length)
    for (let i = step; i < was.length - step; i++) full[i] = .5 * was[i] + .25 * (was[i - step] + was[i + step])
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
// 藏得多深：从这一处往外、往斜上方看，前面挡着的头发越多越深，0 是最外面，1 是最里头。照网格自己的朝向看，挨着的几点差得太多，会看出一块块三角。
const GAZE = [[.15, .48], [.24, .48], [.35, .40], [.50, .24]]
const buried = (packed, [x, y, z], [a, b, c]) => {
  const [e, f, g] = unit([a, b + 1, c])
  return min(1, GAZE.reduce((sum, [far, share]) => sum + share * (packed(x + far * a, y + far * b, z + far * c) + packed(x + far * e, y + far * f, z + far * g)), 0))
}
// 蓬起来多少：整头往外鼓一点，头顶、两侧和后脑勺都不贴着头皮。刘海的梢和搭在肩上往下的不动，
// 挨着脖子的那几层也不动，不然躺下、低头时会从脖子前面戳出来。
const puff = ([, y, z], from) => {
  const front = ease((z - .55) / .45) * (1 - ease((y - 1.45) / .8))
  return .10 * ease((y - .25) / .6) * (1 - front) * (1 - ease((y - 2.2) / .6)) * ease((hypot(...from) - .4) / .4)
}

// 名字对得上的是第几绺，数法和 tresses.mjs 一样。
const numbers = fits => new Set([FRINGE, TEMPLE, TEMPLE].flatMap(Object.keys).flatMap((name, i) => fits(name) ? i + 1 : []))
// 垫底的几片藏得最深，可是前面的头发一晃开就露出来，画得太暗，眼角边上会像破了个洞。
const UNDER = numbers(name => lining({ name }))
// 耳后的两绺，还有从那底下长出来的耳下二，贴着耳根，垂下来的那一截不蓬。躺下以前她两手伸到脖子后面拢头发，都从它们边上擦过去，蓬起来指尖就插进去了。
// 发根那一截照样蓬。不然比前面的几绺矮下去，头一转，中间就漏出发带的白。
const BEHIND = numbers(name => /^耳后|^耳下二$/.test(name))

/** root 是她整个人，头发要先过 comb.mjs 的 comb()，带好骨头。每个顶点往外挪一点，deep 记下它藏得多深。发辫是编紧的，不动。 */
export function fluff(root) {
  const hair = [], worn = [], fins = []
  root.traverse(mesh => {
    if (mesh.skeleton && mesh.geometry.attributes.deep && mesh.name !== '发辫') hair.push(mesh)
    // 桌面上几块布并成了一块，名字也连在一起。
    // 耳根上那两只蝴蝶结是别在头箍上的，没有勒着头发，和鳍耳一样算。
    if (/鳍耳|耳蝴蝶结/.test(mesh.name)) fins.push(mesh)
    else if (/(^|、)(13|18)__|^发辫|蝴蝶结/.test(mesh.name)) worn.push(mesh)
  })
  // 发带、发辫、蝴蝶结勒在头发上，离它还有一截就慢慢伏下去，伏得急了，边上会裂开一道缝，露出底下的白布。鳍耳是从旁边伸出来的，碰着它的才不动。
  const packed = cloud(hair, 1), tied = cloud(worn, 12), beside = cloud(fins, 4)
  for (const { geometry: { attributes: { position, deep, lockAt } } } of hair) {
    for (let i = 0; i < position.count; i++) {
      const p = [position.getX(i), position.getY(i), position.getZ(i)], from = centred(p), way = unit(from), near = tied(...p), lock = lockAt.getX(i)
      // 挨着发带的那几绺，两边往里掖一点，绺和绺中间才不漏出发带的白。两侧接长的那一截发带贴得近，再多掖一点。
      // 耳后几绺朝前的那条边也多掖一点，不然她仰头伸懒腰时，从那条边和脸旁边的头发中间，看得见发带的头。
      const across = lockAt.getZ(i), deeper = .1 * ease((2.1 - p[1]) / .25) * ease((p[1] - 1.3) / .2)
      const tuck = lock && ((BEHIND.has(lock) && across * p[0] < 0 ? .12 : .1) + deeper) * across ** 4 * ease(12 * near)
      const rise = BEHIND.has(lock) ? ease((p[1] - 1.3) / .4) : 1
      const out = rise * puff(p, from) * (1 - ease(3 * max(near, beside(...p)))) - tuck
      deep.setX(i, min(UNDER.has(lock) ? .35 : 1, buried(packed, p, way)))
      position.setXYZ(i, ...p.map((x, k) => x + out * way[k]))
    }
    position.needsUpdate = true
  }
}
