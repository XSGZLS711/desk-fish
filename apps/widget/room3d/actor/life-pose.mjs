// 生活动作只在双脚站稳后接手。动作与步态共用一个秒钟，暂停、重建场景和转镜头都不另起计时。
import { Vector3 } from '../../spike3d/vendor/three.module.js'
import { flatHand } from '../../desktop3d/desk-hands.mjs'
import { rotate } from './rig.mjs'
import { phase, limitHeight } from './steps.mjs'
import { lifeDurations, lifeRelease, lifeTargets, pokeDuration } from './life.mjs'

export function lifePose(frame, gesture, now) {
  if (!gesture || frame.walk.moving || !frame.walk.reachable) return
  const { name, at, until = Infinity } = gesture
  const target = lifeTargets[name]
  const { pose } = frame
  if (target && (Math.hypot(pose.x - target.x, pose.z - target.z) > .001 ||
      Math.cos(pose.yaw - target.yaw) < .9999)) return
  const t = Math.min(now, until) - at
  const weight = 1 - phase(now - until, 0, lifeRelease)
  if (t < 0 || !weight || !Object.hasOwn(lifeDurations, name)) return
  if (t >= lifeDurations[name] && name !== 'bed') return
  const pulse = (a, b, c, d) => weight * phase(t, a, b) * (1 - phase(t, c, d))
  const action = { name, t, weight }
  frame.fps = t >= lifeDurations[name] && until === Infinity ? 6 : 60
  if (name === 'stretch') {
    // 先松膝低头吸气，再向两侧展开手臂、扬起脸，左右手错开一点落下。
    const dip = pulse(0, .39, .40, 1.17)
    const arch = pulse(.42, 1.85, 2.87, 4.45)
    pose.p.y -= .028 * dip + .014 * pulse(3.28, 4.05, 4.14, 5)
    action.pitch = .15 * dip - .31 * arch
    action.tilt = .13 * dip - .16 * arch
    action.roll = .060 * arch * Math.sin(t * 2.14)
    action.close = pulse(.07, .58, 2.71, 3.63)
    action.yawn = pulse(.41, 1.47, 2.41, 3.11)
    action.smile = .38 * pulse(2.64, 3.48, 4.03, 5)
  } else if (name === 'window') {
    // 视线先追一边的雨，再抬头越过窗棂看向另一侧。
    const gaze = pulse(.12, 1.24, 5.82, 7)
    action.yaw = .38 * pulse(.15, 1.46, 2.04, 3.62) - .47 * pulse(2.61, 4.49, 5.51, 6.94)
    action.shoulders = .24 * action.yaw
    action.pitch = -.20 * gaze - .13 * pulse(2.56, 3.67, 4.43, 5.9)
    action.roll = -.12 * pulse(3.08, 4.33, 5.22, 6.84)
    action.smile = .36 * gaze
    action.notice = .62 * gaze
  } else if (name === 'plush') {
    const reach = pulse(.28, 1.53, 3.60, 4.82)
    const look = pulse(0, .82, 3.92, 5)
    const stroke = pulse(1.42, 1.8, 1.91, 2.56) + pulse(2.66, 3.04, 3.18, 3.77)
    action.reach = reach
    action.stroke = stroke
    action.yaw = -.30 * look
    action.pitch = .32 * look + .065 * stroke
    action.down = .5 * look
    action.tilt = .39 * reach
    action.shoulders = -.06 * reach
    action.extend = .61 * reach
    action.smile = .62 * look
    pose.p.x += .105 * Math.sin(pose.yaw) * reach
    pose.p.z += .105 * Math.cos(pose.yaw) * reach
    pose.p.y -= .026 * reach
    limitHeight(pose.p, pose.L, pose.R, pose.yaw, pose.sway, pose.active)
  } else {
    const drowsy = weight * phase(t, .35, 3.78)
    action.yawn = pulse(.23, 1.06, 1.59, 2.47)
    action.close = Math.max(drowsy, pulse(.31, .9, 1.81, 2.52))
    action.pitch = .23 * drowsy - .18 * action.yawn
    action.tilt = .11 * drowsy
    action.roll = -.13 * drowsy
    pose.p.y -= .013 * drowsy
  }
  return action
}

// 被戳时缩一下肩、歪头笑。睡着时只嘟囔着晃晃头，不睁眼。结果与生活动作的同名分量相加，
// 双手、双脚和手里的东西仍由原来的动作决定。
export function pokePose(poke, now, base) {
  const t = now - poke?.at
  if (!(t >= 0 && t < pokeDuration)) return base
  const pulse = (a, b, c, d) => phase(t, a, b) * (1 - phase(t, c, d))
  const flinch = pulse(0, .13, .17, .52), tilt = pulse(.12, .46, .82, pokeDuration)
  const react = poke.asleep
    ? { roll: .10 * tilt, pitch: .05 * flinch, shoulders: .03 * tilt }
    : { tilt: .05 * flinch, pitch: .09 * flinch - .06 * tilt, roll: .15 * tilt, shoulders: .06 * tilt,
      close: .85 * pulse(.02, .10, .14, .34), smile: .55 * tilt, notice: .5 * tilt }
  const pose = { ...base }
  for (const [key, value] of Object.entries(react)) pose[key] = (pose[key] ?? 0) + value
  return pose
}

// 手腕落点以肩下方的髋心为原点，以米为单位。沿用原指节、袖口与双臂的逆向运动学。
export function lifeHands(rig, pose, action) {
  if (!action) return
  const { name, t, weight, reach, stroke } = action
  const hold = (side, x, y, z, palm, amount) => {
    const wrist = new Vector3(x, y, z).applyQuaternion(rig.root.quaternion).add(pose.p)
    rig.hold(side, rig.root.worldToLocal(wrist), palm, amount)
  }
  if (name === 'stretch') {
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? 1 : -1
      const time = t - (side === 'L' ? .16 : 0)
      const lift = phase(time, .38, 1.77) * (1 - phase(time, 2.86, 4.47))
      const open = phase(time, .18, .88) * (1 - phase(time, 3.78, 4.73))
      const arc = -1.02 + 1.81 * lift
      const palm = rotate(-arc - .18, sign * .18, -sign * .12).multiply(flatHand(side, -.60))
      hold(side, sign * (.133 + .205 * Math.cos(arc)), .219 + .202 * Math.sin(arc), .123 + .016 * lift, palm, weight * open)
    }
  } else if (name === 'plush' && reach) {
    const palm = rotate(.16 - .05 * stroke, -.12, 0).multiply(flatHand('R', 0))
    hold('R', -.135, .190 - .028 * stroke, .361, palm, reach)
  }
}
