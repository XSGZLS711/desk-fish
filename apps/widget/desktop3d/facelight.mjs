// 她脸上的明暗，桌面挂件和画室是同一份，灯在哪边由各自给：桌面上从左上照过来，画室里跟着屋里的灯走。
// 脸的网格是一粒一粒的碎面，照着它打光，眼角和鼻翼会脏，所以脸原来是平涂的，看着像一张纸。
// 这里照动画的画法来：把脸当成一颗圆球，眼窝、鼻子、脸颊、嘴唇底下各垫一点起伏，朝着灯的亮，背着灯的暗。
// 刘海的影子照刘海自己的轮廓，往灯的对面落，做法见 https://github.com/NoiRC256/URPSimpleGenshinShaders 。
// 单位和 portrait.mjs 一样：x 从鼻梁起，往她的左手边，y 从头顶往下，200 个单位是模型里的 1。
// 看得见的脸在 x ±148、y 400 到 648 之间，眼睛在 500 到 585，嘴在 625。
import { DataTexture, LinearFilter, RedFormat, RGFormat } from '../spike3d/vendor/three.module.js'
import { swap } from './features.mjs'
import { BUN } from './likeness.mjs'
import { fromSkin } from './paint.mjs'

const { ceil, floor, max, min, round } = Math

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

// 画室里影子的边要很软。清楚一点，发梢细的地方就在眼皮上落成一道一道的，像脏了。横着、竖着各抹 again 遍，每格取前后 reach 格的平均。
export function fringeMap(meshes, reach = 6, again = 3) {
  let over = fringeOver(meshes)
  for (let n = 0; n < again; n++) for (const [step, count, next, lines] of [[1, COLS, COLS, ROWS], [COLS, ROWS, 1, COLS]]) {
    const from = over
    over = new Float32Array(from.length)
    for (let line = 0; line < lines; line++) for (let i = 0; i < count; i++) {
      let sum = 0
      for (let k = i - reach; k <= i + reach; k++) sum += from[line * next + step * max(0, min(count - 1, k))]
      over[line * next + step * i] = sum / (2 * reach + 1)
    }
  }
  const map = new DataTexture(Uint8Array.from(over, v => 255 * v), COLS, ROWS, RedFormat)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

// 刘海在动，影子跟着它挪。脸前面每隔 GRAIN 个单位记一处，那里的头发比原来挪开了多少，左右、上下各一个数。
// 一个字节管半个单位，128 是没挪。每画一张由 drifting 填一遍。places 是每一处的 [x, y]。
const GRAIN = 20
export function driftMap() {
  const cols = CELL * COLS / GRAIN, rows = CELL * ROWS / GRAIN
  const map = new DataTexture(new Uint8Array(2 * cols * rows).fill(128), cols, rows, RGFormat)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  map.places = Array.from({ length: cols * rows }, (_, i) => [LEFT + GRAIN * (i % cols + .5), TOP + GRAIN * (floor(i / cols) + .5)])
  return map
}

// 头发晃过以后调用返回的函数，把挪开多少填进 map。moved 是 dangle.mjs 的 swaying 给的那个。
export function drifting(map, moved) {
  const shade = moved(map.places), { data } = map.image, byte = d => max(0, min(255, round(128 + 2 * d)))
  return () => {
    shade((i, across, down) => {
      data[2 * i] = byte(across)
      data[2 * i + 1] = byte(down)
    })
    map.needsUpdate = true
  }
}

// 头发盖住了这里几成。map 是上面的一张小图，挪开以后，看这里的头发原来在哪儿。
const hairOver = /* glsl */ `
  uniform sampler2D fringe;
  uniform sampler2D drift;
  float hairOver(vec2 at) {
    const vec2 size = vec2(${CELL * COLS}., ${CELL * ROWS}.);
    at -= vec2(${LEFT}., ${TOP}.);
    return texture2D(fringe, (at - .5 * (255. * texture2D(drift, at / size).xy - 128.)) / size).x;
  }
`
const shading = /* glsl */ `
  ${hairOver}
  varying vec3 lampHer; // 灯在她的哪一边：x 往她的左手边，y 往上，z 往她正前方
  vec2 bump(vec2 at, vec2 size, float high) {
    at /= size;
    return -2. * at / size * high * exp(-dot(at,at));
  }
  // 脸上这一点朝哪边。先当成一颗圆球，再垫上起伏。
  vec3 ballTurn(vec2 at) {
    vec2 b = vec2(at.x / 170., (552. - at.y) / 140.);
    return normalize(vec3(b, sqrt(max(.09, 1. - dot(b,b)))));
  }
  vec3 faceTurn(vec2 at) {
    vec2 q = vec2(abs(at.x), at.y);
    // 眼窝凹下去，腮鼓起来，左右对称。腮的位置和网格上的一样，再鼓一点，小了也看得出来。
    vec2 k = bump(q - vec2(88.,489.), vec2(60.,30.), -5.) + bump(q - vec2(${(BUN.x + BUN.out).toFixed(1)},${(BUN.y + BUN.low).toFixed(1)}), vec2(${BUN.wide}.,${BUN.tall}.), ${(1.2 * BUN.high).toFixed(1)});
    k.x *= sign(at.x);
    // 鼻尖、鼻梁，嘴唇底下凹一点。鼻尖只要一点点，再高，旁边的影子就像蹭上去的一块脏。
    k += bump(at - vec2(0.,574.), vec2(13.,11.), 3.6) + bump(at - vec2(0.,540.), vec2(17.,34.), 5.) + bump(at - vec2(0.,634.), vec2(28.,7.), -2.);
    vec3 ball = ballTurn(at);
    return normalize(ball / ball.z + vec3(-k.x, k.y, 0.));
  }
  // 照到脸上，要乘上去的颜色。朝着灯的一边比肤色本身亮一点，绕着脸慢慢转到背着灯的一边，哪里都不是一整块一样的颜色，看着才是圆的。
  // 她一转头，亮的、暗的跟着换。deep、shade、high 是从暗到亮三档颜色：暗处是暖的珊瑚色，不发灰也不发黄。整张脸平均下来还是肤色本身，再深就显得重。
  vec3 roundly(vec3 spotAt, vec3 deep, vec3 shade, vec3 high) {
    vec2 at = spotAt.xy, q = vec2(abs(at.x), at.y);
    vec3 from = normalize(lampHer);
    // 画面上灯在哪一边。亮点往那边挪，影子往对面落。
    vec2 lean = vec2(from.x, -from.y);
    vec3 ball = ballTurn(at);
    float whole = dot(ball, from), form = whole + 1.3 * (dot(faceTurn(at), from) - whole), t = clamp((form + .45) / 1.20, 0., 1.);
    vec3 tone = mix(mix(deep, shade, smoothstep(0.,.34,t)), high, smoothstep(.16,.92,t));
    // 往两边、往下巴转过去的地方，不管亮暗都泛一点粉，和视频里一样，脸的边才是收进去的。
    tone *= mix(vec3(1.), ${fromSkin(244, 203, 191)}, .75 * smoothstep(.10,.46,1. - ball.z));
    // 腮红已经是红的，那里少暗一点。
    tone = mix(tone, vec3(1.), .30 * spot(q - vec2(107.,609.), vec2(48.,32.)));
    // 鼻尖上一点亮，鼻子底下和下嘴唇底下各一小片影子。
    tone = mix(tone, 1.03 * high, .60 * smoothstep(.30,.65,t) * spot(at - vec2(0.,571.) - 4. * lean, vec2(8.,6.)));
    tone *= mix(vec3(1.), ${fromSkin(236, 188, 178)}, .55 * spot(at - vec2(0.,583.) + 5. * lean, vec2(9.,4.5)));
    tone *= mix(vec3(1.), ${fromSkin(236, 190, 180)}, .50 * spot(at - vec2(0.,639.) + 3. * lean, vec2(22.,5.)));
    // 头发在脸前面，影子往灯的对面错开一截。
    float falls = hairOver(at + 18. * lean / max(.45, from.z)) * (1. - smoothstep(604.,640.,at.y));
    tone *= mix(vec3(1.), ${fromSkin(226, 181, 179)}, falls);
    // 下巴的影子整个落在脖子上，头才像在脖子前面。
    float neck = (1. - smoothstep(130.,180.,spotAt.z)) * (1. - smoothstep(60.,76.,abs(at.x))) * smoothstep(618.,632.,at.y);
    return mix(tone, mix(${fromSkin(188, 128, 134)}, ${fromSkin(222, 172, 166)}, smoothstep(640.,700.,at.y)), neck);
  }
`

// 接在那张脸的着色程序上。原来画死在颜料里的影子去掉，只留颜料。uniforms 里要有 fringe、drift 和 lamp。
export function sculpt(shader) {
  let text = swap(shader.fragmentShader, '#include <common>', '#include <common>\n' + shading)
  text = swap(text, 'float shade = (1. - smoothstep(457., 539.,p.y)) * .90 + smoothstep(613.,689.,p.y)*.59;', 'float shade = 0.;')
  shader.fragmentShader = swap(text, 'smoothstep(64.,184.,p.x) * .75);', 'smoothstep(64.,184.,p.x) * .25);')
  // 灯正对着脸照，脸上没有明暗，就平了，所以把灯往旁边、往上挪一点，哪边亮还是哪边。从背后、从脚底下照来的，也当成从前面高处来，脸上不会出现倒着的影子。
  shader.vertexShader = 'uniform vec3 lamp;\nvarying vec3 lampHer;\n' + swap(shader.vertexShader, '#include <skinnormal_vertex>', `#include <skinnormal_vertex>
    lampHer = normalize(lamp * mat3(modelMatrix) * mat3(skinMatrix));
    lampHer = vec3(1.6 * lampHer.x, max(lampHer.y, .30), clamp(lampHer.z, .38, .50));`)
}
