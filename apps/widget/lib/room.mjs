/**
 * 挂件和房间页共用的纯函数（不依赖 Electron）：消息时间戳判断、回复气泡截断，以及房间页行为状态机挑下一个出门目的地用的 selectIdleAction。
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
