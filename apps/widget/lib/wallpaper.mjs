/**
 * 壁纸房间模式的纯函数：壁纸→屏幕的坐标映射、锚点→sprite、走路时长、模式名、设壁纸的 AppleScript。
 * 不依赖 Electron 和 DOM；main.mjs、renderer.js 和 test/wallpaper.test.mjs 共用。
 *
 * 原理：macOS 壁纸「填充屏幕」= 等比缩放到刚好盖住屏幕、居中、裁掉多出来的部分（CSS 的 background-size: cover）。
 * anchors.json 里的坐标是相对壁纸图片的 0–1，这里把它们换算成屏幕逻辑像素（Retina 的 2x 由系统处理，不用管）。
 */
import { STATE_SPRITES } from './sprites.mjs'

/** 挂件的三种模式；widget.json 的 mode 只认这三个值。 */
export const MODES = Object.freeze(['room', 'compact', 'wallpaper'])
/** 锚点文件和壁纸图（相对 index.html / app 目录）。 */
export const ANCHORS_FILE = 'assets/room/anchors.json'
export const WALLPAPER_FILE = 'assets/room/wallpaper-night.png'
/** 按名字找 sprite 的目录顺序：先 v2，再房间姿势，再将来的无家具版。 */
export const SPRITE_DIRS = Object.freeze(['assets/sprites-v2', 'assets/sprites-room', 'assets/sprites-room2'])
/** 走路用的图名（sprites-room/walk.png）；没有就退回 idle。 */
export const WALK_SPRITE = 'walk'
export const FALLBACK_SPRITE = 'idle'
/** #fish 盒子的宽高比（宽 = 高 × 比例）。sprite 用 object-fit: contain 贴底居中，盒子只决定点击区域。 */
export const FISH_BOX_RATIO = 1
/** 走路时长：每 100 逻辑像素约 300 ms，最长 2 秒。 */
export const WALK_MS_PER_100PX = 300
export const WALK_MAX_MS = 2000

/** 不认识的模式名退回 fallback；挂件默认紧凑模式（独立房间场景是单独的窗口，点她就开）。 */
export function normalizeMode(value, fallback = 'compact') {
  return MODES.includes(value) ? value : fallback
}

function size(obj, what) {
  const width = Number(obj?.width)
  const height = Number(obj?.height)
  if (!(width > 0) || !(height > 0)) throw new Error(`${what}的宽高要是正数：${JSON.stringify(obj ?? null)}`)
  return { width, height }
}

/**
 * 「填充屏幕」的缩放和偏移：图片按 max(屏宽/图宽, 屏高/图高) 等比放大，居中后超出屏幕的部分被裁掉。
 * @returns {{ scale: number, offsetX: number, offsetY: number, drawnWidth: number, drawnHeight: number }}
 */
export function coverTransform(image, screen) {
  const img = size(image, '壁纸图片')
  const scr = size(screen, '屏幕')
  const scale = Math.max(scr.width / img.width, scr.height / img.height)
  const drawnWidth = img.width * scale
  const drawnHeight = img.height * scale
  return { scale, drawnWidth, drawnHeight, offsetX: (scr.width - drawnWidth) / 2, offsetY: (scr.height - drawnHeight) / 2 }
}

/**
 * 锚点 → 屏幕逻辑坐标：返回人物脚底中点 (x, y) 和人物像素高度。
 * @param {{ x: number, y: number, height: number, flip?: boolean, sprite?: string }} anchor 相对图片的 0–1
 * @param {{ width: number, height: number }} image 壁纸图片像素尺寸
 * @param {{ width: number, height: number }} screen 屏幕逻辑尺寸（display.bounds 或 window.innerWidth/Height）
 */
export function mapAnchor(anchor, image, screen) {
  const t = coverTransform(image, screen)
  const ax = Number(anchor?.x)
  const ay = Number(anchor?.y)
  const ah = Number(anchor?.height)
  if (!Number.isFinite(ax) || !Number.isFinite(ay) || !(ah > 0)) throw new Error(`锚点要有 x、y、height：${JSON.stringify(anchor ?? null)}`)
  return {
    x: t.offsetX + ax * t.drawnWidth,
    y: t.offsetY + ay * t.drawnHeight,
    height: ah * t.drawnHeight,
    flip: anchor.flip === true,
  }
}

/** 热区（相对图片的 x/y/w/h）→ 屏幕上的矩形 { left, top, width, height }，最小 24×24 免得点不到。 */
export function mapHotspot(hotspot, image, screen, minSize = 24) {
  const t = coverTransform(image, screen)
  const nums = ['x', 'y', 'w', 'h'].map((k) => Number(hotspot?.[k]))
  if (nums.some((n) => !Number.isFinite(n))) throw new Error(`热区要有 x、y、w、h：${JSON.stringify(hotspot ?? null)}`)
  const [x, y, w, h] = nums
  const width = Math.max(minSize, w * t.drawnWidth)
  const height = Math.max(minSize, h * t.drawnHeight)
  const cx = t.offsetX + (x + w / 2) * t.drawnWidth
  const cy = t.offsetY + (y + h / 2) * t.drawnHeight
  return { left: cx - width / 2, top: cy - height / 2, width, height }
}

/** 由脚底中点和高度算 #fish 的盒子（left/top/width/height），sprite 贴底居中。 */
export function fishBox(point, ratio = FISH_BOX_RATIO) {
  const height = Number(point?.height)
  if (!(height > 0)) throw new Error(`人物高度要是正数：${JSON.stringify(point ?? null)}`)
  const width = height * ratio
  return { left: point.x - width / 2, top: point.y - height, width, height }
}

/** 两点之间走路的毫秒数：每 100 px 300 ms，最长 2 秒；原地不动是 0。 */
export function walkDuration(from, to) {
  const distance = Math.hypot((to?.x ?? 0) - (from?.x ?? 0), (to?.y ?? 0) - (from?.y ?? 0))
  if (!(distance > 0)) return 0
  return Math.min(WALK_MAX_MS, Math.round((distance / 100) * WALK_MS_PER_100PX))
}

/**
 * 把各目录里有的图名合成一张「名字 → 路径」表，同名以 SPRITE_DIRS 靠前的为准。
 * @param {Record<string, string[]>} listing 目录 → 图名列表（不带 .png），主进程用 fs.readdirSync 填
 */
export function indexSprites(listing = {}) {
  const index = {}
  for (const dir of SPRITE_DIRS) {
    for (const name of listing[dir] ?? []) {
      if (typeof name === 'string' && name && !(name in index)) index[name] = `${dir}/${name}.png`
    }
  }
  return index
}

/** 按名字找图；没有就用 fallback，再没有就 idle；连 idle 都没有返回 null。 */
export function resolveSprite(name, index = {}, fallback = FALLBACK_SPRITE) {
  for (const candidate of [name, fallback, FALLBACK_SPRITE]) {
    if (typeof candidate === 'string' && index[candidate]) return { name: candidate, src: index[candidate] }
  }
  return null
}

/**
 * 壁纸模式选图。优先级和 lib/sprites.mjs 的 spriteFor 一致：
 *   handoff（递文件 done）> surprised（刚收到消息）> reading（看手机：到了手机锚点就用锚点的图，比如趴床上举手机的 lie-phone；
 *   还在走或锚点没图就用站着的 phone）> walking（walk，没有就 idle）> happy > 锚点的 sprite > 状态图。
 * 只有「站在某个锚点」时才用锚点自己的图（坐床 sit-edge、书桌背影 sit-back…）；锚点没写 sprite 或图不存在就退回状态图，再退 idle。
 * @param {{ state?: string, handoff?: boolean, surprised?: boolean, reading?: boolean, walking?: boolean, anchorSprite?: string }} view
 * @param {Record<string, string>} index indexSprites() 的结果
 * @returns {{ name: string, src: string, gray: boolean }}
 */
export function wallpaperSpriteFor(view = {}, index = {}) {
  const state = STATE_SPRITES[view.state] ? view.state : 'idle'
  const stateSprite = STATE_SPRITES[state]
  let wanted
  if (view.handoff) wanted = 'done'
  else if (view.surprised) wanted = 'surprised'
  else if (view.reading) wanted = (!view.walking && typeof view.anchorSprite === 'string' && index[view.anchorSprite]) ? view.anchorSprite : 'phone'
  else if (view.walking) wanted = WALK_SPRITE
  else if (state === 'happy') wanted = 'happy'
  else wanted = (typeof view.anchorSprite === 'string' && view.anchorSprite) || stateSprite
  const found = resolveSprite(wanted, index, stateSprite)
  if (!found) throw new Error(`一张 sprite 都没有（连 ${FALLBACK_SPRITE}.png 都找不到）`)
  return { ...found, gray: state === 'offline' }
}

function unit(value, what) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error(`${what} 要在 0–1 之间：${JSON.stringify(value)}`)
  return n
}

/**
 * 校验并整理 anchors.json；字段不对就抛中文错误。返回 { image, width, height, anchors, hotspots }。
 */
export function parseAnchorsConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('anchors.json 要是一个对象')
  const { width, height } = size(raw, 'anchors.json 的图片')
  if (!raw.anchors || typeof raw.anchors !== 'object' || Object.keys(raw.anchors).length === 0) throw new Error('anchors.json 至少要有一个锚点')
  const anchors = {}
  for (const [name, a] of Object.entries(raw.anchors)) {
    if (!a || typeof a !== 'object') throw new Error(`锚点 ${name} 要是一个对象`)
    const h = Number(a.height)
    if (!(h > 0) || h > 1) throw new Error(`锚点 ${name} 的 height 要在 0–1 之间：${JSON.stringify(a.height)}`)
    if (a.sprite !== undefined && (typeof a.sprite !== 'string' || !a.sprite)) throw new Error(`锚点 ${name} 的 sprite 要是图名`)
    anchors[name] = { x: unit(a.x, `锚点 ${name} 的 x`), y: unit(a.y, `锚点 ${name} 的 y`), height: h, flip: a.flip === true }
    if (a.sprite) anchors[name].sprite = a.sprite
  }
  const hotspots = {}
  for (const [name, h] of Object.entries(raw.hotspots ?? {})) {
    if (!h || typeof h !== 'object') throw new Error(`热区 ${name} 要是一个对象`)
    hotspots[name] = { x: unit(h.x, `热区 ${name} 的 x`), y: unit(h.y, `热区 ${name} 的 y`), w: unit(h.w, `热区 ${name} 的 w`), h: unit(h.h, `热区 ${name} 的 h`) }
  }
  return { image: typeof raw.image === 'string' ? raw.image : null, width, height, anchors, hotspots }
}

/** 给 osascript -e 的 AppleScript：把所有桌面的壁纸设成这张图。路径里的反斜杠和双引号要转义。 */
export function wallpaperScript(absPath) {
  const quoted = String(absPath).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return `tell application "System Events" to set picture of every desktop to "${quoted}"`
}
