/**
 * 房间的“静态画面”：她定在某个锚点上时整间房长什么样（壳子 + 家具/合成图 + 单独画的她），和房间页一致，
 * 过渡片的首帧/尾帧就要对上它。规则全用 apps/widget/room/lib/scene.mjs 里的（componentImages、thingOrder、anchorHeight、sprite 目录顺序），
 * 只是在这里用 ffmpeg 叠图，不开浏览器。台灯光晕、雨丝、睡觉的暗蓝层、气泡是页面 CSS 叠在视频上面的，这里不画。
 *
 * 还有 scene2.json 的 transitions 登记：只改 "transitions" 那一段文字，别的地方（手排的多边形之类）原样不动。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SCENE_FILE, SCENE_DIR, SCENE_SPRITE_DIRS, ANY,
  parseScene, componentImages, thingOrder, anchorHeight, heightAt, standPoint, standingSprite, poseRef,
} from '../../../apps/widget/room/lib/scene.mjs'
import { pngSize } from './media.mjs'

export const WIDGET_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'widget')
export const SCENE_PATH = path.join(WIDGET_DIR, SCENE_FILE)
export const CLIPS_DIR = path.join(WIDGET_DIR, SCENE_DIR, 'clips')

export function loadScene(file = SCENE_PATH) {
  let json
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (err) { throw new Error(`读不了 ${file}：${err.message}`) }
  return parseScene(json)
}

/** 锚点名对不对；不对就抛错并列出有哪些。 */
export function checkAnchor(scene, name, { wildcard = false } = {}) {
  if (wildcard && name === ANY) return name
  // spot 是自由走动的临时目的地（坐标每次都变），不能拿来做过渡片；<锚点>.stand 是站在那个锚点的站位上
  const names = Object.keys(scene.anchors).filter((n) => !scene.anchors[n].spot)
  if (!names.includes(poseRef(name).anchor)) throw new Error(`没有锚点 ${JSON.stringify(name)}：有 ${names.join(' / ')}（也可以写 <锚点>.stand）`)
  return name
}

/** 一张人物图在哪（按房间页的目录顺序找）。 */
export function findSprite(name, widgetDir = WIDGET_DIR) {
  for (const dir of SCENE_SPRITE_DIRS) {
    const file = path.join(widgetDir, dir, `${name}.png`)
    if (fs.existsSync(file)) return file
  }
  throw new Error(`找不到人物图 ${name}.png（找过 ${SCENE_SPRITE_DIRS.join('、')}）`)
}

/**
 * 她定在 anchor 上时，按画的先后要叠哪些图、放哪（整数像素，左上角）。合成图锚点：那件家具换成合成图、不单独画她；
 * 普通锚点：家具都是空的，她按 anchorHeight 的高度站在锚点上（flip 时水平翻转）。
 * her 为真的那层就是她（合成图那件家具，或单独画的她），核对首尾帧时单独比这一块。
 * @returns {{ shell: string, width: number, height: number, layers: Array<{ name: string, file: string, x: number, y: number, w: number, h: number, flip: boolean, scaled: boolean, her: boolean }> }}
 */
export function stillLayers(scene, anchorName, { widgetDir = WIDGET_DIR, size = (f) => pngSize(f) } = {}) {
  const ref = poseRef(checkAnchor(scene, anchorName))
  let anchor = scene.anchors[ref.anchor]
  if (ref.stand) {
    // 站在站位上、正面朝镜头：家具都是空的，她用站姿，高度按脚底 y
    const p = standPoint(scene, ref.anchor)
    anchor = { x: p.x, y: p.y, sprite: standingSprite(scene), heightPx: heightAt(scene, p.y), flat: false }
  }
  const seated = anchor.composite ? ref.anchor : null
  const images = componentImages(scene, seated)
  const things = scene.components.map((c) => ({ name: c.name, x: c.x, y: c.y, flat: c.flat }))
  const actor = anchor.composite ? null : { name: '\u0000actor', x: anchor.x, y: anchor.y, flat: anchor.flat }
  // 房间页里 #actor 在 #things 后面：同 z 时她盖住家具
  const order = thingOrder(actor ? [...things, actor] : things)
  const layers = []
  for (const name of order) {
    if (actor && name === actor.name) {
      const file = findSprite(anchor.sprite, widgetDir)
      const nat = size(file)
      const h = Math.round(anchorHeight(scene, anchor))
      const w = Math.round(nat.width * h / nat.height)
      layers.push({ name: anchor.sprite, file, x: Math.round(anchor.x - w / 2), y: Math.round(anchor.y - h), w, h, flip: anchor.flip === true, scaled: w !== nat.width || h !== nat.height, her: true })
      continue
    }
    const c = scene.components.find((o) => o.name === name)
    const { image, scale, composite } = images[name]
    const file = path.join(widgetDir, SCENE_DIR, `${image}.png`)
    if (!fs.existsSync(file)) throw new Error(`缺组件图 ${path.relative(widgetDir, file)}`)
    const nat = size(file)
    const w = Math.round(nat.width * scale), h = Math.round(nat.height * scale)
    layers.push({ name: image, file, x: Math.round(c.x - w / 2), y: Math.round(c.y - h), w, h, flip: false, scaled: w !== nat.width || h !== nat.height, her: composite })
  }
  return { shell: path.join(widgetDir, SCENE_DIR, scene.shell), width: scene.width, height: scene.height, layers }
}

/**
 * 叠图的 ffmpeg 参数：输入 0 是壳子，后面每层一个输入；缩放先预乘透明度（不然透明区域的颜色会渗到边上），叠的时候用 RGB 算。
 * pad 给出 16:9 等宽画面时左右（或上下）补黑边。
 */
export function stillArgs(still, out, { pad = null } = {}) {
  const inputs = ['-i', still.shell, ...still.layers.flatMap((l) => ['-i', l.file])]
  const chain = [`[0:v]scale=${still.width}:${still.height},format=rgba[base0]`]
  still.layers.forEach((l, i) => {
    const n = i + 1
    const prep = [l.scaled ? `format=rgba,premultiply=inplace=1,scale=${l.w}:${l.h}:flags=lanczos,unpremultiply=inplace=1` : 'format=rgba', l.flip ? 'hflip' : null].filter(Boolean).join(',')
    chain.push(`[${n}:v]${prep}[l${n}]`)
    chain.push(`[base${i}][l${n}]overlay=${l.x}:${l.y}:format=rgb[base${n}]`)
  })
  let last = `base${still.layers.length}`
  if (pad) { chain.push(`[${last}]pad=${pad.width}:${pad.height}:${pad.x}:${pad.y}:color=black[padded]`); last = 'padded' }
  chain.push(`[${last}]format=rgb24[out]`)
  return ['-hide_banner', '-loglevel', 'error', '-y', ...inputs, '-filter_complex', chain.join(';'), '-map', '[out]', '-frames:v', '1', out]
}

/** 她那一块在画面里的框（x1,y1,x2,y2，含端点；夹在画面里）。 */
export function herBox(still) {
  const l = still.layers.find((o) => o.her)
  return { x1: Math.max(0, l.x), y1: Math.max(0, l.y), x2: Math.min(still.width - 1, l.x + l.w - 1), y2: Math.min(still.height - 1, l.y + l.h - 1) }
}

/**
 * 3:2 的房间补黑边成严格的 16:9（宽高都是 16、9 的整数倍：1536×1024 → 1824×1026），
 * 模型按 16:9 出 1280×720、1920×1080 时横竖缩放一致，裁回来不会差半个像素。
 */
export function pad16x9(width, height) {
  let unit = Math.ceil(Math.max(width / 16, height / 9))
  while ((unit * 16 - width) % 2 || (unit * 9 - height) % 2) unit++
  const w = unit * 16, h = unit * 9
  return { width: w, height: h, x: (w - width) / 2, y: (h - height) / 2 }
}

/** 过渡片文件名：clips/<from>-to-<to>.webm，* 写成 any。 */
export function clipName(from, to) {
  const part = (s) => (s === ANY ? 'any' : s)
  return `clips/${part(from)}-to-${part(to)}.webm`
}

/** 在 text 里从 open（'[' 或 '{' 的下标）开始找配对的括号，跳过字符串。 */
function matchBracket(text, open) {
  const close = text[open] === '[' ? ']' : '}'
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') { for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++; continue }
    if (ch === text[open]) depth++
    else if (ch === close && --depth === 0) return i
  }
  return -1
}

/**
 * 把一条过渡登记进 scene2.json 的文字（同一对 from → to 已有就替换），只改 transitions 那段，返回新文字。
 * 没有 transitions 字段就加在最后一个字段后面。
 */
export function registerTransition(text, entry) {
  const json = JSON.parse(text)
  const list = Array.isArray(json.transitions) ? json.transitions.filter((t) => !(t?.from === entry.from && t?.to === entry.to)) : []
  list.push(entry)
  const body = list.length === 0 ? '[]' : `[\n${list.map((t) => `    ${JSON.stringify(t)}`).join(',\n')}\n  ]`
  const key = /"transitions"\s*:\s*/.exec(text)
  if (key) {
    const open = key.index + key[0].length
    const end = matchBracket(text, open)
    if (text[open] !== '[' || end < 0) throw new Error('scene2.json 的 transitions 不是数组')
    return text.slice(0, open) + body + text.slice(end + 1)
  }
  const last = text.lastIndexOf('}')
  const before = text.slice(0, last).replace(/\s*$/, '')
  return `${before},\n  "transitions": ${body}\n${text.slice(last)}`
}

/** 在 scene2.json 文字里登记（或替换）一个锚点的姿势图：只改 "poses" 那一段，没有就在末尾加上。 */
export function registerPose(text, anchor, pose) {
  const json = JSON.parse(text)
  const poses = { ...(json.poses && typeof json.poses === 'object' ? json.poses : {}), [anchor]: pose }
  const body = `{\n${Object.entries(poses).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }`
  const key = /"poses"\s*:\s*/.exec(text)
  if (key) {
    const open = key.index + key[0].length
    const end = matchBracket(text, open)
    if (text[open] !== '{' || end < 0) throw new Error('scene2.json 的 poses 不是对象')
    return text.slice(0, open) + body + text.slice(end + 1)
  }
  const last = text.lastIndexOf('}')
  const before = text.slice(0, last).replace(/\s*$/, '')
  return `${before},\n  "poses": ${body}\n${text.slice(last)}`
}

/** 在 scene2.json 文字里登记（或替换）一个锚点的原地循环片 { clip, ms, rect }：只改 "loops" 那一段，没有就在末尾加上。 */
export function registerLoop(text, anchor, loop) {
  const json = JSON.parse(text)
  const loops = { ...(json.loops && typeof json.loops === 'object' ? json.loops : {}), [anchor]: loop }
  const body = `{\n${Object.entries(loops).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }`
  const key = /"loops"\s*:\s*/.exec(text)
  if (key) {
    const open = key.index + key[0].length
    const end = matchBracket(text, open)
    if (text[open] !== '{' || end < 0) throw new Error('scene2.json 的 loops 不是对象')
    return text.slice(0, open) + body + text.slice(end + 1)
  }
  const last = text.lastIndexOf('}')
  const before = text.slice(0, last).replace(/\s*$/, '')
  return `${before},\n  "loops": ${body}\n${text.slice(last)}`
}

/** 从 i（一个 JSON 值的第一个字符）起找这个值的最后一个字符：对象 / 数组用括号配对，字符串跳过转义，数字和 true/false/null 读到分隔符。 */
function scanValueEnd(text, i) {
  const c = text[i]
  if (c === '{' || c === '[') return matchBracket(text, i)
  if (c === '"') { for (let j = i + 1; j < text.length; j++) { if (text[j] === '\\') { j++; continue } if (text[j] === '"') return j } return -1 }
  let j = i
  while (j < text.length && !/[,\]}\s]/.test(text[j])) j++
  return j - 1
}
/** scene2.json 文字里顶层字段 field 的值在哪（{ start, end }，end 是最后一个字符）；没有这个字段 → null。只看顶层，ambient.lamp / hotspots.lamp 这些嵌套的同名键不算。 */
export function topLevelValue(text, field) {
  const root = text.indexOf('{')
  if (root < 0) throw new Error('不是 JSON 对象')
  let i = root + 1
  while (i < text.length) {
    while (i < text.length && /[\s,]/.test(text[i])) i++
    if (text[i] === '}' || i >= text.length) return null
    if (text[i] !== '"') throw new Error(`顶层第 ${i} 个字符不是键：${JSON.stringify(text.slice(i, i + 20))}`)
    const keyEnd = scanValueEnd(text, i)
    const key = JSON.parse(text.slice(i, keyEnd + 1))
    i = keyEnd + 1
    while (/\s/.test(text[i])) i++
    if (text[i] !== ':') throw new Error(`键 ${key} 后面不是冒号`)
    i++
    while (/\s/.test(text[i])) i++
    const start = i, end = scanValueEnd(text, i)
    if (end < 0) throw new Error(`键 ${key} 的值没结束`)
    if (key === field) return { start, end }
    i = end + 1
  }
  return null
}
/** 把顶层字段 field 的值整个换成 body（已经是 JSON 文字）；没有这个字段就加在最后一个字段后面。别的地方一个字不动。 */
function replaceTopLevel(text, field, body) {
  const at = topLevelValue(text, field)
  if (at) return text.slice(0, at.start) + body + text.slice(at.end + 1)
  const last = text.lastIndexOf('}')
  const before = text.slice(0, last).replace(/\s*$/, '')
  return `${before},\n  ${JSON.stringify(field)}: ${body}\n${text.slice(last)}`
}
const keyedBody = (obj) => `{\n${Object.entries(obj).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }`
/**
 * 登记（或替换）被戳的反应片：scene2.json 顶层 "reactions" 里 <锚点>: { clip, ms, rect, alpha, peakMs }（2026-11-10）。
 * 片子是 姿势 → 高点，房间页正放到 peakMs 停半秒再倒放回来。
 */
export function registerReaction(text, anchor, entry) {
  const json = JSON.parse(text)
  const cur = json.reactions && typeof json.reactions === 'object' && !Array.isArray(json.reactions) ? json.reactions : {}
  return replaceTopLevel(text, 'reactions', keyedBody({ ...cur, [anchor]: entry }))
}
/**
 * 登记（或替换）一处的小动作：顶层 "actions" 里 <锚点>: [ { clip, ms, rect, alpha, name? }, … ]，同名（name 或文件名）的换掉，其余保留顺序。
 */
export function registerAction(text, anchor, entry) {
  const json = JSON.parse(text)
  const cur = json.actions && typeof json.actions === 'object' && !Array.isArray(json.actions) ? json.actions : {}
  const nameOf = (e) => (typeof e?.name === 'string' && e.name.trim() ? e.name.trim() : String(e?.clip ?? '').replace(/^.*[/\\]/, '').replace(/\.webm$/i, ''))
  const list = (Array.isArray(cur[anchor]) ? cur[anchor] : []).filter((e) => nameOf(e) !== nameOf(entry))
  list.push(entry)
  const actions = { ...cur, [anchor]: list }
  const body = `{\n${Object.entries(actions).map(([k, v]) => `    ${JSON.stringify(k)}: [\n${v.map((e) => `      ${JSON.stringify(e)}`).join(',\n')}\n    ]`).join(',\n')}\n  }`
  return replaceTopLevel(text, 'actions', body)
}
/** 登记（替换）按台灯的片：顶层 "lamp": { clip, ms, rect, alpha, toggleMs, anchor? }。只动顶层那个 lamp，ambient.lamp / hotspots.lamp 不碰。 */
export function registerLamp(text, entry) {
  return replaceTopLevel(text, 'lamp', JSON.stringify(entry))
}

/** 从 scene2.json 文字里去掉一对 from → to 的登记。 */
export function unregisterTransition(text, from, to) {
  const json = JSON.parse(text)
  const list = (json.transitions ?? []).filter((t) => !(t?.from === from && t?.to === to))
  if (list.length === (json.transitions ?? []).length) return text
  const key = /"transitions"\s*:\s*/.exec(text)
  const open = key.index + key[0].length
  const end = matchBracket(text, open)
  const body = list.length === 0 ? '[]' : `[\n${list.map((t) => `    ${JSON.stringify(t)}`).join(',\n')}\n  ]`
  return text.slice(0, open) + body + text.slice(end + 1)
}
