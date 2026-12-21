// 虚构的活动依次经过跟随判断。只安排桥返回什么，动作的交接留给播放器。
import { follower, playbackCommand } from './follow.mjs'

export function activitiesDemo() {
  const follow = follower()
  const start = Date.UTC(2026, 11, 16, 9)
  const visits = [
    [0, 'watching', 'bili.mjs feed'],
    [5, 'watching', 'bili.mjs subtitles'],
    [10, 'watching', 'bili.mjs comments'],
    [15, 'posting', 'bili.mjs reply-draft'],
    [20, 'posting', 'bili.mjs comment'],
    [25, 'working', 'web_search'],
    [30, 'working', 'web_fetch'],
    [40, 'working', 'edit', '在写日记'],
    [55, 'drawing', 'draw.mjs'],
    [70, 'waiting', 'ask_user_question'],
    [80, 'idle', null],
  ]
  return visits.map(([second, phase, tool, detail]) => {
    const now = start + second * 1000
    const at = new Date(now).toISOString()
    const live = { phase, tool, detail, at, since: at }
    return [second, playbackCommand(follow({ now, json: { ok: true, at, fish: { state: 'awake', live } } }))]
  })
}
