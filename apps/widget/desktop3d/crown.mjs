// 头是圆的。头发和脸离头多远、往哪边让，都按这里的走法量：眼睛以上照球面，往下照圆柱，垂到脖子以下的往四周让，不往下。
// 用模型里的坐标，铺发片（tresses.mjs）和让头发动（dangle.mjs）共用。
import { Vector3 } from '../spike3d/vendor/three.module.js'

const { acos, atan2, floor, hypot, max, min, PI } = Math
export const inside = new Vector3(0, 1.05, -.32)
const AROUND = 96, ABOVE = 32, DOWN = 72, CELLS = AROUND * DOWN, FINE = .04, SLOPE = .03

/** 绕着头转了多少弧度，从正面算起，往她左边为正。 */
export const bearing = ({ x, z }) => atan2(x - inside.x, z - inside.z)
/** 离正中多远。 */
export const reach = ({ x, y, z }) => hypot(x - inside.x, max(0, y - inside.y), z - inside.z)
/** 往外挪 d。 */
export function lift(v, d) {
  const l = reach(v), k = (l + d) / l
  v.sub(inside)
  if (v.y > 0) v.multiplyScalar(k)
  else { v.x *= k; v.z *= k }
  return v.add(inside)
}
// 绕着头转到第几格，从头顶往下数到第几格。l 是离正中多远。
const round = v => (bearing(v) / PI + 1) / 2 * AROUND
const down = (v, l) => {
  const y = v.y - inside.y
  return y > 0 ? acos(y / l) / PI * 2 * ABOVE : min(DOWN - 1, ABOVE - y / FINE)
}

/** 展平的一张图：从头里面往四面八方量，每一格里这几块网格上最靠外的点有多远，建模姿势里的位置。没有点的格子是 0。 */
export function plot(meshes, far = new Float32Array(CELLS)) {
  const v = new Vector3()
  for (const { geometry: { attributes: { position } } } of meshes) for (let i = 0; i < position.count; i++) {
    const l = reach(v.fromBufferAttribute(position, i)), k = floor(down(v, l)) * AROUND + floor(round(v)) % AROUND
    if (l > far[k]) far[k] = l
  }
  return far
}

// 每一格左右、上下挨着的是第几格。左右绕成一圈，最上和最下一排外面没有了，就算它自己。
const every = Uint16Array.from({ length: CELLS }, (_, k) => k)
const west = every.map(k => k % AROUND ? k - 1 : k + AROUND - 1), east = every.map(k => (k + 1) % AROUND ? k + 1 : k + 1 - AROUND)
const north = every.map(k => k < AROUND ? k : k - AROUND), south = every.map(k => k < CELLS - AROUND ? k + AROUND : k)

/**
 * 一层壳，照 plot 的一张图来。中间没有点的小洞照四周补上，要三面有数才补。
 * beyond 是从边上再往外接几格，一格比一格低 SLOPE，像圆过去的脑袋，头发从边上滑过来才不会忽然顶一下。soft 是再抹平几遍。
 * even 是接出来的那一截先匀几遍。额头和脸颊两头接过来的高低不一样，不匀开就在耳朵后面碰出一道台阶，头发荡过去会一下顶出老远。
 * 返回的函数给出 v 比壳高出多少，没有壳的方向是无穷远。
 */
export function shell(map, { beyond = 0, even = 0, soft = 0 } = {}) {
  const far = map.slice(), next = new Float32Array(CELLS)
  // list 里还没有数的那几格。
  const bare = list => {
    const left = new Uint16Array(list.length)
    let n = 0
    for (let i = 0; i < list.length; i++) if (!far[list[i]]) left[n++] = list[i]
    return left.subarray(0, n)
  }
  // 照四面有数的那几格的平均改 list 里的每一格，全算好再一起换上。
  const pass = (list, change) => {
    for (let i = 0; i < list.length; i++) {
      const k = list[i], w = far[west[k]], e = far[east[k]], n = far[north[k]], s = far[south[k]]
      const sides = (w ? 1 : 0) + (e ? 1 : 0) + (n ? 1 : 0) + (s ? 1 : 0)
      next[i] = sides ? change(far[k], (w + e + n + s) / sides, sides) : far[k]
    }
    for (let i = 0; i < list.length; i++) far[list[i]] = next[i]
  }
  for (let again = 0; again < 2; again++) pass(bare(every), (l, mean, sides) => sides > 2 ? mean : 0)
  // 有数的格子不动，只往外接、只匀接出来的。
  const added = bare(every)
  for (let again = 0, list = added; again < beyond && list.length; again++, list = bare(list)) pass(list, (l, mean) => mean - SLOPE)
  for (let again = 0; again < even; again++) pass(added, (l, mean) => mean)
  for (let again = 0; again < soft; again++) pass(every, (l, mean) => l && (l + mean) / 2)
  const at = (a, d) => far[max(0, min(DOWN - 1, d)) * AROUND + (a + AROUND) % AROUND]
  return v => {
    const l = reach(v), a = round(v) - .5, d = down(v, l) - .5, i = floor(a), j = floor(d), u = a - i, w = d - j
    let sum = 0, total = 0
    // 四周的四格，挨得近的算得重。每一帧要问上千回，不建新数组。
    for (let k = 0; k < 4; k++) {
      const there = at(i + k % 2, j + (k >> 1)), part = (k % 2 ? u : 1 - u) * (k > 1 ? w : 1 - w)
      if (there) { sum += part * there; total += part }
    }
    return total > .3 ? l - sum / total : Infinity
  }
}

/** 四面八方都接上。她的脑袋是空的，耳朵后面、后脑和脖子两边没有皮肤，头发荡到那里也要量得出离头多远。 */
export const WHOLE = { beyond: 72, even: 60 }
/**
 * 脸和头的表面。先量好脸，要哪一层再给哪一层，lashes 为真时连眼珠、睫毛一起算。
 * face 是皮肤里最靠外的那一层，beyond 是往外多接几格。head 是四面八方都接上的。
 */
export function surfaces(root) {
  const skin = [], eyes = []
  root.traverse(o => {
    if (!o.isSkinnedMesh) return
    if (/^09__/.test(o.name)) skin.push(o)
    else if (/^3[67]__|^睫|^眼|^外眼角|^[上下]眼睑/.test(o.name)) eyes.push(o)
  })
  const bare = plot(skin), all = plot(eyes, bare.slice())
  return {
    face: (lashes, beyond) => shell(lashes ? all : bare, { beyond, soft: 3 }),
    head: lashes => shell(lashes ? all : bare, { ...WHOLE, soft: 3 }),
  }
}
export const faceShell = (root, lashes, beyond) => surfaces(root).face(lashes, beyond)
export const headShell = (root, lashes) => surfaces(root).head(lashes)
