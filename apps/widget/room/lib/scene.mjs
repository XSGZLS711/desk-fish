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
/** 走路速度：舞台像素/秒。 */
export const WALK_SPEED = 180
/** 姿势切换的交叉淡入淡出时长。 */
export const FADE_MS = 400
/** 待机位、偶尔去的地方、节奏。 */
export const HOME = 'bed'
export const ROAM_TARGETS = Object.freeze(['front', 'window', 'bookshelf', 'rug']) // 场景里没有的锚点会被 roamTargets 去掉
export const ROAM_DELAY_MS = Object.freeze([120_000, 300_000]) // 每 2–5 分钟出去一次
export const ROAM_STAY_MS = Object.freeze([60_000, 120_000]) // 待 1–2 分钟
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
/** transitions 的 from/to 通配符。 */
export const ANY = '*'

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
 *   components: object[], anchors: object, walk: object, ambient: object, animations: object }}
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
  if (am.mug) ambient.mug = { x: num(am.mug.x, 'ambient.mug.x'), y: num(am.mug.y, 'ambient.mug.y'), effect: 'steam' }
  const transitions = parseTransitions(json.transitions, anchors)
  const animations = {}
  for (const [name, anim] of Object.entries(json.animations ?? DEFAULT_ANIMATIONS)) {
    if (name === 'comment') continue
    if (!Array.isArray(anim?.frames) || anim.frames.length === 0 || anim.frames.some((f) => typeof f !== 'string' || !f)) throw new Error(`animations.${name} 缺 frames`)
    animations[name] = { frames: [...anim.frames], fps: positive(anim.fps, `animations.${name}.fps`), facing: anim.facing === 'left' ? 'left' : 'right' }
  }
  return {
    version: 2, shell: json.shell, width, height, depth, baseHeight,
    components, anchors, walk: { corridor, spurs }, ambient, animations, transitions,
  }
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
      if (typeof ref !== 'string' || !ref) throw new Error(`过渡 ${i} 缺 ${field}（锚点名或 *）`)
      if (ref !== ANY && !anchors[ref]) throw new Error(`过渡 ${i} 的 ${field} 引用了不存在的锚点 ${JSON.stringify(ref)}`)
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
/** 场景登记的全部过渡片（相对 assets/room2/），预加载和校验用。 */
export function sceneClips(scene) { return [...new Set((scene?.transitions ?? []).map((t) => t.clip))] }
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
export function planPath(scene, from, to) {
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

/** 整条路要走多久（毫秒）。 */
export function walkDurationMs(length, speed = WALK_SPEED) { return (Math.max(0, length) / speed) * 1000 }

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
    if (Math.abs(b.x - a.x) > 0.5) facing = b.x < a.x ? -1 : 1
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
 * @returns {Record<string, { image: string, scale: number, composite: boolean }>}
 */
export function componentImages(scene, seated = null) {
  const a = seated ? scene.anchors[seated] : null
  const out = {}
  for (const c of scene.components ?? []) {
    out[c.name] = a?.composite && a.component === c.name ? { image: a.composite, scale: a.compositeScale, composite: true } : { image: c.image, scale: c.scale, composite: false }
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

/** 场景里实际有的出门目的地。 */
export function roamTargets(scene) {
  const list = ROAM_TARGETS.filter((name) => scene?.anchors?.[name])
  return list.length ? list : [...ROAM_TARGETS]
}

export function createBehavior(now = 0, random = Math.random, targets = ROAM_TARGETS) {
  return { roamTargets: [...targets], state: 'idle', reading: false, readingUntil: null, roam: null, lastRoam: null, roamUntil: null, nextRoamAt: now + roamDelay(random), replyUntil: null, destination: HOME }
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
      next.roamUntil = next.roam ? now + (Number(event.stayMs) > 0 ? Number(event.stayMs) : roamStay(random)) : null
      if (!next.roam) next.nextRoamAt = now + roamDelay(random)
      break
    default:
      break
  }
  if (next.reading && next.readingUntil != null && now >= next.readingUntil) { next.reading = false; next.readingUntil = null; next.nextRoamAt = now + roamDelay(random) }
  if (next.replyUntil != null && now >= next.replyUntil) next.replyUntil = null
  if (next.roam && next.roamUntil != null && now >= next.roamUntil) { next.roam = null; next.roamUntil = null; next.nextRoamAt = now + roamDelay(random) }
  if (canRoam(next) && !next.roam && now >= next.nextRoamAt) {
    next.roam = selectIdleAction(next.lastRoam, random, next.roamTargets ?? ROAM_TARGETS)
    next.lastRoam = next.roam
    next.roamUntil = now + roamStay(random)
  }
  next.destination = destinationFor(next)
  return next
}

/** 下一次该叫 tick 的时间（毫秒）；没事要做就 null。 */
export function nextWakeAt(b) {
  const times = [b.readingUntil, b.replyUntil, b.roamUntil, canRoam(b) && !b.roam ? b.nextRoamAt : null].filter((t) => Number.isFinite(t))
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
  const phase = life.clock?.phase
  if (phase === 'morning' && target === 'bed') return Date.parse(life.clock.wakeAt) + MORNING_SIT_MS
  if (target !== null && idleSpots(anchors).includes(target) && idleSpots(anchors).length > 1 && phase !== 'morning') {
    const base = idleBase(life)
    return base + (Math.floor(Math.max(0, now - base) / IDLE_ROTATE_MS) + 1) * IDLE_ROTATE_MS
  }
  return null
}

/** 状态机走完一步后，按 life 改目的地（看手机算 chat）；life 不管时原样返回。 */
export function destinationWithLife(b, life, options = {}) {
  const target = lifeTarget(life, b.reading ? 'chat' : b.state, options)
  return target === null || target === b.destination ? b : { ...b, destination: target }
}

/**
 * 房间的灯和窗外：
 * - asleep：熄灯 + 暗蓝。有 life 且 life 管的时候 = 她要去床上睡（lifeTarget 是 sleep），否则照旧看状态 sleep。
 * - rain：rain → true，clear / cloudy → false，unknown / 没有 life → null（照旧：有窗就下雨）。
 * - sky：晴天窗外提亮。'day'（早上、白天）、'night'（晚上，亮一点点）；不晴、她在睡觉 → null。
 */
export function lifeAmbience(life, state, options = {}) {
  const target = lifeTarget(life, state, options)
  const asleep = isObj(life) && target !== null ? target === 'sleep' : state === 'sleep'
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
