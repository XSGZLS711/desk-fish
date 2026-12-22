// 桌边空手的三个片段。眼神、手势和重心分别计时，切换时可从任意一帧接上。
import { Euler, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { smooth } from './motion.mjs'

const ramp = (t, a, b) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d))
const blink = (t, a) => pulse(t, a, a + .09, a + .14, a + .29)
const { sin, PI } = Math

export function quietMotion(activity, t, touched, p) {
  // 不沿用平板定时抬头的时刻。只有点按才触发完整的对视和笑眼。
  const tap = t - touched
  const look = pulse(tap, 0, .49, 1.43, 2.26)
  const joy = pulse(tap, .27, .89, 1, 1.95)
  const delight = pulse(tap, .72, .92, 1.18, 1.48)
  const glance = pulse(tap, 0, .17, 1.54, 2.26)
  const blinkTime = t % 12.7
  const q = { ...p, quiet: 1, focus: 0, write: 0, reach: 0, swipe: 0, kick: 0,
    look, joy, delight, hairTurn: pulse(tap, .12, .64, 1.57, 2.21),
    flick: pulse(tap, .1, .26, .34, .63) - .28 * pulse(tap, .51, .67, .71, 1),
    notice: pulse(tap, .025, .23, .31, .65),
    close: Math.max(delight, (1 - glance) * Math.max(blink(blinkTime, 2.24), blink(blinkTime, 7.88),
      blink(blinkTime, 8.33), blink(blinkTime, 11.71))),
    smile: .163, gaze: 0, down: 0, tiltX: 0, tiltY: 0, tiltZ: 0, hop: 0,
    openL: 0, openR: 0, pat: 0, cheek: 0, offer: 0, beckon: 0, gather: 0, settle: 0,
    cheerL: 0, cheerR: 0, waveL: 0, waveR: 0 }
  if (activity === 'idle') {
    // 指尖轻点裙边，视线先飘向远处，过一会才跟着慢慢转头。
    const s = t % 14.8
    const follow = pulse(s, 1.1, 2.57, 5.36, 7.21)
    const far = pulse(s, .82, 1.36, 5.18, 6.02)
    q.gaze = -6.5 * far + 3.2 * pulse(s, 9.85, 10.26, 11.56, 12.5)
    q.down = .52 - .44 * follow + .34 * pulse(s, 8.8, 9.54, 11.35, 12.83)
    q.tiltX = -.08 - .14 * follow
    q.tiltY = .15 - .29 * follow
    q.tiltZ = .031 + .114 * follow - .07 * pulse(s, 9, 10, 11.48, 13.22)
    q.pat = (pulse(s, 8.98, 9.35, 9.41, 9.66) + .66 * pulse(s, 9.68, 9.89, 9.95, 10.17)) * (1 - look)
    q.kick = pulse(s, .2, 1.63, 4.32, 6.8) * (.43 - .43 * Math.cos(3.35 * s)) * (1 - look)
    q.flick += .41 * pulse(s, 3.73, 3.92, 4, 4.53)
  } else if (activity === 'confirm') {
    // 先歪头托腮，再把另一只手摊开，略等一等，眨眼后才慢慢放下。
    const s = t % 9.6
    q.cheek = pulse(s, .16, 1.31, 6.87, 8.26) * (1 - .54 * look)
    q.offer = pulse(s, 1.68, 2.64, 4.8, 6.12) * (1 - .47 * look)
    q.beckon = pulse(s, 3.38, 3.76, 3.84, 4.33) * (1 - look)
    q.openR = .91 * q.offer - .34 * q.beckon
    q.down = .33 - .28 * q.cheek
    q.tiltX = -.143 - .056 * q.offer
    q.tiltY = .304 + .04 * q.cheek
    q.tiltZ = -.023 - .153 * q.cheek
    q.flick += .52 * pulse(s, 1.33, 1.55, 1.59, 2.18)
    // 得到回应时收起摊手询问的表情，避免笑弯眼睛时仍然噘着嘴。
    q.notice += .62 * q.offer * (1 - glance)
    q.smile += .21 * q.offer
  } else {
    // 收肩蓄力，双手错开举起，踩着余势各挥一下。把手收在胸前，笑一会儿。
    const jump = pulse(t, .61, .99, 1.02, 1.46)
    const bounce = pulse(t, 1.53, 1.79, 1.81, 2.1)
    const laugh = pulse(t, .83, 1.04, 1.77, 2.21)
    const happy = ramp(t, .47, .98)
    q.gather = pulse(t, .14, .53, .58, .91)
    q.settle = ramp(t, 2.54, 3.41)
    q.cheerL = pulse(t, .49, 1.19, 2.04, 3.13)
    q.cheerR = pulse(t, .62, 1.31, 2.31, 3.23)
    q.waveL = sin((t - 1.01) * 8.6) * pulse(t, .95, 1.23, 1.96, 2.43)
    q.waveR = sin((t - 1.21) * 8.6) * pulse(t, 1.09, 1.43, 2.18, 2.57)
    q.openL = q.cheerL
    q.openR = q.cheerR
    q.hop = -.139 * q.gather + .061 * jump - .068 * pulse(t, 1.24, 1.46, 1.5, 1.69) + .048 * bounce
    q.kick = .89 * pulse(t, .68, 1.19, 1.28, 1.77) + .43 * pulse(t, 1.78, 2.07, 2.18, 2.84)
    q.tiltX = -.162 + .176 * q.gather - .052 * jump - .04 * happy
    q.tiltY = .31
    q.tiltZ = .05 - .041 * jump + .038 * bounce - .102 * happy
    q.smile += .59 * happy + .24 * laugh
    q.joy = Math.max(q.joy, happy * .64)
    q.notice += .84 * pulse(t, .03, .21, .37, .62)
    q.close = Math.max(q.close, laugh)
    q.delight = Math.max(q.delight, laugh)
    q.flick += .91 * jump - .21 * bounce
  }
  q.smile += (.91 - q.smile) * joy
  q.down *= 1 - glance
  q.gaze = q.gaze * (1 - glance) + 4.6 * (glance - look)
  // 欢呼时留出双臂走过的空间，即使中途被点到也不能低下头撞上手。
  q.tiltY = q.tiltY * (1 - look) - .09 * look * q.cheerL
  q.tiltX = q.tiltX * (1 - look) - (.112 - .042 * look) * q.cheerL
  q.tiltZ = q.tiltZ * (1 - look) + .104 * q.cheerL
  return q
}

const point = (x, y, z) => new Vector3(x, y, z)
const rotate = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))

export function quietArms(p, head, chin, base, hold) {
  const { pat, cheek, offer, beckon, gather, settle, cheerL, cheerR, waveL, waveR } = p
  const release = p.travel?.arms ?? 0
  for (const side of ['L', 'R']) {
    const left = side === 'L', sign = left ? 1 : -1
    const lift = left ? cheerL : cheerR
    const wave = left ? waveL : waveR
    const wrist = point(sign * .633, -.615 + .012 * p.breath, 1.25)
    const palm = rotate(0, -sign * 2.24, -sign * 1.64).multiply(rotate(0, -sign * .764, 0))
    if (left) {
      wrist.y += .138 * pat
      wrist.lerp(point(.77, -.225, .886).applyQuaternion(head).add(chin), cheek)
      wrist.x += .28 * sin(PI * cheek)
      wrist.z += .17 * sin(PI * cheek)
      const cradle = rotate(.04, .04, .67).multiply(rotate(0, 1.7, 0))
      palm.slerp(head.clone().multiply(cradle), cheek)
      wrist.lerp(point(.57, -.235, 1.13), settle)
      palm.slerp(rotate(-.41, .08, -.37).multiply(base.HandL), settle)
    } else {
      wrist.lerp(point(-.85, -.31 + .124 * beckon, 1.66), offer)
      palm.slerp(rotate(0, -2.03, -1.49 + .24 * beckon), offer)
    }
    wrist.lerp(point(sign * .54, -.34, 1.4), gather)
    wrist.lerp(point(sign * (1.88 + .15 * wave), 1.16 - .09 * wave, 1.71), lift)
    wrist.x += sign * .44 * sin(PI * lift)
    palm.slerp(rotate(0, 0, -sign * (.43 + .26 * wave)).multiply(rotate(0, -sign * 1.55, 0)), lift)
    // 其他道具即将出现时先收肘。托腮手向前离开脸颊，两掌均略抬高绕过膝盖。
    wrist.y += (.22 - .41 * lift) * sin(PI * release)
    wrist.z += .21 * sin(PI * release)
    hold(side, wrist, point(sign, -.57 + .26 * lift, .21 + .44 * lift), palm, 1, .073)
  }
}
