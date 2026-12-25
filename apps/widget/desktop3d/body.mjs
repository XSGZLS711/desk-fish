// 她的身子怎么跟着心思动。眼睛先到，头跟上，胸口几乎同时、转得少一半，胯和重心再晚一点、再少一半，停下来就停住，不来回晃。
// 各处转多少、差多久，量自真人站着往旁边看的几段录像，见 takes.mjs。
// 手、呆毛和耳朵拴在身上，晚一拍再荡一下。头发和裙摆自己的摆动见 flow.mjs，平常站着的动作见 sway.mjs。
import { enact, length, lids } from './enact.mjs'
import { smooth } from './motion.mjs'
import { facing } from './sway.mjs'

const { PI, abs, cos, exp, max, min, sin, tanh } = Math
const clamp = (x, a, b) => min(b, max(a, x)), soft = (x, most) => most * tanh(x / most)

export function spring(hertz, damping) {
  const w = 2 * PI * hertz
  return {
    x: 0, v: 0,
    to(target, h) {
      this.v += (w * w * (target - this.x) - 2 * damping * w * this.v) * h
      this.x += this.v * h
      return this.x
    },
  }
}

// 离地以后脚尖朝下垂着，脚踝留在原处。stand.mjs 踮脚时绕着鞋尖转，这里把它带来的位移减掉。
function dangling(k) {
  const heel = .95 * k
  return { heel, up: -.43 + .43 * cos(heel) + .57 * sin(heel), ahead: .57 + .43 * sin(heel) - .57 * cos(heel) }
}

const sides = [['L', 1], ['R', -1]]

export function bodily() {
  const s = {
    roll: spring(1.3, .9), twist: spring(1.35, .9), hips: spring(1, .92), shift: spring(.9, .92), lean: spring(1.1, .9),
    reach: spring(1.2, .85), stoop: spring(1.2, .9), shrug: spring(1.8, .8), nudge: spring(2.2, .7), gasp: spring(1.5, .75),
    earL: spring(3.1, .42), earR: spring(3.1, .42), finX: spring(2.9, .34), finZ: spring(2.9, .34), tuftX: spring(2.1, .2), tuftZ: spring(2.1, .2),
    hairX: spring(1.25, .46), hairY: spring(1.25, .46), hairZ: spring(1.25, .46),
    armX: spring(.95, .55), armY: spring(1.1, .5), armZ: spring(.95, .55), armTurn: spring(.95, .55),
    lifted: spring(2.6, .62), swing: spring(1.05, .17), trail: spring(.92, .2), loose: spring(.8, 1), rise: spring(1.6, .4), land: spring(2.4, .36), flare: spring(1.7, .3),
  }
  // acts 是正在演的几段：哪一段、从几点开始、什么时候起收掉。上一段还没收完就来了新的，两段叠着走。
  let t = 0, acts = [], ears = [], now = null, since = -99, behind = {}

  // 从 until 起收掉，此刻还剩几成。
  const left = until => 1 - smooth((t - until) / .4)

  return {
    twitch(which, amount, wait = 0) { ears.push({ which, amount, at: t + wait }) },
    // 呆毛弹一下。
    kick(v) { s.tuftX.v += v; s.tuftZ.v += .4 * v },
    // 吸一口气，肩膀和胸口往上一提，又慢慢放下来。
    gasp(v) { s.gasp.v += v },
    // 从高处落到地上，膝盖一下子接住。
    thud(v) { s.land.v += v },
    ruffle(v) { s.flare.v += v },
    // 整段照真人演，身子、手和脸都来自 takes.mjs 里的同一次表演。
    perform(name) { this.calm(); acts.push({ name, from: t, until: Infinity }) },
    calm() { for (const act of acts) act.until = min(act.until, t) },
    // 正在演的那一段，此刻每个量是多少，眼睛闭了几成。没在演就是空的。
    get acted() {
      const out = {}
      for (const { name, from, until } of acts) enact(name, t - from, { gain: left(until), out })
      return out
    },
    get shut() { return max(0, ...acts.map(({ name, from, until }) => left(until) * lids(name, t - from))) },
    get performing() { return acts.length > 0 },
    // 被拎离地面几成。
    get lifted() { return s.lifted.x },

    /**
     * 往前走 h 秒。head 是头此刻转到哪儿，tilt 是歪头，keen 是多专心地看着鼠标，pet 是被摸得多舒服，
     * hand 是手在头上偏左偏右，stroke 是手正往哪边抹，shapes 是表情里带的身子，carried、hold 是拎着时窗口走多快。
     */
    step(h, { head: { yaw, pitch }, tilt, keen, pet, petted, hand, stroke, shapes, perk, carried, hold }) {
      t += h
      if (carried !== now?.carried && carried) since = t
      const push = s.nudge.to(petted ? stroke : 0, h), fond = petted ? min(1, 1.5 * pet) : 0
      // 真人往旁边看时，头顶也往那边的后面歪一点点。
      const roll = s.roll.to(.1 * yaw + tilt - .1 * hand * fond + (shapes.bodyRotateZ ?? 0), h) - .09 * push
      // 高处的东西踮起脚看，低处的弯下腰看。被摸时把头往手心里拱。
      s.reach.to(1.5 * keen * clamp(-pitch - .05, 0, .3) + .16 * fond, h)
      s.stoop.to(keen * clamp(pitch - .07, 0, .3), h)
      s.twist.to(.47 * yaw + .1 * push, h)
      s.hips.to(.45 * s.twist.x, h)
      s.shift.to(.06 * yaw + .07 * push + .05 * hand * fond, h)
      s.gasp.to(0, h)
      s.lean.to(.07 * keen - .05 * pet + .75 * s.stoop.x - .1 * s.reach.x + .3 * (shapes.bodyRotateX ?? 0), h)
      s.shrug.to(petted ? .3 * pet : 0, h)
      const up = { L: 0, R: 0 }
      for (const { which, amount, at } of ears) {
        if (t < at) continue
        const k = amount * min(1, (t - at) / .06) * exp(-max(0, t - at - .1) / .22)
        if (which !== 'R') up.L += k
        if (which !== 'L') up.R += k
      }
      ears = ears.filter(({ at }) => t - at < 1.6)
      s.earL.to(up.L + perk, h)
      s.earR.to(up.R + perk, h)

      // 拎着的时候身子吊在鼠标下面，晚半拍跟过来，两条腿更晚。
      s.lifted.to(+carried, h)
      s.loose.to(+carried, h)
      const drag = carried ? hold.x : 0
      s.swing.to(clamp(-drag / 2600, -.24, .24), h)
      s.trail.to(clamp(-drag / 1700, -.38, .38), h)
      s.rise.to(carried ? clamp(hold.y / 1500, -.3, .3) : 0, h)
      s.land.to(0, h)
      s.flare.to(0, h)

      acts = acts.filter(({ name, from, until }) => t - from <= length(name) && t - until <= .4)

      // 垂着的手挂在肩上，身子先动，手先落在后面再荡过去。
      const shift = s.shift.x, bend = -.3 * shift
      const lag = (key, target) => s[key].to(target, h) - target
      // 呆毛、耳尖和头发拴在头上，头停了它们还要再晃一两下。
      const x = pitch + .8 * s.lean.x, z = roll + s.swing.x
      behind = {
        armX: lag('armX', 1.27 * shift - .9 * bend), armY: lag('armY', s.land.x + .3 * s.stoop.x), armZ: lag('armZ', .9 * s.lean.x), armTurn: lag('armTurn', s.twist.x),
        tuftX: lag('tuftX', x), tuftZ: lag('tuftZ', z - .5 * yaw - .5 * push),
        finX: lag('finX', x), finZ: lag('finZ', z), hairX: lag('hairX', x), hairY: lag('hairY', yaw), hairZ: lag('hairZ', z),
      }
      now = { yaw, pitch, roll, carried }
    },

    // 身子和耳朵在画面上每秒走几个像素。
    get speed() {
      return 60 * abs(s.roll.v) + 24 * abs(s.twist.v) + 45 * abs(s.shift.v) + 30 * abs(s.reach.v) + 40 * abs(s.stoop.v) + 80 * abs(s.land.v) + 30 * abs(s.nudge.v) +
        26 * (abs(s.earL.v) + abs(s.earR.v)) + 9 * abs(s.tuftX.v) + 12 * abs(s.gasp.v) + (acts.length ? 30 : 0) + (now?.carried || s.lifted.x > .02 ? 60 : 0)
    },

    /** 把身子加到姿势 q 上。own 是身子此刻归她自己几成，k 是头和眼神归她自己几成。hook 是被捏住的地方。 */
    dress(q, own, k, hook) {
      if (!now) return
      const add = (key, value) => { q[key] = (q[key] ?? 0) + value }, { yaw, pitch, roll } = now, breath = s.gasp.x
      const lifted = clamp(s.lifted.x, 0, 1.15), land = s.land.x, swing = soft(s.swing.x, .26)
      // 手上有事时只有耳朵和发梢跟着晃，连人带东西少晃一点，免得碰到窗口边。拎着使劲甩也有个头，耳朵和呆毛不会折过去。
      add('finL', soft(s.earL.x + .8 * behind.finZ + .5 * behind.finX + .9 * s.rise.x, 1))
      add('finR', soft(s.earR.x - .8 * behind.finZ + .5 * behind.finX + .9 * s.rise.x, 1))
      add('tuftX', soft(behind.tuftX + .8 * s.rise.x, .7))
      add('tuftZ', soft(behind.tuftZ, .7))
      add('hairX', own * .15 * s.hairX.x + .1 * s.rise.x)
      add('hairY', own * .21 * s.hairY.x)
      add('hairZ', soft(own * .3 * s.hairZ.x + .5 * swing, .13))
      // 整个人绕着被拎住的地方转多少，往上提了多少。
      if (lifted > .001) q.hang = { ...hook, angle: (.3 + .32 * own) * swing * lifted, lift: own * (.24 * lifted + .1 * s.rise.x) }
      if (!own) return

      const { acted } = this
      acted.tiltY = facing(acted.tiltY ?? 0)[0]
      for (const key in acted) if (key in q) q[key] += own * acted[key]
      const down = 1 - min(1, lifted), shift = s.shift.x * down
      add('tiltX', k * pitch + own * (.9 * land - .35 * s.stoop.x - .1 * breath))
      add('tiltY', k * yaw)
      add('tiltZ', k * roll)
      add('twist', own * s.twist.x)
      add('hipY', own * s.hips.x * down)
      add('lean', own * (s.lean.x - .12 * breath))
      add('bend', own * -.3 * shift)
      add('shift', own * shift)
      add('push', own * -.35 * s.stoop.x * down)
      add('squat', own * (.5 * s.stoop.x * down + max(-.012, land) - .03 * max(0, breath)))
      add('flare', own * .6 * s.flare.x)
      add('swayX', own * 1.2 * behind.armX)
      add('swayY', own * -1.2 * behind.armY)
      add('swayZ', own * 1.2 * behind.armZ)
      add('turning', own * 1.2 * behind.armTurn)
      for (const [side, sign] of sides) {
        add('shrug' + side, own * (s.shrug.x + .5 * lifted - 1.5 * max(0, land) + .9 * breath))
        // 踮起脚看高处，落地弹起来时脚跟也离一下地。平时两只脚踩稳了不动。
        q['heel' + side] = max(min(0, q['heel' + side]), q['heel' + side] + own * (max(0, s.reach.x) + 7 * max(0, -land)) * down)
      }
      // 落地时压扁一点，拎着时抻长一点。
      add('stretch', own * (.035 * lifted + .12 * s.rise.x - .45 * land))

      // 一被拎起来，手就从身前身后放开，落地站稳了再慢慢放回去。
      const open = own * max(min(1, lifted), s.loose.x)
      for (const [side] of sides) {
        q['clasp' + side] *= 1 - open
        q['behind' + side] *= 1 - open
      }
      // 吊着：脚尖垂下去，两腿跟着晃，慌的时候扑腾几下。
      const air = own * min(1, lifted), { heel, up, ahead } = dangling(air), trail = soft(s.trail.x, .5)
      if (air < .001) return
      const panic = now.carried ? exp(-max(0, t - since - .6) / 1.3) : 0, paddle = sin(2 * PI * 1.9 * (t - since))
      for (const [side, sign] of sides) {
        q['heel' + side] = q['heel' + side] * (1 - air) + heel
        q['turn' + side] *= 1 - air
        q['step' + side + 'X'] = q['step' + side + 'X'] * (1 - air) - trail * air
        q['step' + side + 'Y'] = q['step' + side + 'Y'] * (1 - air) - up + .17 * air + .09 * panic * max(0, sign * paddle) * air
        q['step' + side + 'Z'] = q['step' + side + 'Z'] * (1 - air) - ahead + .1 * air + .24 * panic * sign * paddle * air
      }
      add('squat', up)
      add('push', -.8 * ahead)
      q.leap = max(q.leap ?? 0, air * (.42 + .5 * panic))
      add('flare', own * .5 * s.rise.x)
    },
  }
}
