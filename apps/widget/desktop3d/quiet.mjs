// 桌边空手的三个片段。眼神、手势和重心分别计时，切换时可从任意一帧接上。
// 01 的呼吸、眨眼和小动作在 idle.mjs，这里只给坐姿、手势的位置和点按后的回应。
import { Euler, Matrix4, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { smooth } from './motion.mjs'
import { rubbing } from './sleep.mjs'

const ramp = (t, a, b) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d))
const blink = (t, a) => pulse(t, a, a + .09, a + .14, a + .29)
const { sin, PI } = Math

// 小动作用到的姿势量，平时全为零。三个空手片段都带着它们，互相切换时一起淡入淡出。
export const still = Object.freeze({
  calm: 0, // 1 时腰、发梢和脚尖不再定时摇晃
  lean: 0, twist: 0, bend: 0, shrugL: 0, shrugR: 0,
  finL: 0, finR: 0, tuftX: 0, tuftZ: 0, hairX: 0, hairY: 0, hairZ: 0, tipX: 0, tipY: 0, tipZ: 0,
  leftX: 0, leftY: 0, leftZ: 0, rightX: 0, rightY: 0, rightZ: 0, // 手腕离开裙边的距离
  riseL: 0, riseR: 0, trailL: 0, trailR: 0, fistL: 0, fistR: 0, // 掌心朝前、指尖拖在后面、握拳
  pinchL: 0, pinchR: 0, tugL: 0, tugR: 0, visor: 0, tear: 0, // 捏住花边、向外提、手搭额前、眼角的泪
})

export function quietMotion(activity, t, touched, p) {
  // 不沿用平板定时抬头的时刻。只有点按才触发完整的对视和笑眼。
  const tap = t - touched
  const look = pulse(tap, 0, .49, 1.43, 2.26)
  const joy = pulse(tap, .27, .89, 1, 1.95)
  const delight = pulse(tap, .72, .92, 1.18, 1.48)
  const glance = pulse(tap, 0, .17, 1.54, 2.26)
  const blinkTime = t % 12.7
  const q = { ...p, ...still, quiet: 1, focus: 0, write: 0, reach: 0, swipe: 0, kick: 0,
    look, joy, delight, hairTurn: pulse(tap, .12, .64, 1.57, 2.21),
    flick: pulse(tap, .1, .26, .34, .63) - .28 * pulse(tap, .51, .67, .71, 1),
    notice: pulse(tap, .025, .23, .31, .65),
    close: Math.max(delight, (1 - glance) * Math.max(blink(blinkTime, 2.24), blink(blinkTime, 7.88),
      blink(blinkTime, 8.33), blink(blinkTime, 11.71))),
    smile: .163, gaze: 0, down: 0, tiltX: 0, tiltY: 0, tiltZ: 0, hop: 0,
    openL: 0, openR: 0, cheek: 0, offer: 0, beckon: 0, gather: 0, settle: 0,
    cheerL: 0, cheerR: 0, waveL: 0, waveR: 0 }
  if (activity === 'confirm') {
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
  } else if (activity === 'celebrate') {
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
  } else {
    // 发呆和待机小动作：两手搭在裙边，稍稍低着头。
    q.calm = 1
    q.down = .52
    q.tiltX = -.08
    q.tiltY = .15
    q.tiltZ = .031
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

// 裙边上的手腕。小动作的手腕路线按左手写，右手沿身体中线镜像。
export const lap = Object.freeze([.633, -.615, 1.25])

// 手掌坐标里 Y 指向指根，掌心在左手的 +X、右手的 -X。给出指尖和掌心各朝哪边即可。
function open(sign, fingers, facing) {
  const y = point(sign * fingers[0], fingers[1], fingers[2]).normalize()
  const x = point(sign * facing[0], facing[1], facing[2])
  x.addScaledVector(y, -x.dot(y)).normalize().multiplyScalar(sign)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
}

export function quietArms(p, head, chin, base, hold) {
  const { cheek, offer, beckon, gather, settle, cheerL, cheerR, waveL, waveR } = p
  const release = p.travel?.arms ?? 0
  for (const side of ['L', 'R']) {
    const left = side === 'L', sign = left ? 1 : -1
    const lift = left ? cheerL : cheerR
    const wave = left ? waveL : waveR
    const rise = left ? p.riseL : p.riseR, trail = left ? p.trailL : p.trailR
    const wrist = point(sign * (lap[0] + (left ? p.leftX : p.rightX)),
      lap[1] + (left ? p.leftY : p.rightY) + .012 * p.breath, lap[2] + (left ? p.leftZ : p.rightZ))
    const pole = point(sign, -.57 + .26 * lift, .21 + .44 * lift)
    const palm = rotate(0, -sign * 2.24, -sign * 1.64).multiply(rotate(0, -sign * .764, 0))
    // 伸懒腰时掌心朝前举起，放下时手腕先走，指尖拖在后面。
    palm.slerp(open(sign, [-.12, .96, .1], [-.2, .05, .97]), rise)
    palm.slerp(open(sign, [.62, .72, .26], [.05, -.35, .93]), trail)
    pole.lerp(point(sign, -.2, -.22), Math.max(rise, trail))
    // 屈膝礼：手腕在上，食指和拇指朝下捏住花边，向外提的时候小臂也跟着打开。
    const pinch = left ? p.pinchL : p.pinchR, tug = left ? p.tugL : p.tugR
    if (pinch) {
      wrist.lerp(point(sign * ((left ? .95 : .9) + .25 * tug), -.71 + .15 * tug, 1.09 + .03 * tug), pinch)
      wrist.x += sign * .1 * sin(PI * pinch)
      palm.slerp(open(sign, [-.34 - .12 * tug, -.9, .22], [-.72, .2, -.62]), pinch)
      pole.lerp(point(sign, -.1, -.3), pinch)
    }
    if (left) {
      if (p.bed) rubbing(wrist, palm, p.bed, head, chin)
      pole.y -= .25 * (p.bed?.hand ?? 0)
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
      // 手搭在额前往远处看。位置跟着头，抬起和放下时从鬓发外侧绕过去。
      if (p.visor) {
        wrist.lerp(point(-.82, .8, 1.02).applyQuaternion(head).add(chin), p.visor)
        const pass = sin(PI * p.visor)
        wrist.x -= .3 * pass
        wrist.z += .06 * pass
        palm.slerp(head.clone().multiply(open(sign, [-.9, .24, .36], [.08, -.9, -.36])), p.visor)
        pole.lerp(point(-1, -.42, .16), p.visor)
        pole.lerp(point(-.55, -1, -.05), .8 * pass) // 手先往上走，手肘随后才抬开。
      }
    }
    wrist.lerp(point(sign * .54, -.34, 1.4), gather)
    wrist.lerp(point(sign * (1.88 + .15 * wave), 1.16 - .09 * wave, 1.71), lift)
    wrist.x += sign * .44 * sin(PI * lift)
    palm.slerp(rotate(0, 0, -sign * (.43 + .26 * wave)).multiply(rotate(0, -sign * 1.55, 0)), lift)
    // 其他道具即将出现时先收肘。托腮手向前离开脸颊，两掌均略抬高绕过膝盖。
    wrist.y += (.22 - .41 * lift) * sin(PI * release)
    wrist.z += .21 * sin(PI * release)
    hold(side, wrist, pole, palm, 1, .073)
  }
}
