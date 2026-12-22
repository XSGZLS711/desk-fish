/**
 * 她的「表演」：按 rigs/<名>.json 的 motion 段，每一帧算出骨骼参数（给 puppet.mjs 的 draw）。
 * 全部由传进来的随机数源和 dt 决定（测试里用固定种子、固定步长，结果可重复；房间页用 Math.random 播种）。
 *
 * 几样东西叠在一起：
 * - breathe：身体按周期轻轻起伏（绕胯部纵向缩放 + 一点上下）。
 * - look：头隔几秒换一个角度看看（缓动过去、停一会儿），平时还有一点很慢的晃。
 * - follow：头发、呆毛这些挂在头上的东西，用弹簧追头的角度——头一动它们慢半拍、再回弹一下；另外有常驻的微微摆动。
 * - blink：隔 2~5 秒眨一次眼，偶尔连眨两下。
 * - flap：耳朵（鲸鱼鳍）偶尔扇一下。
 * - swing：腿偶尔晃一阵（坐床沿时）。
 * - sway：常驻的周期摆动（踢腿、打字、书本轻晃），可以带 gate 让它一阵一阵的（gate 周期里正半周才动）。
 * - idle：隔一会儿自己播一个一次性动作（趴床玩手机时笑一下）。
 * - actions：一次性的动作（被戳时的反应等），关键帧叠加在上面。
 */

/** 可重复的随机数（mulberry32）。 */
export function seeded(seed = 1) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const between = (rand, [a, b]) => a + (b - a) * rand()
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/** 关键帧插值：keys = [[秒, 值], ...]，缓入缓出。 */
export function track(keys, t) {
  if (!keys.length) return 0
  if (t <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]
    if (t <= t1) {
      const [t0, v0] = keys[i - 1]
      return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0))
    }
  }
  return keys[keys.length - 1][1]
}

/** 阻尼弹簧：每步把 x 往 target 拉。omega 越大越快，zeta < 1 会回弹。 */
function springStep(s, target, omega, zeta, dt) {
  const a = -omega * omega * (s.x - target) - 2 * zeta * omega * s.v
  s.v += a * dt
  s.x += s.v * dt
}

/**
 * @param {object} motion rigs/<名>.json 的 motion 段
 * @param {{ random?: () => number }} [o]
 */
export function createMotion(motion, { random = Math.random } = {}) {
  let t = 0
  const look = motion.look ? { from: 0, to: 0, start: 0, dur: 1, next: between(random, motion.look.every ?? [3, 6]) } : null
  const springs = (motion.follow ?? []).map(() => ({ x: 0, v: 0 }))
  const blink = motion.blink ? { next: between(random, motion.blink.every ?? [2.5, 5]), at: -1, queue: [] } : null
  const flaps = (motion.flap?.bones ?? []).map(() => ({ next: between(random, motion.flap.every ?? [5, 10]), at: -1 }))
  const swing = motion.swing ? { next: between(random, motion.swing.every ?? [4, 9]), at: -1, dur: 0 } : null
  const actions = []
  const phase = random() * 10
  const idle = motion.idle ? { next: between(random, motion.idle.every ?? [6, 12]) } : null

  function headAngle() {
    if (!look) return 0
    const k = ease((t - look.start) / look.dur)
    const drift = (motion.look.drift ?? 0.8) * Math.sin((t + phase) * 0.45) * Math.sin((t + phase) * 0.17)
    return look.from + (look.to - look.from) * k + drift
  }

  /** 往前走 dt 秒，返回这一帧的 { bones, blink }。 */
  function step(dt) {
    t += dt
    const bones = {}
    const add = (name, key, v) => { (bones[name] ??= {})[key] = (bones[name][key] ?? (key === 'sx' || key === 'sy' ? 1 : 0)) + v }

    if (motion.breathe) {
      const b = motion.breathe
      const s = Math.sin(((t + phase) / (b.period ?? 3.6)) * Math.PI * 2)
      add(b.bone, 'sy', (b.sy ?? 0.008) * s)
      add(b.bone, 'ty', (b.ty ?? -0.5) * s)
    }

    if (look) {
      if (t >= look.next) {
        const angles = motion.look.angles ?? [-4, -2, 0, 2, 4]
        let to = angles[Math.floor(random() * angles.length)]
        if (to === look.to) to = angles[(angles.indexOf(to) + 1) % angles.length]
        look.from = headAngle() - (motion.look.drift ?? 0.8) * Math.sin((t + phase) * 0.45) * Math.sin((t + phase) * 0.17)
        look.to = to
        look.start = t
        look.dur = between(random, motion.look.turn ?? [0.5, 0.9])
        look.next = t + look.dur + between(random, motion.look.every ?? [3, 6])
      }
      add(motion.look.bone, 'rot', headAngle())
    }

    for (const w of motion.sway ?? []) {
      const p = ((t + (w.phase ?? 0) * (w.period ?? 1)) / (w.period ?? 1)) * Math.PI * 2
      let env = 1
      if (w.gate) env = Math.max(0, Math.sin(((t + phase) / w.gate) * Math.PI * 2)) ** 0.5
      add(w.bone, w.prop ?? 'rot', (w.amp ?? 1) * env * Math.sin(p))
    }

    if (idle && t >= idle.next) {
      const names = motion.idle.names ?? []
      if (names.length && !actions.length) play(names[Math.floor(random() * names.length)])
      idle.next = t + between(random, motion.idle.every ?? [6, 12])
    }

    const actionVals = {}
    for (let i = actions.length - 1; i >= 0; i--) {
      const a = actions[i]
      const at = t - a.start
      if (at > a.length) { actions.splice(i, 1); continue }
      for (const [key, keys] of Object.entries(a.tracks)) actionVals[key] = (actionVals[key] ?? 0) + track(keys, at)
    }
    for (const [key, v] of Object.entries(actionVals)) {
      if (key === 'blink') continue
      const [bone, prop] = key.split('.')
      add(bone, prop, v)
    }

    const head = motion.look?.bone ?? 'head'
    const headRot = bones[head]?.rot ?? 0
    ;(motion.follow ?? []).forEach((f, i) => {
      const s = springs[i]
      springStep(s, headRot, f.omega ?? 7, f.zeta ?? 0.35, dt)
      const lag = (s.x - headRot) * (f.k ?? 0.6)
      const sway = (f.sway ?? 0) * Math.sin(((t + phase * (i + 1)) / (f.period ?? 2.2)) * Math.PI * 2)
      add(f.bone, 'rot', lag + sway)
    })

    flaps.forEach((fl, i) => {
      if (t >= fl.next) { fl.at = t; fl.next = t + between(random, motion.flap.every ?? [5, 10]) }
      if (fl.at >= 0) {
        const k = (t - fl.at) / (motion.flap.dur ?? 0.45)
        if (k <= 1) add(motion.flap.bones[i], 'rot', (motion.flap.angle?.[i] ?? 8) * Math.sin(k * Math.PI * 2) * (1 - k))
      }
    })

    if (swing) {
      if (t >= swing.next) { swing.at = t; swing.dur = between(random, motion.swing.dur ?? [2, 3.5]); swing.next = t + swing.dur + between(random, motion.swing.every ?? [4, 9]) }
      if (swing.at >= 0 && t - swing.at <= swing.dur) {
        const u = t - swing.at
        const env = Math.min(1, u / 0.4, (swing.dur - u) / 0.4)
        add(motion.swing.bone, 'rot', (motion.swing.angle ?? 5) * env * Math.sin((u / (motion.swing.period ?? 0.9)) * Math.PI * 2))
      }
    }

    let blinkV = 0
    if (blink) {
      if (t >= blink.next) {
        blink.at = t
        blink.double = random() < (motion.blink.double ?? 0.2)
        blink.next = t + between(random, motion.blink.every ?? [2.5, 5])
      }
      if (blink.at >= 0) {
        const d = motion.blink.dur ?? 0.16
        const u = t - blink.at
        const one = (x) => (x < 0 || x > d ? 0 : Math.sin((x / d) * Math.PI))
        blinkV = Math.max(one(u), blink.double ? one(u - d * 1.6) : 0)
      }
    }
    if (actionVals.blink != null) blinkV = Math.max(blinkV, Math.min(1, actionVals.blink))
    return { bones, blink: blinkV }
  }

  /** 播一个一次性动作（motion.actions 里的名字）。 */
  function play(name) {
    const a = motion.actions?.[name]
    if (!a) return false
    let length = 0
    for (const keys of Object.values(a)) length = Math.max(length, keys[keys.length - 1][0])
    actions.push({ start: t, tracks: a, length })
    return true
  }

  return { step, play, get time() { return t } }
}

/** 把一帧往静止姿势缓：k = 1 原样，k = 0 完全静止（要播片前用，片子首帧就是静止的姿势图）。 */
export function restFrame(frame, k) {
  const bones = {}
  for (const [name, b] of Object.entries(frame.bones ?? {})) {
    bones[name] = {}
    for (const [key, v] of Object.entries(b)) bones[name][key] = key === 'sx' || key === 'sy' ? 1 + (v - 1) * k : v * k
  }
  return { ...frame, bones, blink: (frame.blink ?? 0) * (k > 0.5 ? 1 : 0) }
}
