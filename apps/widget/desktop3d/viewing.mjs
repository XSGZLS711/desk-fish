// 沿用平板上的夕照、船帆和进度条，只在屏幕背对观众时换正倒方向。
import { Vector3, Quaternion, Euler } from '../spike3d/vendor/three.module.js'
import { grips } from '../hands/grips.mjs'
import { place } from '../hands/rig.mjs'
import { smooth } from './motion.mjs'

const turn = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))
const point = (x, y, z) => new Vector3(x, y, z)
// 送走平板时先让开拇指，再过渡到空手姿势。
const clearance = keep => (.037 + .066 * smooth((.61 - keep) / .43)) * smooth(keep / .09)

/** 手腕握在平板坐标里的哪一点。 */
export const gripAt = side => place(side, grips.tablet).at

export function viewing(tablet) {
  const picture = tablet.children.filter(o => o.material?.name.startsWith('屏幕 · '))
  const sail = picture.filter(o => o.name.startsWith('纸船_·_'))
  const bar = tablet.getObjectByName('播放进度_·_高亮'), dot = tablet.getObjectByName('当前时刻')
  let reversed = false
  function screen(out, progress) {
    if (!out && !reversed) return
    if (out !== reversed) {
      for (const o of picture) o.rotation.z = out ? Math.PI : 0
      reversed = out
    }
    for (const o of sail) {
      o.position.x = .069 * progress
      o.position.y = .013 * Math.sin(12 * progress)
    }
    if (bar && dot) {
      // 进度条翻正后，左端在原点左侧 .5025，原有高亮长 .57。让圆点始终贴着右端。
      const more = .24 * progress
      bar.scale.x = 1 + more
      bar.position.x = .5025 * more
      dot.position.x = .57 * more
    }
  }
  return p => {
    const keep = 1 - (p.travel?.lower ?? 0)
    const near = (p.cradle ?? 0) * keep, flip = (p.present ?? 0) * keep, offer = (p.offer ?? 0) * keep
    // 中途改活动时 film 与 present 一起淡出，相除让船停在最后一帧，不会倒着开回去。
    const out = flip > .38
    screen(out, out ? p.film / p.present : 0)
    if (!keep) return
    const sweep = p.reach
    const arc = Math.sin(flip * Math.PI)
    const q = tablet.getWorldQuaternion(new Quaternion())
    // 放回腿边时，底框垫在围裙花边前面。翻给人看时已经离开了膝盖。
    const clear = .025 * (smooth(keep / .25) - flip)
    // 左手松开时，平板向右手偏一点，下沿仍搁在膝前。
    tablet.position.add(new Vector3(-.022 * sweep + .07 * near + .16 * flip + .035 * offer,
      -.012 * sweep + .212 * near + .185 * flip + .079 * offer + .16 * arc,
      clear + .020 * sweep - .058 * near + .052 * flip + .017 * offer + .022 * arc))
    const center = tablet.getWorldPosition(new Vector3())
    const tilt = turn(-.18 * near, -.096 * sweep + .061 * near + .065 * flip + .06 * offer,
      .021 * near - .092 * flip + .056 * arc)
    // 平板顺着两侧指腹翻过去。指尖先让开薄边，手掌反向补回半圈，免得手腕跟着翻折。
    const slip = smooth(flip / .87)
    const angle = 2.63 * flip
    const palm = q.clone().multiply(tilt).multiply(turn(angle - Math.PI * slip, 0, 0))
    const loosen = (.038 * smooth((slip - .04) / .34) + .154 * smooth((slip - .268) / .325)) *
      (1 - smooth((flip - .837) / .163))
    tablet.quaternion.multiply(tilt).multiply(turn(angle, 0, 0))
    return {
      palm: side => palm.clone().multiply(place(side, grips.tablet).turn),
      wrist(side) {
        const grip = gripAt(side)
        grip.x += (side === 'L' ? 1 : -1) * Math.max(clearance(keep), loosen)
        return grip.applyQuaternion(palm).add(center)
      },
    }
  }
}

const orient = bone => bone.getWorldQuaternion(new Quaternion())
const at = bone => bone.getWorldPosition(new Vector3())

// 按平板局部坐标先让过侧框，再绕到屏幕内侧。食指抬起时手腕只走一小段，
// 深度补偿来自指腹绕腕转过的弧线。沿原路离屏，回握时拇指最后合拢。
export function scroll({ reach, swipe, write, travel, keyLift = 0, keySide = 0 }, { tablet, bones, hold }) {
  const peel = smooth(reach / .36)
  const around = smooth((reach - .24) / .46)
  const touch = smooth((reach - .46) / .54)
  // 划一次，手腕从低处跟到高处。
  const low = place('L', grips.swipe), high = place('L', grips.swiped)
  const screen = low.at.lerp(high.at, swipe)
  const local = gripAt('L')
  local.x += clearance(1 - (travel?.lower ?? 0)) + .132 * peel
  local.x += (screen.x - local.x) * touch
  local.y += (screen.y - .04 * write - local.y) * reach
  // 绕过侧框时离屏幕远一点，指腹最后才落下来。
  local.z += (screen.z - .07 - local.z) * around + .07 * touch
  // 点键时手腕在同一行横移。离开屏面后再换键，指尖抬起的距离和腕部的起伏分开调。
  local.x -= .116 * keySide * touch
  local.y += .031 * keyLift * touch
  local.z -= .049 * keyLift * touch
  const palm = orient(tablet).multiply(turn(0, .177 * (peel - touch), 0))
    .multiply(place('L', grips.tablet).turn.slerp(low.turn.slerp(high.turn, swipe), around))
  // 从当前托板姿势向下屈肘，避免划到一半上臂比肩还高。
  const pole = at(bones.ForearmL).sub(at(bones.UpperArmL)).lerp(point(.55, -.5, .39), reach)
  hold('L', tablet.localToWorld(local), pole, palm)
}

// 握着平板的手形。先松拇指，过框后才伸食指，余下三指向掌心依次收拢。
export function gripTablet({ reach, swipe, keyLift = 0 }, hands) {
  hands.L.set('tablet')
  hands.R.set('tablet')
  if (!reach) return
  const open = smooth(reach / .25), extend = smooth((reach - .29) / .62)
  hands.L.add({ Thumb: [-13, 0, 0, 0] }, open)
  hands.L.toward('swipe', extend)
  hands.L.add({ Index: [0, 7, 0, 2] }, keyLift * extend)
}
