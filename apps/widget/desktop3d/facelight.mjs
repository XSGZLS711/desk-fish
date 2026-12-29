// 灯塔画室里她脸上的明暗。桌面挂件也试过这一份，用户嫌肤色太重，退回了 face.mjs 里平涂的那一版。
// 脸的网格是一粒一粒的碎面，照着它打光，眼角和鼻翼会脏，所以脸原来是平涂的，看着像一张纸。
// 这里照动画的画法来：把脸当成一颗圆球，眼窝、鼻子、脸颊、嘴唇底下各垫一点起伏，朝着灯的亮，背着灯的暗。
// 刘海的影子照刘海自己的轮廓，往灯的对面落，做法见 https://github.com/NoiRC256/URPSimpleGenshinShaders 。
// 单位和 portrait.mjs 一样：x 从鼻梁起，往她的左手边，y 从头顶往下，200 个单位是模型里的 1。
// 看得见的脸在 x ±135、y 400 到 636 之间，眼睛在 500 到 570，嘴在 606。
import { DataTexture, LinearFilter, RedFormat, RGFormat } from '../spike3d/vendor/three.module.js'
import { swap } from './features.mjs'
import { fromSkin } from './paint.mjs'

const { ceil, floor, max, min } = Math

// 刘海和两鬓从正前方看盖住了脸的哪些地方，记在一张小图上。左上角在 (LEFT, TOP)，一格 CELL 个单位。
const LEFT = -190, TOP = 360, CELL = 2, COLS = 190, ROWS = 150
// 脸的正面差不多有多靠前。比它更靠后的头发在脑后，不算。
const front = (x, y) => 278 - .0022 * (y - 430) ** 2 - .0029 * x * x

export function fringeOver(meshes) {
  const over = new Float32Array(COLS * ROWS)
  for (const { geometry: { index, attributes: { position: p } } } of meshes) {
    const corner = i => [(200 * p.getX(i) - LEFT) / CELL - .5, (701 - 200 * p.getY(i) - TOP) / CELL - .5, 200 * p.getZ(i)]
    for (let t = 0; t < index.count; t += 3) {
      const a = corner(index.getX(t)), b = corner(index.getX(t + 1)), c = corner(index.getX(t + 2))
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
      if (!area) continue
      const [left, high] = [0, 1].map(k => max(0, ceil(min(a[k], b[k], c[k]))))
      const right = min(COLS - 1, floor(max(a[0], b[0], c[0]))), low = min(ROWS - 1, floor(max(a[1], b[1], c[1])))
      for (let y = high; y <= low; y++) for (let x = left; x <= right; x++) {
        const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
        const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
        if (u < 0 || v < 0 || u + v > 1) continue
        const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
        if (z > front(LEFT + CELL * (x + .5), TOP + CELL * (y + .5)) - 4) over[y * COLS + x] = 1
      }
    }
  }
  return over
}

// 边要很软。清楚一点，发梢细的地方就在眼皮上落成一道一道的，像脏了。横着、竖着各抹三遍，每格取前后 6 格的平均。
const REACH = 6
export function fringeMap(meshes) {
  let over = fringeOver(meshes)
  for (let n = 0; n < 3; n++) for (const [step, count, next, lines] of [[1, COLS, COLS, ROWS], [COLS, ROWS, 1, COLS]]) {
    const from = over
    over = new Float32Array(from.length)
    for (let line = 0; line < lines; line++) for (let i = 0; i < count; i++) {
      let sum = 0
      for (let k = i - REACH; k <= i + REACH; k++) sum += from[line * next + step * max(0, min(count - 1, k))]
      over[line * next + step * i] = sum / (2 * REACH + 1)
    }
  }
  const map = new DataTexture(Uint8Array.from(over, v => 255 * v), COLS, ROWS, RedFormat)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

// 刘海在动，影子跟着它挪。脸前面每隔 GRAIN 个单位记一处，那里的头发比原来挪开了多少，左右、上下各一个数。
// 一个字节管半个单位，128 是没挪。由画室每帧填，见 dangle.mjs 的 moved。places 是每一处的 [x, y]。
const GRAIN = 20
export function driftMap() {
  const cols = CELL * COLS / GRAIN, rows = CELL * ROWS / GRAIN
  const map = new DataTexture(new Uint8Array(2 * cols * rows).fill(128), cols, rows, RGFormat)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  map.places = Array.from({ length: cols * rows }, (_, i) => [LEFT + GRAIN * (i % cols + .5), TOP + GRAIN * (floor(i / cols) + .5)])
  return map
}

const shading = /* glsl */ `
  uniform sampler2D fringe;
  uniform sampler2D drift;
  varying vec3 lampHer; // 灯在她的哪一边：x 往她的左手边，y 往上，z 往她正前方
  vec2 bump(vec2 at, vec2 size, float high) {
    at /= size;
    return -2. * at / size * high * exp(-dot(at,at));
  }
  // 脸上这一点朝哪边。
  vec3 faceTurn(vec2 at) {
    vec2 q = vec2(abs(at.x), at.y);
    // 眼窝凹下去，脸颊鼓起来，左右对称。
    vec2 k = bump(q - vec2(88.,489.), vec2(56.,24.), -9.) + bump(q - vec2(88.,584.), vec2(46.,26.), 6.);
    k.x *= sign(at.x);
    // 鼻尖、鼻梁，嘴唇底下凹一点。
    k += bump(at - vec2(0.,574.), vec2(13.,11.), 7.) + bump(at - vec2(0.,540.), vec2(17.,34.), 5.) + bump(at - vec2(0.,619.), vec2(26.,7.), -2.);
    vec2 b = vec2(at.x / 170., (552. - at.y) / 140.);
    vec3 ball = vec3(b, sqrt(max(.09, 1. - dot(b,b))));
    return normalize(ball / ball.z + vec3(-k.x, k.y, 0.));
  }
  // 头发盖住了这里几成。挪开以后，看这里的头发原来在哪儿。
  float hairOver(vec2 at) {
    const vec2 size = vec2(${CELL * COLS}., ${CELL * ROWS}.);
    at -= vec2(${LEFT}., ${TOP}.);
    return texture2D(fringe, (at - .5 * (255. * texture2D(drift, at / size).xy - 128.)) / size).x;
  }
  // 这一点受光几成。lit 是照到这里的光有几成亮。
  float faceLight(vec3 spotAt, float lit) {
    vec2 at = spotAt.xy;
    float u = abs(at.x);
    vec3 from = normalize(lampHer);
    // 灯往她正前方收一点，不然背着灯的半边脸太黑。
    float form = smoothstep(-.10, .72, dot(faceTurn(at), normalize(mix(vec3(0.,.12,1.), from, .62))));
    float t = mix(lit, mix(1., form, .75), .72);
    // 挨着头发的地方暗一圈，影子再往灯的对面错开一截，落到眼睛上就停，再往下像一块脏。额头整个在刘海底下，越往上越暗。
    float falls = hairOver(at + 20. * vec2(from.x,-from.y) / max(.45, from.z)) * (1. - smoothstep(500.,545.,at.y));
    t *= (1. - .34 * hairOver(at)) * (1. - .60 * falls) * (1. - .92 * (1. - smoothstep(440.,560.,at.y)));
    // 腮边和下巴顺着脸的弧收进去。脸侧到耳朵那一段不再往上收，从旁边看才不黑。
    float v = min(u, 118.), jaw = 636. - .003 * v * v - at.y;
    t *= 1. - .56 * (1. - smoothstep(-6.,54.,jaw));
    // 下巴的影子整个落在脖子上，紧挨着下巴最深，头才像在脖子前面。往下慢慢亮起来，背着灯的一边暗一点。
    float neck = (1. - smoothstep(130.,180.,spotAt.z)) * (1. - smoothstep(60.,76.,u)) * smoothstep(618.,632.,at.y);
    t = mix(t, .56 * smoothstep(636.,694.,at.y) + .002 * at.x * sign(from.x), neck);
    return clamp(t, 0., 1.);
  }
  // 从暗到亮四档，最亮就是受光的肤色，暗处是暖的珊瑚色，不发灰也不发黄。dye 是颜料。
  vec3 faceInk(vec3 dye, float t) {
    vec3 tone = mix(${fromSkin(196, 114, 102)}, ${fromSkin(224, 151, 136)}, smoothstep(0.,.30,t));
    tone = mix(mix(tone, ${fromSkin(241, 188, 171)}, smoothstep(.24,.66,t)), vec3(1.), smoothstep(.58,.94,t));
    // 腮红已经是红的，那里只变暗，不再往红里走。
    tone = mix(tone, luminance(tone) * vec3(1.05,.985,.97), .45 * spot(vec2(abs(portrait.x), portrait.y) - vec2(96.,587.), vec2(52.,26.)));
    // 嘴里、嘴边的深色线条不跟着变。
    return dye * mix(vec3(1.), tone, smoothstep(.02,.35,luminance(dye)));
  }
`

// 接在那张脸的着色程序上。原来画死在颜料里的影子去掉，只留颜料。uniforms 里要有 fringe、drift 和 lamp。
export function sculpt(shader) {
  let text = swap(shader.fragmentShader, '#include <common>', '#include <common>\n' + shading)
  text = swap(text, 'float shade = (1. - smoothstep(457., 539.,p.y)) * .90 + smoothstep(613.,689.,p.y)*.59;', 'float shade = 0.;')
  text = swap(text, 'smoothstep(64.,184.,p.x) * .75);', 'smoothstep(64.,184.,p.x) * .25);')
  shader.fragmentShader = swap(text, 'skin *= 1. + min(1.,side) * (soft - .68) * vec3(.069,.128,.105);', '')
  // 从背后、从脚底下照来的，也当成从前面高处来，脸上不会出现倒着的影子。
  shader.vertexShader = 'uniform vec3 lamp;\nvarying vec3 lampHer;\n' + swap(shader.vertexShader, '#include <skinnormal_vertex>', `#include <skinnormal_vertex>
    lampHer = normalize(lamp * mat3(modelMatrix) * mat3(skinMatrix));
    lampHer = vec3(lampHer.x, max(lampHer.y, .30), max(lampHer.z, .38));`)
}

// 上眼皮在眼白上落一道影子，两边的眼角也收一收，眼珠才像嵌在里面，不是贴上去的。
export const underLid = text => swap(text, 'vec3 white = mix(vec3(.776,.674,.724),vec3(1.,.971,.948),smoothstep(508.,548.,portrait.y));', `
    float across = abs(portrait.x) - 88., under = portrait.y - 509. - .0165 * across * across;
    float shut = max(1. - smoothstep(1.,31.,under), .45 * smoothstep(27.,47.,abs(across)));
    vec3 white = mix(vec3(1.,.971,.948), vec3(.77,.68,.735), .92 * shut);`)
