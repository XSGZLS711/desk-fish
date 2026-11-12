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
 * 精修（refineMatte）：herMatte 在半分辨率上比、还先模糊过，窄缝和小圈分不出来——呆毛绕出来的那一小块、两条腿中间的缝、
 * 发际线外一两个像素都算成了她，带着片子里亮灯的背景（2026-11-11 用户：「呆毛形成的那一小块儿没有抠，两个腿之间的那条缝也没有抠」）。
 * 在原分辨率上再比一次（每个通道 3×3 平均后和原分辨率的干净背景比），只往下收，不往上加。差 < soft 的算「像背景」
 * （灯灭那张图盖到的地方用 softLit，收得狠一些：那里片子的背景是亮着灯的，灯灭时留一点都看得见；别处背景和房间一样，留着看不出来）：
 *   1. 边：从她外面往里走最多 rim 步，像背景的收掉；
 *   2. 缝和圈：剩下的像背景的像素连成片，要同时满足——
 *      · ≥ minGap 个像素；
 *      · 四周的差（中位数）≥ edge：真的缝两边是腿、呆毛这种和背景反差大的东西；
 *      · 通到外面，或者一半以上离外面不到 wall 个像素（呆毛绕出来的圈），或者里面 ≥ exact 的像素和背景一模一样（差 < lo：
 *        脚下的影子把腿缝的下口封住了，缝里看到的还是地板）。
 *      光凭颜色分不开「腿缝里带影子的地板」和「她身上碰巧同色的地方」（深色头发前面是深色被子、深色袖子前面是深色地板）：
 *      只按颜色收的那几版，头发、袖子上被挖出细缝，透出后面家具的线条；
 *   3. 紧挨着收掉的地方的 band 个像素是她和背景混出来的颜色（片子的边是糊的）：解出透明度、颜色换成她自己的，
 *      不然背景亮的地方是一道亮边；分不出来的（她和背景差不多一个颜色、细得里面没有实心像素）按差从 lo 到 hi 过渡。
 * 「只是光变了的背景」（颜色 = 背景 × 接近 1 的倍数）整个身子都认会误伤她（首帧掉到 94.7%），只在灯灭那块、贴着外沿的地方认（glow）。
 */
export const MATTE_FINE = Object.freeze({ lo: 6, soft: 11, softLit: 14, hi: 16, rim: 6, wall: 8, exact: 0.4, minGap: 30, edge: 25, band: 2, glow: Object.freeze({ maxD: 40, k: Object.freeze([0.8, 1.45]), r: 5 }) })

/** 原分辨率的干净背景：frames（同样大小的 rgb Buffer）逐字节取中位数。 */
export function medianPlate(frames) {
  const n = frames.length, len = frames[0].length
  const out = Buffer.alloc(len), vals = new Uint8Array(n)
  for (let i = 0; i < len; i++) {
    for (let k = 0; k < n; k++) vals[k] = frames[k][i]
    vals.sort()
    out[i] = vals[n >> 1]
  }
  return out
}

/**
 * 有主体分割时的干净背景：每个像素只取「模型说不是主体」的那些帧的中位数（masks[k] 是第 k 帧的 0/1 图，1 = 主体，调用方先外扩几个像素）。
 * 不到 minSamples 帧可取的像素（她一直挡着）用 fallback（medianPlate + 换底图的那张）。
 * 为什么要它：medianPlate 之后「和底图差得多的地方换成底图」本来是找她待得久的地方，可片子里别的东西也会和底图不一样
 * （书桌片里笔记本的屏幕画面）——那里换成底图以后，笔记本每一帧都「和背景不一样」，她一靠近就被连着带进来，亮一下。
 */
export function medianPlateMasked(frames, masks, fallback, minSamples = 6) {
  const n = frames.length, px = masks[0].length
  const out = Buffer.from(fallback), vals = new Uint8Array(n), keep = new Int32Array(n)
  for (let i = 0; i < px; i++) {
    let m = 0
    for (let k = 0; k < n; k++) if (!masks[k][i]) keep[m++] = k
    if (m < minSamples) continue
    for (let c = 0; c < 3; c++) {
      for (let j = 0; j < m; j++) vals[j] = frames[keep[j]][i * 3 + c]
      const v = vals.subarray(0, m); v.sort()
      out[i * 3 + c] = v[m >> 1]
    }
  }
  return out
}

/**
 * 原地收紧一帧的权重（herMatte 的 weight，w×h）：frame、plate 是原分辨率 rgb（plate 来自 medianPlate，她待得久的地方换成底图）。
 * zone（{x1,y1,x2,y2}，这一帧的坐标，可选）：灯灭那张图盖到的地方。
 * 边缘那一圈的颜色也会原地改（frame）：换成她自己的颜色，去掉混进来的背景色。
 * @returns {Float32Array} 同一个 weight
 */
export function refineMatte(weight, frame, plate, w, h, o = MATTE_FINE, zone = null) {
  const EPS = 0.01
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (weight[y * w + x] > EPS) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return weight
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1)
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1
  // 差：每个通道先 3×3 平均（压掉压缩噪点）再取绝对值，三通道平均
  const d = new Float32Array(bw * bh), diff = new Float32Array(bw * bh)
  const ds = []
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < bh; y++) {
      let p = ((y0 + y) * w + x0) * 3 + c
      for (let x = 0; x < bw; x++, p += 3) diff[y * bw + x] = frame[p] - plate[p]
    }
    const b = boxBlur(diff, bw, bh, 1)
    ds.push(b)
    for (let i = 0; i < d.length; i++) d[i] += Math.abs(b[i]) / 3
  }
  const at = (i) => weight[(y0 + ((i / bw) | 0)) * w + x0 + (i % bw)]
  const N = bw * bh
  const neighbours = (p) => { const x = p % bw, y = (p / bw) | 0; return [x > 0 ? p - 1 : -1, x < bw - 1 ? p + 1 : -1, y > 0 ? p - bw : -1, y < bh - 1 ? p + bw : -1] }
  // 「像背景」的像素：差 < soft
  const cand = new Uint8Array(N), gone = new Uint8Array(N)
  const lit = (i) => { if (!zone) return false; const x = x0 + (i % bw), y = y0 + ((i / bw) | 0); return x >= zone.x1 && x <= zone.x2 && y >= zone.y1 && y <= zone.y2 }
  for (let i = 0; i < N; i++) { const her = at(i) > EPS; gone[i] = her ? 0 : 1; cand[i] = her && d[i] < (lit(i) ? o.softLit : o.soft) ? 1 : 0 }
  // 灯灭那块里、贴着她外沿的地方：片子会把她头顶周围的墙画亮一圈（光晕），和背景差得不小，但颜色还是「背景 × 一个接近 1 的倍数」——也算像背景。
  // 只在外沿 wall 个像素以内认（呆毛绕出来的那一小块就在这里）；整个身子都这么认会误伤她（试过）。
  if (zone && o.glow) {
    const edge = morph(gone, bw, bh, o.wall)
    for (let i = 0; i < N; i++) {
      if (cand[i] || gone[i] || !edge[i] || d[i] >= o.glow.maxD || !lit(i)) continue
      const g = ((y0 + ((i / bw) | 0)) * w + x0 + (i % bw)) * 3
      const p0 = plate[g], p1 = plate[g + 1], p2 = plate[g + 2]
      const f0 = p0 + ds[0][i], f1 = p1 + ds[1][i], f2 = p2 + ds[2][i]
      const k = (f0 * p0 + f1 * p1 + f2 * p2) / Math.max(1, p0 * p0 + p1 * p1 + p2 * p2)
      if (k < o.glow.k[0] || k > o.glow.k[1]) continue
      if ((Math.abs(f0 - k * p0) + Math.abs(f1 - k * p1) + Math.abs(f2 - k * p2)) / 3 < o.glow.r) cand[i] = 1
    }
  }
  // 1. 边：从她外面往里走，最多 rim 步，像背景的收掉（半分辨率的轮廓比她宽出来的那一圈）
  let frontier = []
  for (let i = 0; i < N; i++) {
    if (!cand[i]) continue
    if (neighbours(i).some((q) => q < 0 || gone[q])) frontier.push(i)
  }
  for (const p of frontier) gone[p] = 1
  for (let step = 1; step < o.rim && frontier.length; step++) {
    const next = []
    for (const p of frontier) for (const q of neighbours(p)) if (q >= 0 && cand[q] && !gone[q]) { gone[q] = 1; next.push(q) }
    frontier = next
  }
  // 2. 缝和圈（腿缝、呆毛绕出来的那一块）：剩下的「像背景」的像素连成片，够大、而且四周是和背景反差大的东西（腿、呆毛）才收。
  //    她身上碰巧和背景一个颜色的地方（深色头发前面是深色被子）四周还是差不多的颜色，反差小——那是她，挖了会透出后面家具的线条。
  const seen = new Uint8Array(N), stack = new Int32Array(N), stamp = new Int32Array(N)
  const outside = Uint8Array.from(gone), nearOutside = morph(outside, bw, bh, o.wall)
  let id = 0
  for (let s = 0; s < N; s++) {
    if (!cand[s] || gone[s] || seen[s]) continue
    id++
    let top = 0, open = false, shallow = 0, exact = 0
    const members = []
    stack[top++] = s; seen[s] = 1
    while (top) {
      const p = stack[--top]; members.push(p)
      if (nearOutside[p]) shallow++
      if (d[p] < o.lo) exact++
      for (const q of neighbours(p)) {
        if (q < 0 || outside[q]) { open = true; continue }
        if (cand[q] && !gone[q] && !seen[q]) { seen[q] = 1; stack[top++] = q }
      }
    }
    if (members.length < o.minGap) continue
    // 缝通到外面（腿缝），或者离外面只隔一层薄的（呆毛绕出来的圈）；被她厚厚围在里面的多半是她身上同色的地方——
    // 除非里面有不少像素和背景一模一样（差 < lo：脚下的影子把腿缝的下口封住了，缝里看到的还是地板）
    if (!open && shallow * 2 < members.length && exact < members.length * o.exact) continue
    // 四周 3 个像素里她的差（已经收掉的那一侧算反差大：缝通到外面）
    const around = []
    let ring = members
    for (let step = 0; step < 3; step++) {
      const next = []
      for (const p of ring) for (const q of neighbours(p)) {
        if (q < 0) { around.push(255); continue }
        if (stamp[q] === id || (cand[q] && !gone[q])) continue
        stamp[q] = id
        if (gone[q]) around.push(255); else { around.push(d[q]); next.push(q) }
      }
      ring = next
    }
    around.sort((a, b) => a - b)
    if (around.length && around[around.length >> 1] < o.edge) continue
    for (const p of members) gone[p] = 1
  }
  // 收掉的地方透明。紧挨着它的 band 个像素是她和背景混出来的颜色（片子的边是糊的）：背景是亮的，这一圈就是一道亮边，
  // 透明度再低也看得见。按「这个像素 = a·她 + (1−a)·背景」解出 a，颜色换成她自己的（往里隔一圈取最近的实心像素的平均）。
  // 细的东西（呆毛、手指）里面没有实心像素，退回按差过渡。
  const near = morph(gone, bw, bh, o.band)
  const full = (i) => ((y0 + ((i / bw) | 0)) * w + x0 + (i % bw))
  for (let i = 0; i < gone.length; i++) {
    if (!near[i]) continue
    const g = full(i)
    if (gone[i]) { weight[g] = 0; continue }
    if (weight[g] <= EPS) continue
    const x = i % bw, y = (i / bw) | 0
    let n = 0, F0 = 0, F1 = 0, F2 = 0
    for (const R of [o.band + 1, o.band + 3]) {
      for (let yy = Math.max(0, y - R); yy <= Math.min(bh - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(bw - 1, x + R); xx++) {
        const q = yy * bw + xx
        if (near[q] || weight[full(q)] < 0.9) continue
        const fq = full(q) * 3
        F0 += frame[fq]; F1 += frame[fq + 1]; F2 += frame[fq + 2]; n++
      }
      if (n) break
    }
    const ramp = Math.min(1, Math.max(0, (d[i] - o.lo) / (o.hi - o.lo)))
    if (!n) { if (ramp < 1) weight[g] *= ramp; continue }
    F0 /= n; F1 /= n; F2 /= n
    const b0 = plate[g * 3], b1 = plate[g * 3 + 1], b2 = plate[g * 3 + 2]
    const e0 = F0 - b0, e1 = F1 - b1, e2 = F2 - b2
    const den = e0 * e0 + e1 * e1 + e2 * e2
    if (den < 300) { if (ramp < 1) weight[g] *= ramp; continue } // 她和背景差不多一个颜色：分不出来，按差过渡
    const a = Math.min(1, Math.max(0, ((frame[g * 3] - b0) * e0 + (frame[g * 3 + 1] - b1) * e1 + (frame[g * 3 + 2] - b2) * e2) / den))
    weight[g] *= a
    frame[g * 3] = Math.round(F0); frame[g * 3 + 1] = Math.round(F1); frame[g * 3 + 2] = Math.round(F2)
  }
  return weight
}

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

/**
 * 主体分割（tools/clips/lib/subject-mask.swift，系统自带的模型）和「与背景的差」合起来抠（subjectMatte）：
 * 模型管「哪里是她」——她身上碰巧和背景同色的地方、缝里带影子的地板、被片子照亮的墙和地，颜色上分不开，模型不看颜色；
 * 差管细节——模型会丢细长的东西（伸出去的手、呆毛），边也糊，这些用差补回来、抠准。
 *   strong：差 ≥ 这么多算「肯定不是背景」，和模型轮廓连着的补回来；宽度不到 2·thin + 1 个像素的细线不算；
 *   core：模型轮廓往里收这么多像素算实心（不看差，同色的地方也留着）；
 *   edge：轮廓外沿这么多像素是边，解 像素 = a·她 + (1−a)·背景，颜色换成她自己的（取 colour 个像素内实心像素的平均）；
 *   lo / hi：边上分不出来时（她和背景差不多一个颜色、旁边没有实心像素）按差过渡；
 *   outLo / outHi：模型轮廓以外、差又不大的边再压一道（不然头顶被照亮的墙又进来）；
 *   near：模型说是她、但离粗轮廓（herMatte）超过这么多像素的不要（没动过的家具被模型连着她一起圈进来）；
 *   minCover：一个主体至少盖住粗轮廓这么大一部分才可能是她；
 *   minShare：它自己至少这么大一部分落在粗轮廓里才是「干净」的她。不到的是模型把她和别的东西圈成了一个（她站在地毯上，
 *     整块地毯都算进来）——不整帧放弃（那样这一帧退回按差抠，影子和光斑又回来，播放时闪一下），用上一帧的她把多出来的剔掉：
 *     离上一帧的她 gateNear 个像素以内照收，gateFar 以内要和背景反差大才收，再远的不要（相邻两帧她只动几个像素）；
 *     这种帧实心多往里收 gateCore 个像素，靠边的交给差去定（她刚挪开的那一条是背景）。模型一帧都没认出她时也这么沿用上一帧。
 *   lostShare：上一帧她很里面的地方（往里 gateFar 个像素）这一帧有这么大一部分模型说不是她，算模型漏了一块，把上一帧的轮廓补进来。
 *   reach：用差补回来的只到模型轮廓外这么多像素；shade：什么算「像影子」（见 subjectMatte 里的 shade）；
 *   doubtStrong：两遍识别只有一遍说是她的一片，至少这么大一部分有证据（和背景反差大、又不像影子）才留；
 *   newGap / newThick / newStrong：只有一遍识别可用时，模型多圈进来的整块怎么剔（见 subjectMatte）。
 * 2026-11-12（用户：「压根儿没抠干净……每一帧都把她完完整整地抠出来，不附带任何其他的背景」）：
 *   模型整幅画面认一遍会漏掉她举起来的手臂、呆毛（她在画面里太小）——kf-import 把她那一块裁出来再认一遍（subjectLabelsAt），
 *   两遍并起来（joinSubjects）；手臂不再靠「和背景反差大、又连着她」去补，所以补回来的范围收到 reach 个像素：
 *   原来不限范围，书架上被片子画变形的相框、她投在柜子上的影子、脚下的影子一帧连得上一帧连不上，就是她身边一块一块地闪。
 */
export const MATTE_SUBJECT = Object.freeze({ strong: 30, core: 4, edge: 2, colour: 3, lo: 6, hi: 16, outLo: 20, outHi: 45, near: 4, minShare: 0.5, minCover: 0.15, gateNear: 2, gateFar: 12, gateCore: 4, lostShare: 0.08, movedMin: 150, movedMinHome: 24, movedHome: 16, movedWeak: 10, movedClose: 16, mergedMin: 0.7, thin: 1, reach: 6, newGap: 4, newThick: 6, newStrong: 0.5, doubtStrong: 0.25, shade: Object.freeze([0.45, 1.02, 0.15]) })

/**
 * 模型给的标签图（0 = 背景，n = 第 n 个主体）里哪些是她：盖住粗轮廓（herMatte 的 weight > 0.5）不少的那些。
 * merged = 选出来的主体有一半以上在粗轮廓外面（她和地毯之类被圈成了一个），要拿上一帧的她去剔（subjectMatte 的 prev）。
 * 没有一个主体盖得住粗轮廓（模型没认出她）返回 null，这一帧退回 refineMatte。
 * @returns {{ mask: Uint8Array, merged: boolean } | null} mask 是 0/1
 */
export function pickSubject(labels, weight, o = MATTE_SUBJECT) {
  const area = new Map(), inside = new Map()
  let coarse = 0
  for (let i = 0; i < labels.length; i++) {
    const on = weight[i] > 0.5
    if (on) coarse++
    const l = labels[i]
    if (!l) continue
    area.set(l, (area.get(l) ?? 0) + 1)
    if (on) inside.set(l, (inside.get(l) ?? 0) + 1)
  }
  const keep = new Set([...area.keys()].filter((l) => (inside.get(l) ?? 0) >= coarse * o.minCover))
  if (!keep.size) return null
  let total = 0, covered = 0
  for (const l of keep) { total += area.get(l); covered += inside.get(l) }
  const mask = new Uint8Array(labels.length)
  for (let i = 0; i < mask.length; i++) mask[i] = keep.has(labels[i]) ? 1 : 0
  return { mask, merged: covered < total * o.minShare }
}

/**
 * 两遍识别（整幅画面一遍、把她那块裁出来再一遍）各自选出来的她并成一张：两遍都说是她的记 1，只有一遍说是的记 2
 * （subjectMatte 里按片看证据，没证据的整片不要）。有一遍把她和别的东西圈在一起（merged）就只用另一遍；
 * 两遍都圈在一起、或者只有一遍认出她，原样用那一遍（先整幅的）。都没认出她返回 null。
 * @param {{ mask: Uint8Array, merged: boolean } | null} a 整幅画面那一遍（pickSubject 的结果）
 * @param {{ mask: Uint8Array, merged: boolean } | null} b 裁出来那一遍
 * @returns {{ mask: Uint8Array, merged: boolean, both: boolean } | null}
 */
export function joinSubjects(a, b) {
  const okA = Boolean(a) && !a.merged, okB = Boolean(b) && !b.merged
  if (okA && okB) {
    const mask = new Uint8Array(a.mask.length)
    for (let i = 0; i < mask.length; i++) mask[i] = a.mask[i] && b.mask[i] ? 1 : a.mask[i] || b.mask[i] ? 2 : 0
    return { mask, merged: false, both: true }
  }
  const one = okA ? a : okB ? b : a ?? b
  return one ? { mask: one.mask, merged: one.merged, both: false } : null
}

/**
 * 原地重写一帧的权重：weight 是 herMatte 的粗轮廓，subject 是 pickSubject 选出来的她（0/1，w×h），frame、plate 同 refineMatte。
 * subject 里的 2（joinSubjects：两遍识别只有一遍说是她）整片和背景没什么反差的不要。
 * 边上那一圈的颜色也会原地改（frame）。prev（0/1，w×h，可选）：上一帧抠出来的她——
 *   merged = true（pickSubject 说她和别的东西圈在一起）：用它剔掉多圈进来的东西；
 *   subject 传 null（这一帧模型没认出她）：只靠它，她在上一帧的位置附近；
 *   都不是：模型说了算，但这一帧比上一帧突然丢了 lostShare 以上的身子时把上一帧的轮廓补进来。
 * subject 和 prev 至少要有一个。info（可选）：填上 { patched, gated, carried, trimmed } 说这一帧走的哪条路（trimmed：剔掉了多少像素）
 * （carried：没用模型，沿用上一帧——包括 merged 的主体和上一帧的她重合不到 mergedMin 的时候）。
 * moved = true 或一个框 { x1, y1, x2, y2 }（这件家具待的地方：只管框里的，框里露出来的地板也算，不管像不像影子；背景要传「家具在原位」的样子）：和她不连着、但和背景反差大的整片（≥ movedMin 个像素，不像影子）也留下，片与片之间 movedClose 个像素以内的缝填实——片子里家具会动的时候用（kf-import --moved keep）。
 * @returns {Float32Array} 同一个 weight
 */
export function subjectMatte(weight, frame, plate, w, h, subject, o = MATTE_SUBJECT, prev = null, merged = false, info = null, moved = false) {
  if (!subject && !prev) throw new Error('subjectMatte: subject 和 prev 至少要有一个')
  const EPS = 0.01
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (weight[y * w + x] > EPS) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return weight
  const pad = o.near + o.edge + 1
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad)
  // 会动的家具平时待的那一块（moved 给了框）整个算进来：粗轮廓不一定盖得到那里露出来的地板
  const home = moved && typeof moved === 'object' ? moved : null
  if (home) { x0 = Math.max(0, Math.min(x0, home.x1)); y0 = Math.max(0, Math.min(y0, home.y1)); x1 = Math.min(w - 1, Math.max(x1, home.x2)); y1 = Math.min(h - 1, Math.max(y1, home.y2)) }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, N = bw * bh
  const full = (i) => (y0 + ((i / bw) | 0)) * w + x0 + (i % bw)
  const inHome = (i) => { if (!home) return false; const x = x0 + (i % bw), y = y0 + ((i / bw) | 0); return x >= home.x1 && x <= home.x2 && y >= home.y1 && y <= home.y2 }
  const d = new Float32Array(N), diff = new Float32Array(N)
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < bh; y++) {
      let p = ((y0 + y) * w + x0) * 3 + c
      for (let x = 0; x < bw; x++, p += 3) diff[y * bw + x] = frame[p] - plate[p]
    }
    const b = boxBlur(diff, bw, bh, 1)
    for (let i = 0; i < N; i++) d[i] += Math.abs(b[i]) / 3
  }
  const support = new Uint8Array(N)
  for (let i = 0; i < N; i++) support[i] = weight[full(i)] > EPS ? 1 : 0
  const nearSupport = morph(support, bw, bh, o.near)
  // 她 = 模型说是她、又挨着粗轮廓的地方；再把连着的、和背景反差大的补回来（手、呆毛、手里的书）
  const her = new Uint8Array(N), strong = new Uint8Array(N), model = new Uint8Array(N)
  const stack = new Int32Array(N)
  let top = 0
  let gateNear = null, gateFar = null, patch = false
  const sub = (i) => (subject ? subject[full(i)] : 0)
  if (prev) {
    const was = new Uint8Array(N)
    for (let i = 0; i < N; i++) was[i] = prev[full(i)] ? 1 : 0
    gateNear = morph(was, bw, bh, o.gateNear); gateFar = morph(was, bw, bh, o.gateFar)
    // 模型这一帧突然丢了一大块（上一帧她很里面的地方，这一帧粗轮廓里还有、模型却说不是她——深色头发在深色床前面，
    // 模型偶尔漏掉一帧，差也补不回来）：把上一帧的轮廓补进来，不然那一块闪一下
    if (subject && !merged) {
      const deep = morph(was, bw, bh, -o.gateFar)
      let n = 0, lost = 0
      for (let i = 0; i < N; i++) if (deep[i] && support[i]) { n++; if (!sub(i)) lost++ }
      patch = n > 0 && lost > n * o.lostShare
    }
  }
  // 「圈在一起」的主体其实没圈住她（模型这一帧认的是桌子、地毯，只是蹭到她的边）：它和上一帧的她重合太少，当成没认出她，沿用上一帧
  if (prev && subject && merged) {
    let was = 0, hit = 0
    for (let i = 0; i < N; i++) if (prev[full(i)] && support[i]) { was++; if (sub(i)) hit++ }
    if (hit < was * o.mergedMin) { subject = null; merged = false }
  }
  const gated = Boolean(prev) && (merged || !subject)
  // 「反差大」只认成片的：一两个像素宽的细线（家具的边——片子和底图差一两个像素、笔记本屏幕的边框）不算，
  // 不然她身边的笔记本、桌沿描着一圈片子里亮着灯的边
  const raw = new Uint8Array(N)
  for (let i = 0; i < N; i++) raw[i] = (support[i] || inHome(i)) && d[i] >= o.strong ? 1 : 0
  const thick = morph(morph(raw, bw, bh, -o.thin), bw, bh, o.thin)
  for (let i = 0; i < N; i++) strong[i] = raw[i] && thick[i] ? 1 : 0
  let extra = null, trimmed = 0
  // 像影子：见 shadeLike
  const shade = (i) => shadeLike(frame, plate, full(i), o.shade)
  // 「是她」的证据：和背景反差大、又不像影子
  const hot = new Uint8Array(N)
  for (let i = 0; i < N; i++) hot[i] = strong[i] && !shade(i) ? 1 : 0
  // 一片一片地数（4 邻接）：从 seeds 里的像素出发、沿 inside 连成的每一片，有证据的像素不到 need 这么大一部分就整片记进 extra
  const dropWeak = (seeds, inside, need) => {
    const seen = new Uint8Array(N)
    for (let s0 = 0; s0 < N; s0++) {
      if (!seeds[s0] || seen[s0]) continue
      const members = []
      let hits = 0
      top = 0; stack[top++] = s0; seen[s0] = 1
      while (top) {
        const p = stack[--top]; members.push(p); if (hot[p]) hits++
        const x = p % bw, y = (p / bw) | 0
        for (const q of [x > 0 ? p - 1 : -1, x < bw - 1 ? p + 1 : -1, y > 0 ? p - bw : -1, y < bh - 1 ? p + bw : -1]) {
          if (q >= 0 && inside[q] && !seen[q]) { seen[q] = 1; stack[top++] = q }
        }
      }
      if (hits >= members.length * need) continue
      extra ??= new Uint8Array(N)
      for (const p of members) extra[p] = 1
      trimmed += members.length
    }
  }
  // 两遍识别（joinSubjects）只有一遍说是她的地方：整片没什么证据的不要——一遍把地毯、被子圈进来，另一遍没有
  let joined = false
  if (subject) {
    const doubt = new Uint8Array(N)
    for (let i = 0; i < N; i++) if (sub(i) === 2) { doubt[i] = 1; joined = true }
    if (joined) dropWeak(doubt, doubt, o.doubtStrong)
  }
  // 模型这一帧多圈进来一整块（她脚下的地毯、床沿的被子、她的影子——只圈进来一两帧，播起来就是闪一下）：
  // 离上一帧的她 newGap 个像素以外、又厚（往里收 newThick 个像素还有剩）的一片，相邻两帧她挪不出这么大一块；
  // 这一片里和背景反差大的不到 newStrong 就剔掉（像影子的不算反差大）。反差大的留着——那是她刚拿起来的书之类真在动的东西。
  // 只在这一帧只有一遍识别可用时这么剔：两遍都说是她的地方不动——走路时后面那条腿在阴影里、和地毯一个颜色、
  // 一帧挪十几个像素，正好是「离上一帧远、厚、没反差」，剔了腿就缺一截（两遍都认的才是模型最可信的地方）。
  if (prev && subject && !merged && !joined && o.newThick > 0) {
    const fresh = new Uint8Array(N)
    const gap = morph(Uint8Array.from({ length: N }, (_, i) => (prev[full(i)] ? 1 : 0)), bw, bh, o.newGap)
    let any = false
    for (let i = 0; i < N; i++) if (sub(i) && nearSupport[i] && !gap[i]) { fresh[i] = 1; any = true }
    const deep = any ? morph(fresh, bw, bh, -o.newThick) : null
    if (deep && deep.includes(1)) dropWeak(deep, fresh, o.newStrong)
  }
  for (let i = 0; i < N; i++) {
    if (!nearSupport[i] || (extra && extra[i])) continue
    // 拿上一帧去剔 / 沿用上一帧：上一帧的她附近照收，再远一点要和背景反差大（她刚挪开的那一条背景留给下面的「边」按差去掉：这种帧实心收得更靠里）
    const around = prev ? gateNear[i] || (gateFar[i] && strong[i]) : false
    const on = !subject ? around : merged ? sub(i) && around : sub(i) || (patch && gateNear[i])
    if (!on) continue
    model[i] = 1; her[i] = 1; stack[top++] = i
  }
  if (info) { info.patched = patch; info.gated = gated; info.carried = !subject; info.trimmed = trimmed }
  // 补回来的只到模型轮廓外 reach 个像素（0 = 不限）：再远的不是她——书架上被片子画变了形的摆件、她投在柜子侧面的影子，
  // 一帧连得上一帧连不上，播起来就是她身边一块一块地闪。像影子的也不补（脚下那一圈）
  const reach = o.reach > 0 ? morph(model, bw, bh, o.reach) : null
  while (top) {
    const p = stack[--top]
    const x = p % bw, y = (p / bw) | 0
    for (const q of [x > 0 ? p - 1 : -1, x < bw - 1 ? p + 1 : -1, y > 0 ? p - bw : -1, y < bh - 1 ? p + bw : -1]) {
      if (q >= 0 && hot[q] && !her[q] && (!reach || reach[q])) { her[q] = 1; stack[top++] = q }
    }
  }
  // 片子里会动的家具（拉开的椅子、它原来待的那块地板）：和她不连着、但和背景反差大的一整片，也要从片子里留下——
  // 不然房间里的椅子还在原地，片子里拉开的椅子又没画出来。零星的小片不算，影子也不算（脚下那一圈）。
  // 椅子刚挪开一点的时候，和背景不一样的只有它的边和它让出来的缝，是一条一条的；只留这几条，底下房间里的椅子还透着，
  // 看上去是两把椅子叠在一起（2026-11-12 用户：「拽凳子的时候椅子有残影」）——把这些条之间填实（闭运算 movedClose），
  // 整块都用片子里的画面盖住（forced：不管和背景有没有反差都算实心）。
  let forced = null
  if (moved) {
    const seen = new Uint8Array(N), mv = new Uint8Array(N)
    let any = false
    // moved 给了框（{ x1, y1, x2, y2 }，整幅画面的坐标，含两头）：这件家具平时待的地方、挪动时到得了的范围。框里和背景不一样的都算——
    // 家具挪走以后露出来的地板比家具暗，颜色上和「影子」分不开，只能靠位置认；框外面的一概不留
    // 框里的门槛低一些（movedHome）：椅子腿和它让出来的深色地板差不到 strong；一两个像素宽的细线照样不算
    let cand = strong
    if (home) {
      const low = new Uint8Array(N)
      for (let i = 0; i < N; i++) low[i] = inHome(i) && d[i] >= o.movedHome ? 1 : 0
      const lowThick = morph(morph(low, bw, bh, -o.thin), bw, bh, o.thin)
      // 给了框就只管框里的：框外面离她不远的深色影子反差也大，会被当成家具留下
      cand = Uint8Array.from(low, (v, i) => (v && lowThick[i] ? 1 : 0))
    }
    for (let s0 = 0; s0 < N; s0++) {
      if (!cand[s0] || her[s0] || seen[s0]) continue
      const members = []
      let hits = 0, atHome = 0
      top = 0; stack[top++] = s0; seen[s0] = 1
      while (top) {
        const p = stack[--top]; members.push(p); if (inHome(p)) { hits++; atHome++ } else if (hot[p]) hits++
        const x = p % bw, y = (p / bw) | 0
        for (const q of [x > 0 ? p - 1 : -1, x < bw - 1 ? p + 1 : -1, y > 0 ? p - bw : -1, y < bh - 1 ? p + bw : -1]) {
          if (q >= 0 && cand[q] && !her[q] && !seen[q]) { seen[q] = 1; stack[top++] = q }
        }
      }
      // 框里的小片也要（椅子腿让出来的地板是几条细的，各自不到 movedMin）
      const least = atHome * 2 >= members.length ? o.movedMinHome : o.movedMin
      if (members.length >= least && hits >= members.length * o.newStrong) { for (const p of members) mv[p] = 1; any = true }
    }
    if (any) {
      // 从这些片往外，连着的、和背景差得不多但确实不一样的（≥ movedWeak，不像影子）也算：深色椅子腿挪开后露出深色地板，差不到 strong
      // 只往外找 movedClose 个像素：片子里整片地板的光会变（台灯照过来），差也过得了 movedWeak，不拦着会一路漫到地毯上
      const reachMv = morph(mv, bw, bh, o.movedClose)
      top = 0
      for (let i = 0; i < N; i++) if (mv[i]) stack[top++] = i
      while (top) {
        const p = stack[--top]
        const x = p % bw, y = (p / bw) | 0
        for (const q of [x > 0 ? p - 1 : -1, x < bw - 1 ? p + 1 : -1, y > 0 ? p - bw : -1, y < bh - 1 ? p + bw : -1]) {
          if (q >= 0 && !mv[q] && !her[q] && reachMv[q] && d[q] >= o.movedWeak && (home ? inHome(q) : !shade(q))) { mv[q] = 1; stack[top++] = q }
        }
      }
      forced = o.movedClose > 0 ? morph(morph(mv, bw, bh, o.movedClose), bw, bh, -o.movedClose) : mv
      for (let i = 0; i < N; i++) { if (mv[i]) forced[i] = 1; else if (home && forced[i] && !inHome(i)) forced[i] = 0 }
      for (let i = 0; i < N; i++) if (forced[i]) her[i] = 1
    }
  }
  const core = morph(model, bw, bh, -(gated || patch ? o.core + o.gateCore : o.core)), inner = morph(her, bw, bh, -o.edge), outer = morph(her, bw, bh, o.edge)
  const solid = new Uint8Array(N)
  for (let i = 0; i < N; i++) solid[i] = core[i] || (inner[i] && (strong[i] || (forced && forced[i]))) ? 1 : 0
  for (let i = 0; i < N; i++) {
    const g = full(i)
    if (solid[i]) { weight[g] = 1; continue }
    if (!outer[i]) { weight[g] = 0; continue }
    // 边：她自己的颜色 = 旁边实心像素的平均
    const x = i % bw, y = (i / bw) | 0
    let n = 0, F0 = 0, F1 = 0, F2 = 0
    for (let yy = Math.max(0, y - o.colour); yy <= Math.min(bh - 1, y + o.colour); yy++) for (let xx = Math.max(0, x - o.colour); xx <= Math.min(bw - 1, x + o.colour); xx++) {
      const q = yy * bw + xx
      if (!solid[q]) continue
      const fq = full(q) * 3
      F0 += frame[fq]; F1 += frame[fq + 1]; F2 += frame[fq + 2]; n++
    }
    let a = Math.min(1, Math.max(0, (d[i] - o.lo) / (o.hi - o.lo)))
    if (n) {
      F0 /= n; F1 /= n; F2 /= n
      const b0 = plate[g * 3], b1 = plate[g * 3 + 1], b2 = plate[g * 3 + 2]
      const e0 = F0 - b0, e1 = F1 - b1, e2 = F2 - b2
      const den = e0 * e0 + e1 * e1 + e2 * e2
      if (den >= 300) {
        a = Math.min(1, Math.max(0, ((frame[g * 3] - b0) * e0 + (frame[g * 3 + 1] - b1) * e1 + (frame[g * 3 + 2] - b2) * e2) / den))
        frame[g * 3] = Math.round(F0); frame[g * 3 + 1] = Math.round(F1); frame[g * 3 + 2] = Math.round(F2)
      }
    }
    if (!model[i] && !strong[i]) a *= Math.min(1, Math.max(0, (d[i] - o.outLo) / (o.outHi - o.outLo)))
    weight[g] = a
  }
  // 粗轮廓里、这块以外的（没有：粗轮廓都在这块里）不用管
  return weight
}

/**
 * 时间上稳一稳：每帧是单独抠的，她的发梢、头饰边缘这些地方边界一帧收进去一点、一帧放出来一点，播起来就是一小块一小块地闪
 * （2026-11-12 用户录屏：「身体的某处总是会快速的频闪」）。拿前后几帧夹一下这一帧的权重——取这几帧的中位数：
 *   掉了的（前后多数有、这一帧没有）补到中位数；
 *   冒出来的（前后多数没有、这一帧有）压到中位数——但这一帧那里和背景反差大（≥ strong）就留着：
 *   那是她动得快的细东西（呆毛、手指），前后几帧已经不在这个位置了。
 * 成片的变化（宽 2·thin + 1 个像素以上）另算：多半是她的手脚在动——走路时后面那条腿一帧一个位置，和地毯反差又小，
 * 按上面的规则会被当成「冒出来一帧」整条压掉（第一版就是这样，腿一截一截地消失）。成片的只看那里这一帧是不是背景
 * （和背景差不到 same）：冒出来的是背景就压掉，掉了的不是背景就补上。
 * 她正常移动时边界是一路推过去的（0,0,1,1,1），中位数就是这一帧自己，不受影响。
 * around 是前后各 1 帧或各 2 帧的权重（2 个或 4 个；各 2 帧能压掉连着闪两帧的），cur 是这一帧的，frame、plate 是这一帧的 rgb 和干净背景。
 * 返回新的权重，不改传进来的。
 */
export const STEADY = Object.freeze({ strong: MATTE_SUBJECT.strong, thin: 2, step: 0.25, same: 10, shade: MATTE_SUBJECT.shade })
/** 第 i 个像素像不像影子：三个通道按差不多的比例一起暗下去（背景 × k，lo < k < hi，三个通道的比例相差不到 spread）。range = [lo, hi, spread] */
export function shadeLike(frame, plate, i, range = MATTE_SUBJECT.shade) {
  const g = i * 3
  const r0 = frame[g] / Math.max(1, plate[g]), r1 = frame[g + 1] / Math.max(1, plate[g + 1]), r2 = frame[g + 2] / Math.max(1, plate[g + 2])
  const k = (r0 + r1 + r2) / 3
  return k > range[0] && k < range[1] && Math.max(r0, r1, r2) - Math.min(r0, r1, r2) < range[2]
}

export function steadyWeight(around, cur, frame, plate, w, h, o = STEADY) {
  const out = Float32Array.from(cur)
  const n = around.length
  if (!n) return out
  const v = new Float32Array(n + 1), mid = n >> 1
  const med = new Float32Array(cur.length)
  const up = new Uint8Array(cur.length), down = new Uint8Array(cur.length)
  let ups = 0, downs = 0
  for (let i = 0; i < out.length; i++) {
    const c = cur[i]
    let same = true
    for (let k = 0; k < n; k++) { const x = around[k][i]; v[k] = x; if (x !== c) same = false }
    if (same) { med[i] = c; continue }
    v[n] = c
    v.sort()
    const m = v[mid]
    med[i] = m
    if (m - c > o.step) { up[i] = 1; ups++ } else if (c - m > o.step) { down[i] = 1; downs++ }
  }
  // 成片的变化不动：开运算留下厚的，再往外放一圈把它的软边也护住
  const thick = (bin, count) => (count ? morph(morph(morph(bin, w, h, -o.thin), w, h, o.thin), w, h, o.thin) : null)
  const keepUp = thick(up, ups), keepDown = thick(down, downs)
  const diff = (i) => { const p = i * 3; return (Math.abs(frame[p] - plate[p]) + Math.abs(frame[p + 1] - plate[p + 1]) + Math.abs(frame[p + 2] - plate[p + 2])) / 3 }
  for (let i = 0; i < out.length; i++) {
    const c = cur[i], m = med[i]
    if (c < m) {
      // 成片地掉了一帧：那里这一帧确实就是背景（和背景差不到 same）才由它掉——腿迈过去露出来的地板；
      // 不然是模型这一帧漏了一块（头上的鳍、发梢），补回来
      if (!keepUp || !keepUp[i] || diff(i) >= o.same) out[i] = m
    } else if (c > m) {
      const d = diff(i)
      // 成片地冒出一帧：和背景看得出差别的留着（她的腿这一帧正好迈到这儿）；和背景一样、或者只是背景暗了一些（影子）的
      // 是模型多圈了一块（她坐下那一帧脚边的地毯），压掉
      if (keepDown && keepDown[i] ? d < o.same || shadeLike(frame, plate, i, o.shade) : d < o.strong) out[i] = m
    }
  }
  return out
}
