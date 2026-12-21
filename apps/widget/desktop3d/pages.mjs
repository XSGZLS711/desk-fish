// 桌边的原稿、译稿、日记和画纸都是已有物件。坐标从纸的左上到右下，不读取真实文件。
const step = (t, a, b) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
const arc = (t, a, b, c, d) => step(t, a, b) * (1 - step(t, c, d))
const mix = (a, b, k) => a + (b - a) * k

// 先描轮廓，再补小鳍、笑眼和喷水。坐标也用来定位笔尖，换笔画时从纸上抬起。
const outline = [
  [.12,.54],[.12,.43],[.17,.34],[.25,.29],[.35,.28],[.46,.31],[.54,.38],[.61,.49],[.67,.54],
  [.69,.46],[.75,.41],[.81,.41],[.81,.47],[.78,.53],[.86,.52],[.91,.55],[.87,.62],[.8,.65],
  [.72,.64],[.63,.68],[.5,.74],[.33,.75],[.22,.71],[.15,.63],[.12,.54],
]
const sketch = [
  [1, 5.1, outline],
  [5.36, 5.93, [[.39,.54],[.42,.61],[.5,.64],[.55,.61],[.51,.56]]],
  [6.19, 6.61, [[.23,.47],[.25,.5],[.29,.5],[.31,.47]]],
  [6.89, 7.31, [[.27,.18],[.31,.15],[.36,.16],[.39,.22]]],
  [7.48, 7.91, [[.39,.22],[.43,.13],[.49,.11],[.54,.15]]],
].map(([a, b, path]) => [a, b, path.map(([x, y]) => [1 - x, 1 - y])])
const diary = [[.85, 3.15], [3.82, 5.46], [8.17, 10.61]].map(([a, b], row) => [
  a, b, Array.from({ length: 97 }, (_, i) => {
    const u = i / 96
    return [.801 - (.635 - .11 * (row % 2)) * u, .68 - .18 * row + .034 * Math.sin(57 * u) + .016 * Math.sin(91 * u)]
  }),
])

function sample(points, u) {
  const d = u * (points.length - 1)
  const i = Math.min(points.length - 2, Math.floor(d))
  return points[i].map((v, axis) => mix(v, points[i + 1][axis], d - i))
}

function strokes(paths, t) {
  const ink = paths.map(([a, b]) => step(t, a, b))
  let [u, v] = sample(paths[0][2], ink[0])
  let lift = 1 - step(t, paths[0][0] - .39, paths[0][0])
  for (let i = 1; i < paths.length; i++) {
    const [start, , points] = paths[i], last = paths[i - 1][1]
    const k = step(t, last, start)
    const [x, z] = sample(points, ink[i])
    u = mix(u, x, k)
    v = mix(v, z, k)
    lift += Math.sin(Math.PI * k)
  }
  return { ink, u, v, lift: Math.max(lift, step(t, paths.at(-1)[1], paths.at(-1)[1] + .34)) }
}

export function pageScript(activity, t, writing) {
  if (activity === 'translate') return writing(t)
  const rest = writing(0)
  if (activity === 'receive') {
    // 指腹把首页带出纸堆，右手从下面接住近角。读完先放平，腾出手再取笔。
    // 滑过纸边、翻掌各自已有缓入缓出，这里只分配两段共用的时间。
    const handPhase = (start, duration) => Math.max(0, Math.min(1, (t - start) / duration))
    return { ...rest, picking: t > .04 && t < 3.44 ? t : 0,
      bundle: 1 - step(t, .77, 1.5), raised: 1 - step(t, 2.82, 3.43),
      fetch: arc(t, .04, .69, 1.37, 1.82), read: arc(t, 1.5, 1.91, 2.56, 3.03),
      clipR: handPhase(.65, .54) * (1 - handPhase(3.01, .45)),
      clipL: handPhase(1.3, .66) * (1 - handPhase(2.28, .81)),
      laying: arc(t, 2.28, 2.54, 3.44, 3.68),
      dock: 1 - step(t, 3.69, 4.31), unclasp: 1 - handPhase(3.42, .27),
      carry: 1 - step(t, 3.08, 3.47),
      check: 1 + .59 * (1 - step(t, .6, 1.65)), nod: arc(t, 2.04, 2.26, 2.34, 2.65),
      pleased: arc(t, 1.78, 2.39, 3.09, 4.07) }
  }
  if (activity === 'deliver') {
    // 笔先到底、停稳，拇指才松开。指腹把成稿理齐，贴着封底向桌沿推。
    const offer = step(t, 1.39, 1.68), forward = step(t, 1.69, 2.36)
    return { ...rest, ink: [1, 1, 1], progress: 1, row: 2, check: 0, done: 1,
      dock: step(t, .01, .58), unclasp: step(t, .63, .94), carry: step(t, .94, 1.39), offer, forward,
      present: step(t, 1.25, 1.95), nod: arc(t, 2.1, 2.35, 2.44, 2.86),
      pleased: .63 * step(t, 1.34, 2.12) + .37 * arc(t, 2.18, 2.57, 3.04, 3.72) }
  }
  const draw = activity === 'draw' || activity === 'sketch'
  if (!draw && activity !== 'diary') return null
  const time = t % 13
  const paths = draw ? sketch : diary
  const stroke = strokes(paths, time)
  const recall = draw ? 0 : arc(time, 5.77, 6.39, 7.14, 8.10)
  // 先落座再放手。左手沿纸面带半圈，右手接住另一边，先翘边再捏稳举起。
  const showArt = activity === 'draw'
  const show = showArt ? arc(time, 9.25, 9.84, 11.34, 11.98) : 0
  const spin = showArt ? arc(time, 8.42, 9.18, 12.36, 12.98) : 0
  const park = draw ? 1 - arc(time, .26, .91, 7.94, 8.44) : 0
  const unclasp = draw ? Math.max(1 - Math.min(1, time / .26), step(time, 8.48, 8.78)) : 0
  const reset = step(time, 11.69, 12.82)
  // 桥只报告正在画。画完这一小段先放笔端详，留在桌面上换张纸，不能据此宣布出图成功。
  const think = activity === 'sketch' ? arc(time, 8.63, 9.58, 10.48, 11.69) : recall
  const pleased = draw ? (showArt ? arc(time, 8.29, 9.74, 10.87, 11.91) : 0) : arc(time, 6.05, 6.81, 7.28, 8.39)
  return { ...rest, check: 0, diary: +!draw, draw: +draw, show,
    marks: stroke.ink, u: mix(stroke.u, paths[0][2][0][0], reset), v: mix(stroke.v, paths[0][2][0][1], reset),
    lift: stroke.lift, page: step(time, 12.06, 12.9), think,
    dock: park, unclasp, spin, pleased,
    turning: showArt && time > 8.78 && time < 12.41 ? time : 0,
    catchArt: showArt ? arc(time, 8.77, 9.25, 11.98, 12.41) : 0,
    present: showArt ? arc(time, 9.14, 9.91, 11.12, 11.76) : 0,
    dream: draw ? 0 : arc(time, 6.59, 6.83, 7.04, 7.37) }
}

// 正夹着纸时被打断，沿原来那段动作放下或退回去。指腹和纸边始终按同一时刻取样。
export function putDown(s, k) {
  if (s.picking) {
    const end = s.picking < 1.24 ? 0 : 3.44
    return pageScript('receive', k === 1 ? end : mix(s.picking, end, k), () => s)
  }
  if (s.turning) {
    const end = s.turning < 11.34 ? 8.78 : 12.41
    const next = pageScript('draw', k === 1 ? end : mix(s.turning, end, k), () => s)
    return { ...next, marks: s.marks }
  }
  return s
}

// 同桌换动作时将笔提起，翻起的纸挡住旧笔迹，中途再切就沿用当时的纸与手位。
export function blendPages(a, b, k) {
  if (k <= 0 || a === b) return a
  if (k >= 1) return b
  if (a.picking || a.turning) {
    if (k < .42) return putDown(a, step(k, 0, .42))
    a = putDown(a, 1)
    k = (k - .42) / .58
  }
  const p = {}
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key === 'marks' || key === 'ink') continue
    const fallback = key === 'u' || key === 'v' ? .5 : 0
    p[key] = mix(a[key] ?? fallback, b[key] ?? fallback, k)
  }
  // 翻译最后一个字写完，沿用原来的纸，不插入空白翻页。
  if (b.done && !a.marks && !a.dock && !a.change && a.ink.every(value => value === 1)) {
    p.ink = a.ink
    p.lift = Math.max(p.lift, step(k, 0, .42))
    return p
  }
  // 先放回纸，手指走过笔座外侧，再合拢取笔。
  if (a.dock === 1 && b.dock !== 1) {
    p.offer = (a.offer ?? 0) * (1 - step(k, 0, .43))
    p.carry = (a.carry ?? 0) * (1 - step(k, .31, .78))
    p.unclasp = mix(a.unclasp, b.unclasp ?? 0, step(k, .78, .88))
    p.dock = mix(a.dock, b.dock ?? 0, step(k, .88, 1))
  } else if (b.dock === 1 && (a.dock !== 1 || (b.carry && !a.carry))) {
    p.dock = mix(a.dock ?? 0, 1, step(k, 0, .45))
    const start = a.dock === 1 ? 0 : .45
    p.unclasp = mix(a.unclasp ?? 0, 1, Math.min(1, Math.max(0, (k - start) / (.69 - start))))
    p.carry = (b.carry ?? 0) * step(k, .69, 1)
  }
  // 手动重播接稿时先抬手，再把原稿放回纸堆。
  if (a.bundle || b.bundle) {
    p.restack = Math.max(p.restack ?? 0, arc(k, .035, .19, .81, .965))
    const back = b.bundle > 0
    p.bundle = mix(a.bundle ?? 0, b.bundle ?? 0, back ? step(k, .34, .86) : step(k, .14, .66))
    p.raised = mix(a.raised ?? 0, b.raised ?? 0, back ? step(k, .13, .37) : step(k, .63, .87))
  }
  const visible = k < .5 ? a : b
  p.ink = visible.ink
  p.marks = visible.marks
  // 刚接好的原稿和翻译第一帧已经是同一张空白纸。
  if (!a.change && !a.dock && !b.dock && !a.marks && !b.marks && !a.ink.some(Boolean) && !b.ink.some(Boolean)) return p
  p.change = Math.max(p.change ?? 0, arc(k, 0, .27, .74, 1))
  p.lift = Math.max(p.lift, p.change)
  p.page = Math.max(p.page, arc(k, .11, .48, .52, .89))
  return p
}

// 直接在原有本子的纸面画，不增加模型。静止时保留上一张纹理。
export function paperArt(canvas) {
  const c = canvas.getContext('2d')
  canvas.width = canvas.height = 256
  c.scale(256, 256)
  let last = ''
  function stroke(points, amount, color, width, fill) {
    if (!amount) return
    c.beginPath()
    c.moveTo(...points[0])
    for (let i = 1; i < amount * (points.length - 1); i++) c.lineTo(...points[i])
    c.lineTo(...sample(points, amount))
    if (fill && amount === 1) {
      c.fillStyle = fill
      c.fill()
    }
    c.lineCap = c.lineJoin = 'round'
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  return s => {
    const key = [s.draw, s.diary, s.done, s.marks].join('|')
    if (key === last) return false
    last = key
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, 1, 1)
    if (s.marks?.length === sketch.length) {
      for (const [i, [, , path]] of sketch.entries()) {
        stroke(path, s.marks[i], i > 2 ? '#489cdb' : '#285288', .035, i === 0 ? '#91d5ef' : null)
      }
      if (s.marks[2] === 1) stroke([[.71,.44],[.67,.44]], 1, '#fc8990', .049)
    } else if (s.marks) {
      c.fillStyle = '#fff1e6'
      c.fillRect(0, 0, 1, 1)
      stroke([[.88,.86],[.4,.86]], 1, '#e79d83', .043)
      stroke([[.2,.79],[.28,.86],[.24,.91],[.20,.87],[.16,.91],[.12,.86],[.2,.79]], 1, '#ee7784', .019, '#ee7784')
      for (const [i, [, , path]] of diary.entries()) {
        stroke([[.1,.61-.18*i],[.9,.61-.18*i]], 1, '#efc5b6', .012)
        stroke(path, s.marks[i], '#94475c', .023)
      }
    } else if (s.done > .5) {
      stroke([[.13,.17],[.63,.17]], 1, '#6283bb', .055)
      stroke([[.63,.8],[.71,.86],[.87,.72]], 1, '#339a91', .046)
    }
    return true
  }
}
