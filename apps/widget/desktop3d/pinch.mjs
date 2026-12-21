// H3.5 夹纸姿势。左手取纸和转给人看两帧的局部四元数，手掌在纸面坐标中，
// 两节指骨各自在父骨坐标中。右手沿人物中线镜像，拇指压正面，食指从背面托住。
import { Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'

const joints = {
  palm: [[-.058207, -.371186, -.898785, -.225875], [.041050, .676579, .678566, .283029]],
  Index01: [[-.100492, .125721, -.057099, .985310], [-.201378, .143858, -.523902, .815032]],
  Index02: [[.006463, .135063, -.588451, .797146], [.051885, .133410, -.463065, .874689]],
  Thumb01: [[.186213, .528392, -.231072, .795445], [.333936, .385262, -.346913, .787218]],
  Thumb02: [[-.176867, .001499, .148661, .972942], [-.177584, -.070249, .117529, .974534]],
  Middle01: [[-.286860, .050807, -.483916, .825200], [-.201254, .068833, -.459979, .862078]],
  Middle02: [[-.050210, .052385, -.135157, .988164], [-.053014, .071496, -.181182, .979414]],
  Ring01: [[-.395972, -.065475, -.504917, .764185], [-.232513, .002322, -.221574, .947015]],
  Ring02: [[-.163279, .185172, -.330857, .910816], [-.161813, .176792, -.309380, .920242]],
  Little01: [[-.483985, -.108791, -.414309, .763067], [-.302647, -.008667, -.249309, .919878]],
  Little02: [[-.208999, .207259, -.332487, .896000], [-.202469, .192063, -.290823, .915172]],
}

const axis = new Vector3(1, 0, 0)
const poses = Object.entries(joints).map(([name, [a, b]]) =>
  [name, new Quaternion(...a).normalize(), new Quaternion(...b).normalize()])

// 原点是 .022 厚纸张左右侧边的中线。返回桌面坐标，若纸张在桌面内另有转角，
// 调用方应将腕偏移和掌心一同旋转。向自己读时保持夹稳，展示时让手腕向身前回收。
export function pinch(side, tilt = 0) {
  const sign = side === 'L' ? 1 : -1
  const t = Math.max(0, Math.min(1, tilt / .98))
  const arc = t * (1 - t)
  const turn = new Quaternion().setFromAxisAngle(axis, tilt)
  const offset = new Vector3(
    sign * .233,
    .19146 - .32885 * t - arc * (.039 + .14 * t - .06 * t * t),
    -.315 + t * (.009 + .12 * t - .043 * t * t),
  ).applyQuaternion(turn)
  const fingers = {}
  for (const [name, start, end] of poses) {
    // 外翻时拇指先让出纸厚，等指腹在纸面滑稳后再合拢。
    const phase = name === 'Thumb01' ? t + arc * (.07 + .82 * t) : t
    const q = start.clone().slerp(end, phase)
    if (side === 'R') q.set(q.x, -q.y, -q.z, q.w)
    if (name === 'palm') turn.multiply(q)
    else fingers[name + side] = q
  }
  return { offset, palm: turn, fingers }
}
