/**
 * 挂件动画的几何：动画画布（480×600，见 apps/widget/lib/sprites.mjs 的 ANIM_CANVAS）放在 16:9 绿幕图里的哪、
 * 姿势图怎么按挂件上的样子放进画布、AI 视频的首帧和参考图差了多少要怎么纠正裁切框。纯函数，tests/clips.test.mjs 直接测。
 */
import { ANIM_CANVAS, poseRect } from '../../../apps/widget/lib/sprites.mjs'

/** 绿幕图（给视频模型的首尾帧）1920×1080；画布放大 1.4 倍放在中间偏下：脚底约在 84%、头顶约 21%，左右 32.5%~67.5%。 */
export const GREEN = Object.freeze({ width: 1920, height: 1080, color: '0x00FF00' })
export const CANVAS_IN_GREEN = Object.freeze({ x: 624, y: 78, scale: 1.4 })

/** 画布在绿幕图里的裁切框（绿幕图像素）。 */
export function canvasCrop(canvas = ANIM_CANVAS, place = CANVAS_IN_GREEN) {
  return { x: place.x, y: place.y, w: canvas.width * place.scale, h: canvas.height * place.scale }
}

/** 姿势图在画布里的整数位置和大小（按挂件 object-fit: contain、底边居中；四舍五入到整像素）。 */
export function poseInCanvas(width, height, canvas = ANIM_CANVAS) {
  const r = poseRect(width, height, canvas)
  const w = Math.round(r.width), h = Math.round(r.height)
  return { x: Math.round(r.x + (r.width - w) / 2), y: Math.round(r.y + r.height) - h, w, h }
}

/** 姿势图在绿幕图里的位置和大小（直接从原图缩放过去，只缩一次）。 */
export function poseInGreen(width, height, canvas = ANIM_CANVAS, place = CANVAS_IN_GREEN) {
  const r = poseRect(width, height, canvas)
  const w = Math.round(r.width * place.scale), h = Math.round(r.height * place.scale)
  const x = Math.round(place.x + (r.x + r.width / 2) * place.scale - w / 2)
  const y = Math.round(place.y + (r.y + r.height) * place.scale - h)
  return { x, y, w, h }
}

/** 把 rgba 小图贴进 rgba 画布（整数偏移，超出画布的部分裁掉；画布是空的，直接覆盖）。 */
export function pasteRgba(canvas, cw, ch, img, iw, ih, x, y) {
  for (let j = 0; j < ih; j++) {
    const ty = y + j
    if (ty < 0 || ty >= ch) continue
    for (let i = 0; i < iw; i++) {
      const tx = x + i
      if (tx < 0 || tx >= cw) continue
      const s = (j * iw + i) * 4, d = (ty * cw + tx) * 4
      canvas[d] = img[s]; canvas[d + 1] = img[s + 1]; canvas[d + 2] = img[s + 2]; canvas[d + 3] = img[s + 3]
    }
  }
  return canvas
}

/**
 * 视频首帧（按 crop 裁出来、缩成画布大小、抠完像）里她的边界 video 和参考图里的 ref 不一样时，新的裁切框该是多少：
 * 按身高（y1→y2）缩放，脚底（y2）和水平中位数（medianX）对齐。都是画布像素；crop 是绿幕图像素。
 * @returns {{ crop: { x, y, w, h }, scale: number, dx: number, dy: number }} scale > 1：视频里她更大；dx/dy：她偏了多少画布像素
 */
export function correctCrop(crop, video, ref, canvas = ANIM_CANVAS) {
  const unit = crop.w / canvas.width
  const scale = (video.y2 - video.y1 + 1) / (ref.y2 - ref.y1 + 1)
  const next = unit * scale
  const feetY = crop.y + (video.y2 + 0.5) * unit
  const midX = crop.x + (video.medianX + 0.5) * unit
  return {
    crop: { x: midX - (ref.medianX + 0.5) * next, y: feetY - (ref.y2 + 0.5) * next, w: canvas.width * next, h: canvas.height * next },
    scale, dx: video.medianX - ref.medianX, dy: video.y2 - ref.y2,
  }
}

// ───────────────────────── 用 ffmpeg 画图（anim.mjs、fake.mjs 用） ─────────────────────────

/** 姿势图按预乘透明度缩放的滤镜（不预乘的话透明区域的颜色——这批图是品红——会渗到边上）。 */
export function scaleRgba(w, h) { return `format=rgba,premultiply=inplace=1,scale=${w}:${h}:flags=lanczos,unpremultiply=inplace=1` }

/** 16:9 绿幕图：她（姿势图）按挂件上的样子放在画布位置上。 */
export function greenArgs(spritePng, size, out, canvas = ANIM_CANVAS, place = CANVAS_IN_GREEN) {
  const r = poseInGreen(size.width, size.height, canvas, place)
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `color=c=${GREEN.color}:s=${GREEN.width}x${GREEN.height}:d=1`, '-i', spritePng,
    '-filter_complex', `[1:v]${scaleRgba(r.w, r.h)}[s];[0:v][s]overlay=${r.x}:${r.y}:format=rgb,format=rgb24[out]`,
    '-map', '[out]', '-frames:v', '1', out,
  ]
}

/** 姿势图缩放到画布里的大小，出 rgba 原始像素（再用 pasteRgba 贴进空画布）。 */
export function poseRawArgs(spritePng, size, canvas = ANIM_CANVAS) {
  const r = poseInCanvas(size.width, size.height, canvas)
  return { rect: r, args: ['-hide_banner', '-loglevel', 'error', '-i', spritePng, '-vf', scaleRgba(r.w, r.h), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'] }
}

/**
 * 解码 AI 视频用的 -vf：把裁切框（绿幕图像素）换算到视频自己的像素，裁出画布那块、缩成画布大小，只缩放一次。
 * 裁切框落在整数像素上（没纠正过，1280×720 / 1920×1080 都是）就先裁再缩，不然先整帧缩放到“画布正好 480 宽”再按整数裁，取整误差只有半个画布像素。
 * 伸出画面的部分补绿。
 */
export function animDecodeFilter(crop, video = GREEN, { canvas = ANIM_CANVAS, fps = null } = {}) {
  const vw = video.width, vh = video.height
  const kx = vw / GREEN.width, ky = vh / GREEN.height
  const src = { x: crop.x * kx, y: crop.y * ky, w: crop.w * kx, h: crop.h * ky }
  const whole = Object.values(src).every((v) => Math.abs(v - Math.round(v)) < 0.01)
  const steps = []
  let fw = vw, fh = vh, box
  if (whole) box = { x: Math.round(src.x), y: Math.round(src.y), w: Math.round(src.w), h: Math.round(src.h) }
  else {
    fw = Math.round(vw * canvas.width / src.w)
    fh = Math.round(vh * canvas.height / src.h)
    box = { x: Math.round(src.x * fw / vw), y: Math.round(src.y * fh / vh), w: canvas.width, h: canvas.height }
    steps.push(`scale=${fw}:${fh}:flags=lanczos`)
  }
  const over = Math.max(0, -box.x, -box.y, box.x + box.w - fw, box.y + box.h - fh)
  const pad = over > 0 ? Math.ceil(over / 2) * 2 + 2 : 0
  if (pad) steps.push(`pad=iw+${pad * 2}:ih+${pad * 2}:${pad}:${pad}:color=${GREEN.color}`)
  steps.push(`crop=${box.w}:${box.h}:${box.x + pad}:${box.y + pad}`)
  if (whole) steps.push(`scale=${canvas.width}:${canvas.height}:flags=lanczos`)
  if (fps) steps.push(`fps=${fps}`)
  steps.push('format=rgb24')
  return steps.join(',')
}
