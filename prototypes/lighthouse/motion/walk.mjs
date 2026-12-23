// 自由行走只保留这一趟的落脚点和弹簧，不持有模型、画布或计时器。
// 房间释放后，同一个 walk 可以在重建的骨架上接着走。
// 由灯塔样屋传入可行走范围和起点。
import {layout} from '../layout.mjs'
import {Vector3} from 'three'
import {reach,rollStep,support} from './stride.mjs'
import { foot, left, limitHeight, phase } from '@desk/room3d/actor/steps.mjs'
import { hairMotion, hairRate } from '@desk/room3d/actor/hair.mjs'

const mix = (a, b, u) => a + (b - a) * u
const leg = sign => sign > 0 ? 'L' : 'R'

// 只在自由走动中使用。切换时记下此刻的混合结果，连续点选也只保留一段过渡。
const blendTime = .38, peekTime = .23
const styles = ['hurry', 'happy', 'sleepy', 'curious','run','amble']
// 一步最远迈多少。照现成走路动作的比例，脚掌落点相隔约腿长的八成五，后腿才伸得到身后。
const longest = { daily: .345, happy: .355, hurry: .36, curious: .32, sleepy: .23, amble: .27 }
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

export function plant({ x, z, yaw, width = .069, track = 0, gather = false }, sign, floorY) {
  const half = width - track
  const shoe = foot(x + sign * half * Math.cos(yaw), z - sign * half * Math.sin(yaw), yaw + sign * .05)
  const p = shoe.position
  // 鞋底最低处在踝前约十厘米。脚尖横跨地毯边缘时按鞋底而非踝心决定高度。
  const sole = (tip, offset) => floorY(p.x + tip * Math.sin(yaw) + offset * Math.cos(yaw),
    p.z + tip * Math.cos(yaw) - offset * Math.sin(yaw))
  // 外缘略高于鞋掌中线。窄角度擦过地毯时，外缘先接触，不必把整只脚垫高一层。
  // 从长步收脚时，鞋尖极外缘可能只擦过地毯包边，按窄尖斜面而非整块鞋掌承重。
  const rim=gather ? .0052 : .0014
  const ground = Math.max(sole(.116, 0), sole(.102, .027), sole(.102, -.027), sole(.088, 0),
    // 鞋掌里侧比外侧宽约一厘米。
    sole(.086, sign * .033) - .0028, sole(.086, -sign * .042) - .0028,
    gather ? sole(.119, .010) - .0014 : 0, gather ? sole(.119, -.010) - .0014 : 0,
    sole(.119, .014) - rim, sole(.119, -.014) - rim)
  // 毯面织纹略高于名义平面，给鞋底留出不到一毫米。
  p.y += ground + (ground > 0 ? .0007 : 0)
  // 台阶两侧踏面高度不同。换脚时先让开包边，不让鞋跟穿过地毯。
  const heights=[sole(-.062,0),sole(-.04,.047),sole(-.04,-.047),sole(.045,.055),sole(.045,-.055),sole(.122,.029),sole(.122,-.029)]
  shoe.edge=Math.max(...heights)-Math.min(...heights)
  return shoe
}

function stand(at, mark, floorY) {
  return { at, mark, x: mark.x, z: mark.z, yaw: mark.yaw,
    L: mark.stance?.L??plant(mark, 1, floorY), R: mark.stance?.R??plant(mark, -1, floorY), active: 0, vx: 0, vz: 0, spin: 0 }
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
  const route = target && state.planWalk(landing.mark, target)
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
  const tempo = style === 'hurry' ? .83 : style === 'happy' ? .94 : style === 'sleepy' ? 1.17 : style === 'amble' ? 1.24 : 1
  function step(mark, sign, duration, active, run=0) {
    const next = { ...last, mark, sign, run, at: last.at + duration * tempo, active, probe: false, back: 0,
      [leg(sign)]: plant(mark, sign, floorY), vx: 0, vz: 0, spin: 0 }
    for (const key of ['x', 'z', 'yaw']) next[key] = (last.mark[key] + mark[key]) / 2
    steps.push(next)
    last = next
  }
  let finish = 0
  function close(extra = 0) {
    if (last.active) step(last.mark, -last.sign, .39 + finish + extra, 0)
  }
  // 刚迈进家具旁就改道时，双脚常呈前后错开的长步。先提后脚收到髋下，
  // 给朝向下一站的转身留出空间。地面上已经站稳的那只脚不被重算。
  if (route && landing.mark.stance) {
    const {x,z,yaw}=landing.mark
    const offset=shoe=>(shoe.position.x-x)*Math.sin(yaw)+(shoe.position.z-z)*Math.cos(yaw)
    const span=offset(landing.L)-offset(landing.R)
    const spread=(landing.L.position.x-landing.R.position.x)*Math.cos(yaw)-
      (landing.L.position.z-landing.R.position.z)*Math.sin(yaw)
    // 脚尖相向的小间距转身中，先开内脚，后脚直接跟上。强行收拢会压住另一只脚。
    if(Math.abs(span)>.072 && spread>.073)step({x,z,yaw,gather:true},-Math.sign(span),.36,.49)
  }
  for (const to of route?.slice(1) ?? []) {
    const from = last.mark
    const dx = to.x - from.x, dz = to.z - from.z
    const distance = Math.hypot(dx, dz)
    if (distance < 1e-6) continue
    const angle = (to.tread ? to.yaw : Math.atan2(dx, dz)) - from.yaw
    const delta = Math.atan2(Math.sin(angle), Math.cos(angle))
    if (to.tread) {
      // 闲逛的路线一点就是一步，转弯摊在每一步里，中途不收脚。
      const pace = .37 + .115 * phase(distance, .045, .23)
      // 横着挪时 lead 是外侧那只脚，它先迈，里侧的跟上并拢，两脚不交叉。
      const sign = last.active ? -last.sign : to.lead ?? (Math.sign(delta) || 1)
      step({ x: to.x, z: to.z, yaw: from.yaw + delta, track: to.lead ? 0 : .012 }, sign, pace + (last.active ? 0 : .035), to.lead ? .4 : 1)
      // 从家具跟前退开的半步，身子先往后让，裙子也不往前荡。
      if (dx * Math.sin(to.yaw) + dz * Math.cos(to.yaw) < -.02) last.back = 1
      if (to.lead) close()
      continue
    }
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
    let clearance=0
    if (open) {
      const width = .074 + .035 * phase(size, 1.1, 2.1)
      const out = from.yaw + side * Math.min(1.42, size * .84)
      // 从绒鲸前向屋内转身时，先侧开内脚。髋先横移，肩膀转过来再跟随脚尖，
      // 给背后的发梢留出空间，不增加步数，也不让站稳的外脚跟着平移。
      const entry=layout.spots.plush
      // 好奇时的探头停顿仍在同一落点，随后也要侧开。
      if((last===landing||last.probe)&&!last.active&&Math.hypot(from.x-entry.x,from.z-entry.z)<.003&&
        Math.cos(from.yaw-entry.yaw)>.997){
        const away=phase(turn,1.32,1.86)*(1-phase(turn,2.08,2.54))
        clearance=.146*away*phase(distance,.52,.93)
      }
      const pivot={x:from.x+(Math.cos(from.yaw)-.32)*clearance,z:from.z-Math.sin(from.yaw)*clearance}
      step({ ...pivot, yaw: out, width:width+.21*clearance }, side, .40, .64)
      last.x+=.16*clearance
      if (reverse) step({ ...pivot, yaw: from.yaw + turn * .78, width: .108 }, -side, .43, .66)
    }
    // 转身后的头一步比直行短，后续两脚自然拉开。按行程均分，避免终点前补碎步。
    // 小跑一步迈得更远，头一步蹬起来，末两步收小刹住。
    const jog = style === 'run' ? 1 + Math.ceil((distance - .20) / .34) : 0, running = jog >= 3
    const furthest = longest[style] ?? longest.daily
    const count = running ? jog : distance <= .7 * furthest ? 1 : 1 + Math.ceil((distance - .58 * furthest) / furthest)
    const lead = from.width ? .5 * furthest : (.8 - .27 * phase(size, .18, .86)) * furthest
    const first = count === 1 ? distance : Math.min(running ? .8 * distance / (count - .6) : lead, distance / count)
    const stride = count > 1 ? (distance - first) / (count - 1) : first
    const reachAt = i => running ? first + stride * i + .10 * stride * Math.sin(Math.PI * i / (count - 1)) : first + stride * i
    // 多换一次支撑不能平白多等一整拍。让相邻几步分担转角附近的减速和再起步。
    const adjust = brake + .40 * (phase(size, .37, 1.43) - Number(open)) +
      .43 * (phase(size, 1.59, 2.53) - Number(reverse))
    const span = Math.min(count, 6)
    // 很近时可分摊的步数少，让打开内脚和末步收脚也分担减速。
    const correction = Math.max(-.045, Math.min(.085, adjust / span))
    finish = Math.min(.10, Math.max(0, adjust - correction * span))
    if (open && !reverse) last.at += finish * tempo
    for (let i = 0; i < count; i++) {
      const part = reachAt(i) / distance
      // 走直道时两脚往中线收一些，身子不必左右倒来倒去。
      const mark = i === count - 1 ? { ...to, yaw } : { x: mix(from.x, to.x, part), z: mix(from.z, to.z, part), yaw, track: running ? 0 : .012 }
      if(clearance&&i<count-1){
        // 横开后用接下来的两三步回到原路。短步走法若在第二脚收尽，落点会在身后。
        const arc=clearance*(1-phase(i,0,Math.min(3,count-1)))
        mark.x-=.68*arc
        mark.z-=1.18*arc
      }
      const length = i === 0 ? first : reachAt(i) - reachAt(i - 1)
      // 窗前的右脚跟紧邻垂毯。先迈出右脚，避免左脚走完后再拖出右脚。
      const windowHeel = from.exit==='window' && from.z< -1.32 && Math.abs(from.yaw)<.1
      const sign = last.active ? -last.sign : windowHeel ? -1 : side || -(last.sign ?? -1)
      const pace = .37 + .115 * phase(length, .045, .23) - (running ? 0 : .03 * phase(length, .23, .35)) + (i === 0 ? .035 : 0)
      // 胯肩反摆、裙摆、手腕和发梢共用步幅权重。步子放慢时，相应收小动作。
      const approach = style === 'curious' && to === route.at(-1) ? .18 * phase(i, count - 3, count - 1) : 0
      const duration = pace + (i < span ? correction : 0) + approach
      const effort = (.54 + .46 * phase(length, .05, running || style === 'sleepy' || style === 'amble' ? .22 : .29)) * Math.sqrt(pace / duration)
      // 直道够三步才起跑，折角处先收着。末步只放缓，不再腾空。
      const run = running ? (i < count - 1 ? 1 : .45) * (1 - phase(size, .4, 1.23) * (1 - phase(i, 0, 2))) : 0
      step(mark, sign, duration * (1 - .39 * run), Math.min(1, effort), run)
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
  for (let i = start - 1; i < steps.length; i++) roll(state, i)
}

// 脚跟在下一步抬脚以前就要离地，先看好那只脚接下来往前走多远。
// 已经抬起来的脚跟不因改道落回去，新的一步从它现在的样子接着走。
function roll({ steps, time }, i) {
  const a = steps[i - 1], b = steps[i], c = steps[i + 1]
  // 脚掌跨着地毯边时整只放平，脚跟先落会磕进毯边。
  if (a && b.sign) b.land = b.active && !b.probe && b[leg(b.sign)].edge < .001
    ? phase(reach(a[leg(b.sign)], b[leg(b.sign)]).stride, 0, .8) : 0
  if (a && time > a.at + .14 * (b.at - a.at) && b.heel != null) return
  b.heel = b.loft = 0
  if (!c?.sign || c.sign !== -b.sign || !b.active) return
  const { stride, room } = reach(b[leg(c.sign)], c[leg(c.sign)])
  b.heel = room * (.45 + .55 * stride)
  b.loft = room * Math.min(b.run ?? 0, c.run ?? 0)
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
  const { hurry, happy, sleepy, amble } = mood
  const duration = b.at - a.at
  const u = duration ? Math.max(0, Math.min(1, (t - a.at) / duration)) : 0
  const sign = b.probe || !duration ? 0 : b.sign
  const run = mix(a.run ?? 0, b.run ?? 0, phase(u, 0, 1))
  // 摆动脚接着上一步末尾的样子走。支撑脚先从脚跟滚平，身子越过去后脚跟抬起。
  const shoe = side => side === sign
    ? rollStep(a[leg(side)], b[leg(side)], u, side, mood, { heel: a.heel, loft: a.loft, land: b.land, run })
    : support(a[leg(side)], u, side, { landed: a.sign === side ? a.land : 0, heel: sign ? b.heel : 0, loft: sign ? b.loft : 0 }, mood)
  const L = shoe(1), R = shoe(-1)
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
  const twist = -mix(.105, .071, run) * beat
  const floor = pose => Math.min(pose.L.position.y, pose.R.position.y) - .088
  const rise = Math.sin(cycle - mix(.34, .24, run)) ** 2
  const shift=.023+.003*run-(.009+.010*run)*phase(Math.abs(spin),.07,1.05)
  const p = left(yaw).multiplyScalar(shift*sway)
  p.x += curve(a.x, b.x, a.vx, b.vx, duration, u)
  p.z += curve(a.z, b.z, a.vz, b.vz, duration, u)
  p.y = .475 - (mix(.042, .024, run) - mix(.044, .021, run) * rise) * active + mix(floor(a), floor(b), w)
  // 捧着屏幕边走边看时步子小，身子放稳，画面不跟着一颠一颠。
  p.y += active * (happy * (.010 * rise - .006) - sleepy * (.004 + .009 * rise) + amble * (.018 - .024 * rise))
  p.y -= .005 * load * load
  // 走着时身子略领先两脚中点。小跑更靠前，触地后沉下，再蹬起腾空。
  const retreat = mix((a.active ? a.back : b.back) ?? 0, b.back ?? 0, w)
  p.addScaledVector(new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), .026 * active * (1 - 2 * retreat) + .052 * run)
  p.y += run * (-.030 + .026 * Math.cos(2 * Math.PI * (u - .79)) + (.024 - .021 * rise) * active)
  limitHeight(p, L, R, yaw + twist, sway, active)
  // 眼睛先找前方，头随后转，肩膀只跟一小段。转回正前方时不额外甩头。
  const lead = at => (at <= b.at ? facing(a, b, at) : facing(b, c, at)) - yaw
  const look = .47 * Math.tanh(.16 * spin + 1.8 * lead(t + .172))
  const eyes = .53 * Math.tanh(2.3 * lead(t + .24))
  const shoulders = .112 * Math.tanh(.13 * spin + 2.2 * lead(t + .09))
  return { p, L, R, run, mood, ...center(a, b, duration, u), yaw, active, beat, sway, twist, cycle,
    eyes, look, shoulders, turning:phase(Math.abs(spin),.07,1.07), retreat, sit: 0, shift: 0, back: .522 }
}

export function walkFrame(walk, now, { floorY = () => 0, planWalk }) {
  const style = moods.has(walk.style) ? walk.style : 'daily'
  if (!walk.gait || now < walk.gait.time) {
    const steps = [stand(now, walk.start, floorY)]
    const pose = poseAt(steps, now, moods.get(style))
    const hair = hairMotion(pose)
    walk.gait = { planWalk, style, time: now, tick: now, steps, hair, strands: hair(pose), reachable: true }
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
