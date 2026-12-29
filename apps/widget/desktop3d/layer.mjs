// 谁压着谁。几绺叠在一起，晃起来会错开几个单位，底下那一绺的肚子就会从上面那一绺的边上插出来。
// 这里照着站好时的先后，把压在底下的往里让出一点空。只让被盖住的那一边，站着不动时看不出来。
import { Vector3 } from '../spike3d/vendor/three.module.js'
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
  // 要比的格子有好几万，一格一格记在几张长表里，不建小数组：是第几绺、离头多远、在第几排、横着在哪。cells 是每一格里有哪几条。
  const whose = [], far = [], down = [], side = [], cells = new Map(), v = new Vector3(), leaf = []
  locks.forEach(({ rows }, n) => {
    const from = floor(.2 * rows.length), seen = new Map(), net = new Float64Array(5 * (ACROSS + 1) * (rows.length - from))
    for (let i = from, k = 0; i < rows.length; i++) for (let j = 0; j <= ACROSS; j++, k += 5) {
      const across = 2 * j / ACROSS - 1, l = reach(model(spot(rows[i], across, false, leaf), v)), y = v.y - inside.y
      net[k] = 75 * bearing(v); net[k + 1] = y > 0 ? 75 * (acos(y / l) - PI / 2) : -50 * y; net[k + 2] = 200 * l; net[k + 3] = i; net[k + 4] = across
    }
    const fill = (a, b, c) => {
      const au = net[a], av = net[a + 1], bu = net[b] - au, bv = net[b + 1] - av, cu = net[c] - au, cv = net[c + 1] - av, area = bu * cv - cu * bv
      if (abs(area) < 1e-6) return
      const left = ceil(min(au, net[b], net[c])), right = max(au, net[b], net[c]), low = max(av, net[b + 1], net[c + 1])
      for (let y = ceil(min(av, net[b + 1], net[c + 1])); y <= low; y++) for (let x = left; x <= right; x++) {
        const p = ((x - au) * cv - cu * (y - av)) / area, q = (bu * (y - av) - (x - au) * bv) / area
        if (p < 0 || q < 0 || p + q > 1) continue
        const high = net[a + 2] + p * (net[b + 2] - net[a + 2]) + q * (net[c + 2] - net[a + 2]), key = 1000 * y + x
        let one = seen.get(key)
        if (one === undefined) { seen.set(key, one = whose.length); whose.push(n) }
        else if (far[one] > high) continue
        far[one] = high
        down[one] = net[a + 3] + p * (net[b + 3] - net[a + 3]) + q * (net[c + 3] - net[a + 3])
        side[one] = net[a + 4] + p * (net[b + 4] - net[a + 4]) + q * (net[c + 4] - net[a + 4])
      }
    }
    const row = 5 * (ACROSS + 1)
    for (let a = 0; a < net.length - row; a += row) for (let k = a; k < a + row - 5; k += 5) { fill(k, k + row, k + 5); fill(k + 5, k + row, k + row + 5) }
    for (const [key, one] of seen) { const list = cells.get(key); list ? list.push(one) : cells.set(key, [one]) }
  })
  // 两绺叠着的地方有好几格，多半是谁在上面就算谁。
  const ups = [], lows = [], wins = new Int32Array(locks.length ** 2)
  for (const list of cells.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    ups.push(list[i]); lows.push(list[j])
    wins[whose[list[i]] * locks.length + whose[list[j]]] += far[list[i]] > far[list[j]] ? 1 : -1
  }
  const gaps = ups.map((a, i) => {
    const b = lows[i]
    if (!(wins[whose[a] * locks.length + whose[b]] > 0)) { ups[i] = b; lows[i] = a }
    return GAP * smooth((min(down[a] / locks[whose[a]].rows.length, down[b] / locks[whose[b]].rows.length) - FROM) / .2)
  })
  // 每一绺从最里面数起在第几层。躺下来头发摊在枕头上，要照这个先后叠（见灯塔画室的 cushion.mjs）。
  for (const lock of locks) lock.tier = 0
  for (let again = 0; again < 4; again++) ups.forEach((up, i) => { const lock = locks[whose[up]]; lock.tier = max(lock.tier, min(4, locks[whose[lows[i]]].tier + 1)) })
  // 每一排的左右两边各往里让多少，最多能让多少。所有的排接成一条，begin 是每一绺从第几格起。
  let size = 0
  const begin = locks.map(({ rows }) => (size += 2 * rows.length) - 2 * rows.length), drop = new Float64Array(size), most = new Float64Array(size), next = new Float64Array(size)
  locks.forEach((lock, n) => {
    const [high, bare] = lining(lock) ? [under, UNDER] : [above, BARE], a = begin[n], b = a + 2 * lock.rows.length
    for (let i = a; i < b; i++) most[i] = max(0, min(MOST, 200 * high(model(spot(lock.rows[i - a >> 1], i % 2 ? 1 : -1, false, leaf), v)) - bare))
    for (let i = b - 3; i >= a; i--) most[i] = min(most[i], most[i + 2] + STEP)
    for (let i = a + 2; i < b; i++) most[i] = min(most[i], most[i - 2] + STEP)
  })
  // 每一条夹在哪两排中间，占几成。
  const upper = Int32Array.from(whose, (n, one) => begin[n] + 2 * min(locks[n].rows.length - 2, floor(down[one])))
  const part = Float64Array.from(whose, (n, one) => down[one] - (upper[one] - begin[n]) / 2)
  const dropped = one => {
    const a = upper[one], f = part[one], l = drop[a] + f * (drop[a + 2] - drop[a])
    return l + (drop[a + 1] + f * (drop[a + 3] - drop[a + 1]) - l) * (side[one] + 1) / 2
  }
  // 让了这一绺，它底下的又得跟着让，来回几遍。
  for (let again = 0; again < 25; again++) {
    next.fill(0)
    for (let i = 0; i < ups.length; i++) {
      const up = ups[i], low = lows[i], short = gaps[i] - (far[up] - dropped(up) - far[low] + dropped(low))
      if (short <= 0) continue
      const l = (1 - side[low]) / 2, r = 1 - l, own = begin[whose[low]] + 2 * round(down[low])
      next[own] = max(next[own], short * l / (l * l + r * r))
      next[own + 1] = max(next[own + 1], short * r / (l * l + r * r))
    }
    for (let i = 0; i < size; i++) next[i] = drop[i] + .7 * next[i]
    locks.forEach(({ rows }, n) => {
      const a = begin[n], b = a + 2 * rows.length
      for (let i = a; i < b; i++) drop[i] = min(most[i], .5 * next[i] + .25 * (next[i < a + 2 ? i : i - 2] + next[i < b - 2 ? i + 2 : i]))
    })
  }
  // 记下最后谁贴着谁，两排并作一处：底下那一绺的第几排，上面那一绺的第几排，隔着多远。晃起来照着保持先后，见 dangle.mjs。
  // 发根那里有几处本来就绞着，先后是反的，不记：同一对两头都记，晃起来左右为难，怎么摆也摆不平。
  const touch = new Map()
  ups.forEach((up, i) => {
    const low = lows[i], gap = far[up] - dropped(up) - far[low] + dropped(low), n = whose[low], over = whose[up], key = (1000 * n + floor(down[low] / 2)) * 1000 + over
    if (gap < 0) return
    let one = touch.get(key)
    if (!one) touch.set(key, one = { n, row: 0, over, by: 0, gap: Infinity, count: 0 })
    one.row += down[low]
    one.by += down[up]
    one.count++
    one.gap = min(one.gap, gap)
  })
  for (const lock of locks) lock.under = []
  for (const { n, row, over, by, gap, count } of touch.values()) if (count > 1) locks[n].under.push({ lock: locks[over], row: row / count, by: by / count, gap })
  locks.forEach(({ rows }, n) => rows.forEach((row, i) => {
    const [l, r] = [-1, 1].map((a, k) => {
      const v = model(row.slice(0, 3).map((c, k) => c + a * row[3 + k])), { x, y, z } = lift(v.clone(), -drop[begin[n] + 2 * i + k] / 200).sub(v)
      return [200 * x, -200 * y, 200 * z]
    })
    for (const k of [0, 1, 2]) { row[k] += (l[k] + r[k]) / 2; row[3 + k] += (r[k] - l[k]) / 2 }
  }))
}
