// 画她的头发，桌面挂件和灯塔画室用同一份。照立绘的画法来：远看是一大绺一大绺，上头只勾几条线，线的两头收尖，背着光的那一边落一小片影子，反光也断成一笔一笔。
// 一根根发丝都画出来，和她画出来的脸就不是一支笔了。一条线也不勾，又是光滑的一整块，像塑料片。
// 走向和桩子由 comb.mjs 量好，这里拿桩子的位置去查一小块噪点。同一根发丝查到的是同一处，从发根到发梢一个深浅，一绺怎么弯它就怎么弯。
// 噪点带着一层层缩小的样子，头发在画面上小了，细的自己淡下去，不会闪。
import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from '../spike3d/vendor/three.module.js'

// 噪点是一个首尾相接的方块，每边这么多格。
const SIZE = 64
let grain
function noise() {
  if (grain) return grain
  let seed = 7, list = Float32Array.from({ length: SIZE ** 3 }, () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 31 - 1)
  // 三个方向各抹一遍，方格子的痕迹就看不出来了。
  for (const step of [1, SIZE, SIZE * SIZE]) {
    const round = step * SIZE
    list = list.map((x, i) => {
      const line = i - i % round, at = i - line
      return .5 * x + .25 * (list[line + (at + step) % round] + list[line + (at + round - step) % round])
    })
  }
  const loud = Math.sqrt(list.reduce((sum, x) => sum + x * x, 0) / list.length)
  // 要顺着它勾线，一个字节的深浅太粗，线上会有台阶。
  grain = new Data3DTexture(Uint16Array.from(list, x => DataUtils.toHalfFloat(x / loud)), SIZE, SIZE, SIZE)
  grain.format = RedFormat
  grain.type = HalfFloatType
  grain.wrapS = grain.wrapT = grain.wrapR = RepeatWrapping
  grain.magFilter = LinearFilter
  grain.minFilter = LinearMipmapLinearFilter
  grain.generateMipmaps = true
  grain.needsUpdate = true
  return grain
}

const given = /* glsl */ `
  #define HAIR_STRANDS
  attribute vec4 strand, postEven, postOdd, lockAt;
  attribute float deep;
  varying vec4 strandEven, strandOdd, strandWay, tressAt;
  varying vec4 tressOn;
`
// 走向跟着骨头转。它在 strandTo 里，后面再把头发挪开、弄弯的，要照它重算 strandWay。
const turned = /* glsl */ `
  #include <skinnormal_vertex>
  vec3 strandTo = strand.xyz;
  #ifdef USE_SKINNING
    strandTo = (skinMatrix * vec4(strandTo,0.)).xyz;
  #endif
  strandEven = postEven; strandOdd = postOdd; tressAt = lockAt; tressOn = vec4(position, deep);
  strandWay = vec4((modelViewMatrix * vec4(strandTo,0.)).xyz, strand.w);
`
const drawn = /* glsl */ `
  uniform highp sampler3D grain;
  // 前后两根桩在哪、准不准。走向是镜头坐标里的，第四个数是走了几根桩远。
  varying vec4 strandEven, strandOdd, strandWay;
  // 在第几绺上、走了几成、横着在哪、那里多宽（tresses.mjs），没有分绺的全是 0。
  varying vec4 tressAt;
  // 模型上的位置，第四个数是藏得多深（fluff.mjs）。
  varying vec4 tressOn;

  // 查噪点，平均是 0，起伏大约是 1。格子和格子之间磨圆，照它勾出来的线才顺。
  float grained(vec3 p) {
    p = p*${SIZE.toFixed(1)} + .5;
    vec3 cell = floor(p), f = p - cell;
    return texture(grain, (cell + f*f*(3. - 2.*f) - .5)/${SIZE.toFixed(1)}).r;
  }
  // 粗细是 wide 的一笔，照前后两根桩各有多深（前两个数），各占几成（后两个数）。seed 换一个数，就是另一副深浅。
  vec4 posted(float wide, float seed) {
    float scale = 1. / (${(.62 * SIZE).toFixed(2)} * wide), far = 1.5708 * strandWay.w;
    return vec4(grained(strandEven.xyz*scale + seed), grained(strandOdd.xyz*scale + seed), abs(vec2(cos(far), sin(far))));
  }
  float combed(float wide, float seed) {
    vec4 k = posted(wide, seed);
    // 一根淡下去，另一根接上来。换桩的那几块三角面上，换的那一根要淡干净，不然会横着冒出几道细纹。
    vec2 share = max(vec2(0.), k.zw - .16);
    return dot(k.xy * vec2(strandEven.w, strandOdd.w), share) / length(share);
  }
  // 这一处的发丝有多深：一大笔、一笔、一笔里头的一缕。
  vec3 combedHere() { return vec3(combed(.17,.37), combed(.10,.06), combed(.05,.63)); }

  // 勾一条线。off 是离线的正中几个像素，slope 是往画面的哪边离得更远，px 是一个像素在模型上多长。thick 是线多粗，soft 是影子多宽，都是模型的单位。
  // here 从 0 到 1，越小越细，两头就收尖了。返回线有多深，影子有多深。
  vec2 inked(float off, vec2 slope, float px, float thick, float soft, float here) {
    // 细到不足一个像素就淡下去，不再变细。
    float wide = .5*thick*here/px, line = (1. - smoothstep(max(.5,wide) - .5, max(.5,wide) + .7, abs(off))) * min(1., 2.*wide);
    // 影子落在右下，背着左上方的光，贴着线最深，慢慢淡开。
    float side = dot(normalize(slope + 1e-6), vec2(.94,-.34)), down = off*px*sign(side);
    return vec2(line, step(0.,down) * (1. - smoothstep(0.,soft,down)) * smoothstep(0.,.5,abs(side)) * here);
  }
  // 顺着噪点的等高线勾，n 过 0 的地方就是一条。least 是最平缓的地方每一单位也该差多少，免得平的一片全涂黑。
  vec2 contour(float n, float least, float thick, float soft, float here) {
    vec2 slope = vec2(dFdx(n), dFdy(n)), way = normalize(slope + 1e-6);
    float px = max(1e-5, length(dFdx(tressOn.xyz)*way.x + dFdy(tressOn.xyz)*way.y));
    return inked(n / max(least*px, length(slope)), slope, px, thick, soft, here);
  }
  // 没有分绺的长头发上，一笔笔粗细是 wide，各有头尾：照前一根桩勾的几笔淡下去，照后一根桩勾的接上来。两根桩的深浅混在一起再勾，线会乱拐，像裂纹。
  vec2 strokes(float wide, float seed, float level, float thick, float soft) {
    vec4 k = posted(wide, seed);
    vec2 here = smoothstep(.30, .85, k.zw * smoothstep(.2, .7, vec2(strandEven.w, strandOdd.w)));
    return max(contour(k.x - level, .21/wide, thick, soft, here.x), contour(k.y - level, .21/wide, thick, soft, here.y));
  }
  float dicey(float n) { return fract(sin(n)*4375.8545); }
  // 分好绺的，每一绺里勾四笔：两笔从根上往下，两笔从梢上往上，长短、位置各不一样。
  vec2 within(vec4 at) {
    vec2 most = vec2(0.);
    for (int i = 0; i < 4; i++) {
      float n = floor(at.x + .5)*7.31 + float(i)*3.77, a = dicey(n), b = dicey(n + 1.7), c = dicey(n + 4.1);
      bool root = (i & 1) == 0;
      float from = root ? .02 + .10*c : .40 + .30*b, to = root ? .42 + .45*b : 1.02, t = (at.y - from)/(to - from);
      float across = mix(-.86, .86, (float(i) + .15 + .7*a)/4.) + .10*sin(4.*at.y + 6.28*c)*(1. - at.y), off = (at.z - across)*at.w;
      vec2 slope = vec2(dFdx(off), dFdy(off));
      float px = max(1e-5, length(slope));
      vec2 one = inked(off/px, slope, px, .0088 + .011*c, .05 + .06*b, smoothstep(0.,.30,t)*(1. - smoothstep(.45,1.,t)));
      most = max(most, one*vec2(.65 + .35*a, .8));
    }
    return most;
  }
  // 给头发上墨。ink 是照着光算好的颜色，hair 是 combedHere() 查到的。
  vec3 strandInk(vec3 ink, vec3 hair) {
    vec2 line = vec2(0.);
    if (tressAt.x > .5) {
      line = within(tressAt);
      // 一绺的边上也是一条，两头收尖。
      float off = (1. - abs(tressAt.z))*tressAt.w, here = smoothstep(.02,.25,tressAt.y)*(1. - smoothstep(.75,.98,tressAt.y));
      line.x = max(line.x, .9*here*(1. - smoothstep(.004, .004 + .014*here + fwidth(off), off)));
      // 梢上浅一点，往紫里带。
      ink = mix(ink, ink*vec3(1.42,1.22,1.20) + vec3(.006,.003,.012), .55*smoothstep(.55,1.,tressAt.y));
    } else line = max(strokes(.20,.37,.15,.027,.16), vec2(.7,.6)*strokes(.11,.06,.75,.016,.08));
    ink *= 1. + .05*hair.x;
    ink *= 1. - .27*vec3(1.,1.,.8)*line.y;
    ink *= 1. - .57*vec3(1.,1.,.8)*line.x;
    // 压在别的头发底下的，越往里越深，里外几层才分得开。
    return ink * (1. - vec3(.52,.52,.40)*smoothstep(.10,.95,tressOn.w));
  }

  // 头发的反光横在发丝上。做法照 Scheuermann《Practical Real-Time Hair Rendering and Shading》（ATI，2004）：
  // 表面一层窄而亮，透进去的一层宽、带着发色，两层顺着发丝错开一点，一笔笔又各错开一点。
  // https://web.engr.oregonstate.edu/~mjb/cs557/Projects/Papers/HairRendering.pdf
  float strandShine(vec3 way, vec3 middle, float power) {
    float along = dot(way, middle);
    return smoothstep(-1., 0., along) * pow(max(0., 1. - along*along), .5*power);
  }
  // 表面那一层只留最亮的几笔，边上收得快，看着是画上去的，不是一整条带子。
  float strandGleam(vec3 way, vec3 middle) { return smoothstep(.40, .95, strandShine(way, middle, 26.)); }
  // 贴着头的那一层。at 是模型上的位置，lift 是发丝往外竖起来多少。呆毛和翘出去的发梢不算。
  float strandClose(vec3 at, float lift) { return (1. - smoothstep(1.36, 1.46, length(at - vec3(0.,1.38,.32)))) * (1. - smoothstep(.55, .80, abs(lift))); }
  // 一笔笔各往外竖起来多少，反光照它错开，连不成一整条带子。
  float strandTilt(vec3 hair) { return dot(hair, vec3(.35,.65,.55)); }
`

/** 把发丝接进一块头发的着色器。网格要先过一遍 comb.mjs 的 comb()。噪点挂在材质上，收摊时跟着材质一起回收，再打开还能接着用。 */
export function thread(shader, material) {
  material.grain = noise()
  shader.uniforms.grain = { value: material.grain }
  shader.vertexShader = given + shader.vertexShader.replace('#include <skinnormal_vertex>', turned)
  shader.fragmentShader = drawn + shader.fragmentShader
}
