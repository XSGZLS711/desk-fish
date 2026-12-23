// 手机、小电脑都取自 Tripo 的私有生成结果。这里只控制已有部件的旋转、位置与手指动作。
import { Euler, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { smooth } from './motion.mjs'
import { group } from './props.mjs'
import { flatHand } from './desk-hands.mjs'
import { grips } from '../hands/grips.mjs'
import { place } from '../hands/rig.mjs'

const point = (x, y, z) => new Vector3(x, y, z)
const turn = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))
const ramp = (t, a, b) => smooth((t - a) / (b - a))
const beat = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d))
const { sin, cos, PI } = Math

export function deviceMotion(activity, t, p, notified = false) {
  const busy = 1 - p.look
  const laptop = activity === 'research'
  const replying = activity === 'reply'
  const state = {
    ...p, phone: Number(!laptop), laptop: Number(laptop), write: 0, focus: 0, swipe: 0, reach: 0, kick: 0,
    doubleTap: 0, read: 0, compose: 0, thumbs: 0, tapL: 0, tapR: 0, lift: 0, tiltX: 0, tiltY: 0, tiltZ: 0,
  }
  if (laptop) {
    // 敲一组关键词，滑动触控板。逐行对照两个结果，歪头想一想才换下一组。
    const s = t % 11.8
    const type = (beat(s, .14, .5, 2.13, 2.52) + beat(s, 7.5, 7.76, 8.7, 9.08)) * busy
    const read = beat(s, 2.49, 3.22, 5.4, 6.17) + beat(s, 8.94, 9.51, 10.69, 11.51)
    const think = beat(s, 5.61, 6.23, 6.72, 7.4) * busy
    const line = (s - 3.22) % 1.14
    state.read = read * busy
    state.tapR = type * (.5 + .5 * sin(21.6 * s + .51 * cos(s * 3)))
    state.tapL = type * (.5 - .5 * sin(23.7 * s))
    state.compose = type
    state.lift = think
    state.doubleTap = (beat(s, 2.12, 2.58, 3.06, 3.36) + beat(s, 8.86, 9.32, 9.57, 9.95)) * busy
    state.gaze += (7.8 * beat(line, .04, .86, .9, 1.14) - 3.6) * state.read - 7.8 * think
    state.tiltX = .089 * type - .19 * think
    state.tiltY = .133 * busy - .23 * think
    state.tiltZ = .113 * think - .039 * type
    state.down = .93 * busy - .74 * think
    state.notice += .46 * think
    state.smile += .24 * beat(s, 10.15, 10.56, 10.97, 11.47) * busy
    state.flick += .38 * beat(s, 6.37, 6.51, 6.62, 6.98)
    return state
  }
  // 收信只响两下。第一下先动鳍耳，第二下才举起手机。回复时两个拇指轮流点按。
  const s = t % 7.6
  // 换场已听过提示时，手机落到掌中就读信，避免脸和肩膀再抖一次。
  const buzz = replying || notified ? 0 : beat(t, .15, .23, .29, .38) - .79 * beat(t, .42, .51, .54, .68)
  const raised = replying ? .74 - .33 * beat(s, 3.51, 4.22, 4.59, 5.32)
    : ramp(t, .45, 1.28) - .48 * ramp(t, 3.09, 4.1)
  const read = replying ? beat(s, 2.03, 2.52, 3.4, 4.06) : beat(t, 1.28, 1.68, 2.88, 3.74)
  const typing = replying ? (beat(s, .53, .86, 1.89, 2.26) + beat(s, 4.81, 5.14, 6.49, 6.91)) * busy : 0
  state.doubleTap = buzz * busy
  state.lift = raised * (1 - .55 * p.look)
  state.read = read * busy
  state.compose = Number(replying)
  // 不打字时拇指搭在机身侧边。要打字了先伸到屏幕上方，停下来再收回去。
  state.thumbs = replying ? (beat(s, .12, .55, 2.05, 2.52) + beat(s, 4.38, 4.83, 6.72, 7.2)) * busy : 0
  state.tapR = typing * (.5 + .5 * sin(17.9 * s + .5 * cos(s * 4)))
  state.tapL = typing * (.5 - .5 * sin(18.4 * s))
  state.gaze += busy * (3.95 + read * (6.3 * ramp(s, 1.76, 2.5) - 4.2) - 3.79 * typing)
  state.tiltX = -.09 * raised + .044 * typing
  state.tiltY = (.32 - .137 * state.compose) * busy
  state.tiltZ = -.112 * state.read + .053 * typing + .024 * buzz
  state.kick = (replying ? .27 * read : .69 * beat(t, 2.52, 2.94, 3, 3.62)) * busy
  state.down = (.99 - .16 * raised - .32 * Math.abs(buzz)) * busy
  state.notice += .91 * Math.abs(buzz) + .27 * state.read
  state.flick += .87 * buzz
  state.smile += (replying ? .27 * read : .53 * beat(t, 2.39, 2.99, 3.54, 4.51)) * busy
  return state
}

// 两部设备都以导出时的尺寸为准。腕的落点放在道具局部坐标系里，取放时再让肘部跟随。
// grasp 是拿手机用哪一套握法。灯塔画室的手机小一号，手指要多弯一些，用 handset。
export function devices(root, models, grasp = 'phone') {
  const phone = models?.phone, laptop = models?.laptop
  const lid = laptop?.getObjectByName('Lid')
  if (phone) { phone.name = '手机'; root.add(phone) }
  if (laptop) {
    laptop.name = '小电脑'
    root.add(laptop)
    // 沿用平板背面的鲸鱼徽记，贴合原稿上略向后仰的屏盖。
    const sticker = group(lid, '电脑贴花')
    sticker.rotation.x = .159
    sticker.scale.set(1.55, 1.55, 1)
    sticker.position.set(0, .54, .16)
    for (const mesh of root.getObjectByName('Tablet').children) {
      if (!mesh.name.startsWith('鲸鱼_')) continue
      const copy = mesh.clone()
      copy.name = '贴纸_' + mesh.name
      copy.material = mesh.material.clone()
      copy.material.color.set(mesh.name.endsWith('眼睛') ? 0x253663 : 0xe5faff)
      sticker.add(copy)
    }
  }
  return (p, hands, hold) => {
    const { release = 0, arms = 0, slide = 0, grip = 0, arriving } = p.travel ?? {}
    if (phone) phone.visible = !!p.phone && release < 1
    if (laptop) laptop.visible = !!p.laptop && release < 1
    if (!p.phone && !p.laptop) return
    if (p.phone) {
      const buzz = p.doubleTap, type = p.compose
      const tilt = .141 - .04 * type
      const origin = point(.395 - .312 * type + .031 * buzz, -.617 + .297 * p.lift + .021 * p.breath, 1.683 - .021 * type - .054 * p.lift)
      const axis = turn(tilt - .126 * p.lift, .324 - .173 * type + .077 * buzz, -.107 + .077 * type + .09 * buzz)
      if (phone) {
        // 一角先点到水面，向右滑走。来信则打一个小旋，从右侧溅起的水珠里蹦出来。
        const arc = sin(PI * ramp(release, .17, 1))
        phone.position.copy(origin).add(point(.85 * arc + .59 * release, .079 * sin(PI * arms) - 3.53 * release,
          1.4 * ramp(release, 0, .31)))
        phone.quaternion.copy(axis).multiply(turn(-.34 * release, (arriving ? 1 : -.68) * arc, -.81 * release))
      }
      for (const side of ['L', 'R']) {
        const sign = side === 'L' ? 1 : -1
        const { at: wrist, turn: facing } = place(side, grips[grasp]), typing = place(side, grips[grasp + 'Type'])
        const over = (p.thumbs ?? 0) * (1 - ramp(arms, 0, .24))
        wrist.lerp(typing.at, over)
        facing.slerp(typing.turn, over)
        // 两手一高一低，指尖在机背错开。取放时先往两侧让出机身。
        wrist.add(point(sign * .29 * ramp(arms, 0, .46), -.036 * sign, .095 * ramp(arms, 0, .14) * (1 - .5 * over)))
          .applyQuaternion(axis).add(origin)
        const palm = axis.clone().multiply(facing)
        // 拇指从侧边到屏幕上方要绕过机身的棱，半路先往外张开一点。
        hands[side].set(grasp).toward(grasp + 'Type', over).toward(grasp + 'Tap', p['tap' + side] * (1 - ramp(arms, 0, .06)), { only: ['Thumb'] })
          .add({ Thumb: [-25, 0, 0, 0] }, sin(PI * over))
        if (side === 'R') {
          // 读完把空出的手从膝边绕到手机另一侧。落手时指腹贴着边框，不掠过背盖。
          const idle = point(-.71, -.727 + .007 * p.breath, 1.235)
          const approach = ramp(type, 0, .78)
          wrist.lerp(idle, 1 - approach)
          wrist.addScaledVector(point(-1, 0, .1).applyQuaternion(axis), .29 * sin(PI * type))
          wrist.y += .087 * sin(PI * type)
          palm.slerp(flatHand('R', .72), 1 - approach)
          hands.R.toward('lap', 1 - approach)
        }
        hold(side, wrist, point(sign, -.57, .21), palm, 1, .005)
      }
      return
    }
    // 转轴在键盘远端。手先离开键盘，随后合盖，机身越过两膝再向水面滑下。
    const shut = ramp(grip, .35, 1)
    const center = point(-.31, -.833 + .008 * p.breath, 2.236)
    const axis = turn(.03, -.31, -.009)
    if (laptop) {
      laptop.position.copy(center).add(point(.58 * slide, .076 * sin(PI * slide) - 3.11 * release, 1.63 * slide))
      laptop.quaternion.copy(axis).multiply(turn(-.167 * slide, -.21 * slide, .106 * sin(PI * release)))
      lid.rotation.x = -1.658 * shut
    }
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? 1 : -1
      const off = Math.min(1, grip * 1.25)
      const tap = p['tap' + side] * (1 - off)
      // 正在滑动触控板时先抬指回到键区，再向外收肘，避开围裙和合下来的屏盖。
      const slideFinger = side === 'R' ? p.doubleTap * (1 - ramp(grip, 0, .29)) : 0
      const { at: wrist, turn: typing } = place(side, grips['keys' + side]), pad = place(side, grips.trackpad)
      wrist.y += .045 * (1 - p.compose) - .012 * tap
      wrist.lerp(pad.at, slideFinger)
      wrist.x += sign * .74 * off
      wrist.y += .057 * p.read * (1 - slideFinger) + .234 * off + .114 * p.lift
      wrist.z += .048 * p.compose - (.1 + .2 * sign) * off
      wrist.applyQuaternion(axis).add(center)
      if (side === 'R') wrist.z += .162 * Math.sin(Math.PI * off)
      const palm = axis.clone().multiply(typing.slerp(pad.turn, slideFinger))
      // 食指和中指轮着敲，手掌几乎不动。
      hands[side].set('keys').toward('keyTap', tap).toward('trackpad', slideFinger)
      const elbow = point(sign, -.46 - .46 * off + .62 * slideFinger, .07 - .42 * off + .36 * slideFinger)
      hold(side, wrist, elbow, palm, 1, .011)
    }
  }
}
