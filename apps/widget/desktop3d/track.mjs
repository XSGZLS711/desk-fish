// 按 [秒, 值] 依次走过的一条曲线。拐点和停留处速度归零，途中的点不减速，也不会冲过头（单调三次插值）。
export function track(keys) {
  const slope = keys.map(([t, v], i) => {
    if (!i || i === keys.length - 1) return 0
    const [t0, v0] = keys[i - 1], [t1, v1] = keys[i + 1]
    const before = (v - v0) / (t - t0), after = (v1 - v) / (t1 - t)
    if (before * after <= 0) return 0
    const a = t - t0, b = t1 - t
    return 3 * (a + b) / ((2 * b + a) / before + (b + 2 * a) / after)
  })
  return t => {
    if (t <= keys[0][0]) return keys[0][1]
    const i = keys.findIndex(([at]) => at > t)
    if (i < 0) return keys.at(-1)[1]
    const [t0, v0] = keys[i - 1], [t1, v1] = keys[i], h = t1 - t0, k = (t - t0) / h
    return v0 + (v1 - v0) * k * k * (3 - 2 * k) + h * k * (1 - k) * ((1 - k) * slope[i - 1] - k * slope[i])
  }
}

// 一段动作里每个量各有一条。
export const tracks = table => Object.fromEntries(Object.entries(table).map(([key, keys]) => [key, track(keys)]))
