/**
 * 挂件的状态映射：把桥插件 /desk-fish/status 的 JSON 翻成脸上的表情。
 * 纯函数，不依赖 Electron，tests/widget-state.test.mjs 直接测。
 *
 * 输入（桥插件响应）：
 *   { ok, fish: { name, state: 'sleep'|'awake'|'watching'|'busy', lastLog: { at, kind, note }|null,
 *                 night: { window, nextWakeText }|null },
 *     plans: [ { id, status, brief } ] }
 * 输出：{ state, badge, bubble }
 *   state  — 挂件状态：'offline' | 'sleep' | 'watch' | 'idle'（'translate'/'happy' 由主进程临时叠加，不从这里来）
 *   badge  — 有没有待确认的方案（头顶红色小角标，即 'wait'）
 *   bubble — 需要弹出的新一句话；没有新话就是 null
 */

/** 渲染层认识的全部状态（调试菜单也用这个列表）。 */
export const STATES = Object.freeze(['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline'])

/** DSH 里鱼的状态 → 挂件状态。不认识的状态按"醒着"处理。 */
const FISH_STATE_MAP = Object.freeze({
  sleep: 'sleep',
  watching: 'watch',
  busy: 'watch',
  awake: 'idle',
})

const OFFLINE = Object.freeze({ state: 'offline', badge: false, bubble: null })

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** 取出最近一条日志的 note（去掉首尾空白）；没有就返回 null。 */
export function extractNote(json) {
  const note = isObject(json) && isObject(json.fish) && isObject(json.fish.lastLog) ? json.fish.lastLog.note : null
  if (typeof note !== 'string') return null
  const trimmed = note.trim()
  return trimmed ? trimmed : null
}

/**
 * @param {object|null} json      桥插件响应；拿不到（网络错、超时、非 2xx、解析失败）时传 null
 * @param {string|null} prevNote  上一次已经弹过的 note，用来去重
 * @returns {{ state: string, badge: boolean, bubble: string|null }}
 */
export function mapStatus(json, prevNote = null) {
  if (!isObject(json) || json.ok !== true || !isObject(json.fish)) return { ...OFFLINE }

  const state = FISH_STATE_MAP[json.fish.state] ?? 'idle'
  const plans = Array.isArray(json.plans) ? json.plans : []
  const badge = plans.some((p) => isObject(p) && p.status === 'pending')
  const note = extractNote(json)
  const bubble = note !== null && note !== prevNote ? note : null

  return { state, badge, bubble }
}
