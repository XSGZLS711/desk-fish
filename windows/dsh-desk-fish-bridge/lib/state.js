/**
 * dsh-desk-fish-bridge 的纯逻辑：状态推导、状态文件解析、方案列表、key 比较。
 * 不依赖 DSH，单元测试直接 import（tests/bridge-state.test.mjs）。
 * 读文件的几个函数遇到缺失/损坏一律返回 null 或跳过，不抛错 —— status 路由要永远 200。
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export const BUSY_MS = 10 * 60 * 1000
export const LOG_TAIL_BYTES = 64 * 1024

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
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const size = fs.fstatSync(fd).size
    if (!size) return null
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
    for (let i = lines.length - 1; i >= 0; i--) {
      const rec = parseLogLine(lines[i])
      if (rec) return rec
    }
    return null
  } catch {
    return null
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd) } catch {}
  }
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
