// 自主活动只用画面时钟。每次抵达后再考虑下一件事，后台、暂停、换镜头都不补演。
import { lifeDurations, lifeRelease, lifeTargets } from './actor/life.mjs'

const heading = { bed: '困了，回床边', window: '去窗边看看', plush: '去找小鲸鱼', rug: '在地毯上散步' }
const doing = { bed: '打个盹', roused: '被你叫醒了', stretch: '睡醒伸个懒腰', window: '看看窗外', plush: '摸摸小鲸鱼' }
const near = (p, target) => p && Math.hypot(p.x - target.x, p.z - target.z) < .001

// 被叫醒后留在床边这么久，作息还在休息就接着睡。
const rouseTime = 30

export function createRoomLife({ random = Math.random, walkStyle, preview = false }) {
  const mode = { autonomous: true, orbit: 0, walk: { style: 'daily', target: null } }
  let caption, pose, goal, atRest, next = 0, napEnd = 0, first = true
  let cooldown = {}, rousedUntil = 0
  const delay = (min, span) => min + random() * span
  function go(name) {
    goal = name
    const target = name === 'rug' ? { x: delay(-.72, .61), z: delay(.58, .63) } : lifeTargets[name]
    const selected = walkStyle?.(target)?.style ?? 'daily'
    mode.walk.style = name === 'bed' ? 'sleepy' : name === 'plush' && selected === 'daily' ? 'curious' : selected
    mode.walk.target = target
    caption = heading[name]
  }
  function act(name, now) {
    goal = null
    mode.gesture = { name, at: now }
    caption = doing[name]
    next = now + lifeDurations[name]
    if (name === 'bed') {
      napEnd = preview ? next + delay(14, 13) : Infinity
      first = false
    }
  }
  function release(now) {
    mode.gesture.until ??= now
    if (now < mode.gesture.until + lifeRelease) return false
    mode.gesture = null
    return true
  }
  function rest(name, now) {
    atRest = name
    caption = '发会儿呆'
    cooldown[name] = now + delay(55, 50)
    next = now + (preview && first ? delay(1, 2) : delay(18, 26))
  }
  // 独立预览的第一段白天较短，让不同时间打开的人都能见到第一轮起床、玩耍和犯困。
  // 之后按刚去过的地方、停留时间、困意挑选。挂件只在真实作息休息时回床边。
  function choose(now) {
    if (preview && first) return atRest === 'window' ? 'plush' : 'bed'
    if (preview && now >= napEnd + 150 && random() < .65) return 'bed'
    const places = ['window', 'plush', 'rug'].filter(name => name !== atRest && !(now < cooldown[name]))
    return places[Math.floor(random() * places.length)]
  }

  function step(now, { asleep = false } = {}) {
    if (now < rousedUntil) asleep = false
    if (!caption) {
      mode.walk.start = asleep ? lifeTargets.bed : { ...lifeTargets.bed, yaw: -.68 }
      if (asleep) act('bed', now - lifeDurations.bed)
      else if (preview) act('stretch', now)
      else go('window')
    }
    // 途中作息变化或用户刚点过走动时，先收完手。收手期间再改主意，以最新作息为准。
    if (mode.gesture?.until != null) {
      const waking = mode.gesture.name === 'bed' && !asleep
      if (!release(now)) return
      if (waking) {
        mode.walk.style = 'daily'
        return act('stretch', now)
      }
    }
    if (asleep && goal !== 'bed' && mode.gesture?.name !== 'bed') {
      if (mode.gesture) return release(now)
      return go('bed')
    }
    // 作息在她赶往床边时改变，等双脚落稳再抬手。临时打盹也要先抬头再伸懒腰。
    if (goal) {
      if (!pose || pose.moving || pose.target !== mode.walk.target) return
      if (!pose.reachable || !near(pose, pose.target)) {
        mode.walk.target = goal = null
        return rest('rug', now)
      }
      const name = goal
      goal = null
      if (name === 'rug') return rest(name, now)
      if (name === 'bed' && !asleep && !preview) return act('stretch', now)
      return act(name, now)
    }
    const gesture = mode.gesture
    if (gesture?.name === 'bed') {
      if (!asleep && (!preview || now >= napEnd)) release(now)
      return
    }
    if (now < next) return
    if (gesture) {
      mode.gesture = null
      if (gesture.name === 'stretch' && now < rousedUntil) {
        rest('bed', now)
        caption = doing.roused
        next = rousedUntil
        return
      }
      if (gesture.name === 'stretch') return go('window')
      return rest(gesture.name, now)
    }
    const place = choose(now)
    if (place) go(place)
    else next = now + 10
  }

  return {
    mode, step, get caption() { return caption },
    observe(position) { pose = position },
    // 只有真的在床边打盹才叫得醒。正走过去犯困时还醒着。
    get napping() { return mode.gesture?.name === 'bed' && mode.gesture.until == null },
    rouse(now) {
      rousedUntil = now + rouseTime
      napEnd = Math.min(napEnd, now)
    },
    // 接管时沿用还在空中的那只脚。交还时从最后落点继续，绝不倒带回接管前的位置。
    take(now) {
      if (mode.gesture) release(now)
      mode.walk.target = null
      return { walk: mode.walk, gesture: mode.gesture, orbit: 0 }
    },
    resume({ walk, gesture }, now) {
      mode.walk = walk
      mode.walk.style = 'daily'
      mode.walk.target = null
      mode.gesture = gesture && now < gesture.until + lifeRelease ? gesture : null
      pose = goal = null
      first = false
      // 重走会重设时钟。过往的冷却期限不能妨碍这次散步结束后的选择。
      cooldown = {}
      rousedUntil = 0
      napEnd = now
      rest('rug', now)
    },
  }
}
