// 床边到书桌的连续表演。所有位置由秒数直接求得，暂停、拖动时间或换镜头不影响落脚。
import { Vector3 } from '../../spike3d/vendor/three.module.js'
import { arrival, blocking, phase } from './steps.mjs'
import { createRig, rotate } from './rig.mjs'
import { createHair } from './hair.mjs'
import { journal } from './journal.mjs'
import { walkFrame } from './walk.mjs'
import { placeCompanion } from './companion.mjs'
import { lifeRelease, pokeDuration } from './life.mjs'
import { lifeHands, lifePose, pokePose } from './life-pose.mjs'
import { performanceFrame } from './timeline.mjs'
import { createSocial } from '../social.mjs'
import { flatHand } from '../../desktop3d/desk-hands.mjs'

const scale = .2
const v = (x, y, z) => new Vector3(x, y, z)
const cue = [[.5, 'stand'], [arrival.turn, 'walk'], [arrival.stop, 'turn'], [arrival.seat, 'sit'],
  [arrival.desk, 'slide'], [10, 'reach'], [Infinity, 'write']]
const neutral = { hurry: 0, happy: 0, sleepy: 0, curious: 0 }
const blink = t => phase(t, 0, .077) * (1 - phase(t, .093, .21))

function upperBody(rig, t, pose, stylus, seconds, live, hair, motion, life) {
  const { sway, beat, active, sit, shift } = pose
  const { hurry, happy, sleepy, curious } = pose.mood ?? neutral
  const peek = (pose.probe ?? 0) + .54 * curious * active
  const { script, dock } = stylus
  const rest = live?.resting ?? 0
  const breath = Math.sin(seconds * 2.13)
  const cycle = Math.max(0, seconds - 9) % 13
  const reach = stylus.reach ?? phase(t, 8.32, 9.03)
  const bow = Math.sin(Math.PI * sit)
  const pull = Math.sin(Math.PI * shift)
  const look = pose.look ?? (1 - phase(t, .12, .68)) * (1 - (live?.social ? live.weight : rest))
  const turn = phase(t, 5, 5.55) * (1 - phase(t, 5.82, 6.39))
  const glance = (script.think + (stylus.raised ?? 0)) * reach
  const scan = (script.u - .5) * reach * (1 - dock)
  const tilt = .01 * breath + .04 * active + .26 * bow + .11 * pull + .097 * reach - .067 * glance + .09 * rest +
    .13 * hurry * active + .11 * sleepy + .15 * peek - .051 * happy * active + (life?.tilt ?? 0)
  // 迈左腿时左髋向前、左肩向后。上身小幅补偿侧倾，头部不跟着迈步大幅摆动。
  rig.orient('Hips', rotate(0, pose.twist ?? 0, .029 * sway))
  const shoulders = (.108 + .063 * happy - .041 * sleepy) * beat - .013 * sway + (pose.shoulders ?? .195 * look) +
    (life?.shoulders ?? 0)
  rig.orient('Spine', rotate(tilt, shoulders - .049 * reach, -.026 * sway))
  // 鲸鱼的喷水线在纸的远侧，先送右肩再转腕。手臂接近伸直时也留一点弯肘余量。
  const extend = phase(script.v, .41, .66) * (live ? reach * (1 - dock) : phase(t, 9.36, 9.75))
  rig.orient('ClavicleR', rotate(tilt, shoulders + reach * (.092 + .27 * extend) + (life?.extend ?? 0), -.026 * sway))
  const down = .14 + .12 * active + .43 * bow + (.79 - .55 * glance) * reach + .42 * rest + .26 * (stylus.nod ?? 0) +
    .37 * sleepy + .18 * peek - (.18 * happy + .14 * hurry) * active
  const follow = stylus.aside * (.12 + .20 * stylus.L.slide)
  const headYaw = .89 * look - .025 * beat - .34 * turn - .124 * dock * reach + .22 * scan + .16 * glance + follow + (life?.yaw ?? 0)
  const head = rotate(down * .286 + .014 * breath + (life?.pitch ?? 0), headYaw,
    .029 * sway + .084 * glance + .163 * peek + .051 * happy * beat + (life?.roll ?? 0))
  rig.orient('Head', head.clone())
  // 长发不随低头向前穿过肩膀。耳尖和头顶卷发落后半拍，再轻轻回弹。
  const flick = Math.sin(8.4 * seconds - .39) * (.025 + .047 * active) + .12 * look + .08 * glance
  hair(t, { head, headYaw, breath, flick, seconds, motion, strands: pose.strands })
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? 1 : -1
    rig.orient('Fin' + side, rotate(0, 0, sign * flick).multiply(head))
    rig.orient('Skirt' + side, rotate(-.105 * sign * beat, 0, -.042 * sway))
  }
  const close = blink(seconds - .33) + blink(seconds - 3.67) + blink(seconds - 6.71) +
    (seconds > 9.15 ? blink(cycle - 1.84) + blink(cycle - 5.84) + blink(cycle - 9.84) : 0)
  rig.expression({ close: Math.max(close, rest, .51 * sleepy, life?.close ?? 0), down: down + (life?.down ?? 0),
    notice: .8 * peek + (life?.notice ?? 0), bed: life, gaze: 7 * headYaw + 5 * scan + 5 * ((pose.eyes ?? look) - look),
    smile: Math.min(1, .19 + .43 * glance + .08 * breath + .19 * (stylus.pleased ?? 0) + .57 * happy + (life?.smile ?? 0)),
    sit, sweep: .76 * reach * dock, intent: .4 * reach * (1 - glance) })
}

function arms(rig, t, pose, stylus, desk, anchors, life) {
  const { cycle = 0, active, sit, shift } = pose
  const { hurry, happy, sleepy } = pose.mood ?? neutral
  const grip = { L: stylus.reach ?? phase(t, 8.3, 9.01), R: stylus.reach ?? phase(t, 8.48, 9.09) }
  const fold = phase(t, 6.61, 7.49), brace = phase(t, 7.7, 8.29)
  // 换笔画时只需抬腕。取笔离座时才让整条前臂脱离桌沿支撑。
  const penLift = Math.max(stylus.dock, stylus.raised ?? 0)
  const pull = phase(t, 6.58, 7.16) * (1 - phase(t, 7.85, 8.33))
  const free = 1 - phase(t, 6.4, 6.96)
  const plane = rig.root.worldToLocal(desk.position.clone())
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? 1 : -1
    const grab = grip[side]
    const settle = Math.sin(Math.PI * sit)
    // 手腕稍晚于肩头到达前后极点。向后摆时沿裙子外缘绕开腰结，向前摆时屈肘内收。
    const swing = sign * Math.cos(cycle - .27 - .15 * happy) * active * (1 - .47 * sleepy)
    // 赶路时屈肘提腕，开心时双臂随步子上扬，仍沿用自然放松的手型。
    const lift = active * (.42 * hurry + .16 * happy) + .09 * happy * swing
    const wrist = v(sign * (1.105 + .15 * settle), -1.06 + .28 * sit, .834 + .196 * sit + .30 * settle)
    const width = 1.315 - .108 * swing - .044 * swing ** 2 + active * (.105 * happy + .063 * hurry)
    wrist.lerp(v(sign * width, -1.06, .79 - .031 * active + (.351 + .047 * happy) * swing + .13 * hurry * active), free)
    // 俯身摸鲸鱼时，垂着的左手也顺势向前荡一点，让开后面的发尾。
    if (side === 'L' && life?.reach) wrist.z += .24 * life.reach
    wrist.lerp(v(sign * .72, -.581, 1.275), fold)
    wrist.lerp(v(sign * .93, -.139, 1.003 + .077 * shift), brace)
    wrist.lerp(stylus[side].wrist.clone().add(plane), grab)
    wrist.y += .20 * Math.sin(Math.PI * grab)
    const support = { y: plane.y + .213, weight: grab * (side === 'L' ? 1 : Math.max(1 - penLift, stylus.rest ?? 0)),
      free, back: Math.max(0, -swing) ** 2,
      bend: .372 - .04 * active - .152 * sign * pose.beat + lift,
      trail: .086 + (.147 * sign * Math.cos(cycle - .5) - .09) * active }
    rig.poseHand(side, wrist, stylus[side].palm, grab, fold, support)
    if (pull) {
      // 两掌从裙摆外侧下探。指腹以坐垫为参照，不能让凳子自己在地上滑。
      const seat = v(anchors.hip[0] - sign * .205, .3207, anchors.hip[2] + pose.back - .045)
      const hand = rotate(1.17, 0, 0).multiply(flatHand(side, .06))
      rig.hold(side, rig.root.worldToLocal(seat), hand, pull)
    }
  }
  rig.poseFingers(Math.max(fold, pull), stylus.open, grip.R * (1 - (stylus.rest ?? 0)), free)
}

export function createActor({ scene, model, anchors }) {
  const rig = createRig(model, scale)
  const route = blocking(anchors)
  const hair = createHair(rig, route)
  const book = journal(scene, anchors, scale)
  placeCompanion(scene)
  scene.add(rig.root)
  const social = createSocial({ scene, rig, anchors })
  const actor = { hip: v(), face: v(), tip: v(), state: 'stand', update }
  function update(seconds, playback) {
    const now = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
    // 伸手时接管并立刻点地，保留新落点，等肩和手腕收回再迈步。
    const walk = playback?.walk, until = playback?.gesture?.until
    const releasing = now >= until && now < until + lifeRelease
    const free = walk && walkFrame(releasing ? { ...walk, target: null } : walk, now, anchors)
    const life = free && lifePose(free, playback.gesture, now)
    const poked = now - playback?.poke?.at
    const reacting = poked >= 0 && poked < pokeDuration
    const live = !free && playback && performanceFrame(playback, now, social)
    // 自由走动时，取试演尚未靠近书桌的双臂与道具状态。行走姿势由实际脚步驱动。
    const t = free ? 1 : live?.route ?? now
    const pose = free?.pose ?? route(t), stylus = book.update(t, live)
    anchors.chair.position.z = pose.back
    rig.frame(pose.p, pose.yaw)
    upperBody(rig, t, pose, stylus, now, live, hair, live && playback.motion,
      pokePose(playback?.poke, now, life))
    rig.poseLeg('L', pose.L)
    rig.poseLeg('R', pose.R)
    arms(rig, t, pose, stylus, book.desk, anchors, life)
    lifeHands(rig, pose, life)
    social.update(live?.social ? live.action : null, live?.weight ?? 0, pokePose(playback?.poke, now))
    rig.root.updateMatrixWorld(true)
    actor.hip.copy(pose.p)
    actor.face.copy(rig.eyes())
    book.pen.getWorldPosition(actor.tip)
    actor.sit = pose.sit
    actor.shift = pose.shift
    actor.route = t
    actor.walk = free?.walk
    if (free) {
      actor.state = free.walk.moving ? 'walk' : life?.name ?? 'stand'
      return { fps: reacting ? 60 : free.fps, walk: free.walk }
    }
    actor.state = live?.weight ? live.action.activity : cue.find(([end]) => t < end)[1]
    return { fps: reacting ? 60 : live?.fps ?? (now < 11 || (now - 9) % 13 > 10.4 ? 60 : 30), event: live?.event }
  }
  // 所有图形资源均挂在场景树，由房间统一释放。没有计时器或后台加载。
  update(0)
  return actor
}
