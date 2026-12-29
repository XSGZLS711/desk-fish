// 待机。平时站几秒、照真人的样子动一段、再站几秒，见 sway.mjs，手多半垂着，有时叠到身前、背到身后。隔一到三分钟来一个小动作。
// 大动作（画画、睡觉、刷平板等）只表示她正在做的任务，不能放进这里。见 docs/DECISIONS.md。
import { enact, length, lids, raises } from './enact.mjs'
import { mien } from './express.mjs'
import { aside } from './gaze.mjs'
import { motion, smooth } from './motion.mjs'
import { smallActions } from './routine.mjs'
import { blinks, facing, restless, SETTLED, swaying, turnAt, wavering } from './sway.mjs'
import { track } from './track.mjs'

const { max, min, floor, sin, cos, exp, hypot, sqrt, PI } = Math

// 小动作。写着 take 的整段照真人演，身子、手、眼睛和脸都来自同一次表演，见 takes.mjs，
// 表里只补真人没有的：鳍耳、呆毛和眼角的泪。其余几段按时间表走，屈膝礼的先后与停顿照着 CMU 动作捕捉库里真人的记录排。
const tables = {
  // 两手先收到胸前，再一高一低往两边撑开，撑到头时眼睛闭紧。
  stretch: {
    take: 'stretch',
    // 撑到头时少转过去一点，右边的鬓角才不碰到袖口。
    tiltY: [[3.2, 0], [4, -.05], [4.7, -.05], [5.4, 0]],
    tuckR: [[1.5, 0], [2.1, 1], [5.4, 1], [6.3, 0]],
    finL: [[1.2, 0], [2.6, -.2], [4.6, -.18], [5.3, 0], [5.6, 0], [5.8, .16], [6.4, 0]],
    finR: [[1.3, 0], [2.7, -.2], [4.7, -.18], [5.4, 0], [5.65, 0], [5.85, .13], [6.45, 0]],
  },
  // 右手掩着嘴，头慢慢仰起来，合上嘴以后低头缓一缓。
  yawn: {
    take: 'yawn',
    tuckR: [[1.5, 0], [2.1, 1], [4.2, 1], [5.2, 0]],
    tear: [[3.4, 0], [4.2, 1], [5.4, 1], [5.7, 0]],
    finL: [[.8, 0], [2, -.27], [3.3, -.36], [4.7, -.28], [5.4, .02], [5.7, .2], [6.4, 0]],
    finR: [[.9, 0], [2.1, -.25], [3.4, -.34], [4.8, -.27], [5.45, .02], [5.75, .18], [6.45, 0]],
    tuftX: [[.8, 0], [2.2, .2], [4.6, .22], [5.4, -.05], [6.1, 0]],
  },
  // 听见什么似的，耳朵先竖起来，往左看一会儿，再转到右边看看。
  look: {
    take: 'look',
    finL: [[.02, 0], [.16, .36], [.5, .24], [2.6, .13], [2.8, .34], [3.3, .2], [6.1, .1], [7, 0]],
    finR: [[0, 0], [.12, .34], [.45, .22], [2.5, .12], [2.68, .36], [3.2, .22], [6, .1], [6.9, 0]],
  },
  // 站久了活动活动脚：踮起一只甩两下，再换另一只。
  // 真人这一脚踢得远，镜头从高处看，脚尖会出窗口底边，踢到头时收一点。
  foot: { take: 'foot', stepLZ: [[2.6, 0], [2.88, -.45], [3.3, -.45], [3.6, 0]] },
  // 一只手叉着腰，往两边看看有没有人来。左右翻过来，叉腰的手朝着你，不被头发挡住。waistL 是手在胯上搭稳了几成。
  akimbo: { take: 'akimbo', flip: true, waistL: [[2.4, 0], [2.9, 1], [6, 1], [6.5, 0]] },
  // 抬手把脸边的头发理一理，歪着头捋下来。
  tidy: {
    take: 'tidy',
    finR: [[.7, 0], [1.1, -.24], [2.9, -.2], [3.5, .16], [4, 0]],
    tuckR: [[1.1, 0], [1.8, 1], [3, 1], [4.1, 0]],
    steady: [[.5, 0], [1, 1], [3, 1], [3.8, 0]],
  },
  curtsy: {
    seconds: 7.8,
    // 两手分开，各捏住一侧裙边。
    pinchL: [[.3, 0], [1.2, 1], [5.2, 1], [6.3, 0]],
    pinchR: [[.42, 0], [1.34, 1], [5.26, 1], [6.24, 0]],
    // 重心先移到左脚，右脚贴着地往左后方划，脚尖点地，再屈膝往下沉。站直以后右脚才收回来。
    shift: [[.9, 0], [1.6, .1], [2.7, .13], [4.2, .1], [5.3, 0]],
    stepRX: [[1.3, 0], [2.15, .34], [4.45, .34], [5.25, 0]],
    stepRY: [[1.3, 0], [1.66, .055], [2.2, .008], [4.4, .008], [4.85, .06], [5.25, 0]],
    stepRZ: [[1.3, 0], [2.15, -.52], [4.45, -.52], [5.25, 0]],
    heelR: [[1.25, 0], [1.75, .34], [2.7, .62], [3.6, .6], [4.45, .38], [5.2, 0]],
    turnR: [[1.3, 0], [2.15, -.12], [4.45, -.12], [5.25, 0]],
    squat: [[1.15, 0], [1.7, .04], [2.85, .3], [3.2, .29], [3.6, .3], [4.6, .02], [5, .035], [5.6, 0]],
    push: [[1.3, 0], [2.7, -.05], [3.6, -.05], [4.7, 0]],
    hipX: [[1.6, 0], [2.8, .09], [3.6, .09], [4.6, 0]],
    hipY: [[1.2, 0], [2.6, -.09], [4, -.08], [5.2, 0]],
    tugL: [[1.35, 0], [2.8, 1], [3.6, .96], [4.75, .15], [5.25, 0]],
    tugR: [[1.45, 0], [2.88, 1], [3.62, .96], [4.82, .15], [5.3, 0]],
    gaze: [[.1, 0], [.26, -3.2], [.72, -2.8], [.92, 3.6], [2.1, 3.4], [2.5, 0], [4.7, 0], [4.86, 3.6], [6.2, 3.2], [6.6, 0]],
    down: [[.1, 0], [.4, .5], [.76, .46], [1.05, -.2], [2, -.16], [2.7, 0], [4.7, -.12], [5.8, -.2], [6.9, 0]],
    close: [[.8, 0], [.88, 1], [.92, 1], [1.08, 0], [1.98, 0], [2.42, 1], [4.38, 1], [4.72, 0], [5.72, 0], [5.8, 1], [5.85, 1], [6.03, 0]],
    delight: [[1.98, 0], [2.42, .5], [4.38, .5], [4.72, 0]],
    smile: [[.7, 0], [1.4, .26], [2.6, .4], [4.4, .42], [5.4, .56], [6.6, .3], [7.8, 0]],
    notice: [[.72, 0], [1.05, .22], [2, .12], [4.5, 0], [4.85, .32], [5.6, .14], [6.4, 0]],
    tiltX: [[.15, 0], [.55, .13], [.95, .06], [1.35, -.04], [1.75, -.03], [2.8, .3], [3.55, .32], [4.5, .06], [5, -.08], [5.7, -.06], [6.8, 0]],
    tiltY: [[.8, 0], [1.4, .13], [2, .1], [2.8, .02], [3.6, .02], [4.7, .14], [5.8, .15], [6.9, 0]],
    tiltZ: [[1.7, 0], [2.7, .05], [3.6, .055], [4.6, -.02], [5.2, -.07], [5.9, -.06], [6.9, 0]],
    lean: [[.3, 0], [1.05, .035], [1.5, -.02], [2.7, .2], [3.5, .21], [4.45, -.01], [5, -.025], [6, 0]],
    twist: [[.7, 0], [1.5, .05], [3.6, .02], [5.4, .04], [6.6, 0]],
    finL: [[1.5, 0], [2.7, -.12], [3.6, -.11], [4.55, .1], [5.3, .04], [6.2, 0]],
    finR: [[1.56, 0], [2.78, -.12], [3.66, -.11], [4.62, .1], [5.36, .04], [6.26, 0]],
  },
  bubbles: {
    seconds: 9,
    round: [[.22, 0], [.66, .8], [.95, 1], [2.36, 1], [2.62, .24], [2.86, .3], [3.12, 1], [4.42, 1], [4.7, .3], [5.5, .2], [6.5, 0]],
    parted: [[.22, 0], [.62, .5], [.92, .64], [2.38, .64], [2.6, .42], [2.88, .44], [3.12, .66], [4.36, .66], [4.6, .3], [5.6, .16], [6.6, 0]],
    gaze: [[.08, 0], [.24, 3.4], [.7, 3], [.9, 0], [1.42, -.4], [1.62, -4.4], [1.86, -.6], [2.4, -.8], [2.56, -6.4], [2.9, -5.6], [3.08, -.6], [4.32, -.8],
      [4.58, -5.4], [5.5, -8.8], [6.6, -9.8], [6.88, -8.2], [7.08, 4], [7.9, 3.4], [8.5, 0]],
    down: [[.08, 0], [.3, -.2], [.7, -.14], [.95, .3], [1.5, .2], [1.66, -.1], [1.9, .3], [2.42, .2], [2.58, -.2], [2.92, -.16], [3.1, .34], [4.3, .3],
      [4.7, -.2], [5.6, -.5], [6.6, -.56], [7.04, -.2], [7.9, -.14], [8.8, 0]],
    close: [[.72, 0], [.8, 1], [.84, 1], [1, 0], [2.72, 0], [2.8, 1], [2.84, 1], [3.02, 0], [6.68, 0], [6.76, 1], [6.86, 1], [7.02, .08], [7.3, .08], [7.5, .86], [8, .86], [8.25, 0]],
    delight: [[7.26, 0], [7.5, .8], [8, .8], [8.28, 0]],
    smile: [[0, 0], [.4, .1], [.8, 0], [4.7, 0], [5.6, .2], [6.7, .2], [7.3, .62], [8.1, .5], [9, 0]],
    laugh: [[7.2, 0], [7.5, .32], [7.95, .26], [8.3, 0]],
    notice: [[.05, 0], [.28, .42], [.7, .3], [4.5, .3], [5.4, .42], [6.6, .4], [6.74, .8], [7.1, .3], [7.8, 0]],
    start: [[6.64, 0], [6.96, .46], [7.08, .42], [7.5, 0]], // 大泡泡破了，吓一小跳
    tiltX: [[.1, 0], [.5, -.07], [.98, .05], [2.4, .045], [2.74, -.05], [3.1, .05], [4.3, .06], [4.85, -.07], [5.7, -.2], [6.6, -.24], [6.82, -.19], [7.4, .03], [7.62, -.02], [7.84, .03], [8.7, 0]],
    tiltY: [[1.4, 0], [1.85, -.03], [3.1, 0], [4.3, 0], [5.6, -.13], [6.7, -.17], [7.4, .1], [8, .1], [9, 0]],
    tiltZ: [[.4, 0], [1, -.03], [2.4, -.025], [2.8, .02], [3.2, .035], [4.3, .03], [5.6, .07], [6.6, .08], [7.4, -.05], [8.1, -.04], [9, 0]],
    lean: [[.15, 0], [.52, -.05], [.98, .13], [2.36, .12], [2.8, -.04], [3.2, .13], [4.32, .16], [5, .04], [6.4, -.06], [7.4, .02], [8.4, 0]],
    shrugL: [[.12, 0], [.52, .3], [.95, 0], [2.4, 0], [2.82, .4], [3.16, .06], [4.3, 0], [7.24, 0], [7.4, .2], [7.56, .05], [7.72, .16], [7.95, 0]],
    shrugR: [[.14, 0], [.54, .3], [.98, 0], [2.42, 0], [2.84, .4], [3.2, .06], [4.3, 0], [7.24, 0], [7.4, .2], [7.56, .05], [7.72, .16], [7.95, 0]],
    // 吹的时候往前倾，胯往后让，吹大的那个越来越用力，脚跟慢慢踮起来。抬头目送时重心移到右脚。
    push: [[.15, 0], [.52, .02], [.98, -.05], [2.36, -.045], [2.8, .02], [3.2, -.05], [4.32, -.06], [5, 0], [6.5, .045], [7.4, 0]],
    squat: [[.2, 0], [.55, -.01], [1, .025], [2.4, .02], [2.82, -.01], [3.2, .02], [4.35, 0], [5, .01], [6.6, 0], [7.24, 0], [7.4, .02], [7.56, .004], [7.72, .016], [7.95, 0]],
    heelL: [[3.2, 0], [4.3, .2], [4.8, 0]],
    heelR: [[3.25, 0], [4.32, .2], [4.86, 0]],
    shift: [[4.6, 0], [5.9, -.075], [6.8, -.08], [8, 0]],
    finL: [[.05, 0], [.3, .14], [.9, .03], [4.4, .03], [5.4, .12], [6.68, .12], [6.82, .32], [7.3, .06], [8.2, 0]],
    finR: [[.08, 0], [.34, .12], [.95, .03], [4.45, .03], [5.5, .12], [6.7, .12], [6.86, .28], [7.36, .06], [8.3, 0]],
  },
  glance: {
    seconds: 4.4,
    gaze: [[0, 0], [.18, 8.4], [.52, 6.8], [1, .8], [2.38, .8], [2.6, -6.8], [2.98, -3.6], [3.55, 0]],
    down: [[.02, 0], [.34, -.28], [2.36, -.26], [3.1, 0]],
    tiltY: [[.13, 0], [.98, .33], [2.46, .32], [3.5, 0]],
    tiltX: [[.16, 0], [1.02, -.05], [2.4, -.04], [3.05, .05], [3.8, 0]],
    tiltZ: [[.3, 0], [1.2, -.085], [2.5, -.08], [3.6, 0]],
    twist: [[.3, 0], [1.25, .09], [2.5, .09], [3.7, 0]],
    hipY: [[.4, 0], [1.4, .05], [2.55, .05], [3.9, 0]],
    shift: [[.35, 0], [1.45, .055], [2.5, .055], [3.9, 0]],
    notice: [[.03, 0], [.28, .42], [.62, .3], [1.3, .12], [2.4, .1], [2.9, 0]],
    smile: [[.75, 0], [1.4, .3], [2.3, .27], [3.4, 0]],
    close: [[1.62, 0], [1.72, 1], [1.77, 1], [1.96, 0], [2.44, 0], [2.53, .92], [2.57, .92], [2.74, 0]],
    finL: [[.1, 0], [.36, .16], [.7, .07], [2.4, .05], [3.1, 0]],
    finR: [[.16, 0], [.44, .11], [.8, .05], [2.4, .04], [3.1, 0]],
  },
  ear: {
    seconds: 3.6,
    finL: [[0, 0], [.13, -.06], [.38, .58], [.58, .48], [1.02, .5], [1.12, .37], [1.24, .54], [1.42, .48], [1.8, .42], [2.55, 0]],
    gaze: [[.2, 0], [.37, 7.6], [1.62, 7], [1.86, 0]],
    down: [[.2, 0], [.42, -.16], [1.6, -.14], [2.1, 0]],
    tiltZ: [[.24, 0], [.86, .075], [1.7, .07], [2.7, 0]],
    tiltY: [[.3, 0], [.95, .06], [1.7, .06], [2.7, 0]],
    shift: [[.35, 0], [1.1, .03], [1.75, .03], [2.9, 0]],
    notice: [[.16, 0], [.42, .46], [1.1, .3], [2, 0]],
    close: [[1.7, 0], [1.79, 1], [1.84, 1], [2.02, 0]],
  },
}

for (const table of Object.values(tables)) {
  table.seconds ??= length(table.take)
  for (const key in table) if (Array.isArray(table[key])) table[key] = track(table[key])
}

// 一口气连吹三个小的，换气后再慢慢吹一个大的。每行是开始吹、离嘴、破掉的秒数，半径，
// 向左右、上方、前方飘出多远，和摇晃从哪里开始。
const bubbles = [
  [.98, 1.4, 3.42, .125, -1.45, 1.86, .62, .4],
  [1.48, 1.84, 4.22, .092, -1.02, 2.3, .74, 2.1],
  [1.94, 2.34, 5.06, .15, -1.86, 2.12, .66, 4.4],
  [3.1, 4.42, 6.7, .255, -1.72, 2.3, .72, 5.3],
]

// 离嘴时被气推着往前走，慢下来以后才浮起来，边飘边轻轻左右摇。
function foamAt(t) {
  return bubbles.flatMap(([start, leave, burst, r, dx, dy, dz, phase]) => {
    if (t <= start || t >= burst + .24) return []
    const s = max(0, t - leave), u = s / (burst - leave), puff = 1 - exp(-s / .38)
    const grown = smooth((t - start) / (leave - start)), wobble = min(1, s)
    return [{
      r: r * (.12 + .88 * grown) * (1 + .035 * sin(9 * s + phase) * exp(-1.6 * s)),
      hold: 1 - smooth(s / .34), burst: max(0, (t - burst) / .24),
      x: .1 + dx * (.3 * puff + .7 * u) + .055 * wobble * sin(2.3 * s + phase),
      y: .27 + dy * (u - .16 * puff) / .84 + .03 * wobble * sin(3.1 * s + 2 * phase),
      z: 1.36 + r + dz * puff + .04 * wobble * sin(1.7 * s + phase),
    }]
  })
}

export const seconds = name => tables[name].seconds

// 呆毛、耳尖、发梢和垂着的手臂像拴在身上的小弹簧，晚一拍跟上，停下后再晃一两下。
// 只由前一秒多的动作算出来，暂停、跳转和逐帧回看都不会错位。
// ago 是往前回看的各个时刻，第 0 个是此刻。curve 给出第 i 个时刻的值。
const ago = [0, ...Array.from({ length: 40 }, (_, i) => (i + .5) * .035)]
function spring(hertz, damping) {
  const w = 2 * PI * hertz, d = w * sqrt(1 - damping ** 2)
  const weights = ago.map((s, i) => i && exp(-damping * w * s) * (2 * damping * w * cos(d * s) + w * w * (1 - 2 * damping ** 2) / d * sin(d * s)))
  const total = weights.reduce((a, b) => a + b, 0)
  return curve => weights.reduce((sum, weight, i) => i ? sum + weight * curve(i) : sum, 0) / total
}
const tuft = spring(2.1, .23), tail = spring(1.25, .46), fin = spring(2.9, .34), arm = spring(.72, .34)

// 同一个序号总得到同一个数，看起来没有规律。
const noise = n => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x) }

// 吸得快、呼得慢，呼完停一拍，深浅每次不同。六次里约有一次停住不吸，那几秒只剩身子在轻轻地摇。
function breathing(t, seed) {
  const n = floor(t / 4.7), s = t - 4.7 * n - .34 * noise(n + seed)
  const held = i => noise(i + seed + .37) < .17
  if (held(n) && !held(n - 1)) return 0
  return 1.35 * (.78 + .44 * noise(n + seed + .71)) * smooth(s / 1.52) * (1 - smooth((s - 1.7) / 2.36))
}

// 眨眼的间隔从两秒到六秒不等，五次里约有一次连眨两下。只在 from 到 to 之间起头，眨到一半的照样眨完。
function blinking(t, seed, from, to = Infinity) {
  const n = floor(t / 3.9)
  let close = 0
  for (const i of [n - 1, n]) {
    if (i < 0 || noise(i + seed + .13) < .1) continue
    const at = 3.9 * i + .9 + 2.6 * noise(i + seed + .59)
    for (const again of noise(i + seed + .83) < .2 ? [0, .36] : [0]) {
      const start = at + again
      if (start < from || start > to) continue
      close = max(close, smooth((t - start) / .09) * (1 - smooth((t - start - .13) / .17)))
    }
  }
  return close
}

// 手垂着、叠在身前还是背在身后。换的时候趁身子歇着，叠手时右手先到、左手盖上去，放开时左手先走，背手时两手错开一点。
function holding(t, seed) {
  const { from, hold, before } = turnAt(t, seed), out = {}
  for (const place of ['clasp', 'behind']) for (const side of ['L', 'R']) {
    const later = (hold === place ? side === 'L' : before === place && side === 'R') ? .52 : .3
    const a = +(before === place), b = +(hold === place)
    out[place + side] = a === b ? a : a + (b - a) * smooth((t - from - later) / 1.25)
  }
  return out
}
// 小动作要不要用手。手叠着或背着的时候只做不用手的，手就留在原处。
const handy = Object.fromEntries(Object.entries(tables).map(([name, table]) => [name, table.take ? raises(table.take) : 'pinchL' in table]))

// 头发、呆毛和鳍耳只跟着躯干和头走，往前回看时手脚不用算。
const trunk = /^(shift|push|squat|lean|twist|bend|tilt)/

// act 是正在演的小动作和它的第几秒，since 是这一段（发呆或小动作）已经持续的时间。
// stand 是站着没做小动作的时间，平时的站法和手放在哪只看它。做小动作时停在开始的那一刻。
// done 是刚做完的那个小动作和做完后的第几秒，发梢的余波靠它接着晃完。
// ahead 是从这一刻再往后几秒，被打断的动作靠它多走一小段。
export function idleMotion(t, touched = -Infinity, { act = null, since = t, stand = t - (act?.t ?? 0), seed = 0, done = null } = {}, ahead = 0) {
  t += ahead
  since += ahead
  if (!act) stand += ahead
  // motion.mjs 里的待机每 14.8 秒重复挑眉和开口，那份文件由灯塔画室锁定。
  // 固定取它的第一帧，只用站姿和点按后的回应。
  const p = motion(0, touched - t, 'idle')
  const free = 1 - p.look, settle = smooth(t / 1.4)
  const playing = (act ?? done)?.name, { take, flip, ...table } = tables[playing] ?? {}
  const s = act ? min(table.seconds, act.t + ahead) : done ? table.seconds + done.t + ahead : 0
  // d 秒以前平时的站法是什么样。做小动作时先让开，做完从歇着的时候重新开始。
  const posed = (d, only) => done && s - d < table.seconds ? {} : swaying(act ? stand - max(0, d - s) : stand - d, seed, only)
  const gone = d => act ? smooth((s - d) / .6) : 0
  const rest = posed(0), left = free * (1 - gone(0)), base = {}
  for (const key in rest) base[key] = rest[key] * left
  // 撤出去的脚要收回来时，先提起来再落到原地，不贴着地滑。
  for (const side of ['L', 'R']) base['step' + side + 'Y'] = (base['step' + side + 'Y'] ?? 0) + .5 * left * (1 - left) * hypot(rest['step' + side + 'X'] ?? 0, rest['step' + side + 'Z'] ?? 0)
  const acted = take && act ? enact(take, s, { flip, gain: free }) : {}
  const waver = wavering(t, seed)
  for (const key in waver) p[key] += settle * free * waver[key]
  const [yaw, more] = facing((base.tiltY ?? 0) + (acted.tiltY ?? 0))
  // 眼睛和脸另算，其余的都加到姿势上。
  for (const part of [base, acted]) for (const key in part) if (key in p && key !== 'tiltY') p[key] += part[key]
  p.tiltY += yaw
  const { arc, ...real } = mien(acted)
  p.face = { ...real, lookX: aside((base.eyeY ?? 0) + (acted.eyeY ?? 0) + .4 * more), lookY: 36 * ((base.eyeX ?? 0) + (acted.eyeX ?? 0)) }
  // 平时的站法此刻占了多少。有人陪着时头和身子要让出来，attention.mjs 按这一份减。
  const [turned, beyond] = facing(base.tiltY ?? 0)
  p.base = { ...base, tiltY: turned, lookX: aside((base.eyeY ?? 0) + .4 * beyond), lookY: 36 * (base.eyeX ?? 0) }
  // 手叠着就还叠着，背着就还背着。要用手的小动作先把手放下来，做完再放回去。
  const hands = holding(act ? min(stand + s, max(stand, turnAt(stand, seed).from + SETTLED)) : stand, seed)
  const lent = act && handy[act.name] ? smooth(s / .6) * (1 - smooth((s - table.seconds + .8) / .8)) : 0
  for (const key in hands) p[key] += hands[key] * settle * (1 - lent)
  p.fistL += .08 * settle * free
  p.fistR += .08 * settle * free
  p.breath = settle * breathing(t, seed)
  // 吸气时肩膀也跟着抬一点，不然只有手在动。
  p.shrugL += .09 * p.breath * free
  p.shrugR += .09 * p.breath * free
  // 照真人演的时候，眼睛也照真人那一次眨。
  const now = turnAt(stand, seed), resting = act ? null : t - stand
  const shut = act ? max(blinking(t, seed, -Infinity, t - since), take ? lids(take, s) : 0)
    : blinks(stand, seed) ?? blinking(t, seed, max(t - since, resting + now.from), resting + now.start - .35)
  p.close = max(p.close, (1 - max(p.look, p.delight)) * shut)
  for (const key in table) {
    if (key === 'seconds') continue
    const value = table[key](s)
    if (key === 'close') p.close = max(p.close, value)
    else p[key] = (p[key] ?? 0) + value
  }
  p.close = max(p.close, arc)
  p.delight = max(p.delight, arc)
  if (take === 'yawn') p.bed = { hand: 0, cover: 0, scrub: 0, yawn: smooth(((acted.jaw ?? 0) - .1) / .8) }
  if (act?.name === 'bubbles') p.foam = foamAt(s)
  // 躯干和头在前一秒多里的各个时刻，几根弹簧都要用，只算一次。moved 是时间表里的那一份。
  const past = ago.map((d, i) => {
    const out = i ? posed(d, trunk) : rest, k = 1 - gone(d)
    const all = take && s > d ? enact(take, s - d, { flip, only: trunk }) : {}
    for (const key in out) if (trunk.test(key)) all[key] = (all[key] ?? 0) + k * out[key]
    all.tiltY = facing(all.tiltY ?? 0)[0]
    return all
  })
  const moved = {}, values = {}
  const listed = key => moved[key] ??= ago.map(d => table[key]?.(s - d) ?? 0)
  const read = key => values[key] ??= ago.map((d, i) => listed(key)[i] + (past[i][key] ?? 0))
  const pitch = i => read('tiltX')[i] + .8 * read('lean')[i], turn = i => read('tiltY')[i]
  const roll = i => read('tiltZ')[i] + .8 * read('bend')[i]
  // 呆毛和鳍耳跟着头走，只加上落后的那一点。长发搭在肩背上，本来就只跟头转两成。
  const late = (follow, curve) => follow(curve) - curve(0)
  p.tuftX += late(tuft, pitch)
  p.tuftZ += late(tuft, roll) - .5 * late(tuft, turn)
  p.finL += .8 * late(fin, roll) + .5 * late(fin, pitch)
  p.finR += -.8 * late(fin, roll) + .5 * late(fin, pitch)
  p.hairX += .15 * tail(pitch)
  p.hairY += .21 * tail(turn)
  p.hairZ += .3 * tail(roll)
  p.tipX += .2 * late(tail, pitch)
  p.tipY += .22 * late(tail, turn)
  p.tipZ += .3 * late(tail, roll)
  // 按时间表走的小动作里，垂着的手臂挂在肩上：肩往哪边走，手先落在后面，再荡过去。照真人演的那几段，手臂怎么动已经在里面了。
  if (!take && table.seconds) {
    const swing = (gain, curve) => gain * late(arm, i => curve(key => listed(key)[i]))
    p.swayX += swing(1.3, at => 1.27 * at('shift') - .9 * at('bend'))
    p.swayZ += swing(1.3, at => at('push') + .9 * at('lean'))
    p.swayY += swing(-1, at => at('squat'))
    p.turning += swing(1.3, at => at('twist'))
  }
  // 吓一跳的同时嘴就张圆，不等头转过来。两手跟着弹开。
  p.leap += table.start?.(s) ?? 0
  p.round = max(p.round, p.start)
  p.parted = max(p.parted, .87 * p.start)
  p.notice = min(1, max(p.notice, .85 * p.round))
  p.smile = min(1, max(0, p.smile * (1 - .83 * p.start)))
  return p
}

// 试播时把小动作依次做一遍，中间留出发呆的空当。
export function idlingDemo() {
  let at = 1.8
  const list = smallActions.map(name => {
    const cue = [at, { activity: 'idle', small: name }]
    at += tables[name].seconds + 2.1
    return cue
  })
  return [[0, { activity: 'idle' }], ...list, [at, { activity: 'idle' }]]
}

// 闲下来一到三分钟后来一个小动作，趁平时那一段动完、站定了的时候开始。换了活动、被点到或刚做完一个，都重新等，不会连着来两次同样的。
// 手垂着时做要用手的，叠着或背着时做不用手的，手不用为了一个小动作放下来又收回去。
export function idler(random = Math.random) {
  // 时候到了还要等平时那一段动完，最长的一段二十来秒，加起来不超过三分钟。
  const delay = () => 60 + 95 * random()
  let act = null, done = null, since = 0, stand = 0, last, wait = delay()
  // 站法和换手的次序由它定。每次重新站起来都换一套，不总从同一个动作开始。
  let seed = floor(random() * 1000)
  function start(name) {
    act = { name, t: 0 }
    done = null
    last = name
    since = 0
  }
  function stop() {
    if (act) {
      // 做完先站定歇一会儿。平时那一段动到一半被打断的，不接着动，换下一段。
      const { from, start, to } = turnAt(stand, seed)
      since = 0
      stand = stand > start ? to : min(max(stand, from + SETTLED), max(from + SETTLED, start - 1.5))
    }
    act = done = null
    wait = delay()
  }
  return {
    start, stop,
    // 从别的活动回来，重新从手垂着站起。
    reset() { stop(); stand = 0; seed = floor(random() * 1000) },
    // 点按只让下一个小动作重新等，刚做完的那个还在晃的余波接着晃完。
    later() { wait = delay() },
    get act() { return act?.name },
    get lull() { return act ? 0 : max(0, turnAt(stand, seed).start - stand) },
    get now() { return { act: act && { ...act }, since, stand, seed, done: done && since < 1.5 ? { name: done, t: since } : null } },
    // 每秒画几帧才看得出连贯。换手、挪脚、身子动得快的时候三十帧，其余时间二十帧就够。
    get pace() {
      const { from, hold, before } = turnAt(stand, seed), s = stand - from
      return hold !== before && s > .2 && s < 1.95 || restless(stand, seed) > 12 ? 30 : 20
    },
    // waiting 是可以来小动作，steady 是先站稳，别开始下一段。
    advance(dt, waiting, steady) {
      since += dt
      if (act) {
        act.t += dt
        if (act.t >= tables[act.name].seconds) { stop(); done = last }
        return
      }
      const { from, start: next, hold, before } = turnAt(stand, seed)
      stand = steady && stand <= next ? max(stand, min(stand + dt, next - .3)) : stand + dt
      if (waiting) wait -= dt
      if (!waiting || wait > 0 || steady) return
      if (stand > next - .2 || (hold !== before && stand < from + SETTLED)) return
      const others = smallActions.filter(name => name !== last && !(handy[name] && hold))
      start(others[min(others.length - 1, floor(random() * others.length))])
    },
  }
}
