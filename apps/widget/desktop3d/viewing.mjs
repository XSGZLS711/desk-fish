// 沿用平板上的夕照、船帆和进度条，只在屏幕背对观众时换正倒方向。
import { Vector3, Quaternion, Euler } from '../spike3d/vendor/three.module.js'
import { smooth } from './motion.mjs'

const turn = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))
// 站姿的原握点会把食指根压进倒角。送走平板时先让开拇指，再过渡到空手姿势。
const clearance = keep => (.037 + .066 * smooth((.61 - keep) / .43)) * smooth(keep / .09)

export function viewing(tablet, grips) {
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
    const loosen = (.05 * smooth((slip - .04) / .34) + .163 * smooth((slip - .315) / .325)) *
      (1 - smooth((flip - .837) / .163))
    tablet.quaternion.multiply(tilt).multiply(turn(angle, 0, 0))
    return {
      turn: palm.clone().multiply(q.invert()),
      wrist(side) {
        const grip = grips[side].clone()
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
export function scroll({ reach, swipe, write, travel, keyLift = 0, keySide = 0 }, { tablet, hand, bones, hold }) {
  const peel = smooth(reach / .36)
  const around = smooth((reach - .24) / .46)
  const touch = smooth((reach - .46) / .54)
  const local = hand.clone()
  local.x += clearance(1 - (travel?.lower ?? 0)) + .132 * peel - (.234 + .028 * swipe) * touch
  local.y += (-.127 + .084 * swipe - .048 * write) * reach
  // 夕照和海面略高于屏幕底色。按最上层图案定指腹深度。
  local.z += -.414 * around + touch * (.0865 + swipe * (.005 + .05 * swipe))
  // 点键时手腕在同一行横移。离开屏面后再换键，指尖抬起的距离和腕部的起伏分开调。
  local.x -= .116 * keySide * touch
  local.y += .031 * keyLift * touch
  local.z -= .049 * keyLift * touch
  const pad = orient(tablet)
  const pivot = turn((-.22 - .36 * swipe) * around, .177 * (peel - touch) + .012 * touch, -.08 * around)
  const palm = pad.clone().multiply(pivot).multiply(pad.clone().invert()).multiply(orient(bones.HandL))
  // 从当前托板姿势向下屈肘，避免划到一半上臂比肩还高。
  const pole = at(bones.ForearmL).sub(at(bones.UpperArmL)).lerp(new Vector3(.55, -.67, .16), reach)
  hold('L', tablet.localToWorld(local), pole, palm)
}

// 复用持板时的掌轴。先松拇指，过框后才伸食指，余下三指向掌心依次收拢。
export function swipeFingers({ reach, swipe, travel, keyLift = 0 }, bones, base) {
  const held = 1 - (travel?.arms ?? 0)
  const open = smooth(reach / .25), extend = smooth((reach - .29) / .62)
  function curl(name, bend, fan = 0) {
    const local = base[name].clone().invert().multiply(name.endsWith('L') ? base.HandL : base.HandR)
    if (bend) bones[name].rotateOnAxis(new Vector3(0, 0, -1).applyQuaternion(local), bend)
    if (fan) bones[name].rotateOnAxis(new Vector3(1, 0, 0).applyQuaternion(local), fan)
  }
  // 两手握框时小指根就已碰到无名指。整手离开平板后让回空手的指形。
  curl('Little01R', 0, -.12 * held)
  curl('Little01L', .20 * extend, -.12 * held - .30 * extend)
  if (!reach) return
  curl('Thumb01L', .21 * (open - extend), .15 * open)
  curl('Index01L', -.55 * extend, (.08 + .18 * swipe) * extend)
  curl('Index02L', (-.37 + .12 * keyLift) * extend)
  curl('Middle01L', .07 * extend, -.13 * extend)
  curl('Middle02L', .41 * extend)
  curl('Ring01L', .15 * extend, -.21 * extend)
  curl('Ring02L', .56 * extend)
  curl('Little02L', .52 * extend)
}
