// 现成的表情几乎都用苹果 ARKit 那套名字（browInnerUp、mouthSmile……）。这里把每个名字翻成 face.mjs 的量，
// 找到新的表情，搬来就能用在她脸上。左右都是她自己的左右。
//
// recipes 和 moods 里的搭配、时长取自 TalkingHead 的 animEmojis、animMoods（MIT，见 LICENSE-talkinghead.txt），
// 去掉了要用手的和她脸上做不出来的。数组里两三个数是「从多少到多少、偏向小的一头几次方」，每次随机取。

const { max, min, exp } = Math

// 先走多少秒到位，再停多少秒。shapes 里写到位以后的样子。
export const recipes = {
  smile: { seconds: [.3, 2], shapes: { mouthSmile: .5 } }, // 🙂
  sweet: { seconds: [.3, 2], shapes: { browInnerUp: .6, eyeSquintLeft: 1, eyeSquintRight: 1, mouthSmile: .7 } }, // 😊
  bright: { seconds: [.3, 2], shapes: { browInnerUp: .6, eyeWideLeft: .7, eyeWideRight: .7, jawOpen: .1, mouthOpen: .3, mouthSmile: .7 } }, // 😃
  wink: { seconds: [.5, .2], shapes: { mouthSmile: .5, mouthOpen: .2, mouthSmileLeft: .5, eyeBlinkLeft: 1, bodyRotateX: .05, bodyRotateZ: -.05 } }, // 😉
  think: { seconds: [.5, 1.5], shapes: { browDownLeft: 1, browOuterUpRight: 1, eyeSquintLeft: .6, mouthFrownLeft: .7, mouthFrownRight: .7, mouthPucker: .1, mouthRight: .5, mouthRollLower: .5 } }, // 🤔
  plead: { seconds: [1, 1], shapes: { browInnerUp: 1, eyeWideLeft: .9, eyeWideRight: .9, mouthFrownLeft: 1, mouthFrownRight: 1, mouthPucker: 1 } }, // 🥺
  flush: { seconds: [1, 1], shapes: { browInnerUp: 1, eyeWideLeft: .5, eyeWideRight: .5, mouthFunnel: .5, mouthPucker: .4 } }, // 😳
  cross: { seconds: [1, 1.5], shapes: { browDownLeft: 1, browDownRight: 1, mouthFrownLeft: 1, mouthFrownRight: 1, bodyRotateX: .15 } }, // 😠
  scream: { seconds: [.5, 1.5], shapes: { browInnerUp: .8, eyeWideLeft: .5, eyeWideRight: .5, jawOpen: .7, mouthFunnel: .5 } }, // 😱
  grit: { seconds: [.5, 1.5], shapes: { browDownLeft: 1, browDownRight: 1, browInnerUp: 1, mouthPucker: .5, mouthStretchLeft: 1, mouthStretchRight: 1 } }, // 😬
  grin: { seconds: [.3, 2], shapes: { browInnerUp: .3, eyeSquintLeft: 1, eyeSquintRight: 1, jawOpen: .2, mouthOpen: .3, mouthSmile: .7 } }, // 😄
  laugh: { seconds: [.3, 2], shapes: { browInnerUp: .3, eyeSquintLeft: 1, eyeSquintRight: 1, eyesClosed: .6, jawOpen: .3, mouthSmile: .7 } }, // 😆
  smug: { seconds: [.3, 2], shapes: { browDownRight: .1, browInnerUp: .7, browOuterUpRight: .2, eyeSquintLeft: 1, eyeSquintRight: .8, mouthLeft: .4, mouthPucker: .4, mouthSmile: .2, mouthSmileLeft: .4, mouthSmileRight: .2, mouthStretchLeft: .5 } }, // 😏
  blank: { seconds: [.3, 2], shapes: { browInnerUp: .4, eyeWideLeft: .7, eyeWideRight: .7, mouthRollLower: .3, mouthStretchLeft: 1, mouthStretchRight: 1 } }, // 😐
  bored: { seconds: [1, 1], shapes: { browDownRight: .1, browInnerUp: .7, browOuterUpRight: .2, eyeSquintLeft: 1, eyeSquintRight: .8, mouthFrownLeft: 1, mouthFrownRight: 1, mouthLeft: .2, mouthPucker: .5, mouthRollLower: .2, mouthStretchLeft: .5 } }, // 😒
}

// 没在做表情的时候，眉眼和嘴角隔多久动一下、动多少、停多久。
export const moods = {
  neutral: {
    baseline: {},
    mouth: { delay: [1, 5], move: [.1, .5], hold: [.1, 5, 2], shapes: { mouthRollLower: [0, .3, 2], mouthStretchLeft: [0, .3], mouthStretchRight: [0, .3], mouthPucker: [0, .3] } },
    brows: { delay: [.1, 5], move: [.1, .5], hold: [1, 5, 2], shapes: { eyeSquintLeft: [0, .3, 2], eyeSquintRight: [0, .3, 2], browInnerUp: [0, .3, 2], browOuterUpLeft: [0, .3, 2], browOuterUpRight: [0, .3, 2] } },
  },
  happy: {
    baseline: { mouthSmile: .2 },
    mouth: { delay: [1, 5], move: [.1, .5], hold: [.1, 5, 2], shapes: { mouthLeft: [0, .3, 2], mouthSmile: [0, .2, 3], mouthRollLower: [0, .3, 2], mouthStretchLeft: [0, .3], mouthStretchRight: [0, .3], mouthPucker: [0, .3] } },
    brows: { delay: [.1, 5], move: [.1, .5], hold: [1, 5, 2], shapes: { eyeSquintLeft: [0, .3, 2], eyeSquintRight: [0, .3, 2], browInnerUp: [0, .3, 2], browOuterUpLeft: [0, .3, 2], browOuterUpRight: [0, .3, 2] } },
  },
}

// 几个随机数的平均，多半落在中间，偶尔才到两头。照 TalkingHead 的 gaussianRandom。
export function pick(range, random = Math.random) {
  if (!Array.isArray(range)) return range
  const [from, to, skew = 1] = range
  let r = 0
  for (let i = 0; i < 5; i++) r += random()
  return from + (r / 5) ** skew * (to - from)
}
// 两头慢、中间快。照 TalkingHead 的 sigmoidFactory(5)。
const bend = x => 1 / (1 + exp(-5 * x)) - .5
export const ease = t => .5 / bend(1) * bend(2 * min(1, max(0, t)) - 1) + .5

// 演表情。play 做一个，没在做的时候眉眼和嘴角自己有小动静。
export function performer(random) {
  const some = range => pick(range, random), plays = []
  const drifts = ['mouth', 'brows'].map(part => ({ part, wait: some(moods.neutral[part].delay), k: 0, shapes: {}, move: .3, hold: 0, t: 0 }))
  return {
    // gain 是做几成，quicken 是快慢（小于 1 更快），hold 是停多久，wait 是过多久才开始。
    play(name, { gain = 1, quicken = 1, hold, wait = 0 } = {}) {
      const { seconds: [move, stay], shapes } = recipes[name]
      plays.push({ name, shapes, move: move * quicken, gain, t: -wait, hold: hold ?? stay, fade: .42 })
    },
    // 正在做的几个马上收掉。
    calm(fade = .25) { for (const play of plays) { play.hold = min(play.hold, max(0, play.t - play.move)); play.fade = fade } },
    playing: name => plays.some(play => play.name === name && play.t > 0),
    // 走 h 秒，返回此刻的脸，用 ARKit 的名字。free 是没事的小动静留几成，正在做表情时只留三成。
    step(h, mood, free = 1) {
      const sum = { ...mood.baseline }
      const add = (shapes, k) => { for (const key in shapes) sum[key] = (sum[key] ?? 0) + shapes[key] * k }
      for (let i = plays.length - 1; i >= 0; i--) {
        const { shapes, move, gain, hold, fade } = plays[i], at = plays[i].t += h, after = at - move - hold
        if (after > fade) plays.splice(i, 1)
        else if (at > 0) add(shapes, gain * (after > 0 ? 1 - ease(after / fade) : ease(at / move)))
      }
      if (plays.length) free = min(free, .3)
      for (const d of drifts) {
        if (d.wait > 0) {
          d.wait -= h
          d.k = max(0, d.k - h / .4)
          if (d.wait <= 0) {
            const spec = mood[d.part]
            d.shapes = Object.fromEntries(Object.entries(spec.shapes).map(([k, v]) => [k, some(v)]))
            d.move = some(spec.move)
            d.hold = some(spec.hold)
            d.t = 0
          }
        } else {
          d.t += h
          d.k = max(d.k, ease(d.t / d.move))
          if (d.t > d.move + d.hold) d.wait = some(mood[d.part].delay)
        }
        // 挂件小，小动静要放大一倍才看得出来。
        add(d.shapes, 2 * ease(d.k) * free)
      }
      return sum
    },
  }
}

// 挂件小，眉眼要比占满屏幕的头像动得大才看得出来。
export function faceOf(s) {
  const v = name => s[name] ?? 0
  const smile = v('mouthSmile') + .5 * (v('mouthSmileLeft') + v('mouthSmileRight'))
  const frown = .5 * (v('mouthFrownLeft') + v('mouthFrownRight')), stretch = .5 * (v('mouthStretchLeft') + v('mouthStretchRight'))
  const pucker = v('mouthPucker'), funnel = v('mouthFunnel'), jaw = v('jawOpen'), roll = v('mouthRollLower')
  const squint = .5 * (v('eyeSquintLeft') + v('eyeSquintRight'))
  // 眯着眼张嘴笑，画成两道弯弯的弧。
  const arc = min(1, max(0, (squint * smile - .35) / .3)) * min(1, max(0, (jaw + v('eyesClosed') - .3) / .4))
  const side = which => {
    const raise = v('browOuterUp' + which), press = v('browDown' + which), inner = v('browInnerUp')
    return {
      brow: 9 * inner + 9 * raise - 7 * press,
      knit: .9 * press + .45 * raise - .85 * inner,
      lid: min(1, v('eyeBlink' + which) + v('eyesClosed') * (1 - arc) + .26 * v('eyeSquint' + which) + arc) - .2 * v('eyeWide' + which),
    }
  }
  const l = side('Left'), r = side('Right')
  return {
    browL: l.brow, browR: r.brow, knitL: l.knit, knitR: r.knit, lidL: l.lid, lidR: r.lid, arc,
    pupil: -.12 * .5 * (v('eyeWideLeft') + v('eyeWideRight')),
    lift: 11 * smile - 21 * frown - 3 * stretch - 3 * roll - 2 * pucker,
    wide: 6 * smile - 9 * pucker - 10 * funnel + 6 * stretch - 3 * frown - 2 * roll,
    open: 44 * jaw + 34 * v('mouthOpen') + 15 * funnel, round: min(1, 1.5 * funnel),
    side: 7 * (v('mouthLeft') - v('mouthRight')), skew: 5 * (v('mouthSmileLeft') - v('mouthSmileRight')),
  }
}

/**
 * 真人表演时脸上量到的几样，换成她的脸：squint 下眼皮抬起几成，jaw 嘴张开几成，corner、wide 嘴角往上、往两边走了几厘米，
 * browIn 眉头、browL 和 browR 眉梢抬起几成，都可以是负的。
 */
export function mien({ squint = 0, jaw = 0, corner = 0, wide = 0, browIn = 0, browL = 0, browR = 0 }) {
  const up = x => max(0, x)
  const s = {
    eyeSquintLeft: up(squint), eyeSquintRight: up(squint), jawOpen: up(jaw - .04),
    mouthSmile: up(corner) / 1.1, mouthFrownLeft: up(-corner) / .4, mouthFrownRight: up(-corner) / .4,
    mouthStretchLeft: up(wide) / 1.2, mouthStretchRight: up(wide) / 1.2, mouthPucker: up(-wide) / .8,
    browInnerUp: up(browIn), browDownLeft: up(-browIn), browDownRight: up(-browIn),
    browOuterUpLeft: .7 * up(browL), browOuterUpRight: .7 * up(browR),
  }
  return faceOf(s)
}
