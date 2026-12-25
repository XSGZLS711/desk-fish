// 平时站着：安安静静站几秒，照真人的样子动一段，再站几秒。动的那几段是换条腿站、往旁边看看、回头，见 takes.mjs。
// 真人站着时多半是不动的，动起来又整个人一起动，两段之间一定要歇，不能从头晃到尾。歇着也不是定住，喘着气，身子微微地晃。
// 每轮次序不同，左右也随手翻过来，所以看不出在循环。歇着的时候偶尔换换手放的地方。
import { enact, length, lids } from './enact.mjs'
import { REST } from './gaze.mjs'

const { abs, floor, max, sin, tanh } = Math

const list = ['wait1', 'wait2', 'wait3', 'wait4', 'wait5', 'wait6', 'wait7', 'wait8', 'wait9', 'lean', 'move']
// 两段之间歇多久：平均这么多秒，长短差最多这么多。
const PAUSE = 4.4, VARY = 3.2
const round = list.reduce((sum, name) => sum + length(name) + PAUSE, 0)
// 换手要多久才全部停稳。歇得最短的一次也来得及换完。
export const SETTLED = 2.2

const noise = n => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x) }

// 第 n 轮的次序。后一轮的头一段不和前一轮的末一段相同。
function shuffled(n, seed) {
  const order = list.slice()
  for (let i = order.length - 1; i > 0; i--) {
    const j = floor(noise(17 * n + i + seed + .29) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]]
  }
  return order
}
// 手放哪：'' 是垂着，clasp 叠在身前，behind 背在身后。隔一次有时换个地方，下一次再放回来。
const place = (k, seed) => {
  if (k % 2 === 0) return ''
  const pick = noise(k + seed + .47)
  return pick < .3 ? '' : pick < .68 ? 'clasp' : 'behind'
}
const dealt = new Map()
function deck(n, seed) {
  const id = seed + '/' + n
  if (!dealt.has(id)) {
    const order = shuffled(n, seed)
    if (n && order[0] === shuffled(n - 1, seed).at(-1)) [order[0], order[1]] = [order[1], order[0]]
    const longer = order.map((_, i) => noise(17 * n + i + seed + .91)), mean = longer.reduce((a, b) => a + b, 0) / longer.length
    let at = n * round
    if (dealt.size > 40) dealt.clear()
    dealt.set(id, order.map((name, i) => {
      const from = at, start = from + PAUSE + VARY * (longer[i] - mean), k = n * list.length + i
      at = start + length(name)
      return { k, from, start, to: at, name, flip: noise(17 * n + i + seed + .73) < .5, hold: place(k, seed) }
    }))
  }
  return dealt.get(id)
}

/** 站到第 t 秒时轮到哪一段：from 起先歇着，start 开始动，to 收住。hold 是这一段手放在哪，before 是上一段。 */
export function turnAt(t, seed = 0) {
  const n = max(0, floor(t / round)), cards = deck(n, seed), card = cards.find(({ to }) => t < to) ?? cards.at(-1)
  return { ...card, before: card.k ? place(card.k - 1, seed) : '' }
}

// 头往旁边转得太远，脸就被头发挡住了：离镜头越偏越难再转，剩下的交给眼睛。
const MOST = .8, front = tanh(REST / MOST)
/** 把头的朝向收进看得到脸的范围，返回少转了多少。 */
export function facing(yaw) {
  const seen = MOST * (tanh((REST + yaw) / MOST) - front)
  return [seen, yaw - seen]
}

/** 站到第 t 秒时每个量比站直时多多少。同一个 seed 总是同一套次序。only 只要名字对得上的几样。 */
export function swaying(t, seed = 0, only) {
  const { name, start, flip } = turnAt(t, seed)
  return t > start ? enact(name, t - start, { flip, only }) : {}
}
/** 站着喘气时身子微微的晃动，一直都有。两段长短不一的叠着放，听不出拍子。 */
export function wavering(t, seed = 0) {
  const s = t + 97 * noise(seed + .37)
  return enact('breath2', (s + 5) % length('breath2'), { gain: 1.4, flip: true, out: enact('breath1', s % length('breath1'), { gain: 1.4 }) })
}
/** 这一刻眼睛闭了几成。歇着的时候给 null，由平常的眨眼来管。 */
export function blinks(t, seed = 0) {
  const { name, start } = turnAt(t, seed)
  return t > start ? lids(name, t - start) : null
}

// 各个量动一个单位，挂件上最显眼的地方大约挪几个像素。没写的都在挪脚、挪胯、挪手这一类，一个单位是 38.6 像素。
const pixels = {
  push: 13, hipX: 6, hipY: 14, hipZ: 14, lean: 14, twist: 14, bend: 60, tiltX: 20, tiltY: 26, tiltZ: 40, shrugL: 4, shrugR: 4,
  stepLZ: 14, stepRZ: 14, heelL: 20, heelR: 20, turnL: 12, turnR: 12, wristLZ: 14, wristRZ: 14,
}
const seen = /^(shift|push|squat|hip|lean|twist|bend|tilt|shrug|step|heel|turn|wrist)/
/** 此刻动得最快的地方每秒走几个像素。用来决定画多密。 */
export function restless(t, seed = 0) {
  const a = swaying(t, seed, seen), b = swaying(t + .1, seed, seen)
  return max(0, ...Object.keys({ ...a, ...b }).map(key => (pixels[key] ?? 38.6) * abs((a[key] ?? 0) - (b[key] ?? 0)))) / .1
}
