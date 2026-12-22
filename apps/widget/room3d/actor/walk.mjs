// 自由行走只保留这一趟的落脚点和弹簧，不持有模型、画布或计时器。
// 房间释放后，同一个 walk 可以在重建的骨架上接着走。
import { planWalk, walkStart } from '../navigation.mjs'
import { foot, left, limitHeight, phase, swing } from './steps.mjs'
import { hairMotion, hairRate } from './hair.mjs'

const mix = (a, b, u) => a + (b - a) * u
const leg = sign => sign > 0 ? 'L' : 'R'

// 只在自由走动中使用。切换时记下此刻的混合结果，连续点选也只保留一段过渡。
const blendTime = .38, peekTime = .23
const styles = ['hurry', 'happy', 'sleepy', 'curious']
const moods = new Map(['daily', ...styles].map(style =>
  [style, Object.fromEntries(styles.map(key => [key, Number(key === style)]))]))
function moodAt({ style, blend }, time) {
  const goal = moods.get(style)
  if (!blend) return goal
  const u = phase(time, blend.at, blend.at + blendTime)
  const weights = {}
  for (const key of styles) weights[key] = mix(blend.from[key], goal[key], u)
  return weights
}

function plant({ x, z, yaw, width = .069 }, sign, floorY) {
  const shoe = foot(x + sign * width * Math.cos(yaw), z - sign * width * Math.sin(yaw), yaw + sign * .05)
  const p = shoe.position
  // 鞋底最低处在踝前约十厘米。脚尖横跨地毯边缘时按鞋底而非踝心决定高度。
  const sole = (tip, offset) => floorY(p.x + tip * Math.sin(yaw) + offset * Math.cos(yaw),
    p.z + tip * Math.cos(yaw) - offset * Math.sin(yaw))
  const ground = Math.max(sole(.116, 0), sole(.102, .027), sole(.102, -.027), sole(.088, 0))
  // 毯面织纹略高于名义平面，给鞋底留出不到一毫米。
  p.y += ground + (ground > 0 ? .0007 : 0)
  return shoe
}

function stand(at, mark, floorY) {
  return { at, mark, x: mark.x, z: mark.z, yaw: mark.yaw,
    L: plant(mark, 1, floorY), R: plant(mark, -1, floorY), active: 0, vx: 0, vz: 0, spin: 0 }
}

// 相邻跨步共享切向速度。保留在途落脚的原速度，重定向当帧的身体轨迹不变。
function link(a, b, c) {
  const speed = key => {
    const before = (b[key] - a[key]) / (b.at - a.at)
    const after = (c[key] - b[key]) / (c.at - b.at)
    return before * after > 0 ? 2 * before * after / (before + after) : 0
  }
  b.vx = speed('x')
  b.vz = speed('z')
  b.spin = speed('yaw')
}

// 每个 mark 是新落脚的中心线位置。跨步时身体在前后两脚中间，
// 转身时先打开内脚，外脚随即向新方向迈出。接近掉头时才需要第二个支撑点。
function plan(state, target, floorY, changing) {
  const { steps, style } = state
  // 单独换走姿时沿用当前转弯的一组支撑脚印，从下一次正常落脚开始调整步幅。
  const keep = changing ? steps.findIndex((s, i) => i > 0 && !s.mark.width && Math.abs(s.yaw - s.mark.yaw) < .001)
    : Math.min(1, steps.length - 1)
  if (keep < 0 || (changing && keep === steps.length - 1)) return
  const landing = steps[keep]
  const route = target && planWalk(landing.mark, target)
  state.target = target
  state.reachable = !target || !!route
  if (!state.reachable) return
  // 已经离地的脚必须先落稳。只替换这一步之后的路。
  steps.splice(keep + 1)
  const start = steps.length
  if (start === 1) landing.at = state.time
  let last = landing
  // 好奇时先探头，双脚仍站在原地。中途改点不会多加一次探看。
  if (style === 'curious' && start === 1 && route?.length > 1 && !state.peek) {
    state.peek = landing.at + peekTime
    last = { ...landing, at: state.peek, probe: true }
    steps.push(last)
  }
  const tempo = style === 'hurry' ? .83 : style === 'happy' ? .94 : style === 'sleepy' ? 1.17 : 1
  function step(mark, sign, duration, active) {
    const next = { ...last, mark, sign, at: last.at + duration * tempo, active, probe: false,
      [leg(sign)]: plant(mark, sign, floorY), vx: 0, vz: 0, spin: 0 }
    for (const key of ['x', 'z', 'yaw']) next[key] = (last.mark[key] + mark[key]) / 2
    steps.push(next)
    last = next
  }
  let finish = 0
  function close(extra = 0) {
    if (last.active) step(last.mark, -last.sign, .39 + finish + extra, 0)
  }
  for (const to of route?.slice(1) ?? []) {
    const from = last.mark
    const dx = to.x - from.x, dz = to.z - from.z
    const distance = Math.hypot(dx, dz)
    if (distance < 1e-6) continue
    const angle = Math.atan2(dx, dz) - from.yaw
    const delta = Math.atan2(Math.sin(angle), Math.cos(angle))
    // 在正后方约两度内，以当前支撑脚确定转向，微小的点选误差不让她反复换边。
    const turn = Math.abs(delta) > Math.PI - .04 && Math.sign(delta) === (last.sign ?? -1)
      ? delta - Math.sign(delta) * 2 * Math.PI : delta
    const yaw = from.yaw + turn, size = Math.abs(turn), side = Math.sign(turn)
    // 后脚仍朝着旧方向，或下一步外脚会横穿支撑脚时，先把两脚收拢。
    finish = 0
    if (Math.abs(last.yaw - from.yaw) > .22 || (size > .33 && last.sign === side)) close()
    // 弯角接近需要收脚的幅度时，外脚先放慢。
    const brake = last === landing && last.active && last.sign === side ? .31 * phase(size, .16, .33) : 0
    const open = size > .9, reverse = size > 2.06
    if (open) {
      const width = .074 + .035 * phase(size, 1.1, 2.1)
      const out = from.yaw + side * Math.min(1.42, size * .84)
      step({ ...from, yaw: out, width }, side, .40, .64)
      if (reverse) step({ ...from, yaw: from.yaw + turn * .78, width: .108 }, -side, .43, .66)
    }
    // 转身后的头一步比直行短，后续两脚自然拉开。按行程均分，避免终点前补碎步。
    const count = style === 'sleepy' ? Math.ceil(distance / .176)
      : distance <= .22 ? 1 : 1 + Math.ceil((distance - .16) / .25)
    const lead = from.width ? .16 : .244 - .084 * phase(size, .18, .86)
    const first = count === 1 ? distance : Math.min(lead, distance / count)
    const stride = count > 1 ? (distance - first) / (count - 1) : first
    // 多换一次支撑不能平白多等一整拍。让相邻几步分担转角附近的减速和再起步。
    const adjust = brake + .40 * (phase(size, .37, 1.43) - Number(open)) +
      .43 * (phase(size, 1.59, 2.53) - Number(reverse))
    const span = Math.min(count, 6)
    // 很近时可分摊的步数少，让打开内脚和末步收脚也分担减速。
    const correction = Math.max(-.045, Math.min(.085, adjust / span))
    finish = Math.min(.10, Math.max(0, adjust - correction * span))
    if (open && !reverse) last.at += finish * tempo
    for (let i = 0; i < count; i++) {
      const part = (first + stride * i) / distance
      const mark = i === count - 1 ? { ...to, yaw } : { x: mix(from.x, to.x, part), z: mix(from.z, to.z, part), yaw }
      const length = i === 0 ? first : stride
      const sign = last.active ? -last.sign : side || -(last.sign ?? -1)
      const pace = .37 + .115 * phase(length, .045, .23) + (i === 0 ? .035 : 0)
      // 胯肩反摆、裙摆、手腕和发梢共用步幅权重。步子放慢时，相应收小动作。
      const approach = style === 'curious' && to === route.at(-1) ? .18 * phase(i, count - 3, count - 1) : 0
      const duration = pace + (i < span ? correction : 0) + approach
      const effort = (.54 + .46 * phase(length, .05, .22)) * Math.sqrt(pace / duration)
      step(mark, sign, duration, Math.min(1, effort))
    }
  }
  // 生活动作有指定朝向。小角度在最后一脚顺带转完，大角度先站定再换支撑。
  // 手动往返的起点也存有 yaw，但不要求返回后朝向原处。
  if (target?.face && Number.isFinite(target.yaw)) {
    const from = last.mark, angle = target.yaw - from.yaw
    const delta = Math.atan2(Math.sin(angle), Math.cos(angle)), size = Math.abs(delta)
    const goal = { x: from.x, z: from.z, yaw: from.yaw + delta }
    if (size < .42 && last.active && last !== landing) {
      last.mark = goal
      last.yaw += delta / 2
      last[leg(last.sign)] = plant(goal, last.sign, floorY)
    } else if (size > .001) {
      close()
      finish = 0
      // 内脚先打开，外脚跟到同一朝向再继续。若外脚直接转过内脚，鞋尖会交叠。
      const count = Math.ceil(size / 1.58)
      for (let i = 1; i <= count; i++) {
        const mark = i === count ? goal : { ...goal, yaw: from.yaw + delta * i / count, width: .098 }
        step(mark, Math.sign(delta), .30 + .10 * size / count, .48)
        if (i < count) step(mark, -Math.sign(delta), .39, .45)
      }
    }
  }
  // 好奇时只在抵达目标处放慢收脚，途中转弯仍按正常节拍换支撑。
  close(style === 'curious' && target ? .10 : 0)
  for (let i = start; i < steps.length - 1; i++) link(steps[i - 1], steps[i], steps[i + 1])
}

function curve(a, b, v, next, duration, u) {
  return mix(a, b, phase(u, 0, 1)) + duration * u * (1 - u) * ((1 - u) * v - u * next)
}

// 髋部沿平滑曲线转弯，返回给镜头和重走按钮的中心点则严格沿可走折线前进。
function center(a, b, duration, u) {
  const first = Math.hypot(a.mark.x - a.x, a.mark.z - a.z)
  const second = Math.hypot(b.x - a.mark.x, b.z - a.mark.z)
  const distance = curve(0, first + second, Math.hypot(a.vx, a.vz), Math.hypot(b.vx, b.vz), duration, u)
  const along = key => first && distance < first ? mix(a[key], a.mark[key], distance / first)
    : second ? mix(a.mark[key], b[key], (distance - first) / second) : b[key]
  return { x: along('x'), z: along('z') }
}

function facing(a, b, time) {
  const duration = b.at - a.at
  if (!duration) return b.yaw
  const u = Math.max(0, Math.min(1, (time - a.at) / duration))
  return curve(a.yaw, b.yaw, a.spin, b.spin, duration, u)
}

function poseAt([a, b = a, c = b], t, mood) {
  const { hurry, happy, sleepy } = mood
  const duration = b.at - a.at
  const u = duration ? Math.max(0, Math.min(1, (t - a.at) / duration)) : 0
  const flight = duration ? Math.max(0, Math.min(1, (t - a.at - .036) / (duration - .072))) : 0
  const sign = b.probe ? 0 : b.sign
  const L = sign > 0 ? swing(a.L, b.L, flight, 1) : a.L
  const R = sign < 0 ? swing(a.R, b.R, flight, -1) : a.R
  // 只调整腾空脚离地的弧线，支撑脚与鞋跟落地位置完全由原脚印决定。
  if (sign && flight > 0 && flight < 1) {
    const shoe = sign > 0 ? L : R
    shoe.position.y += (.017 * happy - .015 * sleepy) * Math.sin(Math.PI * flight) ** 2
  }
  const yaw = facing(a, b, t)
  const spin = duration ? (b.yaw - a.yaw) * 6 * u * (1 - u) / duration +
    (1 - u) * (1 - 3 * u) * a.spin + u * (3 * u - 2) * b.spin : 0
  const cycle = Math.PI * (b.sign < 0 ? 1 + u : u)
  const w = phase(u, 0, 1)
  const active = mix(a.active, b.active, w)
  const beat = -Math.cos(cycle) * active
  // 起步前先把重心送向支撑腿。收步时按最后一对脚印减小起伏，站稳后不再侧移。
  const load = !a.active && duration ? sign * phase(u, 0, .24) * (1 - phase(u, .24, .62)) : 0
  const sway = (-Math.sin(cycle + .13) * active - .28 * load) * (1 + .18 * happy - .18 * hurry)
  const twist = -.071 * beat
  const floor = pose => Math.min(pose.L.position.y, pose.R.position.y) - .088
  const rise = Math.sin(cycle - .24) ** 2
  const p = left(yaw).multiplyScalar(.021 * sway)
  p.x += curve(a.x, b.x, a.vx, b.vx, duration, u)
  p.z += curve(a.z, b.z, a.vz, b.vz, duration, u)
  p.y = .475 - (.024 - .021 * rise) * active + mix(floor(a), floor(b), w)
  p.y += active * (happy * (.017 * rise - .010) - sleepy * (.004 + .009 * rise))
  limitHeight(p, L, R, yaw + twist, sway, active)
  // 眼睛先找前方，头随后转，肩膀只跟一小段。转回正前方时不额外甩头。
  const lead = at => (at <= b.at ? facing(a, b, at) : facing(b, c, at)) - yaw
  const look = .47 * Math.tanh(.16 * spin + 1.8 * lead(t + .172))
  const eyes = .53 * Math.tanh(2.3 * lead(t + .24))
  const shoulders = .112 * Math.tanh(.13 * spin + 2.2 * lead(t + .09))
  return { p, L, R, mood, ...center(a, b, duration, u), yaw, active, beat, sway, twist, cycle,
    eyes, look, shoulders, sit: 0, shift: 0, back: .522 }
}

export function walkFrame(walk, now, { floorY = () => 0 }) {
  const style = moods.has(walk.style) ? walk.style : 'daily'
  if (!walk.gait || now < walk.gait.time) {
    const steps = [stand(now, { ...walkStart, ...walk.start }, floorY)]
    const pose = poseAt(steps, now, moods.get(style))
    const hair = hairMotion(pose)
    walk.gait = { style, time: now, tick: now, steps, hair, strands: hair(pose), reachable: true }
  }
  const state = walk.gait, { steps } = state
  const poseAtTime = time => poseAt(steps, time, moodAt(state, time))
  const advance = t => {
    while (steps.length > 1 && steps[1].at <= t) steps.shift()
  }
  // 按演出时间的固定小步推进发梢，停步后的余摆只算一秒多，长时间静置无需补帧。
  const until = Math.min(now, steps.at(-1).at + 1.5)
  const ticks = Math.floor((until - state.tick) * hairRate + 1e-7)
  for (let i = 0; i < ticks; i++) {
    state.tick += 1 / hairRate
    advance(state.tick)
    state.strands = state.hair(poseAtTime(state.tick))
  }
  if (now > until) state.tick = now
  advance(now)
  state.time = now
  // 中途改点先取已经显示的视线，再过渡到新方向。连续改点也沿用当前混合值。
  function gaze(pose) {
    const old = state.glance
    if (old) {
      pose.eyes = mix(old.eyes, pose.eyes, phase(now, old.at, old.at + .10))
      pose.look = mix(old.look, pose.look, phase(now, old.at, old.at + .16))
      pose.shoulders = mix(old.shoulders, pose.shoulders, phase(now, old.at, old.at + .19))
    }
    return pose
  }
  const changing = state.style !== style
  if (changing) {
    state.blend = { at: now, from: moodAt(state, now) }
    state.style = style
  }
  if (state.blend && now >= state.blend.at + blendTime) state.blend = null
  if (state.peek && now >= state.peek + .46) state.peek = null
  const redirect = walk.target !== state.target
  if (redirect || (changing && state.reachable && steps.length > 1)) {
    const { eyes, look, shoulders } = gaze(poseAtTime(now))
    state.glance = { eyes, look, shoulders, at: now }
    plan(state, walk.target, floorY, !redirect)
  }
  if (state.glance && now >= state.glance.at + .19) state.glance = null
  const pose = gaze(poseAtTime(now))
  if (state.peek) {
    // 即使刚探头就点回脚下，仍会自然收回。
    pose.probe = pose.mood.curious * phase(now, state.peek - peekTime, state.peek) *
      (1 - phase(now, state.peek, state.peek + .46))
  }
  pose.strands = state.strands
  const { x, z, yaw } = pose
  const moving = steps.length > 1
  return { pose, fps: moving || state.blend || now < steps.at(-1).at + .85 ? 60 : 12,
    walk: { x, z, yaw, moving, target: state.target, reachable: state.reachable } }
}
