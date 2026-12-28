// 她脸上的明暗。画室里跟着屋里的灯走，深浅分得开（faceLight、faceInk）。桌面上的脸只有巴掌大，同样深会显得肤色重，
// 所以亮面就是肤色本身，只有背着灯、收进去的地方和头发底下往粉里走一点（roundly）。
// 脸的网格是一粒一粒的碎面，照着它打光，眼角和鼻翼会脏，所以脸原来是平涂的，看着像一张纸。
// 这里照动画的画法来：把脸当成一颗圆球，眼窝、鼻子、脸颊、嘴唇底下各垫一点起伏，朝着灯的亮，背着灯的暗。
// 刘海的影子照刘海自己的轮廓，往灯的对面落，做法见 https://github.com/NoiRC256/URPSimpleGenshinShaders 。
// 单位和 portrait.mjs 一样：x 从鼻梁起，往她的左手边，y 从头顶往下，200 个单位是模型里的 1。
// 看得见的脸在 x ±148、y 400 到 648 之间，眼睛在 500 到 585，嘴在 625。
import { DataTexture, LinearFilter, RedFormat, RGFormat } from '../spike3d/vendor/three.module.js'
import { swap } from './features.mjs'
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
    // 眼窝凹下去，脸颊鼓起来，左右对称。
    vec2 k = bump(q - vec2(88.,489.), vec2(56.,24.), -9.) + bump(q - vec2(88.,584.), vec2(46.,26.), 6.);
    k.x *= sign(at.x);
    // 鼻尖、鼻梁，嘴唇底下凹一点。鼻尖只要一点点，再高，旁边的影子就像蹭上去的一块脏。
    k += bump(at - vec2(0.,574.), vec2(13.,11.), 3.6) + bump(at - vec2(0.,540.), vec2(17.,34.), 5.) + bump(at - vec2(0.,634.), vec2(28.,7.), -2.);
    vec3 ball = ballTurn(at);
    return normalize(ball / ball.z + vec3(-k.x, k.y, 0.));
  }
  // 这一点受光几成。lit 是照到这里的光有几成亮。
  float faceLight(vec3 spotAt, float lit) {
    vec2 at = spotAt.xy;
    float u = abs(at.x);
    vec3 from = normalize(lampHer);
    // 灯往她正前方收一点，不然背着灯的半边脸太黑。
    vec3 toLamp = normalize(mix(vec3(0.,.12,1.), from, .72));
    float whole = dot(ballTurn(at), toLamp), form = smoothstep(-.10, .76, whole + 1.5 * (dot(faceTurn(at), toLamp) - whole));
    float t = mix(lit, mix(1., form, .82), .72);
    // 挨着头发的地方暗一圈，影子再往灯的对面错开一截，落到眼睛上就停，再往下像一块脏。额头整个在刘海底下，越往上越暗。
    float falls = hairOver(at + 20. * vec2(from.x,-from.y) / max(.45, from.z)) * (1. - smoothstep(500.,545.,at.y));
    t *= (1. - .26 * hairOver(at)) * (1. - .44 * falls) * (1. - .66 * (1. - smoothstep(420.,540.,at.y)));
    // 腮边和下巴顺着脸的弧收进去。脸侧到耳朵那一段不再往上收，从旁边看才不黑。
    float v = min(u, 132.), jaw = 648. - .0028 * v * v - at.y;
    t *= 1. - .34 * (1. - smoothstep(-6.,48.,jaw));
    // 下巴的影子整个落在脖子上，紧挨着下巴最深，头才像在脖子前面。往下慢慢亮起来，背着灯的一边暗一点。
    float neck = (1. - smoothstep(130.,180.,spotAt.z)) * (1. - smoothstep(60.,76.,u)) * smoothstep(618.,632.,at.y);
    t = mix(t, .56 * smoothstep(636.,694.,at.y) + .002 * at.x * sign(from.x), neck);
    return clamp(t, 0., 1.);
  }
  // 从暗到亮四档，最亮就是受光的肤色，暗处是暖的珊瑚色，不发灰也不发黄。dye 是颜料。
  vec3 faceInk(vec3 dye, float t) {
    vec3 tone = mix(${fromSkin(210, 140, 130)}, ${fromSkin(231, 172, 160)}, smoothstep(0.,.30,t));
    tone = mix(mix(tone, ${fromSkin(244, 203, 190)}, smoothstep(.24,.62,t)), vec3(1.), smoothstep(.54,.86,t));
    // 腮红已经是红的，那里只变暗，不再往红里走。
    tone = mix(tone, luminance(tone) * vec3(1.05,.985,.97), .45 * spot(vec2(abs(portrait.x), portrait.y) - vec2(96.,587.), vec2(52.,26.)));
    // 嘴里、嘴边的深色线条不跟着变。
    return dye * mix(vec3(1.), tone, smoothstep(.02,.35,luminance(dye)));
  }
  // 桌面上的脸，要乘上去的颜色。最深也就是视频里她腮边、额角的颜色，再深整张脸就显得重。
  vec3 roundly(vec3 spotAt) {
    vec2 at = spotAt.xy;
    vec3 from = normalize(lampHer), lit = normalize(mix(vec3(0.,.12,1.), from, .85));
    // 脸是圆的：背着灯的一边、往腮边和下巴收进去的地方慢慢转成粉的。她一转头，暗的一边跟着换。眼窝、鼻子、脸颊的起伏小，多算一点才看得出来。
    // 鼻子少算一点，不然头一歪，鼻子旁边就像蹭了一块脏。
    float whole = dot(ballTurn(at), lit), form = whole + (1.6 - spot(at - vec2(0.,562.), vec2(34.,38.))) * (dot(faceTurn(at), lit) - whole);
    vec3 tone = mix(${fromSkin(241, 199, 190)}, vec3(1.), smoothstep(-.15,.45,form));
    // 腮红已经是红的，那里少暗一点。
    tone = mix(tone, vec3(1.), .55 * spot(vec2(abs(at.x), at.y) - vec2(107.,609.), vec2(48.,32.)));
    // 头发在脸前面，影子往灯的对面错开一截，淡淡的藕荷色。
    float falls = hairOver(at + 11. * vec2(from.x,-from.y) / max(.45, from.z)) * (1. - smoothstep(588.,622.,at.y));
    tone *= mix(vec3(1.), ${fromSkin(234, 203, 210)}, .85 * falls);
    // 下巴的影子整个落在脖子上，头才像在脖子前面。
    float neck = (1. - smoothstep(130.,180.,spotAt.z)) * (1. - smoothstep(60.,76.,abs(at.x))) * smoothstep(618.,632.,at.y);
    return mix(tone, mix(${fromSkin(209, 154, 155)}, ${fromSkin(233, 190, 181)}, smoothstep(640.,700.,at.y)), neck);
  }
`

// 接在那张脸的着色程序上。原来画死在颜料里的影子去掉，只留颜料。uniforms 里要有 fringe、drift 和 lamp。
export function sculpt(shader) {
  let text = swap(shader.fragmentShader, '#include <common>', '#include <common>\n' + shading)
  text = swap(text, 'float shade = (1. - smoothstep(457., 539.,p.y)) * .90 + smoothstep(613.,689.,p.y)*.59;', 'float shade = 0.;')
  shader.fragmentShader = swap(text, 'smoothstep(64.,184.,p.x) * .75);', 'smoothstep(64.,184.,p.x) * .25);')
  // 从背后、从脚底下照来的，也当成从前面高处来，脸上不会出现倒着的影子。
  shader.vertexShader = 'uniform vec3 lamp;\nvarying vec3 lampHer;\n' + swap(shader.vertexShader, '#include <skinnormal_vertex>', `#include <skinnormal_vertex>
    lampHer = normalize(lamp * mat3(modelMatrix) * mat3(skinMatrix));
    lampHer = vec3(lampHer.x, max(lampHer.y, .30), max(lampHer.z, .38));`)
}
