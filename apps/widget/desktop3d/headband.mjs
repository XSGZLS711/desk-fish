// 头箍，照视频里的大肥鱼做：一条光滑的白箍，从这边耳根绕过头顶到那边耳根，圆圆的一道弧，箍后面立着一圈打褶的花边，头顶最高，越往耳边越矮。
// 模型上的花边一片片又大又鼓，到两侧还是那么高，头看着就是方的，所以整条重做。底下的头发也照箍压圆（settle），头顶两侧才不会鼓出角来。
// 桌面挂件和灯塔画室用同一份，模型文件不用改。单位是模型里的 1，合二十厘米。
import { BufferAttribute, BufferGeometry } from '../spike3d/vendor/three.module.js'

const { abs, atan2, cos, exp, floor, hypot, max, min, sin, tanh, PI } = Math
const mix = (a, b, t) => a + (b - a) * t
const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x) }

// 都绕着头里这一点量：从头顶往旁边转几度，离它多远。
const MIDDLE = 1.25
// 箍的下沿走哪里：[转几度, 离正中多远, 在前后哪里]。照视频里正对着镜头的几格，按两只眼珠对齐了量的，是一道头顶略高的圆弧。
const ARC = [[0, 1.392, .665], [15, 1.386, .645], [30, 1.364, .585], [45, 1.326, .500], [60, 1.284, .425], [75, 1.248, .378], [90, 1.232, .345]]
// 花边从头顶到耳边各有多高，往后仰多少。
const TALL = [[0, .335, .06], [15, .335, .07], [30, .305, .09], [45, .255, .10], [60, .190, .08], [75, .125, .05], [90, .090, .03]]
// 到几度为止，藏在蝴蝶结后面。
const END = 82

// 过这些点的光滑曲线（Catmull–Rom），问它转到 turn 度时的几个数。两头照着镜像接，头顶才没有尖。
const smooth = rows => turn => {
  const step = rows[1][0] - rows[0][0], f = min(rows.length - 1.0001, max(0, turn / step)), i = floor(f), t = f - i
  const at = k => rows[k < 0 ? -k : min(rows.length - 1, k)], [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
  return b.slice(1).map((_, n) => {
    const [p, q, r, s] = [a, b, c, d].map(row => row[n + 1])
    return q + .5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)))
  })
}
const arc = smooth(ARC), tall = smooth(TALL)

// 箍的截面，从前面贴着头发的那条边起绕一圈：[往外多远, 往前多远, 多亮]。面朝前、朝上，中间略鼓，后沿勾一道细线，和花边分得开。
const HOOP = [[-.032, .026, .8], [-.022, .056, .96], [.000, .061, 1], [.030, .049, 1], [.056, .027, 1], [.078, .002, 1], [.084, -.008, .3], [.086, -.022, .22], [.072, -.034, .5], [.034, -.020, 1], [-.010, .004, 1]]
// 花边从箍的后沿里长出来。一边七道褶，每道一片平的、一道凹下去的折。平的那片在一道里占多宽，根上收着，边上张开。
const FOOT = [.052, -.018], PLEATS = 7, FLAT = [.50, .68], FOLD = .17
const ROWS = 8, THICK = .014
// 一道褶横着分在哪几处，折边上密一点，棱才利落。
const ACROSS = [-1, -.94, -.88, -.82, -.77, -.72, -.67, -.62, -.56, -.48, -.36, -.18, 0, .18, .36, .48, .56, .62, .67, .72, .77, .82, .88, .94]
// 褶子各不一样宽、不一样高才自然。写死成表，左右错开着用。
const WIDER = [.02, -.05, .04, -.02, .05, -.04, .01], TALLER = [.00, .035, -.02, .03, -.035, .02, .00]

/** 半条头箍的网格。side 是哪一边，左 1，右 -1。glow 记着每一点有多亮：折进去的地方暗。 */
export function headband(side) {
  const position = [], glow = [], faces = []
  const put = (turn, out, front, bright) => {
    const [low, z] = arc(turn), a = turn * PI / 180
    position.push(side * (low + out) * sin(a), MIDDLE + (low + out) * cos(a), z + front)
    glow.push(bright)
    return glow.length - 1
  }
  // rows 是一排一排的点，round 是一排首尾相接。
  const sheet = (rows, round) => {
    const w = rows[0].length
    for (let i = 1; i < rows.length; i++) for (let j = round ? 0 : 1; j < w; j++) {
      const p = (j + w - 1) % w, a = rows[i - 1][p], b = rows[i - 1][j], c = rows[i][p], d = rows[i][j]
      faces.push(a, c, b, b, c, d)
    }
  }
  // 箍。末端收圆，藏进蝴蝶结。
  const hoop = 56
  sheet(Array.from({ length: hoop + 1 }, (_, i) => {
    const turn = END * i / hoop, slim = ease((END - turn) / 3)
    return HOOP.map(([out, front, bright]) => put(turn, mix(.03, out, slim), mix(.0, front, slim), bright))
  }), true)
  // 花边。前后两层，在外沿上合拢。
  const edges = [0]
  for (let k = 0; k < PLEATS; k++) edges.push(edges[k] + (1 + WIDER[(k + (side > 0 ? 0 : 3)) % PLEATS]) * (k > PLEATS - 3 ? .9 : 1))
  const columns = PLEATS * ACROSS.length
  sheet(Array.from({ length: columns + 1 }, (_, i) => {
    const k = min(PLEATS - 1, floor(i / ACROSS.length)), s = ACROSS[i - k * ACROSS.length] ?? 1, turn = END * mix(edges[k], edges[k + 1], (s + 1) / 2) / edges[PLEATS]
    const [high, lean] = tall(turn), own = 1 + TALLER[(k + (side > 0 ? 0 : 4)) % PLEATS]
    const row = []
    // 从根上到外沿，再从背面回来。
    for (let n = 0; n <= 2 * ROWS + 1; n++) {
      const back = n > ROWS, v = (back ? 2 * ROWS + 1 - n : n) / ROWS, flat = mix(...FLAT, v), open = 1 - ease((abs(s) - flat) / FOLD)
      // 平的那一片顶上略拱，折进去的地方矮一截。
      const top = own * (1 - .05 * min(1, abs(s) / FLAT[1]) ** 3 - .12 * (1 - open))
      const deep = mix(.012, .072, v) * (open - .45) - (back ? THICK * (1 - v ** 6) + .001 : 0)
      // 折进去的地方暗，根上收拢的地方也暗一点。每一片平的两边勾一道细线。
      const line = exp(-(((abs(s) - flat - .3 * FOLD) / .042) ** 2))
      row.push(put(turn, FOOT[0] + high * top * v, FOOT[1] - lean * v ** 1.4 + deep, mix(.78, 1, open) * mix(.86, 1, ease(v / .45)) * (1 - .62 * line)))
    }
    return row
  }), false)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('glow', new BufferAttribute(new Float32Array(glow), 1))
  geometry.setIndex(side > 0 ? faces : faces.map((_, i) => faces[i - i % 3 + [0, 2, 1][i % 3]]))
  geometry.computeVertexNormals()
  // 花边的外沿合拢在一条线上，法线朝外，描边才沿着它走（见 lighting.mjs 的 trace）。
  const { normal } = geometry.attributes, first = (hoop + 1) * HOOP.length, w = 2 * ROWS + 2
  for (let i = 0; i <= columns; i++) for (const n of [ROWS, ROWS + 1]) {
    const k = first + i * w + n, x = position[3 * k], y = position[3 * k + 1] - MIDDLE, far = hypot(x, y)
    const at = [normal.getX(k) + 2 * x / far, normal.getY(k) + 2 * y / far, normal.getZ(k)], long = hypot(...at)
    normal.setXYZ(k, ...at.map(v => v / long))
  }
  return geometry
}

/** 换上新的头箍。颜色照原来的白，折进去的地方偏紫、暗一点。 */
export function wear(mesh) {
  const { color: dye, skinIndex, skinWeight } = mesh.geometry.attributes, geometry = headband(/左/.test(mesh.name) ? 1 : -1), { glow } = geometry.attributes, n = glow.count
  // 白布要并成一大块画（见 weld.mjs），数的写法得和别的布一样。
  const color = new BufferAttribute(new dye.array.constructor(4 * n), 4, dye.normalized)
  for (let i = 0; i < n; i++) {
    const g = glow.getX(i)
    color.setXYZW(i, dye.getX(0) * g, dye.getY(0) * g, dye.getZ(0) * mix(1, g, .7), 1)
  }
  geometry.setAttribute('color', color)
  for (const [name, { array, itemSize, normalized }] of Object.entries({ skinIndex, skinWeight })) {
    const all = new array.constructor(n * itemSize)
    for (let i = 0; i < n; i++) all.set(array.subarray(0, itemSize), i * itemSize)
    geometry.setAttribute(name, new BufferAttribute(all, itemSize, normalized))
  }
  geometry.deleteAttribute('glow')
  geometry.computeBoundingSphere()
  mesh.geometry.dispose()
  mesh.geometry = geometry
}

// 头发比箍低多少，挨近了从多远起慢慢收。
const UNDER = .020, SOFT = .035
/**
 * 箍跟前的头发压到箍底下去，头顶两侧就照箍的弧圆下来，不再鼓出角。at 是 [x, y, z]，直接改，几层头发的先后不变。
 * 箍后面的头发越往后越高，让出花边立着的地方，再往后不管。
 */
export function settle(at) {
  const [x, y, z] = at, up = y - MIDDLE, turn = atan2(abs(x), up) * 180 / PI
  if (up <= 0 || turn > 86) return at
  const [low, front] = arc(turn), far = hypot(x, up), most = low - UNDER + .95 * max(0, front + .03 - z), over = far - most + SOFT
  if (over <= 0) return at
  const k = mix(far, most - SOFT + SOFT * tanh(over / SOFT), 1 - ease((turn - 74) / 12)) / far
  at[0] = x * k
  at[1] = MIDDLE + up * k
  return at
}
