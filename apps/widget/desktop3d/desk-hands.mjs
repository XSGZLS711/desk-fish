// 写字的手：平放在桌上，和握着笔的时候手掌朝哪、手腕在哪。手指的弯法在 hands/shapes.mjs。
import { Euler, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { grips } from '../hands/grips.mjs'
import { aim } from '../hands/rig.mjs'
import { smooth } from './motion.mjs'

const v = (x, y, z) => new Vector3(x, y, z)
const turn = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z))

// yaw 是指尖往身体中间转多少，按左手写，右手镜像。
const flat = yaw => (side, fingers, palm) => turn(0, side === 'L' ? -yaw : yaw, 0).multiply(aim(side, fingers, palm))

/** 手掌整个放平，指尖略朝下，搭在膝上、裙子上。配 lap 手势。 */
export const flatHand = (side, yaw = .48) => flat(yaw)(side, [-.021, -.141, .99], [-.146, -.979, -.143])

/** 手搁在桌面上，掌根低、指节拱起来，指尖点着纸。配 press 手势。 */
export const restHand = (side, yaw = .48) => flat(yaw)(side, grips.press.fingers, grips.press.palm)

// 笔始终夹在同一个位置，转腕、移行时手和笔一起动。放回笔座时手掌换一个朝向，让笔杆立起来。
const upright = v(-.166, .986, 0).normalize()

export function guidePen(pen, dock, release) {
  // 一笔里的短折靠转腕抵消，笔尖移到下一行时才让前臂跟上。
  const yaw = .18 + .62 * (pen.position.x + .2) - .55 * pen.position.z
  const { shaft, tip, fingers, palm: facing } = grips.pen
  const axis = v(-shaft[0], shaft[1], shaft[2]).normalize()
  const docked = aim('R', [.365, -.014, .931], [-.49, -.853, .179])
  docked.premultiply(new Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(docked), upright))
  const palm = turn(0, yaw, 0).multiply(aim('R', fingers, facing)).slerp(docked, dock)
  pen.quaternion.setFromUnitVectors(v(0, 1, 0), axis.applyQuaternion(palm))
  // 手指先松开。退腕和翻掌各走自己的时间，避免把第二次缓动挤在最后两帧。
  const open = smooth(release / .32), retreat = smooth((release - .27) / .73)
  const relax = smooth((release - .63) / .37)
  const wrist = v(tip[0], -tip[1], -tip[2]).addScaledVector(v(.184, -.376, .031), .91 * retreat)
  wrist.applyQuaternion(palm).add(pen.position).addScaledVector(v(.15, -.12, -.02), relax)
  palm.premultiply(turn(-.15 * relax, .23 * relax, 0))
  return { palm, wrist, open }
}
