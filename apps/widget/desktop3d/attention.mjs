// 她在注意什么。鼠标到了身边就看过去，被摸头、被拎起来、被放下各有各的反应，没人理时站定的那几秒里看看你、想点事情。
// 平时怎么站、往哪边看照真人的录像，由 idle.mjs 给出。她注意到什么的时候，那边的头和眼睛让开，身子也收小，听这边的。
// 手上有事、正在做小动作的时候这边整个让开，只有被拎起来还会跟着晃。
// 眉眼嘴角多久动一下、看你多久，照 TalkingHead 的做法，见 express.mjs。眼睛和头怎么转见 gaze.mjs，身子怎么跟见 body.mjs。
import { bodily, spring } from './body.mjs'
import { faceOf, mien, moods, performer, pick } from './express.mjs'
import { aside, gazer, REST } from './gaze.mjs'
import { hearts as floating } from './marks.mjs'
import { smooth } from './motion.mjs'

const { abs, atan2, exp, hypot, max, min, sign } = Math
const clamp = (x, a, b) => min(b, max(a, x))
const STEP = 1 / 120
// 挂件上一个模型单位是多少像素。
const SCALE = 38.6

// 脸上每一样多快到位，数字越大越快。没写的是 12，眼珠自己有快慢，直接到位。
const quick = { lidL: 22, lidR: 22, arc: 16, open: 15, round: 18, flush: 1.6, pupil: 7, shine: 6, lookX: 400, lookY: 400 }
// 脸上每一样动一个单位，画面上大约挪几个像素。
const drawn = { lidL: 9, lidR: 9, arc: 5, round: 5, flush: 0, shine: 0, pupil: 0, knitL: 0, knitR: 0, skew: 0 }

export function company({ random = Math.random } = {}) {
  const some = range => pick(range, random), chance = k => random() < k
  let t = 0, left = 0

  // 鼠标离两眼正中多远，单位是窗口里的像素。reached 晚一百毫秒，她反应要慢一点点。
  let mouse = null, before = null, reached = { x: 0, y: 0 }, vx = 0, vy = 0, moving = 0, still = 0, stroke = 0
  // bored 是看腻了几成。
  let interest = 0, bored = 0, watching = false, seen = -99, watched = -99, missed = -99, nextPeek = 5 + 10 * random()
  // 被摸：摸了多少，手最近一次掉头是什么时候。fond 是刚被摸过、理过，心情好一阵子。
  let pet = 0, petted = false, turned = -99, heading = 0, fond = 0
  // pinch 是手捏在哪，hook 是她绕着哪儿晃，hold 是窗口正往哪边走。
  let pinch = { x: 0, y: 2.1 }
  const hook = { ...pinch }
  let carried = false, landed = true, liftedAt = -99, droppedAt = -99, hold = { x: 0, y: 0, toX: 0, toY: 0, at: 0 }

  // queue 是排好的几步，每一步是几点钟做什么。plan 是这一次站定以后，几点钟看看你或者想点什么。
  let queue = [], plan, last = '', tilt = 0, flashed = -9, blink = 9
  let hearts = [], nextHeart = 0, side = -1
  const eyes = gazer(random), acting = performer(random)
  let nextFlick = 2 + 4 * random()
  // 她自己拿主意看哪儿时是一，照平时那样站着时是零。眼睛先过去，头和身子随后。base 是平时的站法此刻给了多少。
  const lead = spring(1.25, .95), first = spring(6, 1)
  let base = {}

  const body = bodily(), { twitch, kick, gasp } = body
  const face = {}
  // share 是眼神和表情此刻归她自己几成，手上有事时是零。handed 是交接到哪儿了，半秒交完，头不会一下子甩回去。
  let free = true, share = 1, handed = 1
  let speed = 0, pace = 20

  const flash = () => { flashed = t } // 眉毛一扬，认出你了
  function look(kind, yaw = 0, pitch = 0, more = {}) {
    const far = abs(yaw - eyes.at.yaw) + abs(pitch - eyes.at.pitch)
    eyes.at = { kind, yaw, pitch, share: kind === 'you' ? .86 : kind === 'rest' ? 1 : .62, pace: .5, since: t, ...more }
    // 头要转一大截时，多半会顺便眨一下眼。
    if (far > .4 && chance(.6)) blink = 0
    eyes.settle(t)
  }
  const rest = () => look('rest', REST)
  const later = (...steps) => { queue = steps.map(([wait, act]) => [t + wait, act]) }

  // 站定了没人理她时，有时想点什么。后面的数是多半想到它、要几秒。then 接在上一步后面。
  const thoughts = {
    ponder: [.32, 4.2, (flip, then) => {
      look('away', REST - .32 * flip, -.42)
      tilt = .1 * flip
      acting.play('think', { gain: .9, quicken: .7, hold: 1.7 })
      then(2.4, () => { tilt = 0; look('you'); acting.play('bright', { gain: .75, quicken: .6, hold: .7 }); twitch('both', .3); kick(1.6); gasp(1.3) })
      then(1.8, rest)
    }],
    peek: [.2, 1.8, (flip, then) => {
      look('away', REST + .5 * flip, .08, { share: .16 })
      then(.55 + .5 * random(), () => look('away', REST - .42 * flip, -.02, { share: .3 }))
      then(.7, rest)
    }],
    sweet: [.24, 3.4, (flip, then) => {
      look('you')
      flash()
      tilt = .09 * flip
      acting.play('sweet', { gain: .9, wait: .25, hold: 2.4 })
      then(3.4, () => { tilt = 0; rest() })
    }],
    // 听见什么动静：那只耳朵先抖，眼睛再过去，过一拍头才转。
    hark: [.24, 1.7, (flip, then) => {
      const ear = flip > 0 ? 'L' : 'R'
      twitch(ear, .62)
      twitch(ear, .4, .22)
      then(.16, () => { look('away', REST + .75 * flip, -.12, { pace: .75 }); acting.play('bright', { gain: .4, quicken: .5, hold: .5 }) })
      then(1.5, rest)
    }],
    wink: [.05, 1.9, (flip, then) => {
      look('you')
      acting.play('wink', { wait: .5, hold: .32 })
      tilt = -.08
      then(1.9, () => { tilt = 0; rest() })
    }],
  }
  // lull 是还要站定几秒才接着动。一次站定最多来一样，来不及做完的不做。
  function muse(lull) {
    if (!lull) { plan = undefined; return }
    plan ??= t + some([.2, 2])
    if (t < plan || lull < 1.8) return
    plan = Infinity
    const happy = fond > .25
    if (chance(happy ? .55 : .4)) {
      // 看看你，笑一下。
      const seconds = min(lull, some([2, 5]))
      look('you')
      flash()
      if (chance(.75)) acting.play('smile', { gain: .8, hold: seconds - .5 })
      later([seconds, rest])
    } else if (chance(.7)) {
      const list = Object.entries(thoughts).filter(([name, [, seconds]]) => name !== last && seconds < lull + .3)
      const odds = ([name, [k]]) => name === 'wink' && happy ? 4 * k : k
      let r = random() * list.reduce((sum, one) => sum + odds(one), 0)
      const found = list.find(one => (r -= odds(one)) <= 0)
      if (!found) return
      last = found[0]
      found[1][2](chance(.5) ? 1 : -1, (wait, act) => queue.push([(queue.at(-1)?.[0] ?? t) + wait, act]))
    }
  }

  // 鼠标走得多快、停了多久、值不值得看。
  function sense(h) {
    vx = vy = 0
    if (mouse && before) { vx = (mouse.x - before.x) / h; vy = (mouse.y - before.y) / h }
    before = mouse && { ...mouse }
    moving += (hypot(vx, vy) - moving) * (1 - exp(-h / .07))
    stroke += (vx - stroke) * (1 - exp(-h / .05))
    still = moving > 14 ? 0 : still + h
    if (mouse) { const k = 1 - exp(-h / .09); reached.x += (mouse.x - reached.x) * k; reached.y += (mouse.y - reached.y) * k }
    // 离得近、又在动，才值得一直看。看上十来秒就腻了，隔一阵才又有兴趣，你在旁边干活时她不会老盯着。
    const lively = mouse && moving > 24, heed = lively ? clamp(1.7 - hypot(mouse.x, mouse.y) / 190, 0, 1) * (1 - bored) : 0
    interest += (heed - interest) * (1 - exp(-h / (heed > interest ? .13 : 1.1)))
    bored = petted || carried ? 0 : watching && lively ? min(1, bored + h / 12) : max(0, bored - h / 90)
    fond = max(0, fond - h / 45)
  }

  // 在头上来回摸才算，路过一趟不算。
  function stroked(h) {
    const over = !!mouse && !carried && mouse.y > -100 && mouse.y < 8 && abs(mouse.x) < 66
    if (abs(stroke) > 40 && sign(stroke) !== heading) {
      if (over && heading) turned = t
      heading = sign(stroke)
    }
    if (over && t - droppedAt > 1.6) pet = clamp(pet + (t - turned < 1.2 ? 1 : .22) * (abs(vx) / 330 + abs(vy) / 700) * h - (moving < 14 ? .3 * h : 0), 0, 1)
    else pet = max(0, pet - h / .8)
    if (free && !petted && pet > .16) {
      petted = true
      acting.calm()
      body.calm()
      queue = []
      flash()
      tilt = 0
      eyes.at = { ...eyes.at, kind: 'hand', since: t }
    }
    if (!petted || pet >= .06) return
    petted = false
    fond = 1
    if (carried) return
    // 手拿开了：睁开眼看看你，高兴得很。
    look('you', 0, -.05, { pace: .6 })
    acting.play('bright', { gain: 1.15, quicken: .8, hold: .6 })
    twitch('both', .34, .1)
    kick(2.4)
    // 被摸得咯咯笑，整段照真人笑的样子。
    body.perform('giggle')
    later([5.4, rest])
    watching = false
    watched = t
  }

  // 被拎起来时一惊。放下时先屈膝接住，眼睛闭得紧紧的，睁开以后有点生气，看了你两眼又好了。
  function moved(h) {
    if (carried && t - liftedAt < h * 1.5) {
      acting.calm(.1)
      body.calm()
      queue = []
      petted = false
      pet = tilt = 0
      acting.play('scream', { quicken: .28, hold: .75 })
      twitch('both', .6)
      kick(3)
    }
    if (carried || landed) return
    landed = true
    body.thud(3.6)
    body.ruffle(2.2)
    acting.calm(.08)
    twitch('both', -.5)
    kick(-3)
    later(
      [.55, () => { look('you', 0, -.08, { pace: .7 }); blink = 0 }],
      [.8, () => acting.play('cross', { gain: .85, quicken: .35, hold: .85 })],
      [2.2, () => { fond = .8; tilt = .1; acting.play('sweet', { gain: 1, quicken: .9, hold: 1.5 }); twitch('both', .25) }],
      [4.2, () => { tilt = 0; rest() }],
    )
  }

  // 有事要忙了：没做完的都放下，眼睛和头回到平常的方向，等手上空了再说。
  function busy() {
    if (petted || watching || queue.length || body.performing) acting.calm()
    petted = watching = false
    interest = tilt = 0
    body.calm()
    queue = []
    eyes.at = { kind: 'rest', yaw: REST, pitch: 0, share: 1, pace: .6, since: 0 }
    plan = undefined
    // 忙着的时候被放下就算落地了，不等闲下来再补一次屈膝。
    landed ||= !carried
    if (carried && t - liftedAt < STEP * 1.5) twitch('both', .6)
  }

  // 拎在半空：先慌，低头看看地面，再看看你，发现挺稳当就不怕了。
  function dangled(h) {
    const s = t - liftedAt, passed = at => s >= at && s - h < at
    eyes.at = s < .85 ? { kind: 'carried', yaw: .05, pitch: -.1, share: .5, pace: 1 }
      : s < 2 ? { kind: 'carried', yaw: REST + .1, pitch: .62, share: .75, pace: .8 }
      : { kind: 'carried', yaw: clamp(hold.x / 900, -.6, .6), pitch: .05, share: .7, pace: .6 }
    if (passed(.85)) acting.play('grit', { gain: .55, quicken: .4, hold: .9 })
    if (passed(2.2)) { acting.play('bright', { gain: .9, quicken: .8, hold: 2.2 }); fond = max(fond, .4) }
  }

  // 鼠标来了：靠近它的那只耳朵竖起来，眼睛马上过去，头随后。好一会儿没见过鼠标，还会小小地「咦」一声。
  function noticed() {
    watching = true
    queue = []
    tilt = 0
    const near = mouse.x >= 0 ? 'L' : 'R'
    twitch(near, .5)
    twitch(near === 'L' ? 'R' : 'L', .3, .09)
    gasp(t - watched > 15 ? 1.9 : .8)
    if (t - watched > 5) {
      acting.calm(.12)
      acting.play('flush', { gain: .95, quicken: .17, hold: .42, wait: .1 })
      kick(2.2)
      acting.play('smile', { gain: .8, wait: 1, hold: 2.4 })
    }
    seen = t
  }
  // 鼠标走了：看看你。刚玩过的会舍不得，朝它走的那边再望一眼。
  function parted() {
    watching = false
    watched = t
    if (fond > .3 && t - missed > 20) {
      missed = t
      look('away', clamp(atan2(reached.x, 380), -.75, .75), clamp(atan2(reached.y, 420), -.3, .4), { pace: .4 })
      acting.play('plead', { gain: .7, quicken: .6, hold: 1.1 })
      tilt = -.09 * sign(reached.x)
      later([2, () => { tilt = 0; look('you') }], [3.4, rest])
    } else {
      look('you')
      if (chance(.7)) acting.play('smile', { gain: .8, hold: 1.1 })
      later([1.6, rest])
    }
  }

  // 这一刻看哪儿。
  function attend(h, lull) {
    if (carried) return dangled(h)
    if (petted) {
      // 眼睛往手那边抬一下，随后舒服得眯起来。
      eyes.at = { kind: 'hand', yaw: clamp(reached.x / 420, -.2, .2) - .06, pitch: -.2, share: .9, pace: .55 }
      return
    }
    // 刚放下、手刚拿开，先把那几步做完。
    const engaged = queue.length && (t - droppedAt < 4.3 || t - watched < 2.2)
    if (!engaged) {
      if (!watching && mouse && interest > .3) noticed()
      if (watching && (interest < .1 || !mouse)) parted()
      if (watching) {
        const yaw = atan2(reached.x, 380)
        eyes.at = { kind: 'mouse', yaw, pitch: atan2(reached.y, 420), share: .66, pace: t - seen < .5 ? .85 : .6, since: seen }
        // 盯久了会歪一歪头，像小狗。
        if (still > .55 && still - h <= .55) tilt = chance(.75) ? -.17 * sign(yaw - .01) : 0
        if (still === 0 && moving > 60) tilt *= exp(-h / .3)
        return
      }
    }
    if (queue.length) { if (t >= queue[0][0]) queue.shift()[1]() }
    else if (mouse && moving > 500 && t > nextPeek && hypot(mouse.x, mouse.y) < 700) {
      // 远处有东西一晃而过，偶尔瞟一眼。
      nextPeek = t + some([15, 60])
      look('away', clamp(atan2(reached.x, 380), -.9, .9), clamp(atan2(reached.y, 420), -.5, .5), { share: .4, pace: .7 })
      later([1.2, rest])
    } else if (!body.performing) muse(lull)
  }

  function expression(h) {
    const shapes = acting.step(h, fond > .25 ? moods.happy : moods.neutral, petted || carried ? .3 : 1), f = faceOf(shapes)
    f.lookX = eyes.eye.x
    f.lookY = eyes.eye.y
    f.flush = max(.75 * min(1, 1.6 * pet), .32 * fond, .5 * acting.playing('flush'))
    f.shine = .3 * fond + .12 * interest
    f.cat = f.wave = 0
    // 正照着真人演的那一段，脸也听它的。
    if (body.performing) {
      const { acted } = body, real = mien(acted)
      for (const key in real) f[key] = key === 'arc' ? max(f.arc, real.arc) : f[key] + real[key]
      f.lookX += aside(acted.eyeY ?? 0)
      f.lookY += 36 * (acted.eyeX ?? 0)
    }
    if (t - flashed < .24) { f.browL += 8; f.browR += 8 }
    if (petted) {
      const deep = clamp((pet - .28) / .3, 0, 1)
      f.lidL = max(f.lidL, .34 * min(1, pet / .3))
      f.lidR = max(f.lidR, f.lidL)
      f.arc = max(f.arc, deep)
      f.cat = 9 * deep
      f.lift += 4 - 9 * deep
      f.wide += 1
      f.browL += 5 * deep
      f.browR += 5 * deep
      f.knitL -= .5 * deep
      f.knitR -= .5 * deep
    }
    if (carried && t - liftedAt > .8 && t - liftedAt < 2.1) { f.wave = 3; f.lift -= 6; f.lidL -= .12; f.lidR -= .12 }
    // 落地那一下，眼睛闭得紧紧的。
    if (!carried && t - droppedAt < .5) Object.assign(f, { lidL: 1, lidR: 1, knitL: .9, knitR: .9, wave: 3.4, lift: -9, wide: 2, open: 0, round: 0, browL: -5, browR: -5 })
    // 往下看时眼皮跟着放低，往上看时抬起来。
    const lower = (f.lookY > 0 ? .018 : .008) * f.lookY
    f.lidL += lower
    f.lidR += lower
    let rush = 0
    for (const key in f) {
      const old = face[key] ?? f[key]
      face[key] = old + (f[key] - old) * (1 - exp(-h * (quick[key] ?? 12)))
      if (key !== 'lookX' && key !== 'lookY') rush += abs(face[key] - old) * (drawn[key] ?? .16)
    }
    return { shapes, rush: rush / h }
  }

  function tick(h, lull) {
    t += h
    blink += h
    handed = clamp(handed + (free ? h : -h) / .5, 0, 1)
    share = smooth(handed)
    // 还没落地又被拎起来时，慢慢换到新捏的地方。
    const slide = body.lifted < .02 ? 1 : 1 - exp(-h / .12)
    hook.x += (pinch.x - hook.x) * slide
    hook.y += (pinch.y - hook.y) * slide
    // 窗口停住不动时不会再有消息来，过一会儿就当没在动。
    const fresh = t - hold.at < .06
    hold.x += ((fresh ? hold.toX : 0) - hold.x) * (1 - exp(-h / .04))
    hold.y += ((fresh ? hold.toY : 0) - hold.y) * (1 - exp(-h / .04))
    sense(h)
    stroked(h)
    // 耳朵时不时自己抖一下，和看哪儿没关系。
    if (t > nextFlick) {
      nextFlick = t + some([3, 12])
      if (free && !petted && !carried) twitch(chance(.5) ? 'L' : 'R', .22 + .16 * random())
    }
    if (free) { moved(h); attend(h, lull) } else busy()
    const own = +(eyes.at.kind !== 'rest' || petted || carried || body.performing)
    lead.to(own, h)
    first.to(own, h)
    // 头还没完全转过来的时候，眼睛先补上差的那一截。
    const behind = clamp(1 - lead.x, 0, 1) * first.x
    eyes.step(t, h, { yaw: behind * (base.tiltY ?? 0), pitch: behind * (base.tiltX ?? 0) })
    const { shapes, rush } = expression(h)
    const keen = watching ? min(1, 2 * interest) : 0
    body.step(h, {
      head: eyes.head, tilt, keen, pet, petted, hand: petted ? clamp((mouse?.x ?? 0) / 60, -1, 1) : 0, stroke: clamp(stroke / 420, -1, 1), shapes, carried, hold,
      perk: .13 * keen - .4 * min(1, 1.4 * pet) - .2 * max(0, shapes.mouthFrownLeft ?? 0) + .06 * fond,
    })
    // 画面上最快的地方每秒走几个像素，决定这会儿要画多密。
    speed = max(eyes.turning(h) + eyes.speed + rush + body.speed + 24 * abs(lead.v) * min(1, 4 * abs(base.tiltY ?? 0)), speed - h * 400)
    pace = speed > 14 ? 30 : 20
    // 摸得舒服了，隔一会儿飘一颗小爱心，左右轮着来。
    if (petted && pet > .62 && t > nextHeart) {
      hearts.push({ at: t, side, size: .38 + .12 * random() })
      side = -side
      nextHeart = t + 1 + .6 * random()
    }
    hearts = hearts.filter(({ at }) => t - at < 1.6)
  }

  // 平时的站法让出几成。头和眼睛全让，身子和手让一多半，脚已经挪过去了就留在那儿。拎起来以后全都不算了。
  const parts = [[/^tilt/, 1, 1], [/^(shift|push|squat|hip|lean|twist|bend|shrug|wrist|elbow|palm|curl|raise)/, .6, 1], [/^(step|heel|turn)/, 0, 1]]

  // 把这一刻的眼神和表情加到姿势上。被点到时抬头看过来，那一下的头和眼睛让给 motion.mjs。
  function dress(p) {
    const q = { ...p }, own = share, k = own * (1 - max(p.look ?? 0, 0))
    base = p.base ?? {}
    const away = clamp(lead.x, 0, 1), up = clamp(body.lifted, 0, 1)
    for (const key in base) {
      const part = parts.find(([name]) => name.test(key))
      if (part && key in q) q[key] -= own * base[key] * (away * part[1] * (1 - up) + up * part[2])
    }
    if (hearts.length) q.marks = [...q.marks ?? [], ...floating(hearts.map(one => ({ ...one, age: t - one.at })))]
    body.dress(q, own, k, hook)
    if (!own) return q

    const shut = max(body.shut, blink < .3 ? min(1, blink / .07) * (1 - clamp((blink - .11) / .15, 0, 1)) : 0), arc = k * (face.arc ?? 0)
    q.close = max(q.close, k * shut, arc)
    q.delight = max(q.delight, arc)
    // 站姿自己带的一点眼神让开大半，免得两边抢。
    q.gaze *= 1 - .7 * k
    q.down *= 1 - .7 * k
    const mine = { ...p.face }
    if (base.lookX) mine.lookX -= k * clamp(first.x, 0, 1) * base.lookX
    if (base.lookY) mine.lookY -= k * clamp(first.x, 0, 1) * base.lookY
    for (const key in face) if (key !== 'arc') mine[key] = (mine[key] ?? 0) + k * face[key]
    q.face = mine
    return q
  }

  return {
    // 鼠标在哪儿，从两眼正中算起。看不到鼠标时给 null。
    point(at) {
      if (at && !mouse) { before = { ...at }; reached = { ...at } }
      mouse = at && { ...at }
    },
    // 按住拖起来、松手放下。carry 是窗口正以每秒多少像素移动。
    grab() {
      carried = true
      landed = false
      liftedAt = t
      hold = { x: 0, y: 0, toX: 0, toY: 0, at: t }
      // 捏在哪儿就绕着哪儿晃。捏得低也当成捏在上半身，不会头朝下荡过去。两眼正中在画面正中的左上方。
      if (mouse) pinch = { x: clamp((mouse.x - 18) / SCALE, -1, 1), y: clamp((26 - mouse.y) / SCALE, 1.2, 2.4) }
    },
    carry(x, y) { hold.toX = x; hold.toY = y; hold.at = t },
    drop() { if (carried) { carried = watching = false; droppedAt = watched = t } },
    // idle 是她此刻站着、手上没有事，眼神和表情才归她自己。lull 是平时的站法还要站定几秒，正动着就是零。
    advance(dt, idle = true, lull = 0) { free = idle; for (left += dt; left > STEP - 1e-9; left -= STEP) tick(STEP, lull) },
    dress,
    get fps() { return pace },
    // 正被摸着，手上有事时也算。
    get stroked() { return pet > .16 },
    get carried() { return carried },
    // 正陪着你，这时别去做待机小动作。
    get engaged() { return carried || petted || body.performing },
    // 正一心看着什么，这时站稳了别动。
    get absorbed() { return carried || petted || watching || body.performing },
    // 她这会儿在做什么，测试和取景时看的。
    get doing() { return carried ? 'carried' : petted ? 'petted' : watching ? 'watching' : eyes.at.kind + (last && queue.length ? ' ' + last : '') },
  }
}
