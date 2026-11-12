/**
 * 房间里的鼠标互动（2026-11-09，计划见 docs/room-interaction-plan.md）：纯函数，不碰 DOM。
 * room/room.js 用它判断「指到她了没」、戳了几下该说什么、睡着时几下才叫得醒、反应片怎么播（倒放、变速、只播一半）、
 * 台灯的状态机（用户开关 → 她的反应：看一眼 / 伸手按回来 / 「开灯干嘛」小剧情 / 翻身「……」）、
 * 临时压过作息的「差事」（被叫醒坐一会再躺回去、起床去书桌按灭灯再回去睡）、手机 / 笔记本亮屏显示什么。
 * 测试：test/interact.test.mjs。
 */
import { pointInPolygon, HOME, LAMP_ANCHOR } from './scene.mjs'

// ───────────────────────── 戳她 ─────────────────────────
/** 两下相隔不到这么久算同一串连戳（台词「嘿嘿」→「痒」→「别戳啦」按串里第几下）。 */
export const POKE_STREAK_MS = 8_000
/** 单日超过这么多次，台词换成不耐烦的（不扣成长，只是嘴上说说）。 */
export const POKE_DAY_LIMIT = 30
export const POKE_LINES = Object.freeze(['嘿嘿', '痒', '别戳啦'])
export const POKE_TIRED_LINES = Object.freeze(['……', '够了哦', '再戳人家要生气啦', '老大手不酸吗'])
/** 躺着看手机（wake）时被戳：重播看手机的循环，说这句。 */
export const WAKE_PHONE_LINE = '等下，在回你消息呢'
/** 睡着时前两下的嘟囔（翻身拉被子）。 */
export const SLEEP_TAP_LINE = '唔……'
/** 睡着时 WAKE_TAP_WINDOW_MS 内连戳 WAKE_TAPS 下才醒。 */
export const WAKE_TAPS = 3
export const WAKE_TAP_WINDOW_MS = 10_000
export const WAKE_LINE = '……叫我干嘛'
/** 叫醒后坐在床沿多久再躺回去；到床沿先播的小动作（scene2.json actions.bed 里叫这个名字的，没有就跳过）。 */
export const WAKE_SIT_MS = 30_000
export const WAKE_ACTION = 'bed-stretch'

// ───────────────────────── 反应片怎么播 ─────────────────────────
/**
 * 正放到高点停这么久，再接着放片子里烘好的「倒回姿势」那半（kf-import --as reaction 烘的；不一格格往回拨 currentTime，那样每步都要从关键帧重解，机器一慢就定住）；
 * 速度在这个范围里随机；有这么大的机会只播前半（到一半就跳到镜像位置回去，像没看清就低头了）。
 */
export const REACTION_HOLD_MS = 500
export const REACTION_SPEED = Object.freeze([0.8, 1.2])
export const REACTION_HALF_SHARE = 0.3

// ───────────────────────── 台灯 ─────────────────────────
/** 她睡着时你开灯：等这么久（随机）她醒来演「开灯干嘛」；演完 10 分钟内再开只翻身「……」。 */
export const LAMP_STORY_DELAY_MS = Object.freeze([20_000, 60_000])
export const LAMP_STORY_COOLDOWN_MS = 10 * 60_000
export const LAMP_STORY_LINE = '开灯干嘛？'
export const LAMP_GRUMBLE_LINE = '……'
export const LAMP_DESK_LINE = '黑着怎么干活'
export const LAMP_LINES = Object.freeze({ on: Object.freeze(['嗯？开灯啦', '亮堂堂的']), off: Object.freeze(['诶，黑了', '怎么关灯啦']) })
/** 没有按灯的片子时，伸手按灯假装用这么久。 */
export const LAMP_PRESS_FALLBACK_MS = 600

// ───────────────────────── 手机、笔记本、窗户 ─────────────────────────
export const PHONE_LINES = Object.freeze(['看人家手机干嘛', '那是人家的手机～'])
export const PHONE_SCREEN_MS = 5_000
export const LAPTOP_SCREEN_MS = 5_000
/** 手机亮屏显示用户最近一条消息的前这么多个字。 */
export const PHONE_MESSAGE_CHARS = 20
/** 挂件状态 → 笔记本屏幕上的一句话（live 没有时用）。 */
export const LAPTOP_STATE_TEXT = Object.freeze({ watch: '在忙呢', translate: '在写译稿' })

/** 上报给桥插件的互动种类（成长 + 当日汇总记忆）。 */
/**
 * 灯灭时坐在书桌前的她（姿势图、原地片）整个压暗褪色：room.css 的 --lamp-off-her = saturate(0.5) 再过 #lamp-off-tint（红 ×0.50、绿 ×0.58、蓝 ×0.82）。
 * 这是两步合成一个 3×3 矩阵（行 = 出来的红绿蓝，列 = 进去的红绿蓝），给走到书桌 / 离开书桌的过渡片用：
 * 过渡片不能一步切成压暗的样子（她正走着），也不能一直不压（片子最后半秒已经渐变成姿势图那一团，亮着的桌面和笔记本
 * 会闪一下，切到姿势图又一下子暗下去——2026-11-12 用户录屏的 54 秒）。按 clipTintAt 给的 k 在「不压」和这个矩阵之间插值。
 */
export const LAMP_TINT = Object.freeze([
  0.5 * 0.6065, 0.5 * 0.3575, 0.5 * 0.036,
  0.58 * 0.1065, 0.58 * 0.8575, 0.58 * 0.036,
  0.82 * 0.1065, 0.82 * 0.3575, 0.82 * 0.536,
])
/** 片子头尾向姿势图渐变的那一段（kf-import 的 --ease 默认值），和它前面 / 后面用来把她压暗 / 放亮的那一段。 */
export const CLIP_TINT_EASE_MS = 500
export const CLIP_TINT_RAMP_MS = 500

/** feColorMatrix 的 values：k = 0 不变，k = 1 是 LAMP_TINT。 */
export function lampTintValues(k) {
  const t = Math.min(1, Math.max(0, Number(k) || 0))
  const m = (i, identity) => +(identity + (LAMP_TINT[i] - identity) * t).toFixed(4)
  return [
    m(0, 1), m(1, 0), m(2, 0), 0, 0,
    m(3, 0), m(4, 1), m(5, 0), 0, 0,
    m(6, 0), m(7, 0), m(8, 1), 0, 0,
    0, 0, 0, 1, 0,
  ].join(' ')
}

/**
 * 过渡片播到 elapsedMs 时该压多少（0..1）。只有一头是台灯那个锚点（anchor，书桌）的过渡片才压：
 *   走到书桌：片尾渐变成姿势图之前压完——[ms − 渐变 − 压暗, ms − 渐变] 从 0 到 1，之后保持 1；
 *   离开书桌：开头渐变的那一段保持 1，接着 [渐变, 渐变 + 压暗] 从 1 到 0。
 * 两头都不是书桌、或者是原地的片子（from = to，房间页另有规则）返回 0。
 */
export function clipTintAt(elapsedMs, ms, { from, to, anchor = 'desk', easeMs = CLIP_TINT_EASE_MS, rampMs = CLIP_TINT_RAMP_MS } = {}) {
  if (from === to) return 0
  const t = Math.max(0, Number(elapsedMs) || 0)
  const clamp = (v) => Math.min(1, Math.max(0, v))
  if (to === anchor) return clamp((t - (ms - easeMs - rampMs)) / rampMs)
  if (from === anchor) return clamp(1 - (t - easeMs) / rampMs)
  return 0
}

export const INTERACT_KINDS = Object.freeze(['poke', 'lamp', 'phone', 'laptop', 'window'])

const between = ([lo, hi], random) => lo + Math.max(0, Math.min(1, random())) * (hi - lo)
/** 本机日历的那一天：2026-11-09 */
export function dayKey(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** 从一组台词里挑一句（随机数可注入）。 */
export function pickLine(lines, random = Math.random) {
  if (!lines?.length) return null
  return lines[Math.min(lines.length - 1, Math.max(0, Math.floor(random() * lines.length)))]
}

// ───────────────────────── 命中 ─────────────────────────
/** 指针在哪件家具的点击区域里（scene.hotspots）；没有 → null。 */
export function hotspotAt(scene, x, y) {
  for (const h of Object.values(scene?.hotspots ?? {})) if (pointInPolygon(h.polygon, [x, y])) return h.name
  return null
}
/** 多边形的包围盒 [x, y, 宽, 高]。 */
export function polygonBox(polygon) {
  const xs = polygon.map((p) => p[0]), ys = polygon.map((p) => p[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y]
}
/** 点 (x, y) 在不在矩形 [rx, ry, rw, rh] 里。 */
export function inRect(rect, x, y) { return Boolean(rect) && x >= rect[0] && x < rect[0] + rect[2] && y >= rect[1] && y < rect[1] + rect[3] }
/**
 * 按姿势图的不透明像素判断点到她没有：mask 是 { width, height, alpha: Uint8Array }（图的透明通道），rect 是这张图铺在舞台上的 [x, y, 宽, 高]。
 * mask 为空（取不到像素）时退回矩形。threshold 以下的透明度算没点到。
 */
export function maskHit(mask, rect, x, y, threshold = 32) {
  if (!inRect(rect, x, y)) return false
  if (!mask?.alpha || !mask.width || !mask.height) return true
  const mx = Math.min(mask.width - 1, Math.max(0, Math.floor(((x - rect[0]) / rect[2]) * mask.width)))
  const my = Math.min(mask.height - 1, Math.max(0, Math.floor(((y - rect[1]) / rect[3]) * mask.height)))
  return mask.alpha[my * mask.width + mx] >= threshold
}
/** RGBA 像素 → 只留透明通道的 mask。 */
export function alphaMask(width, height, rgba) {
  const alpha = new Uint8Array(width * height)
  for (let i = 0, j = 3; i < alpha.length; i++, j += 4) alpha[i] = rgba[j]
  return { width, height, alpha }
}

// ───────────────────────── 戳的计数 ─────────────────────────
export function createPokes() { return { streak: 0, lastAt: null, day: null, dayCount: 0, taps: [] } }
/**
 * 戳了一下。now 是页面的钟（毫秒，连戳 / 叫醒的间隔用它），day 是今天（dayKey(Date.now())，单日计数用；省略就按 now 算）；
 * asleep：她正睡着（前两下只翻身，第三下才醒）。
 * @returns {{ pokes: object, line: string|null, wake: boolean }} line 是气泡台词（null 不说话），wake 是这一下把她叫醒了
 */
export function pokeStep(p, { now, day = dayKey(now), asleep = false } = {}) {
  const next = { ...p, day, dayCount: (p.day === day ? p.dayCount : 0) + 1 }
  next.streak = p.lastAt != null && now - p.lastAt < POKE_STREAK_MS ? p.streak + 1 : 1
  next.lastAt = now
  if (asleep) {
    const taps = [...(p.taps ?? []).filter((t) => now - t < WAKE_TAP_WINDOW_MS), now]
    if (taps.length >= WAKE_TAPS) return { pokes: { ...next, taps: [] }, line: null, wake: true }
    return { pokes: { ...next, taps }, line: SLEEP_TAP_LINE, wake: false }
  }
  next.taps = []
  const line = next.dayCount > POKE_DAY_LIMIT
    ? POKE_TIRED_LINES[(next.dayCount - POKE_DAY_LIMIT - 1) % POKE_TIRED_LINES.length]
    : POKE_LINES[Math.min(POKE_LINES.length, next.streak) - 1]
  return { pokes: next, line, wake: false }
}

// ───────────────────────── 反应片的播法 ─────────────────────────
/**
 * 一段「姿势 → 高点」的反应片这次怎么播：正放到 end（全段到 peakMs、或只到一半）停 REACTION_HOLD_MS 再倒放回首帧，速度 speed。
 * @returns {{ speed: number, end: number, holdMs: number, half: boolean, totalMs: number }} totalMs 是整个过程大概多久（卡住的兜底用）
 */
export function reactionPlan(reaction, random = Math.random) {
  const speed = Math.round(between(REACTION_SPEED, random) * 100) / 100
  const half = random() < REACTION_HALF_SHARE
  const end = Math.max(1, Math.round(half ? reaction.peakMs / 2 : reaction.peakMs))
  return { speed, end, holdMs: REACTION_HOLD_MS, half, totalMs: Math.round((end * 2) / speed + REACTION_HOLD_MS) }
}

// ───────────────────────── 小动作轮换 ─────────────────────────
/** 从这一处的小动作里挑一段，不和上一段（lastName）重复；只有一段就只能是它。 */
export function pickAction(actions, lastName = null, random = Math.random) {
  if (!actions?.length) return null
  const choices = actions.length > 1 ? actions.filter((a) => a.name !== lastName) : actions
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))]
}

// ───────────────────────── 台灯状态机 ─────────────────────────
/**
 * 灯的状态：
 * - routineOff：作息要不要熄灯（睡觉 / 离线）
 * - user：用户点灯设的 true / false；null = 跟作息。作息一切换（她入睡 / 醒来）就清掉
 * - story：「开灯干嘛」小剧情：{ phase: 'waiting', at }（等她醒）→ { phase: 'errand' }（在演）→ null
 * - lastStoryAt：上一次小剧情开始的时刻（10 分钟内再开灯只翻身）
 */
export function createLamp() { return { user: null, routineOff: false, story: null, lastStoryAt: null } }
export function lampIsOn(l) { return l.user ?? !l.routineOff }
/** 作息切换：灯回到作息定的样子，用户设的失效。没变就原样。 */
export function lampRoutine(l, routineOff) {
  if (Boolean(l.routineOff) === Boolean(routineOff)) return l
  return { ...l, routineOff: Boolean(routineOff), user: null }
}
const setUser = (l, on) => ({ ...l, user: on === !l.routineOff ? null : on })
/**
 * 用户点了台灯。sleeping：她正躺着睡；atDesk：她坐在书桌前。
 * @returns {{ lamp: object, on: boolean, reaction: 'glance'|'press-back'|'story'|'grumble'|null }}
 *   glance：醒着时看一眼 + 一句；press-back：在书桌干活时被关灯，伸手按回来；story：睡着时被开灯，等一会醒来演小剧情；
 *   grumble：10 分钟内又开灯，翻个身「……」；null：睡着时关灯（小剧情取消）、小剧情等着时再点
 */
export function lampUserToggle(l, { now, sleeping = false, atDesk = false, random = Math.random } = {}) {
  const on = !lampIsOn(l)
  let next = setUser(l, on)
  if (sleeping) {
    if (!on) return { lamp: next.story?.phase === 'waiting' ? { ...next, story: null } : next, on, reaction: null }
    if (next.story) return { lamp: next, on, reaction: null }
    if (next.lastStoryAt != null && now - next.lastStoryAt < LAMP_STORY_COOLDOWN_MS) return { lamp: next, on, reaction: 'grumble' }
    next = { ...next, story: { phase: 'waiting', at: now + between(LAMP_STORY_DELAY_MS, random) } }
    return { lamp: next, on, reaction: 'story' }
  }
  if (atDesk && !on) return { lamp: next, on, reaction: 'press-back' }
  return { lamp: next, on, reaction: 'glance' }
}
/** 她自己按了一下灯（按回来、小剧情里按灭）。 */
export function lampPress(l) { return setUser(l, !lampIsOn(l)) }
/** 小剧情等的时间到了没：到了就进入「在演」并记下时刻，start 为 true。 */
export function lampTick(l, now) {
  if (l.story?.phase !== 'waiting' || now < l.story.at) return { lamp: l, start: false }
  return { lamp: { ...l, story: { phase: 'errand' }, lastStoryAt: now }, start: true }
}
/** 小剧情演完（她躺回去了）。 */
export function lampStoryDone(l) { return l.story ? { ...l, story: null } : l }
/** 下一次该看一眼灯的时刻（小剧情等她醒）；没有 → null。 */
export function lampNextAt(l) { return l.story?.phase === 'waiting' ? l.story.at : null }

// ───────────────────────── 差事：临时压过作息的一串目的地 ─────────────────────────
/**
 * 差事 = 按顺序去几个地方，每处可以说一句、播一段小动作、坐一会、按一下灯。房间页按 steps[index] 定目的地，到了就办这一步的事，办完 errandAdvance。
 * 叫醒：坐到床沿 → 播 bed-stretch（有就播）→「……叫我干嘛」→ 坐 30 秒 → 躺回去。
 */
export function wakeErrand(now) {
  return { kind: 'wake', index: 0, startedAt: now, arrivedAt: null, steps: [{ target: HOME, action: WAKE_ACTION, line: WAKE_LINE, stayMs: WAKE_SIT_MS }, { target: 'sleep' }] }
}
/** 「开灯干嘛」：坐起来说一句 → 走到书桌按灭 → 回床沿 → 躺下。 */
export function lampErrand(now, anchor = LAMP_ANCHOR) {
  return { kind: 'lamp', index: 0, startedAt: now, arrivedAt: null, steps: [{ target: HOME, line: LAMP_STORY_LINE }, { target: anchor, lamp: true }, { target: HOME }, { target: 'sleep' }] }
}
export function errandStep(e) { return e?.steps?.[e.index] ?? null }
/** 到了这一步的目的地（还没办事）。 */
export function errandArrive(e, now) { return e.arrivedAt == null ? { ...e, arrivedAt: now } : e }
/** 这一步办完：下一步；没有下一步 → null（作息接管）。 */
export function errandAdvance(e) {
  if (!e) return null
  const index = e.index + 1
  return index < e.steps.length ? { ...e, index, arrivedAt: null } : null
}

// ───────────────────────── 亮屏 ─────────────────────────
/** 手机亮屏：时间 + 用户最近一条消息的前 20 字（没有消息只显示时间）。 */
export function phoneScreen(now, message = null) {
  const d = new Date(now)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const chars = Array.from(typeof message === 'string' ? message.trim() : '')
  const text = chars.length ? chars.slice(0, PHONE_MESSAGE_CHARS).join('') + (chars.length > PHONE_MESSAGE_CHARS ? '…' : '') : null
  return { time, text }
}
/** 笔记本屏幕：她当前任务的一句话（life.live 的 detail > 挂件状态），闲着 → null（显示桌面）。 */
export function laptopText({ live = null, state = 'idle' } = {}) {
  if (live && typeof live.detail === 'string' && live.detail.trim() && live.phase !== 'idle') return live.detail.trim()
  if (live && live.phase && live.phase !== 'idle' && live.phase !== 'thinking') return `在${{ watching: '看视频', drawing: '画画', researching: '调研', posting: '发东西', replying: '回话', waiting: '等老大', working: '干活', error: '发呆（刚出错了）' }[live.phase] ?? '忙'}`
  return LAPTOP_STATE_TEXT[state] ?? null
}
