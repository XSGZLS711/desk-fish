// 每件道具有各自的取放路径。脚边的浪单独计时，贯穿两段道具动作。
import { motion, smooth } from './motion.mjs'
import { sceneOf } from './routine.mjs'
import { surf } from './surf.mjs'
import { blendPages, putDown } from './pages.mjs'

const seconds = { sleep: 2.28, translate: 2.21, tablet: 1.54, quiet: 1.26, phone: 1.48, laptop: 2.16 }
const mix = (a, b, k) => a + (b - a) * k
const step = (t, a, b) => smooth((t - a) / (b - a))
const { min } = Math

export function between(a, b, k, paper = k) {
  if (!k) return a
  if (k >= 1) return b
  const p = { ...b }
  for (const key in b) {
    if (typeof b[key] === 'number') p[key] = mix(a[key] ?? 0, b[key], k)
  }
  // 脸，和平时的站法占了多少，各是单独的一组数。
  for (const part of ['face', 'base']) if (a[part] || b[part]) {
    p[part] = {}
    for (const key in { ...a[part], ...b[part] }) p[part][key] = mix(a[part]?.[key] ?? 0, b[part]?.[key] ?? 0, k)
  }
  if (a.script && b.script) p.script = blendPages(a.script, b.script, paper)
  if (a.bed || b.bed) {
    p.bed = {}
    for (const key of ['rise', 'hand', 'scrub', 'cover', 'brush', 'stretch', 'reachR', 'nod', 'yawn']) {
      p.bed[key] = mix(a.bed?.[key] ?? 0, b.bed?.[key] ?? 0, k)
    }
    // 掩嘴时被打断，先沿原手势落下。腕部不必在半空同时反转回揉眼姿势。
    if (!b.bed?.hand) p.bed.cover = a.bed?.cover ?? 0
  }
  if (a.foam && !b.foam && 4.5 * k < 1) p.foam = popped(a.foam, 4.5 * k)
  // 做到一半被点到，先睁开眼一惊、看过来，不等手放下。
  if (p.quiet) {
    for (const key of ['look', 'notice', 'joy', 'start']) p[key] = Math.max(p[key], b[key])
    p.close = mix(p.close, b.close, b.look)
  }
  // 叠着或背着的手先放回身侧，再去做别的。背着的手直接往身前走会从裙子里穿过去。
  if (p.quiet) for (const key of held) if (a[key] > b[key]) p[key] = mix(a[key], b[key], smooth(min(1, 1.15 * k)))
  // 站着的脚要换地方时，先抬起来再落下，不贴着地面滑过去。
  if (p.quiet) for (const foot of ['stepL', 'stepR']) {
    const far = Math.hypot((a[foot + 'X'] ?? 0) - b[foot + 'X'], (a[foot + 'Z'] ?? 0) - b[foot + 'Z'])
    p[foot + 'Y'] += .32 * far * Math.sin(Math.PI * k)
  }
  return p
}

const held = ['claspL', 'claspR', 'behindL', 'behindR']

// 吹泡泡时被打断，飘着的几个一起破掉，不会凭空消失。
const popped = (foam, k) => foam.map(bubble => ({ ...bubble, burst: Math.max(bubble.burst, k) }))

// start 是离场前的姿势。小动作做到一半时传进来的是函数，按离场后的秒数给出还在滑动的姿势。
export function passage(activity, start = motion(0, -Infinity, activity)) {
  const kind = sceneOf(activity)
  const leaving = typeof start === 'function' ? start : () => start
  // 从熟睡转去工作要先睁眼坐起。已经醒着时直接松手，避免再伸一次懒腰。
  const wake = kind === 'sleep' ? motion(9, -Infinity, 'wake') : null
  const endpoint = leaving(0)
  const prepare = kind === 'sleep' ? 1.12 - .82 * (endpoint.bed?.rise ?? 0)
    + .53 * Math.max(endpoint.bed?.hand ?? 0, endpoint.bed?.stretch ?? 0, endpoint.bed?.brush ?? 0) : 0
  // 伸懒腰、掩嘴、叉腰时手抬着，提着裙边、背着手时手离得远，换场慢一点，免得两臂一下子甩过来。
  const back = kind === 'quiet' ? Math.max(endpoint.behindL, endpoint.behindR) : 0
  const raised = kind === 'quiet' ? Math.max(.8 * back, endpoint.raiseL, endpoint.raiseR, endpoint.bed?.hand ?? 0,
    .6 * endpoint.pinchL, .6 * endpoint.pinchR) : 0
  const pace = seconds[kind] + .4 * raised
  const duration = prepare + pace
  const timing = kind === 'laptop' ? seconds.translate : kind === 'phone' || kind === 'quiet' ? seconds.tablet : seconds[kind]
  function frame(elapsed, arriving, beat) {
    const endpoint = leaving(Math.max(0, elapsed)), ready = wake ?? endpoint
    if (elapsed <= 0) return endpoint
    const t = Math.max(0, elapsed - prepare) * timing / pace
    const cue = (a, b) => step(t, a, b)
    const p = { ...between(endpoint, ready, prepare ? smooth(elapsed / prepare) : 1) }
    const sleep = kind === 'sleep', desk = kind === 'translate' || kind === 'laptop'
    const bodies = sleep ? cue(1.12, 2.21) : desk ? cue(.76, 2.14) : cue(.15, 1.48)
    // 空手站着时手垂在身侧，要走的路长一些，早点动身，不用赶。背着的手等绕出来了再往前伸，指尖才不会蹭进裙子。
    const arms = sleep ? cue(.23, .84) : desk ? cue(.54, 1.13) : kind === 'quiet' ? cue(.08 + .2 * back, .9 + .1 * back) : cue(.19, .87)
    const release = sleep ? cue(.48, 1.94) : desk ? cue(1.22, 2.16) : cue(.41, 1.4)
    const sink = sleep ? cue(.98, 2.12) : desk ? cue(.88, 1.76) : release
    const ripple = sleep ? cue(.36, 1.16) : desk ? cue(.48, 1.24) : cue(.06, .85)
    const grippingPage = p.script?.picking || p.script?.turning
    if (grippingPage) p.script = putDown(p.script, cue(0, .53))
    // 笔座和松指各有一段加减速，不在同一小段时间里叠用两次缓动。
    const grip = desk && !grippingPage ? (kind === 'laptop' ? cue(0, .57) : Math.min(1, t / .63)) : 0
    const attention = sleep ? cue(0, .64) : desk ? cue(0, .48) : cue(0, .33)
    const tracking = sleep ? cue(.52, 1.21) * (1 - cue(1.53, 2.18)) * (arriving ? 1 : -1) : 0
    const bob = Math.sin(Math.PI * bodies)
    for (const key of ['look', 'notice', 'joy', 'delight', 'hairTurn', 'flick', 'close', 'reach', 'kick',
      'intent', 'parted', 'round', 'laugh']) {
      p[key] *= 1 - attention
    }
    // 脸上的表情也收回来，耳朵跟着表情抬起垂下，换场的前后两边才接得上。
    if (p.face) p.face = Object.fromEntries(Object.entries(p.face).map(([key, much]) => [key, much * (1 - attention)]))
    // 小动作抬起的手跟着松开。睡前揉眼、伸懒腰已在上面坐起时放下。
    if (p.bed && !sleep) {
      p.bed = { ...p.bed, hand: p.bed.hand * (1 - arms), yawn: p.bed.yawn * (1 - attention) }
    }
    // 站着的时候先微微屈膝，再借着浪坐上去。回来时脚先着地，膝盖接住身子再站直。
    // 叠着或背着的手先放回身侧。
    if (kind === 'quiet') {
      p.squat += .085 * cue(0, .34) * (1 - cue(.36, .8))
      for (const key of held) p[key] *= 1 - cue(0, .74)
    }
    if (p.tear) p.tear *= 1 - attention
    if (p.foam) p.foam = popped(p.foam, attention)
    p.breath *= 1 - bodies
    p.down = mix(p.down, .66, attention)
    p.gaze = mix(p.gaze, 8 * tracking, attention)
    p.smile = mix(p.smile, .18, attention)
    if (sleep && arriving) {
      // 鲸鱼回到腿上，先低头迎它，再把脸靠下去。入睡前不再抬头看一次观众。
      const hug = step(elapsed, 0, prepare * .72) * (1 - cue(.18, .93))
      p.down = mix(p.down, .87, hug)
      p.smile += .19 * hug
      p.snuggle += .51 * hug
      p.close = endpoint.close * (1 - step(elapsed, .2, prepare + .42))
    }
    const wave = surf((duration - elapsed) * (arriving ? 1 : -1), beat)
    // 提示已经响起后若临时改去桌前或床上，从同一个交接点逐渐放下双腿。
    if (wave.perch && (sleep || desk)) wave.perch = bodies
    // 眼睛先找到鲸鱼或纸船，再跟着转头。困了就只眯眼，不再蹦起来。
    p.gaze = mix(p.gaze, wave.listen == null ? wave.glance * 9.8 : 10 - 6 * wave.follow, wave.peer)
    p.down *= 1 - .86 * Math.max(wave.tuck, wave.surprise, wave.listen ?? 0)
    p.close = Math.max(p.close, wave.close)
    p.delight = Math.max(p.delight, wave.close * wave.laugh)
    p.flick += .93 * wave.splash - .41 * wave.follow
    p.notice = Math.max(p.notice, wave.surprise)
    const question = wave.question ?? (.89 * wave.surprise)
    const laugh = wave.laugh * (1 - question)
    p.round = Math.max(p.round, question)
    p.laugh = Math.max(p.laugh, laugh)
    p.parted = Math.max(p.parted, .93 * question, laugh)
    p.smile = Math.max(0, Math.min(1, p.smile + .78 * laugh - .14 * wave.surprise))
    p.travel = { kind, arriving, bodies, arms, release, sink, grip, ripple, tracking, bob, wave,
      // 平板靠近时，托住底角的一侧早一点合拢，另一只手等平板落稳再扶住。
      catchR: kind === 'tablet' && arriving ? cue(.191, .808) : arms,
      catchL: kind === 'tablet' && arriving ? cue(.12, .83) : arms,
      lower: kind === 'tablet' ? cue(0, .45) : 0,
      slide: desk ? cue(.94, 1.57) : 0, lift: desk ? cue(.48, .85) : 0,
      clear: desk ? cue(kind === 'laptop' ? .86 : 1.15, 1.82) : 0,
      push: desk ? cue(.53, .91) * (1 - cue(1.01, 1.43)) : 0 }
    return p
  }
  return { kind, activity, duration, frame }
}
