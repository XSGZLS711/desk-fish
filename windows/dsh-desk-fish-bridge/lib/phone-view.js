/**
 * 手机页（/desk-fish/phone）的纯函数：把桥的 status / life / growth / chat 翻成页面上的图、一句话、一行作息、养成条和聊天流。
 * 浏览器（assets/phone/app.js 经 /desk-fish/phone/view.js 直接 import 这个文件）和 Node（tests/bridge-phone.test.mjs）都能用，
 * **一个 node: 模块都不许引**，也不引别的文件。
 *
 * 口径照挂件：activeLive 照 apps/widget/lib/room.mjs（idle → null；thinking / error 2 分钟内新鲜；跑工具的阶段 30 分钟），
 * 图的选法照 apps/widget/lib/state.mjs 的 LIVE_STATE_MAP，气泡阶段照 LIVE_BUBBLE_PHASES。
 * 手机页不能 import 挂件的文件（桥是独立装到 Windows 的目录），所以这里照着重写，测试里用同一张表。
 */

// ───────────────────────── 实时状态（status 的 fish.live） ─────────────────────────

export const LIVE_PHASES = Object.freeze(['thinking', 'working', 'watching', 'drawing', 'researching', 'replying', 'posting', 'waiting', 'error', 'idle'])
/** 跑工具、等审批时 DSH 不发事件，这些阶段多认一会儿 */
export const LIVE_TOOL_PHASES = Object.freeze(['working', 'watching', 'drawing', 'researching', 'replying', 'posting', 'waiting'])
export const LIVE_FRESH_MS = 2 * 60_000
export const LIVE_TOOL_MS = 30 * 60_000
/** 这些阶段的 detail 才当一句话显示（想、琐碎的活不显示） */
export const LIVE_BUBBLE_PHASES = Object.freeze(['watching', 'drawing', 'researching', 'posting', 'waiting', 'error'])

/** 页面上有的图（assets/phone/img/<名字>.png） */
export const PICTURES = Object.freeze(['idle', 'sleep', 'watch', 'phone', 'happy'])
/** live 的阶段 → 图 */
export const LIVE_PICTURE = Object.freeze({
  thinking: 'watch', working: 'watch', watching: 'watch', drawing: 'watch', researching: 'watch', posting: 'watch',
  replying: 'phone', waiting: 'idle', error: 'idle',
})
/** fish.state → 图 */
export const STATE_PICTURE = Object.freeze({ sleep: 'sleep', watching: 'watch', busy: 'watch', awake: 'idle' })

/** 一句话最多多少个字（含省略号） */
export const HEADLINE_MAX = 40
/** lastLog.note、life.activity 多久以内算新鲜 */
export const NOTE_FRESH_MS = 20 * 60_000
export const OFFLINE_TEXT = '连不上她的电脑'
/** 什么都不知道时按作息说的话 */
export const PHASE_TEXT = Object.freeze({ sleep: '睡着了', morning: '醒了，在刷 B 站', day: '醒着，闲着呢', evening: '晚上，在刷 B 站' })
export const PHASE_LABEL = Object.freeze({ sleep: '深夜', morning: '早上', day: '白天', evening: '晚上' })
export const WEATHER_TEXT = Object.freeze({ rain: '窗外下雨', clear: '外面晴', cloudy: '外面多云' })
/** 养成那行的计数：[前半句, 量词]，顺序就是显示顺序（和挂件的 GROWTH_COUNT_LABELS 一样） */
export const COUNT_LABELS = Object.freeze({
  days: ['来了', '天'], videos: ['看了', '条'], shares: ['分享', '次'], diaryDays: ['日记', '天'],
  replies: ['回了', '句'], draws: ['画了', '张'], skills: ['学会', '个 skill'], tastes: ['改口味', '次'],
})

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isoMs = (v) => (typeof v === 'string' ? Date.parse(v) : NaN)
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const liveIso = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null)

/** fish.live → { phase, tool, detail, since, at }；不合法（旧桥没有、phase 不认识、没有 at）→ null */
export function normalizeLive(raw) {
  if (!isObject(raw) || !LIVE_PHASES.includes(raw.phase)) return null
  const at = liveIso(raw.at)
  if (!at) return null
  return { phase: raw.phase, tool: str(raw.tool), detail: str(raw.detail), since: liveIso(raw.since) ?? at, at }
}

/** 这份 live 到什么时候不算数（毫秒）；不合法 → null */
export function liveExpiresAt(raw) {
  const live = normalizeLive(raw)
  if (!live) return null
  return Date.parse(live.at) + (LIVE_TOOL_PHASES.includes(live.phase) ? LIVE_TOOL_MS : LIVE_FRESH_MS)
}

/**
 * 还算数、她正在干活的 live；idle、过期、不合法 → null。
 * @param {number} now 和 live.at 同一个钟：传 status 的 at（Windows 的钟），没有再用手机的时间
 */
export function activeLive(raw, now = Date.now()) {
  const live = normalizeLive(raw)
  if (!live || live.phase === 'idle') return null
  return now < liveExpiresAt(live) ? live : null
}

/** 按码点截断到 max 个字（含省略号） */
export function clip(text, max = HEADLINE_MAX) {
  const points = Array.from(String(text ?? '').trim())
  return points.length > max ? points.slice(0, Math.max(0, max - 1)).join('') + '…' : points.join('')
}

/** 去掉开头的时间（"11-05 10:00 "、"11:33；"）——日志 note 都这样开头 */
export function stripLeadingTime(text) {
  return String(text ?? '').trim().replace(/^(?:\d{1,2}-\d{1,2}\s+)?\d{1,2}:\d{2}\s*[；;：:，,。]?\s*/, '')
}

// ───────────────────────── 图、一句话、作息 ─────────────────────────

/** status 响应合法吗（拿得到、ok、有 fish） */
export function statusOk(status) {
  return isObject(status) && status.ok === true && isObject(status.fish)
}

/** 响应自己的时间（服务端的钟）；没有就用 now */
function clockOf(json, now) {
  const at = isoMs(json?.at)
  return Number.isFinite(at) ? at : now
}

/** life.activity 新鲜吗：kind 不是 idle，且 since 在 20 分钟内（没有 since 也算） */
export function freshActivity(life, now = Date.now()) {
  const a = isObject(life) ? life.activity : null
  if (!isObject(a) || typeof a.kind !== 'string' || a.kind === 'idle') return null
  const since = isoMs(a.since)
  if (Number.isFinite(since) && clockOf(life, now) - since > NOTE_FRESH_MS) return null
  return a
}

/**
 * 页面上放哪张图。
 * - status 拿不到 → idle 且 offline
 * - live 新鲜：watching / drawing / researching / posting / thinking / working → watch，replying → phone，waiting / error → idle
 * - 否则 fish.state：sleep → sleep，watching / busy → watch
 * - 醒着时 life.activity 是 watch 且 20 分钟内 → phone（她趴床玩手机）；否则 idle
 * @returns {{ picture: 'idle'|'sleep'|'watch'|'phone'|'happy', offline: boolean }}
 */
export function pickPicture({ status = null, life = null, now = Date.now() } = {}) {
  if (!statusOk(status)) return { picture: 'idle', offline: true }
  const live = activeLive(status.fish.live, clockOf(status, now))
  if (live) return { picture: LIVE_PICTURE[live.phase] ?? 'watch', offline: false }
  const byState = STATE_PICTURE[status.fish.state]
  if (byState === 'sleep' || byState === 'watch') return { picture: byState, offline: false }
  const activity = freshActivity(life, now)
  if (activity?.kind === 'watch') return { picture: 'phone', offline: false }
  return { picture: 'idle', offline: false }
}

/**
 * 她现在在干嘛，一句话（最多 40 字）。优先级：
 * live.detail（只取 watching / drawing / researching / posting / waiting / error）> fish.lastLog.note（20 分钟内）
 * > life.activity.detail（20 分钟内，不是 idle）> 按作息 life.clock.phase 的固定话；offline → 「连不上她的电脑」。
 */
export function headline({ status = null, life = null, now = Date.now() } = {}) {
  if (!statusOk(status)) return OFFLINE_TEXT
  const at = clockOf(status, now)
  const live = activeLive(status.fish.live, at)
  if (live && LIVE_BUBBLE_PHASES.includes(live.phase) && live.detail) return clip(live.detail)
  const log = status.fish.lastLog
  if (isObject(log) && str(log.note)) {
    const t = isoMs(log.at)
    if (Number.isFinite(t) && Math.abs(at - t) <= NOTE_FRESH_MS) {
      const note = stripLeadingTime(log.note)
      if (note) return clip(note)
    }
  }
  const activity = freshActivity(life, now)
  if (activity && str(activity.detail)) return clip(stripLeadingTime(activity.detail))
  const phase = isObject(life) && isObject(life.clock) ? life.clock.phase : null
  return PHASE_TEXT[phase] ?? '在呢'
}

/** 作息段 + 天气 + 城市，如「晚上 · 窗外下雨 · 上海」；什么都没有 → '' */
export function lifeLine(life) {
  if (!isObject(life)) return ''
  const parts = []
  const phase = isObject(life.clock) ? PHASE_LABEL[life.clock.phase] : null
  if (phase) parts.push(phase)
  const w = isObject(life.weather) ? life.weather : null
  if (w && WEATHER_TEXT[w.kind]) parts.push(WEATHER_TEXT[w.kind])
  if (w && str(w.city) && WEATHER_TEXT[w.kind]) parts.push(str(w.city))
  return parts.join(' · ')
}

// ───────────────────────── 养成 ─────────────────────────

const nonNegInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0)

/** /desk-fish/growth → { level, title, progress, countsText }；不合法（旧桥 404、没有 level）→ null */
export function growthLine(growth, { maxCounts = 4 } = {}) {
  if (!isObject(growth) || growth.ok === false) return null
  const level = Number(growth.level)
  if (!Number.isInteger(level) || level < 1) return null
  const p = Number(growth.progress)
  const parts = []
  for (const [k, [verb, unit]] of Object.entries(COUNT_LABELS)) {
    const n = nonNegInt(growth.counts?.[k])
    if (n > 0) parts.push(`${verb} ${n} ${unit}`)
  }
  return {
    level,
    title: str(growth.title),
    progress: Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0,
    countsText: parts.slice(0, maxCounts).join(' · '),
  }
}

// ───────────────────────── 聊天流 ─────────────────────────

const pad2 = (n) => String(n).padStart(2, '0')
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** 相对时间（手机本地时区）：刚刚 / N 分钟前 / N 小时前（今天）/ 昨天 HH:MM / MM-DD HH:MM；不合法 → '' */
export function relTime(iso, now = Date.now()) {
  const t = isoMs(iso)
  if (!Number.isFinite(t)) return ''
  const diff = now - t
  if (diff < 60_000) return '刚刚'
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} 分钟前`
  const d = new Date(t), n = new Date(now)
  if (sameDay(d, n)) return `${Math.floor(diff / 3_600_000)} 小时前`
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  const yesterday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1)
  if (sameDay(d, yesterday)) return `昨天 ${hm}`
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`
}

/**
 * /desk-fish/chat 的响应（或 exchanges 数组，最新在前）→ 气泡列表，**最老在前、最新在后**（聊天流从上往下）：
 *   [{ who: 'owner'|'fish', text, timeText, channel, at }]
 * 每次来回拆成老大一条、她一条；哪句是空的就没有那条。
 */
export function formatExchanges(chat, now = Date.now()) {
  const list = Array.isArray(chat) ? chat : isObject(chat) && Array.isArray(chat.exchanges) ? chat.exchanges : []
  const out = []
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i]
    if (!isObject(x)) continue
    const channel = str(x.channel) ?? ''
    const timeText = relTime(x.at, now)
    const at = typeof x.at === 'string' ? x.at : null
    if (str(x.owner)) out.push({ who: 'owner', text: str(x.owner), timeText, channel, at })
    if (str(x.fish)) out.push({ who: 'fish', text: str(x.fish), timeText, channel, at })
  }
  return out
}

/** 一次来回的指纹（块标题只精确到分钟，所以比整条内容），用来判断「有没有新回复」；没有 → null */
export function exchangeKey(x) {
  if (!isObject(x)) return null
  return [x.at, x.owner, x.fish].map((v) => (typeof v === 'string' ? v.trim() : '')).join('\n')
}
