// 拇指压正面、食指从背面托住，夹着纸的侧边。手腕和掌心写在 hands/grips.mjs 的 paper 和 paperShow。
import { Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { grips } from '../hands/grips.mjs'
import { place } from '../hands/rig.mjs'

const axis = new Vector3(1, 0, 0)

// 原点是 .022 厚纸张左右侧边的中线。返回桌面坐标，若纸张在桌面内另有转角，
// 调用方应将腕偏移和掌心一同旋转。tilt 从 0 到 .98，由向自己读翻到给人看，手腕往身前收，
// show 是同一段路上手指从 paper 换到 paperShow 的份量，open 是中途松开的份量。
export function pinch(side, tilt = 0) {
  const sign = side === 'L' ? 1 : -1
  const show = Math.max(0, Math.min(1, tilt / .98)), arc = show * (1 - show)
  const turn = new Quaternion().setFromAxisAngle(axis, tilt)
  const read = place(side, grips.paper), present = place(side, grips.paperShow)
  // 中途手腕绕着纸边走一段弧，手指略松开，指尖不扫过纸面。
  const [x, y, z] = grips.paperTurn.wrist
  const offset = read.at.lerp(present.at, show).addScaledVector(new Vector3(sign * x, y, z), 4 * arc).applyQuaternion(turn)
  return { offset, palm: turn.multiply(read.turn.slerp(present.turn, show)), show, open: 4 * arc }
}
