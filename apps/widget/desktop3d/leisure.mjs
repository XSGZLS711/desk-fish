// 没有真实活动时，她自己找点事做。这里只决定做什么、做多久，姿势都用现有动作。
// 每件事都有缘由：刚看完视频想画两笔，快到睡觉时间犯困，闲久了打个盹。真实活动一来就让开。
const second = 1000, minute = 60 * second

// 从发呆到坐到桌前要 3.29 秒，画一张 13 秒。整张画完再收，笔不会停在半道。
const SIT_DOWN = 3.29 * second, DRAWING = 13 * second
// 画完歇多久才肯再画，打完盹歇多久才会再困。
const DRAW_GAP = 10 * minute, NAP_GAP = 30 * minute, DROWSY_GAP = 12 * minute

export const pastimes = { draw: '画小鲸鱼', doze: '打个盹', hug: '抱着小鲸鱼坐一会儿' }

export function createLeisure({ random = Math.random } = {}) {
  const between = (a, b) => a + (b - a) * random()
  let doing = null, freeSince = null, seen = null, dueAt = Infinity
  let watchedAt = -Infinity, drewAt = -Infinity, nappedAt = -Infinity, unfinishedAt = -Infinity

  function begin(name, now, ms) {
    doing = name
    dueAt = now + ms
  }
  function rest(now) {
    doing = null
    dueAt = now + between(3, 7) * minute
  }
  function drowsy(now, clock) {
    const bed = Date.parse(clock?.bedAt) - now, up = now - Date.parse(clock?.wakeAt)
    return (bed > 0 && bed <= 40 * minute) || (up >= 0 && up <= 25 * minute)
  }
  function choose(now, clock) {
    if (now - unfinishedAt < 10 * minute) return 'draw'
    if (drowsy(now, clock)) return now - nappedAt >= DROWSY_GAP ? 'doze' : null
    if (watchedAt > drewAt && now - watchedAt < 15 * minute) return 'draw'
    if (now - freeSince >= 20 * minute && now - nappedAt >= NAP_GAP) return 'doze'
    return now - drewAt >= DRAW_GAP ? 'draw' : null
  }
  function stop(now) {
    // 画到一半被叫走，回来先把它画完。打盹被叫醒就算睡过了。
    if (doing === 'draw') unfinishedAt = now
    else if (doing) nappedAt = now
    doing = freeSince = null
    dueAt = Infinity
  }
  return {
    // resting 表示桥在线、醒着，手上没有任何真实的事。clock 是桥给的作息，没有也能过。
    next({ now, resting, watching = false, clock }) {
      // 合盖或时钟被拨动后重新算闲了多久，不补演错过的事。
      if (freeSince !== null && (now < seen || now - seen > minute)) stop(now)
      seen = now
      if (watching) watchedAt = now
      if (!resting) {
        if (freeSince !== null) stop(now)
        return null
      }
      if (freeSince === null) {
        freeSince = now
        dueAt = now + between(40, 100) * second
      }
      if (now < dueAt) return doing
      if (doing === 'doze') begin('hug', now, between(25, 50) * second)
      else if (doing) {
        if (doing === 'draw') { drewAt = now; unfinishedAt = -Infinity } else nappedAt = now
        rest(now)
      } else {
        const wish = choose(now, clock)
        if (wish === 'draw') begin('draw', now, SIT_DOWN + DRAWING * (random() < .5 ? 1 : 2))
        else if (wish) begin('doze', now, between(45, 110) * second)
        else dueAt = now + minute
      }
      return doing
    },
    // 打盹时被点到就醒，抱着小鲸鱼缓一缓。别的时候只抬头回应，手上的事接着做。
    touch(now) {
      if (doing !== 'doze') return false
      begin('hug', now, between(25, 50) * second)
      return true
    },
    get doing() { return doing },
    get dueAt() { return dueAt },
  }
}

// 换成播放器认识的动作。真睡和打盹共用睡姿，入睡的过渡只在刚开始时给一次。
export function pastimeCommand(doing, started) {
  if (doing === 'draw') return { activity: 'draw', cue: null }
  if (doing === 'hug') return { activity: 'wake', cue: null }
  return { activity: 'sleep', cue: started ? 'drowse' : null }
}

// 右键试播把几小时里的事压到一分多钟，画一张、打个盹、抱着小鲸鱼醒来。
export function leisureDemo() {
  return [[0, 'idle'], [6, 'draw'], [22.3, 'idle'], [30, 'drowse'], [52, 'wake'], [70, 'idle']]
    .map(([at, activity]) => [at, { activity }])
}
