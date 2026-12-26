// 站姿。模型建好时就是站着的：骨盆带着腰、裙子和腿根一起动，两只脚踩在原地，
// 膝盖弯多少，由骨盆到脚踝的距离算出来。空手的三段和待机小动作用它，拿着道具的活动仍然坐着。
import { Euler, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'

const point = (x, y, z) => new Vector3(x, y, z)
const rotate = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))
const { min, max, sqrt } = Math

// 骨盆往左右、前后移多远，蹲下多少，朝哪边转。
// 两只脚离原地多远，脚跟抬多高，脚尖转多少。裙摆往哪边荡，往两侧张开多少。
export const footing = Object.freeze({
  shift: 0, push: 0, squat: 0, hipX: 0, hipY: 0, hipZ: 0, skirtX: 0, skirtY: 0, skirtZ: 0, flare: 0,
  stepLX: 0, stepLY: 0, stepLZ: 0, heelL: 0, turnL: 0, stepRX: 0, stepRY: 0, stepRZ: 0, heelR: 0, turnR: 0,
})

// 两脚站的位置和脚尖朝向。两脚并得近，右脚略靠后，脚尖微微朝外。
export const stance = {
  L: { x: .33, z: .36, turn: .1 },
  R: { x: -.35, z: .26, turn: -.16 },
}
// 屈膝礼时捏住裙子两侧的哪一点，往外提多远。按左侧写，用建模时站着的坐标，裙布和手指共用。
export const nip = { at: [1.05, -1.25, .62], pull: [.29, .35, .02] }
// 裙布在这个高度松到第几节：0 是贴着胯，1 是挂在上半截，2 是挂在下半截。
const between = (x, from, to) => max(0, min(1, (x - from) / (to - from)))
export const slack = y => y > -1.2 ? between(-y, .72, 1.2) : 1 + between(-y, 1.2, 1.75)
// 从脚踝到鞋尖着地的一点。踮脚时脚绕着它抬起脚跟。
const toe = point(0, -.43, .57)

export function standing(bones, rest) {
  const upper = rest.ThighL.p.distanceTo(rest.ShinL.p), lower = rest.ShinL.p.distanceTo(rest.FootL.p)
  const reach = upper + lower - .003
  const joint = { L: rest.ThighL.p.clone().sub(rest.Hips.p), R: rest.ThighR.p.clone().sub(rest.Hips.p) }
  // 站在地上时骨盆该在哪里，和此刻真正在哪里。
  const upright = { p: rest.Hips.p.clone(), q: new Quaternion() }, seat = { p: rest.Hips.p.clone(), q: new Quaternion() }
  const feet = {}
  function turn(name, q) {
    const bone = bones[name]
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new Quaternion()).invert().multiply(q).multiply(rest[name].q))
  }

  // 踮脚和转脚都绕着鞋尖，鞋尖不动，脚踝跟着升高、往前。
  function place(side, p, carried) {
    const at = stance[side], facing = rotate(0, at.turn + p['turn' + side], 0)
    const tilt = facing.clone().multiply(rotate(p['heel' + side], 0, 0))
    const lift = toe.clone().applyQuaternion(rotate(0, at.turn, 0)).sub(toe.clone().applyQuaternion(tilt))
    const ankle = point(at.x + p['step' + side + 'X'], rest.FootL.p.y + p['step' + side + 'Y'], at.z + p['step' + side + 'Z'])
    feet[side] = { ankle: ankle.add(lift).sub(carried), facing, tilt, lift }
  }

  // weight 是站着的份量，坐到浪上时为 0，骨盆回到建模的位置。
  // carried 是整个人被浪带着走了多远，还没离地的脚留在原处。
  function pelvis(p, weight, carried) {
    const { quiet } = p
    p = { ...footing, ...p }
    const roll = p.hipZ + .62 * p.shift // 重心移到哪条腿上，那一侧的胯就抬高一点。
    upright.q.copy(rotate(p.hipX, p.hipY, roll))
    upright.p.copy(rest.Hips.p)
    if (quiet) {
      for (const side of ['L', 'R']) place(side, p, carried)
      // 两只脚都踮起来，人才跟着升高。跟着较低的那只脚走，换脚时平滑过去，不会顿一下。
      const raised = axis => {
        const l = feet.L.lift[axis], r = feet.R.lift[axis]
        return (l + r + .03 - Math.hypot(l - r, .03)) / 2
      }
      const at = point(p.shift, raised('y') - .02 - p.squat, p.push + .8 * raised('z'))
      for (const side of ['L', 'R']) {
        // 腿够不着地之前先蹲一点，提前收住，膝盖不会突然绷直。
        const hip = joint[side].clone().applyQuaternion(upright.q).add(rest.Hips.p), { ankle } = feet[side]
        const top = ankle.y - hip.y + sqrt(max(0, reach ** 2 - (ankle.x - hip.x - at.x) ** 2 - (ankle.z - hip.z - at.z) ** 2))
        const near = max(0, 1 - Math.abs(at.y - top) / .03)
        at.y = min(at.y, top) - .0075 * near ** 2
      }
      upright.p.add(at)
    }
    seat.p.lerpVectors(rest.Hips.p, upright.p, weight)
    seat.q.copy(rotate(p.hipX * weight, p.hipY * weight, roll * weight))
    const hips = bones.Hips
    hips.position.copy(hips.parent.worldToLocal(seat.p.clone()))
    turn('Hips', seat.q.clone())
    // 裙摆往下垂，只跟着胯歪一半。
    for (const [name, sign] of [['SkirtL', 1], ['SkirtR', -1]]) {
      turn(name, rotate((.5 * p.hipX + p.skirtX) * weight, (p.hipY + p.skirtY) * weight,
        (.45 * roll + p.skirtZ + sign * p.flare) * weight))
    }
  }

  // 按踩在地上的样子算出腿怎么弯。离地以后整条腿跟着胯走，不再去够地面。
  function leg(side) {
    const { ankle, facing, tilt } = feet[side]
    const along = ankle.clone().sub(joint[side].clone().applyQuaternion(upright.q).add(upright.p))
    const d = min(along.length(), upper + lower - .0002)
    along.normalize()
    const r = (d * d + upper * upper - lower * lower) / (2 * d)
    const pole = point(0, 0, 1).applyQuaternion(facing)
    pole.addScaledVector(along, -along.dot(pole)).normalize()
    const bend = along.clone().multiplyScalar(r).addScaledVector(pole, sqrt(max(0, upper * upper - r * r)))
    const hip = joint[side].clone().applyQuaternion(seat.q).add(seat.p)
    return { hip, knee: hip.clone().add(bend), delta: along.multiplyScalar(d).sub(bend), foot: tilt }
  }
  // 建模时站姿里的一点，随骨盆走到了哪里。
  const waist = v => v.sub(rest.Hips.p).applyQuaternion(seat.q).add(seat.p)
  // 裙布越往下越跟着裙摆走，腰边跟着胯，份量和 flow.mjs 里分的一样。
  function skirt(side, v) {
    const bone = bones['Skirt' + side], { p, q } = rest['Skirt' + side], loose = min(1, slack(v.y))
    const swung = v.clone().sub(p).applyQuaternion(bone.getWorldQuaternion(new Quaternion()).multiply(q.clone().invert()))
    return waist(v).lerp(swung.add(bone.getWorldPosition(new Vector3())), loose)
  }
  return { pelvis, leg, skirt, hips: seat.q }
}
