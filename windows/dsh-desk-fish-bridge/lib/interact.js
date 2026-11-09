/**
 * dsh-desk-fish-bridge 的「房间互动」：POST /desk-fish/interact（2026-11-09，docs/room-interaction-plan.md「留痕」）。
 * 挂件把老大在房间里戳她、开关台灯、点手机 / 笔记本 / 窗户的次数攒着报上来（{ counts: { poke: 3, lamp: 1 } }，或单条 { kind, count }）。
 * 这里：
 *   - 记进 $DESK_FISH_HOME/interact.json（按天：{ days: { "2026-11-09": { poke: 12, lamp: 2 } } }，只留最近 INTERACT_KEEP_DAYS 天）
 *   - 成长：每天前 DAILY_CREDIT 次各计一点（lib/growth.js 的 interactions 计数，量级和回一句话相当），之后只有反应不涨
 *   - 记忆：每天汇总成一句（「今天老大戳了我 12 下，关了两次灯」）写进她的小本本 $BILI_AI_HOME/notebooks/房间互动.md（一天一段，当天的覆盖），
 *     recall.mjs 翻小本本能翻到；growth 的 recent 里也带这句。不是每戳一下一条。
 * 纯函数（parseInteractBody、recordInteractions、creditedEvents、summaryLine、renderNotebook）测试在 tests/bridge-interact.test.mjs。
 */
import fs from 'node:fs'
import path from 'node:path'

export const INTERACT_KINDS = Object.freeze(['poke', 'lamp', 'phone', 'laptop', 'window'])
/** 每天前这么多次互动计成长 */
export const DAILY_CREDIT = 10
/** 单次请求里一种互动最多报这么多下（防刷） */
export const COUNT_MAX = 200
export const INTERACT_KEEP_DAYS = 90
export const LEDGER_FILE = 'interact.json'
export const NOTEBOOK_FILE = '房间互动.md'
const DAY_MS = 24 * 60 * 60 * 1000

/** 本机日历的那一天：2026-11-09 */
export function dayKey(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** "2026-11-09" → 那天 0 点的毫秒（本机时区）；不像日期 → null */
export function dayStart(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key ?? ''))
  if (!m) return null
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return t.getFullYear() === Number(m[1]) && t.getMonth() === Number(m[2]) - 1 && t.getDate() === Number(m[3]) ? t.getTime() : null
}

/**
 * 请求体 → { counts }。认两种写法：{ counts: { poke: 3, lamp: 1 } } 和 { kind: 'poke', count: 3 }（count 省略 = 1）。
 * 不认识的种类、不是正整数的次数 → error（中文）。
 * @returns {{ counts: object, error: null } | { counts: null, error: string }}
 */
export function parseInteractBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { counts: null, error: '请求体要是对象' }
  const counts = {}
  const put = (kind, raw) => {
    if (!INTERACT_KINDS.includes(kind)) return `不认识的互动 ${JSON.stringify(kind)}（只能是 ${INTERACT_KINDS.join(' / ')}）`
    const n = raw === undefined ? 1 : Number(raw)
    if (!Number.isInteger(n) || n < 1) return `${kind} 的次数要是正整数`
    counts[kind] = (counts[kind] ?? 0) + Math.min(n, COUNT_MAX)
    return null
  }
  if (body.counts !== undefined) {
    if (!body.counts || typeof body.counts !== 'object' || Array.isArray(body.counts)) return { counts: null, error: 'counts 要是对象' }
    for (const [kind, n] of Object.entries(body.counts)) { const e = put(kind, n); if (e) return { counts: null, error: e } }
  }
  if (body.kind !== undefined) { const e = put(body.kind, body.count); if (e) return { counts: null, error: e } }
  if (!Object.keys(counts).length) return { counts: null, error: '一次互动都没有（要 counts 或 kind）' }
  return { counts, error: null }
}

export function emptyInteractLedger() { return { version: 1, days: {} } }
/** interact.json 文本 → 账本；坏了 / 没有 → 空的 */
export function parseInteractLedger(text) {
  const base = emptyInteractLedger()
  let o
  try { o = JSON.parse(String(text ?? '').replace(/^﻿/, '')) } catch { return base }
  if (!o || typeof o !== 'object' || !o.days || typeof o.days !== 'object') return base
  for (const [day, counts] of Object.entries(o.days)) {
    if (dayStart(day) === null || !counts || typeof counts !== 'object') continue
    const clean = {}
    for (const k of INTERACT_KINDS) { const n = Math.floor(Number(counts[k])); if (Number.isFinite(n) && n > 0) clean[k] = n }
    if (Object.keys(clean).length) base.days[day] = clean
  }
  return base
}
/** 把这一批记进账本（纯函数，返回新账本），顺手丢掉太久以前的天 */
export function recordInteractions(ledger, counts, now = Date.now()) {
  const next = parseInteractLedger(JSON.stringify(ledger ?? {}))
  const day = dayKey(now)
  const today = { ...(next.days[day] ?? {}) }
  for (const k of INTERACT_KINDS) if (counts?.[k] > 0) today[k] = (today[k] ?? 0) + Math.floor(counts[k])
  next.days[day] = today
  const cutoff = now - INTERACT_KEEP_DAYS * DAY_MS
  for (const d of Object.keys(next.days)) { const t = dayStart(d); if (t !== null && t < cutoff) delete next.days[d] }
  return next
}
export function dayTotal(counts) { return INTERACT_KINDS.reduce((s, k) => s + (Number(counts?.[k]) || 0), 0) }
/** 一天计多少成长：前 DAILY_CREDIT 次 */
export function dayCredited(counts) { return Math.min(DAILY_CREDIT, dayTotal(counts)) }
/** 账本 → growth 要的事件（每天计成长的那几次，一次一件；id 带日期，重算不重复） */
export function creditedEvents(ledger) {
  const out = []
  for (const [day, counts] of Object.entries(ledger?.days ?? {})) {
    const start = dayStart(day)
    if (start === null) continue
    const n = dayCredited(counts)
    for (let i = 1; i <= n; i++) out.push({ id: `${day}#${i}`, at: start + i * 60_000 })
  }
  return out
}

const CN_NUM = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十']
function times(n) { return n <= 10 ? CN_NUM[n] : String(n) }
/** 一天的汇总：「今天老大戳了我 12 下，关了两次灯，看了一次手机」；什么都没有 → null */
export function summaryLine(counts, { today = true } = {}) {
  const parts = []
  const who = today ? '今天老大' : '老大'
  if (counts?.poke > 0) parts.push(`戳了我 ${counts.poke} 下`)
  if (counts?.lamp > 0) parts.push(`按了${times(counts.lamp)}次台灯`)
  if (counts?.phone > 0) parts.push(`看了${times(counts.phone)}次我的手机`)
  if (counts?.laptop > 0) parts.push(`瞄了${times(counts.laptop)}次我的电脑屏幕`)
  if (counts?.window > 0) parts.push(`开关了${times(counts.window)}次窗外的雨声`)
  if (!parts.length) return null
  return `${who}${parts.join('，')}。`
}
/** 小本本全文：一天一段（## 日期 + 一句），新的在后，账本里有哪天写哪天 */
export function renderNotebook(ledger) {
  const days = Object.keys(ledger?.days ?? {}).filter((d) => dayStart(d) !== null).sort()
  const blocks = []
  for (const d of days) {
    const line = summaryLine(ledger.days[d], { today: false })
    if (line) blocks.push(`## ${d}\n${line.replace(/^老大/, `${d.slice(5).replace('-', '月')}日老大`)}`)
  }
  return `# 房间互动\n\n老大在桌面挂件的房间里和我玩的记录（挂件 → 桥插件自动写，一天一段；聊天时偶尔提一句就好，不用每次都说）。\n\n${blocks.join('\n\n')}${blocks.length ? '\n' : ''}`
}
/** 账本 → growth 的回忆（每天一条，最新的那天在前面；只给最近几天）。今天这条的时间就是现在（当天还没过完）。 */
export function interactMemories(ledger, max = 3, now = Date.now()) {
  const days = Object.keys(ledger?.days ?? {}).filter((d) => dayStart(d) !== null).sort().reverse().slice(0, max)
  return days.map((d) => ({ at: Math.min(dayStart(d) + DAY_MS - 60_000, now), from: 'room', text: summaryLine(ledger.days[d], { today: false }) })).filter((m) => m.text)
}

/**
 * 读写账本和小本本。fishHome：$DESK_FISH_HOME（interact.json）；biliHome：$BILI_AI_HOME（notebooks/房间互动.md）。
 */
export function makeInteractStore({ fishHome, biliHome, log = () => {} }) {
  const ledgerFile = path.join(fishHome, LEDGER_FILE)
  const notebook = path.join(biliHome, 'notebooks', NOTEBOOK_FILE)
  function read() {
    try { return parseInteractLedger(fs.readFileSync(ledgerFile, 'utf8')) } catch { return emptyInteractLedger() }
  }
  function write(ledger) {
    fs.mkdirSync(fishHome, { recursive: true })
    const tmp = `${ledgerFile}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2) + '\n')
    fs.renameSync(tmp, ledgerFile)
  }
  function writeNotebook(ledger) {
    try {
      fs.mkdirSync(path.dirname(notebook), { recursive: true })
      fs.writeFileSync(notebook, renderNotebook(ledger))
    } catch (e) { log(`房间互动的小本本写不进去：${notebook}：${e?.message ?? e}`) }
  }
  return {
    ledgerFile, notebook, read,
    /** 记一批；返回今天的 { day, counts, total, credited } */
    record(counts, now = Date.now()) {
      const ledger = recordInteractions(read(), counts, now)
      write(ledger)
      writeNotebook(ledger)
      const day = dayKey(now)
      const today = ledger.days[day] ?? {}
      return { day, counts: today, total: dayTotal(today), credited: dayCredited(today) }
    },
  }
}
