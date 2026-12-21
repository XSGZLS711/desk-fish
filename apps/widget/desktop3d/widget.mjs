// 正式挂件和房间共用同一次读取。只从这里向桌面发送动作，不另开窗口、查询或操作账号。
import { follower, playbackCommand } from './follow.mjs'

const debugActions = {
  idle: 'idle', watch: 'browse', sleep: 'sleep', translate: 'translate',
  wait: 'confirm', happy: 'celebrate', offline: 'idle',
}

export function widgetDesk() {
  const follow = follower()
  let current, sent
  return {
    update({ json, now = Date.now(), enabled, hidden = false, packaged, debug, activity, delivering, force }) {
      if (hidden) enabled = false
      const local = debug ? debugActions[debug]
        : activity === 'translate' ? 'translate'
          : delivering ? 'deliver' : activity === 'happy' ? 'celebrate' : null
      current = follow({ json, now, paused: !enabled || !!local })
      const command = playbackCommand(current)
      if (local) {
        command.activity = local
        command.cue = null
        if (debug) command.manual = true
        else if (activity === 'happy') command.finish = true
      }
      // 隐藏窗口和切回原画都要暂停三维，只有后者应当启动原画播放。
      const message = hidden ? { enabled, hidden } : enabled ? { enabled, packaged, command } : { enabled }
      // 入睡/睡醒是一次性提示，下一次读到相同状态不能从头打断过渡。
      const key = JSON.stringify(message, (name, value) => name === 'cue' ? undefined : value)
      if (!force && key === sent && !(enabled && command.cue)) return null
      sent = key
      return message
    },
    video(now = Date.now()) {
      return current?.share?.until > now ? current.share : null
    },
  }
}
