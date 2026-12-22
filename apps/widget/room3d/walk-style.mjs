// 每次出发只看此刻的动作标记、落点和当地整点。走姿不发起活动，也不改变目的地。
import { canStand } from './navigation.mjs'

export function explainWalkStyle(context) {
  const { state, activity, chatStage, shared, asleep, hour, target } = context ?? {}
  // 只认正在读的新信。等回复和写回复不赶路，普通的 watch 也可能只是忙于工作。
  if (chatStage === 'read') return { style: 'hurry', reason: '收到新留言' }
  if (state === 'happy') return { style: 'happy', reason: '正在庆祝' }
  if (shared === true) return { style: 'curious', reason: '有分享想给你看' }
  if (['browse', 'view', 'subtitles', 'comments'].includes(activity)) {
    return { style: 'curious', reason: '正在看视频内容' }
  }
  if (asleep === true || state === 'sleep' || activity === 'sleep') {
    return { style: 'sleepy', reason: '到了休息时间' }
  }
  // 西侧龟背竹和东侧床尾前的空地。中央地毯及前墙过道留给普通散步。
  if (canStand(target)) {
    if (target.x <= -.8 && target.z <= 1.30) return { style: 'curious', reason: '去绿植旁看看' }
    if (target.x >= .7 && target.z <= 1.55) return { style: 'sleepy', reason: '走到床边' }
  }
  if (Number.isInteger(hour) && (hour === 23 || (hour >= 0 && hour < 7))) {
    return { style: 'sleepy', reason: '夜深了' }
  }
  return { style: 'daily', reason: '平常散步' }
}

export function chooseWalkStyle(context) {
  return explainWalkStyle(context).style
}
