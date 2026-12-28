/** 数头发互相插进去的地方：从一个方向看过去，每一绺各画一张深浅图，相邻两格里最上面换了一绺，而这两绺两格里都有，就是在这里插进去的。 */
import { depths, facing } from '../desktop3d/measure.mjs'

// 每隔几个单位看一格，看头的哪一块：左右、上下。
const EVERY = 3, SIDE = 360, TOP = 120, LOW = 780

/** locks 是每一绺此刻的网格，angle 是从哪边看，写法同 haircut.mjs 的 ANGLES。返回一共几格。 */
export function crossings(locks, angle) {
  const deep = locks.map(geometry => depths([{ geometry }], facing(angle)))
  // 一格里最上面的是哪一绺。
  const seen = (u, v) => {
    const near = deep.map(read => read(u, v))
    let top = -1
    near.forEach((d, i) => { if (d > (near[top] ?? -Infinity)) top = i })
    return { near, top }
  }
  const crossed = (a, b) => a.top !== b.top && a.top >= 0 && b.top >= 0 && a.near[b.top] > -Infinity && b.near[a.top] > -Infinity
  let count = 0, above = []
  for (let v = TOP; v < LOW; v += EVERY) {
    const row = []
    for (let u = -SIDE; u < SIDE; u += EVERY) row.push(seen(u, v))
    row.forEach((one, i) => { count += +(i > 0 && crossed(one, row[i - 1])) + +(above.length > 0 && crossed(one, above[i])) })
    above = row
  }
  return count
}
