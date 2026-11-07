/**
 * 原始像素上的纯函数（不碰文件、不调 ffmpeg）：灰度、找对齐位置、绿幕抠像、透明区域边界、混合。
 * room.mjs / anim.mjs 用；tests/clips.test.mjs 直接测。
 *
 * 绿幕抠像改写自 PC2005-cloud/dsh-pet（MIT）的 scripts/chroma_step02.py：按 HSV 色相判背景——
 * 只认“绿色色相 + 足够饱和/明度”的像素，蓝头发、白围裙不会被误抠（以绿幕为圆心的色度距离会把青蓝色也圈进去）。
 * 在它的基础上加了去绿边（despill）和把全透明像素的颜色清零（4:2:0 色度下采样时不往边上渗绿）。
 */

/** rgb24 → 灰度（BT.601 权重），Uint8Array。 */
export function toGray(rgb, width, height) {
  const out = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < out.length; i++, p += 3) out[i] = (rgb[p] * 77 + rgb[p + 1] * 150 + rgb[p + 2] * 29) >> 8
  return out
}

function sample(img, iw, ih, x, y) {
  if (x < 0 || y < 0 || x > iw - 1 || y > ih - 1) return 0 // 画面外当黑边
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const x1 = Math.min(iw - 1, x0 + 1), y1 = Math.min(ih - 1, y0 + 1)
  const fx = x - x0, fy = y - y0
  const a = img[y0 * iw + x0], b = img[y0 * iw + x1], c = img[y1 * iw + x0], d = img[y1 * iw + x1]
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
}

/** ref（rw×rh）和 img 里矩形 rect 采样出来的画面差多少：平均绝对差（0–255）。step 隔几个像素采一次。 */
export function rectCost(ref, rw, rh, img, iw, ih, rect, step = 1) {
  const sx = rect.w / rw, sy = rect.h / rh
  let sum = 0, n = 0
  for (let j = 0; j < rh; j += step) {
    const y = rect.y + (j + 0.5) * sy - 0.5
    for (let i = 0; i < rw; i += step) {
      sum += Math.abs(ref[j * rw + i] - sample(img, iw, ih, rect.x + (i + 0.5) * sx - 0.5, y))
      n++
    }
  }
  return sum / n
}

/**
 * 在 img 里找和 ref 最像的矩形（宽高比 = ref 的）：围绕 center 缩放 ±scaleSpan、平移 ±shiftSpan（img 像素）暴力搜。
 * @returns {{ x: number, y: number, w: number, h: number, cost: number, scale: number, dx: number, dy: number }}
 */
export function searchRect(ref, rw, rh, img, iw, ih, center, { scaleSpan = 0.06, scaleStep = 0.01, shiftSpan, shiftStep, sampleStep = 2, base = center } = {}) {
  const cx0 = center.x + center.w / 2, cy0 = center.y + center.h / 2
  let best = null
  const steps = (span, stepSize) => { const out = []; for (let v = -span; v <= span + 1e-9; v += stepSize) out.push(v); return out }
  for (const ds of steps(scaleSpan, scaleStep)) {
    const w = center.w * (1 + ds), h = center.h * (1 + ds)
    for (const dy of steps(shiftSpan, shiftStep)) {
      for (const dx of steps(shiftSpan, shiftStep)) {
        const rect = { x: cx0 + dx - w / 2, y: cy0 + dy - h / 2, w, h }
        const cost = rectCost(ref, rw, rh, img, iw, ih, rect, sampleStep)
        if (!best || cost < best.cost - 1e-9) best = { ...rect, cost }
      }
    }
  }
  best.scale = best.w / base.w
  best.dx = best.x + best.w / 2 - (base.x + base.w / 2)
  best.dy = best.y + best.h / 2 - (base.y + base.h / 2)
  return best
}

/**
 * 在原分辨率上把 rect 再抠准一点（亚像素）：ref 是和 rect 差不多大的灰度图；先 ±2 像素步长 0.5，再 ±0.5 步长 0.125。
 * base 是“预期位置”（fitRect），只用来算返回值里的 scale/dx/dy。
 */
export function refineRect(ref, rw, rh, img, iw, ih, rect, base) {
  const a = searchRect(ref, rw, rh, img, iw, ih, rect, { scaleSpan: 0.004, scaleStep: 0.001, shiftSpan: 2, shiftStep: 0.5, sampleStep: 3, base })
  return searchRect(ref, rw, rh, img, iw, ih, a, { scaleSpan: 0.0005, scaleStep: 0.00025, shiftSpan: 0.5, shiftStep: 0.125, sampleStep: 2, base })
}

/** 宽高比 aspect 的画面按 contain 放进 iw×ih（居中）时的位置。 */
export function fitRect(iw, ih, aspect) {
  if (iw / ih > aspect) { const w = ih * aspect; return { x: (iw - w) / 2, y: 0, w, h: ih } }
  const h = iw / aspect
  return { x: 0, y: (ih - h) / 2, w: iw, h }
}

/** 灰度图缩小（区域平均），找对齐时先粗后细用。 */
export function shrinkGray(img, iw, ih, ow, oh) {
  const out = new Uint8Array(ow * oh)
  const sx = iw / ow, sy = ih / oh
  for (let j = 0; j < oh; j++) {
    const y0 = Math.floor(j * sy), y1 = Math.max(y0 + 1, Math.floor((j + 1) * sy))
    for (let i = 0; i < ow; i++) {
      const x0 = Math.floor(i * sx), x1 = Math.max(x0 + 1, Math.floor((i + 1) * sx))
      let sum = 0
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += img[y * iw + x]
      out[j * ow + i] = Math.round(sum / ((y1 - y0) * (x1 - x0)))
    }
  }
  return out
}

/**
 * 先粗后细找 ref 在 img 里的位置：粗搜用缩小一半的 ref、步长大；细搜在最好的结果附近。
 * @param {Uint8Array} ref 灰度 rw×rh（建议 384×256 左右）
 * @param {Uint8Array} img 灰度 iw×ih（视频首帧）
 * @param {{ x, y, w, h }} start 起点（通常是 fitRect）
 */
export function alignTo(ref, rw, rh, img, iw, ih, start, { scaleSpan = 0.06, shiftFrac = 0.06 } = {}) {
  const cw = Math.round(rw / 2), ch = Math.round(rh / 2)
  const coarseRef = shrinkGray(ref, rw, rh, cw, ch)
  const coarseStep = start.w / cw * 2
  const coarse = searchRect(coarseRef, cw, ch, img, iw, ih, start, { scaleSpan, scaleStep: 0.01, shiftSpan: Math.ceil(start.w * shiftFrac / coarseStep) * coarseStep, shiftStep: coarseStep, sampleStep: 2 })
  const fineStep = start.w / rw / 2
  return searchRect(ref, rw, rh, img, iw, ih, coarse, { scaleSpan: 0.01, scaleStep: 0.0025, shiftSpan: coarseStep, shiftStep: Math.max(fineStep, coarseStep / 8), sampleStep: 2, base: start })
}

// ───────────────────────── 绿幕抠像 ─────────────────────────

/**
 * hueMin–hueMax（两边 feather 度渐变）、satMin、valMin：哪些像素算“绿的”（dsh-pet 的 HSV 判定）；
 * clear / solid：绿得多厉害算全透明 / 全不透明，按“绿超出量” g − max(r, b) 和背景的比例算（软边）。
 */
export const KEY_DEFAULTS = Object.freeze({ hueMin: 70, hueMax: 170, feather: 6, satMin: 0.15, valMin: 0.15, clear: 0.85, solid: 0.1, bg: Object.freeze([0, 255, 0]) })

/** 画面边上一圈的绿幕颜色（中位数），抠像按它反推边上像素原来的颜色。 */
export function sampleBackground(rgb, width, height, strip = 8) {
  const rs = [], gs = [], bs = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y >= strip && y < height - strip && x >= strip && x < width - strip) continue
      const p = (y * width + x) * 3
      if (rgb[p + 1] > rgb[p] && rgb[p + 1] > rgb[p + 2]) { rs.push(rgb[p]); gs.push(rgb[p + 1]); bs.push(rgb[p + 2]) }
    }
  }
  if (rs.length === 0) return null
  const median = (a) => a.sort((x, y) => x - y)[a.length >> 1]
  return [median(rs), median(gs), median(bs)]
}

/**
 * rgb24 绿幕帧 → rgba。先用 HSV 判“是不是绿的”（只认绿色色相 + 足够饱和/明度，蓝头发、白围裙不会被误抠），
 * 绿的像素再按绿超出量算透明度（边上半透明，不是一刀切的锯齿），半透明像素把背景绿减掉还原本来的颜色，
 * 剩下偏绿的去绿边（G 不超过 max(R, B)）；全透明像素颜色清零（4:2:0 色度下采样时不往边上渗绿）。
 */
export function chromaKey(rgb, width, height, options = {}) {
  const o = { ...KEY_DEFAULTS, ...options }
  const lo = o.hueMin - o.feather, hi = o.hueMax + o.feather
  const [br, bg, bb] = o.bg ?? KEY_DEFAULTS.bg
  const excessBg = Math.max(1, bg - Math.max(br, bb))
  const clear = o.clear * excessBg, solid = o.solid * excessBg
  const n = width * height
  const out = Buffer.alloc(n * 4)
  for (let i = 0, p = 0, q = 0; i < n; i++, p += 3, q += 4) {
    let r = rgb[p], g = rgb[p + 1], b = rgb[p + 2]
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    const delta = mx - mn
    let a = 1
    if (delta > 0 && mx === g) {
      const hue = 60 * ((b - r) / delta + 2) // 绿色主导时色相在 60–180
      if (delta / mx >= o.satMin && mx / 255 >= o.valMin && hue >= lo && hue <= hi) {
        const inHue = Math.min(1, Math.max(0, (hue - lo) / o.feather)) * Math.min(1, Math.max(0, (hi - hue) / o.feather))
        const excess = g - Math.max(r, b)
        const soft = excess >= clear ? 0 : excess <= solid ? 1 : (clear - excess) / (clear - solid)
        a = 1 - inHue * (1 - soft)
      }
    }
    if (a <= 0.004) { out[q + 3] = 0; continue }
    if (a < 1) { // 把背景绿按比例减掉：边上的像素 = a·她 + (1 − a)·绿
      r = Math.min(255, Math.max(0, (r - (1 - a) * br) / a))
      g = Math.min(255, Math.max(0, (g - (1 - a) * bg) / a))
      b = Math.min(255, Math.max(0, (b - (1 - a) * bb) / a))
    }
    if (g > Math.max(r, b)) g = Math.max(r, b)
    out[q] = Math.round(r); out[q + 1] = Math.round(g); out[q + 2] = Math.round(b); out[q + 3] = Math.round(a * 255)
  }
  return out
}

/**
 * 按这一帧自己边上一圈的绿幕颜色抠。有的模型生成到一半会把绿幕压暗（2026-11-08 即梦 Seedance 2.0 mini：
 * 首尾帧 rgb(0, 251, 4)、中间 rgb(3, 180, 3)），只用首帧采的颜色算透明度，中间的帧会留一层半透明的暗底。
 * 边上采不到绿（她把一圈都挡住了）就用 options.bg。
 */
export function chromaKeyFrame(rgb, width, height, options = {}, strip = 8) {
  const bg = sampleBackground(rgb, width, height, strip)
  return chromaKey(rgb, width, height, bg ? { ...options, bg } : options)
}

/**
 * rgba 里不透明（alpha > threshold）部分的边界和水平中位数（中位数不怕伸出去的手把中心拉偏，做法同 dsh-pet normalize_step03.py）。
 * @returns {{ x1: number, y1: number, x2: number, y2: number, medianX: number, count: number }|null} x2/y2 是最后一个像素（含）
 */
export function alphaBox(rgba, width, height, threshold = 10) {
  let x1 = width, y1 = height, x2 = -1, y2 = -1, count = 0
  const columns = new Uint32Array(width)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > threshold) {
        count++
        columns[x]++
        if (x < x1) x1 = x
        if (x > x2) x2 = x
        if (y < y1) y1 = y
        if (y > y2) y2 = y
      }
    }
  }
  if (!count) return null
  let acc = 0, medianX = x1
  for (let x = 0; x < width; x++) { acc += columns[x]; if (acc * 2 >= count) { medianX = x; break } }
  return { x1, y1, x2, y2, medianX, count }
}

/** 碰到画布哪几条边（离边不到 margin 像素）。 */
export function touchedEdges(box, width, height, margin = 1) {
  if (!box) return []
  const sides = []
  if (box.y1 < margin) sides.push('上边')
  if (box.x1 < margin) sides.push('左边')
  if (box.x2 > width - 1 - margin) sides.push('右边')
  if (box.y2 > height - 1 - margin) sides.push('下边')
  return sides
}

/** rgba 垫在纯色底上 → rgb24（比相似度、出对比图用）。 */
export function overBackground(rgba, width, height, bg = [128, 128, 128]) {
  const n = width * height
  const out = Buffer.alloc(n * 3)
  for (let i = 0, p = 0, q = 0; i < n; i++, p += 4, q += 3) {
    const a = rgba[p + 3] / 255
    out[q] = Math.round(rgba[p] * a + bg[0] * (1 - a))
    out[q + 1] = Math.round(rgba[p + 1] * a + bg[1] * (1 - a))
    out[q + 2] = Math.round(rgba[p + 2] * a + bg[2] * (1 - a))
  }
  return out
}

/** 两帧按 t 混合（t = 1 全是 b）：rgb24 直接线性插值；rgba 在预乘空间插值，避免边上发黑。 */
export function mix(a, b, t, channels = 3) {
  const out = Buffer.alloc(a.length)
  if (channels === 3) {
    for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i] + (b[i] - a[i]) * t)
    return out
  }
  for (let p = 0; p < a.length; p += 4) {
    const aa = a[p + 3] / 255, ba = b[p + 3] / 255
    const alpha = aa + (ba - aa) * t
    out[p + 3] = Math.round(alpha * 255)
    for (let c = 0; c < 3; c++) {
      const premul = a[p + c] * aa + (b[p + c] * ba - a[p + c] * aa) * t
      out[p + c] = alpha > 0 ? Math.round(Math.min(255, premul / alpha)) : 0
    }
  }
  return out
}

/** 头尾过渡：第 index 帧（共 total 帧）离开头/结尾不到 frames 帧时，该向静态图混多少（首帧、尾帧都是 1 = 完全是静态图）。 */
export function easeWeights(index, total, frames) {
  if (frames <= 0) return { head: 0, tail: 0 }
  const head = index < frames ? 1 - index / frames : 0
  const fromEnd = total - 1 - index
  const tail = fromEnd >= 0 && fromEnd < frames ? 1 - fromEnd / frames : 0
  return { head, tail }
}

/** 两张 rgb24 并排拼成一张（左 a 右 b），出“哪一帧不对”的对比图用。 */
export function sideBySide(a, b, width, height) {
  const out = Buffer.alloc(width * 2 * height * 3)
  for (let y = 0; y < height; y++) {
    a.copy(out, y * width * 6, y * width * 3, (y + 1) * width * 3)
    b.copy(out, y * width * 6 + width * 3, y * width * 3, (y + 1) * width * 3)
  }
  return out
}

/** 从 rgb24（channels=3）或 rgba（4）里裁出一块（box 是 x1,y1,x2,y2，含端点，会夹在画面里）。 */
export function cropPixels(buf, width, height, box, channels = 3) {
  const x1 = Math.max(0, Math.floor(box.x1)), y1 = Math.max(0, Math.floor(box.y1))
  const x2 = Math.min(width - 1, Math.ceil(box.x2)), y2 = Math.min(height - 1, Math.ceil(box.y2))
  const w = x2 - x1 + 1, h = y2 - y1 + 1
  const out = Buffer.alloc(w * h * channels)
  for (let y = 0; y < h; y++) buf.copy(out, y * w * channels, ((y1 + y) * width + x1) * channels, ((y1 + y) * width + x2 + 1) * channels)
  return { buf: out, width: w, height: h }
}

/** 两个框的并集，四周再放宽 margin。 */
export function unionBox(a, b, margin = 0) {
  const boxes = [a, b].filter(Boolean)
  if (!boxes.length) return null
  return {
    x1: Math.min(...boxes.map((o) => o.x1)) - margin, y1: Math.min(...boxes.map((o) => o.y1)) - margin,
    x2: Math.max(...boxes.map((o) => o.x2)) + margin, y2: Math.max(...boxes.map((o) => o.y2)) + margin,
  }
}

/** 一串帧号 → “3–7、12” 这样的区间文字。 */
export function frameRanges(indices) {
  const out = []
  for (const i of [...indices].sort((a, b) => a - b)) {
    const last = out.at(-1)
    if (last && i === last[1] + 1) last[1] = i
    else out.push([i, i])
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join('、')
}
