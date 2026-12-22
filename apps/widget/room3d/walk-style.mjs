// 她走路的样子跟着此刻的状态。只看动作标记和当地整点，不发起活动，也不改变目的地。
// 去摸小鲸、上床这些地方自带的走姿归灯塔画室管，这里返回 daily 时由那边决定。
export function chooseWalkStyle(context) {
  const { state, activity, chatStage, shared, asleep, hour } = context ?? {}
  // 只认正在读的新信。等回复和写回复不赶路，普通的 watch 也可能只是忙于工作。
  if (chatStage === 'read') return 'hurry'
  if (state === 'happy') return 'happy'
  // 有分享想给你看，或者正在看视频内容
  if (shared === true || ['browse', 'view', 'subtitles', 'comments'].includes(activity)) return 'curious'
  if (asleep === true || state === 'sleep' || activity === 'sleep') return 'sleepy'
  if (Number.isInteger(hour) && (hour === 23 || (hour >= 0 && hour < 7))) return 'sleepy'
  return 'daily'
}
