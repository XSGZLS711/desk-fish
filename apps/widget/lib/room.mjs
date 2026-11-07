/**
 * 挂件和房间页共用的纯函数（不依赖 Electron）：消息时间戳判断、回复气泡截断、房间页行为状态机挑下一个出门目的地用的 selectIdleAction，
 * 以及桥插件 fish.live（她此刻在干什么）的规整和新鲜度判断。
 */
export const READING_MS = 60_000
export const REPLY_MS = 8_000
/** 从 actions 里随机挑一个，不和上一次 previous 重复。 */
export function selectIdleAction(previous = null, random = Math.random, actions = []) {
  const choices = actions.filter((a) => a !== previous)
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))]
}
export function truncateBubble(text, limit = 60) {
  const chars = Array.from(typeof text === 'string' ? text.trim() : '')
  return chars.length > limit ? chars.slice(0, limit).join('') + '…' : chars.join('')
}
function timestamp(at) { return typeof at === 'string' ? Date.parse(at) : NaN }
function newer(at, seen) {
  const time = timestamp(at)
  const before = timestamp(seen)
  return Number.isFinite(time) && (!Number.isFinite(before) || time > before)
}
export function shouldStartReading(chat, lastSeen = null) { return newer(chat?.lastIncomingAt, lastSeen) }
/**
 * 聊天原文.md 的块标题只精确到分钟，同一分钟里的两次回复 at 相同，所以"有没有新回复"
 * 要比整条内容（时间 + 老大原话 + 她的回话），不能只比 at。
 */
export function replyKey(latest) {
  if (!latest || typeof latest !== 'object') return null
  return [latest.at, latest.owner, latest.fish].map((v) => (typeof v === 'string' ? v.trim() : '')).join('\n')
}
export function shouldShowReply(chat, lastKey = null) {
  const latest = chat?.latest
  if (typeof latest?.fish !== 'string' || !latest.fish.trim() || !Number.isFinite(timestamp(latest.at))) return false
  return replyKey(latest) !== lastKey
}
/** 块标题是分钟精度、lastIncomingAt 是秒精度，比较时给 1 分钟的宽限。 */
export const CHAT_CLOCK_SLACK_MS = 60_000
/** Ignore an old reply arriving in the same poll as a newer incoming message. */
export function replyMatchesIncoming(chat) {
  const incoming = timestamp(chat?.lastIncomingAt)
  return !Number.isFinite(incoming) || timestamp(chat?.latest?.at) + CHAT_CLOCK_SLACK_MS >= incoming
}

// ───────────────────────── 实时状态（桥插件 status 的 fish.live） ─────────────────────────
// 桥订阅 DSH 的会话事件折叠出来的「她此刻在干什么」（见 docs/bridge-api.md「fish.live」）。
// 主进程（lib/state.mjs 的 mapStatus）和房间页（room/lib/scene.mjs 的 lifeTarget）都用这里判断新不新鲜，口径一致。

export const LIVE_PHASES = Object.freeze(['thinking', 'working', 'watching', 'drawing', 'researching', 'replying', 'posting', 'waiting', 'error', 'idle'])
/** 跑工具、等审批时 DSH 不发事件（调研、看视频、画图都要几分钟），这些阶段多认一会儿。 */
export const LIVE_TOOL_PHASES = Object.freeze(['working', 'watching', 'drawing', 'researching', 'replying', 'posting', 'waiting'])
/** thinking / error：最后一条事件 2 分钟内才算数。 */
export const LIVE_FRESH_MS = 2 * 60_000
/** 工具阶段：最多认 30 分钟（桥那边 agent 已经 idle 的会自己改成 idle）。 */
export const LIVE_TOOL_MS = 30 * 60_000

function liveIso(v) { return typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null }
function liveStr(v) { return typeof v === 'string' && v.trim() ? v.trim() : null }

/** fish.live → { phase, tool, detail, since, at }；不是合法的（旧桥没有、phase 不认识、没有 at）→ null。 */
export function normalizeLive(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !LIVE_PHASES.includes(raw.phase)) return null
  const at = liveIso(raw.at)
  if (!at) return null
  return { phase: raw.phase, tool: liveStr(raw.tool), detail: liveStr(raw.detail), since: liveIso(raw.since) ?? at, at }
}

/** 这份 live 到什么时候不算数（毫秒）；不合法 → null。 */
export function liveExpiresAt(raw) {
  const live = normalizeLive(raw)
  if (!live) return null
  return Date.parse(live.at) + (LIVE_TOOL_PHASES.includes(live.phase) ? LIVE_TOOL_MS : LIVE_FRESH_MS)
}

/**
 * 还算数、她正在干活的 live；idle（回合结束了，交给旧逻辑）、过期的、不合法的 → null。
 * @param {number} now 和 live.at 同一个钟：主进程用 status 的 at（Windows 的钟），房间页用推算的墙上时间
 */
export function activeLive(raw, now = Date.now()) {
  const live = normalizeLive(raw)
  if (!live || live.phase === 'idle') return null
  return now < liveExpiresAt(live) ? live : null
}
