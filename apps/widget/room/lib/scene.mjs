/**
 * 独立房间场景的纯函数：scene.json 校验、近大远小、沿走廊的路径规划、走动插值、遮挡可见性、行为状态机。
 * 不依赖 DOM 和 Electron；room/room.js、main.mjs 和 test/scene.test.mjs 共用。
 *
 * 坐标全是舞台坐标（wallpaper-night.png 的像素，1536×1024），页面用 transform: scale 整体缩放。
 * 走动：当前位置 → 最近的走廊/支路点 → 沿走廊 → 目标锚点的支路 → 锚点，匀速 WALK_SPEED 像素/秒。
 */
import { selectIdleAction } from '../../lib/room.mjs'

/** scene.json 和各 sprite 目录，都相对 apps/widget/（页面在 room/ 下，前面再加 ../）。 */
export const SCENE_FILE = 'assets/room/scene.json'
export const SCENE_SPRITE_DIRS = Object.freeze(['assets/sprites-room2', 'assets/sprites-anim', 'assets/sprites-v2', 'assets/sprites-room'])
/** 走路速度：舞台像素/秒。 */
export const WALK_SPEED = 180
/** 姿势切换的交叉淡入淡出时长。 */
export const FADE_MS = 400
/** 待机位、偶尔去的地方、节奏（比小屋模式慢得多）。 */
export const HOME = 'bed'
export const ROAM_TARGETS = Object.freeze(['front', 'window', 'bookshelf'])
export const ROAM_DELAY_MS = Object.freeze([120_000, 300_000]) // 每 2–5 分钟出去一次
export const ROAM_STAY_MS = Object.freeze([60_000, 120_000]) // 待 1–2 分钟
export const READING_MS = 60_000 // 看手机最多等回复这么久
export const REPLY_MS = 8_000 // 回复气泡
export const HANDOFF_MS = 2_600 // 递文件的 done 图
/** 状态 → 不在锚点上（或锚点没图）时的底图。 */
export const STATE_POSES = Object.freeze({ idle: 'idle', sleep: 'sleep', watch: 'watch', translate: 'write', wait: 'idle', happy: 'happy', offline: 'idle' })
/** 这些姿势是坐着的：到达时先播 animations.sit，离开时倒放。 */
export const SEATED_PATTERN = /^(sit|hug)[-_]/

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
 * 校验并整理 scene.json（去掉 comment），字段不对就抛中文错误。
 * @returns {{ image: string, width: number, height: number, depth: object, baseHeight: number, anchors: object, walk: object, occluders: object[], ambient: object, animations: object }}
 */
export function parseScene(json) {
  if (!json || typeof json !== 'object') throw new Error('scene.json 不是对象')
  if (typeof json.image !== 'string' || !json.image) throw new Error('scene.json 缺 image（背景图文件名）')
  const width = positive(json.width, 'width')
  const height = positive(json.height, 'height')
  const d = json.depth ?? {}
  const depth = { floorFar: num(d.floorFar, 'depth.floorFar'), floorNear: num(d.floorNear, 'depth.floorNear'), far: positive(d.far, 'depth.far'), near: positive(d.near, 'depth.near') }
  if (!(depth.floorFar < depth.floorNear)) throw new Error('depth.floorFar 要小于 depth.floorNear')
  const baseHeight = positive(json.baseHeight, 'baseHeight')
  if (!json.anchors || typeof json.anchors !== 'object' || Object.keys(json.anchors).length === 0) throw new Error('scene.json 缺 anchors')
  const anchors = {}
  for (const [name, a] of Object.entries(json.anchors)) {
    if (!a || typeof a !== 'object') throw new Error(`锚点 ${name} 不是对象`)
    if (typeof a.sprite !== 'string' || !a.sprite) throw new Error(`锚点 ${name} 缺 sprite`)
    anchors[name] = { x: num(a.x, `锚点 ${name} 的 x`), y: num(a.y, `锚点 ${name} 的 y`), sprite: a.sprite, flat: a.flat === true }
    if (a.heightPx != null) anchors[name].heightPx = positive(a.heightPx, `锚点 ${name} 的 heightPx`)
    if (a.flip != null) anchors[name].flip = a.flip === true
  }
  const corridor = points(json.walk?.corridor, 'walk.corridor', 2)
  const spurs = {}
  for (const [name, pts] of Object.entries(json.walk?.spurs ?? {})) {
    if (!anchors[name]) throw new Error(`walk.spurs.${name} 不是锚点`)
    const spur = points(pts, `walk.spurs.${name}`, 2)
    if (!corridor.some((c) => same(c, spur[0]))) throw new Error(`walk.spurs.${name} 的第一个点 ${JSON.stringify(spur[0])} 不在走廊上`)
    spurs[name] = spur
  }
  const occluders = []
  for (const [i, oc] of (Array.isArray(json.occluders) ? json.occluders : []).entries()) {
    const name = typeof oc?.name === 'string' && oc.name ? oc.name : `occluder-${i}`
    const over = Array.isArray(oc?.over) ? oc.over : null
    if (!over || over.length === 0) throw new Error(`遮挡 ${name} 缺 over（对哪些锚点生效，* 是永远）`)
    for (const ref of over) if (ref !== '*' && !anchors[ref]) throw new Error(`遮挡 ${name} 的 over 引用了不存在的锚点 ${JSON.stringify(ref)}`)
    occluders.push({ name, over: [...over], polygon: points(oc.polygon, `遮挡 ${name} 的 polygon`, 3) })
  }
  const ambient = {}
  const am = json.ambient ?? {}
  if (am.window) ambient.window = { polygon: points(am.window.polygon, 'ambient.window.polygon', 3), effect: 'rain' }
  if (am.lamp) ambient.lamp = { x: num(am.lamp.x, 'ambient.lamp.x'), y: num(am.lamp.y, 'ambient.lamp.y'), radius: positive(am.lamp.radius, 'ambient.lamp.radius'), effect: 'glow' }
  if (am.mug) ambient.mug = { x: num(am.mug.x, 'ambient.mug.x'), y: num(am.mug.y, 'ambient.mug.y'), effect: 'steam' }
  const animations = {}
  for (const [name, anim] of Object.entries(json.animations ?? {})) {
    if (name === 'comment') continue
    if (!Array.isArray(anim?.frames) || anim.frames.length === 0 || anim.frames.some((f) => typeof f !== 'string' || !f)) throw new Error(`animations.${name} 缺 frames`)
    animations[name] = { frames: [...anim.frames], fps: positive(anim.fps, `animations.${name}.fps`), facing: anim.facing === 'left' ? 'left' : 'right' }
  }
  return { image: json.image, width, height, depth, baseHeight, anchors, walk: { corridor, spurs }, occluders, ambient, animations }
}

/** 场景用到的全部图名（锚点姿势 + 动画帧 + 状态底图），预加载和校验用。 */
export function sceneSpriteNames(scene) {
  const names = new Set(Object.values(STATE_POSES))
  names.add('done')
  for (const a of Object.values(scene.anchors)) names.add(a.sprite)
  for (const anim of Object.values(scene.animations)) for (const f of anim.frames) names.add(f)
  return [...names]
}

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
    const attach = spur ? spur[spur.length - 1] : corridor.reduce((best, c) => (dist(c, p) < dist(best, p) ? c : best), corridor[0])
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

// ───────────────────────── 遮挡 ─────────────────────────

/** 这块遮挡对站在 anchor（锚点名；走路时传 null）的她是否生效。 */
export function occluderVisible(occluder, anchor) {
  return occluder.over.includes('*') || (typeof anchor === 'string' && occluder.over.includes(anchor))
}
export function visibleOccluders(scene, anchor) {
  return scene.occluders.filter((oc) => occluderVisible(oc, anchor)).map((oc) => oc.name)
}
/** 多边形 → CSS clip-path（百分比，元素尺寸怎么变都对）。 */
export function clipPolygon(polygon, width, height) {
  const pct = (v, total) => `${Math.round((v / total) * 10000) / 100}%`
  return `polygon(${polygon.map(([x, y]) => `${pct(x, width)} ${pct(y, height)}`).join(', ')})`
}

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

export function createBehavior(now = 0, random = Math.random) {
  return { state: 'idle', reading: false, readingUntil: null, roam: null, lastRoam: null, roamUntil: null, nextRoamAt: now + roamDelay(random), replyUntil: null, destination: HOME }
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
    next.roam = selectIdleAction(next.lastRoam, random, ROAM_TARGETS)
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
