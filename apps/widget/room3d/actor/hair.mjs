// 小屋专用的发束跟随。骨骼控制整体走向，发梢与鬓角在局部弯曲。
import { Float32BufferAttribute } from '../../spike3d/vendor/three.module.js'
import { shapeLocks } from './locks.mjs'
import { rotate } from './rig.mjs'
import { arrival, phase } from './steps.mjs'

// 固定步长的阻尼弹簧。入场路线预先算完，自由行走按同一个频率逐步推进。
export const hairRate = 60
function spring(frequency, damping) {
  let angle = 0, speed = 0
  return target => {
    speed += ((target - angle) * frequency ** 2 - 2 * damping * frequency * speed) / hairRate
    angle += speed / hairRate
    return angle
  }
}

export function hairMotion(initial) {
  const mid = spring(14, .77), end = spring(10, .67)
  const twist = spring(12, .78), curl = spring(9, .73)
  const rise = spring(18, .73), wave = spring(14, .67)
  const trail = spring(8, .72), ripple = spring(12, .74)
  let previous = initial
  return pose => {
    const { sway, beat, active } = pose
    const delta = previous.yaw - pose.yaw
    const spin = Math.atan2(Math.sin(delta), Math.cos(delta)) * hairRate
    const lift = (pose.p.y - previous.p.y) * hairRate
    // 身体向支撑脚移时先拖住发束，转弯时外侧卷尖再追上。落脚的起伏带动发尾展开。
    const roll = mid(-.046 * sway + .019 * beat)
    const turn = twist(.129 * Math.tanh(.49 * spin) + .032 * beat)
    const bounce = rise(.16 * lift)
    const tail = end(1.23 * roll), fan = curl(turn), arc = wave(bounce)
    const sweep = trail(1.64 * tail - .79 * fan)
    const float = ripple(.097 * active + 2.3 * arc)
    previous = pose
    return [roll, tail, turn, fan, bounce, arc, active, sweep, float]
  }
}

function walking(route) {
  const advance = hairMotion(route(0))
  const frames = []
  for (let i = 0; i <= Math.ceil((arrival.stop + 1) * hairRate); i++) {
    frames.push(advance(route(Math.min(i / hairRate, arrival.stop))))
  }
  const values = []
  return t => {
    const u = Math.min(t * hairRate, frames.length - 2), i = Math.floor(u)
    const fade = 1 - phase(t, arrival.stop + .7, arrival.stop + .95)
    const a = frames[i], b = frames[i + 1]
    for (let k = 0; k < a.length; k++) values[k] = (a[k] + (b[k] - a[k]) * (u - i)) * fade
    return values
  }
}

// 鬓角和中分共用网格，形变从耳下向末端渐增，贴脸和额前的部分不动。
// 右鬓原有第一个通道由拿笔手势控制，新增通道只追加在其后。
function temple(mesh, side) {
  const g = mesh.geometry, p = g.attributes.position
  const delta = new Float32Array(3 * p.count)
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    const weight = phase(Math.abs(p.getX(i)), .51, .84) * phase(y, .97, .04)
    delta[3 * i] = side * .043 * weight
    delta[3 * i + 1] = .016 * weight
    delta[3 * i + 2] = -.054 * weight
  }
  g.morphTargetsRelative = true
  const targets = g.morphAttributes.position ??= []
  const index = targets.length
  targets.push(new Float32BufferAttribute(delta, 3))
  mesh.updateMorphTargets()
  return amount => { mesh.morphTargetInfluences[index] = amount }
}

export function createHair(rig, route) {
  const sample = walking(route)
  const locks = shapeLocks(rig.root)
  const sides = [
    { sign: 1, bone: 'CurlL', tip: temple(rig.root.getObjectByName('03__中分与左鬓角'), 1) },
    { sign: -1, bone: 'CurlR', tip: temple(rig.root.getObjectByName('07__右鬓角'), -1) },
  ]
  return (t, { head, headYaw, breath, flick, seconds, motion, strands }) => {
    // 跟随时可能停在凳子前，也可能起身退回此处。把收步时刻留在可暂停的演出
    // 时钟上，切换试演或重建场景后不会重新甩发。试演只按自身的路线时间采样。
    if (motion && t < arrival.stop) motion.stopAt = seconds + (arrival.stop - t)
    const at = motion && t >= arrival.stop ? arrival.stop + Math.max(0, seconds - (motion.stopAt ?? -Infinity)) : t
    const [roll, tail, turn, curl, bounce, wave, active, sweep, float] = strands ?? sample(at)
    const bow = Math.sin(Math.PI * phase(t, arrival.stop, arrival.seat))
    const settle = Math.sin(Math.PI * phase(t, arrival.stop + .18, arrival.seat + .17))
    const pull = Math.sin(Math.PI * phase(t, arrival.seat, arrival.desk))
    const pitch = .014 * breath - .035 * bow
    const yaw = .32 * headYaw
    // 落座途中先让卷尖掠过坐垫后缘，再沿凳后落下。起身时沿原路收回。
    locks(sweep, float + .36 * settle * settle)
    rig.orient('Hair', rotate(pitch + .028 * active + .41 * bounce, yaw + turn, roll))
    rig.orient('HairEnd', rotate(.047 * active + .9 * wave + .052 * settle - .032 * pull,
      curl, tail + .008 * breath))
    const fan = .024 * active + .67 * wave + .066 * settle - .021 * pull
    for (const { sign, bone, tip } of sides) {
      const swing = .32 * tail + .72 * roll + sign * fan
      rig.orient(bone, rotate(
        pitch + .057 * active + .048 * settle + .66 * bounce + sign * (.4 * turn + .33 * tail),
        yaw + .53 * curl + .38 * turn - sign * wave, swing))
      // 两鬓只允许从脸侧向外掀起，回落到原位为止。
      const flutter = .48 * active + sign * (6 * roll + 1.7 * turn) + 3 * bounce + .35 * bow
      tip(phase(flutter, 0, 1.1))
    }
    rig.orient('Ahoge', rotate(.71 * flick + 1.4 * bounce, turn * .44, 1.58 * roll + .02 * breath).multiply(head))
  }
}
