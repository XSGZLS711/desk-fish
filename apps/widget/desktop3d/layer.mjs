// 谁压着谁。几绺叠在一起，晃起来会错开几个单位，底下那一绺的肚子就会从上面那一绺的边上插出来。
// 这里照着站好时的先后，把压在底下的往里让出一点空。只让被盖住的那一边，站着不动时看不出来。
import { bearing, inside, lift, reach } from './crown.mjs'
import { lining } from './haircut.mjs'
import { smooth } from './motion.mjs'
import { model, spot } from './measure.mjs'

const { abs, acos, ceil, floor, max, min, round, PI } = Math
// 上面的要比底下的高出 GAP。离脸至少留 BARE，垫底的不动，可以贴着脸，只留 UNDER。最多让 MOST，一排比一排最多多让 STEP，不然梢上会打折。
const GAP = 6, BARE = 4, UNDER = 1, MOST = 30, STEP = 4
// 发根那一段不动，不用让，从 FROM 起慢慢让足。横着分几格。
const FROM = .25, ACROSS = 8

/**
 * locks 是量好的每一绺，rows 就地改。above 给出一处离脸多高，见 crown.mjs。under 是给垫底的那几片用的，脸上豁口那里也当有皮肤，不然它们会陷到豁口里去。
 * 头展平成一张图来比：绕着头多少是横，往下多少是竖，四个单位一格，每一格里谁离头远谁在上面。
 */
export function layer(locks, above, under) {
  const cells = new Map()
  locks.forEach(({ rows }, n) => {
    const from = floor(.2 * rows.length), seen = new Map(), grid = rows.slice(from).map((row, i) => Array.from({ length: ACROSS + 1 }, (_, j) => {
      const across = 2 * j / ACROSS - 1, v = model(spot(row, across)), l = reach(v), y = v.y - inside.y
      return [75 * bearing(v), y > 0 ? 75 * (acos(y / l) - PI / 2) : -50 * y, 200 * l, i + from, across]
    }))
    for (let i = 1; i < grid.length; i++) for (let j = 1; j <= ACROSS; j++) for (const [a, b, c] of [[grid[i - 1][j - 1], grid[i][j - 1], grid[i - 1][j]], [grid[i - 1][j], grid[i][j - 1], grid[i][j]]]) {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
      if (abs(area) < 1e-6) continue
      for (let v = ceil(min(a[1], b[1], c[1])); v <= max(a[1], b[1], c[1]); v++) for (let u = ceil(min(a[0], b[0], c[0])); u <= max(a[0], b[0], c[0]); u++) {
        const p = ((u - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (v - a[1])) / area, q = ((b[0] - a[0]) * (v - a[1]) - (u - a[0]) * (b[1] - a[1])) / area
        if (p < 0 || q < 0 || p + q > 1) continue
        const [far, row, across] = [2, 3, 4].map(k => a[k] + p * (b[k] - a[k]) + q * (c[k] - a[k])), key = 1000 * v + u
        if (!(seen.get(key)?.far > far)) seen.set(key, { n, far, row, across })
      }
    }
    for (const [key, one] of seen) cells.has(key) ? cells.get(key).push(one) : cells.set(key, [one])
  })
  // 两绺叠着的地方有好几格，多半是谁在上面就算谁。
  const pairs = [...cells.values()].flatMap(list => list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b]))), wins = new Map(), key = (a, b) => 100 * a.n + b.n
  for (const [a, b] of pairs) wins.set(key(a, b), (wins.get(key(a, b)) ?? 0) + (a.far > b.far ? 1 : -1))
  const stacks = pairs.map(([a, b]) => {
    const [up, low] = wins.get(key(a, b)) > 0 ? [a, b] : [b, a]
    return { up, low, gap: GAP * smooth((min(up.row / locks[up.n].rows.length, low.row / locks[low.n].rows.length) - FROM) / .2) }
  })
  // 每一绺从最里面数起在第几层。躺下来头发摊在枕头上，要照这个先后叠（见灯塔画室的 cushion.mjs）。
  for (const lock of locks) lock.tier = 0
  for (let again = 0; again < 4; again++) for (const { up, low } of stacks) locks[up.n].tier = max(locks[up.n].tier, min(4, locks[low.n].tier + 1))
  // 每一排的左右两边各往里让多少，最多能让多少。
  const drop = locks.map(({ rows }) => rows.map(() => [0, 0]))
  const most = locks.map(lock => {
    const [high, bare] = lining(lock) ? [under, UNDER] : [above, BARE]
    const own = lock.rows.map(row => [-1, 1].map(a => max(0, min(MOST, 200 * high(model(spot(row, a))) - bare)))), n = own.length - 1
    for (const k of [0, 1]) {
      for (let i = n; i--;) own[i][k] = min(own[i][k], own[i + 1][k] + STEP)
      for (let i = 1; i <= n; i++) own[i][k] = min(own[i][k], own[i - 1][k] + STEP)
    }
    return own
  })
  const dropped = ({ n, row, across }) => {
    const i = min(drop[n].length - 2, floor(row)), f = row - i, a = drop[n][i], b = drop[n][i + 1], l = a[0] + f * (b[0] - a[0])
    return l + (a[1] + f * (b[1] - a[1]) - l) * (across + 1) / 2
  }
  // 让了这一绺，它底下的又得跟着让，来回几遍。
  for (let again = 0; again < 25; again++) {
    const more = drop.map(rows => rows.map(() => [0, 0]))
    for (const { up, low, gap } of stacks) {
      const short = gap - (up.far - dropped(up) - low.far + dropped(low))
      if (short <= 0) continue
      const l = (1 - low.across) / 2, r = 1 - l, own = more[low.n][round(low.row)]
      own[0] = max(own[0], short * l / (l * l + r * r))
      own[1] = max(own[1], short * r / (l * l + r * r))
    }
    drop.forEach((rows, n) => {
      const next = rows.map((row, i) => row.map((v, k) => v + .7 * more[n][i][k]))
      rows.forEach((row, i) => { for (const k of [0, 1]) row[k] = min(most[n][i][k], .5 * next[i][k] + .25 * (next[max(0, i - 1)][k] + next[min(rows.length - 1, i + 1)][k])) })
    })
  }
  // 记下最后谁贴着谁，两排并作一处：底下那一绺的第几排，上面那一绺的第几排，隔着多远。晃起来照着保持先后，见 dangle.mjs。
  // 发根那里有几处本来就绞着，先后是反的，不记：同一对两头都记，晃起来左右为难，怎么摆也摆不平。
  const touch = new Map()
  for (const { up, low } of stacks) {
    const gap = up.far - dropped(up) - low.far + dropped(low), key = [low.n, floor(low.row / 2), up.n].join()
    if (gap < 0) continue
    const one = touch.get(key) ?? { n: low.n, row: 0, over: up.n, by: 0, gap: Infinity, count: 0 }
    one.row += low.row
    one.by += up.row
    one.count++
    one.gap = min(one.gap, gap)
    touch.set(key, one)
  }
  for (const lock of locks) lock.under = []
  for (const { n, row, over, by, gap, count } of touch.values()) if (count > 1) locks[n].under.push({ lock: locks[over], row: row / count, by: by / count, gap })
  locks.forEach(({ rows }, n) => rows.forEach((row, i) => {
    const [l, r] = [-1, 1].map((a, k) => {
      const v = model(row.slice(0, 3).map((c, k) => c + a * row[3 + k])), { x, y, z } = lift(v.clone(), -drop[n][i][k] / 200).sub(v)
      return [200 * x, -200 * y, 200 * z]
    })
    for (const k of [0, 1, 2]) { row[k] += (l[k] + r[k]) / 2; row[3 + k] += (r[k] - l[k]) / 2 }
  }))
}
