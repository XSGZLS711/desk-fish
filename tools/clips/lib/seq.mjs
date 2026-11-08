/**
 * 连续生成（只给首帧）：空房间 + 她，每段的首帧是我们拼出来的静态画面（底图 + 站姿 / 上一段生成的姿势），
 * 尾帧让模型自己生成，生成完的最后一帧就是她在那个锚点的静态画面（scene2.json 的 poses），下一段再从它接着生成。
 * 这里是纯函数：动作范围、上传给模型的裁切窗口（挑一个模型支持的比例，越小越清楚）、边缘渐变权重。
 */
import { unionBox } from './frames.mjs'

/** 即梦 / Seedance 支持的画幅（宽:高）和 720P 时的输出尺寸。 */
export const ASPECTS = Object.freeze([
  Object.freeze({ name: '16:9', w: 16, h: 9, out: [1280, 720] }),
  Object.freeze({ name: '4:3', w: 4, h: 3, out: [960, 720] }),
  Object.freeze({ name: '1:1', w: 1, h: 1, out: [720, 720] }),
  Object.freeze({ name: '3:4', w: 3, h: 4, out: [720, 960] }),
  Object.freeze({ name: '9:16', w: 9, h: 16, out: [720, 1280] }),
])
/** 动作范围在她首尾两个框的并集外再放宽多少；裁切窗口在动作范围外再留多少上下文。 */
export const REGION_MARGIN = 56
export const WINDOW_MARGIN = 48
/** 局部片子 / 姿势图的边缘渐变宽度：这一圈从视频渐变到空房间底图，接缝看不出来。 */
export const FEATHER = 36

const even = (v, dir) => (dir < 0 ? Math.floor(v / 2) * 2 : Math.ceil(v / 2) * 2)

/** 框（x1,y1,x2,y2，含端点）放宽 margin、夹在画面里，换成偶数的 { x, y, w, h }。 */
export function boxToRect(box, width, height, margin = 0) {
  const x1 = Math.max(0, even(box.x1 - margin, -1)), y1 = Math.max(0, even(box.y1 - margin, -1))
  const x2 = Math.min(width, even(box.x2 + 1 + margin, 1)), y2 = Math.min(height, even(box.y2 + 1 + margin, 1))
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** 她动作的范围：首帧里她的框和目标姿势（现有合成图 / 锚点上的图）框的并集，放宽 REGION_MARGIN。 */
export function actionRegion(boxA, boxB, width, height, margin = REGION_MARGIN) {
  return boxToRect(unionBox(boxA, boxB), width, height, margin)
}

/**
 * 上传给模型的裁切窗口：包住动作范围（再留 WINDOW_MARGIN 上下文），比例从 ASPECTS 里挑面积最小的（同样 720P 输出，窗口越小越清楚），
 * 夹在画面里（放不下就往里挪；某个比例在画面里放不下就跳过）。
 * @returns {{ x: number, y: number, w: number, h: number, aspect: object }}
 */
export function chooseWindow(region, width, height, { margin = WINDOW_MARGIN, aspects = ASPECTS } = {}) {
  const need = { x: region.x - margin, y: region.y - margin, w: region.w + margin * 2, h: region.h + margin * 2 }
  let best = null
  for (const a of aspects) {
    let w = need.w, h = need.h
    if (w / h < a.w / a.h) w = h * a.w / a.h
    else h = w * a.h / a.w
    w = Math.round(w), h = Math.round(h)
    if (w > width || h > height) continue
    const cx = need.x + need.w / 2, cy = need.y + need.h / 2
    const x = Math.min(width - w, Math.max(0, Math.round(cx - w / 2)))
    const y = Math.min(height - h, Math.max(0, Math.round(cy - h / 2)))
    if (!best || w * h < best.w * best.h) best = { x, y, w, h, aspect: a }
  }
  if (!best) { // 哪个比例都放不下：整间房，按 16:9 补边由调用方处理
    return { x: 0, y: 0, w: width, h: height, aspect: aspects[0] }
  }
  return best
}

/**
 * 局部画面里一个像素离边缘多远 → 用视频的权重（0 = 全用底图，1 = 全用视频）：边缘一圈 feather 像素里线性渐变。
 * 画面边缘（局部框贴着舞台边）不渐变：那里外面没有东西要接。
 */
export function featherWeight(x, y, w, h, feather = FEATHER, open = { left: false, top: false, right: false, bottom: false }) {
  if (feather <= 0) return 1
  const d = Math.min(
    open.left ? Infinity : x + 0.5,
    open.top ? Infinity : y + 0.5,
    open.right ? Infinity : w - x - 0.5,
    open.bottom ? Infinity : h - y - 0.5,
  )
  return Math.max(0, Math.min(1, d / feather))
}

/** 整张局部画面的渐变权重表（Float32Array，w×h）。 */
export function featherMask(w, h, feather = FEATHER, open = {}) {
  const mask = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = featherWeight(x, y, w, h, feather, open)
  return mask
}

/** 按权重表把 video 和 base 混起来（rgb24，同尺寸）。 */
export function blendMask(video, base, mask) {
  const out = Buffer.alloc(video.length)
  for (let i = 0, p = 0; i < mask.length; i++, p += 3) {
    const t = mask[i]
    out[p] = Math.round(base[p] + (video[p] - base[p]) * t)
    out[p + 1] = Math.round(base[p + 1] + (video[p + 1] - base[p + 1]) * t)
    out[p + 2] = Math.round(base[p + 2] + (video[p + 2] - base[p + 2]) * t)
  }
  return out
}
