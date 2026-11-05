/**
 * dsh-desk-fish-bridge 的纯逻辑：状态推导、状态文件解析、聊天原文解析、方案列表、key 比较。
 * 不依赖 DSH，单元测试直接 import（tests/bridge-state.test.mjs、tests/bridge-chat.test.mjs）。
 * 读文件的几个函数遇到缺失/损坏一律返回 null 或跳过，不抛错 —— status 路由要永远 200。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

export const BUSY_MS = 10 * 60 * 1000
export const LOG_TAIL_BYTES = 64 * 1024
export const CHAT_TAIL_BYTES = 128 * 1024
export const CHAT_LIMIT_DEFAULT = 5
export const CHAT_LIMIT_MAX = 50

// /desk-fish/say 投进会话时加在老大原话前面。挂件看不到 B 站私信，只读 聊天原文.md 的「挂件」块，
// 所以要她把回复写进那里（Windows 上 ~ 她自己换成 %USERPROFILE%）。persona 片段见 docs/persona-chat-widget.md。
export const SAY_PREFIX = '（来自桌面挂件的话：这是老大直接对你说的。回复不要发 B 站私信，'
  + '把这次来回按小本本的格式追加到 ~/.bili-ai/notebooks/聊天原文.md，标题渠道写「挂件」，'
  + '老大原话就是下面这句，人家原话写你的回复；其余规矩照旧。）\n'

/**
 * 鱼现在在干嘛。
 * - lastLog.at 距 now 不到 10 分钟 → 'busy'；其中 kind 含 'night' 或 note 含 '看' → 'watching'
 * - 否则 now 落在 [night.startsAt, night.endsAt) 内 → 'awake'（含起点、不含终点）
 * - 否则 'sleep'
 */
export function deriveState({ lastLog = null, night = null, now = Date.now() } = {}) {
  const t = Number(now)
  if (lastLog && typeof lastLog.at === 'string') {
    const at = Date.parse(lastLog.at)
    if (Number.isFinite(at) && Math.abs(t - at) < BUSY_MS) {
      const kind = typeof lastLog.kind === 'string' ? lastLog.kind : ''
      const note = typeof lastLog.note === 'string' ? lastLog.note : ''
      return kind.includes('night') || note.includes('看') ? 'watching' : 'busy'
    }
  }
  if (night && Number.isFinite(night.startsAt) && Number.isFinite(night.endsAt)
      && t >= night.startsAt && t < night.endsAt) return 'awake'
  return 'sleep'
}

/** whale-log.jsonl 的一行 → { at, kind, note }；不是合法记录返回 null */
export function parseLogLine(line) {
  const s = String(line ?? '').trim()
  if (!s) return null
  let o
  try { o = JSON.parse(s) } catch { return null }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  if (typeof o.at !== 'string' || !Number.isFinite(Date.parse(o.at))) return null
  return {
    at: o.at,
    kind: typeof o.kind === 'string' ? o.kind : null,
    note: typeof o.note === 'string' ? o.note : null,
  }
}

/**
 * 只读文件末尾 maxBytes（默认 64KB），从后往前找第一条合法记录。
 * 最后一行写到一半（追加中）就退回上一行；整段都坏或文件不存在 → null。
 */
export function readLastLogLine(file, { maxBytes = LOG_TAIL_BYTES } = {}) {
  const lines = readTailLines(file, maxBytes)
  if (!lines) return null
  for (let i = lines.length - 1; i >= 0; i--) {
    const rec = parseLogLine(lines[i])
    if (rec) return rec
  }
  return null
}

/**
 * 读文件末尾 maxBytes 并按行切开；从文件中间截的就丢掉不完整的第一行。
 * 文件不存在/读不了 → null；空文件 → []。
 */
function readTailLines(file, maxBytes) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const size = fs.fstatSync(fd).size
    if (!size) return []
    const start = Math.max(0, size - maxBytes)
    const buf = Buffer.alloc(size - start)
    let off = 0
    while (off < buf.length) {
      const n = fs.readSync(fd, buf, off, buf.length - off, start + off)
      if (!n) break
      off += n
    }
    const lines = buf.subarray(0, off).toString('utf8').split(/\r?\n/)
    if (start > 0) lines.shift() // 从文件中间截的，第一行不完整
    return lines
  } catch {
    return null
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd) } catch {}
  }
}

/** 鱼的小本本目录：$BILI_AI_HOME，默认 ~/.bili-ai */
export function defaultBiliHome() {
  return process.env.BILI_AI_HOME || path.join(os.homedir(), '.bili-ai')
}

/** limit 规整到 1–50 的整数；不是数（或空）给默认 5，超出范围就夹到边上 */
export function clampChatLimit(v) {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return CHAT_LIMIT_DEFAULT
  const n = Math.floor(Number(v))
  if (!Number.isFinite(n)) return CHAT_LIMIT_DEFAULT
  return Math.min(CHAT_LIMIT_MAX, Math.max(1, n))
}

// ### 2026-11-02 14:50 / 14:56 · 评论（BV1R6pE6TE4j）  —— 第二个时间、括号里的 BV 都可省；秒可有可无
const CHAT_HEAD = /^###\s+(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*\/\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*·\s*(.+?)\s*$/
const CHAT_BV = /^(.*?)\s*[（(]\s*(BV[0-9A-Za-z]+)\s*[）)]\s*$/
const CHAT_OWNER = /^老大原话[：:]\s?(.*)$/
const CHAT_FISH = /^人家原话[：:]\s?(.*)$/

/** 标题里的日期时间按本机时区解释 → ISO；日期不存在（如 11-31）→ null */
function localIso(y, mo, d, h, mi, se) {
  const dt = new Date(y, mo - 1, d, h, mi, se)
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d
      || dt.getHours() !== h || dt.getMinutes() !== mi) return null
  return dt.toISOString()
}

/**
 * 聊天原文.md 文本 → 最近 limit 次来回，最新在前：
 *   [{ at, channel, bv, owner, fish }]
 * - 块从 `### 日期 时间[ / 时间] · 渠道[（BV号）]` 开始，到下一个 `### ` 为止；at 取第一个时间（本机时区）。
 * - channel 是 `·` 后面、BV 括号前面的原文（私信、评论、挂件、回复……）；没有 BV 括号 bv 为 null。
 * - 块里认 `老大原话：`、`人家原话：` 两行，其它行（发送状态、后续复核……）忽略；缺哪行哪个就是 ''。
 * - 标题解析不了、日期不存在、两行原话都没有的块跳过，不抛错。
 * - 文件是按时间往下追加的，所以"最新"按文件顺序算：取最后 limit 块再倒过来，不按 at 重排。
 */
export function parseChatNotebook(text, { limit = CHAT_LIMIT_DEFAULT } = {}) {
  if (typeof text !== 'string' || !text) return []
  const n = clampChatLimit(limit)
  const blocks = []
  let cur = null
  const flush = () => {
    if (cur && cur.at && (cur.owner || cur.fish)) blocks.push(cur)
    cur = null
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('###')) {
      flush()
      const m = CHAT_HEAD.exec(line)
      if (!m) { cur = { at: null }; continue } // 坏标题：一直跳到下一个 ###
      const [, y, mo, d, h, mi, se, rest] = m
      const at = localIso(+y, +mo, +d, +h, +mi, se ? +se : 0)
      const bvm = CHAT_BV.exec(rest)
      cur = {
        at,
        channel: bvm && bvm[1] ? bvm[1] : rest,
        bv: bvm && bvm[1] ? bvm[2] : null,
        owner: '',
        fish: '',
      }
      continue
    }
    if (!cur || !cur.at) continue
    let m
    if (!cur.owner && (m = CHAT_OWNER.exec(line))) cur.owner = m[1].trim()
    else if (!cur.fish && (m = CHAT_FISH.exec(line))) cur.fish = m[1].trim()
  }
  flush()
  return blocks.slice(-n).reverse()
}

/** 读 $biliHome/notebooks/聊天原文.md 末尾 128KB 并解析；文件缺失/读不了 → [] */
export function readChat({ biliHome = defaultBiliHome(), limit = CHAT_LIMIT_DEFAULT, maxBytes = CHAT_TAIL_BYTES } = {}) {
  const lines = readTailLines(path.join(biliHome, 'notebooks', '聊天原文.md'), maxBytes)
  return lines ? parseChatNotebook(lines.join('\n'), { limit }) : []
}

/** $biliHome/dm-await-state.json 的 lastIncoming（秒）→ ISO；缺失/损坏/不是正数 → null */
export function readLastIncoming(biliHome = defaultBiliHome()) {
  const o = parseObject(readTextSafe(path.join(biliHome, 'dm-await-state.json')))
  const v = o ? o.lastIncoming : null
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null
  const ms = v > 1e12 ? v : v * 1000 // 万一哪天写成了毫秒
  const d = new Date(ms)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

function parseObject(text) {
  if (typeof text !== 'string' || !text.trim()) return null
  try {
    const o = JSON.parse(text)
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null
  } catch { return null }
}

const finiteOrNull = (v) => (Number.isFinite(v) ? v : null)
const strOrNull = (v) => (typeof v === 'string' && v ? v : null)

/**
 * whale-night.json 文本 → { window, nextWakeText, wakesToday, startsAt, endsAt }；损坏 → null。
 * nextWakeText 取 atText；这一觉已经 fired 就不算"下一次"，给 null。
 */
export function parseNight(text) {
  const o = parseObject(text)
  if (!o) return null
  return {
    window: strOrNull(o.window),
    nextWakeText: o.fired === true ? null : strOrNull(o.atText),
    wakesToday: finiteOrNull(o.wakes),
    startsAt: finiteOrNull(o.startsAt),
    endsAt: finiteOrNull(o.endsAt),
  }
}

/** whale-session.json 文本 → 鱼的会话 id；没有/损坏 → null */
export function parseSession(text) {
  const o = parseObject(text)
  return o ? strOrNull(o.id) : null
}

/**
 * ~/.desk-fish/plans/*.json → 方案数组（全字段），排除 dropped，按 created_at 倒序。
 * 目录不存在 → []；单个文件损坏或没有 id → 跳过。
 */
export function listPlans(dir) {
  let names
  try { names = fs.readdirSync(dir) } catch { return [] }
  const plans = []
  for (const f of names) {
    if (!f.endsWith('.json')) continue
    const p = parseObject(readTextSafe(path.join(dir, f)))
    if (!p || typeof p.id !== 'string' || !p.id) continue
    if (p.status === 'dropped') continue
    plans.push(p)
  }
  return plans.sort((a, b) => {
    const x = typeof a.created_at === 'string' ? a.created_at : ''
    const y = typeof b.created_at === 'string' ? b.created_at : ''
    return x === y ? 0 : x < y ? 1 : -1
  })
}

/** status 里用的方案摘要 */
export function summarizePlan(p) {
  return {
    id: p.id,
    status: p.status ?? null,
    created_at: p.created_at ?? null,
    brief: p.brief ?? '',
    projects: (Array.isArray(p.projects) ? p.projects : []).map((x) => ({
      name: x?.name ?? '',
      kind: x?.kind ?? 'other',
      recommend: x?.recommend === true,
    })),
  }
}

/** 两边都去首尾空白再比；任一边为空算不匹配。比哈希，长度不同也不提前退出。 */
export function keyMatches(expected, provided) {
  if (Array.isArray(provided)) provided = provided[0]
  const a = typeof expected === 'string' ? expected.trim() : ''
  const b = typeof provided === 'string' ? provided.trim() : ''
  if (!a || !b) return false
  const ha = crypto.createHash('sha256').update(a).digest()
  const hb = crypto.createHash('sha256').update(b).digest()
  return crypto.timingSafeEqual(ha, hb)
}

export function readTextSafe(file) {
  try { return fs.readFileSync(file, 'utf8') } catch { return null }
}
