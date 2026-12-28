// 用箱底、玉米叶尖和举壶的高度约束透视投影。上下两条控件高度不一样，注视点也随窗口移动。
import { layout } from '../layout.mjs'

const limits = []
for (const [i, [degrees, radius]] of layout.garden.entries()) {
  const angle = degrees * Math.PI / 180, sin = Math.sin(angle), cos = Math.cos(angle)
  const point = (x, y, z) => limits.push({
    x: sin * (radius + z) + cos * x, y, z: cos * (radius + z) - sin * x,
  })
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    point(.45 * side, [-2.32, -2.20, -2.18][i], .34 * end)
    point(.29 * side, [-1.23, -1.05, -1.01][i], .17 * end)
  }
  point(.245, -.49, .11)
}

export function frameGarden(target, aspect, height, zoom) {
  const [x, y, z, yaw, pitch, r, h, w] = target
  const width = height * aspect, compact = height <= 400
  const inset = Math.min(24, Math.max(10, Math.min(width, height) * .0235))
  const top = .5 - (compact ? 48 : inset + 48) / height
  const bottom = .5 - (compact ? 89 : inset + (width <= 680 ? 147 : 114)) / height
  const sx = Math.sin(yaw), sz = Math.cos(yaw), up = Math.sin(pitch), flat = Math.cos(pitch)
  let minimum = 0
  for (const p of limits) {
    const side = (p.x - x) * sz - (p.z - z) * sx, along = (p.x - x) * sx + (p.z - z) * sz
    p.rise = (p.y - y) * flat - along * up
    p.depth = 1 - (along * flat + (p.y - y) * up) / r
    minimum = Math.max(minimum, Math.abs(side) / (.465 * p.depth * aspect))
  }
  // 每个点都给出了相机沿画面竖轴平移的上、下限。取能同时放下所有点的最小视野。
  for (const a of limits) for (const b of limits) {
    minimum = Math.max(minimum, (a.rise - b.rise) / Math.max(.09, top * a.depth + bottom * b.depth))
  }
  // 小横窗的高度容易先碰到下限。默认稍稍退开，留一点可以放大的余量。
  const span = Math.max(minimum, Math.max(h, w / aspect, minimum * 1.09) * zoom)
  let low = -Infinity, high = Infinity
  for (const p of limits) {
    low = Math.max(low, p.rise - top * p.depth * span)
    high = Math.min(high, p.rise + bottom * p.depth * span)
  }
  const offset = (low + high) * .5
  target[0] -= sx * up * offset
  target[1] += flat * offset
  target[2] -= sz * up * offset
  target[6] = span
  target[7] = w * zoom
}
