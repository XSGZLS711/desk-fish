const { hypot, max, min } = Math

/** 网格上的洞：只有一个三角挨着的边首尾相连，围成一圈。返回每一圈的中心和大小，单位和模型一样。 */
export function holes({ attributes: { position: p }, index: { array: I } }) {
  const seen = new Map(), spot = [], same = [], sides = new Map(), next = new Map(), done = new Set(), out = []
  for (let i = 0; i < p.count; i++) {
    const at = [p.getX(i), p.getY(i), p.getZ(i)], key = at.map(v => v.toFixed(5)).join()
    if (!seen.has(key)) { seen.set(key, spot.length); spot.push(at) }
    same.push(seen.get(key))
  }
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => same[I[t + k]])
    if (a !== b && b !== c && c !== a) for (const [u, v] of [[a, b], [b, c], [c, a]]) { const key = min(u, v) + '/' + max(u, v); sides.set(key, (sides.get(key) ?? 0) + 1) }
  }
  for (const [key, n] of sides) if (n === 1) {
    const [a, b] = key.split('/').map(Number)
    for (const [u, v] of [[a, b], [b, a]]) next.set(u, [...next.get(u) ?? [], v])
  }
  for (const from of next.keys()) {
    if (done.has(from)) continue
    const todo = [from], rim = []
    done.add(from)
    while (todo.length) { const a = todo.pop(); rim.push(spot[a]); for (const b of next.get(a)) if (!done.has(b)) { done.add(b); todo.push(b) } }
    const [low, high] = [min, max].map(f => [0, 1, 2].map(k => f(...rim.map(q => q[k]))))
    out.push({ size: hypot(...high.map((v, k) => v - low[k])), x: (low[0] + high[0]) / 2, y: (low[1] + high[1]) / 2 })
  }
  return out
}
