/**
 * 首尾帧片子的“按差异抠她”：视频里的房间比底图糊、颜色也差一点，整块贴上去会看出一个发雾的方框。
 * 每一帧只取视频里和底图明显不一样的地方（她、她的影子、她碰过的东西），其余全用底图。
 * 都在半分辨率上算（快、边缘也更圆滑），最后放大回原尺寸。纯函数，只用 TypedArray。
 */

/** 半径 r 的方框模糊（可分离，两遍滑动和）。 */
export function boxBlur(src, w, h, r) {
  if (r <= 0) return Float32Array.from(src)
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = 0
    const row = y * w
    for (let x = -r; x <= r; x++) s += src[row + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s / (2 * r + 1)
      s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)]
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / (2 * r + 1)
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]
    }
  }
  return out
}

/** 二值图（Uint8Array 0/1）的方形膨胀（grow > 0）/ 腐蚀（grow < 0），用方框和判断，O(像素数)。 */
export function morph(bin, w, h, grow) {
  if (grow === 0) return Uint8Array.from(bin)
  const r = Math.abs(grow)
  const f = Float32Array.from(bin)
  const s = boxBlur(f, w, h, r)
  const out = new Uint8Array(w * h)
  const eps = 1e-4
  for (let i = 0; i < out.length; i++) out[i] = grow > 0 ? (s[i] > eps ? 1 : 0) : (s[i] > 1 - eps ? 1 : 0)
  return out
}

/**
 * 去掉小于 minArea 的连通块，再把被包住的洞填上（从四边灌水，灌不到的 0 算洞）。
 * maxHole：只填不超过这么多像素的洞——一整圈边框把大半个画面围起来时，那不是她身上的洞（2026-11-09 床沿 → 地毯整块被当成她）。
 */
export function cleanBlobs(bin, w, h, minArea, maxHole = Infinity) {
  const lab = new Int32Array(w * h)
  const keep = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  let id = 0
  for (let i = 0; i < bin.length; i++) {
    if (!bin[i] || lab[i]) continue
    id++
    let top = 0, n = 0
    stack[top++] = i; lab[i] = id
    const members = []
    while (top) {
      const p = stack[--top]; members.push(p); n++
      const x = p % w, y = (p / w) | 0
      if (x > 0 && bin[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[top++] = p - 1 }
      if (x < w - 1 && bin[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[top++] = p + 1 }
      if (y > 0 && bin[p - w] && !lab[p - w]) { lab[p - w] = id; stack[top++] = p - w }
      if (y < h - 1 && bin[p + w] && !lab[p + w]) { lab[p + w] = id; stack[top++] = p + w }
    }
    if (n >= minArea) for (const p of members) keep[p] = 1
  }
  // 填洞
  const seen = new Uint8Array(w * h)
  let top = 0
  const push = (p) => { if (!keep[p] && !seen[p]) { seen[p] = 1; stack[top++] = p } }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1) }
  while (top) {
    const p = stack[--top]
    const x = p % w, y = (p / w) | 0
    if (x > 0) push(p - 1)
    if (x < w - 1) push(p + 1)
    if (y > 0) push(p - w)
    if (y < h - 1) push(p + w)
  }
  if (maxHole === Infinity) {
    for (let i = 0; i < keep.length; i++) if (!keep[i] && !seen[i]) keep[i] = 1
    return keep
  }
  // 洞一个个量大小，大的不填
  for (let i = 0; i < keep.length; i++) {
    if (keep[i] || seen[i]) continue
    const members = []
    top = 0
    stack[top++] = i; seen[i] = 1
    while (top) {
      const p = stack[--top]; members.push(p)
      const x = p % w, y = (p / w) | 0
      const visit = (q) => { if (!keep[q] && !seen[q]) { seen[q] = 1; stack[top++] = q } }
      if (x > 0) visit(p - 1)
      if (x < w - 1) visit(p + 1)
      if (y > 0) visit(p - w)
      if (y < h - 1) visit(p + w)
    }
    if (members.length <= maxHole) for (const p of members) keep[p] = 1
  }
  return keep
}

export const MATTE = Object.freeze({ blur: 2, threshold: 14, minArea: 60, close: 6, grow: 5, feather: 4, decay: 0.7, maxHole: 0.25 })
/**
 * 收边（herMatte 的 o.ring）：外扩 + 羽化 + 拖尾多出来的那一圈里大多是背景，照着片子里亮着灯的房间带进了成品；
 * 灯灭时底下换成暗的，她身边就是一圈亮边（2026-11-11 用户：「他身边的那个一圈光晕会很严重」）。
 * 这一圈按每个像素和背景的差给透明度：差 ≤ lo 全透明，≥ hi 不透明；身子里面（外扩之前的那块）照旧不透明。
 */
export const MATTE_RING = Object.freeze({ lo: 5, hi: 14 })

/**
 * 视频自己的“干净背景”：半分辨率每个像素在各帧里的中位数（她在每个位置只停一会儿，中位数就是那里没有她的样子）。
 * frames 是半分辨率 rgb（halfGray3 的结果）的数组；返回三个通道、已经按 MATTE.blur 模糊过的 Float32Array。
 */
export function cleanPlate(frames, hw, hh, blur = MATTE.blur) {
  const n = frames.length
  const vals = new Float32Array(n)
  const plate = [new Float32Array(hw * hh), new Float32Array(hw * hh), new Float32Array(hw * hh)]
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < hw * hh; i++) {
      for (let k = 0; k < n; k++) vals[k] = frames[k][c][i]
      vals.sort()
      plate[c][i] = n % 2 ? vals[n >> 1] : (vals[n / 2 - 1] + vals[n / 2]) / 2
    }
    plate[c] = boxBlur(plate[c], hw, hh, blur)
  }
  return plate
}

/**
 * 中位数背景里混进了她的地方换成底图：她在某处待了一半以上的帧（比如最后趴在床上），中位数在那里就是她，
 * 拿它当背景会把她当成背景抠掉（身子变成空床单）。plate 和 ref（底图，半分辨率、同样模糊过、颜色已对齐）
 * 三通道平均差超过 tol 的像素改用 ref。原地改 plate，返回换掉的像素数。
 */
export function fillPlate(plate, ref, tol = 22) {
  let n = 0
  for (let i = 0; i < plate[0].length; i++) {
    const d = (Math.abs(plate[0][i] - ref[0][i]) + Math.abs(plate[1][i] - ref[1][i]) + Math.abs(plate[2][i] - ref[2][i])) / 3
    if (d > tol) { plate[0][i] = ref[0][i]; plate[1][i] = ref[1][i]; plate[2][i] = ref[2][i]; n++ }
  }
  return n
}

/** 权重 weight（0..1）在轮廓 mask（灰度，> threshold 算她）里的平均值：她的身子有多少被留下了。轮廓是空的返回 1。 */
export function coverage(weight, mask, threshold = 128) {
  let sum = 0, n = 0
  for (let i = 0; i < mask.length; i++) if (mask[i] > threshold) { sum += weight[i]; n++ }
  return n ? sum / n : 1
}

/**
 * 一帧的“她”权重（0..1，原分辨率 w×h 的 Float32Array）：和视频自己的干净背景（cleanPlate）在半分辨率上比，差超过 threshold 的算她，
 * 去小点、闭运算、填洞（只填小于画面 maxHole 的洞）、外扩、羽化；prev 是上一帧的半分辨率权重，按 decay 拖一点尾巴（防闪）。
 * valid（半分辨率 0/1，可选）：视频真正盖得到的地方。即梦出的画面有时比窗口略小，四边补的黑边和背景对不上，不能算她。
 * o.ring（{ lo, hi }，可选，见 MATTE_RING）：身子外面那一圈按和背景的差收边，和背景一样的地方透明。
 * @returns {{ weight: Float32Array, half: Float32Array }}
 */
export function herMatte(frame, plate, w, h, prev = null, o = MATTE, valid = null) {
  const hw = w >> 1, hh = h >> 1
  const fa = halfGray3(frame, w, h)
  const d = new Float32Array(hw * hh)
  for (let c = 0; c < 3; c++) {
    const ba = boxBlur(fa[c], hw, hh, o.blur)
    for (let i = 0; i < d.length; i++) d[i] += Math.abs(ba[i] - plate[c][i]) / 3
  }
  let bin = new Uint8Array(hw * hh)
  for (let i = 0; i < bin.length; i++) bin[i] = d[i] > o.threshold && (!valid || valid[i]) ? 1 : 0
  bin = morph(morph(bin, hw, hh, o.close), hw, hh, -o.close)
  bin = cleanBlobs(bin, hw, hh, o.minArea, Math.round((o.maxHole ?? Infinity) * hw * hh))
  const body = o.ring ? boxBlur(Float32Array.from(bin), hw, hh, 1) : null
  bin = morph(bin, hw, hh, o.grow)
  const half = boxBlur(Float32Array.from(bin), hw, hh, o.feather)
  if (prev) for (let i = 0; i < half.length; i++) half[i] = Math.max(half[i], prev[i] * o.decay)
  if (body) {
    const { lo, hi } = o.ring
    for (let i = 0; i < half.length; i++) half[i] *= Math.max(body[i], Math.min(1, Math.max(0, (d[i] - lo) / (hi - lo))))
  }
  return { weight: upsample(half, hw, hh, w, h), half }
}

export function halfGray3(rgb, w, h) {
  const hw = w >> 1, hh = h >> 1
  const out = [new Float32Array(hw * hh), new Float32Array(hw * hh), new Float32Array(hw * hh)]
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const p0 = ((2 * y) * w + 2 * x) * 3, p1 = p0 + 3, p2 = p0 + w * 3, p3 = p2 + 3
      for (let c = 0; c < 3; c++) out[c][y * hw + x] = (rgb[p0 + c] + rgb[p1 + c] + rgb[p2 + c] + rgb[p3 + c]) / 4
    }
  }
  return out
}

/** 半分辨率权重双线性放大到 w×h（w、h 可以是奇数）。 */
export function upsample(src, sw, sh, w, h) {
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / 2 - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0
      const a = src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx
      const b = src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx
      out[y * w + x] = a * (1 - ty) + b * ty
    }
  }
  return out
}

/**
 * 停留画面（底图 + 她，按轮廓羽化合成：K = S·(1−a) + C·a）还原成只有她的 RGBA：a = 轮廓灰度 / 255，
 * C = (K − S·(1−a)) / a。a 太小（< minA）的地方算透明。这样姿势图、片子都不带底图，窗外提亮、雨丝这些叠加效果从底下透上来。
 * @returns {Buffer} rgba
 */
export function cutout(K, S, mask, minA = 0.02) {
  const out = Buffer.alloc(mask.length * 4)
  for (let i = 0, p = 0, q = 0; i < mask.length; i++, p += 3, q += 4) {
    const a = mask[i] / 255
    if (a < minA) continue
    for (let c = 0; c < 3; c++) out[q + c] = Math.max(0, Math.min(255, Math.round((K[p + c] - S[p + c] * (1 - a)) / a)))
    out[q + 3] = Math.round(a * 255)
  }
  return out
}

/** rgb24 颜色 + 0..1 权重 → rgba（权重当透明度）。 */
export function withAlpha(rgb, weight) {
  const out = Buffer.alloc(weight.length * 4)
  for (let i = 0, p = 0, q = 0; i < weight.length; i++, p += 3, q += 4) {
    out[q] = rgb[p]; out[q + 1] = rgb[p + 1]; out[q + 2] = rgb[p + 2]
    out[q + 3] = Math.round(Math.max(0, Math.min(1, weight[i])) * 255)
  }
  return out
}

/** 两张 rgba 按 t（0 = a，1 = b）在预乘空间里混（透明的地方颜色不会把另一张染黑）。 */
export function mixRgba(a, b, t) {
  const out = Buffer.alloc(a.length)
  for (let q = 0; q < a.length; q += 4) {
    const aa = a[q + 3] / 255, ab = b[q + 3] / 255
    const oa = aa + (ab - aa) * t
    if (oa <= 0) continue
    for (let c = 0; c < 3; c++) out[q + c] = Math.max(0, Math.min(255, Math.round((a[q + c] * aa * (1 - t) + b[q + c] * ab * t) / oa)))
    out[q + 3] = Math.round(oa * 255)
  }
  return out
}
