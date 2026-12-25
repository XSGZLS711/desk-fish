/**
 * dsh-desk-fish-bridge 的「她的生活」：GET /desk-fish/life 返回的作息（clock）、在做什么（activity）、天气（weather）。
 * 纯函数 + 读文件（缺失/损坏一律降级，不抛错，life 路由要永远 200）+ 天气拉取（fetch 可注入，测试不联网）。
 * 测试：tests/bridge-life.test.mjs。数据格式和每个字段从哪来见 docs/bridge-api.md「GET /desk-fish/life」。
 *
 * - clock：$DSH_HOME/bili-whale.config.json 的 night.windows（生物钟的醒来窗口，dsh-bili-whale 按它叫醒她）。
 *   最早窗口的开始 = 起床，最晚窗口的结束 = 睡觉；中间按第一个窗口结束（最晚 12:00）和 18:00 切成 morning / day / evening。
 *   读不到就用 DEFAULT_WINDOWS（和 2026-11 Windows 上的配置一样：8:00 起、23:00 睡），source 标 'default'。
 * - activity：几个来源各出"事件"，取最新的一条（latestActivity）：
 *   whale-log.jsonl 最后一条（每次醒来收工写的摘要）、聊天原文.md 的块（她回了谁）、两本日记里带时间的段落、
 *   dynamic-log.json（发过的动态）、whale-diary.md 的修改时间（刚在写日记）、whale-work 里 debrief 落下的
 *   deep-/screen-/frames-/watch-BV*.txt（正在看哪条视频）；bili-whale 1.x 不写日志，改看它的长期记忆（lib/whale.js）。
 *   最新一条超过 20 分钟就算「发呆」。
 * - weather：$DESK_FISH_HOME/weather.json 里写城市或经纬度，调 Open-Meteo（免费、不要 key）；没配置/拉不到 → 'unknown'。
 */
import fs from 'node:fs'
import path from 'node:path'
import { readTailLines, readLastLogLine, readTextSafe } from './state.js'

// ───────────────────────── 作息 ─────────────────────────

export const PHASES = Object.freeze(['sleep', 'morning', 'day', 'evening'])
/** 找不到生物钟配置时的固定作息（分钟数）：和 2026-11 Windows 上 bili-whale.config.json 的 night.windows 一样。 */
export const DEFAULT_WINDOWS = Object.freeze([
  Object.freeze({ start: 8 * 60, end: 12 * 60 }),
  Object.freeze({ start: 13 * 60 + 30, end: 17 * 60 }),
  Object.freeze({ start: 18 * 60, end: 20 * 60 }),
  Object.freeze({ start: 21 * 60, end: 23 * 60 }),
])
/** 早上最晚到 12:00（第一个醒来窗口更早结束就到它结束）；18:00 起算晚上。 */
export const MORNING_LATEST = 12 * 60
export const EVENING_FROM = 18 * 60

/** 'H:MM' → 当天第几分钟（0:00–24:00）；不合法 → null */
export function parseClockText(text) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(text ?? ''))
  if (!m) return null
  const h = Number(m[1]), mi = Number(m[2])
  if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return null
  return h * 60 + mi
}

/** 分钟数 → 'H:MM' */
export function minutesText(minutes) {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}

function stripBom(text) { return typeof text === 'string' ? text.replace(/^﻿/, '') : text }

/**
 * bili-whale.config.json 文本 → { windows: [{ start, end }]（分钟，按开始排序）, source: 'config' }；
 * 没有 night.windows、全都不合法、文件损坏 → null。end 不大于 start 的窗口（跨午夜）跳过。Windows 记事本存的 BOM 去掉。
 */
export function parseSchedule(configText) {
  let cfg
  try { cfg = JSON.parse(stripBom(configText)) } catch { return null }
  const list = cfg?.night?.windows
  if (!Array.isArray(list)) return null
  const windows = []
  for (const w of list) {
    const start = parseClockText(w?.start)
    const end = parseClockText(w?.end)
    if (start === null || end === null || end <= start) continue
    windows.push({ start, end })
  }
  if (!windows.length) return null
  windows.sort((a, b) => a.start - b.start)
  return { windows, source: 'config' }
}

function localAt(d, dayOffset, minutes) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, Math.floor(minutes / 60), minutes % 60)
}

/**
 * 现在是作息里的哪一段（按本机时区）：
 *   [起床, 早上结束) morning → [早上结束, 18:00) day → [18:00, 睡觉) evening → 其余 sleep。
 * wakeAt / bedAt 是这一段醒着时间的起床和睡觉时刻（ISO）；已经过了睡觉时间就给明天的。
 * @returns {{ phase: string, wakeAt: string, bedAt: string, wakeText: string, bedText: string, source: 'config'|'default' }}
 */
export function lifeClock({ schedule = null, now = Date.now() } = {}) {
  const fromConfig = Array.isArray(schedule?.windows) && schedule.windows.length > 0
  const windows = fromConfig ? schedule.windows : DEFAULT_WINDOWS
  const wake = windows[0].start
  const bed = Math.max(...windows.map((w) => w.end))
  const morningEnd = Math.max(wake, Math.min(windows[0].end, MORNING_LATEST))
  const eveningFrom = Math.max(morningEnd, Math.min(EVENING_FROM, bed))
  const d = new Date(now)
  const minute = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60
  let phase = 'sleep'
  if (minute >= wake && minute < bed) phase = minute < morningEnd ? 'morning' : minute < eveningFrom ? 'day' : 'evening'
  const dayOffset = minute >= bed ? 1 : 0
  return {
    phase,
    wakeAt: localAt(d, dayOffset, wake).toISOString(),
    bedAt: localAt(d, dayOffset, bed).toISOString(),
    wakeText: minutesText(wake),
    bedText: minutesText(bed),
    source: fromConfig ? 'config' : 'default',
  }
}

// ───────────────────────── 在做什么 ─────────────────────────

/** 发动态、回评论、看视频、写日记、发呆。 */
export const ACTIVITY_KINDS = Object.freeze(['post', 'reply', 'watch', 'diary', 'idle'])
export const ACTIVITY_LABELS = Object.freeze({ post: '发动态', reply: '回评论', watch: '看视频', diary: '写日记', idle: '发呆' })
/** 最新一件事超过这么久就算在发呆（两次醒来之间她什么也不干）。 */
export const ACTIVITY_FRESH_MS = 20 * 60 * 1000
/** 比现在还晚这么多的事件当成解析错了（时钟差几分钟可以容忍）。 */
export const FUTURE_SLACK_MS = 5 * 60 * 1000
const DETAIL_MAX = 40

// 先看原文的两条：「只写日记」、明说没看（掷到不看 / 不看不发 / 只能歇）
const RAW_RULES = [
  ['diary', /只(?:写|补)日记/],
  ['idle', /掷到了?不(?:想)?看|不看不发|只能歇|发呆|这一?觉.{0,6}(?:歇|不看)/],
]
// 再把"没做"的说法抹掉（不看、没分享、没叼、不硬看……），按 post > reply > watch > diary > idle 找第一个命中的
const NEGATED = /(?:不|没有?|未)(?:硬|再|去|急着)?(?:看|发|分享|推送?|叼|评|刷|逛)/g
const RULES = [
  ['post', /(?:公开日记|动态)(?:已经?发|发了|发出|发好)|发(?:了|出)?(?:一条)?(?:公开日记|动态)/],
  ['reply', /分享(?![仍还被没也审卡])|自评|叼给|留了?一?条?(?:自己的)?评论|回(?:了)?(?:评论|私信|复|消息|老大)|私信(?:给|了|发)|来信已回/],
  ['watch', /看|逛|刷|搜|翻(?!译)|debrief/],
  ['diary', /日记|小本本|本子/],
  ['idle', /歇|休息|睡|躺/],
]

/** 一段原文（日志 note、日记段落）→ 她在做什么；看不出来 → null。纯函数。 */
export function classifyText(text) {
  const raw = String(text ?? '')
  for (const [kind, re] of RAW_RULES) if (re.test(raw)) return kind
  const s = raw.replace(NEGATED, '×')
  for (const [kind, re] of RULES) if (re.test(s)) return kind
  return null
}

/** 去掉开头的时间（"11-05 10:00 "、"11:33；"），截到 40 字 */
function detailOf(text) {
  const s = String(text ?? '').trim().replace(/^(?:\d{1,2}-\d{1,2}\s+)?\d{1,2}:\d{2}\s*[；;：:，,。]?\s*/, '')
  const chars = Array.from(s)
  return chars.length > DETAIL_MAX ? chars.slice(0, DETAIL_MAX).join('') + '…' : s || null
}

/** whale-log.jsonl 的一条（readLastLogLine 的结果）→ 事件。kind 里带 skip / blocked 的醒来就是没干活。 */
export function logEvent(rec) {
  if (!rec || typeof rec.at !== 'string') return null
  const at = Date.parse(rec.at)
  if (!Number.isFinite(at)) return null
  const k = typeof rec.kind === 'string' ? rec.kind : ''
  const kind = /skip|blocked/.test(k) ? 'idle' : classifyText(rec.note) ?? 'idle'
  return { kind, at, detail: detailOf(rec.note), source: 'log' }
}

// ### 2026-11-02 14:50 / 14:56 · 评论（BV1R6pE6TE4j）：有第二个时间就是她回的时刻
const CHAT_HEAD = /^###\s+(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*\/\s*(\d{1,2}):(\d{2})(?::\d{2})?)?\s*·\s*(.+?)\s*$/
const CHAT_FISH = /^人家原话[：:]\s?\S/
const CHAT_BV = /\s*[（(]\s*BV[0-9A-Za-z]+\s*[）)]\s*$/

/**
 * 聊天原文.md 文本 → 她回话的事件（kind 'reply'）：只算有「人家原话」的块；时间取标题里的第二个时间（她回的时刻），
 * 没有就取第一个；第二个比第一个早算第二天。detail 只有渠道（回私信 / 回评论 / 回挂件），不带原话。
 */
export function chatEvents(text) {
  if (typeof text !== 'string' || !text) return []
  const out = []
  let cur = null
  const flush = () => { if (cur?.replied) out.push({ kind: 'reply', at: cur.at, detail: cur.detail, source: 'chat' }); cur = null }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('###')) {
      flush()
      const m = CHAT_HEAD.exec(line)
      if (!m) continue
      const [, y, mo, d, h1, m1, h2, m2, rest] = m
      const first = new Date(+y, +mo - 1, +d, +h1, +m1)
      let at = first.getTime()
      if (h2 !== undefined) {
        const second = new Date(+y, +mo - 1, +d, +h2, +m2)
        if (second < first) second.setDate(second.getDate() + 1)
        at = second.getTime()
      }
      if (!Number.isFinite(at) || first.getMonth() !== +mo - 1 || first.getDate() !== +d) continue
      const channel = rest.replace(CHAT_BV, '').trim() || '私信'
      cur = { at, detail: channel.startsWith('回') ? channel : `回${channel}`, replied: false }
      continue
    }
    if (cur && CHAT_FISH.test(line)) cur.replied = true
  }
  flush()
  return out
}

const DIARY_DATE = /^##\s+.*?(\d{4})-(\d{1,2})-(\d{1,2})/
const DIARY_HEAD_TIME = /[（(](\d{1,2}):(\d{2})[）)]/
const DIARY_LINE_TIME = /^(\d{1,2}):(\d{2})\s*\S/

/**
 * 日记文本（whale-diary.md 或 whale-diary-private.md）→ 带时间的段落事件。
 * 日期取最近的 `## …YYYY-MM-DD…` 标题；时间取标题里的（HH:MM）或段落开头的 HH:MM。
 * kind 按段落原文 classifyText（看不出来算 'diary'）；没有日期上下文的段落跳过。
 */
export function diaryEvents(text, { source = 'diary' } = {}) {
  if (typeof text !== 'string' || !text) return []
  const out = []
  let date = null
  let pending = null // 标题带时间：等下一段原文
  const push = (h, mi, body) => {
    if (!date || +h > 23 || +mi > 59) return
    const at = new Date(date[0], date[1] - 1, date[2], +h, +mi).getTime()
    out.push({ kind: classifyText(body) ?? 'diary', at, detail: detailOf(body), source })
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      const d = DIARY_DATE.exec(line)
      if (d) date = [+d[1], +d[2], +d[3]]
      const t = d ? DIARY_HEAD_TIME.exec(line) : null
      pending = t ? [t[1], t[2]] : null
      continue
    }
    if (line.startsWith('|')) continue // 「看过」表格
    const lt = DIARY_LINE_TIME.exec(line)
    if (lt) { push(lt[1], lt[2], line); pending = null; continue }
    if (pending) { push(pending[0], pending[1], line); pending = null }
  }
  return out
}

/** dynamic-log.json 文本 → 发动态事件（entries[].at、preview） */
export function dynamicEvents(text) {
  let o
  try { o = JSON.parse(stripBom(text)) } catch { return [] }
  const entries = Array.isArray(o?.entries) ? o.entries : []
  const out = []
  for (const e of entries) {
    const at = typeof e?.at === 'string' ? Date.parse(e.at) : NaN
    if (Number.isFinite(at)) out.push({ kind: 'post', at, detail: detailOf(e.preview) ?? '发了一条动态', source: 'dynamic' })
  }
  return out
}

/** debrief 落在 whale-work 里的文件名：deep-BV….txt、screen2-BV….txt、frames-BV….txt、watch-BV….txt */
export const DEBRIEF_FILE = /^(?:deep|screen|frames|watch)\d*-(BV[0-9A-Za-z]+)\.txt$/

/**
 * whale-work 目录 → 最新那个 debrief 文件的「看视频」事件（按修改时间）；目录不存在/没有 → null。
 * @param {Array<{ name: string, mtimeMs: number }>} files 目录里的文件（测试直接传）
 */
export function debriefEvent(files) {
  let best = null
  for (const f of files ?? []) {
    const m = DEBRIEF_FILE.exec(f?.name ?? '')
    if (!m || !Number.isFinite(f.mtimeMs)) continue
    if (!best || f.mtimeMs > best.at) best = { kind: 'watch', at: f.mtimeMs, detail: `看 ${m[1]}`, source: 'whale-work' }
  }
  return best
}

/**
 * 一堆事件 → 她现在在做什么：最新一条（时间相同取后来的）；超过 freshMs 就是发呆（since 是最后那件事的时间）。
 * 比 now 晚 5 分钟以上的事件丢掉；什么都没有 → { kind: 'idle', since: null }。
 * @returns {{ kind: string, since: string|null, detail: string|null, source: string|null }}
 */
export function latestActivity(events, { now = Date.now(), freshMs = ACTIVITY_FRESH_MS } = {}) {
  let newest = null
  for (const e of events ?? []) {
    if (!e || !ACTIVITY_KINDS.includes(e.kind) || !Number.isFinite(e.at) || e.at > now + FUTURE_SLACK_MS) continue
    if (!newest || e.at >= newest.at) newest = e
  }
  if (!newest) return { kind: 'idle', since: null, detail: null, source: null }
  const since = new Date(newest.at).toISOString()
  if (now - newest.at > freshMs) {
    return { kind: 'idle', since, detail: newest.kind === 'idle' ? newest.detail ?? null : `上一件：${ACTIVITY_LABELS[newest.kind]}`, source: newest.source ?? null }
  }
  return { kind: newest.kind, since, detail: newest.detail ?? null, source: newest.source ?? null }
}

function mtimeOf(file) {
  try { return fs.statSync(file).mtimeMs } catch { return null }
}

function listDir(dir) {
  if (!dir) return []
  let names
  try { names = fs.readdirSync(dir) } catch { return [] }
  const out = []
  for (const name of names) {
    if (!DEBRIEF_FILE.test(name)) continue
    const mtimeMs = mtimeOf(path.join(dir, name))
    if (mtimeMs !== null) out.push({ name, mtimeMs })
  }
  return out
}

const TAIL_BYTES = 64 * 1024
const tailText = (file) => { const lines = readTailLines(file, TAIL_BYTES); return lines ? lines.join('\n') : null }

/** 从磁盘收集全部事件。每个来源读不到就跳过。whaleEvents：bili-whale 1.x 长期记忆里的事（whale.js 的 events()），0.x 是空的。 */
export function readActivityEvents({ dshHome, biliHome, workDir = null, whaleEvents = [] }) {
  const events = []
  const add = (e) => { if (Array.isArray(e)) events.push(...e); else if (e) events.push(e) }
  add(logEvent(readLastLogLine(path.join(dshHome, 'whale-log.jsonl'))))
  add(chatEvents(tailText(path.join(biliHome, 'notebooks', '聊天原文.md'))))
  for (const [name, source] of [['whale-diary.md', 'diary'], ['whale-diary-private.md', 'diary-private']]) {
    add(diaryEvents(tailText(path.join(dshHome, name)), { source }))
  }
  const diaryMtime = mtimeOf(path.join(dshHome, 'whale-diary.md'))
  if (diaryMtime !== null) add({ kind: 'diary', at: diaryMtime, detail: '写日记', source: 'diary-file' })
  add(dynamicEvents(readTextSafe(path.join(biliHome, 'dynamic-log.json'))))
  add(debriefEvent(listDir(workDir)))
  add(whaleEvents.map(({ kind, at, detail }) => ({ kind, at, detail, source: 'whale-life' })))
  return events
}

// ───────────────────────── 天气 ─────────────────────────

export const WEATHER_KINDS = Object.freeze(['rain', 'clear', 'cloudy', 'unknown'])
export const WEATHER_REFRESH_MS = 30 * 60 * 1000
/** 拉不到新的时，上一次的结果最多再用这么久。 */
export const WEATHER_STALE_MS = 3 * 60 * 60 * 1000
export const WEATHER_TIMEOUT_MS = 8000
/** 拉失败后隔多久再试。 */
export const WEATHER_RETRY_MS = 5 * 60 * 1000
export const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search'
export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'

/**
 * WMO 天气代码（Open-Meteo 的 weather_code）→ 'clear' | 'cloudy' | 'rain' | 'unknown'。
 * 0–1 晴；2–3、雾（45/48）多云；毛毛雨、雨、雪、阵雨、雷暴都算 'rain'（窗外有东西往下掉）。
 */
export function weatherKind(code) {
  if (code === null || code === undefined || code === '') return 'unknown' // Number(null) 是 0，别当成晴
  const c = Number(code)
  if (!Number.isInteger(c) || c < 0) return 'unknown'
  if (c <= 1) return 'clear'
  if (c <= 3 || c === 45 || c === 48) return 'cloudy'
  if ((c >= 51 && c <= 67) || (c >= 71 && c <= 77) || (c >= 80 && c <= 86) || (c >= 95 && c <= 99)) return 'rain'
  return 'unknown'
}

/**
 * weather.json 文本 → { city, latitude, longitude, refreshMs }；要么有 city（字符串），要么有 latitude + longitude（数字）。
 * refreshMinutes 可选（默认 30，最少 10）。没有/损坏/都没填 → null。
 */
export function parseWeatherConfig(text) {
  let o
  try { o = JSON.parse(stripBom(text)) } catch { return null }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const city = typeof o.city === 'string' && o.city.trim() ? o.city.trim() : null
  const lat = Number(o.latitude), lon = Number(o.longitude)
  const hasCoords = o.latitude != null && o.longitude != null && Number.isFinite(lat) && Number.isFinite(lon)
    && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
  if (!city && !hasCoords) return null
  const minutes = Number(o.refreshMinutes)
  return {
    city,
    latitude: hasCoords ? lat : null,
    longitude: hasCoords ? lon : null,
    refreshMs: Number.isFinite(minutes) && minutes > 0 ? Math.max(10, minutes) * 60 * 1000 : WEATHER_REFRESH_MS,
  }
}

async function getJson(fetchImpl, url, timeoutMs) {
  const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal })
  if (!res?.ok) throw new Error(`HTTP ${res?.status ?? '?'}`)
  return res.json()
}

/**
 * 天气缓存：current() 立刻返回手里的结果（不等网络），到点了顺手在后台拉一次新的。
 * 配置文件每次都重新读，改城市不用重启 DSH。
 * @param {{ configFile: string, fetchImpl?: Function, clock?: () => number, log?: (msg: string) => void, timeoutMs?: number }} options
 */
export function makeWeather({ configFile, fetchImpl = globalThis.fetch, clock = Date.now, log = () => {}, timeoutMs = WEATHER_TIMEOUT_MS }) {
  let value = null // 上一次拉成功的 { kind, code, updatedAt, city }
  let coords = null // { key, latitude, longitude, name }
  let inflight = null
  let nextDue = -Infinity // 下一次该拉的时间：成功后 refreshMs，失败后 5 分钟
  let lastError = null
  let lastLogged = null
  const note = (msg) => { if (msg !== lastLogged) { lastLogged = msg; log(msg) } }

  async function locate(cfg) {
    if (cfg.latitude != null) return { latitude: cfg.latitude, longitude: cfg.longitude, name: cfg.city }
    if (coords?.key === cfg.city) return coords
    const url = `${GEOCODE_URL}?name=${encodeURIComponent(cfg.city)}&count=1&language=zh&format=json`
    const hit = (await getJson(fetchImpl, url, timeoutMs))?.results?.[0]
    if (!Number.isFinite(hit?.latitude) || !Number.isFinite(hit?.longitude)) throw new Error(`找不到城市「${cfg.city}」（换成英文名或直接填经纬度）`)
    coords = { key: cfg.city, latitude: hit.latitude, longitude: hit.longitude, name: cfg.city }
    return coords
  }

  async function refresh() {
    const cfg = parseWeatherConfig(readTextSafe(configFile))
    const startedAt = clock()
    nextDue = startedAt + WEATHER_RETRY_MS
    if (!cfg) { lastError = null; return }
    if (typeof fetchImpl !== 'function') { lastError = '这个环境没有 fetch'; note(`天气：${lastError}`); return }
    try {
      const where = await locate(cfg)
      const url = `${FORECAST_URL}?latitude=${where.latitude}&longitude=${where.longitude}&current=weather_code&timezone=auto`
      const code = (await getJson(fetchImpl, url, timeoutMs))?.current?.weather_code
      const kind = weatherKind(code)
      if (kind === 'unknown') throw new Error(`天气接口没给能认的 weather_code：${JSON.stringify(code ?? null)}`)
      value = { kind, code: Number(code), updatedAt: new Date(clock()).toISOString(), city: cfg.city ?? `${where.latitude},${where.longitude}` }
      lastError = null
      nextDue = startedAt + cfg.refreshMs
      note(`天气：${value.city} ${kind}（weather_code ${value.code}）`)
    } catch (e) {
      lastError = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? `天气接口 ${timeoutMs / 1000} 秒没回` : String(e?.message ?? e)
      note(`天气拉取失败：${lastError}`)
    }
  }

  function kick(now) {
    if (inflight || now < nextDue) return
    inflight = refresh().finally(() => { inflight = null })
  }

  return {
    /** @returns {{ kind: string, updatedAt: string|null, city: string|null, reason?: string }} */
    current(now = clock()) {
      const cfg = parseWeatherConfig(readTextSafe(configFile))
      if (!cfg) return { kind: 'unknown', updatedAt: null, city: null, reason: '没配置城市（weather.json）' }
      kick(now)
      const city = cfg.city ?? `${cfg.latitude},${cfg.longitude}`
      if (value && value.city === city && now - Date.parse(value.updatedAt) <= WEATHER_STALE_MS) {
        return { kind: value.kind, updatedAt: value.updatedAt, city }
      }
      return { kind: 'unknown', updatedAt: value?.city === city ? value.updatedAt : null, city, reason: lastError ?? '还没拉到' }
    },
    /** 测试用：等后台那次拉取结束 */
    settled() { return inflight ?? Promise.resolve() },
  }
}

// ───────────────────────── 汇总 ─────────────────────────

/**
 * /desk-fish/life 的正文（不含 ok/at）。weather 是 makeWeather().current() 的结果，不传就是 unknown。
 * @returns {{ clock: object, activity: object, weather: object }}
 */
export function readLife({ dshHome, biliHome, workDir = null, whaleEvents = [], weather = null, now = Date.now() }) {
  const schedule = parseSchedule(readTextSafe(path.join(dshHome, 'bili-whale.config.json')))
  return {
    clock: lifeClock({ schedule, now }),
    activity: latestActivity(readActivityEvents({ dshHome, biliHome, workDir, whaleEvents }), { now }),
    weather: weather ?? { kind: 'unknown', updatedAt: null, city: null, reason: '没配置城市（weather.json）' },
  }
}
