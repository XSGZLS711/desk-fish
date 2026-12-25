/**
 * dsh-desk-fish-bridge 的「养成」：GET /desk-fish/growth。她真实做过的事 → 计数 → XP → 等级、称号、回忆。
 * 测试：tests/bridge-growth.test.mjs。字段和来源见 docs/bridge-api.md「GET /desk-fish/growth」。
 *
 * 思路改写自 vlln/whale-girl（MIT）的 lib/src/pet-state.mjs 和 docs/growth-system.md：
 *   单一 XP 轴、等级只由 XP 派生（升到 L 级累计 50·L·(L−1)/2，三角数列，反函数闭式解）、
 *   称号是计数上的门槛（幂等派生，拿过的不重复）、零负反馈（不衰减、不扣分）、回忆只留最近几条。
 * 和 whale-girl 不同：不靠事件记账，每次从她自己的记录重新数（日志、两本日记、聊天原文和归档、分享账本、
 *   画图日志、claude-task 方案、口味日志），没有喂食、清洁、生病、死亡；
 *   另在 $DESK_FISH_HOME/growth.json 记一份最高水位（每项计数的最大值、每个等级/称号第一次拿到的时间），
 *   她的文件被清理、聊天原文挪去归档、debrief 文件被删时也**不会倒退**。
 *
 * bili-whale 1.x 看过的视频、写的日记改记在它的长期记忆里（lib/whale.js），那边过一阵会清掉旧的，
 *   所以数到过的另抄一份在 $DESK_FISH_HOME/growth-seen.json（只有 BV 号和日期），不然清掉以后新的就加不上去了。
 *
 * 读文件一律降级（缺哪个哪项就是 0），路由永远 200；每个文件按 mtime + 大小缓存解析结果，
 * 所有来源都没变、日期也没变时直接给上一次的结果，不每次全量读。
 * 不给老大看的那本日记（whale-diary-private.md）只数日期，不摘原话。
 */
import fs from 'node:fs'
import path from 'node:path'
import { readTailLines, parseLogLine } from './state.js'
import { DEBRIEF_FILE, diaryEvents } from './life.js'
import { parseLifeDiary } from './whale.js'
import { parseInteractLedger, creditedEvents, interactMemories, LEDGER_FILE as INTERACT_LEDGER } from './interact.js'

// ───────────────────────── 曲线和称号（要调就改这里） ─────────────────────────

/** 计数项，顺序就是输出 counts 的顺序。 */
export const COUNT_KEYS = Object.freeze(['days', 'videos', 'shares', 'diaryDays', 'replies', 'draws', 'skills', 'tastes', 'interactions'])

/**
 * 等级曲线和称号表。
 * - xp：每项计数一个算多少经验（来了一天 10、看一条视频 3……）
 * - levelStep：升到 L 级要累计 levelStep·L·(L−1)/2 经验（50 → L2=50、L3=150、L4=300、L5=500…，越往后越慢）
 * - titles：她的口吻；count 那一项满 need 就得到，拿到就不会掉。表里的顺序 = 同一时刻得到几个时的先后。
 */
export const GROWTH = Object.freeze({
  xp: Object.freeze({ days: 10, videos: 3, shares: 8, diaryDays: 6, replies: 2, draws: 10, skills: 15, tastes: 5, interactions: 2 }),
  levelStep: 50,
  titles: Object.freeze([
    { id: 'first-day', title: '搬进老大的电脑', count: 'days', need: 1 },
    { id: 'first-video', title: '看了第一条视频', count: 'videos', need: 1 },
    { id: 'first-diary', title: '写下第一篇日记', count: 'diaryDays', need: 1 },
    { id: 'first-reply', title: '第一次回老大', count: 'replies', need: 1 },
    { id: 'first-share', title: '第一次叼给老大', count: 'shares', need: 1 },
    { id: 'first-draw', title: '第一次画自己', count: 'draws', need: 1 },
    { id: 'first-skill', title: '学会第一个新本事', count: 'skills', need: 1 },
    { id: 'first-taste', title: '第一次自己改口味', count: 'tastes', need: 1 },
    { id: 'first-poke', title: '第一次被老大戳', count: 'interactions', need: 1 },
    { id: 'week', title: '陪老大一周', count: 'days', need: 7 },
    { id: 'shares-10', title: '叼回 10 条好视频', count: 'shares', need: 10 },
    { id: 'draws-10', title: '画满 10 张', count: 'draws', need: 10 },
    { id: 'month', title: '陪老大一个月', count: 'days', need: 30 },
    { id: 'diary-30', title: '日记写满 30 天', count: 'diaryDays', need: 30 },
    { id: 'videos-100', title: '看满 100 条', count: 'videos', need: 100 },
    { id: 'replies-100', title: '回了老大 100 句', count: 'replies', need: 100 },
    { id: 'skills-5', title: '会 5 个新本事啦', count: 'skills', need: 5 },
    { id: 'tastes-10', title: '口味是自己的', count: 'tastes', need: 10 },
    { id: 'interactions-100', title: '老大的玩伴', count: 'interactions', need: 100 },
    { id: 'shares-50', title: '老大的私人推荐官', count: 'shares', need: 50 },
    { id: 'draws-50', title: '小画家', count: 'draws', need: 50 },
    { id: 'hundred-days', title: '陪老大一百天', count: 'days', need: 100 },
    { id: 'diary-100', title: '日记写满 100 天', count: 'diaryDays', need: 100 },
    { id: 'videos-500', title: '看满 500 条', count: 'videos', need: 500 },
    { id: 'replies-500', title: '话痨小鱼', count: 'replies', need: 500 },
    { id: 'year', title: '陪老大一整年', count: 'days', need: 365 },
    { id: 'videos-1000', title: '看满 1000 条', count: 'videos', need: 1000 },
  ].map(Object.freeze)),
})

/** 回忆最多几条、每条最多几个字；里程碑最多给几条。 */
export const RECENT_MAX = 5
export const RECENT_CHARS = 32
export const MILESTONES_MAX = 5
const DAY_MS = 24 * 60 * 60 * 1000
const LEDGER_VERSION = 1
/** 单个文件最多读这么多（从末尾）；whale-log 另读开头 64KB 找最早那条。 */
const MAX_READ_BYTES = 16 * 1024 * 1024
const HEAD_BYTES = 64 * 1024

/** 升到 level 级要累计多少经验（1 级是 0）。 */
export function xpForLevel(level, step = GROWTH.levelStep) {
  const L = Math.max(1, Math.floor(level))
  return (step * L * (L - 1)) / 2
}

/** 经验 → 等级（xpForLevel 的反函数，闭式解）。 */
export function levelFor(xp, step = GROWTH.levelStep) {
  const x = Math.max(0, Math.min(Number(xp) || 0, 1e15))
  let L = Math.floor((1 + Math.sqrt(1 + (8 * x) / step)) / 2)
  // 浮点误差兜底：保证 xpForLevel(L) ≤ x < xpForLevel(L+1)
  while (L > 1 && xpForLevel(L, step) > x) L--
  while (xpForLevel(L + 1, step) <= x) L++
  return L
}

/** 计数 → 经验 */
export function xpOf(counts, rates = GROWTH.xp) {
  let xp = 0
  for (const k of COUNT_KEYS) xp += (Number(counts?.[k]) || 0) * (rates[k] ?? 0)
  return xp
}

// ───────────────────────── 小工具 ─────────────────────────

const BV_RE = /BV[0-9A-Za-z]{10}/g
const finite = (v) => (Number.isFinite(v) ? v : null)
const toMs = (v) => (typeof v === 'string' ? finite(Date.parse(v)) : finite(v))
const isoOf = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null)
function stripBom(text) { return typeof text === 'string' ? text.replace(/^\uFEFF/, '') : text }
function localDay(ms) {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}
function dayKey(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** 本机时区的那一天 0 点；日期不存在（02-30）→ null */
function localDate(y, mo, d, h = 0, mi = 0) {
  const t = new Date(y, mo - 1, d, h, mi)
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d ? t.getTime() : null
}

/** 从 first（毫秒）那天到 now 那天一共几天（含两头，本机时区）；first 在未来或没有 → 0 */
export function daysSince(first, now = Date.now()) {
  if (!Number.isFinite(first) || first > now) return 0
  const a = new Date(localDay(first)), b = new Date(localDay(now))
  // 用日历日期差，夏令时那天不差一天
  const days = Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS)
  return days + 1
}

// 路径、网址不进回忆：C:\Users\…、\\server\…、%USERPROFILE%\…、~/…、/Users/…、http(s)://…
const PATHISH = /(?:[A-Za-z]:[\\/]|\\\\|%[A-Za-z_]+%[\\/]|~[\\/]|\/(?:Users|home|tmp|private|var|mnt)\/|https?:\/\/)[^\s，。；、！？）)」』"'】]*/g

/** 回忆的一句：去掉路径和网址、开头的时间，压掉多余空白，截到 RECENT_CHARS 个字。 */
export function memoryText(text, max = RECENT_CHARS) {
  let s = String(text ?? '').replace(PATHISH, '…').replace(/\s+/g, ' ').trim()
  s = s.replace(/^(?:\d{1,2}-\d{1,2}\s+)?\d{1,2}:\d{2}\s*[；;：:，,。]?\s*/, '').replace(/^(?:…\s*)+$/, '')
  const chars = Array.from(s)
  return chars.length > max ? chars.slice(0, max).join('') + '…' : s
}

// ───────────────────────── 各来源 → 事件 ─────────────────────────
// 每个来源出 { key: 计数项, id: 去重用, at: 毫秒|null } 的事件；回忆另出 { at, from, text }。

/** whale-log.jsonl → { firstAt, videos: [{ id: BV, at }] }（note 里提到的 BV 算看过） */
export function parseWhaleLog(text) {
  let firstAt = null
  const videos = []
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const rec = parseLogLine(line)
    if (!rec) continue
    const at = Date.parse(rec.at)
    if (firstAt === null || at < firstAt) firstAt = at
    for (const bv of String(rec.note ?? '').match(BV_RE) ?? []) videos.push({ id: bv, at })
  }
  return { firstAt, videos }
}

const DIARY_HEAD = /^##\s+.*?(\d{4})-(\d{1,2})-(\d{1,2})(?:[^\n]*?[（(](\d{1,2}):(\d{2})[）)])?/

/**
 * 日记文本 → { days: [{ id: 'YYYY-MM-DD', at }], videos: [{ id: BV, at }] }。
 * 日期只认 `## …YYYY-MM-DD…` 标题；「看过」表格里的 BV 算看过（日期取这一节的标题）。
 */
export function parseDiary(text) {
  const days = new Map()
  const videos = []
  let at = null
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('#')) {
      const m = DIARY_HEAD.exec(line)
      if (!m) continue
      const day = localDate(+m[1], +m[2], +m[3])
      if (day === null) { at = null; continue }
      const h = m[4] !== undefined && +m[4] < 24 && +m[5] < 60 ? localDate(+m[1], +m[2], +m[3], +m[4], +m[5]) : day
      at = h
      const id = dayKey(day)
      if (!days.has(id) || h < days.get(id)) days.set(id, h)
      continue
    }
    if (line.startsWith('|') && at !== null) for (const bv of line.match(BV_RE) ?? []) videos.push({ id: bv, at })
  }
  return { days: [...days].map(([id, t]) => ({ id, at: t })), videos }
}

// ### 2026-11-02 14:50 / 14:56 · 评论（BV1R6pE6TE4j）：有第二个时间就是她回的时刻（和 life.js 的 chatEvents 一样）
const CHAT_HEAD = /^###\s+(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*\/\s*(\d{1,2}):(\d{2})(?::\d{2})?)?\s*·\s*(.+?)\s*$/
const CHAT_FISH = /^人家原话[：:]\s?(.*)$/

/**
 * 聊天原文.md（或归档里的一个月）→ 她回过的话 [{ id, at, text }]：只算「人家原话」不空的块。
 * id 是标题 + 她那句（主文件挪去归档的那一会儿两边都有，按 id 去重）；at 取她回的时刻。
 */
export function parseChatReplies(text) {
  const out = []
  let cur = null
  const flush = () => { if (cur?.text) out.push({ id: `${cur.head}\n${cur.text}`, at: cur.at, text: cur.text }); cur = null }
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('###')) {
      flush()
      const m = CHAT_HEAD.exec(line)
      if (!m) continue
      const [, y, mo, d, h1, m1, h2, m2] = m
      const first = localDate(+y, +mo, +d, +h1, +m1)
      if (first === null) continue
      let at = first
      if (h2 !== undefined) {
        const second = new Date(+y, +mo - 1, +d, +h2, +m2)
        if (second.getTime() < first) second.setDate(second.getDate() + 1)
        at = second.getTime()
      }
      cur = { head: line.replace(/\s+/g, ' '), at, text: '' }
      continue
    }
    if (!cur || cur.text) continue
    const f = CHAT_FISH.exec(line)
    if (f && f[1].trim()) cur.text = f[1].trim()
  }
  flush()
  return out
}

/** quota.json（bili-whale 的发言账本）→ 分享 [{ id, at }]：log 里 share 为 true 的（评论区 @ 和私信分享都算） */
export function parseShares(text) {
  let o
  try { o = JSON.parse(stripBom(text)) } catch { return { shares: [], videos: [] } }
  const log = Array.isArray(o?.log) ? o.log : []
  const shares = [], videos = []
  log.forEach((e, i) => {
    if (e?.share !== true) return
    const at = toMs(e.at)
    shares.push({ id: `${e.at ?? i}|${e.target ?? ''}|${i}`, at })
    for (const bv of String(e.target ?? '').match(BV_RE) ?? []) videos.push({ id: bv, at })
  })
  return { shares, videos }
}

/** JSONL 文本 → 合法的对象行 */
function jsonLines(text) {
  const out = []
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const s = line.trim()
    if (!s) continue
    try { const o = JSON.parse(s); if (o && typeof o === 'object' && !Array.isArray(o)) out.push(o) } catch {}
  }
  return out
}

/** draw.log → 画成的 [{ id, at }]（kind 是 ok 的行） */
export function parseDrawLog(text) {
  return jsonLines(text).filter((r) => r.kind === 'ok').map((r, i) => ({ id: `${r.at ?? ''}|${r.file ?? ''}|${i}`, at: toMs(r.at) }))
}

/** taste-log.jsonl → 改口味 [{ id, at }]（kind 是 change 的行；撤回不扣，也不另算） */
export function parseTasteLog(text) {
  return jsonLines(text).filter((r) => r.kind === 'change').map((r, i) => ({ id: String(r.id ?? `${r.at ?? ''}|${i}`), at: toMs(r.at) }))
}

/** 一份 claude-task 方案 → 真装上的 skill [{ id: 名字, at }]（result.go 且 result.ok） */
export function planSkills(plan) {
  if (!plan || typeof plan !== 'object') return []
  const out = []
  for (const p of Array.isArray(plan.projects) ? plan.projects : []) {
    if (p?.result?.go !== true || p.result.ok !== true) continue
    const name = String(p.name ?? '').trim().toLowerCase()
    if (!name) continue
    out.push({ id: name, at: toMs(p.result.at) ?? toMs(plan.applied_at) })
  }
  return out
}

/** growth-seen.json 文本 → { videos: Map(BV → at), diaryDays: Map('YYYY-MM-DD' → at) }；坏了 → 空的 */
export function parseSeen(text) {
  const out = { videos: new Map(), diaryDays: new Map() }
  let o
  try { o = JSON.parse(stripBom(text)) } catch { return out }
  for (const [key, re] of [['videos', /^BV[0-9A-Za-z]{10}$/], ['diaryDays', /^\d{4}-\d{2}-\d{2}$/]]) {
    for (const [id, at] of Object.entries(o?.[key] ?? {})) if (re.test(id)) out[key].set(id, toMs(at))
  }
  return out
}

// ───────────────────────── 汇总 ─────────────────────────

/** 按 id 去重，at 取最早的（没有 at 的排后） */
function dedupe(events) {
  const map = new Map()
  for (const e of events) {
    if (!e || e.id == null) continue
    const prev = map.get(e.id)
    if (!prev || (e.at != null && (prev.at == null || e.at < prev.at))) map.set(e.id, e)
  }
  return [...map.values()]
}

/** 空账本 */
export function emptyLedger() {
  return { version: LEDGER_VERSION, firstAt: null, counts: Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])), earned: {} }
}

/** growth.json 文本 → 账本；坏了/没有 → 空账本（下次写的时候覆盖） */
export function parseLedger(text) {
  const base = emptyLedger()
  let o
  try { o = JSON.parse(stripBom(text)) } catch { return base }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return base
  const firstAt = typeof o.firstAt === 'string' && Number.isFinite(Date.parse(o.firstAt)) ? o.firstAt : null
  for (const k of COUNT_KEYS) {
    const n = Number(o.counts?.[k])
    if (Number.isFinite(n) && n > 0) base.counts[k] = Math.floor(n)
  }
  if (o.earned && typeof o.earned === 'object' && !Array.isArray(o.earned)) {
    for (const [id, at] of Object.entries(o.earned)) if (typeof at === 'string' && Number.isFinite(Date.parse(at))) base.earned[id] = at
  }
  base.firstAt = firstAt
  return base
}

/**
 * 纯函数：各来源的事件 + 账本 → 这一刻的成长，以及该写回的账本。
 * @param {{ firstAt: number|null, events: { [key: string]: Array<{ id: string, at: number|null }> }, memories: Array<{ at: number, from: string, text: string }> }} collected
 * @param {object} ledger parseLedger 的结果
 * @returns {{ growth: object, ledger: object, changed: boolean }}
 */
export function computeGrowth(collected, ledger = emptyLedger(), { now = Date.now(), config = GROWTH } = {}) {
  const prev = parseLedger(JSON.stringify(ledger ?? {}))
  const clamp = (at) => (Number.isFinite(at) ? Math.min(at, now) : null)
  const events = {}
  for (const k of COUNT_KEYS) {
    if (k === 'days') continue
    events[k] = dedupe(collected?.events?.[k] ?? []).map((e) => ({ ...e, at: clamp(e.at) }))
  }
  // 最早那天：日志里最早一条；没有日志就用所有事件里最早的；账本里记过更早的就用账本的
  let firstAt = clamp(collected?.firstAt ?? null)
  if (firstAt === null) {
    for (const k of Object.keys(events)) for (const e of events[k]) if (e.at !== null && (firstAt === null || e.at < firstAt)) firstAt = e.at
  }
  const ledgerFirst = prev.firstAt ? Date.parse(prev.firstAt) : null
  if (ledgerFirst !== null && (firstAt === null || ledgerFirst < firstAt)) firstAt = ledgerFirst

  const derived = { days: daysSince(firstAt, now) }
  for (const k of Object.keys(events)) derived[k] = events[k].length
  const counts = {}
  for (const k of COUNT_KEYS) counts[k] = Math.max(derived[k] ?? 0, prev.counts[k] ?? 0) // 不倒退
  const xp = xpOf(counts, config.xp)
  const level = levelFor(xp, config.levelStep)

  // 什么时候拿到的：账本里有就用账本的；否则从时间线推（第 need 件事的时间、累计经验过线的时间）；都推不出来就是现在
  const dayAt = (n) => (firstAt === null ? null : localDay(firstAt) + (n - 1) * DAY_MS)
  const sortedAts = {}
  for (const k of Object.keys(events)) sortedAts[k] = events[k].map((e) => e.at).filter((t) => t !== null).sort((a, b) => a - b)
  const nthAt = (key, n) => (key === 'days' ? (n <= derived.days ? dayAt(n) : null) : sortedAts[key]?.[n - 1] ?? null)
  const timeline = []
  for (const k of Object.keys(events)) for (const t of sortedAts[k]) timeline.push([t, config.xp[k] ?? 0])
  for (let i = 1; i <= derived.days; i++) timeline.push([dayAt(i), config.xp.days ?? 0])
  timeline.sort((a, b) => a[0] - b[0])

  const earned = { ...prev.earned }
  const stamp = (id, guess) => { if (!earned[id]) earned[id] = isoOf(clamp(guess) ?? now) }
  let acc = 0, ti = 0
  for (let L = 2; L <= level; L++) {
    const need = xpForLevel(L, config.levelStep)
    while (ti < timeline.length && acc < need) acc += timeline[ti++][1]
    stamp(`level:${L}`, acc >= need ? timeline[ti - 1][0] : null)
  }
  const titles = []
  config.titles.forEach((t, order) => {
    const id = `title:${t.id}`
    if (!earned[id] && (counts[t.count] ?? 0) < t.need) return
    stamp(id, nthAt(t.count, t.need))
    titles.push({ id: t.id, title: t.title, at: earned[id], order })
  })
  titles.sort((a, b) => (a.at === b.at ? a.order - b.order : a.at < b.at ? -1 : 1))

  const levelMilestones = []
  for (let L = 2; L <= level; L++) levelMilestones.push({ id: `level:${L}`, kind: 'level', level: L, title: `Lv.${L}`, at: earned[`level:${L}`] })
  const milestones = [...levelMilestones, ...titles.map((t) => ({ id: `title:${t.id}`, kind: 'title', title: t.title, at: t.at, order: t.order }))]
    .sort((a, b) => (a.at === b.at ? (b.order ?? -1) - (a.order ?? -1) : a.at < b.at ? 1 : -1))
    .slice(0, MILESTONES_MAX)
    .map(({ order, ...m }) => m)

  const recent = [...(collected?.memories ?? [])]
    .filter((m) => Number.isFinite(m?.at) && m.at <= now + 5 * 60 * 1000 && typeof m.text === 'string' && m.text)
    .sort((a, b) => b.at - a.at)
    .slice(0, RECENT_MAX)
    .map((m) => ({ at: isoOf(m.at), from: m.from, text: m.text }))

  const lo = xpForLevel(level, config.levelStep), hi = xpForLevel(level + 1, config.levelStep)
  const growth = {
    level,
    title: titles.length ? titles[titles.length - 1].title : null,
    xp,
    nextLevelAt: hi,
    progress: Math.round(((xp - lo) / (hi - lo)) * 1000) / 1000,
    since: isoOf(firstAt),
    counts,
    titles: titles.map(({ order, ...t }) => t),
    recent,
    milestones,
  }
  const next = { version: LEDGER_VERSION, firstAt: isoOf(firstAt), counts, earned }
  const changed = JSON.stringify(next) !== JSON.stringify({ ...prev, version: LEDGER_VERSION })
  return { growth, ledger: next, changed }
}

/** 什么都读不到时的样子（也是出意外时的降级） */
export function emptyGrowth(reason = null) {
  const { growth } = computeGrowth({ firstAt: null, events: {}, memories: [] }, emptyLedger(), { now: 0 })
  return reason ? { ...growth, reason } : growth
}

// ───────────────────────── 读盘（带缓存） ─────────────────────────

function statOf(file) {
  try { const s = fs.statSync(file); return s.isFile() ? { mtimeMs: s.mtimeMs, size: s.size } : null } catch { return null }
}
function listDir(dir, filter) {
  if (!dir) return []
  try { return fs.readdirSync(dir).filter(filter).sort() } catch { return [] }
}
function readHead(file, maxBytes) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const buf = Buffer.alloc(maxBytes)
    const n = fs.readSync(fd, buf, 0, maxBytes, 0)
    return buf.subarray(0, n).toString('utf8')
  } catch { return null } finally { if (fd !== undefined) try { fs.closeSync(fd) } catch {} }
}
function readAll(file) {
  const lines = readTailLines(file, MAX_READ_BYTES)
  return lines ? lines.join('\n') : null
}

/**
 * 成长读取器：记着每个文件的解析结果（按 mtime + 大小），所有来源的签名和日期都没变时直接给上次的结果。
 * @param {{ dshHome: string, biliHome: string, fishHome: string, workDir?: () => string|null, whale?: ReturnType<import('./whale.js').makeWhale>, log?: (msg: string) => void }} options
 *   workDir：鱼的工作目录（debrief 文件在里面），每次调用时再取（bili-whale.config.json 可能改 home）
 */
export function makeGrowthReader({ dshHome, biliHome, fishHome, workDir = () => null, whale = null, log = () => {} }) {
  const fileCache = new Map() // 路径 → { sig, value }
  let last = null // { sig, day, growth }
  let lastWriteError = null
  const ledgerFile = path.join(fishHome, 'growth.json')
  const seenFile = path.join(fishHome, 'growth-seen.json')

  /** 读 + 解析一个文件，没变就用缓存；文件没有 → fallback */
  function parsed(file, parse, fallback) {
    const st = statOf(file)
    if (!st) { fileCache.delete(file); return { sig: `${file}:-`, value: fallback } }
    const sig = `${file}:${st.mtimeMs}:${st.size}`
    const hit = fileCache.get(file)
    if (hit && hit.sig === sig) return hit
    let value = fallback
    try { value = parse(file) } catch {}
    const entry = { sig, value }
    fileCache.set(file, entry)
    return entry
  }

  function collect() {
    const sigs = []
    const take = (file, parse, fallback) => { const r = parsed(file, parse, fallback); sigs.push(r.sig); return r.value }
    const events = { videos: [], shares: [], diaryDays: [], replies: [], draws: [], skills: [], tastes: [], interactions: [] }
    const memories = []

    // 日志：开头 64KB 找最早那条，全文找 BV
    const logFile = path.join(dshHome, 'whale-log.jsonl')
    const logInfo = take(logFile, (f) => {
      const head = parseWhaleLog(readHead(f, HEAD_BYTES)).firstAt
      const all = parseWhaleLog(readAll(f))
      const firsts = [head, all.firstAt].filter((v) => v !== null)
      return { firstAt: firsts.length ? Math.min(...firsts) : null, videos: all.videos }
    }, { firstAt: null, videos: [] })
    events.videos.push(...logInfo.videos)

    // 两本日记：日期都数；只有给老大看的那本摘回忆
    for (const [name, isPublic] of [['whale-diary.md', true], ['whale-diary-private.md', false]]) {
      const d = take(path.join(dshHome, name), (f) => {
        const text = readAll(f)
        const base = parseDiary(text)
        const mem = isPublic ? diaryEvents(text, { source: 'diary' }).map((e) => ({ at: e.at, from: 'diary', text: memoryText(e.detail) })).filter((m) => m.text) : []
        return { ...base, memories: mem }
      }, { days: [], videos: [], memories: [] })
      events.diaryDays.push(...d.days)
      events.videos.push(...d.videos)
      memories.push(...d.memories)
    }

    // bili-whale 1.x：长期记忆里看过的视频 + 新日记；以前数到过、那边已经清掉的从 growth-seen.json 补
    const diaries = whale?.diaryFiles() ?? null
    if (diaries) {
      const fresh = { videos: whale.events().filter((e) => e.bv).map((e) => ({ id: e.bv, at: e.at })), diaryDays: [] }
      for (const file of [diaries.public, diaries.private]) {
        const rows = take(file, (f) => parseLifeDiary(readAll(f)), [])
        fresh.diaryDays.push(...rows.map((r) => ({ id: dayKey(r.at), at: r.at })))
        if (file === diaries.public) memories.push(...rows.map((r) => ({ at: r.at, from: 'diary', text: memoryText(r.text) })).filter((m) => m.text))
      }
      const seen = parsed(seenFile, (f) => parseSeen(fs.readFileSync(f, 'utf8')), parseSeen('')).value
      const merged = { videos: new Map(seen.videos), diaryDays: new Map(seen.diaryDays) }
      let added = false
      for (const key of ['videos', 'diaryDays']) {
        for (const e of fresh[key]) if (!merged[key].has(e.id)) { merged[key].set(e.id, e.at); added = true }
        events[key].push(...[...merged[key]].map(([id, at]) => ({ id, at })))
      }
      if (added) {
        const plain = (map) => Object.fromEntries([...map].map(([id, at]) => [id, isoOf(at)]))
        writeJson(seenFile, { version: 1, videos: plain(merged.videos), diaryDays: plain(merged.diaryDays) })
      }
      sigs.push(`seen:${merged.videos.size}:${merged.diaryDays.size}`)
    }

    // debrief 文件：只看文件名和修改时间（不读内容）
    const work = (() => { try { return workDir() } catch { return null } })()
    for (const name of listDir(work, (n) => DEBRIEF_FILE.test(n))) {
      const st = statOf(path.join(work, name))
      if (!st) continue
      sigs.push(`${name}:${st.mtimeMs}`)
      events.videos.push({ id: DEBRIEF_FILE.exec(name)[1], at: st.mtimeMs })
    }

    // 聊天原文 + 归档（聊天原文-归档/年-月.md）
    const notebooks = path.join(biliHome, 'notebooks')
    const archive = path.join(notebooks, '聊天原文-归档')
    const chatFiles = [...listDir(archive, (n) => n.endsWith('.md')).map((n) => path.join(archive, n)), path.join(notebooks, '聊天原文.md')]
    const chatSeen = new Set() // 挪去归档的那一会儿同一块两边都有：计数和回忆都只算一次
    for (const file of chatFiles) {
      const replies = take(file, (f) => parseChatReplies(readAll(f)), [])
      events.replies.push(...replies)
      for (const r of replies) {
        if (chatSeen.has(r.id)) continue
        chatSeen.add(r.id)
        const text = memoryText(r.text)
        if (text) memories.push({ at: r.at, from: 'chat', text })
      }
    }

    const shareInfo = take(path.join(biliHome, 'quota.json'), (f) => parseShares(fs.readFileSync(f, 'utf8')), { shares: [], videos: [] })
    events.shares.push(...shareInfo.shares)
    events.videos.push(...shareInfo.videos)

    events.draws.push(...take(path.join(fishHome, 'draw.log'), (f) => parseDrawLog(readAll(f)), []))
    events.tastes.push(...take(path.join(fishHome, 'taste-log.jsonl'), (f) => parseTasteLog(readAll(f)), []))
    const plansDir = path.join(fishHome, 'plans')
    for (const name of listDir(plansDir, (n) => n.endsWith('.json'))) {
      events.skills.push(...take(path.join(plansDir, name), (f) => planSkills(JSON.parse(stripBom(fs.readFileSync(f, 'utf8')))), []))
    }
    // 房间互动（POST /desk-fish/interact 记的账本）：每天前几次计成长，每天一条汇总当回忆
    const interact = take(path.join(fishHome, INTERACT_LEDGER), (f) => parseInteractLedger(fs.readFileSync(f, 'utf8')), null)
    if (interact) {
      events.interactions.push(...creditedEvents(interact))
      memories.push(...interactMemories(interact))
    }
    sigs.push(`work:${work ?? '-'}`)
    return { collected: { firstAt: logInfo.firstAt, events, memories }, sig: sigs.join('|') }
  }

  function writeJson(file, value) {
    try {
      fs.mkdirSync(fishHome, { recursive: true })
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
      fs.renameSync(tmp, file)
      lastWriteError = null
    } catch (e) {
      const msg = String(e?.message ?? e)
      if (msg !== lastWriteError) { lastWriteError = msg; log(`成长账本写不进去（这次照算，下次再试）：${file}：${msg}`) }
    }
  }

  return {
    /** @returns {object} growth（不含 ok / at） */
    read(now = Date.now()) {
      const { collected, sig } = collect()
      const ledgerEntry = parsed(ledgerFile, (f) => parseLedger(fs.readFileSync(f, 'utf8')), emptyLedger())
      const fullSig = `${sig}|${ledgerEntry.sig}`
      const day = dayKey(now)
      if (last && last.sig === fullSig && last.day === day) return last.growth
      const { growth, ledger, changed } = computeGrowth(collected, ledgerEntry.value, { now })
      if (changed) writeJson(ledgerFile, ledger)
      // 写了账本，它的 mtime 变了：下次签名对不上会再算一遍（结果一样），之后就稳定了
      last = { sig: fullSig, day, growth }
      return growth
    },
    /** 测试用：清掉缓存 */
    reset() { fileCache.clear(); last = null },
  }
}
