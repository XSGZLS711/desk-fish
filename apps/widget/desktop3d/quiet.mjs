// 空手站着的三个片段。眼神、手势和重心分别计时，切换时可从任意一帧接上。
// 01 的呼吸、眨眼和小动作在 idle.mjs，这里只给站姿、手势的位置和点按后的回应。
import { Euler, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { grips } from '../hands/grips.mjs'
import { aim } from '../hands/rig.mjs'
import { smooth } from './motion.mjs'
import { rubbing } from './sleep.mjs'
import { footing, nip } from './stand.mjs'
import { tracks } from './track.mjs'

const ramp = (t, a, b) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d))
const blink = (t, a) => pulse(t, a, a + .09, a + .14, a + .29)
const { sin, PI } = Math

// 小动作用到的姿势量，平时全为零。三个空手片段都带着它们，互相切换时一起淡入淡出。
export const still = Object.freeze({
  ...footing,
  calm: 0, // 1 时腰和发梢不再定时摇晃
  lean: 0, twist: 0, bend: 0, shrugL: 0, shrugR: 0,
  finL: 0, finR: 0, tuftX: 0, tuftZ: 0, hairX: 0, hairY: 0, hairZ: 0, tipX: 0, tipY: 0, tipZ: 0,
  leftX: 0, leftY: 0, leftZ: 0, rightX: 0, rightY: 0, rightZ: 0, // 手腕离开身前的距离
  riseL: 0, riseR: 0, trailL: 0, trailR: 0, fistL: 0, fistR: 0, // 掌心朝前、指尖拖在后面、握拳
  pinchL: 0, pinchR: 0, tugL: 0, tugR: 0, visor: 0, tear: 0, // 捏住裙边、向外提、手搭额前、眼角的泪
  start: 0, leap: 0, // 吓一跳：脸上先变，身子和两手随后弹起来
  swayX: 0, swayY: 0, swayZ: 0, turning: 0, // 垂着的手臂落在身子后面多少，身子转过去时又落后多少
  hangLX: 0, hangLY: 0, hangLZ: 0, hangRX: 0, hangRY: 0, hangRZ: 0, // 换重心时垂着的手各自换到哪里
  claspL: 0, claspR: 0, behindL: 0, behindR: 0, // 两手叠在身前，背在身后
})

// 庆祝时腿上的动作。收肩时屈膝蓄力，手往上甩的同时蹬地跳起，两脚在空中往后收，落地屈膝接住。
// 踩着余势右脚再跳一小下，左脚往后翘一会儿才放下。
const jump = tracks({
  squat: [[.1, 0], [.5, .27], [.62, .28], [.83, .045], [.95, .095], [1.09, .16], [1.2, .2], [1.46, .035], [1.6, .12], [1.78, .03], [1.92, .07],
    [2.03, .12], [2.3, .03], [2.7, .05], [3.05, 0]],
  push: [[.12, 0], [.55, -.09], [.86, .03], [1.2, -.05], [1.5, 0]],
  heelL: [[.6, 0], [.83, .27], [.94, .52], [1.06, .32], [1.15, 0], [1.6, 0], [1.76, .3], [2, 1.12], [2.3, 1.1], [2.62, .3], [2.8, 0]],
  heelR: [[.6, 0], [.83, .27], [.95, .52], [1.08, .32], [1.17, 0], [1.6, 0], [1.76, .24], [1.85, .36], [1.95, .2], [2.03, 0]],
  stepLY: [[.81, 0], [.94, .24], [1.08, 0], [1.72, 0], [1.98, .44], [2.32, .4], [2.74, 0]],
  stepRY: [[.82, 0], [.955, .24], [1.1, 0], [1.74, 0], [1.84, .1], [1.95, 0]],
  stepLZ: [[.84, 0], [.94, -.32], [1.05, 0], [1.72, 0], [2, -1.2], [2.3, -1.16], [2.66, 0]],
  stepRZ: [[.85, 0], [.955, -.32], [1.07, 0]],
  stepLX: [[1.72, 0], [2, .12], [2.3, .12], [2.66, 0]],
  shift: [[1.44, 0], [1.76, -.1], [2, -.18], [2.32, -.17], [2.92, 0]],
  // 蹬地时裙边和发梢往下坠，落下来时向外鼓起，着地后再垂下。
  flare: [[.62, 0], [.84, -.03], [1.05, .13], [1.24, .05], [1.38, -.03], [1.56, 0], [1.77, -.025], [1.94, .1], [2.14, -.02], [2.36, 0]],
  tipX: [[.64, 0], [.85, -.06], [1.07, .17], [1.27, .05], [1.44, -.05], [1.62, 0], [1.79, -.04], [1.96, .11], [2.2, -.04], [2.5, 0]],
  hairX: [[.64, 0], [.85, -.012], [1.07, .04], [1.27, .01], [1.44, -.012], [1.62, 0], [1.79, -.01], [1.96, .028], [2.2, -.01], [2.5, 0]],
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
    smile: .163, gaze: 0, down: 0, tiltX: 0, tiltY: 0, tiltZ: 0,
    openL: 0, openR: 0, cheek: 0, offer: 0, beckon: 0, gather: 0, settle: 0,
    cheerL: 0, cheerR: 0, waveL: 0, waveR: 0 }
  if (activity === 'confirm') {
    // 先歪头托腮，再把另一只手摊开，略等一等，眨眼后才慢慢放下。
    const s = t % 9.6
    q.cheek = pulse(s, .16, 1.31, 6.87, 8.26) * (1 - .54 * look)
    q.offer = pulse(s, 1.68, 2.64, 4.8, 6.12) * (1 - .47 * look)
    q.beckon = pulse(s, 3.38, 3.76, 3.84, 4.33) * (1 - look)
    q.down = .1 - .06 * q.cheek
    q.tiltX = -.32 - .03 * q.offer
    q.tiltY = .304 + .04 * q.cheek
    q.tiltZ = -.023 - .153 * q.cheek
    // 歪头时重心放在右脚上，左膝松着。摊手时往你这边探一点。
    q.shift = -.02 - .065 * q.cheek - .02 * q.offer
    q.heelL = .1 * q.cheek
    q.lean = -.06 + .07 * q.offer
    q.flick += .52 * pulse(s, 1.33, 1.55, 1.59, 2.18)
    // 得到回应时收起摊手询问的表情，避免笑弯眼睛时仍然噘着嘴。
    q.notice += .62 * q.offer * (1 - glance)
    q.smile += .21 * q.offer
  } else if (activity === 'celebrate') {
    // 收肩蓄力，双手错开举起，踩着余势各挥一下。把手收在胸前，笑一会儿。
    const up = pulse(t, .61, .99, 1.02, 1.46)
    const bounce = pulse(t, 1.53, 1.79, 1.81, 2.1)
    const laugh = pulse(t, .83, 1.04, 1.77, 2.21)
    const happy = ramp(t, .47, .98)
    for (const key in jump) q[key] = jump[key](t)
    q.gather = pulse(t, .06, .58, .6, .97)
    q.settle = ramp(t, 2.54, 3.41)
    q.cheerL = pulse(t, .46, 1.21, 2.04, 3.13)
    q.cheerR = pulse(t, .57, 1.33, 2.31, 3.23)
    q.waveL = sin((t - 1.01) * 8.6) * pulse(t, .95, 1.23, 1.96, 2.43)
    q.waveR = sin((t - 1.21) * 8.6) * pulse(t, 1.09, 1.43, 2.18, 2.57)
    // 收在胸前时松松地握着拳，手快举到头才张开，这样甩上去的只是手臂。
    q.fistL = .72 * pulse(t, .16, .62, .86, 1.2)
    q.fistR = .72 * pulse(t, .16, .62, .98, 1.32)
    q.openL = .8 * pulse(t, .92, 1.27, 2.04, 2.9)
    q.openR = .8 * pulse(t, 1.04, 1.39, 2.31, 3.05)
    q.lean = -.06 + .05 * q.gather
    q.tiltX = -.33 + .28 * q.gather - .03 * up
    q.tiltY = .31
    q.tiltZ = .05 - .041 * up + .038 * bounce - .102 * happy
    q.smile += .59 * happy + .24 * laugh
    q.joy = Math.max(q.joy, happy * .64)
    q.notice += .84 * pulse(t, .03, .21, .37, .62)
    q.close = Math.max(q.close, laugh)
    q.delight = Math.max(q.delight, laugh)
    q.flick += .91 * up - .21 * bounce
  } else {
    // 发呆和待机小动作：抬头挺胸站着，手放在身侧，平视着你，头略歪一点。
    q.calm = 1
    q.tiltX = -.4
    q.tiltY = .17
    q.tiltZ = .075
    q.lean = -.08
    q.shrugL = q.shrugR = -.15
    q.shift = -.03
    q.smile = .34
  }
  // 被点到：先微微一缩，再一惊，脚跟弹起来，肩膀一耸，两手往外一扬，耳朵竖直。认出是你才落回来笑。
  // 正蹦着庆祝时本来就在半空，不再另外吓一跳。
  const calm = activity === 'celebrate' ? q.settle : 1
  q.start = calm * pulse(tap, .05, .17, .3, .64)
  q.leap = calm * pulse(tap, .07, .31, .35, .8)
  q.squat += .05 * pulse(tap, 0, .07, .08, .18) + .045 * pulse(tap, .5, .64, .68, .95)
  for (const side of ['L', 'R']) {
    q['heel' + side] = Math.max(q['heel' + side], .36 * q.leap)
    q['shrug' + side] += .8 * q.leap
    q['fin' + side] += .42 * q.start
  }
  q.smile += (.91 - q.smile) * joy
  q.down *= 1 - glance
  q.gaze = q.gaze * (1 - glance) + 4.6 * (glance - look)
  // 欢呼时留出双臂走过的空间，即使中途被点到也不能低下头撞上手。
  q.tiltY = q.tiltY * (1 - look) - .09 * look * q.cheerL
  q.tiltX = q.tiltX * (1 - .65 * look) - (.112 - .042 * look) * q.cheerL
  q.tiltZ = q.tiltZ * (1 - look) + .104 * q.cheerL
  return q
}

const point = (x, y, z) => new Vector3(x, y, z)

// 站着时两手垂在裙子两侧，挂在两边的肩上。
export const home = { L: grips.restL, R: grips.restR }
const shoulder = { L: point(.622, -.025, .49), R: point(-.622, -.025, .49) }

// 手从垂着到指尖朝上要翻过大半圈，直接转过去，中途往哪边翻全看差那么一两度。
// 所以路上先经过一个半路的朝向 via：要用掌心朝自己或朝上时，指尖先向前、掌心朝里；要把掌心亮给你看时，掌心先朝下；
// 手搭到额前时，从身侧亮着掌心抬上去。
const inward = [[.12, -.05, .99], [-.95, -.3, .1]], under = [[.55, .1, .83], [0, -1, .1]], outside = [[.7, .7, .15], [-.21, 0, .98]]
function through(palm, side, via, to, k) {
  if (k <= 0) return
  const halfway = aim(side, ...via)
  palm.slerp(halfway, k).slerp(halfway.slerp(to, k), k)
}

// 捏东西时拇指和食指的指尖碰在一起的地方，用左手手掌的坐标，右手镜像。
const fingertips = [.234, .389, .079]

// chest 和 skirt 把站直时的一点换到此刻跟着上身、跟着裙子走到的位置。
export function quietArms(p, { head, chin, torso, chest, hips, skirt }, hands, hold) {
  const { cheek, offer, beckon, settle, cheerL, cheerR, waveL, waveR } = p
  const release = p.travel?.arms ?? 0
  for (const side of ['L', 'R']) {
    const left = side === 'L', sign = left ? 1 : -1
    const lift = left ? cheerL : cheerR
    const wave = left ? waveL : waveR
    const rise = left ? p.riseL : p.riseR, trail = left ? p.trailL : p.trailR
    const away = left ? [p.leftX, p.leftY, p.leftZ] : [p.rightX, p.rightY, p.rightZ]
    const at = home[side], hand = hands[side]
    const wrist = point(sign * (at.wrist[0] + away[0]), at.wrist[1] + away[1], at.wrist[2] + away[2])
    // free 是手离开身侧多远，loose 是手臂还有多松地垂着。放在身侧时肘尖朝后，抬起来时朝下、朝外。
    const free = smooth(Math.hypot(...away)), busy = left ? Math.max(cheek, settle, p.bed?.hand ?? 0) : offer
    const clasp = left ? p.claspL : p.claspR, behind = left ? p.behindL : p.behindR
    // 手还在背后就要庆祝：先从两边绕出来，直接往上举，不挤到胸前去蓄力。
    const gather = p.gather * (1 - behind) ** 2
    const loose = 1 - Math.max(free, busy, gather, lift, release, clasp, behind)
    const pole = point(sign * at.elbow[0], at.elbow[1], at.elbow[2])
      .lerp(point(sign, -.5 + .19 * lift, -.1 + .75 * lift), 1 - Math.min(1, loose + clasp + behind))
    const palm = aim(side, at.fingers, at.palm)
    // 手一抬起来就松开，往下落时手指拖在后面、仍是舒展的，之后再看要握住还是张开。
    hand.set('rest').toward('relaxed', free)
      .toward('offer', .85 * trail)
      .toward('fist', p['fist' + side], { roll: .4 })
      .toward('spread', p['open' + side], { roll: .4, lead: -1 })
      .toward('flat', .45 * rise * p['open' + side])
    // 换个站姿：叠到身前时手从围裙外面绕过去，背到身后时从裙子旁边绕过去，过了裙子才把指尖转向里面。
    for (const [name, k, way, late] of [['clasp', clasp, [.05, .06, .26], 0], ['behind', behind, [.5, .1, 0], .3]]) {
      if (!k) continue
      const to = grips[name + side], arc = sin(PI * k)
      wrist.lerp(point(sign * to.wrist[0], to.wrist[1], to.wrist[2]), k).add(point(sign * way[0], way[1], way[2]).multiplyScalar(arc))
      palm.slerp(aim(side, to.fingers, to.palm), smooth((k - late) / (1 - late)))
      pole.lerp(point(sign * to.elbow[0], to.elbow[1], to.elbow[2]), k)
      if (name === 'clasp') hand.toward('clasp', k)
    }
    // 伸懒腰时掌心朝着看她的人举起，五指伸直，放下时手腕先走，指尖拖在后面。
    through(palm, side, under, aim(side, [.42, .9, .1], [left ? .2 : -.2, .05, .97]), rise)
    through(palm, side, under, aim(side, [.62, .72, .26], [.05, -.35, .93]), trail)
    pole.lerp(point(sign, -.2, -.22), Math.max(rise, trail))
    // 吓一跳时两手往外上方弹开，五指张着。叠着或背着的手不松开，跟着肩膀往上一提。
    wrist.y += .13 * p.leap * (clasp + behind)
    const jolt = p.leap * loose
    if (jolt) {
      wrist.add(point(sign * .26, .3, .12).multiplyScalar(jolt))
      palm.slerp(aim(side, [.93, .3, .2], [-.2, -.62, -.76]), jolt)
      hand.toward('spread', .9 * jolt)
    }
    if (left) {
      // 笑完把手贴在胸前，肘垂在身侧。
      wrist.lerp(point(.47, -.31, 1.07), settle)
      through(palm, side, inward, aim('L', [-.87, .42, .1], [-.1, -.03, -.99]), settle)
      pole.lerp(point(.8, -1, -.6), settle)
      hand.toward('relaxed', .5 * settle)
    } else {
      wrist.lerp(point(-.85, -.31 + .124 * beckon, 1.66), offer)
      through(palm, side, inward, aim('R', [.442 - .021 * beckon, .081 + .234 * beckon, .893], [-.22 - .08 * beckon, .97, -.08 - .2 * beckon]), offer)
      pole.lerp(point(-.25, -1, -.2), offer) // 掌心要朝上，肘就得垂在身侧，不然小臂拧过头。
      hand.toward('offer', offer).add({ Index: [16, 20], Middle: [18, 22], Ring: [16, 20], Little: [12, 16] }, beckon)
    }
    // 蓄力时两个小拳头收在胸前，手腕挺着，不往下耷拉。
    wrist.lerp(point(sign * .54, -.34, 1.4), gather)
    through(palm, side, inward, aim(side, [-.64, .43, .63], [-.6, .1, -.79]), gather)
    wrist.lerp(point(sign * (1.94 + .15 * wave), 1.16 - .09 * wave, 1.78), lift)
    wrist.x += sign * .28 * sin(PI * lift)
    // 放下时手臂先走，掌心晚一点才转回来。
    const swing = .75 + .26 * wave
    through(palm, side, under, aim(side, [sin(swing), Math.cos(swing), 0], [0, 0, 1]), lift * (1.6 - .6 * lift))
    // 以上都是站直时的位置，弯腰、后仰和呼吸时跟着上身走。
    // 垂着的手臂挂在肩上：只跟着肩移动、跟着身子转，不跟着歪。身子先动，手慢半拍才荡过去，手腕又比手臂再慢一点。
    const about = new Quaternion(0, torso.y, 0, torso.w).normalize()
    const hanging = wrist.clone().sub(shoulder[side])
    const drift = point(p.swayX, p.swayY, p.swayZ).add(point(hanging.z, 0, -hanging.x).multiplyScalar(p.turning))
    drift.add(left ? point(p.hangLX, p.hangLY, p.hangLZ) : point(-p.hangRX, p.hangRY, p.hangRZ))
    drift.add(point(sign * .02, .034, .012).multiplyScalar(p.breath)) // 吸气时肩膀抬起来，手跟着往上、往外一点。
    hanging.add(drift).setLength(hanging.length() * .4 + .6 * wrist.distanceTo(shoulder[side]))
    chest(wrist).lerp(hanging.applyQuaternion(about).add(chest(shoulder[side].clone())), loose)
    const trailing = new Quaternion().setFromEuler(new Euler(-.9 * drift.z, 0, .9 * drift.x))
    palm.premultiply(torso.clone().slerp(about.clone().multiply(trailing), loose))
    // 胯往这边移、裙摆荡过来时，裙子把垂着的手往外推，指尖也撇开一点，不陷进布里。
    if (loose > 0) {
      const out = point(sign * .9, 0, .43).applyQuaternion(hips), cloth = skirt(side, point(sign * at.wrist[0], at.wrist[1], at.wrist[2]))
      const sink = cloth.sub(wrist).dot(out) + .12, push = .5 * (sink + Math.hypot(sink, .04)) * loose
      wrist.addScaledVector(out, push)
      palm.premultiply(new Quaternion().setFromAxisAngle(point(0, 0, sign), .6 * push))
    }
    // 背着的手搭在后腰的裙子上，胯往哪边移，手也跟过去大半。
    if (behind) {
      const [x, y, z] = grips['behind' + side].wrist, on = point(sign * x, y, z)
      wrist.addScaledVector(skirt(side, on.clone()).sub(chest(on)), .7 * behind)
    }
    pole.applyQuaternion(torso)
    // 屈膝礼：手垂在身侧，拇指和食指朝下捏住裙面上的一点，往外提的时候布和手指一起走。
    const pinch = left ? p.pinchL : p.pinchR, tug = left ? p.tugL : p.tugR
    if (pinch) {
      // 往外提时小臂斜出去，手指跟着偏一点，手腕才不用拧到头。
      const down = aim(side, [-.12 + .3 * tug, -.95 + .06 * tug, .08 + .44 * tug], [-.66, .05 - .25 * tug, -.75]).premultiply(hips)
      const cloth = skirt(side, point(...nip.at.map((x, i) => (i ? 1 : sign) * (x + nip.pull[i] * tug))))
      wrist.lerp(cloth.sub(point(sign * fingertips[0], fingertips[1], fingertips[2]).applyQuaternion(down)), pinch)
      // 路上离开裙子一点，指尖不从花边里穿过去。
      wrist.x += sign * .1 * sin(PI * pinch)
      wrist.z += .06 * sin(PI * pinch)
      palm.slerp(down, pinch)
      pole.lerp(point(sign, -.1, -.6), pinch)
      hand.toward('pinch', ramp(pinch, .5, 1))
    }
    // 碰到脸的几处位置跟着头走。
    if (left) {
      if (p.bed) rubbing(hand, wrist, palm, p.bed, head, chin, (to, k) => through(palm, side, inward, to, k))
      pole.y -= (p.bed?.hand ?? 0) * (1 - .75 * (p.bed?.cover ?? 0))
      // 托腮：手肘朝下，手掌兜着下巴边，食指尖轻轻点着脸颊，其余三指松松地拢着。
      wrist.lerp(point(.78, -.26, .835).applyQuaternion(head).add(chin), cheek)
      wrist.x += .28 * sin(PI * cheek)
      wrist.z += .17 * sin(PI * cheek)
      through(palm, side, inward, head.clone().multiply(aim('L', [-.7, .71, .05], [-.33, -.36, -.87])), cheek)
      pole.lerp(point(.35, -1, .1), cheek)
      hand.toward('cheek', cheek)
      if (p.visor) {
        // 手搭在额前往远处看。抬起和放下时指尖朝上，从鬓发外侧绕过去，不挡脸。
        wrist.lerp(point(.84, .7, 1).applyQuaternion(head).add(chin), p.visor)
        const pass = sin(PI * p.visor)
        wrist.x += .4 * pass
        wrist.z += .04 * pass
        through(palm, side, outside, head.clone().multiply(aim('L', [-.78, .56, .3], [-.2, -.73, -.65])), p.visor)
        pole.lerp(point(1, .05, .1), p.visor)
        pole.lerp(point(.55, -1, -.05), .8 * pass) // 手先往上走，手肘随后才抬开。
        hand.toward('visor', p.visor)
      }
    }
    // 其他道具即将出现时先收肘。托腮手向前离开脸颊，两掌均略抬高，让开正在抬起的膝盖。
    wrist.y += (.22 - .41 * lift) * sin(PI * release)
    wrist.z += .21 * sin(PI * release)
    hold(side, wrist, pole, palm, 1, .073)
  }
}
