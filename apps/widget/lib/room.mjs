/** Room choreography, shared by the renderer and Node tests; no Electron dependency. */
export const ANCHORS = Object.freeze({
  front: { x: 147, y: 155 }, desk: { x: 197, y: 110 },
  bookshelf: { x: 270, y: 56 }, window: { x: 87, y: 85 },
  bed: { x: 37, y: 87 }, sleep: { x: 0, y: 125 }, phone: { x: 288, y: 127 },
})
export const IDLE_ACTIONS = Object.freeze(['browse', 'window', 'bed', 'stretch'])
/** 壁纸模式：待机位是床（坐着玩手机），偶尔去房间前面、窗边、书架，然后回床上。锚点坐标来自 assets/room/anchors.json。 */
export const WALLPAPER_HOME = 'bed'
export const WALLPAPER_IDLE_ACTIONS = Object.freeze(['stretch', 'window', 'browse'])
export const WALK_MS = 900
export const READING_MS = 60_000
export const REPLY_MS = 8_000
export function selectIdleAction(previous = null, random = Math.random, actions = IDLE_ACTIONS) {
  const choices = actions.filter((a) => a !== previous)
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))]
}
export function idleDelay(random = Math.random) { return 20_000 + Math.max(0, Math.min(1, random())) * 40_000 }
/** 状态/小动作 → 锚点名；home 是没事做时待的位置（房间模式 front，壁纸模式 bed）。 */
export function anchorFor(state, action = null, home = 'front') {
  if (action === 'reading') return 'phone'
  if (state === 'sleep') return 'sleep'
  if (state === 'watch' || state === 'translate') return 'desk'
  return ({ browse: 'bookshelf', window: 'window', bed: 'bed', stretch: 'front' })[action] ?? home
}
export function facingDirection(from, to) { return to.x < from.x ? -1 : 1 }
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
