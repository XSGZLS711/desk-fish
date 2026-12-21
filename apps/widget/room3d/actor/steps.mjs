// 世界坐标以米计。每个落脚点只记录那一只脚踝的位置和朝向；
// 脚落地后到下一次抬脚前，不随身体的前进、转身或起伏滑动。
import { Vector3 } from '../../spike3d/vendor/three.module.js'
import { smooth } from '../../desktop3d/motion.mjs'

export const phase = (t, a, b) => smooth((t - a) / (b - a))
export const arrival = { turn: 5.6, stop: 6.4, seat: 7.6, desk: 8.6 }
const pi = Math.PI
const ankle = .088
export const foot = (x, z, yaw) => ({ position: new Vector3(x, ankle, z), yaw, pitch: 0 })
const centre = ({ L, R }) => L.position.clone().lerp(R.position, .5)
const mix = (a, b, u) => a + (b - a) * u
const forward = a => new Vector3(Math.sin(a), 0, Math.cos(a))
export const left = a => new Vector3(Math.cos(a), 0, -Math.sin(a))

export function swing(a, b, u, side) {
  // 鞋头在踝前约 12 厘米。先蹬起鞋跟，再提膝送脚，落脚时先伸跟、最后放平脚掌。
  // 离地曲线量的是鞋底净空，旋转鞋子带来的高度要另外补到脚踝上。
  const stride = phase(a.position.distanceTo(b.position), .12, .40)
  const toe = (.123 + .101 * stride) * phase(u, 0, .31) * (1 - phase(u, .31, .59))
  const heel = (.094 + .096 * stride) * phase(u, .44, .73) * (1 - phase(u, .73, 1))
  const pitch = toe - heel
  const progress = phase(u, .035, .965)
  const yaw = mix(a.yaw, b.yaw, progress)
  const arc = Math.sin(pi * u) ** 2
  const position = a.position.clone().lerp(b.position, progress)
  position.y += (.045 + .023 * stride) * arc + .117 * Math.sin(toe) + ankle * (Math.cos(toe) - 1)
  position.addScaledVector(forward(yaw), .078 * Math.sin(pitch))
  position.addScaledVector(left(yaw), side * .014 * arc)
  return { position, yaw, pitch }
}

export function limitHeight(p, L, R, angle, sway, active) {
  // 步幅较大时随落脚降低重心，保证两条腿都可达，避免膝部瞬间打直。
  for (const [leg, side] of [[L, 1], [R, -1]]) {
    const d = p.clone().addScaledVector(left(angle), side * .068).sub(leg.position)
    const limit = leg.position.y - .01 - .002 * side * sway + Math.sqrt(Math.max(0, .397 ** 2 - d.x ** 2 - d.z ** 2))
    // 在可达上限以内提前弯膝，避免触到上限后竖直速度突然跳变。
    const width = .006 * active
    const soften = width ? Math.max(0, 1 - Math.abs(p.y - limit) / width) : 0
    p.y = Math.min(p.y, limit) - .25 * width * soften ** 2
  }
}

export function blocking({ hip, start, floorY = () => 0 }) {
  const [x, y, z] = hip
  const back = .455
  const pull = .067
  const azimuth = -2.05
  const startFoot = sign => foot(start[0] + sign * .069 * Math.cos(azimuth),
    start[2] - sign * .069 * Math.sin(azimuth), azimuth + sign * .05)
  const at = (sign, distance) => foot(x - sign * .07, z + distance - .213 + sign * .006, -pi + sign * .042)
  const poses = [{ t: .5, L: startFoot(1), R: startFoot(-1) }]
  // 先绕过床尾，沿凳子前侧留下的空隙走到桌边，最后两小步转向桌面。
  const marks = [
    [.235, .578, -2.42], [.21, .342, -2.54], [-.008, .258, -2.43],
    [-.04, .027, -2.49], [-.26, -.059, -2.34], [-.243, -.326, -2.33],
    [-.43, -.274, -2.11], [-.482, -.47, -2.01], [-.65, -.351, -1.83],
    [-.693, -.516, -2.28],
  ].map(args => foot(...args))
  marks.push(at(1, back), at(-1, back))
  marks.forEach((mark, i) => {
    const t = i < 10 ? .5 + (i + 1) * .51 : i === 10 ? 6.06 : arrival.stop
    poses.push({ ...poses[i], [i % 2 ? 'R' : 'L']: mark, t })
  })
  for (const leg of [poses[0].L, poses[0].R, ...marks]) {
    leg.position.y += floorY(leg.position.x, leg.position.z)
  }
  // 相邻落脚点共用髋部的位置和速度。末段步幅缩短，限制切向速度防止越过凳子再折返。
  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i], before = poses[i - 1], after = poses[i + 1]
    pose.center = centre(pose)
    pose.velocity = new Vector3()
    if (!before || !after) continue
    const next = centre(after)
    for (const axis of ['x', 'z']) {
      const a = (pose.center[axis] - before.center[axis]) / (pose.t - before.t)
      const b = (next[axis] - pose.center[axis]) / (after.t - pose.t)
      if (a * b > 0) pose.velocity[axis] = 2 * a * b / (a + b)
    }
  }

  function walk(t) {
    let i = poses.findIndex(p => p.t >= t)
    if (i < 1) i = 1
    const a = poses[i - 1], b = poses[i], duration = b.t - a.t
    const u = Math.max(0, (t - a.t) / duration)
    // 每次换腿都先留一小段双脚着地的时间，转身时最后两步较短，支撑期占比稍长。
    const hold = .036 / duration
    const flight = Math.max(0, Math.min(1, (u - hold) / (1 - 2 * hold)))
    const sign = i % 2 ? 1 : -1
    const L = sign > 0 ? swing(a.L, b.L, flight, sign) : a.L
    const R = sign < 0 ? swing(a.R, b.R, flight, sign) : a.R
    // 朝向顺着路线转，不因换脚而刹停。髋部向支撑腿上方移，肩膀与手腕稍后跟上。
    const active = phase(t, .32, 1.08) * (1 - phase(t, 5.55, arrival.stop))
    const yaw = azimuth - .42 * phase(t, .36, 1.72) + .54 * phase(t, 2.54, 5.02)
      - .16 * phase(t, 5, 5.84) - (pi - 2.09) * phase(t, 5.53, arrival.stop)
    const cycle = pi * (i - 1 + u)
    const beat = -Math.cos(cycle) * active
    const sway = -Math.sin(cycle + .13) * active
    const p = a.center.clone().lerp(b.center, smooth(u))
    p.addScaledVector(a.velocity, duration * u * (1 - u) ** 2)
    p.addScaledVector(b.velocity, -duration * u ** 2 * (1 - u))
    p.addScaledVector(left(yaw), .021 * sway * (1 - phase(t, 5.12, 6.17)))
    // 迈左脚前，重心先移到右腿。压低和前倾稍后才出现。
    const lead = phase(t, .14, .49) * (1 - phase(t, .49, .8))
    p.addScaledVector(left(yaw), -.019 * lead)
    p.addScaledVector(forward(yaw), .013 * (1 - phase(t, 5.5, arrival.stop)))
    const floor = pose => Math.min(pose.L.position.y, pose.R.position.y) - ankle
    // 落脚后才屈膝承重，髋部的最低点略晚于双脚着地的时刻。
    const rise = Math.sin(cycle - .24) ** 2
    p.y = .475 - .006 * lead - (.024 - .021 * rise) * active + mix(floor(a), floor(b), smooth(u))
    const twist = -.071 * beat
    limitHeight(p, L, R, yaw + twist, sway, active)
    return { p, L, R, yaw, back: back + pull, active, beat, twist, cycle,
      sway: sway - .6 * lead, sit: 0, shift: 0 }
  }

  return time => {
    if (time < arrival.stop) return walk(time)
    // 蹲低后手够到坐垫，再把凳子带近。重心落下比髋部向后坐稍早。
    const sit = phase(time, arrival.stop, arrival.seat)
    const lower = .88 * phase(time, arrival.stop, 7.28) + .12 * sit
    const shift = phase(time, arrival.seat, arrival.desk)
    const distance = back * (1 - shift)
    const chair = distance + pull * (1 - phase(time, 7.16, 7.58))
    // 挪凳时固定一脚，另一脚先探到下一处支撑点。短步在首尾，中间步幅对称。
    const step = side => {
      const clock = 6 * Math.max(0, Math.min(1, (time - arrival.seat) / (arrival.desk - arrival.seat)))
      const slot = Math.min(5, Math.floor(clock))
      const moving = (slot % 2 ? -1 : 1) === side
      const u = moving ? smooth(clock - slot) : 0
      const start = moving ? Math.max(0, slot - 1) : slot
      const end = Math.min(5, slot + 1)
      const mark = at(side, back * (1 - mix(start, end, u) / 5))
      mark.position.y += .014 * Math.sin(pi * u)
      return mark
    }
    const p = new Vector3(x, mix(.475, y, lower), z + distance - .213 * (1 - sit))
    return { p, L: step(1), R: step(-1), yaw: -pi, back: chair,
      active: 0, beat: 0, sway: 0, sit, shift }
  }
}
