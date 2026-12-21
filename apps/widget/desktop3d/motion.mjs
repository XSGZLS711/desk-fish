// 单位为秒。用不同周期安排眼睑、腿和注意力，抬眼时先停手，再转头。
import { quietMotion } from './quiet.mjs'
import { sceneOf } from './routine.mjs'
import { pageScript } from './pages.mjs'
import { deviceMotion } from './devices.mjs'

export function smooth(t) {
  const u = Math.min(1, Math.max(0, t))
  return u * u * (3 - 2 * u)
}
const pulse = (t, up, hold, end) => smooth(t / up) * (1 - smooth((t - hold) / (end - hold)))
const { sin, cos, PI, max } = Math

// 看屏幕时上眼皮放松，抬头微笑时留一点弧度，眨眼仍能完全合拢。
export function eyelidClosure({ down, smile, close, notice = 0, intent = 0, travel, laugh = 0 }) {
  const rest = max(0, .049 + .117 * down - .133 * notice)
    + .067 * smile + .15 * laugh + .089 * intent * (1 - (travel?.bodies ?? 0))
  return rest + (1 - rest) * close
}

export const ASLEEP_AT = 7.45
export const AWAKE_AT = 8.85

// 从揉眼到掩嘴只抬一次手，先放松肩膀再把脸靠到鲸鱼上。入睡后直接延续呼吸。
function drowsy(t) {
  const nod = pulse(t - .26, .74, .89, 1.42)
  const hand = pulse(t - 1.36, .71, 3.65, 4.45)
  // 眼睛先闭上，轻揉两下，第二下越来越轻。离开眼角才睁开一条缝。
  const rub = pulse(t - 1.99, .16, .68, 1.1) * (1 - .44 * smooth((t - 2.23) / .66))
  const squint = .33 * pulse(t - 3.08, .25, .28, .56)
  const cover = smooth((t - 2.91) / .83)
  const yawn = pulse(t - 3.28, .75, 1.23, 2.01)
  const rise = 1 - smooth((t - 5.28) / (ASLEEP_AT - 5.28))
  const close = max(.18 + .61 * nod + .18 * smooth((t - 4.86) / .59),
    pulse(t - 1.72, .27, 3.22, 3.69) - squint, smooth((t - 5.38) / 1.26))
  return { rise, nod, hand, cover, yawn, stretch: 0, reachR: 0, brush: 0, close,
    scrub: rub * sin((t - 2.03) * 12.2), down: .57 * rise, smile: .105, delight: .42 * yawn }
}

// 醒来先眯眼确认周围，揉一下，再向两边伸展。回落时左手经过鬓角，最后才重新抱好鲸鱼。
function waking(t, touched) {
  const rise = smooth((t - .24) / 1.68)
  const hand = pulse(t - 1.38, .71, 1.4, 2.03)
  const rub = pulse(t - 1.96, .12, .65, .86)
  const scrub = pulse(t - 2.06, .18, .2, .46) - .72 * pulse(t - 2.26, .26, .27, .5)
  const stretch = pulse(t - 3.12, 1.19, 2.12, 3.34)
  const reachR = pulse(t - 3.23, 1.2, 1.88, 3.08)
  const brush = pulse(t - 5.52, .76, 1.26, 1.99)
  const squint = pulse(t - 3.54, .54, 1.79, 2.38)
  const tap = touched < 0 ? 0 : pulse(t - touched, .55, 1.05, 2.18)
  const close = max(1 - .72 * rise - .28 * smooth((t - 2.51) / .69),
    pulse(t - .96, .14, .2, .45), pulse(t - 1.72, .27, 1.15, 1.4), squint,
    pulse(t - 6.3, .16, .23, .48), pulse((t - 9) % 5.27, .09, .14, .3))
  return { rise, hand, cover: 0, yawn: .87 * pulse(t - 3.66, .63, 1.22, 1.91), stretch, reachR, brush,
    scrub, nod: .47 * rub + .28 * tap, close, down: .44 * rise * (1 - smooth((t - 2.71) / .59)),
    smile: .105 + .47 * smooth((t - 5.04) / .86) - .34 * smooth((t - 7.44) / 1.4) + .33 * tap,
    delight: .88 * squint }
}

// 吸气短，呼气长。作息变化时保留呼吸所处的位置，不把它重置到第一帧。
function sleeping(t, touched, activity, phase) {
  const bed = activity === 'drowse' && t < ASLEEP_AT ? drowsy(t) : activity === 'wake' ? waking(t, touched) : null
  const rise = bed?.rise ?? 0
  const elapsed = t + phase
  const cycle = elapsed * 1.37 + .21 * sin(.73 * elapsed)
  const breath = sin(cycle + .22 * cos(cycle))
  const snuggle = (1 - rise) * max(pulse(elapsed % 23 - 8.4, .93, 1.28, 3.62), pulse(t - touched, .55, .91, 2.24))
  const flick = .43 * pulse(elapsed % 17 - 3.65, .19, .23, .78) + .31 * snuggle +
    rise * .51 * pulse(t - touched, .16, .23, .74)
  // 醒来睁开眼，先瞥向怀里的鲸鱼。伸完懒腰再找周围的动静。
  const first = activity === 'wake' ? pulse(t - .44, .48, .97, 1.61) : 0
  const listen = activity === 'wake' ? pulse(t - 5.67, .48, .93, 1.74) : 0
  return { sleep: true, bed, breath, snuggle, flick, close: bed?.close ?? 1,
    smile: .12 + .21 * snuggle + (bed ? (bed.smile - .12) * rise : 0),
    down: bed?.down ?? 0, notice: .42 * listen, intent: 0, joy: 0, delight: bed?.delight ?? 0,
    gaze: rise * (1.84 * sin(.9 * elapsed) - 4.7 * first + 5.2 * listen), reach: 0, swipe: 0, kick: 0,
    look: 0, hairTurn: 0, focus: 0, write: 0 }
}

// 每一行收笔后抬腕，再回到下一行。第二行写完会停得久些，先想一想再对照原稿。
export function writing(t) {
  const s = t % 14
  const strokes = [[.86, 3.48], [4.24, 6.83], [9.70, 12.47]]
  const ink = strokes.map(([start, end]) => smooth((s - start) / (end - start)))
  const rest = 1 - pulse(s - .26, .6, 12.21, 13.02)
  const turn = pulse(s - 3.48, .24, .46, .76)
  const pause = pulse(s - 6.83, .53, 2.34, 2.87)
  const think = pulse(s - 7.03, .72, 1.21, 1.89)
  const check = Math.max(rest, turn, pulse(s - 8.26, .6, .99, 1.42))
  const line = ink.reduce((a, b) => a + b, 0)
  const row = smooth((s - 3.53) / .62) + smooth((s - 8.3) / 1.22)
  const reset = smooth((s - 12.59) / 1.12)
  return { ink, progress: line - row - reset, row: row - 2 * reset, page: smooth((s - 12.97) / .89),
    lift: Math.max(rest, turn, pause), think, check }
}

// 看向人时，书写的时间单独停住。连续点她也要从同一笔接着写。
const pauseSeconds = 2.33
export function penTime(t, touched, stopped) {
  return t - stopped - (touched < 0 ? 0 : Math.min(pauseSeconds, t - touched))
}

// 评论区的阅读和输入都能被点按暂停，回头仍从这一行、这一个键接着走。
export const inComments = activity => ['comments', 'draft', 'comment'].includes(activity)

function discussion(p, activity, t, attention, tap) {
  const reading = activity === 'comments'
  const draft = activity === 'draft'
  const time = t % (reading ? 5.24 : draft ? 5.72 : 4.91)
  const beat = (at, up, hold, end) => pulse(time - at, up, hold, end)
  const free = 1 - attention
  const hand = 1 - pulse(tap, .49, 1.77, pauseSeconds)
  p.kick = 0
  if (reading) {
    // 短划一小截。手回到边框以后才把下一条捧近，眼睛扫完一行才歪头。
    p.reach = beat(.67, .53, .99, 1.54) * hand
    p.swipe = .09 + .53 * smooth((time - 1.24) / .37)
    const scan = beat(2.14, 1.21, 1.34, 1.66)
    const near = beat(2.17, .66, 1.95, 2.96)
    const amused = beat(3.29, .45, .84, 1.57)
    p.cradle = .72 * near * (1 - .64 * p.look)
    p.down = free * (.76 - .29 * beat(1.25, .32, .54, .94) - .26 * amused)
    p.gaze += free * (4.9 * beat(.68, .47, .77, 1.18) + 6.8 * near - 13.2 * scan)
    p.intent = .55 * near * (1 - amused) * free
    p.tiltZ = .099 * amused * free
    p.tiltX = -.084 * amused * free
    p.smile += .55 * amused * free
    p.flick += .46 * beat(3.38, .15, .23, .62) * free
    return
  }
  // 起草前先想一下。写评论时直接下指，两小组点按之间停一拍，移到下一列。
  const hesitate = draft ? beat(.15, .48, .93, 1.56) : 0
  const start = draft ? 1.61 : .27
  const s = time - start
  const key = at => pulse(s - at, .119, .177, .306)
  const typed = draft ? key(.58) + key(1.07) + key(1.54)
    : key(.58) + key(.91) + key(1.26) + key(1.96) + key(2.33)
  const check = draft ? beat(4.04, .59, .88, 1.57) : beat(3.61, .49, .75, 1.26)
  p.reach = pulse(s, .56, draft ? 1.92 : 2.72, draft ? 2.46 : 3.26) * hand
  p.swipe = .085
  p.keyLift = 1 - typed
  const step = (a, b) => smooth((s - a) / (b - a))
  p.keySide = draft ? step(.77, 1.05) - .65 * step(1.28, 1.56)
    : .48 * step(.76, .94) + .48 * step(1.09, 1.29) - step(1.46, 1.97) + .68 * step(2.14, 2.36)
  p.down = free * (.71 - .65 * hesitate + .18 * p.reach - .19 * check)
  p.gaze += free * (-7.4 * hesitate + (5.7 - 3.9 * p.keySide) * p.reach - 4.1 * check)
  p.tiltX = free * (-.18 * (draft ? beat(.29, .52, .94, 1.53) : 0) + .058 * p.reach - .05 * check)
  p.tiltZ = free * (-.14 * hesitate + .038 * p.reach + .052 * check)
  p.intent = free * (.69 * p.reach + .42 * check)
  p.smile *= 1 - .74 * p.intent
  p.flick += free * .56 * (draft ? beat(1.1, .19, .26, .63) : beat(1.81, .18, .24, .61))
}

// 目光和笔迹使用同一个可暂停的时钟。先找下一处落点，随后才让头跟过去。
// intent 是抿嘴、轻收眉眼的程度。表情分开计时，避免每次看纸都带着同一个笑。
function atDesk(activity, t, s) {
  const { lift, progress, check, read = 0, pleased = 0, present = 0 } = s
  // 递稿时一眼找到人。画画时多看作品一会，转正后再慢慢对视。
  const front = smooth(present / (activity === 'deliver' ? .12 : .55))
  if (activity === 'diary') {
    const time = t % 13
    const recall = pulse(time - 5.49, .23, 1.88, 2.32)
    const reread = pulse(time - 10.68, .59, 1.16, 1.79)
    return {
      gaze: (10 * (s.u - .56) + 5 * reread) * (1 - recall) - 8 * recall,
      down: (.84 - .19 * lift) * (1 - recall) + .07 * recall,
      notice: .59 * recall * (1 - pleased), intent: .36 * max(0, 1 - lift) * (1 - recall),
      smile: .17 + .69 * pleased + .23 * reread, blink: [3.22, 11.94],
    }
  }
  if (activity === 'draw' || activity === 'sketch') {
    const time = t % 13
    const dot = pulse(time - 5.98, .26, .58, .92)
    const inspect = pulse(time - 7.94, .44, .86, 1.45)
    return {
      gaze: (11 * (s.u - .5) + 3.8 * inspect - 7 * s.think) * (1 - front) + 6 * (front - present),
      down: (.75 + .16 * dot - .24 * inspect - .52 * s.think) * (1 - front),
      notice: .44 * inspect + .35 * front, intent: (.33 + .61 * dot) * max(0, 1 - lift),
      smile: .13 + .77 * pleased, blink: [5.12, 11.86],
    }
  }
  if (activity === 'receive') {
    const curious = pulse(t, .26, .89, 1.54)
    const scan = pulse(t - 1.55, .78, .91, 1.71)
    return {
      gaze: 6.3 * check - 7.2 * scan,
      down: .72 - .33 * read, notice: .85 * curious, intent: .64 * read * (1 - pleased),
      smile: .10 + .42 * pleased, blink: [3.08, 7.6, 12.3],
    }
  }
  if (activity === 'deliver') {
    // 确认落款后看人，放笔、第一次对视和点头之间都留出睁眼的时间。
    const sign = pulse(t - .67, .36, .61, 1.19)
    return {
      gaze: (-5.6 + 5 * sign) * (1 - front) + 7 * (front - present),
      down: .73 * (1 - front), notice: .64 * front * (1 - .84 * pleased),
      intent: .39 * (1 - sign) * (1 - front), smile: .14 + .68 * pleased,
      blink: [3.86, 8.47, 11.98],
    }
  }
  const time = t % 14
  const puzzle = pulse(time - 5.48, .83, 2.36, 3.1)
  const ponder = pulse(time - 6.89, .26, 1.28, 1.71)
  const answer = pulse(time - 8.18, .49, 1.26, 2.73)
  return {
    gaze: (7.7 * check - 4.5 * progress) * (1 - ponder) - 8 * ponder,
    down: .84 - .24 * check - .7 * ponder,
    notice: .62 * answer, intent: .34 * (1 - lift) * (1 - puzzle) + .89 * puzzle,
    smile: .14 - .1 * puzzle + .38 * answer, blink: [3.51, 8.24, 12.74],
  }
}

// 嘴形跟着眼前的事情走。疑问先收圆，想通才展成笑，笑眼比开口略晚。
// 不说话时留出合唇的空拍。书写停表时，纸上的反应也一起停住。
export function motion(t, touched = -Infinity, activity = null, stopped = 0, phase = 0, notified = false) {
  const p = sample(t, touched, activity, stopped, phase, notified)
  const elapsed = p.script || inComments(activity) ? penTime(t, touched, stopped) : t
  const beat = (at, up, hold, end, cycle) => pulse((cycle ? elapsed % cycle : elapsed) - at, up, hold, end)
  let sound = 0, round = 0, laugh = 0
  switch (activity) {
    case 'idle':
      round = .73 * beat(1.18, .34, .6, 1.33, 14.8)
      sound = .47 * beat(4.11, .43, .79, 1.53, 14.8)
      break
    case 'wake':
      round = .83 * beat(5.84, .36, .56, 1.21)
      break
    case 'receive':
      round = .9 * beat(.14, .34, .6, 1.28)
      sound = .45 * (p.script.pleased ?? 0)
      break
    case 'translate':
      round = .81 * beat(7.22, .37, .61, 1.16, 14)
      sound = .73 * beat(8.55, .29, .56, 1.37, 14)
      break
    case 'deliver':
      sound = .9 * beat(1.8, .31, .49, .82) + .62 * beat(2.62, .22, .39, 1.07)
      break
    case 'browse':
      round = .66 * beat(1.23, .19, .31, .72, 7.75)
      sound = .74 * beat(1.82, .32, .48, 1.01, 7.75)
      break
    case 'subtitles':
      round = .63 * beat(1.44, .23, .52, .92, 6.36)
      break
    case 'comments':
      round = .64 * beat(2.91, .21, .41, .77, 5.24)
      sound = .75 * beat(3.58, .23, .43, .84, 5.24)
      break
    case 'draft':
      round = .77 * beat(.41, .31, .52, 1.12, 5.72)
      break
    case 'comment':
      round = .46 * beat(3.72, .18, .31, .72, 4.91)
      break
    case 'share':
      sound = .7 * beat(.51, .23, .37, .7) + .85 * beat(1.38, .26, .51, .85)
      break
    case 'message':
      round = (notified ? .51 : .87) * beat(1.05, .42, .79, 1.37)
      laugh = .78 * beat(2.66, .35, .61, 1.05)
      break
    case 'reply':
      sound = .72 * beat(2.4, .35, .52, 1.25, 7.6)
      break
    case 'research':
      round = .92 * beat(5.84, .34, .68, 1.16, 11.8)
      sound = .63 * beat(6.92, .22, .31, .64, 11.8)
      break
    case 'diary':
      round = .7 * beat(5.61, .2, .38, .78, 13)
      laugh = .68 * beat(6.42, .34, .68, 1.24, 13)
      break
    case 'draw':
      round = .62 * beat(8.04, .27, .41, .85, 13)
      sound = .94 * beat(9.66, .33, .65, 1.42, 13)
      break
    case 'sketch':
      round = .68 * beat(8.58, .35, .71, 1.32, 13)
      break
    case 'confirm':
      round = .92 * beat(1.87, .34, .7, 1.22, 9.6)
      sound = .76 * beat(3.32, .27, .48, .93, 9.6)
      break
    case 'celebrate':
      round = .82 * beat(.08, .21, .34, .68)
      laugh = beat(.72, .3, .49, .87) + .92 * beat(1.59, .19, .37, .86)
      sound = .43 * beat(2.77, .39, .51, 1.2)
  }
  const free = 1 - p.look
  const greeting = p.look * p.notice
  p.round = max(free * round, greeting)
  p.laugh = max(free * laugh, p.look * p.delight)
  p.parted = max(p.round * .87, p.laugh, sound * (activity === 'share' ? 1 : free), p.look * p.joy * .79)
  p.notice = max(p.notice, .85 * p.round)
  p.smile = Math.min(1, max(p.smile, .92 * p.laugh, .62 * sound * free) * (1 - .83 * p.round))
  return p
}

function sample(t, touched, activity, stopped, phase, notified) {
  // 11 可在菜单里单独试播。真实点按始终以当前姿势为准。
  if (activity === 'respond' && touched < 0 && t >= 1.12) touched = 1.12
  if (activity === 'sleep' || activity === 'drowse' || activity === 'wake') return sleeping(t, touched, activity, phase)
  const scene = sceneOf(activity)
  const workTime = scene === 'translate' ? penTime(t, touched, stopped) : 0
  const script = scene === 'translate' ? pageScript(activity, workTime, writing) : null
  const cycle = t % 33
  // 每轮第二次只抬眼浅笑。刚点过她时略过紧接着的定时动作，免得连续笑两次。
  const quiet = cycle >= 21.7
  const scheduled = t - cycle + (quiet ? 21.7 : 5.3)
  const start = scene !== 'tablet' || activity === 'share' || activity === 'respond' ||
    inComments(activity) || Math.abs(touched - scheduled) < 3 ? -Infinity : scheduled
  const tap = t - touched
  const reaction = (offset, up, hold, end, strength = 1) =>
    max(strength * pulse(t - start - offset, up, hold, end), pulse(tap - offset, up, hold, end))
  const look = reaction(0, .52, 1.55, pauseSeconds)
  // 发梢晚一瞬跟上转头，在下一次招呼前和头一起停稳。
  const hairTurn = reaction(.10, .57, 1.58, 2.23)
  const attention = reaction(0, .19, 1.68, 2.24)
  // 用各张纸自己的周期安排换行时的眨眼。点击时尚未开始的眨眼随书写一起延后。
  const period = script?.diary || script?.draw ? 13 : activity === 'translate' ? 14 : 13.25
  function blink(offset) {
    const clock = script ? workTime : t
    let at = clock - clock % period + offset
    if (script) {
      at += stopped
      if (touched >= 0 && at >= touched) at += pauseSeconds
    }
    const overlaps = when => at >= when && at < when + 1.67
    return overlaps(start) || overlaps(touched) ? 0 : pulse(t - at, .082, .117, .25)
  }
  // 笑到最明显时上下眼睑沿同一条弧线相接，随后先睁眼，再低头。
  const delight = reaction(.74, .17, .52, .74, quiet ? 0 : 1)
  const focus = activity === 'view' || activity === 'subtitles'
  const write = activity === 'comment' || activity === 'draft'
  const time = t % 7.75
  // 回应时接着捧稳平板，避免刚伸出左手就被招呼打断、急退回边框。
  const reach = focus || activity === 'respond' ? 0 : pulse(time - .49, .45, 1.13, 1.62) * (1 - attention)
  const swipe = smooth((time - .99) / .49)
  const leg = t % 12.8
  const swing = (pulse(leg, .87, 2.93, 4.6) + .64 * pulse(leg - 7.94, .73, 2.32, 3.63)) * (1 - .87 * look)
  const kick = focus ? 0 : swing * (.5 - .5 * cos(leg * PI * 1.36))
  const breath = sin(t * 1.86) + .28 * sin(t * 3.21)
  // 先看清对方，目光落定以后才笑。移开视线时嘴角自然放松。
  const notice = reaction(.025, .25, .34, .72)
  const joy = reaction(.32, .67, .9, 1.62, quiet ? .49 : 1)
  const smile = .15 + .052 * sin(t * 1.17) + .716 * joy
  // gaze 是两眼同向移动的距离，单位与脸部绘图坐标一致。
  const gaze = .75 * sin(t * 1.18) + 6.8 * (attention - look) + 1.9 * reaction(.49, .29, .61, .99)
  const flick = reaction(.12, .16, .22, .56) - .34 * reaction(.48, .12, .19, .45)
  if (scene === 'quiet') {
    const p = quietMotion(activity, t, touched, { sleep: false, breath, intent: 0 })
    const free = 1 - p.look
    if (activity === 'idle') {
      // 远处像是有什么，先挑眉，鳍耳动过才轻轻笑一下。
      const time = t % 14.8
      p.notice = max(p.notice, .56 * free * pulse(time - .94, .32, .49, 1.12))
      p.smile += .26 * free * pulse(time - 3.86, .61, 1.12, 2.27)
    } else if (activity === 'confirm') {
      // 眼睛瞥一眼将要摊开的手心，再看回来等答复。
      const palm = free * pulse(t % 9.6 - 1.43, .23, .53, 1.23)
      p.down += .43 * palm
      p.gaze -= 6.8 * palm
      p.smile += .22 * free * p.beckon
    } else {
      p.gaze += free * (4.9 * p.gather - 3.8 * pulse(t - 2.01, .37, .63, 1.04))
    }
    p.notice = Math.min(1, p.notice)
    return p
  }
  if (scene === 'phone' || scene === 'laptop') {
    // 读完来信才眨眼。对照资料时视线从键盘抬到结果，停顿后再松眉。
    const at = activity === 'message' ? 3.63 : activity === 'reply' ? 2.1 : 2.47
    const p = deviceMotion(activity, t, {
      sleep: false, breath, look, hairTurn, close: max(blink(at), blink(7.32), blink(11.64), delight),
      smile, flick, notice, gaze, joy, delight,
    }, notified)
    const free = 1 - attention
    p.down *= free * (1 - .31 * p.read - (p.phone ? .12 * p.lift : .17 * p.doubleTap))
    p.intent = free * (p.laptop ? .33 * p.compose + .72 * p.read : .51 * p.compose * (1 - p.read))
    p.notice = Math.min(1, p.notice)
    p.smile = Math.min(1, p.smile * (1 - .59 * p.intent) + .28 * free * p.laptop * p.lift)
    return p
  }
  if (script) {
    const face = atDesk(activity, workTime, script)
    const pleased = (script.pleased ?? 0) * (1 - attention)
    const dream = (script.dream ?? 0) * (1 - attention)
    const rest = (1 - attention) * (activity === 'draw' ? 1 - script.present : 1)
    return { sleep: false, script, look, hairTurn, close: max(delight, dream, rest * max(...face.blink.map(blink))), breath,
      flick: flick + .48 * pleased, joy: joy + .59 * pleased, delight: max(delight, dream),
      gaze: gaze + (1 - attention) * face.gaze, down: (1 - attention) * face.down,
      notice: max(notice, (1 - attention) * face.notice), intent: (1 - attention) * face.intent,
      smile: smile * attention + face.smile * (1 - attention),
      kick: 0, swipe: 0, reach: 0, write: 0, focus: 0 }
  }
  const close = max(blink(1.8), blink(8.6), blink(11.98), delight)
  const down = (1 - attention) * (.75 + .078 * sin(1.19 * t))
  const p = { sleep: false, look, hairTurn, close, reach, swipe, kick, breath, smile, flick, notice, gaze, joy, delight,
    down, intent: 0, focus: Number(focus), write: Number(write), cradle: 0, present: 0, offer: 0, film: 0,
    tiltX: 0, tiltY: 0, tiltZ: 0, keyLift: 0, keySide: 0 }
  if (inComments(activity)) discussion(p, activity, penTime(t, touched, stopped), attention, tap)
  if (activity === 'browse') {
    // 先看指尖，视线随内容上滑。看清后才浅笑，留一点时间端详新画面。
    const finger = pulse(time - .52, .34, .57, .97) * (1 - attention)
    const follow = pulse(time - 1, .42, .66, 1.18) * (1 - attention)
    p.gaze += 5.4 * finger - 2.7 * follow
    p.down -= .35 * follow
    p.notice = max(notice, .54 * follow)
    p.smile += .33 * (1 - attention) * pulse(time - 1.56, .49, .73, 1.34)
    p.close = max(blink(2.72), blink(8.41), blink(11.36), delight)
  }
  if (focus) {
    // 停下划屏的手再捧近。视线从她的左边读向右边，换行时快些回到开头。
    p.cradle = smooth((t - .28) / .92) * (.936 + .06 * sin(t * 1.76)) * (1 - .68 * look)
    if (activity === 'subtitles') {
      const line = t % 2.12
      const scan = smooth((line - .13) / 1.59) - smooth((line - 1.84) / .26)
      p.gaze += (8 - 16 * scan) * p.cradle * (1 - attention)
      p.down = (1 - attention) * (.65 + .12 * scan)
      p.intent = .55 * p.cradle * (1 - attention)
      p.smile *= 1 - .8 * p.intent
    }
  }
  if (activity === 'share') {
    // 先找人，再把屏幕送出来。等对方看清才眯眼笑，收回后继续安静地捧着。
    const eyes = pulse(t - .14, .61, 3.6, 4.42)
    const lift = pulse(t - .29, .53, 3.31, 4.23)
    const grin = pulse(t - 1.66, .79, 1.28, 2.28)
    const pleased = pulse(t - 2.45, .2, .39, .66)
    p.look = max(look, eyes)
    p.hairTurn = max(hairTurn, pulse(t - .28, .61, 3.58, 4.39))
    p.notice = max(notice, pulse(t - .08, .21, .41, .82))
    p.gaze += 6 * (pulse(t - .035, .21, 3.5, 4.3) - eyes)
    p.down *= 1 - pulse(t - .025, .23, 3.62, 4.55)
    p.joy = max(joy, grin)
    p.smile = max(smile, .16 + .22 * eyes + .49 * grin)
    p.delight = max(delight, pleased)
    p.close = max(close * (1 - eyes), p.delight)
    p.flick += .52 * pulse(t - 1.72, .24, .31, .77)
    p.reach = p.swipe = p.kick = 0
    p.present = pulse(t - .88, 1.03, 2.52, 3.63)
    p.offer = pulse(t - 1.39, .68, 1.81, 2.49)
    p.cradle = .63 * lift * (1 - p.present)
    p.film = p.present * smooth((t - 1.15) / 2.75)
  }
  return p
}
