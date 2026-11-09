/**
 * 挂件和房间页共用的纯函数（不依赖 Electron）：消息时间戳判断、回复气泡截断、房间页行为状态机挑下一个出门目的地用的 selectIdleAction，
 * 桥插件 fish.live（她此刻在干什么）的规整和新鲜度判断，以及养成（/desk-fish/growth）的规整、状态条文字、
 * 「同一个里程碑只庆祝一次」的判断（growthNews）和演示用的假数据。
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

// ───────────────────────── 养成（桥插件 GET /desk-fish/growth） ─────────────────────────
// 主进程每 5 分钟拉一次，推给房间页 fish:growth；房间页悬停 / 点她时显示状态条。
// 新升一级、新得称号时主进程让她开心一下（happy + 气泡），庆祝过的记在 ~/.desk-fish/widget.json 的 growth 字段，同一个只庆祝一次。

export const GROWTH_POLL_MS = 5 * 60_000
/** 状态条里的计数：[前半句, 量词]，顺序就是显示顺序 */
export const GROWTH_COUNT_LABELS = Object.freeze({
  days: ['来了', '天'], videos: ['看了', '条'], shares: ['分享', '次'], diaryDays: ['日记', '天'],
  replies: ['回了', '句'], draws: ['画了', '张'], skills: ['学会', '个 skill'], tastes: ['改口味', '次'], interactions: ['一起玩了', '次'],
})

const nonNegInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0)
const growthIso = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null)
const growthStr = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** /desk-fish/growth 的响应 → 规整过的成长；不是（旧桥 404、ok 不对、没有 level）→ null。再规整一遍不变。 */
export function normalizeGrowth(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.ok === false) return null
  const level = Number(raw.level)
  if (!Number.isInteger(level) || level < 1) return null
  const counts = {}
  for (const k of Object.keys(GROWTH_COUNT_LABELS)) counts[k] = nonNegInt(raw.counts?.[k])
  const xp = nonNegInt(raw.xp)
  const next = nonNegInt(raw.nextLevelAt)
  const p = Number(raw.progress)
  const titles = (Array.isArray(raw.titles) ? raw.titles : [])
    .map((t) => ({ id: growthStr(t?.id), title: growthStr(t?.title), at: growthIso(t?.at) }))
    .filter((t) => t.id && t.title)
  const recent = (Array.isArray(raw.recent) ? raw.recent : [])
    .map((m) => ({ at: growthIso(m?.at), from: growthStr(m?.from), text: growthStr(m?.text) }))
    .filter((m) => m.text)
    .slice(0, 5)
  const milestones = (Array.isArray(raw.milestones) ? raw.milestones : [])
    .map((m) => ({ id: growthStr(m?.id), kind: m?.kind === 'level' ? 'level' : 'title', title: growthStr(m?.title), at: growthIso(m?.at), ...(m?.kind === 'level' ? { level: nonNegInt(m.level) } : {}) }))
    .filter((m) => m.id && m.title)
  return {
    level,
    title: growthStr(raw.title),
    xp,
    nextLevelAt: next > xp ? next : null,
    progress: Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0,
    since: growthIso(raw.since),
    counts,
    titles,
    recent,
    milestones,
    at: growthIso(raw.at),
  }
}

/** 状态条第二行：「来了 11 天 · 看了 37 条 · …」。不是 0 的按 GROWTH_COUNT_LABELS 的顺序，最多 max 项；全是 0 → '' */
export function growthCountsText(counts, max = 6) {
  const parts = []
  for (const [k, [verb, unit]] of Object.entries(GROWTH_COUNT_LABELS)) {
    const n = nonNegInt(counts?.[k])
    if (n > 0) parts.push(`${verb} ${n} ${unit}`)
  }
  return parts.slice(0, max).join(' · ')
}

/** 「还差 121 升级」；拿不到下一级 → '' */
export function growthNextText(growth) {
  return growth?.nextLevelAt ? `还差 ${Math.max(0, growth.nextLevelAt - growth.xp)} 升级` : ''
}

/** widget.json 里记着的「庆祝过什么」：{ level, titles: [id] }；不合法 → null */
export function normalizeGrowthRecord(raw) {
  const level = Number(raw?.level)
  if (!raw || typeof raw !== 'object' || !Number.isInteger(level) || level < 1) return null
  const titles = [...new Set((Array.isArray(raw.titles) ? raw.titles : []).filter((t) => typeof t === 'string' && t))]
  return { level, titles }
}

/**
 * 这次拿到的成长里有没有没庆祝过的：
 * - 第一次（没有记录）：把现在的都记下（baseline），不庆祝——不然一装上她会把以前的都庆祝一遍；
 * - 之后：等级比记着的高 → levelUp；称号 id 不在记录里 → titles。记录只往上合并（等级取大、称号取并集），同一个只庆祝一次。
 * @returns {{ record: { level, titles }|null, news: { level: number|null, titles: string[] }|null, baseline: boolean }}
 */
export function growthNews(growth, recordRaw) {
  const record = normalizeGrowthRecord(recordRaw)
  if (!growth) return { record, news: null, baseline: false }
  const ids = growth.titles.map((t) => t.id)
  if (!record) return { record: { level: growth.level, titles: ids }, news: null, baseline: true }
  const level = growth.level > record.level ? growth.level : null
  const fresh = growth.titles.filter((t) => !record.titles.includes(t.id))
  const merged = { level: Math.max(record.level, growth.level), titles: [...record.titles, ...fresh.map((t) => t.id)] }
  if (level === null && !fresh.length) return { record, news: null, baseline: false }
  return { record: merged, news: { level, titles: fresh.map((t) => t.title) }, baseline: false }
}

/** 庆祝时气泡里那一句（她的口吻）；没有新东西 → null */
export function celebrationText(news) {
  if (!news) return null
  const titles = (news.titles ?? []).slice(-2).map((t) => `「${t}」`).join('')
  if (news.level && titles) return `升到 Lv.${news.level} 啦，还拿到${titles}！`
  if (news.level) return `人家升到 Lv.${news.level} 啦！`
  if ((news.titles ?? []).length > 1) return `一下子拿到${titles}！`
  if (titles) return `拿到新称号${titles}啦！`
  return null
}

/** 演示 / 截图用的假数据（--room-demo、浏览器 ?demo=1、--capture），走和真的一样的 normalizeGrowth。 */
export function sampleGrowth(now = Date.now(), { level = 4, extraTitle = null } = {}) {
  const iso = (agoMs) => new Date(now - agoMs).toISOString()
  const day = 24 * 3600_000
  const titles = [
    { id: 'first-day', title: '搬进老大的电脑', at: iso(11 * day) },
    { id: 'first-video', title: '看了第一条视频', at: iso(11 * day) },
    { id: 'first-reply', title: '第一次回老大', at: iso(10 * day) },
    { id: 'first-share', title: '第一次叼给老大', at: iso(10 * day) },
    { id: 'week', title: '陪老大一周', at: iso(4 * day) },
    ...(extraTitle ? [{ id: `demo-${extraTitle}`, title: extraTitle, at: iso(0) }] : []),
  ]
  const xp = 50 * level * (level - 1) / 2 + 129
  return normalizeGrowth({
    ok: true, at: iso(0), level, xp, nextLevelAt: 50 * (level + 1) * level / 2,
    progress: 129 / (50 * level), since: iso(11 * day), title: titles[titles.length - 1].title,
    counts: { days: 11, videos: 37, shares: 7, diaryDays: 8, replies: 27, draws: 3, skills: 0, tastes: 0, interactions: 0 },
    titles,
    recent: [{ at: iso(40 * 60_000), from: 'diary', text: '老大今天夸人家画得像，偷偷开心了一下午' }],
    milestones: titles.slice(-2).reverse().map((t) => ({ id: `title:${t.id}`, kind: 'title', title: t.title, at: t.at })),
  })
}

// ───────────────────────── 房间互动的上报（主进程 → 桥插件 POST /desk-fish/interact） ─────────────────────────
// 房间页每互动一下（戳她、点灯、点手机、点笔记本、点窗户）报给主进程；主进程攒着、去抖几秒后一次报给桥插件，
// 桥那边累计成长（每天前 10 次各一点）、写当日汇总记忆。桥不在线就留着，下一次再补报；挂件退出前写进 widget.json 的 interact。

export const INTERACT_KINDS = Object.freeze(['poke', 'lamp', 'phone', 'laptop', 'window'])
export const INTERACT_DEBOUNCE_MS = 3_000
export const INTERACT_RETRY_MS = 60_000
/** 攒着的互动：{ poke: 3, lamp: 1 }，只留认识的种类、正整数。坏的 / 没有 → {} */
export function normalizeInteractions(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const k of INTERACT_KINDS) {
    const n = Math.floor(Number(raw[k]))
    if (Number.isFinite(n) && n > 0) out[k] = Math.min(n, 100_000)
  }
  return out
}
/** 多一下 kind；不认识的种类原样返回。 */
export function addInteraction(pending, kind) {
  if (!INTERACT_KINDS.includes(kind)) return normalizeInteractions(pending)
  const out = normalizeInteractions(pending)
  out[kind] = (out[kind] ?? 0) + 1
  return out
}
/** 两份攒着的加起来（上报失败时把没报出去的并回来）。 */
export function mergeInteractions(a, b) {
  const out = normalizeInteractions(a)
  for (const [k, n] of Object.entries(normalizeInteractions(b))) out[k] = (out[k] ?? 0) + n
  return out
}
export function hasInteractions(pending) { return Object.keys(normalizeInteractions(pending)).length > 0 }
