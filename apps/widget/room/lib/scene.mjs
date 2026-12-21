/**
 * 独立房间场景的纯函数：场景文件校验、近大远小、沿走廊的路径规划、走动插值、组件/合成图替换、行为状态机。
 * 不依赖 DOM 和 Electron；room/room.js、main.mjs 和 test/scene.test.mjs 共用。
 *
 * 场景文件 assets/room2/scene2.json（组件化）：同画风的壳子 shell.png + 一件件家具组件（底边中点定位、按底边 y 排前后、flat 垫底）+ 她；
 * 锚点带 composite 时，她到位后把该组件整块换成“家具 + 她”的合成图，人物隐藏。
 *
 * 坐标全是舞台坐标（1536×1024 的像素），页面用 transform: scale 整体缩放。
 * 走动：当前位置 → 最近的走廊/支路点 → 沿走廊 → 目标锚点的支路 → 站位，匀速 WALK_SPEED 像素/秒。
 * 过渡片（v2，scene2.json 的 transitions）：从锚点 A 去 B 时如果登记了一段整间房的视频，就不走“起身 → 走路 → 坐下”，
 *   而是播这段片（首帧 = A 的静态画面、尾帧 = B 的静态画面），播完切成 B 的静态图；nextSeatAction 返回 'clip'。
 */
import { selectIdleAction, normalizeLive, activeLive, liveExpiresAt } from '../../lib/room.mjs'

/** 场景文件和各 sprite 目录，都相对 apps/widget/（页面在 room/ 下，前面再加 ../）。 */
export const SCENE_FILE = 'assets/room2/scene2.json'
/** v2 的壳子、家具组件、合成图都在场景文件旁边。 */
export const SCENE_DIR = 'assets/room2'
export const SCENE_SPRITE_DIRS = Object.freeze(['assets/sprites-room2', 'assets/sprites-anim', 'assets/sprites-v2', 'assets/sprites-room'])
/** 走路速度：舞台像素/秒（walkMotion 里是“最近处”的速度，远处按近大远小慢下来）。 */
export const WALK_SPEED = 180
/** 起步加速、到站减速各用这么久（walkMotion）。 */
export const WALK_RAMP_MS = 320
/** 走路帧：每走这么远（最近处的舞台像素，远处按比例缩短）换一帧，脚步和位移对得上。 */
export const WALK_STEP_PX = 30
/** 一段路的水平分量至少占这么多才按它转身（基本上下走的那段沿用原来的朝向，不会走一步翻一次）。 */
export const FACING_RATIO = 0.3

// 自由走动（scene2.json 有 floor 时）：地板多边形里随便走，路线绕开多边形外面的家具，拐弯处是圆角。
/** 自由走动的临时目的地：parseScene 给有 floor 的场景加一个叫 spot 的锚点，房间页每次挑一个地板上的点改它的坐标。 */
export const SPOT = 'spot'
/** 地板网格（寻路用）格子边长、格子中心离地板边缘至少多远。 */
export const FLOOR_CELL = 16
export const FLOOR_CLEARANCE = 22
/** 拐弯圆角的最大半径（舞台像素）。 */
export const CORNER_RADIUS = 90
/** 随便走走：挑的点离现在的位置至少这么远；在那儿站多久。 */
export const WANDER_MIN_DIST = 220
export const WANDER_STAY_MS = Object.freeze([5_000, 15_000])
/** 闲着出门时，去地板上随便一个点的比例（其余去地毯、窗边、书架这些有事可做的地方）。 */
export const WANDER_SHARE = 0.6
/** 逛完一处接着去下一处的概率（不然回床上歇一会儿）。 */
export const WANDER_CHAIN = 0.75
/** lifeTarget 的返回值：作息说她在发呆，场景又能自由走动，就交给行为状态机自己逛。 */
export const FREE = 'free'
/** 姿势切换的交叉淡入淡出时长。 */
export const FADE_MS = 400
/** 待机位、偶尔去的地方、节奏。 */
export const HOME = 'bed'
export const ROAM_TARGETS = Object.freeze(['front', 'window', 'bookshelf', 'rug']) // 场景里没有的锚点会被 roamTargets 去掉
export const ROAM_DELAY_MS = Object.freeze([30_000, 90_000]) // 在床上歇 30–90 秒再出去（2026-11-09 从 45 秒–2 分钟改短，动得更勤）
/** 「路过型」小事件：出门时有这么大的机会只是去窗边站约 20 秒就回床沿（不算一次正经的逛）。 */
export const PASSBY_TARGET = 'window'
export const PASSBY_SHARE = 0.35
export const PASSBY_STAY_MS = Object.freeze([16_000, 24_000])
export const ROAM_STAY_MS = Object.freeze([40_000, 100_000]) // 在地毯、窗边这些地方待 40 秒–100 秒
export const READING_MS = 60_000 // 看手机最多等回复这么久
export const REPLY_MS = 8_000 // 回复气泡
export const HANDOFF_MS = 2_600 // 递文件的 done 图
/** 状态 → 不在锚点上（或锚点没图）时的底图。 */
export const STATE_POSES = Object.freeze({ idle: 'idle', sleep: 'sleep', watch: 'watch', translate: 'write', wait: 'idle', happy: 'happy', offline: 'idle' })
/** 这些姿势是坐着的：到达时先播 animations.sit，离开时倒放。 */
export const SEATED_PATTERN = /^(sit|hug)[-_]/
/** 场景文件没写 animations 时用的走路/坐下帧（assets/sprites-anim/，同组帧对齐到同一画布、底部居中）。sit 的第一帧是站姿。 */
export const DEFAULT_ANIMATIONS = Object.freeze({
  walk: Object.freeze({ frames: Object.freeze(['walk-1', 'walk-2', 'walk-3', 'walk-4']), fps: 6, facing: 'right' }),
  sit: Object.freeze({ frames: Object.freeze(['sit-1', 'sit-2', 'sit-3', 'sit-4']), fps: 8, facing: 'right' }),
})
/** v2 的 z-index：flat 组件（地毯）固定 Z_FLAT，其它物件（家具、她）是 Z_BASE + 底边 y。环境层、气泡在 CSS 里放在 Z_TOP 以上。 */
export const Z_FLAT = 1
export const Z_BASE = 10
export const Z_TOP = 2000
/** 过渡片：视频淡入/淡出时长、等 canplay 的上限、片长之外再等多久还没 ended 就当播完。 */
export const CLIP_FADE_MS = 150
export const CLIP_LOAD_TIMEOUT_MS = 2000
export const CLIP_STALL_MS = 2000
/** 原地循环片 / 小动作（scene2.json 的 loops / actions）：她定格在那个姿势上闲着时，隔这么久（随机）播一遍。2026-11-09 从 20~60 秒改成 15~45 秒。 */
export const LOOP_GAP_MS = Object.freeze([15_000, 45_000])
/** 家具的点击区域（scene2.json 的 hotspots）只认这几个名字：台灯、床头柜上的手机、笔记本、窗户。 */
export const HOTSPOT_NAMES = Object.freeze(['lamp', 'phone', 'laptop', 'window'])
/** 按台灯的片（scene2.json 的 lamp）默认在哪个锚点播。 */
export const LAMP_ANCHOR = 'desk'
/**
 * 睡着时来消息（2026-11-09 用户要的）：不起床趴着玩手机，而是在床上睁眼、拿床头柜上的手机躺着看（锚点 wake）。
 * 回完话（气泡那几秒）把手机放回去接着睡；看消息时要用电脑了（life.live 在看视频 / 画图 / 调研 / 发东西），
 * 先拿着手机看够 WAKE_READ_MS，再放回手机起床去书桌（wake → 床沿 → 书桌）。拿着手机时打字的循环片几乎不停（WAKE_LOOP_GAP_MS）。
 */
export const WAKE = 'wake'
export const WAKE_READ_MS = 8_000
export const WAKE_LOOP_GAP_MS = Object.freeze([600, 2_500])
/** transitions 的 from/to 通配符。 */
export const ANY = '*'
/**
 * 过渡片两端还可以是“她正面朝镜头站在某个锚点的站位上”（站姿 sit-1、家具都是空的）：写成 `<锚点>.stand`。
 * 坐下 / 起身的片就是 `desk.stand → desk`、`desk → desk.stand`；床、睡觉、玩手机站位相同，`bed.stand` 通用。
 */
export const STAND = '.stand'
export function standPose(anchor) { return `${anchor}${STAND}` }
/** 'bed.stand' → { anchor: 'bed', stand: true }；'bed' → { anchor: 'bed', stand: false }。 */
export function poseRef(name) {
  const text = String(name ?? '')
  return text.endsWith(STAND) ? { anchor: text.slice(0, -STAND.length), stand: true } : { anchor: text, stand: false }
}

// ───────────────────────── scene.json 校验 ─────────────────────────

function num(value, what) {
  const n = Number(value)
  if (!Number.isFinite(n)) throw new Error(`${what} 要是数字：${JSON.stringify(value)}`)
  return n
}
function positive(value, what) {
  const n = num(value, what)
  if (!(n > 0)) throw new Error(`${what} 要是正数：${JSON.stringify(value)}`)
  return n
}
function point(value, what) {
  if (!Array.isArray(value) || value.length !== 2) throw new Error(`${what} 要是 [x, y]：${JSON.stringify(value)}`)
  return [num(value[0], `${what} 的 x`), num(value[1], `${what} 的 y`)]
}
function points(value, what, min) {
  if (!Array.isArray(value) || value.length < min) throw new Error(`${what} 至少要 ${min} 个点：${JSON.stringify(value ?? null)}`)
  return value.map((p, i) => point(p, `${what}[${i}]`))
}
function same(a, b) { return a[0] === b[0] && a[1] === b[1] }

/**
 * 校验并整理 scene2.json（去掉 comment），字段不对就抛中文错误。
 * @returns {{ version: 2, shell: string, width: number, height: number, depth: object, baseHeight: number,
 *   components: object[], anchors: object, walk: object, ambient: object, animations: object, loops: object,
 *   reactions: object, actions: object, lamp: object|null, hotspots: object }}
 */
export function parseScene(json) {
  if (!json || typeof json !== 'object') throw new Error('scene2.json 不是对象')
  if (typeof json.shell !== 'string' || !json.shell) throw new Error('scene2.json 缺 shell（壳子图文件名）')
  const width = positive(json.width, 'width')
  const height = positive(json.height, 'height')
  const d = json.depth ?? {}
  const depth = { floorFar: num(d.floorFar, 'depth.floorFar'), floorNear: num(d.floorNear, 'depth.floorNear'), far: positive(d.far, 'depth.far'), near: positive(d.near, 'depth.near') }
  if (!(depth.floorFar < depth.floorNear)) throw new Error('depth.floorFar 要小于 depth.floorNear')
  const baseHeight = positive(json.baseHeight, 'baseHeight')
  const components = []
  if (!Array.isArray(json.components) || json.components.length === 0) throw new Error('scene2.json 的 components 是空的')
  for (const [i, c] of json.components.entries()) {
    if (!c || typeof c !== 'object') throw new Error(`组件 ${i} 不是对象`)
    const name = typeof c.name === 'string' && c.name ? c.name : null
    if (!name) throw new Error(`组件 ${i} 缺 name`)
    if (components.some((o) => o.name === name)) throw new Error(`组件 ${name} 重名`)
    if (typeof c.image !== 'string' || !c.image) throw new Error(`组件 ${name} 缺 image`)
    components.push({ name, image: c.image, x: num(c.x, `组件 ${name} 的 x`), y: num(c.y, `组件 ${name} 的 y`), scale: c.scale == null ? 1 : positive(c.scale, `组件 ${name} 的 scale`), flat: c.flat === true })
  }
  if (!json.anchors || typeof json.anchors !== 'object' || Object.keys(json.anchors).length === 0) throw new Error('scene2.json 缺 anchors')
  const anchors = {}
  for (const [name, a] of Object.entries(json.anchors)) {
    if (!a || typeof a !== 'object') throw new Error(`锚点 ${name} 不是对象`)
    const anchor = { x: num(a.x, `锚点 ${name} 的 x`), y: num(a.y, `锚点 ${name} 的 y`), flat: a.flat === true }
    if (a.component != null) {
      const comp = components.find((c) => c.name === a.component)
      if (!comp) throw new Error(`锚点 ${name} 的 component 引用了不存在的组件 ${JSON.stringify(a.component)}`)
      anchor.component = comp.name
    }
    if (a.composite != null) {
      if (!anchor.component) throw new Error(`锚点 ${name} 有 composite 但缺 component（替换哪件家具）`)
      if (typeof a.composite !== 'string' || !a.composite) throw new Error(`锚点 ${name} 的 composite 要是图名`)
      anchor.composite = a.composite
      anchor.compositeScale = a.compositeScale == null ? components.find((c) => c.name === anchor.component).scale : positive(a.compositeScale, `锚点 ${name} 的 compositeScale`)
    }
    if (typeof a.sprite === 'string' && a.sprite) anchor.sprite = a.sprite
    else if (!anchor.composite) throw new Error(`锚点 ${name} 缺 sprite`)
    if (a.heightPx != null) anchor.heightPx = positive(a.heightPx, `锚点 ${name} 的 heightPx`)
    if (a.flip != null) anchor.flip = a.flip === true
    anchors[name] = anchor
  }
  const corridor = points(json.walk?.corridor, 'walk.corridor', 2)
  const spurs = {}
  for (const [name, pts] of Object.entries(json.walk?.spurs ?? {})) {
    if (name === 'comment') continue
    if (!anchors[name]) throw new Error(`walk.spurs.${name} 不是锚点`)
    const spur = points(pts, `walk.spurs.${name}`, 2)
    if (!corridor.some((c) => same(c, spur[0]))) throw new Error(`walk.spurs.${name} 的第一个点 ${JSON.stringify(spur[0])} 不在走廊上`)
    spurs[name] = spur
  }
  const ambient = {}
  const am = json.ambient ?? {}
  if (am.window) ambient.window = { polygon: points(am.window.polygon, 'ambient.window.polygon', 3), effect: 'rain' }
  if (am.sky) ambient.sky = { polygon: points(am.sky.polygon, 'ambient.sky.polygon', 3) } // 窗玻璃：晴天提亮只盖这块；没有就用 window
  if (am.lamp) ambient.lamp = { x: num(am.lamp.x, 'ambient.lamp.x'), y: num(am.lamp.y, 'ambient.lamp.y'), radius: positive(am.lamp.radius, 'ambient.lamp.radius'), effect: 'glow' }
  // 灯灭时盖在底图上的那一片（可省略）：底图里台灯是亮着画的，光晕收掉以后灯罩和桌面还是亮的，要另外一张「灯灭了」的图盖上去
  if (am.lamp?.off != null) {
    const o = am.lamp.off, r = o?.rect
    if (!o || typeof o.image !== 'string' || !o.image) throw new Error(`ambient.lamp.off.image 要是图名：${JSON.stringify(o?.image ?? null)}`)
    if (!Array.isArray(r) || r.length !== 4 || r.some((v) => !Number.isFinite(Number(v))) || !(Number(r[2]) > 0) || !(Number(r[3]) > 0)) {
      throw new Error(`ambient.lamp.off.rect 要是 [x, y, 宽, 高]：${JSON.stringify(r ?? null)}`)
    }
    ambient.lamp.off = { image: o.image, rect: r.map(Number) }
  }
  if (am.mug) ambient.mug = { x: num(am.mug.x, 'ambient.mug.x'), y: num(am.mug.y, 'ambient.mug.y'), effect: 'steam' }
  // 连续生成的姿势图（tools/clips/room.mjs seq-import 登记）：她在这个锚点时的样子是生成视频的最后一帧（局部画面，边缘渐变进底图）。
  // 展开成一件只有这块大小的组件 pose-<锚点>（空的时候是透明图 <image>-empty），锚点变成合成图锚点，原来的合成图 / sprite 不再用。
  const poses = {}
  for (const [name, p] of Object.entries(json.poses ?? {})) {
    if (name === 'comment') continue
    if (!anchors[name] || name === SPOT) throw new Error(`poses.${name} 不是锚点`)
    if (typeof p?.image !== 'string' || !p.image) throw new Error(`poses.${name} 缺 image`)
    const r = p.rect
    if (!Array.isArray(r) || r.length !== 4 || r.some((v) => !Number.isFinite(Number(v))) || !(Number(r[2]) > 0) || !(Number(r[3]) > 0)) {
      throw new Error(`poses.${name} 的 rect 要是 [x, y, 宽, 高]：${JSON.stringify(r ?? null)}`)
    }
    const rect = r.map(Number)
    const comp = { name: `pose-${name}`, image: `${p.image}-empty`, x: rect[0] + rect[2] / 2, y: rect[1] + rect[3], scale: 1, flat: false }
    if (components.some((c) => c.name === comp.name)) throw new Error(`组件 ${comp.name} 重名（poses 会自动加这件组件）`)
    components.push(comp)
    const a = anchors[name]
    anchors[name] = { x: a.x, y: a.y, flat: a.flat, component: comp.name, composite: p.image, compositeScale: 1, pose: true }
    poses[name] = { image: p.image, rect }
    // off（可省略）：台灯灭着时她在这儿的样子（另一张同样大小的图，房间页不再给它上滤镜）
    if (p.off != null) {
      if (typeof p.off !== 'string' || !p.off) throw new Error(`poses.${name} 的 off 要是图名：${JSON.stringify(p.off)}`)
      poses[name].off = p.off
    }
  }
  let floor = null
  if (json.floor != null) {
    const polygon = points(json.floor.polygon, 'floor.polygon', 3)
    if (anchors[SPOT]) throw new Error(`有 floor 时锚点名 ${SPOT} 留给自由走动用，换个名字`)
    floor = { polygon }
    const cx = polygon.reduce((s, p) => s + p[0], 0) / polygon.length
    const cy = polygon.reduce((s, p) => s + p[1], 0) / polygon.length
    anchors[SPOT] = { x: cx, y: cy, flat: false, spot: true } // 坐标由房间页每次出门前改（withSpot）
  }
  const transitions = parseTransitions(json.transitions, anchors)
  const loops = parseLoops(json.loops, anchors)
  const reactions = parseLoops(json.reactions, anchors, 'reactions', { peak: true })
  const actions = parseActions(json.actions, anchors)
  const lamp = parseLampClip(json.lamp, anchors)
  const hotspots = parseHotspots(json.hotspots)
  const rigs = parseRigs(json.rigs, poses)
  const animations = {}
  for (const [name, anim] of Object.entries(json.animations ?? DEFAULT_ANIMATIONS)) {
    if (name === 'comment') continue
    if (!Array.isArray(anim?.frames) || anim.frames.length === 0 || anim.frames.some((f) => typeof f !== 'string' || !f)) throw new Error(`animations.${name} 缺 frames`)
    animations[name] = { frames: [...anim.frames], fps: positive(anim.fps, `animations.${name}.fps`), facing: anim.facing === 'left' ? 'left' : 'right' }
  }
  return {
    version: 2, shell: json.shell, width, height, depth, baseHeight,
    components, anchors, walk: { corridor, spurs }, floor, poses, ambient, animations, transitions, loops, reactions, actions, lamp, hotspots, rigs,
  }
}

/**
 * 校验 scene2.json 的 rigs（可省略，2026-11-14）：{ <锚点>: <骨骼名> }，骨骼在 assets/room2/rigs/<名>.json。
 * 登记了的锚点上，她坐定以后由代码动（room/lib/puppet.mjs + motion.mjs），不再播原地循环片；被戳优先用骨骼的 poke 动作。
 * 只能挂在有姿势图（poses）的锚点上：骨骼是从那张姿势图拆出来的。
 */
export function parseRigs(value, poses) {
  if (value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`rigs 要是对象：${JSON.stringify(value)}`)
  const out = {}
  for (const [anchor, name] of Object.entries(value)) {
    if (anchor === 'comment') continue
    if (!poses[anchor]) throw new Error(`rigs.${anchor} 不是有姿势图的锚点`)
    if (typeof name !== 'string' || !/^[\w-]+$/.test(name)) throw new Error(`rigs.${anchor} 要是骨骼名（字母数字和 -）：${JSON.stringify(name)}`)
    out[anchor] = name
  }
  return out
}

const CLIP_PATH_RE = /^[/\\]|^[a-z][a-z0-9+.-]*:|(^|[/\\])\.\.([/\\]|$)/i
/**
 * 片子的灯灭版（可省略）：台灯灭着时改播这个文件（片子里她身边带着的桌面、椅子已经是灯灭的样子，房间页不再给它上滤镜）。
 * field 是字段名（off；按灯的片还有 toOff）。没写返回 null。
 */
function parseOffClip(value, what, field = 'off') {
  if (value == null) return null
  if (typeof value !== 'string' || !/\.webm$/i.test(value) || CLIP_PATH_RE.test(value)) {
    throw new Error(`${what} 的 ${field} 要是 assets/room2 下的 .webm 相对路径：${JSON.stringify(value)}`)
  }
  return value
}
/** 一段片子的公共字段：{ clip, ms, rect?, alpha? }（peak 时还要 peakMs：反应片的高点）。what 是报错时的名字，比如 loops.rug。 */
function parseClipEntry(l, what, { peak = false } = {}) {
  if (!l || typeof l !== 'object') throw new Error(`${what} 不是对象`)
  if (typeof l.clip !== 'string' || !/\.webm$/i.test(l.clip) || CLIP_PATH_RE.test(l.clip)) {
    throw new Error(`${what} 的 clip 要是 assets/room2 下的 .webm 相对路径：${JSON.stringify(l.clip ?? null)}`)
  }
  const item = { clip: l.clip, ms: positive(l.ms, `${what}.ms`) }
  const off = parseOffClip(l.off, what)
  if (off) item.off = off
  if (l.alpha != null && typeof l.alpha !== 'boolean') throw new Error(`${what} 的 alpha 要是 true/false：${JSON.stringify(l.alpha)}`)
  if (l.alpha === true) item.alpha = true
  if (l.rect != null) {
    const r = l.rect
    if (!Array.isArray(r) || r.length !== 4 || r.some((v) => !Number.isFinite(Number(v))) || !(Number(r[2]) > 0) || !(Number(r[3]) > 0)) {
      throw new Error(`${what} 的 rect 要是 [x, y, 宽, 高]：${JSON.stringify(r)}`)
    }
    item.rect = r.map(Number)
  }
  if (peak) {
    item.peakMs = positive(l.peakMs, `${what}.peakMs`)
    if (item.peakMs > item.ms) throw new Error(`${what} 的 peakMs（${item.peakMs}）不能超过片长 ms（${item.ms}）`)
  }
  return item
}
/**
 * 校验 scene2.json 的 loops（可省略）：{ <锚点>: { clip, ms, rect? } }，她定格在这个锚点的姿势图上、闲着时偶尔播一遍的原地小动作
 * （首帧 = 尾帧 = 姿势图，播完接回静态画面；tools/clips/room.mjs kf-import 登记）。
 * reactions（被戳的反应片，2026-11-09）同形，多一个 peakMs：片子是 姿势 → 高点（转头看镜头），房间页正放到 peakMs 停半秒再倒放回来。
 */
function parseLoops(value, anchors, field = 'loops', options = {}) {
  const out = {}
  if (value == null) return out
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`${field} 要是对象：${JSON.stringify(value)}`)
  for (const [name, l] of Object.entries(value)) {
    if (name === 'comment') continue
    if (!anchors[name] || anchors[name].spot) throw new Error(`${field}.${name} 不是锚点`)
    out[name] = { anchor: name, ...parseClipEntry(l, `${field}.${name}`, options) }
  }
  return out
}
/** 小动作的名字：没写 name 就用文件名（clips/bed-stretch.webm → bed-stretch）。 */
export function actionName(clip) { return String(clip ?? '').replace(/^.*[/\\]/, '').replace(/\.webm$/i, '') }
/**
 * 校验 scene2.json 的 actions（可省略）：{ <锚点>: [ { clip, ms, rect?, alpha?, name? }, … ] }，每处可以有好几段小动作，
 * 房间页随机轮换、不连播同一段；没登记的锚点照旧播 loops。name 省略时是文件名，同一处不能重名（叫醒后要按名字找 bed-stretch）。
 */
function parseActions(value, anchors) {
  const out = {}
  if (value == null) return out
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`actions 要是对象：${JSON.stringify(value)}`)
  for (const [name, list] of Object.entries(value)) {
    if (name === 'comment') continue
    if (!anchors[name] || anchors[name].spot) throw new Error(`actions.${name} 不是锚点`)
    if (!Array.isArray(list)) throw new Error(`actions.${name} 要是数组：${JSON.stringify(list)}`)
    const items = list.map((l, i) => {
      const item = { anchor: name, ...parseClipEntry(l, `actions.${name}[${i}]`) }
      if (l.name != null && (typeof l.name !== 'string' || !l.name.trim())) throw new Error(`actions.${name}[${i}] 的 name 要是非空字符串`)
      item.name = typeof l.name === 'string' && l.name.trim() ? l.name.trim() : actionName(l.clip)
      return item
    })
    const names = new Set()
    for (const item of items) {
      if (names.has(item.name)) throw new Error(`actions.${name} 里小动作 ${JSON.stringify(item.name)} 重名`)
      names.add(item.name)
    }
    if (items.length) out[name] = items
  }
  return out
}
/**
 * 校验 scene2.json 的 lamp（可省略）：她坐在书桌前伸手按台灯的片 { clip, ms, rect?, alpha?, toggleMs, anchor?, off?, toOff? }。
 * toggleMs 是她的手碰到灯的那一帧（导入时登记），房间页在那一刻切灯的亮灭；anchor 默认 desk。
 */
function parseLampClip(value, anchors) {
  if (value == null) return null
  const item = parseClipEntry(value, 'lamp')
  item.toggleMs = num(value.toggleMs, 'lamp.toggleMs')
  if (item.toggleMs < 0 || item.toggleMs > item.ms) throw new Error(`lamp.toggleMs 要在 0 和片长 ms（${item.ms}）之间：${JSON.stringify(value.toggleMs)}`)
  const anchor = value.anchor == null ? LAMP_ANCHOR : value.anchor
  if (!anchors[anchor] || anchors[anchor].spot) throw new Error(`lamp.anchor 不是锚点：${JSON.stringify(anchor)}`)
  item.anchor = anchor
  // 按灯的片有两份灯灭版：off = 灯灭着开始按（按亮），toOff = 灯亮着开始按（按灭）；片子里那一刻前后各是一种样子
  const toOff = parseOffClip(value.toOff, 'lamp', 'toOff')
  if (toOff) item.toOff = toOff
  return item
}
/**
 * 校验 scene2.json 的 hotspots（可省略）：家具的点击区域 { lamp: { rect: [x, y, 宽, 高] } | { polygon: [[x, y], …] }, phone, laptop, window }。
 * 只认 HOTSPOT_NAMES 里的名字；rect 会展开成四个点，统一成 { name, polygon }。坐标是舞台像素。
 */
function parseHotspots(value) {
  const out = {}
  if (value == null) return out
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`hotspots 要是对象：${JSON.stringify(value)}`)
  for (const [name, h] of Object.entries(value)) {
    if (name === 'comment') continue
    if (!HOTSPOT_NAMES.includes(name)) throw new Error(`hotspots.${name} 不认识（只能是 ${HOTSPOT_NAMES.join(' / ')}）`)
    if (!h || typeof h !== 'object') throw new Error(`hotspots.${name} 不是对象`)
    let polygon
    if (h.rect != null) {
      const r = h.rect
      if (!Array.isArray(r) || r.length !== 4 || r.some((v) => !Number.isFinite(Number(v))) || !(Number(r[2]) > 0) || !(Number(r[3]) > 0)) {
        throw new Error(`hotspots.${name} 的 rect 要是 [x, y, 宽, 高]：${JSON.stringify(r)}`)
      }
      const [x, y, w, hh] = r.map(Number)
      polygon = [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]]
    } else polygon = points(h.polygon, `hotspots.${name}.polygon`, 3)
    out[name] = { name, polygon }
  }
  return out
}

/**
 * 校验 scene2.json 的 transitions（可省略 = 没有过渡片）。每项 { from, to, clip, ms, holdFrom?, via? }：
 * from/to 是锚点名或 '*'（不能都是 '*'、不能相同）；clip 是 assets/room2 下的 .webm 相对路径；ms 是片长；
 * holdFrom（默认 true）播放期间底下的家具保持 from 的画面，false 时视频淡入后底下就换成 to；via 只做记录（片子里经过的中间动作）。
 */
function parseTransitions(value, anchors) {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`transitions 要是数组：${JSON.stringify(value)}`)
  const out = []
  for (const [i, t] of value.entries()) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error(`过渡 ${i} 不是对象`)
    const end = (field) => {
      const ref = t[field]
      if (typeof ref !== 'string' || !ref) throw new Error(`过渡 ${i} 缺 ${field}（锚点名、<锚点>.stand 或 *）`)
      const base = poseRef(ref).anchor
      if (ref !== ANY && (!anchors[base] || anchors[base].spot)) throw new Error(`过渡 ${i} 的 ${field} 引用了不存在的锚点 ${JSON.stringify(ref)}`)
      return ref
    }
    const from = end('from')
    const to = end('to')
    if (from === ANY && to === ANY) throw new Error(`过渡 ${i} 的 from 和 to 不能都是 *`)
    if (from === to) throw new Error(`过渡 ${i} 的 from 和 to 相同：${JSON.stringify(from)}`)
    const clip = t.clip
    if (typeof clip !== 'string' || !clip) throw new Error(`过渡 ${i}（${from} → ${to}）缺 clip（视频文件，相对 assets/room2/）`)
    if (!/\.webm$/i.test(clip) || /^[/\\]|^[a-z][a-z0-9+.-]*:|(^|[/\\])\.\.([/\\]|$)/i.test(clip)) {
      throw new Error(`过渡 ${i}（${from} → ${to}）的 clip 要是 assets/room2 下的 .webm 相对路径：${JSON.stringify(clip)}`)
    }
    const ms = positive(t.ms, `过渡 ${i}（${from} → ${to}）的 ms`)
    if (t.holdFrom != null && typeof t.holdFrom !== 'boolean') throw new Error(`过渡 ${i}（${from} → ${to}）的 holdFrom 要是 true/false：${JSON.stringify(t.holdFrom)}`)
    if (t.via != null && (typeof t.via !== 'string' || !t.via)) throw new Error(`过渡 ${i}（${from} → ${to}）的 via 要是非空字符串：${JSON.stringify(t.via)}`)
    if (out.some((o) => o.from === from && o.to === to)) throw new Error(`过渡 ${from} → ${to} 重复登记`)
    const item = { from, to, clip, ms, holdFrom: t.holdFrom !== false }
    if (t.via != null) item.via = t.via
    const off = parseOffClip(t.off, `过渡 ${i}（${from} → ${to}）`)
    if (off) item.off = off
    if (t.alpha != null && typeof t.alpha !== 'boolean') throw new Error(`过渡 ${i}（${from} → ${to}）的 alpha 要是 true/false：${JSON.stringify(t.alpha)}`)
    if (t.alpha === true) item.alpha = true // 带透明通道的片子：只有她，房间从底下透上来（kf-import 做的）
    if (t.rect != null) {
      const r = t.rect
      if (!Array.isArray(r) || r.length !== 4 || r.some((v) => !Number.isFinite(Number(v))) || !(Number(r[2]) > 0) || !(Number(r[3]) > 0)) {
        throw new Error(`过渡 ${i}（${from} → ${to}）的 rect 要是 [x, y, 宽, 高]：${JSON.stringify(r)}`)
      }
      item.rect = r.map(Number)
    }
    out.push(item)
  }
  return out
}

/**
 * 从锚点 from 去 to 有没有登记过渡片：精确匹配 > from 是 * > to 是 *。skip 里的 clip（加载失败过的）不算。
 * @param {Iterable<string>|null} skip
 * @returns {{ from: string, to: string, clip: string, ms: number, holdFrom: boolean, via?: string }|null}
 */
export function transitionFor(scene, from, to, skip = null) {
  if (!from || !to || from === to) return null
  const skipped = skip ? new Set(skip) : null
  const list = (scene?.transitions ?? []).filter((t) => !skipped?.has(t.clip))
  return list.find((t) => t.from === from && t.to === to)
    ?? list.find((t) => t.from === ANY && t.to === to)
    ?? list.find((t) => t.from === from && t.to === ANY)
    ?? null
}
/** 和 anchor 站位相同的锚点（含它自己）：床、睡觉、玩手机共用床边的站位。 */
function standSiblings(scene, anchor) {
  const p = standPoint(scene, anchor)
  if (!p) return []
  return Object.keys(scene.anchors).filter((n) => !scene.anchors[n].spot && samePointXY(standPoint(scene, n), p))
}
const samePointXY = (a, b) => Boolean(a && b) && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
/**
 * 站在 target 的站位上、要坐进 target：有没有“坐下”的片。先找直接的（`<站位相同的锚点>.stand → target`）；
 * 没有就找“先坐进同一站位的另一个锚点、再换姿势”的第一步（`bed.stand → bed`，并且登记了 `bed → target`）。
 * @returns {{ transition: object, to: string }|null} to：这一段播完她在哪个锚点（坐着）
 */
export function seatClip(scene, target, skip = null) {
  if (!scene?.anchors?.[target] || scene.anchors[target].spot) return null
  const siblings = standSiblings(scene, target)
  for (const s of siblings) { const t = transitionFor(scene, standPose(s), target, skip); if (t) return { transition: t, to: target } }
  for (const s of siblings) {
    if (s === target) continue
    const t = transitionFor(scene, standPose(s), s, skip)
    if (t && transitionFor(scene, s, target, skip)) return { transition: t, to: s }
  }
  return null
}
/**
 * 坐在 anchor 上、要起身站到站位上：有没有“起身”的片。先找直接的（`anchor → <站位相同的锚点>.stand`）；
 * 没有就找“先换成同一站位的另一个姿势、再起身”的第一步（`sleep → bed`，并且登记了 `bed → bed.stand`）。
 * @returns {{ transition: object, to: string|null }|null} to：null = 播完站在站位上；锚点名 = 播完坐在那个锚点
 */
export function unseatClip(scene, anchor, skip = null) {
  if (!scene?.anchors?.[anchor] || scene.anchors[anchor].spot) return null
  const siblings = standSiblings(scene, anchor)
  for (const s of siblings) { const t = transitionFor(scene, anchor, standPose(s), skip); if (t) return { transition: t, to: null } }
  for (const s of siblings) {
    if (s === anchor) continue
    const t = transitionFor(scene, anchor, s, skip)
    if (t && siblings.some((x) => transitionFor(scene, s, standPose(x), skip))) return { transition: t, to: s }
  }
  return null
}
/** 两个矩形 [x, y, 宽, 高] 有没有重叠。 */
export function rectsOverlap(a, b) { return a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1] }

/** 场景登记的全部过渡片（相对 assets/room2/），预加载和校验用。 */
export function sceneClips(scene) {
  return [...new Set([
    ...sceneClipEntries(scene).flatMap((t) => [t.clip, t.off, t.toOff]).filter(Boolean),
  ])]
}
/** 场景里全部局部片（过渡 + 循环 + 反应 + 小动作 + 按灯），熄灯时判断哪些片盖着书桌用。 */
export function sceneClipEntries(scene) {
  return [...(scene?.transitions ?? []), ...Object.values(scene?.loops ?? {}), ...Object.values(scene?.reactions ?? {}), ...Object.values(scene?.actions ?? {}).flat(), ...(scene?.lamp ? [scene.lamp] : [])]
}
/** 过渡片路径（页面在 room/ 下所以 base 是 ../）。 */
export function clipSrc(clip, base = '../') { return `${base}${SCENE_DIR}/${clip}` }
/** 查缺的过渡片：返回缺的 clip。 */
export function missingClips(scene, exists) { return sceneClips(scene).filter((clip) => !exists(clipSrc(clip, ''))) }
/**
 * 她是不是正“定格”在锚点的静态画面上（过渡片的首帧要和它一致）：合成图锚点要坐在合成图里，普通锚点要站在锚点上（没坐进家具）。
 */
export function restingAt(scene, current) {
  const a = scene?.anchors?.[current?.anchor]
  if (!a) return false
  return a.composite ? Boolean(current.seated) : !current.seated
}

/** 场景用到的全部图名（锚点姿势 + 动画帧 + 状态底图），预加载和校验用。 */
export function sceneSpriteNames(scene) {
  const names = new Set(Object.values(STATE_POSES))
  names.add('done')
  for (const a of Object.values(scene.anchors)) if (a.sprite) names.add(a.sprite)
  for (const anim of Object.values(scene.animations)) for (const f of anim.frames) names.add(f)
  return [...names]
}

/** 用到的全部组件图（空家具 + 合成图），都在 SCENE_DIR 里。 */
export function sceneComponentImages(scene) {
  const names = new Set()
  for (const c of scene.components ?? []) names.add(c.image)
  for (const a of Object.values(scene.anchors)) if (a.composite) names.add(a.composite)
  for (const p of Object.values(scene.poses ?? {})) if (p.off) names.add(p.off)
  return [...names]
}
/** 组件图路径（页面在 room/ 下所以 base 是 ../）。 */
export function componentSrc(name, base = '../') { return `${base}${SCENE_DIR}/${name}.png` }
/** 场景底图（壳子）路径。 */
export function backdropSrc(scene, base = '../') { return `${base}${SCENE_DIR}/${scene.shell}` }

/** 一张图可能在哪些路径（按 SCENE_SPRITE_DIRS 顺序；页面在 room/ 下所以 base 是 ../）。 */
export function spriteCandidates(name, base = '../') {
  return SCENE_SPRITE_DIRS.map((dir) => `${base}${dir}/${name}.png`)
}

/**
 * 查缺图：每个用到的图名至少要在一个目录里存在。
 * @param {(relativePath: string) => boolean} exists 相对 apps/widget 的路径是否存在
 * @returns {string[]} 缺的图名
 */
export function missingSprites(scene, exists) {
  return sceneSpriteNames(scene).filter((name) => !spriteCandidates(name, '').some((p) => exists(p)))
}
/** 查缺的组件图：返回缺的图名。 */
export function missingComponentImages(scene, exists) {
  return sceneComponentImages(scene).filter((name) => !exists(componentSrc(name, '')))
}

// ───────────────────────── 近大远小 ─────────────────────────

/** 脚底 y → 高度系数：floorFar 处是 far，floorNear 处是 near，中间线性，外面夹住。 */
export function depth(scene, y) {
  const d = scene.depth
  const t = Math.max(0, Math.min(1, (y - d.floorFar) / (d.floorNear - d.floorFar)))
  return d.far + (d.near - d.far) * t
}
/** 站在 y 处的人物高度（舞台像素）。 */
export function heightAt(scene, y) { return scene.baseHeight * depth(scene, y) }
/** 锚点上的人物高度：heightPx 固定，否则按 depth。 */
export function anchorHeight(scene, anchor) { return anchor.heightPx ?? heightAt(scene, anchor.y) }

// ───────────────────────── 走廊图 ─────────────────────────

const key = (p) => `${p[0]},${p[1]}`
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
const nearestCorridorPoint = (corridor, p) => corridor.reduce((best, c) => (dist(c, p) < dist(best, p) ? c : best), corridor[0])

/**
 * 她在锚点上时脚底站在哪：普通锚点就是锚点 x,y；合成图锚点是支路末端（没有支路就是最近的走廊点）——
 * 走到这里、播坐下帧、再淡入合成图；离开时也从这里淡入站姿再走。
 */
export function standPoint(scene, name) {
  const a = scene.anchors[name]
  if (!a) return null
  if (!a.composite) return { x: a.x, y: a.y }
  const spur = scene.walk.spurs[name]
  const p = spur ? spur[spur.length - 1] : nearestCorridorPoint(scene.walk.corridor, [a.x, a.y])
  return { x: p[0], y: p[1] }
}

/**
 * 走廊 + 支路 + 锚点连成的图。锚点有支路就接支路末端，没有就接最近的走廊点（例如 front 直接站在走廊下方）。
 * @returns {{ nodes: Map<string, number[]>, edges: Map<string, Array<{ to: string, length: number }>>, segments: number[][][], anchorNode: Record<string, string> }}
 */
export function walkGraph(scene) {
  const nodes = new Map()
  const edges = new Map()
  const segments = []
  const add = (p) => { const k = key(p); if (!nodes.has(k)) { nodes.set(k, [p[0], p[1]]); edges.set(k, []) } return k }
  const link = (a, b) => {
    const ka = add(a), kb = add(b)
    if (ka === kb) return
    const length = dist(a, b)
    if (!edges.get(ka).some((e) => e.to === kb)) edges.get(ka).push({ to: kb, length })
    if (!edges.get(kb).some((e) => e.to === ka)) edges.get(kb).push({ to: ka, length })
    segments.push([nodes.get(ka), nodes.get(kb)])
  }
  const { corridor, spurs } = scene.walk
  for (let i = 1; i < corridor.length; i++) link(corridor[i - 1], corridor[i])
  for (const spur of Object.values(spurs)) for (let i = 1; i < spur.length; i++) link(spur[i - 1], spur[i])
  const anchorNode = {}
  for (const [name, a] of Object.entries(scene.anchors)) {
    const p = [a.x, a.y]
    const spur = spurs[name]
    const attach = spur ? spur[spur.length - 1] : nearestCorridorPoint(corridor, p)
    // 合成图锚点的 x,y 是家具的底边中点（她不会走进床里）：走到支路末端（站位）就停，坐下后整块换图
    if (a.composite) { anchorNode[name] = add(attach); continue }
    link(attach, p)
    anchorNode[name] = key(p)
  }
  return { nodes, edges, segments, anchorNode }
}

/** 点到线段的最近点和距离。 */
function projectOnSegment(p, [a, b]) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  const q = [a[0] + dx * t, a[1] + dy * t]
  return { point: q, distance: dist(p, q), t }
}

/** 点是否落在走廊/支路（含锚点连线）上，容差 tolerance 像素。 */
export function onWalkGraph(scene, p, tolerance = 0.5, graph = walkGraph(scene)) {
  return graph.segments.some((seg) => projectOnSegment(p, seg).distance <= tolerance)
}

function dijkstra(graph, startKey, goalKey) {
  const best = new Map([[startKey, 0]])
  const prev = new Map()
  const open = new Set([startKey])
  while (open.size) {
    let current = null
    for (const k of open) if (current === null || best.get(k) < best.get(current)) current = k
    open.delete(current)
    if (current === goalKey) break
    for (const { to, length } of graph.edges.get(current) ?? []) {
      const candidate = best.get(current) + length
      if (!best.has(to) || candidate < best.get(to)) { best.set(to, candidate); prev.set(to, current); open.add(to) }
    }
  }
  if (!best.has(goalKey)) return null
  const keys = [goalKey]
  while (keys[0] !== startKey) keys.unshift(prev.get(keys[0]))
  return { keys, length: best.get(goalKey) }
}

/**
 * 规划路线。from 是锚点名或任意舞台坐标 { x, y }（走到一半换目的地时用：先投影到最近的走廊/支路，再沿路走），to 是锚点名。
 * @returns {{ points: Array<{ x: number, y: number }>, length: number }} 第一个点是出发点，最后一个点是目标锚点
 */
export function planPath(scene, from, to, random = null) {
  if (scene.floor) return planFloorPath(scene, from, to, random)
  const graph = walkGraph(scene)
  const goal = graph.anchorNode[to]
  if (!goal) throw new Error(`没有这个锚点：${JSON.stringify(to)}`)
  const toPoint = (k) => ({ x: graph.nodes.get(k)[0], y: graph.nodes.get(k)[1] })
  if (typeof from === 'string') {
    const start = graph.anchorNode[from]
    if (!start) throw new Error(`没有这个锚点：${JSON.stringify(from)}`)
    if (start === goal) return { points: [toPoint(goal)], length: 0 }
    const found = dijkstra(graph, start, goal)
    if (!found) throw new Error(`从 ${from} 走不到 ${to}（走廊不连通）`)
    return { points: found.keys.map(toPoint), length: found.length }
  }
  const p = [num(from?.x, '出发点 x'), num(from?.y, '出发点 y')]
  // 投影到最近的线段，把投影点当作虚拟起点，和线段两端都相连
  let nearest = null
  for (const seg of graph.segments) {
    const hit = projectOnSegment(p, seg)
    if (!nearest || hit.distance < nearest.distance) nearest = { ...hit, seg }
  }
  const startKey = '__start__'
  const virtual = { nodes: new Map(graph.nodes), edges: new Map(graph.edges) }
  virtual.nodes.set(startKey, nearest.point)
  virtual.edges.set(startKey, nearest.seg.map((end) => ({ to: key(end), length: dist(nearest.point, end) })))
  const found = dijkstra(virtual, startKey, goal)
  if (!found) throw new Error(`走不到 ${to}（走廊不连通）`)
  const points = found.keys.map((k) => { const n = virtual.nodes.get(k); return { x: n[0], y: n[1] } })
  // 当前位置不在走廊上时先走到投影点；在走廊上时投影点就是自己
  if (nearest.distance > 1e-6) points.unshift({ x: p[0], y: p[1] })
  else points[0] = { x: p[0], y: p[1] }
  // 去掉连续重复点
  const cleaned = points.filter((pt, i) => i === 0 || pt.x !== points[i - 1].x || pt.y !== points[i - 1].y)
  return { points: cleaned, length: found.length + nearest.distance }
}

// ───────────────────────── 地板（自由走动） ─────────────────────────

/** 点在不在多边形里（射线法；边上的点算哪边都行）。 */
export function pointInPolygon(polygon, [x, y]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
/** 点到多边形边界的最近距离。 */
export function distanceToEdge(polygon, p) {
  let best = Infinity
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) best = Math.min(best, projectOnSegment(p, [polygon[j], polygon[i]]).distance)
  return best
}
/** 地板上能不能站（在多边形里，并且离边缘至少 clearance）。 */
export function onFloor(scene, p, clearance = 0) {
  const poly = scene.floor?.polygon
  return Boolean(poly) && pointInPolygon(poly, p) && (clearance <= 0 || distanceToEdge(poly, p) >= clearance)
}

const floorGrids = new WeakMap()
/** 地板网格：每格中心在地板里、离边缘够远就能走。按 floor 对象缓存。 */
function floorGrid(scene) {
  const cached = floorGrids.get(scene.floor)
  if (cached) return cached
  const cell = FLOOR_CELL
  const cols = Math.ceil(scene.width / cell)
  const rows = Math.ceil(scene.height / cell)
  const open = new Uint8Array(cols * rows)
  const free = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = [c * cell + cell / 2, r * cell + cell / 2]
      if (onFloor(scene, p, FLOOR_CLEARANCE)) { open[r * cols + c] = 1; free.push(r * cols + c) }
    }
  }
  const grid = { cell, cols, rows, open, free }
  floorGrids.set(scene.floor, grid)
  return grid
}
const cellCenter = (grid, i) => [(i % grid.cols) * grid.cell + grid.cell / 2, Math.floor(i / grid.cols) * grid.cell + grid.cell / 2]
/** 离 p 最近的能走的格子。 */
function nearestOpenCell(grid, p) {
  let best = -1, bestD = Infinity
  for (const i of grid.free) {
    const c = cellCenter(grid, i)
    const d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2
    if (d < bestD) { bestD = d; best = i }
  }
  return best
}
/** 网格上的 A*（8 邻接，斜着走不能切过挡住的角）。返回格子序号列表，走不通返回 null。 */
function gridAStar(grid, start, goal) {
  const { cols, rows, open } = grid
  const h = (i) => {
    const dx = Math.abs((i % cols) - (goal % cols)), dy = Math.abs(Math.floor(i / cols) - Math.floor(goal / cols))
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)
  }
  const g = new Map([[start, 0]])
  const prev = new Map()
  const openSet = new Map([[start, h(start)]])
  const closed = new Set()
  while (openSet.size) {
    let current = -1, bestF = Infinity
    for (const [i, f] of openSet) if (f < bestF) { bestF = f; current = i }
    if (current === goal) break
    openSet.delete(current)
    closed.add(current)
    const cx = current % cols, cy = Math.floor(current / cols)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = cx + dx, ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const n = ny * cols + nx
        if (!open[n] || closed.has(n)) continue
        if (dx && dy && (!open[cy * cols + nx] || !open[ny * cols + cx])) continue
        const cost = g.get(current) + (dx && dy ? Math.SQRT2 : 1)
        if (!g.has(n) || cost < g.get(n)) { g.set(n, cost); prev.set(n, current); openSet.set(n, cost + h(n)) }
      }
    }
  }
  if (!g.has(goal)) return null
  const out = [goal]
  while (out[0] !== start) out.unshift(prev.get(out[0]))
  return out
}
/** a → b 这条直线整段都在地板里（每隔半格取样）。 */
function clearLine(scene, a, b) {
  const steps = Math.max(1, Math.ceil(dist(a, b) / (FLOOR_CELL / 2)))
  for (let k = 1; k < steps; k++) {
    const t = k / steps
    if (!onFloor(scene, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return false
  }
  return true
}
/** 拉直：从当前点一直往前找最远的、直线能到的点。 */
function stringPull(scene, pts) {
  const out = [pts[0]]
  let i = 0
  while (i < pts.length - 1) {
    let j = pts.length - 1
    while (j > i + 1 && !clearLine(scene, pts[i], pts[j])) j--
    out.push(pts[j])
    i = j
  }
  return out
}
/**
 * 拐角换成圆弧（二次贝塞尔，每个角 8 段）。圆弧会往里切一点，切出地板就把半径减半再试，试三次不行就留直角。
 * @param {number[][]} pts @returns {number[][]}
 */
export function roundCorners(scene, pts, radius = CORNER_RADIUS) {
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]])
  const out = [[pts[0][0], pts[0][1]]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, p, b] = [out[out.length - 1], pts[i], pts[i + 1]]
    const la = dist(a, p), lb = dist(p, b)
    let r = Math.min(radius, la / 2, lb / 2)
    let curve = null
    for (let attempt = 0; attempt < 3 && r > 4; attempt++, r /= 2) {
      const p1 = [p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r]
      const p2 = [p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r]
      const samples = []
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, u = 1 - t
        samples.push([u * u * p1[0] + 2 * u * t * p[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * p[1] + t * t * p2[1]])
      }
      if (!scene.floor || samples.every((s) => onFloor(scene, s))) { curve = samples; break }
    }
    out.push(...(curve ?? [[p[0], p[1]]]))
  }
  out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]])
  return out.filter((q, i) => i === 0 || dist(q, out[i - 1]) > 1e-6)
}
/** 直线路线弯一点（中点往旁边挪 length × BEND，再改圆弧），人不会像尺子画出来的那样走；弯出地板就不弯。 */
export const BEND = 0.12
function bendLine(scene, a, b, random) {
  const len = dist(a, b)
  if (len < 160) return [a, b]
  const side = random() < 0.5 ? -1 : 1
  const amount = side * len * BEND * (0.4 + 0.6 * random())
  const mid = [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * amount, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * amount]
  if (!onFloor(scene, mid) || !clearLine(scene, a, mid) || !clearLine(scene, mid, b)) return [a, b]
  return roundCorners(scene, [a, mid, b], len)
}
/**
 * 地板上的路线：from 是锚点名或 { x, y }，to 是锚点名（spot 用它当前的坐标）。
 * 起点、终点各自接到最近的能走的格子，格子之间 A*，再拉直、拐角改圆弧。起点或终点不在地板里时先直线走进来 / 走出去。
 * 传了 random 时，一眼能走到的直线路线会随机弯一点（bendLine）。
 * @returns {{ points: Array<{ x: number, y: number }>, length: number }}
 */
export function planFloorPath(scene, from, to, random = null) {
  if (!scene.anchors[to]) throw new Error(`没有这个锚点：${JSON.stringify(to)}`)
  let start
  if (typeof from === 'string') {
    if (!scene.anchors[from]) throw new Error(`没有这个锚点：${JSON.stringify(from)}`)
    const s = standPoint(scene, from)
    start = [s.x, s.y]
  } else start = [num(from?.x, '出发点 x'), num(from?.y, '出发点 y')]
  const g = standPoint(scene, to)
  const goal = [g.x, g.y]
  const make = (pts) => {
    const points = pts.map((p) => ({ x: p[0], y: p[1] })).filter((p, i, all) => i === 0 || p.x !== all[i - 1].x || p.y !== all[i - 1].y)
    const length = points.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0), 0)
    return { points, length }
  }
  if (dist(start, goal) < 1e-6) return make([goal])
  if (onFloor(scene, start) && onFloor(scene, goal) && clearLine(scene, start, goal)) return make(random ? bendLine(scene, start, goal, random) : [start, goal])
  const grid = floorGrid(scene)
  const a = nearestOpenCell(grid, start), b = nearestOpenCell(grid, goal)
  const cells = a >= 0 && b >= 0 ? gridAStar(grid, a, b) : null
  if (!cells) return make([start, goal]) // 地板画坏了（不连通）：直接走过去，总比站着不动好
  const raw = [start, ...cells.map((i) => cellCenter(grid, i)), goal]
  return make(roundCorners(scene, stringPull(scene, raw)))
}
/**
 * 挑一个地板上的点去逛：离边缘够远、离现在的位置至少 WANDER_MIN_DIST（挑不到就放宽）。
 * @param {{ x: number, y: number }|null} from
 * @returns {{ x: number, y: number }|null} 没有 floor 返回 null
 */
export function randomSpot(scene, random = Math.random, from = null) {
  if (!scene.floor) return null
  const grid = floorGrid(scene)
  if (!grid.free.length) return null
  const pick = () => cellCenter(grid, grid.free[Math.min(grid.free.length - 1, Math.floor(Math.max(0, random()) * grid.free.length))])
  let best = null
  for (let tries = 0; tries < 24; tries++) {
    const c = pick()
    const d = from ? Math.hypot(c[0] - from.x, c[1] - from.y) : Infinity
    if (d >= WANDER_MIN_DIST) return { x: c[0], y: c[1] }
    if (!best || d > best.d) best = { x: c[0], y: c[1], d }
  }
  return { x: best.x, y: best.y }
}
/** 把临时目的地 spot 挪到 p（返回新的 scene，原来的不动）。 */
export function withSpot(scene, p) {
  if (!scene.anchors[SPOT]) return scene
  return { ...scene, anchors: { ...scene.anchors, [SPOT]: { ...scene.anchors[SPOT], x: p.x, y: p.y } } }
}

// ───────────────────────── 走动的快慢 ─────────────────────────

/**
 * 起步加速、中间匀速、到站减速（梯形速度）：走 length 要多久（毫秒）。ramp = 0 就是匀速。
 */
export function walkDurationMs(length, speed = WALK_SPEED, ramp = 0) {
  const L = Math.max(0, length)
  if (!(ramp > 0)) return (L / speed) * 1000
  const rampDist = (speed * ramp) / 2000
  if (L >= 2 * rampDist) return 2 * ramp + ((L - 2 * rampDist) / speed) * 1000
  const accel = speed / (ramp / 1000)
  return 2 * Math.sqrt(L / accel) * 1000
}
/** 梯形速度下第 elapsedMs 毫秒的速度（像素/秒）。 */
export function walkSpeedAt(elapsedMs, length, speed = WALK_SPEED, ramp = 0) {
  if (!(ramp > 0)) return speed
  const total = walkDurationMs(length, speed, ramp)
  const t = Math.max(0, elapsedMs)
  if (t >= total) return 0
  const accel = speed / (ramp / 1000)
  return Math.min(speed, accel * (Math.min(t, total - t) / 1000))
}
/** 梯形速度下走了 elapsedMs 时走了多远（不超过 length）。 */
export function walkDistanceAt(elapsedMs, length, speed = WALK_SPEED, ramp = 0) {
  const L = Math.max(0, length)
  const t = Math.max(0, elapsedMs)
  if (!(ramp > 0)) return Math.min(L, (speed * t) / 1000)
  const total = walkDurationMs(L, speed, ramp)
  if (t >= total) return L
  const accel = speed / (ramp / 1000) // 像素/秒²
  const rampDist = (speed * ramp) / 2000
  if (L < 2 * rampDist) { // 三角形：没到全速就开始减速
    const half = total / 2
    if (t <= half) return 0.5 * accel * (t / 1000) ** 2
    return L - 0.5 * accel * ((total - t) / 1000) ** 2
  }
  if (t <= ramp) return 0.5 * accel * (t / 1000) ** 2
  if (t <= total - ramp) return rampDist + (speed * (t - ramp)) / 1000
  return L - 0.5 * accel * ((total - t) / 1000) ** 2
}
/**
 * 页面用的走动：梯形速度 + 近大远小（远处的一段路在屏幕上短，按“实际距离” = 屏幕长度 ÷ depth 来走，所以远处走得慢、步子小）。
 * @returns {{ x: number, y: number, height: number, facing: 1|-1, done: boolean, progress: number, travelled: number, pace: number }}
 *   travelled 是走过的“实际距离”（换走路帧用），pace 是此刻速度占全速的比例（0–1，脚步起伏跟着它）
 */
export function walkMotion(scene, path, elapsedMs, { speed = WALK_SPEED, ramp = WALK_RAMP_MS, initialFacing = 1 } = {}) {
  const pts = path.points
  const segs = []
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const w = len / depth(scene, (a.y + b.y) / 2)
    segs.push({ a, b, len, w })
    total += w
  }
  const duration = walkDurationMs(total, speed, ramp)
  const t = Math.max(0, elapsedMs)
  const done = t >= duration
  const travelled = done ? total : walkDistanceAt(t, total, speed, ramp)
  const pace = done || total === 0 ? 0 : walkSpeedAt(t, total, speed, ramp) / speed
  let facing = initialFacing
  let remaining = travelled
  const out = (x, y) => ({ x, y, height: heightAt(scene, y), facing, done, progress: total ? Math.min(1, travelled / total) : 1, travelled, pace })
  for (const { a, b, len, w } of segs) {
    if (Math.abs(b.x - a.x) > Math.max(0.5, FACING_RATIO * len)) facing = b.x < a.x ? -1 : 1
    if (remaining <= w && !done) {
      const k = w === 0 ? 1 : remaining / w
      return out(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k)
    }
    remaining -= w
  }
  const last = pts[pts.length - 1]
  return out(last.x, last.y)
}

/**
 * 走到第 elapsedMs 毫秒时在哪：匀速沿折线，高度按脚底 y 的 depth 实时变，朝向看当前这段的水平方向（竖直段沿用上一段）。
 * @param {{ points: Array<{ x: number, y: number }> }} path planPath 的结果
 * @returns {{ x: number, y: number, height: number, facing: 1|-1, done: boolean, progress: number }}
 */
export function walkPosition(scene, path, elapsedMs, speed = WALK_SPEED, initialFacing = 1) {
  const pts = path.points
  let remaining = Math.max(0, elapsedMs) * speed / 1000
  let facing = initialFacing
  const total = pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0)
  const result = (x, y, done, walked) => ({ x, y, height: heightAt(scene, y), facing, done, progress: total ? Math.min(1, walked / total) : 1 })
  let walked = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (Math.abs(b.x - a.x) > Math.max(0.5, FACING_RATIO * len)) facing = b.x < a.x ? -1 : 1
    if (remaining <= len) {
      const t = len === 0 ? 1 : remaining / len
      return result(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, false, walked + remaining)
    }
    remaining -= len
    walked += len
  }
  const last = pts[pts.length - 1]
  return result(last.x, last.y, true, total)
}

// ───────────────────────── 裁剪 ─────────────────────────

/** 多边形 → CSS clip-path（百分比，元素尺寸怎么变都对）；窗外的雨用它限制在窗玻璃里。 */
export function clipPolygon(polygon, width, height) {
  const pct = (v, total) => `${Math.round((v / total) * 10000) / 100}%`
  return `polygon(${polygon.map(([x, y]) => `${pct(x, width)} ${pct(y, height)}`).join(', ')})`
}

// ───────────────────────── 组件、合成图（v2） ─────────────────────────

/** 物件（家具组件、她）的 z-index：flat 的永远垫底，其它按底边 y（y 越大越靠前）。 */
export function zIndexFor(thing) { return thing.flat ? Z_FLAT : Z_BASE + Math.round(thing.y) }
/** 物件按画的先后排（后面的盖住前面的）；同 z 时保持原顺序。 */
export function thingOrder(things) {
  return things.map((t, i) => ({ t, i, z: zIndexFor(t) })).sort((a, b) => a.z - b.z || a.i - b.i).map(({ t }) => t.name)
}

/**
 * 她坐在 seated（锚点名；没坐进合成图就是 null）时，每件组件显示哪张图、缩放多少。
 * lampOff 为真时，登记了灯灭版的姿势图（poses.<锚点>.off）换成灯灭版，并带上 dark: true。
 * @returns {Record<string, { image: string, scale: number, composite: boolean, dark?: boolean }>}
 */
/**
 * 片子盖不住整张姿势图时（趴床玩手机的姿势图带着床头柜上「空充电座」那一小块，原地循环片的框只到她身边），片子播着也不能把姿势图整张藏起来：
 * 藏了那一小块就露出底图（充电座上又冒出一只手机）。返回姿势图里要挖掉的那个洞（片子盖着的部分，姿势图自己的像素坐标）；片子盖得住整张 → null（照旧整张藏）。
 */
export function poseHole(poseRect, clipRect) {
  if (!poseRect || !clipRect) return null
  const [px, py, pw, ph] = poseRect, [cx, cy, cw, ch] = clipRect
  if (cx <= px && cy <= py && cx + cw >= px + pw && cy + ch >= py + ph) return null
  const x1 = Math.max(0, cx - px), y1 = Math.max(0, cy - py), x2 = Math.min(pw, cx + cw - px), y2 = Math.min(ph, cy + ch - py)
  if (x2 <= x1 || y2 <= y1) return null // 片子和姿势图不挨着：没什么可挖的，照旧整张藏
  return { x1, y1, x2, y2, w: pw, h: ph }
}

export function componentImages(scene, seated = null, { lampOff = false } = {}) {
  const a = seated ? scene.anchors[seated] : null
  const dark = lampOff && a?.pose ? scene.poses?.[seated]?.off ?? null : null
  const out = {}
  for (const c of scene.components ?? []) {
    if (!(a?.composite && a.component === c.name)) out[c.name] = { image: c.image, scale: c.scale, composite: false }
    else if (dark) out[c.name] = { image: dark, scale: a.compositeScale, composite: true, dark: true }
    else out[c.name] = { image: a.composite, scale: a.compositeScale, composite: true }
  }
  return out
}

const samePoint = (a, b) => Boolean(a && b) && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6

/**
 * 合成图替换的状态机：她现在 { anchor, seated }（seated = 合成图正显示着），要去 target，下一步做什么。页面做完一步再问一次，直到 'none'。
 * - 'unseat'：合成图淡出换回空家具，同时在站位淡入站姿（之后才能走或换图）
 * - 'walk'：沿走廊走到 target 的站位
 * - 'seat'：在站位播坐下帧，再淡入 target 的合成图、隐藏人物
 * - 'swap'：同一个站位的两张合成图直接交叉淡入淡出（坐床沿 → 睡被窝 → 趴着玩手机）
 * - 'clip'：登记了 current.anchor → target 的过渡片、她正定格在 current.anchor 的静态画面上：播片，播完直接是 target 的静态画面
 * - 'none'：已经就位（普通锚点直接换图、happy/递文件原地换图都在这里）
 * hold：happy/递文件期间不坐进合成图（要单独画她的表情），也不播过渡片。
 * clips：false 时不考虑过渡片（减少动态效果、settle 一步到位）；skip：加载失败过的 clip，跳过走原流程。
 */
export function nextSeatAction(scene, current, target, { hold = false, clips = true, skip = null } = {}) {
  const tgt = scene.anchors[target]
  if (!tgt) return 'none'
  if (clips && !hold && current.anchor !== target && restingAt(scene, current) && transitionFor(scene, current.anchor, target, skip)) return 'clip'
  const here = standPoint(scene, current.anchor)
  const there = standPoint(scene, target)
  if (current.seated) {
    if (hold) return 'unseat'
    if (current.anchor === target) return 'none'
    if (tgt.composite && samePoint(here, there)) return 'swap'
    return 'unseat'
  }
  if (!samePoint(here, there)) return 'walk'
  return tgt.composite && !hold ? 'seat' : 'none'
}

/** 站着（不在合成图里、也不在普通锚点上）时用的图：sit 动画第一帧是同画风的站姿。 */
export function standingSprite(scene) { return scene.animations.sit?.frames[0] ?? scene.animations.walk?.frames[0] ?? 'idle' }

// ───────────────────────── 姿势 ─────────────────────────

export function isSeated(spriteName) { return typeof spriteName === 'string' && SEATED_PATTERN.test(spriteName) }

/**
 * 站定时用哪张图：递文件 done > happy > 锚点的 sprite > 状态底图。走路时不调它（走路播 animations.walk）。
 * @param {{ state?: string, handoff?: boolean, anchor?: { sprite: string }|null }} view
 */
export function poseFor(view = {}) {
  if (view.handoff) return 'done'
  if (view.state === 'happy') return 'happy'
  if (view.anchor?.sprite) return view.anchor.sprite
  return STATE_POSES[view.state] ?? 'idle'
}

// ───────────────────────── 行为状态机 ─────────────────────────

function between([lo, hi], random) { return lo + Math.max(0, Math.min(1, random())) * (hi - lo) }
export function roamDelay(random = Math.random) { return between(ROAM_DELAY_MS, random) }
export function roamStay(random = Math.random) { return between(ROAM_STAY_MS, random) }

/** 状态机能去的目的地：看手机 > 睡觉 > 书桌 > happy 原地 > 出去逛 > 床。 */
export function destinationFor(b) {
  if (b.reading) return 'phone'
  if (b.state === 'sleep') return 'sleep'
  if (b.state === 'watch' || b.state === 'translate') return 'desk'
  if (b.state === 'happy') return b.destination ?? HOME
  if (b.roam) return b.roam
  return HOME
}

/** 场景里实际有的出门目的地；能自由走动（有 spot）时多一个 spot（地板上随便一个点）。 */
export function roamTargets(scene) {
  const list = ROAM_TARGETS.filter((name) => scene?.anchors?.[name])
  const out = list.length ? list : [...ROAM_TARGETS]
  return scene?.anchors?.[SPOT] ? [...out, SPOT] : out
}
export function wanderStay(random = Math.random) { return between(WANDER_STAY_MS, random) }
/**
 * 出门去哪：能自由走动时 WANDER_SHARE 的机会去地板上随便一个点，其余在地毯、窗边、书架这些地方里挑（不和上次重复）。
 * @returns {{ target: string, stay: number }}
 */
function pickRoam(b, random) {
  const targets = b.roamTargets ?? ROAM_TARGETS
  const places = targets.filter((t) => t !== SPOT)
  if (targets.includes(SPOT) && (random() < WANDER_SHARE || !places.length)) return { target: SPOT, stay: wanderStay(random), passby: false }
  // 路过型：只是去窗边站一小会儿就回（上一次不是刚从窗边回来）
  if (places.includes(PASSBY_TARGET) && b.lastRoam !== PASSBY_TARGET && random() < PASSBY_SHARE) return { target: PASSBY_TARGET, stay: passbyStay(random), passby: true }
  const target = selectIdleAction(b.lastRoam === SPOT ? null : b.lastRoam, random, places.length ? places : [...ROAM_TARGETS])
  return { target, stay: roamStay(random), passby: false }
}
export function passbyStay(random = Math.random) { return between(PASSBY_STAY_MS, random) }

export function createBehavior(now = 0, random = Math.random, targets = ROAM_TARGETS) {
  // spotId：每挑一次新的空地 +1（目的地一直是 spot 时页面靠它知道该换个点了）
  // wokeUp / wokeAt：睡着时来了消息、被叫醒的时刻（见 WAKE）；看完、回完话就清掉
  return { roamTargets: [...targets], state: 'idle', reading: false, readingUntil: null, roam: null, lastRoam: null, roamUntil: null, passby: false, nextRoamAt: now + roamDelay(random), replyUntil: null, destination: HOME, spotId: 0, wokeUp: false, wokeAt: null }
}

function canRoam(b) { return (b.state === 'idle' || b.state === 'wait') && !b.reading }

/**
 * 推进状态机。event：{ type: 'state', state } | { type: 'incoming' } | { type: 'reply' } | { type: 'roam', target, stayMs? } | { type: 'tick' }。
 * 纯函数：返回新对象，时间由调用方传 now（毫秒），随机数可注入。
 */
export function behaviorStep(b, event, now, random = Math.random) {
  const next = { ...b }
  switch (event?.type) {
    case 'state': {
      const state = typeof event.state === 'string' ? event.state : 'idle'
      if (state !== next.state) {
        const wasFree = canRoam(next)
        next.state = state
        if (!canRoam(next) || !wasFree) { next.roam = null; next.roamUntil = null; next.nextRoamAt = now + roamDelay(random) }
      }
      break
    }
    case 'incoming':
      // 正在睡（目的地是床上睡觉，或者已经醒着拿着手机）：算被叫醒，在床上看手机（wakeDestination）
      if (!next.wokeUp && (b.destination === 'sleep' || b.destination === WAKE)) { next.wokeUp = true; next.wokeAt = now }
      next.reading = true
      next.readingUntil = now + READING_MS
      next.roam = null
      next.roamUntil = null
      next.replyUntil = null
      break
    case 'reply':
      next.reading = false
      next.readingUntil = null
      next.replyUntil = now + REPLY_MS
      next.nextRoamAt = now + roamDelay(random)
      break
    case 'roam':
      next.roam = typeof event.target === 'string' && event.target ? event.target : null // 锚点是否存在由页面检查
      next.roamUntil = next.roam ? now + (Number(event.stayMs) > 0 ? Number(event.stayMs) : next.roam === SPOT ? wanderStay(random) : roamStay(random)) : null
      if (next.roam === SPOT) next.spotId = (next.spotId ?? 0) + 1
      if (!next.roam) next.nextRoamAt = now + roamDelay(random)
      break
    default:
      break
  }
  if (next.reading && next.readingUntil != null && now >= next.readingUntil) { next.reading = false; next.readingUntil = null; next.nextRoamAt = now + roamDelay(random) }
  if (next.replyUntil != null && now >= next.replyUntil) next.replyUntil = null
  if (next.wokeUp && !next.reading && next.replyUntil == null) { next.wokeUp = false; next.wokeAt = null }
  if (next.roam && next.roamUntil != null && now >= next.roamUntil) {
    // 逛完一处：能自由走动时多半接着逛下一处，不然回床上歇一会儿
    const chain = canRoam(next) && (next.roamTargets ?? []).includes(SPOT) && random() < WANDER_CHAIN
    next.roam = null
    next.roamUntil = null
    next.passby = false
    next.nextRoamAt = chain ? now : now + roamDelay(random)
  }
  if (canRoam(next) && !next.roam && now >= next.nextRoamAt) {
    const { target, stay, passby } = pickRoam(next, random)
    next.roam = target
    next.lastRoam = target
    next.roamUntil = now + stay
    next.passby = passby // 路过型：去窗边站约 20 秒就回
    if (target === SPOT) next.spotId = (next.spotId ?? 0) + 1
  }
  next.destination = destinationFor(next)
  return next
}

/** 下一次该叫 tick 的时间（毫秒）；没事要做就 null。 */
export function nextWakeAt(b, now = -Infinity) {
  const woke = b.wokeUp && Number.isFinite(b.wokeAt) && b.wokeAt + WAKE_READ_MS > now ? b.wokeAt + WAKE_READ_MS : null // 看够了要不要去书桌
  const times = [b.readingUntil, b.replyUntil, b.roamUntil, canRoam(b) && !b.roam ? b.nextRoamAt : null, woke].filter((t) => Number.isFinite(t))
  return times.length ? Math.min(...times) : null
}

// ───────────────────────── 她的生活（桥插件 /desk-fish/life） ─────────────────────────
// 主进程每 60 秒拉一次 life 推给房间页（fish:life）。没有 life（旧桥插件、拉不到）时房间照旧只跟状态走。
// 优先级：短期状态（watch/translate → 书桌、看手机等回复 → 床上玩手机、happy/offline 照旧）> 此刻在干的活（fish.live）> 作息睡觉 > 在做什么 > 早上 > 发呆。
// fish.live（桥插件 status 里的实时状态）由主进程并进 fish:life 一起推（life.live），见 main.mjs 的 lifePayload。

export const LIFE_PHASES = Object.freeze(['sleep', 'morning', 'day', 'evening'])
export const LIFE_ACTIVITIES = Object.freeze(['post', 'reply', 'watch', 'diary', 'idle'])
export const LIFE_WEATHER = Object.freeze(['rain', 'clear', 'cloudy', 'unknown'])
/** 发动态、回评论、写日记都在书桌上干。 */
export const LIFE_DESK_KINDS = Object.freeze(['post', 'reply', 'diary'])
/** 起床后先在床沿坐这么久，再去书桌。 */
export const MORNING_SIT_MS = 15 * 60_000
/** 此刻在看视频、画图、调研、发东西：去书桌；回话：去拿手机。 */
export const LIVE_DESK_PHASES = Object.freeze(['watching', 'drawing', 'researching', 'posting'])
export const LIVE_PHONE_PHASES = Object.freeze(['replying'])
/** 发呆时每这么久换一个地方（地毯看书 ↔ 窗边）。 */
export const IDLE_ROTATE_MS = 10 * 60_000
export const LIFE_IDLE_SPOTS = Object.freeze(['rug', 'window'])

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isoOrNull = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null)
const strOrNull = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/**
 * 桥插件 /desk-fish/life 的响应 → 房间要的 life；不是合法响应（ok 不是 true、旧桥插件返回网页）→ null。
 * 字段缺了就降级：phase 不认识 → clock 为 null；activity 不认识 → idle；weather 不认识 → unknown。
 * 主进程并进来的 live（fish.live）合法时多一个 live 字段（lib/room.mjs 的 normalizeLive），没有就不带这个键。
 * @returns {{ at: string, clock: { phase: string, wakeAt: string|null, bedAt: string|null }|null,
 *   activity: { kind: string, since: string|null, detail: string|null }, weather: { kind: string, updatedAt: string|null },
 *   live?: { phase: string, tool: string|null, detail: string|null, since: string, at: string } }|null}
 */
export function normalizeLife(json) {
  if (!isObj(json) || json.ok !== true) return null
  const c = isObj(json.clock) ? json.clock : null
  const a = isObj(json.activity) ? json.activity : {}
  const w = isObj(json.weather) ? json.weather : {}
  const live = normalizeLive(json.live)
  return {
    at: isoOrNull(json.at) ?? new Date().toISOString(),
    clock: c && LIFE_PHASES.includes(c.phase) ? { phase: c.phase, wakeAt: isoOrNull(c.wakeAt), bedAt: isoOrNull(c.bedAt) } : null,
    activity: { kind: LIFE_ACTIVITIES.includes(a.kind) ? a.kind : 'idle', since: isoOrNull(a.since), detail: strOrNull(a.detail) },
    weather: { kind: LIFE_WEATHER.includes(w.kind) ? w.kind : 'unknown', updatedAt: isoOrNull(w.updatedAt) },
    ...(live ? { live } : {}),
  }
}

/** life 里此刻在干的活决定的锚点：看视频 / 画图 / 调研 / 发东西 → desk，回话 → phone；不新鲜、没有、别的阶段 → null。 */
function liveTarget(life, now) {
  const live = activeLive(life?.live, now)
  if (!live) return null
  if (LIVE_DESK_PHASES.includes(live.phase)) return 'desk'
  if (LIVE_PHONE_PHASES.includes(live.phase)) return 'phone'
  return null
}

function idleSpots(anchors) {
  const list = LIFE_IDLE_SPOTS.filter((name) => !anchors || anchors.includes(name))
  return list.length ? list : [HOME]
}
function idleBase(life) {
  const since = Date.parse(life?.activity?.since ?? '')
  return Number.isFinite(since) ? since : 0
}

/**
 * 按她的生活决定去哪个锚点。纯函数。
 * @param {object|null} life normalizeLife 的结果
 * @param {string} state 房间现在的短期状态：'watch' | 'translate' | 'chat'（看手机等回复）| 'happy' | 'offline' | 'idle' | 'sleep' | 'wait'
 * @param {{ now?: number, anchors?: string[]|null }} options now 是墙上时间（毫秒）；anchors 是场景里有的锚点名（v1 没有地毯）
 * @returns {string|null} 锚点名；null = life 不管（没有 life，或 happy/offline 照旧）
 *
 * - watch / translate → desk；chat → phone；happy / offline → null（状态短期覆盖，结束后回到 life 决定的位置）
 * - 此刻在干的活（life.live，新鲜的）：看视频 / 画图 / 调研 / 发东西 → desk，回话 → phone（她在干活就不按作息睡觉）
 * - 状态里的 sleep、wait 不覆盖：有 life 时睡不睡看作息（sleep 状态只是"不在醒来窗口里"），wait 只是角标
 * - 作息 sleep → sleep（床上睡）
 * - 在做什么：post / reply / diary → desk，watch → phone
 * - morning：起床后 15 分钟内坐床沿（bed），之后去书桌（desk）
 * - 其它（发呆）：地毯看书 ↔ 窗边，从 activity.since 起每 10 分钟换一次
 */
export function lifeTarget(life, state, { now = Date.now(), anchors = null } = {}) {
  if (state === 'watch' || state === 'translate') return 'desk'
  if (state === 'chat') return 'phone'
  if (state === 'happy' || state === 'offline') return null
  if (!isObj(life)) return null
  const live = liveTarget(life, now)
  if (live) return live
  const phase = life.clock?.phase ?? null
  const kind = life.activity?.kind ?? null
  if (phase === 'sleep') return 'sleep'
  if (LIFE_DESK_KINDS.includes(kind)) return 'desk'
  if (kind === 'watch') return 'phone'
  if (phase === 'morning') {
    const wake = Date.parse(life.clock.wakeAt ?? '')
    return Number.isFinite(wake) && now >= wake && now - wake < MORNING_SIT_MS ? 'bed' : 'desk'
  }
  if (!phase && !kind) return null
  if (anchors?.includes(SPOT)) return FREE // 能自由走动：发呆时自己在房间里逛（行为状态机挑地方）
  const spots = idleSpots(anchors)
  return spots[Math.floor(Math.max(0, now - idleBase(life)) / IDLE_ROTATE_MS) % spots.length]
}

/**
 * 下一次 lifeTarget 可能变的墙上时间（早上坐够了、发呆该换地方了、此刻的活不新鲜了）；没有 → null。
 * 作息和在做什么的变化靠主进程每分钟推，live 的变化靠主进程每 5 秒的状态轮询推。
 */
export function lifeWakeAt(life, state, { now = Date.now(), anchors = null } = {}) {
  if (!isObj(life) || ['watch', 'translate', 'chat', 'happy', 'offline'].includes(state)) return null
  if (liveTarget(life, now) !== null) return liveExpiresAt(life.live)
  const target = lifeTarget(life, state, { now, anchors })
  if (target === FREE) return null // 自己逛，没有要按时换的地方
  const phase = life.clock?.phase
  if (phase === 'morning' && target === 'bed') return Date.parse(life.clock.wakeAt) + MORNING_SIT_MS
  if (target !== null && idleSpots(anchors).includes(target) && idleSpots(anchors).length > 1 && phase !== 'morning') {
    const base = idleBase(life)
    return base + (Math.floor(Math.max(0, now - base) / IDLE_ROTATE_MS) + 1) * IDLE_ROTATE_MS
  }
  return null
}

/**
 * 睡着时被消息叫醒（b.wokeUp，见 WAKE）：看消息、回完话那几秒都躺在床上拿着手机（wake），不起床去趴着玩手机；
 * 拿着手机看够 WAKE_READ_MS 以后，life.live 说她在干要用电脑的活（看视频 / 画图 / 调研 / 发东西）就去书桌。
 * at 是状态机的时间（和 wokeAt 同一个钟），now 是墙上时间（看 live 新不新鲜）。场景里没有 wake 锚点时原样。
 * 在 destinationWithLife 之后调用。
 */
export function wakeDestination(b, life, { at, now = Date.now(), anchors = null } = {}) {
  if (!b?.wokeUp || !anchors?.includes(WAKE) || !(b.reading || b.replyUntil != null)) return b
  const readEnough = Number.isFinite(b.wokeAt) && Number.isFinite(at) && at - b.wokeAt >= WAKE_READ_MS
  let target = b.destination
  if (!readEnough) target = WAKE
  else if (liveTarget(life, now) === 'desk') target = 'desk'
  else if (target === 'phone' || target === 'sleep') target = WAKE
  return target === b.destination ? b : { ...b, destination: target }
}

/** 状态机走完一步后，按 life 改目的地（看手机算 chat）；life 不管、或者让她自己逛（FREE）时原样返回。 */
export function destinationWithLife(b, life, options = {}) {
  const target = lifeTarget(life, b.reading ? 'chat' : b.state, options)
  return target === null || target === FREE || target === b.destination ? b : { ...b, destination: target }
}
/**
 * 行为状态机该按哪个状态走：桥插件的 sleep 只是“不在醒来窗口里”，作息说她醒着在发呆（FREE）时按 idle 走，她才会出门逛。
 */
export function behaviorState(state, life, options = {}) {
  if (state === 'sleep' && life && lifeTarget(life, 'sleep', options) === FREE) return 'idle'
  return state
}

/**
 * 房间的灯和窗外：
 * - asleep：熄灯 + 暗蓝。有 life 且 life 管的时候 = 她要去床上睡（lifeTarget 是 sleep），否则照旧看状态 sleep。
 * - rain：rain → true，clear / cloudy → false，unknown / 没有 life → null（照旧：有窗就下雨）。
 * - sky：晴天窗外提亮。'day'（早上、白天）、'night'（晚上，亮一点点）；不晴、她在睡觉 → null。
 */
export function lifeAmbience(life, state, options = {}) {
  const target = lifeTarget(life, state, options)
  const asleep = isObj(life) && target !== null ? target === 'sleep' : state === 'sleep' // FREE：醒着
  const kind = isObj(life) ? life.weather?.kind : null
  const rain = kind === 'rain' ? true : kind === 'clear' || kind === 'cloudy' ? false : null
  const phase = isObj(life) ? life.clock?.phase : null
  const sky = kind === 'clear' && !asleep && phase && phase !== 'sleep' ? (phase === 'evening' ? 'night' : 'day') : null
  return { asleep, rain, sky }
}

/**
 * 演示和截图用：造一份 life（normalizeLife 之后的样子）。
 * @param {number} now 墙上时间
 * @param {{ phase?: string, kind?: string, weather?: string, wakeAgoMs?: number, sinceAgoMs?: number, detail?: string }} options
 */
export function sampleLife(now, { phase = 'day', kind = 'idle', weather = 'unknown', wakeAgoMs = 3 * 60 * 60_000, sinceAgoMs = 0, detail = null } = {}) {
  const iso = (ms) => new Date(ms).toISOString()
  return normalizeLife({
    ok: true,
    at: iso(now),
    clock: { phase, wakeAt: iso(now - wakeAgoMs), bedAt: iso(now - wakeAgoMs + 15 * 60 * 60_000) },
    activity: { kind, since: iso(now - sinceAgoMs), detail },
    weather: { kind: weather, updatedAt: weather === 'unknown' ? null : iso(now) },
  })
}
