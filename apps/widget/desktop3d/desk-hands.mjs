// H3.5 的手掌坐标。Y 沿掌心向指根，右手的 -X 朝掌心，Z 朝拇指。
// 从原有持板动作出发，每节给出弯曲、侧展和绕指转动的弧度。
import { Euler, Matrix4, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { smooth } from './motion.mjs'

const v = (x, y, z) => new Vector3(x, y, z)
const turn = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z))
const basis = (x, y, z) => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))
const tripod = {
  Index: [[.262, .418], [.342, .16]], Middle: [[.433], [.58]],
  Thumb: [[.136, -.454, -.379], [-.216]], Ring: [[.34, -.10, .10], [.48]], Little: [[.39, -.18, .26], [.52]],
}
const loose = {
  Index: [[-.298, .418], [-.098, .16]], Middle: [[-.057, -.17, -.04], [.07]],
  Thumb: [[.621, -.334, -.259], [.004]], Ring: [[.11, -.21], [.12]], Little: [[.26, -.32], [.15]],
}
const press = {
  Index: [[-.455, .10], [-.29]], Middle: [[-.52, .03], [-.36]],
  Thumb: [[-.944, .36], [-.16]], Ring: [[-.22, -.075], [-.29]], Little: [[.04, -.21], [-.24]],
}

// 把握笔、松笔、扶纸姿势烘成关节的局部旋转，播放时只在相邻姿势间插值。
export function handLibrary(bones, base) {
  function form(side, angles) {
    const pose = {}
    for (const [finger, joints] of Object.entries(angles)) {
      joints.forEach(([bend, fan = 0, twist = 0], i) => {
        const key = finger + '0' + (i + 1) + side
        const local = base[key].clone().invert().multiply(base['Hand' + side])
        const delta = turn(0, 0, side === 'R' ? bend : -bend).multiply(turn(fan, twist, 0))
        pose[key] = bones[key].quaternion.clone().multiply(local.clone().multiply(delta).multiply(local.invert()))
      })
    }
    return pose
  }
  const grip = form('R', tripod), open = form('R', loose), left = form('L', press), right = form('R', press)
  function apply(pose, weight) {
    if (!weight) return
    for (const [key, q] of Object.entries(pose)) bones[key].quaternion.slerp(q, weight)
  }
  return (hands, arms, restR, restL) => {
    apply(right, restR)
    apply(left, restL)
    if (!hands) return
    apply(grip, 1 - arms)
    apply(open, hands.open * (1 - arms))
    apply(right, hands.rest * (1 - arms))
    apply(left, 1 - arms)
    for (const { fingers, weight } of hands.edges) apply(fingers, weight * (1 - arms))
  }
}

const vertical = v(0, 1, 0)
const sidePalm = basis(v(-1, 0, 0), v(0, 0, 1), vertical)
const flatPalm = basis(v(0, -1, 0), v(0, 0, 1), v(-1, 0, 0))
// 指腹之间的笔轴和笔尖，用手腕局部坐标记录。转腕、移行时始终保持这条轴。
const shaft = v(.6223, -.3838, 1).normalize()
const tip = v(-.23955, .34086, 0).addScaledVector(shaft, -.345)
const cradle = turn(0, -.64, 0).multiply(sidePalm).multiply(turn(.07, 0, 0))
cradle.premultiply(new Quaternion().setFromUnitVectors(shaft.clone().applyQuaternion(cradle), v(-.166, .986, 0).normalize()))

export function flatHand(side, yaw = .48) {
  const q = turn(0, -yaw, 0).multiply(flatPalm).multiply(turn(0, -.148, -.143))
  if (side === 'R') q.set(q.x, -q.y, -q.z, q.w)
  return q
}

export function guidePen(pen, dock, release) {
  // 一笔里的短折靠转腕抵消，笔尖移到下一行时才让前臂跟上。
  const yaw = .18 + .62 * (pen.position.x + .2) - .55 * pen.position.z
  const palm = turn(0, yaw, 0).multiply(sidePalm).multiply(turn(.08, 0, 0)).slerp(cradle, dock)
  pen.quaternion.setFromUnitVectors(vertical, shaft.clone().applyQuaternion(palm))
  // 手指先松开。退腕和翻掌各走自己的时间，避免把第二次缓动挤在最后两帧。
  const open = smooth(release / .32), retreat = smooth((release - .27) / .73)
  const wrist = tip.clone().negate().addScaledVector(v(.15, -.39, -.04), .91 * retreat)
  wrist.applyQuaternion(palm).add(pen.position)
  const relax = smooth((release - .63) / .37)
  wrist.addScaledVector(v(.15, -.12, -.02), relax)
  palm.premultiply(turn(-.15 * relax, .23 * relax, 0))
  return { palm, wrist, open }
}
