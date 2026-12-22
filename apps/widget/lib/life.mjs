/**
 * 她的作息（桥插件 /desk-fish/life）：主进程规整后推给小屋（fish:life），小屋用它判断她是不是该睡了。
 * 不依赖 DOM 和 Electron，main.mjs、room/room.js 和 test/life.test.mjs 共用。
 */
import { normalizeLive, activeLive } from './room.mjs'

export const LIFE_PHASES = Object.freeze(['sleep', 'morning', 'day', 'evening'])
export const LIFE_ACTIVITIES = Object.freeze(['post', 'reply', 'watch', 'diary', 'idle'])
export const LIFE_WEATHER = Object.freeze(['rain', 'clear', 'cloudy', 'unknown'])
/** 这些实时阶段说明她正醒着干活，不按作息睡。 */
const AWAKE_PHASES = Object.freeze(['watching', 'drawing', 'researching', 'posting', 'replying'])

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isoOrNull = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null)
const strOrNull = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/**
 * 桥插件 /desk-fish/life 的响应 → 房间要的 life；不是合法响应（ok 不是 true、旧桥插件返回网页）→ null。
 * 字段缺了就降级：phase 不认识 → clock 为 null；activity 不认识 → idle；weather 不认识 → unknown。
 * 主进程并进来的 live（fish.live）合法时多一个 live 字段（lib/room.mjs 的 normalizeLive），没有就不带这个键。
 * @returns {{ at: string, clock: { phase: string, wakeAt: string|null, bedAt: string|null }|null,
 *   activity: { kind: string, since: string|null, detail: string|null }, weather: { kind: string, updatedAt: string|null },
 *   live?: { phase: string, tool: string|null, detail: string|null, since: string, at: string } }|null}
 */
export function normalizeLife(json) {
  if (!isObj(json) || json.ok !== true) return null
  const c = isObj(json.clock) ? json.clock : null
  const a = isObj(json.activity) ? json.activity : {}
  const w = isObj(json.weather) ? json.weather : {}
  const live = normalizeLive(json.live)
  return {
    at: isoOrNull(json.at) ?? new Date().toISOString(),
    clock: c && LIFE_PHASES.includes(c.phase) ? { phase: c.phase, wakeAt: isoOrNull(c.wakeAt), bedAt: isoOrNull(c.bedAt) } : null,
    activity: { kind: LIFE_ACTIVITIES.includes(a.kind) ? a.kind : 'idle', since: isoOrNull(a.since), detail: strOrNull(a.detail) },
    weather: { kind: LIFE_WEATHER.includes(w.kind) ? w.kind : 'unknown', updatedAt: isoOrNull(w.updatedAt) },
    ...(live ? { live } : {}),
  }
}

/**
 * 她现在是不是在睡。桥的 sleep 状态只表示「不在醒来窗口里」，有作息时以作息为准；没有作息才看状态。
 * 正在翻译、看东西、看留言（state 传 'chat'）、开心、离线或有新鲜的实时活动时都算醒着。
 */
export function isAsleep(life, state, now = Date.now()) {
  if (['watch', 'translate', 'chat', 'happy', 'offline'].includes(state)) return false
  if (!isObj(life)) return state === 'sleep'
  if (AWAKE_PHASES.includes(activeLive(life.live, now)?.phase)) return false
  return life.clock?.phase === 'sleep'
}

/**
 * 测试用：造一份 life（normalizeLife 之后的样子）。
 * @param {number} now 墙上时间
 * @param {{ phase?: string, kind?: string, weather?: string, wakeAgoMs?: number, sinceAgoMs?: number, detail?: string }} options
 */
export function sampleLife(now, { phase = 'day', kind = 'idle', weather = 'unknown', wakeAgoMs = 3 * 60 * 60_000, sinceAgoMs = 0, detail = null } = {}) {
  const iso = (ms) => new Date(ms).toISOString()
  return normalizeLife({
    ok: true,
    at: iso(now),
    clock: { phase, wakeAt: iso(now - wakeAgoMs), bedAt: iso(now - wakeAgoMs + 15 * 60 * 60_000) },
    activity: { kind, since: iso(now - sinceAgoMs), detail },
    weather: { kind: weather, updatedAt: weather === 'unknown' ? null : iso(now) },
  })
}
