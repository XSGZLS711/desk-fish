// 所有时长只属于画面。入场、桌前工作和信件共用可暂停的时钟，返回值中的事件
// 要等到对应的帧画好后才能发出。只在控制器留数字和动作名，回收画布不保留骨架。
import { arrival, phase } from './steps.mjs'

const working = name => ['receive', 'translate', 'deliver'].includes(name)
const resting = name => name === 'idle' || name === 'sleep'
const phone = name => ['message', 'write', 'waitReply', 'reply'].includes(name)
const device = name => working(name) || resting(name) ? null : phone(name) ? 'phone' : 'tablet'
const entry = name => working(name) ? .66 : .48
// 短任务可能在她走到桌前就结束。先坐稳并写下第一行，才允许接入层交回真结果。
const readyAt = { receive: .68, translate: 1.51 + 3.48, deliver: 1.27 }
const endAt = { receive: 2.34, deliver: 3.84 }
const leaving = .64

export function performanceFrame(playback, now, social) {
  const { command } = playback
  const state = playback.motion ??= { at: now, route: 0 }
  const dt = Math.max(0, now - state.at)
  state.at = now
  let action = state.action
  let event
  const swap = carry => {
    // 只有同一任务才能沿用正在拿的纸和笔，迟到的结果由活动接入与控制器剔除。
    const writing = command.activity === 'deliver' && action?.activity === 'translate' && action.id === command.id
    // 同一设备换动作只混合姿势，保留原先拿起的高度。连续切换只存最近一次合成的姿势。
    const previous = carry ? social.pose?.(action) : null
    const weight = carry ? action.weight : 0
    state.action = action = { ...command, t: 0, weight, previous, mix: 0, written: writing ? action.t : null }
    if (writing || (command.activity === 'translate' && state.route === arrival.desk)) action.weight = 1
  }
  const changed = !action || action.activity !== command.activity || action.id !== command.id
  if (changed) {
    const sameTask = action && action.id === command.id && working(action.activity) && working(command.activity)
    if (action && device(command.activity) && device(command.activity) === device(action.activity)) swap(true)
    else if (sameTask || !action?.weight || resting(action.activity)) swap()
    else {
      // 先收好手上的物品。期间只记最新目的地，不补演已取消的动作。
      action.weight = Math.max(0, action.weight - dt / leaving)
      if (!action.weight) swap()
    }
  }

  const current = command.id === action.id && command.activity === action.activity
  const desk = working(action.activity)
  const quiet = resting(action.activity)
  // 走到半路改主意先把脚落稳。离开座位用相同支撑点起身，走动时不会倒放脚步。
  const target = desk ? arrival.desk : state.route > 0 ? arrival.stop : 0
  const moving = state.route !== target
  if (moving) {
    const step = dt * (state.route >= 7 && state.route < arrival.desk ? .73 : 1)
    state.route += Math.sign(target - state.route) * Math.min(step, Math.abs(target - state.route))
  } else if (current) {
    const name = action.activity
    const end = endAt[name] ?? social.duration(name)
    action.t = desk ? Math.min(end, action.t + dt) : action.t + dt
    action.weight = Math.min(1, action.weight + dt / entry(name))
    if (action.previous) {
      // 放下设备时 t 与混合进度都冻结，只有手臂、设备和躯干共用的 weight 降低。
      action.mix = phase(action.t, 0, entry(name))
      if (action.mix === 1) action.previous = null
    }
    if (!action.ready && action.t >= (readyAt[name] ?? entry(name))) {
      action.ready = true
      event = { ...command, phase: 'ready' }
    } else if (!action.complete && action.t >= end) {
      action.complete = true
      event = { ...command, phase: 'complete' }
    }
  }
  const weight = phase(action.weight, 0, 1)
  const awake = !current || moving || weight < 1 || action.previous
  const fps = awake ? 60 : quiet ? (action.activity === 'sleep' ? 6 : 12)
    : action.complete ? 12 : desk && (action.activity !== 'translate' || !action.ready) ? 60 : 30
  return { route: state.route, event, fps, action, weight,
    desk, social: !desk && !quiet, resting: action.activity === 'sleep' ? weight : 0 }
}
