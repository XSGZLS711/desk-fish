// 手的骨架。手势用角度写在 shapes.mjs，这里换成每节骨头的旋转，桌面和灯塔画室共用。
//
// 一帧里的用法：先用 set、toward、add 选好两只手的手势，手臂和手腕都摆完以后调一次 apply()。
//   const hands = rigHands(bones)
//   hands.L.set('relaxed').toward('fist', .6)
//   hands.apply()
//
// 骨头的坐标：+Y 指向指尖，左手 +X、右手 -X 朝掌心，+Z 朝拇指。弯手指就是绕 Z 转。
// 每根手指三节，Index01 掌指关节、02 近侧、03 远侧。拇指 01 腕掌关节、02 掌指、03 指间。
import { Matrix4, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { shapes } from './shapes.mjs'

export const FINGERS = ['Index', 'Middle', 'Ring', 'Little', 'Thumb']
const RAD = Math.PI / 180
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }

// 每根手指五个角度：根节弯、中节弯、末节弯、侧展（朝拇指为正）、绕指转。单位是度。
const SIZE = 5
const blank = () => new Float32Array(FINGERS.length * SIZE)

// 末节跟着中节弯，弯得越深跟得越紧。比例取自 handy-work（MIT）录下的真人手：放松时约四成五，握拳时约七成半。
const follow = curl => curl > 0 ? curl * (.42 + .0038 * Math.min(curl, 90)) : 0

const read = v => Array.isArray(v) ? { bend: v[0], curl: v[1], fan: v[2], tip: v[3], twist: v[4] } : v ?? {}

/** 把手势表里的一行变成一组角度。没写的末节自动跟着中节。 */
export function shape(source) {
  const out = blank()
  FINGERS.forEach((finger, i) => {
    const { bend = 0, curl = 0, tip = follow(curl), fan = 0, twist = 0 } = read(source[finger])
    out.set([bend, curl, tip, fan, twist], i * SIZE)
  })
  return out
}

const library = new Map(Object.entries(shapes).map(([name, source]) => [name, shape(source)]))
/** 换掉表里的一个手势，立刻生效。调手势的页面用它。 */
export const tune = (name, source) => library.set(name, shape(source))
const angles = to => {
  if (typeof to !== 'string') return to.angles ?? to
  if (!library.has(to)) throw new Error('没有这个手势：' + to)
  return library.get(to)
}

// 收拢时小指先动、食指最后，张开时反过来，五根手指不会像一块板一样一起动。
const order = { Little: 0, Ring: 1, Middle: 2, Index: 3, Thumb: 2.4 }

export class Hand {
  constructor(start = 'relaxed') { this.angles = blank(); this.set(start) }

  set(to) { this.angles.set(angles(to)); return this }

  /**
   * 往另一个手势走 weight 这么多，0 不动，1 到位。
   * roll 是五指先后错开的程度，lead 为 1 时小指先动，-1 时食指先动。only 只动列出的几根。
   */
  toward(to, weight, { roll = 0, lead = 1, only } = {}) {
    if (!weight) return this
    const goal = angles(to)
    FINGERS.forEach((finger, i) => {
      if (only && !only.includes(finger)) return
      const late = (lead > 0 ? order[finger] : 3 - order[finger]) / 3
      const w = roll ? smooth(weight * (1 + roll) - roll * late) : weight
      for (let k = i * SIZE; k < (i + 1) * SIZE; k++) this.angles[k] += (goal[k] - this.angles[k]) * w
    })
    return this
  }

  /** 在现有手势上再加一点，写法同手势表。 */
  add(source, weight = 1) {
    if (!weight) return this
    for (const [finger, v] of Object.entries(source)) {
      const i = FINGERS.indexOf(finger) * SIZE
      const { bend = 0, curl = 0, tip = .5 * curl, fan = 0, twist = 0 } = read(v)
      ;[bend, curl, tip, fan, twist].forEach((x, k) => { this.angles[i + k] += x * weight })
    }
    return this
  }
}

// 关节活动范围，度。快到头时慢慢停住。
const range = { bend: [-28, 92], curl: [-6, 108], tip: [-22, 82], fan: [-24, 24] }
const soft = (x, [a, b], e = 6) =>
  x > b - e ? b - e * Math.exp((b - e - x) / e) : x < a + e ? a + e * Math.exp((x - a - e) / e) : x

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1)
const about = (axis, degrees) => new Quaternion().setFromAxisAngle(axis, degrees * RAD)
const mirror = q => q.set(q.x, -q.y, -q.z, q.w)

export function rigHands(bones) {
  if (!bones.Index03L) throw new Error('这个模型还是旧手，每根手指只有两节。先按 docs/ASSETS.md 换成新模型')
  const hands = { L: new Hand(), R: new Hand(), apply }
  const thumb = { L: bones.Thumb01L.quaternion.clone(), R: mirror(bones.Thumb01R.quaternion.clone()) }
  function write(side) {
    FINGERS.forEach((finger, i) => {
      let [bend, curl, tip, fan, twist] = hands[side].angles.subarray(i * SIZE, (i + 1) * SIZE)
      if (finger !== 'Thumb') {
        bend = soft(bend, range.bend)
        // 弯起来以后手指不能左右张开，根节越弯侧展越小。
        fan = soft(fan, range.fan) * (1 - .75 * smooth((bend - 25) / 60))
      }
      const root = about(X, fan).multiply(about(Z, -bend)).multiply(about(Y, twist))
      if (finger === 'Thumb') root.premultiply(thumb[side])
      const joints = [root, about(Z, -soft(curl, range.curl)), about(Z, -soft(tip, range.tip))]
      joints.forEach((q, j) => bones[`${finger}0${j + 1}${side}`].quaternion.copy(side === 'R' ? mirror(q) : q))
    })
  }
  /** 每帧最后调用一次：把两只手的手势写进骨头，再把翻掌和屈肘分给手臂。 */
  function apply() {
    write('L')
    write('R')
    settle(bones)
  }
  return hands
}

// 绕骨轴 Y 的扭转角，-180 到 180 度之间。
const spin = q => { const a = 2 * Math.atan2(q.y, q.w); return Math.atan2(Math.sin(a), Math.cos(a)) }
const roll = (bone, a) => bone.quaternion.setFromAxisAngle(Y, a)

// 翻掌时把转动沿小臂分开，肘部用转一半的骨头撑住，皮肤不会拧成一股，肘弯也不会塌。
function settle(bones) {
  for (const side of ['L', 'R']) {
    const fore = bones['Forearm' + side].quaternion, elbow = spin(fore), wrist = spin(bones['Hand' + side].quaternion)
    roll(bones['UpperArmTwist' + side], .45 * elbow)
    roll(bones['ForearmTwist01' + side], .40 * wrist)
    roll(bones['ForearmTwist02' + side], .85 * wrist)
    bones['Elbow' + side].quaternion.identity().slerp(fore, .5)
  }
}

/** 按 grips.mjs 里的一行摆手掌，at 是手腕，turn 是手掌朝向，都在那样东西的坐标里。 */
export const place = (side, { wrist: [x, y, z], fingers, palm }) =>
  ({ at: new Vector3(side === 'L' ? x : -x, y, z), turn: aim(side, fingers, palm) })

/**
 * 手掌朝向：指尖朝 fingers，掌心朝 palm，两个方向都按左手写，右手沿身体中线镜像。
 * 掌心方向会自动修正到和手指垂直。
 */
export function aim(side, fingers, palm) {
  const sign = side === 'L' ? 1 : -1
  const y = new Vector3(sign * fingers[0], fingers[1], fingers[2]).normalize()
  const x = new Vector3(sign * palm[0], palm[1], palm[2])
  x.addScaledVector(y, -x.dot(y)).normalize().multiplyScalar(sign)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
}
