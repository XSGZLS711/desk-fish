// 漫画里的符号：惊叹线、问号、星星、爱心、zzz……只在反应最强的那一下跳出来，平时站着时一个也没有。
// 惊叹线、星星和 zzz 的样子、颜色照经典原画。星星、爱心、问号、音符和灯泡的外形来自 Fluent Emoji（MIT，Microsoft）。
import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from '../spike3d/vendor/three.module.js'
import { ASLEEP_AT, smooth } from './motion.mjs'
import { group } from './props.mjs'
import { DOWN, FAR, HALF, TOWARD } from './view.mjs'

const { abs, max, min, sin, cos, exp, PI, floor } = Math

// 外形画在 32 × 32 的格子里，纵轴朝下。middle 是正中一点，span 是长边，shine 是高光的位置、大小和倾角。
// 有 width 的是一笔线条，不是填色的块。
const shapes = {
  stroke: { d: 'M12.9 28.6 9.4 5.7Q9.1 2.4 12.3 2.3L19.7 2.3Q22.9 2.4 22.6 5.7L19.1 28.6Q18.6 30.3 16 30.3 13.4 30.3 12.9 28.6Z', middle: [16, 16.3], span: 28 },
  bang: { d: 'M10.9 6.6Q10.5 1.8 16 1.8 21.5 1.8 21.1 6.6L19.2 19Q18.8 21.8 16 21.8 13.2 21.8 12.8 19ZM16 23.6A3.4 3.4 0 1 1 16 30.4 3.4 3.4 0 1 1 16 23.6Z', middle: [16, 16.1], span: 28 },
  star: { d: 'M25.5744 13.5546C24.7045 13.1673 24.0166 12.4539 23.6525 11.5775L20.7897 4.81023C20.2637 3.72992 18.7363 3.72992 18.2103 4.81023L15.3475 11.5775C14.9733 12.4539 14.2854 13.1673 13.4256 13.5546L9.80419 15.1955C8.73194 15.7254 8.73194 17.2746 9.80419 17.8045L13.4256 19.4454C14.2955 19.8327 14.9834 20.5461 15.3475 21.4225L18.2103 28.1898C18.7363 29.2701 20.2637 29.2701 20.7897 28.1898L23.6525 21.4225C24.0267 20.5461 24.7146 19.8327 25.5744 19.4454L29.1958 17.8045C30.2681 17.2746 30.2681 15.7254 29.1958 15.1955L25.5744 13.5546Z', middle: [19.5, 16.5], span: 25 },
  heart: { d: 'M5.99987 6.00001C10.6646 3.66763 14.4999 6.50001 15.9999 8.50001C17.4999 6.5 21.3351 3.66763 25.9999 6.00001C31.9999 8.99999 30.4998 16.5 25.9998 21C23.8041 23.1958 19.9371 27.0628 17.1087 29.2137C16.4552 29.7106 15.5614 29.6884 14.9226 29.1728C12.3299 27.08 8.16491 23.165 5.99987 21C1.49986 16.5 -0.000126839 8.99999 5.99987 6.00001Z', middle: [16, 17.3], span: 28, shine: [8.6, 11.4, 2.2, 3.4, .6] },
  ask: { d: 'M13.0372 20.8626C13.0372 22.1648 14.1823 23.2221 15.5924 23.2221C17.0025 23.2221 18.1475 22.1648 18.1475 20.8528V19.1506C18.1475 19.0395 18.2212 18.9421 18.3271 18.9086C21.6766 17.8508 24 14.9188 24 11.5616V10.3084C24 6.0691 20.3104 2.53471 15.7726 2.4466C13.4931 2.39764 11.3409 3.19068 9.70813 4.65926C8.08598 6.12784 7.18478 8.10553 7.18478 10.2105C7.18478 11.5224 8.34043 12.5798 9.75054 12.5798C11.1606 12.5798 12.3057 11.5224 12.3057 10.2203C12.3057 9.39788 12.6556 8.62443 13.2917 8.04679C13.9278 7.46915 14.7654 7.15585 15.6666 7.17543C17.4478 7.21459 18.8897 8.62443 18.8897 10.3182V11.5616C18.8897 13.0302 17.7659 14.2932 16.2073 14.5575C14.3731 14.8708 13.0372 16.3492 13.0372 18.0723V20.8626ZM15.5 30C16.8807 30 18 28.8807 18 27.5C18 26.1193 16.8807 25 15.5 25C14.1193 25 13 26.1193 13 27.5C13 28.8807 14.1193 30 15.5 30Z', middle: [15.6, 16.2], span: 28 },
  note: { d: 'M29.41 2.86894C29.41 2.33894 28.95 1.93894 28.43 2.00894L11.46 4.20894C11.03 4.26894 10.7 4.63894 10.7 5.07894V18.6889C10.11 18.4889 9.47 18.3689 8.81 18.3689C5.6 18.3689 3 20.9789 3 24.1889C3 27.3989 5.6 29.9989 8.81 29.9989C12.02 29.9989 14.62 27.3989 14.62 24.1889C14.62 24.0689 14.61 23.9389 14.61 23.8189V9.91894C14.61 9.52894 14.9 9.20894 15.28 9.15894L24.63 7.94894C25.09 7.88894 25.5 8.24894 25.5 8.70894V15.2389C24.9 15.0289 24.26 14.9189 23.6 14.9189C20.39 14.9189 17.79 17.5189 17.79 20.7289C17.79 23.9389 20.39 26.5389 23.6 26.5389C26.81 26.5389 29.41 23.9389 29.41 20.7289V2.86894Z', middle: [16.2, 16], span: 28 },
  bulb: { d: 'M18.1611 23.13C18.4011 23.13 18.5911 22.95 18.6111 22.72C18.6811 21.86 19.0511 19.77 21.0711 17.53C22.9611 16.04 24.2111 13.78 24.3611 11.22L24.3911 10.62C24.3311 5.84 20.4611 2 15.6911 2C10.9211 2 7.05111 5.84 7.00111 10.6L7.03111 11.24C7.19111 13.78 8.43111 16.03 10.3211 17.52C12.3411 19.77 12.7411 21.86 12.8111 22.72C12.8311 22.95 13.0211 23.13 13.2611 23.13H18.1611Z', middle: [15.7, 16], span: 28, shine: [11.2, 8, 1.7, 3, .55],
    cap: 'M17.6512 23.2H13.7612C12.9712 23.2 12.3212 23.6 12.3312 24.2V27.59C12.3312 28.38 12.9712 29.02 13.7612 29.02H14.0093C14.3418 29.6109 14.9749 30.01 15.7012 30.01C16.4275 30.01 17.0605 29.6109 17.393 29.02H17.6512C18.4412 29.02 19.0812 28.38 19.0812 27.59V24.2C19.0812 23.6 18.4412 23.2 17.6512 23.2Z' },
  zed: { d: 'M8.5 7.5H23.2L8.8 24.5H23.5', width: 5.6, middle: [16, 16], span: 24 },
  arc: { d: 'M8 24Q8.5 12.5 23 8.5', width: 4.4, middle: [15.5, 16], span: 24 },
  puff: { d: 'M2.6 18.3C7.2 18.2 9 16.6 9.6 14A6.6 6.6 0 0 1 19.8 8.3 6.3 6.3 0 0 1 29.2 14.9 5.7 5.7 0 0 1 25 23.6 6.2 6.2 0 0 1 14.2 23.9 6.3 6.3 0 0 1 9.4 21C8 19.4 6 18.5 2.6 18.3Z', middle: [16.2, 16.6], span: 27 },
}

// 填色从上到下两种，line 是描边。描边比填色深，亮的、暗的桌面上都看得清。
const inks = {
  gold: { top: '#ffef9e', low: '#ffc43d', line: '#b5651d' },
  rose: { top: '#ffc4d4', low: '#ff7fa1', line: '#b8395f' },
  sea: { top: '#d6f3ff', low: '#79cdfa', line: '#3b57b0' },
  milk: { top: '#ffffff', low: '#e2ecfa', line: '#7a86b8' },
}

const ramp = (t, a, b) => smooth((t - a) / (b - a))
// 从第 a 秒冒出来，略冲过头再缩回，到第 b 秒缩没。
const back = k => { const u = min(1, max(0, k)) - 1; return 1 + 2.4 * u ** 3 + 1.4 * u * u }
const pop = (t, a, b, out = .2) => t <= a || t >= b ? 0 : back((t - a) / .17) * (1 - ramp(t, b - out, b))
// 位置从头的正中算起，往右、往上，单位和模型相同。at 是另外跟着的一块骨头，afloat 的从画面正中算起，谁也不跟。
const mark = (kind, ink, size, x, y, more) => size > .01 && { kind, ink, size, x, y, turn: 0, wide: 1, tall: 1, alpha: 1, ...more }

// 惊叹线从头边往外迸，一道接一道。收尾时先从靠头的一端变短，再飞散。
function burst(t, a, b, { x = .34, y = -.3, from = 1.08, step = .29, size = .6, count = 3, reach = 2.36, ink = 'gold' } = {}) {
  return Array.from({ length: count }, (_, i) => {
    const s = t - a - .028 * i, end = ramp(t, b - .2, b)
    if (s <= 0 || t >= b) return null
    const angle = from - step * i, grown = back(s / .15), long = grown * (1 - .9 * end)
    const r = reach + .1 * (1 - exp(-6 * s)) - .3 * size * (1 - min(1, grown)) + .42 * size * end
    return mark('stroke', ink, size, x + r * cos(angle), y + r * sin(angle), { turn: angle - PI / 2, tall: long, wide: min(1, .3 + .7 * long) })
  })
}
// 一颗星星从 near 那么近的地方蹦到位置上，慢慢转正，一闪一闪，再缩没。
function star(t, a, b, x, y, size, { ink = 'gold', near = .72 } = {}) {
  const s = t - a, k = 1 - (1 - near) * exp(-9 * max(0, s))
  return mark('star', ink, size * pop(t, a, b, .28) * (1 + .1 * sin(9 * s + 5 * x)), x * k, y * k + .1 * (1 - exp(-2.2 * s)), { turn: .5 * exp(-4 * max(0, s)) })
}
// 爱心往上飘，边飘边左右摇。
const heart = (t, a, b, x, y, size) => mark('heart', 'rose', size * pop(t, a, b, .34),
  x + .07 * sin(3.4 * (t - a)), y + .52 * (1 - exp(-1.3 * max(0, t - a))), { turn: .16 * sin(3.4 * (t - a) + .5) })
const ask = (t, a, b, x, y, size) => mark('ask', 'sea', size * pop(t, a, b, .26), x, y + .05 * sin(2.7 * (t - a)), { turn: -.14 + .11 * sin(2.1 * (t - a)) })
// 感叹号落下来时弹一下。
const bang = (t, a, b, x, y, size) => mark('bang', 'gold', size * pop(t, a, b, .22), x, y + .22 * exp(-5 * max(0, t - a)) * abs(cos(9 * (t - a))), { turn: -.13 })
const note = (t, a, b, x, y, size) => mark('note', 'sea', size * pop(t, a, b, .4), x + .17 * (t - a), y + .27 * (t - a), { turn: .18 * sin(4.4 * (t - a)) })
const bulb = (t, a, b, x, y, size) => [mark('bulb', 'gold', size * pop(t, a, b, .26), x, y, { turn: -.16 }),
  ...burst(t, a + .1, b - .14, { x, y: y + .08, from: 1.41 + .72, step: .72, reach: .66, size: .22 })]
// 呼出来的一小团气，离开嘴边越飘越慢，散掉。
const puff = (t, a, b, x, y, size) => {
  const s = max(0, t - a), far = 1 - exp(-2.6 * s)
  return mark('puff', 'milk', t < b && s && size * (.35 + .65 * smooth(s / .42)), x - .62 * far, y - .16 * far, { turn: PI + .25, alpha: 1 - ramp(t, a + .55 * (b - a), b) })
}
// 耳朵一抖，耳尖上头跟着一颤一颤的弧线。
const buzz = (t, a, b, at, side) => [0, 1].map(k => mark('arc', 'gold', (.36 + .1 * k) * pop(t, a + .05 * k, b), side * (.50 + .24 * k), .42 + .1 * k,
  { at, turn: side * -1.35 + .08 * sin(34 * t) }))
// 一呼一吸冒一个 z，从头边往右上飘，越飘越大，飘远了淡掉。飘出来以后就不跟着她动了。
const zzz = t => [0, 1, 2].map(i => {
  const every = 2.3, life = 6.2, n = floor(t / every) - i, s = t - n * every, k = s / life
  return n >= 0 && s < life && mark('zed', 'sea', (.28 + .34 * k) * smooth(s / .5), 1.18 + .92 * k + .07 * sin(1.9 * s), 2.02 + 1.12 * k,
    { afloat: true, turn: .16 * sin(1.3 * s) - .06, alpha: 1 - ramp(k, .74, 1) })
})

// 待机小动作里反应最强的那一下。
const small = {
  // 使劲往两边撑的时候，两手外侧的短线跟着一颤一颤；松下来以后神清气爽。
  stretch: t => [...['L', 'R'].flatMap((side, i) => [0, 1].map(k => {
    const sign = i ? -1 : 1, s = pop(t, 3.58 + .05 * k + .06 * i, 4.92) * (.86 + .14 * sin(38 * t + 2 * k + i))
    return mark('stroke', 'sea', .36 * min(1, s * 4), sign * (.5 + .06 * k), .3 - .44 * k, { at: 'Hand' + side, turn: sign * (-1.03 - .72 * k), tall: s, wide: min(1, .3 + .7 * s) })
  })), star(t, 5.9, 7, 1.72, 1.34, .56), star(t, 6.04, 6.9, 2.24, .9, .3, { ink: 'rose' })],
  // 掩着嘴慢慢合上，气从手边呼出来。
  yawn: t => [puff(t, 3.95, 5.3, -1.02, -.72, .6)],
  curtsy: t => [star(t, 2.62, 4.1, -1.86, .98, .46), star(t, 2.76, 3.98, -2.26, .5, .26, { ink: 'rose' }), star(t, 2.7, 4.16, 1.92, 1.16, .5), star(t, 2.86, 4.04, 2.4, .66, .28, { ink: 'rose' })],
  bubbles: t => burst(t, 6.72, 7.36),
  look: t => [...burst(t, .1, .66, { size: .46, count: 2, from: .94 }), ask(t, 1.3, 2.96, 1.92, 1.3, .7)],
  ear: t => buzz(t, .3, 1.16, '左耳-1', 1),
}
// 每段活动里反应最强的那一下，时间照着 motion.mjs 里张口、挑眉的那几拍。
// 会一直循环的活动，读到、写到同一处不必每一轮都冒出来，隔几轮才有一次。
const now = (t, cycle, every, show) => floor(t / cycle) % every ? [] : show(t % cycle)
const scenes = {
  confirm: t => [ask(t % 9.6, 1.02, 6.95, 2.02, 1.24, .9)],
  celebrate: t => [
    star(t, .92, 2.62, -2.12, .84, .78), star(t, 1.06, 2.5, -2.42, 1.62, .36, { ink: 'rose' }), star(t, 1.16, 2.7, -1.46, 1.78, .46),
    star(t, .98, 2.66, 2.2, 1.02, .74), star(t, 1.12, 2.56, 2.6, .22, .36, { ink: 'rose' }), star(t, 1.22, 2.74, 1.66, 1.84, .44),
  ],
  message: t => [bang(t, 1.08, 2.1, 1.86, 1.24, .92), heart(t, 2.9, 4.3, 2.16, .72, .54)],
  receive: t => burst(t, .3, 1.06),
  translate: t => now(t, 14, 3, s => [ask(s, 6.5, 8.3, 1.98, 1.2, .8), star(s, 8.75, 10, 1.9, 1.16, .56), star(s, 8.9, 9.9, 2.42, .74, .3, { ink: 'rose' })]),
  deliver: t => [star(t, 1.95, 3.2, 1.92, 1.16, .56), star(t, 2.1, 3.1, 2.44, .7, .3, { ink: 'rose' })],
  research: t => now(t, 11.8, 2, s => bulb(s, 5.92, 7.7, 1.98, 1.12, .92)),
  browse: t => now(t, 7.75, 2, s => [note(s, 1.96, 3.8, 1.84, .98, .58)]),
  view: t => now(t, 9, 2, s => [note(s, 3, 4.8, 1.84, .98, .58)]),
  share: t => [star(t, 2.5, 3.8, -2, 1.16, .56), star(t, 2.64, 3.7, -2.46, .72, .3, { ink: 'rose' })],
  diary: t => now(t, 13, 2, s => [heart(s, 6.7, 8.1, 1.96, 1, .54)]),
  draw: t => now(t, 13, 2, s => [star(s, 9.8, 11.3, 2.02, 1.1, .58), star(s, 9.95, 11.2, 2.5, .62, .32, { ink: 'rose' })]),
  sleep: zzz,
  drowse: t => zzz(t - ASLEEP_AT),
}
// 被摸头时一颗一颗飘起来的小爱心。age 是这一颗冒出来多久了，side 是在头的哪一边。
export const hearts = list => list.map(({ age, side, size = .44 }) => heart(age, 0, 1.6, side * 1.86, 1.02, size)).filter(Boolean)
// 被点到时先一惊，认出是你，笑眼弯起来时飘出爱心。
const tapped = t => [...burst(t, .07, .8), heart(t, 1, 2.35, -1.98, .96, .54), heart(t, 1.14, 2.2, -2.36, .6, .3)]
// 换场路上的反应，零是道具交接的时刻：听见手机响时耳边一抖，被浪花惊醒时一惊。
const crossings = {
  ring: t => buzz(t, -.86, -.12, '右耳-1', -1), chime: t => buzz(t, -1.19, -.45, '右耳-1', -1), dive: t => burst(t, -.95, -.35),
}
export const crossingMarks = (beat, t) => (crossings[beat]?.(t) ?? []).filter(Boolean)

// 此刻该有哪些符号。tap 是被点到以后的秒数，act 是正在做的待机小动作和它的第几秒。
export function marksAt(activity, t, { tap = Infinity, act = null } = {}) {
  // 被点到时先回应你，手头那一下的符号让开。
  const calm = max(1 - smooth(tap / .2), smooth((tap - 2.35) / .2))
  const own = (act ? small[act.name]?.(act.t) : scenes[activity]?.(t)) ?? []
  return [...faded(own.filter(Boolean), calm), ...(tap < 2.35 ? tapped(tap).filter(Boolean) : [])]
}
export const faded = (list, k) => k > .01 ? list.map(one => ({ ...one, alpha: one.alpha * k })) : []

// 符号都摆在穿过她、面朝镜头的平面上，不管前后都画在她前面。
const right = new Vector3(0, 1, 0).cross(TOWARD).normalize(), up = TOWARD.clone().cross(right)
// 往上最高到这里，左右最远到这里，再远就被窗口边缘切掉。
const edge = { x: HALF - .3, y: 2 * HALF * 310 / 250 - DOWN - .09 }

function print(kind, { top, low, line }) {
  const { d, middle, span, width = 0, cap, shine } = shapes[kind], canvas = document.createElement('canvas'), g = canvas.getContext('2d')
  canvas.width = canvas.height = 256
  // 长边占满 26 格，四周留出描边。
  g.scale(8, 8)
  g.translate(16, 16)
  g.scale(26 / span, 26 / span)
  g.translate(-middle[0], -middle[1])
  g.lineJoin = g.lineCap = 'round'
  const outline = 3.4 * span / 26, path = new Path2D(d)
  const wash = g.createLinearGradient(0, middle[1] - span / 2, 0, middle[1] + span / 2)
  wash.addColorStop(.12, top)
  wash.addColorStop(.82, low)
  const ink = (path, color, wide, solid) => {
    g.strokeStyle = g.fillStyle = color
    if (wide) { g.lineWidth = wide; g.stroke(path) }
    if (solid) g.fill(path)
  }
  if (cap) { const base = new Path2D(cap); ink(base, line, outline, true); ink(base, '#b3bde0', 0, true) }
  ink(path, line, width + outline, !width)
  ink(path, wash, width, !width)
  if (shine) {
    const [x, y, rx, ry, turn] = shine
    g.beginPath()
    g.ellipse(x, y, rx, ry, turn, 0, 2 * PI)
    g.fillStyle = 'rgba(255,255,255,.72)'
    g.fill()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function marks(root, bones) {
  const air = group(root, '漫画符号'), pool = [], prints = {}, joints = {}
  // 耳朵那几节是后来接上的，按名字现找，找到了记着。
  const joint = name => joints[name] ??= bones[name] ?? root.getObjectByName(name)
  function sprite() {
    const obj = new Sprite(new SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }))
    obj.renderOrder = 9
    air.add(obj)
    pool.push(obj)
    return obj
  }
  return p => {
    const list = p.marks ?? []
    air.visible = list.length > 0
    if (!air.visible) return
    root.updateWorldMatrix(true, list.some(({ afloat }) => !afloat))
    const head = bones.Head.localToWorld(new Vector3(0, 1.15, 0))
    const spots = list.map(({ at, afloat, x, y, size, tall, turn }) => {
      const from = afloat ? new Vector3() : at ? joint(at).getWorldPosition(new Vector3()) : head
      // 离镜头近的，画面上离正中也远一些。
      const near = FAR / (FAR - from.dot(TOWARD))
      // 按长边和朝向算出它占多高、多宽。
      const long = size * max(.6, tall) / 2 + .03, half = { x: long * max(abs(sin(turn)), .8), y: long * max(abs(cos(turn)), .8) }
      return { x: near * from.dot(right) + x, y: near * from.dot(up) + y, half }
    })
    // 她跳起来时头顶快碰到窗口上沿，符号一起往下让，几个之间的间距不变。
    const drop = max(0, ...spots.map(spot => spot.y + spot.half.y - edge.y))
    list.forEach(({ kind, ink, size, turn, wide, tall, alpha }, i) => {
      const obj = pool[i] ?? sprite(), spot = spots[i], room = edge.x - spot.half.x
      obj.visible = true
      obj.position.copy(root.worldToLocal(new Vector3().addScaledVector(right, max(-room, min(room, spot.x))).addScaledVector(up, spot.y - drop)))
      // 图案四周留了边，放大到长边正好是 size。
      obj.scale.set(size * wide * 32 / 26, size * tall * 32 / 26, 1)
      obj.material.rotation = turn
      obj.material.opacity = alpha
      if (typeof document === 'undefined') return
      const map = prints[kind + ink] ??= print(kind, inks[ink])
      if (obj.material.map !== map) {
        obj.material.needsUpdate ||= !obj.material.map
        obj.material.map = map
      }
    })
    for (let i = list.length; i < pool.length; i++) pool[i].visible = false
  }
}

/** 单取一种符号的图案。灯塔画室里她睡着时，头上飘的也是这一套 z。 */
export const printed = (kind, ink) => print(kind, inks[ink])
