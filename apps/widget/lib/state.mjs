/**
 * 挂件的状态映射：把桥插件 /desk-fish/status 的 JSON 翻成脸上的表情。
 * 纯函数，不依赖 Electron，tests/widget-state.test.mjs 直接测。
 *
 * 输入（桥插件响应）：
 *   { ok, at, fish: { name, state: 'sleep'|'awake'|'watching'|'busy', lastLog: { at, kind, note }|null,
 *                     night: { window, nextWakeText }|null, live?: { phase, tool, detail, since, at } },
 *     plans: [ { id, status, brief, projects } ] }
 * 输出：{ state, badge, bubble, ask?, tablet? }
 *   tablet — 仅桥明确识别出正在使用的 B 站工具时，传给桌面的动作名
 *   state  — 挂件状态：'offline' | 'sleep' | 'watch' | 'idle'（'translate'/'happy' 由主进程临时叠加，不从这里来）
 *   badge  — 头顶的红色小角标，即 'wait'：她在等你批准 / 回答，或者有方案等你说装不装
 *   ask    — 亮角标时她要跟你说的那件事，见 lib/ask.mjs
 *   bubble — 需要弹出的新一句话；没有新话就是 null
 *
 * fish.live 新鲜（lib/room.mjs 的 activeLive：thinking / error 2 分钟内有事件，跑工具时 30 分钟内，等你时一整天）且不是 idle 时优先用它：
 *   thinking / working / watching / drawing / researching / posting → watch（在看 / 在忙）
 *   replying → idle（看手机由主进程的 fish:chat-incoming 接上，房间去拿手机）
 *   waiting → idle + 角标；error → idle
 *   她在干活就不显示睡觉（半夜被老大私信叫醒回话也算醒着）；回合结束（idle）或 live 不新鲜，照旧看 fish.state，sleep 照旧。
 * 气泡：live 的 detail（只在看视频 / 画图 / 调研 / 发东西 / 出错时弹，想和琐碎的活不弹），seenLive 里有的不再弹；
 *   live 用着的时候不弹日志的 note（主进程也先不记它看过，忙完再弹）。
 *   等你批准 / 回答时说的是 ask 那一句，不弹 detail。
 */
import { askOf } from './ask.mjs'
import { activeLive } from './room.mjs'

/** 渲染层认识的全部状态（调试菜单也用这个列表）。 */
export const STATES = Object.freeze(['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline'])

/** DSH 里鱼的状态 → 挂件状态。不认识的状态按"醒着"处理。 */
const FISH_STATE_MAP = Object.freeze({
  sleep: 'sleep',
  watching: 'watch',
  busy: 'watch',
  awake: 'idle',
})

/** live 的阶段 → 挂件状态（只用现有表情）。 */
export const LIVE_STATE_MAP = Object.freeze({
  thinking: 'watch',
  working: 'watch',
  watching: 'watch',
  drawing: 'watch',
  researching: 'watch',
  posting: 'watch',
  replying: 'idle',
  waiting: 'idle',
  error: 'idle',
})

/** 这些阶段的 detail 才弹气泡。 */
export const LIVE_BUBBLE_PHASES = Object.freeze(['watching', 'drawing', 'researching', 'posting', 'error'])

// 与桥的 biliCall 对齐。只认正在运行的工具，不靠上次的日志、分享计数或一句话猜动作。
export function tabletActivity(live) {
  if (live?.phase === 'watching') {
    switch (live.tool) {
      case 'bili.mjs feed':
      case 'bili.mjs search': return 'browse'
      case 'read_image':
      case 'video_frames':
      case 'video_watch':
      case 'bili.mjs frames':
      case 'bili.mjs video':
      case 'bili.mjs watch-video':
      case 'bili.mjs debrief': return 'view'
      case 'bili.mjs subtitles': return 'subtitles'
      case 'bili.mjs comments': return 'comments'
    }
  }
  if (live?.phase === 'posting') {
    if (live.tool === 'bili.mjs comment') return 'comment'
    if (live.tool === 'bili.mjs reply-draft') return 'draft'
  }
  return null
}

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
 * status 里还算数的 live（她正在干活）；没有 / 过期 / idle → null。
 * 新鲜度用响应自己的 at 比（live 的时间也是 Windows 的钟），响应没带 at 才用 now。
 */
export function statusLive(json, now = Date.now()) {
  if (!isObject(json) || json.ok !== true || !isObject(json.fish)) return null
  const at = typeof json.at === 'string' ? Date.parse(json.at) : NaN
  return activeLive(json.fish.live, Number.isFinite(at) ? at : now)
}

/** live 要弹的那句话；这个阶段不弹、没有 detail → null。 */
export function liveBubbleText(live) {
  if (!live || !LIVE_BUBBLE_PHASES.includes(live.phase)) return null
  return live.detail ?? null
}

/**
 * @param {object|null} json      桥插件响应；拿不到（网络错、超时、非 2xx、解析失败）时传 null
 * @param {string|null} prevNote  上一次已经弹过的 note，用来去重
 * @param {{ seenLive?: string[]|string|null, read?: string[], now?: number }} options
 *   seenLive：最近弹过的 live detail（同一句不重复弹）；read：你答过、先放着的方案 id（不再亮角标）
 * @returns {{ state: string, badge: boolean, bubble: string|null, ask?: object, tablet?: string }}
 */
export function mapStatus(json, prevNote = null, { seenLive = null, read, now = Date.now() } = {}) {
  if (!isObject(json) || json.ok !== true || !isObject(json.fish)) return { ...OFFLINE }

  const live = statusLive(json, now)
  const ask = askOf(live, json.plans, read)
  const wait = { badge: Boolean(ask), ...(ask && { ask }) }
  if (live) {
    const seen = Array.isArray(seenLive) ? seenLive : typeof seenLive === 'string' ? [seenLive] : []
    const said = liveBubbleText(live)
    const tablet = tabletActivity(live)
    return {
      state: LIVE_STATE_MAP[live.phase] ?? 'watch',
      ...(tablet && { tablet }),
      ...wait,
      bubble: said !== null && !seen.includes(said) ? said : null,
    }
  }

  const state = FISH_STATE_MAP[json.fish.state] ?? 'idle'
  const note = extractNote(json)
  const bubble = note !== null && note !== prevNote ? note : null

  return { state, ...wait, bubble }
}
