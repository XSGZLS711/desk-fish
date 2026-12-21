// 自由行走的起点要能原地转身，离床尾比固定入场动作稍远。单位为米，+Z 朝前墙。
export const walkStart = { x: .15, z: .86, yaw: -2.05 }

// 按 room.glb 的家具轮廓留出转身余量。拉开的凳子只到小腿（鞋约 25 厘米），
// 床被、植物和柜子则要避开发尾（约 61 厘米），两侧还要避开墙和门把手。
// 每个 X 对应一段连续的可站区域。地毯只影响落脚高度，不切断通道。
const back = [
  [-1.4, 1.37], [-1.09, 1.11], [-.92, .86], [-.85, .63], // 龟背竹
  [-.84, .35], [-.45, .35], [-.28, .24], [-.24, .12], // 凳子
  [-.23, -.09], [.10, -.09], // 书桌和床头小几
  [.11, .74], [.23, .96], [.47, 1.16], [.84, 1.26], [1.36, 1.26], // 床尾
]
const front = [
  [-1.4, 1.55], [-.29, 1.55], [.13, 1.48], [.37, 1.48], // 矮柜和柜上盆栽
  [.90, 1.63], [1.11, 1.80], [1.26, 2.04], [1.36, 2.04],
]
export const walkArea = [...back, ...front.toReversed()].map(point => [...point])
const epsilon = 1e-9
const lerp = (x, x0, z0, x1, z1) => z0 + (z1 - z0) * (x - x0) / (x1 - x0)

function edge(line, x) {
  const i = line.findIndex(([u], i) => i > 0 && u >= x)
  return lerp(x, ...line[i - 1], ...line[i])
}

export function canStand(point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) return false
  // 落脚点经过插值可能刚好比左右边界多一个浮点尾数，折返时仍视作在边界上。
  const x = Math.max(back[0][0], Math.min(back.at(-1)[0], point.x))
  return Math.abs(point.x - x) <= epsilon &&
    point.z >= edge(back, x) - epsilon && point.z <= edge(front, x) + epsilon
}

const corners = back.concat(front).sort((a, b) => a[0] - b[0])

// 两端都能站立时，只需在边界改变斜率的地方检查连线。两点间是直边，
// 不需要按步长采样，也不会漏掉擦过床角的短段。
function clear(a, b) {
  for (const [x] of corners) {
    if (a.x < x && x < b.x && !canStand({ x, z: lerp(x, a.x, a.z, b.x, b.z) })) return false
  }
  return true
}

// 每条竖线只穿过一段通道，最短路线不会在 X 上折返（折返段可直接竖走）。
// 从左到右依次找通往各拐点的最短路线，保留实际点选的起终点，不吸附到网格。
export function planWalk(from, to) {
  if (!canStand(from) || !canStand(to)) return null
  const start = { x: from.x, z: from.z }, end = { x: to.x, z: to.z }
  if (Math.hypot(start.x - end.x, start.z - end.z) < 1e-6) return [start]
  const reverse = start.x > end.x
  const [left, right] = reverse ? [end, start] : [start, end]
  if (clear(left, right)) return [start, end]

  const nodes = [left]
  for (const [x, z] of corners) if (left.x < x && x < right.x) nodes.push({ x, z })
  nodes.push(right)
  const cost = [0], previous = []
  for (let i = 1; i < nodes.length; i++) {
    const b = nodes[i]
    cost[i] = Infinity
    for (let j = 0; j < i; j++) {
      const a = nodes[j]
      const distance = cost[j] + Math.hypot(a.x - b.x, a.z - b.z)
      if (distance >= cost[i] - epsilon || !clear(a, b)) continue
      cost[i] = distance
      previous[i] = j
    }
  }
  const path = []
  for (let i = nodes.length - 1; i != null; i = previous[i]) path.push(nodes[i])
  return reverse ? path : path.reverse()
}
