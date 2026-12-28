// 头是圆的。头发和脸离头多远、往哪边让，都按这里的走法量：眼睛以上照球面，往下照圆柱，垂到脖子以下的往四周让，不往下。
// 用模型里的坐标，铺发片（tresses.mjs）和让头发动（dangle.mjs）共用。
import { Vector3 } from '../spike3d/vendor/three.module.js'

const { acos, atan2, floor, hypot, max, min, PI } = Math
export const inside = new Vector3(0, 1.05, -.32)
const AROUND = 96, ABOVE = 32, DOWN = 72, FINE = .04, SLOPE = .03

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
// 绕着头转到第几格，从头顶往下数到第几格。
const cell = (v, l) => {
  const y = v.y - inside.y
  return [(bearing(v) / PI + 1) / 2 * AROUND, y > 0 ? acos(y / l) / PI * 2 * ABOVE : min(DOWN - 1, ABOVE - y / FINE)]
}

/**
 * 一层壳。从头里面往四面八方量，spots 里最靠外的有多远。中间没有点的小洞照四周补上，要三面有数才补。
 * beyond 是从边上再往外接几格，一格比一格低 SLOPE，像圆过去的脑袋，头发从边上滑过来才不会忽然顶一下。soft 是再抹平几遍。
 * even 是接出来的那一截先匀几遍。额头和脸颊两头接过来的高低不一样，不匀开就在耳朵后面碰出一道台阶，头发荡过去会一下顶出老远。
 * 返回的函数给出 v 比壳高出多少，没有壳的方向是无穷远。
 */
export function shell(spots, { beyond = 0, even = 0, soft = 0 } = {}) {
  let far = new Float32Array(AROUND * DOWN)
  for (const v of spots) {
    const l = reach(v), [a, d] = cell(v, l), k = floor(d) * AROUND + floor(a) % AROUND
    far[k] = max(far[k], l)
  }
  const at = (a, d) => far[max(0, min(DOWN - 1, d)) * AROUND + (a + AROUND) % AROUND]
  const pass = change => {
    const next = new Float32Array(far.length)
    for (let d = 0, k = 0; d < DOWN; d++) for (let a = 0; a < AROUND; a++, k++) {
      let sum = 0, sides = 0
      for (const l of [at(a - 1, d), at(a + 1, d), at(a, d - 1), at(a, d + 1)]) if (l) { sum += l; sides++ }
      next[k] = sides ? change(far[k], sum / sides, sides, k) : far[k]
    }
    far = next
  }
  for (let again = 0; again < 2; again++) pass((l, mean, sides) => l || (sides > 2 ? mean : 0))
  const own = far
  for (let again = 0; again < beyond; again++) pass((l, mean) => l || mean - SLOPE)
  for (let again = 0; again < even; again++) pass((l, mean, sides, k) => own[k] || mean)
  for (let again = 0; again < soft; again++) pass((l, mean) => l && (l + mean) / 2)
  return v => {
    const l = reach(v), [a, d] = cell(v, l), i = floor(a - .5), j = floor(d - .5), u = a - .5 - i, w = d - .5 - j
    let sum = 0, total = 0
    // 四周的四格，挨得近的算得重。每一帧要问上千回，不建新数组。
    for (let k = 0; k < 4; k++) {
      const there = at(i + k % 2, j + (k >> 1)), part = (k % 2 ? u : 1 - u) * (k > 1 ? w : 1 - w)
      if (there) { sum += part * there; total += part }
    }
    return total > .3 ? l - sum / total : Infinity
  }
}

/** 网格上每个点在建模姿势里的位置。 */
export const spotsOf = ({ geometry: { attributes: { position: p } } }) => Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i))
const faceSpots = (root, lashes) => {
  const spots = []
  root.traverse(o => { if (o.isSkinnedMesh && (/^09__/.test(o.name) || lashes && /^3[67]__|^睫|^眼|^外眼角|^[上下]眼睑/.test(o.name))) for (const v of spotsOf(o)) spots.push(v) })
  return spots
}
/** 脸的表面：皮肤里最靠外的那一层，lashes 为真时连眼珠、睫毛一起算。 */
export const faceShell = (root, lashes, beyond) => shell(faceSpots(root, lashes), { beyond, soft: 3 })
/** 四面八方都接上。她的脑袋是空的，耳朵后面、后脑和脖子两边没有皮肤，头发荡到那里也要量得出离头多远。 */
export const WHOLE = { beyond: 72, even: 60 }
export const headShell = (root, lashes) => shell(faceSpots(root, lashes), { ...WHOLE, soft: 3 })
