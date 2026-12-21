/**
 * 平板坐姿的动作和计时。动作由主进程识别，始终只演最新一件事。
 * 所有时间用秒。重复的状态包不重置相位，抬眼是临时动作，不保存旧任务。
 */
import { drawTablet, tabletHit } from './tablet-art.mjs'

export const TABLET_LABELS = Object.freeze({
  browse: '在挑视频呢',
  view: '在看视频画面',
  subtitles: '在读这条视频的字幕',
  comments: '在翻评论区',
  comment: '在写评论',
  draft: '在写回复草稿',
})

const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
const pulse = (t, rise, hold, end) => smooth(t / rise) * (1 - smooth((t - hold) / (end - hold)))
const mix = (a, b, fraction) => a + (b - a) * fraction
const sin = Math.sin

// 平板的高度、抓握方式、视线和脚尖先各自走自己的节奏，再合成同一帧。
function workPose(action, t) {
  const browse = action === 'browse'
  const comments = action === 'comments'
  const writing = action === 'comment' || action === 'draft'
  const reading = action === 'subtitles'
  const focus = !browse && !comments && !writing
  // 划走一条后等一会儿。翻评论会紧接一次短划，不让手匀速往复。
  const cycle = t % (comments ? 3.7 : 5.8)
  const swipe = (at) => pulse(cycle - at, .21, .26, .69)
  const scroll = browse ? swipe(.32) + swipe(2.63) : comments ? swipe(.18) + swipe(.95) * .62 : 0
  const kick = browse ? (.55 + .45 * sin(1.57 * t)) * (.5 + .5 * sin(4.6 * t)) : 0
  const stroke = writing ? pulse(t % 2.7, .18, 1.39, 1.67) : 0
  const scan = reading ? 2 * smooth((t % 1.64) / 1.41) - 1 - 2 * smooth((t % 1.64 - 1.41) / .23) : 0
  return {
    lift: focus ? 1 : comments ? .46 : writing ? .15 : 0,
    tilt: (browse ? -.078 : comments ? .062 : writing ? -.12 : .012) + scroll * .055,
    roll: (browse ? -.052 : writing ? .069 : comments ? .036 : -.008) + .013 * sin(t * 1.83),
    kick, scroll, writing: Number(writing),
    penX: stroke * (sin(t * 5.4) * 8 + sin(t * 19) * 3),
    penY: stroke * (sin(t * 27) * 3 + sin(t * 12) * 2),
    gazeX: reading ? 4 * scan : writing ? 2 + stroke * sin(t * 5.4) : 2.1 * sin(t * 1.17),
    gazeY: (writing ? 8.3 : focus ? 6.9 : 7.8) - scroll * 2,
    // 翻动和换握时稍微低头。读字幕时目光移动，头不跟着每个字摆。
    nod: (focus ? 6 : writing ? 5 : comments ? 4 : 1) + scroll * 2,
  }
}

export function createTabletMotion() {
  let action = null, start = 0, from = null, touched = -Infinity, side = 1
  function work(now) {
    const p = workPose(action, now - start)
    if (from && now - start < .45) {
      const ratio = smooth((now - start) / .45)
      for (const key in p) p[key] = mix(from[key], p[key], ratio)
    }
    return p
  }
  function set(next, now) {
    if (action === next) return
    from = action && next ? work(now) : null
    start = now
    action = next
    if (!next) touched = -Infinity
  }
  function poke(now, direction = 1) {
    if (!action) return
    // 连点只延长注视，不让已经抬起的头先跳回平板。
    if (now - touched < .84) {
      touched = Math.max(touched, now - .38)
      return
    }
    touched = now
    side = direction
  }
  function pose(now, still = false) {
    if (!action) return null
    const p = still ? workPose(action, 0) : work(now)
    const t = still ? 0 : now
    const elapsed = still ? -Infinity : now - touched
    const eyes = pulse(elapsed, .1, .92, 1.27)
    const look = pulse(elapsed, .23, .84, 1.38)
    // 眼神先到，头和双手后到。被碰时只压住当时的动作，新活动照常到达。
    const pause = pulse(elapsed, .12, .94, 1.45)
    for (const key of ['kick', 'scroll', 'penX', 'penY']) p[key] *= 1 - pause
    p.gazeX = mix(p.gazeX, side * 1.2, eyes)
    p.gazeY = mix(p.gazeY, -.3, eyes)
    p.nod = mix(p.nod, -4, look) + .9 * sin(1.76 * t)
    p.roll = mix(p.roll, side * .076, look) + .025 * sin(Math.max(0, elapsed) * 16) * look * (1 - look)
    p.lift = mix(p.lift, -.08, look)
    p.tilt *= 1 - .9 * look
    const blink = t % 11.3
    p.blink = (1 - eyes) * Math.max(...[1.72, 4.91, 5.2, 9.08].map(at => pulse(blink - at, .078, .108, .209)))
    p.ear = .24 * pulse(elapsed - .045, .125, .16, .38) - .08 * pulse(elapsed - .30, .1, .13, .35)
    p.side = side
    p.look = look
    p.breath = sin(1.76 * t) * 1.1
    p.sway = sin(t * 2.8) * .021 + .06 * pulse(t % 7.5 - 3.2, .17, .22, .51)
    return p
  }
  return { set, poke, pose }
}

/** 延迟加载坐姿。隐藏窗口、切换到原有姿势或开启减少动态效果时不占用动画循环。 */
export function createTablet(canvas, reduced, onVisible) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const motion = createTabletMotion()
  const image = new Image()
  let frame = null, last = -Infinity, activity = null, painting = null, failed = false
  const now = () => performance.now() / 1000
  function stop() {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
  }
  function fail() {
    failed = true
    stop()
    painting = null
    onVisible(false)
  }
  function tick(ms) {
    frame = null
    if (failed || !activity || document.hidden || !image.naturalWidth) return
    if (ms - last >= 1000 / 30 - 1) {
      last = ms
      painting = motion.pose(ms / 1000, Boolean(reduced?.matches))
      try { drawTablet(ctx, image, painting) } catch { fail(); return }
      if (canvas.hidden) onVisible(true)
    }
    if (!reduced?.matches) frame = requestAnimationFrame(tick)
  }
  function refresh() {
    stop()
    last = -Infinity
    tick(performance.now())
  }
  image.onload = refresh
  image.onerror = fail
  document.addEventListener('visibilitychange', refresh)
  reduced?.addEventListener?.('change', refresh)
  return {
    set(next) {
      if (!Object.hasOwn(TABLET_LABELS, next)) next = null
      if (activity === next) return
      activity = next
      motion.set(next, now())
      if (!activity) {
        stop()
        painting = null
        onVisible(false)
      } else if (!image.src) image.src = 'assets/sprites-anim/sit-4.png'
      else refresh()
    },
    hit(x, y) {
      return painting && !canvas.hidden && tabletHit(painting, canvas.getBoundingClientRect(), x, y)
    },
    poke(x) {
      if (!painting || canvas.hidden) return null
      const box = canvas.getBoundingClientRect()
      motion.poke(now(), x < box.left + box.width / 2 ? -1 : 1)
      refresh()
      return TABLET_LABELS[activity]
    },
  }
}
