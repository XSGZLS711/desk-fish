/**
 * 首尾帧片子里「她」的颜色往停留画面上拉（2026-11-09 用户：静止和播放时有色差，很突兀）。
 *
 * 视频模型重画的她和停留画面颜色不一样（书桌那段整体亮约 9 级、睡觉那段偏暖），而且从第一帧起就这样，
 * 头尾向停留画面渐变时就会看到一跳。房间的调色（colorLuts）只对齐背景，管不到她。
 * 这里按她身上的像素统计（每个通道的均值、标准差）算校正：
 * - 走动 / 换姿势的片：开头几帧她还在停留画面 A 的位置，按 A 的轮廓量；结尾几帧按 B 量；中间按时间平滑插值。
 * - 原地循环：她一直在 A 的轮廓里，每帧都量，再在时间上平滑（防闪）。
 * 纯函数，只用 TypedArray。
 */

export const HER_FIX = Object.freeze({ gainMin: 0.88, gainMax: 1.14, maxShift: 30, edgeFrames: 6, smooth: 8, minPixels: 400 })

/** rgb24 buf 在 mask（Uint8，> threshold 算她）里每个通道的均值、标准差；像素太少返回 null。 */
export function maskedStats(rgb, mask, threshold = 128, minPixels = HER_FIX.minPixels) {
  const s = [0, 0, 0], ss = [0, 0, 0]
  let n = 0
  for (let i = 0, p = 0; i < mask.length; i++, p += 3) {
    if (mask[i] <= threshold) continue
    n++
    for (let c = 0; c < 3; c++) { const v = rgb[p + c]; s[c] += v; ss[c] += v * v }
  }
  if (n < minPixels) return null
  return [0, 1, 2].map((c) => { const m = s[c] / n; return { m, s: Math.sqrt(Math.max(0, ss[c] / n - m * m)) } })
}

/** 视频的统计 → 停留画面的统计：每个通道 v' = a·v + b（a 夹在 [gainMin, gainMax]，b 让均值对上、再夹在 ±maxShift 以内）。 */
export function statFix(video, still, o = HER_FIX) {
  return [0, 1, 2].map((c) => {
    const v = video[c], t = still[c]
    const a = v.s > 1 ? Math.min(o.gainMax, Math.max(o.gainMin, t.s / v.s)) : 1
    const b = Math.max(-o.maxShift, Math.min(o.maxShift, t.m - a * v.m))
    return { a, b }
  })
}

const IDENTITY = Object.freeze([{ a: 1, b: 0 }, { a: 1, b: 0 }, { a: 1, b: 0 }])
const lerpFix = (x, y, t) => x.map((p, c) => ({ a: p.a + (y[c].a - p.a) * t, b: p.b + (y[c].b - p.b) * t }))
const meanFix = (list) => (list.length ? [0, 1, 2].map((c) => ({ a: list.reduce((s, f) => s + f[c].a, 0) / list.length, b: list.reduce((s, f) => s + f[c].b, 0) / list.length })) : null)
const smoothstep = (t) => t * t * (3 - 2 * t)

/**
 * 每帧的校正（长度 n 的数组，每项三个通道的 { a, b }）。
 * measure(i, which) 返回第 i 帧在 'from'（A 的轮廓）或 'to'（B 的轮廓）里她的统计（null = 量不了）；stillA / stillB 是停留画面同一块的统计。
 * loop 为真时每帧都按 A 量、再做半径 smooth 的滑动平均；否则头尾各取 edgeFrames 帧（跳过第 0 帧和最后一帧）的平均，中间 smoothstep 插值。
 */
export function herColorPlan({ n, loop, measure, stillA, stillB, o = HER_FIX }) {
  if (!stillA || !stillB || n <= 0) return Array.from({ length: Math.max(0, n) }, () => IDENTITY)
  if (loop) {
    const raw = Array.from({ length: n }, (_, i) => { const st = measure(i, 'from'); return st ? statFix(st, stillA, o) : null })
    const known = raw.filter(Boolean)
    if (!known.length) return raw.map(() => IDENTITY)
    const fallback = meanFix(known)
    return raw.map((_, i) => {
      const near = []
      for (let k = Math.max(0, i - o.smooth); k <= Math.min(n - 1, i + o.smooth); k++) if (raw[k]) near.push(raw[k])
      return near.length ? meanFix(near) : fallback
    })
  }
  const edge = Math.max(1, Math.min(o.edgeFrames, Math.floor((n - 2) / 2)))
  const pick = (from, to, which, still) => {
    const list = []
    for (let i = from; i <= to; i++) { const st = measure(i, which); if (st) list.push(statFix(st, still, o)) }
    return meanFix(list)
  }
  const start = pick(1, edge, 'from', stillA) ?? IDENTITY
  const end = pick(Math.max(1, n - 1 - edge), n - 2, 'to', stillB) ?? IDENTITY
  return Array.from({ length: n }, (_, i) => lerpFix(start, end, smoothstep(n > 1 ? i / (n - 1) : 0)))
}

/** rgb24 buf 原地套用一帧的校正。 */
export function applyFix(buf, fix) {
  const [r, g, b] = fix
  if (r.a === 1 && r.b === 0 && g.a === 1 && g.b === 0 && b.a === 1 && b.b === 0) return buf
  const lut = fix.map(({ a, b: off }) => { const t = new Uint8Array(256); for (let v = 0; v < 256; v++) t[v] = Math.max(0, Math.min(255, Math.round(a * v + off))); return t })
  for (let p = 0; p < buf.length; p += 3) { buf[p] = lut[0][buf[p]]; buf[p + 1] = lut[1][buf[p + 1]]; buf[p + 2] = lut[2][buf[p + 2]] }
  return buf
}

/** 一帧校正的简短说明（日志用）：每个通道 ×a+b。 */
export function describeFix(fix) {
  return fix.map((f, c) => `${'RGB'[c]} ×${f.a.toFixed(2)}${f.b >= 0 ? '+' : ''}${f.b.toFixed(1)}`).join('、')
}
