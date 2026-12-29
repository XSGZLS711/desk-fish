// 画她的头发，桌面挂件和灯塔画室用同一份。照立绘的画法来：远看是一大绺一大绺，上头只勾几条线，线的两头收尖，背着光的那一边落一小片影子，反光也断成一笔一笔。
// 一根根发丝都画出来，和她画出来的脸就不是一支笔了。一条线也不勾，又是光滑的一整块，像塑料片。
// 走向和桩子由 comb.mjs 量好，这里拿桩子的位置去查一小块噪点。同一根发丝查到的是同一处，从发根到发梢一个深浅，一绺怎么弯它就怎么弯。
// 噪点带着一层层缩小的样子，头发在画面上小了，细的自己淡下去，不会闪。
import { Data3DTexture, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, RGBAFormat } from '../spike3d/vendor/three.module.js'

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

// 分好的每一绺上勾四笔，一笔是三个两位数，依次管横着在哪、多长、多粗。照绺号排，一行两绺：刘海十四绺，左鬓十三绺，右鬓十三绺。
// 写死成表，不在着色器里现掷：同一个式子换一块显卡，算出来就不一样，线会挪地方。
const PENS = `
  263484 396145 594073 391246   538473 137254 736925 875353
  388544 289803 837947 539422   051917 424460 744014 149257
  715436 955768 328874 835362   246774 707842 766019 489030
  168216 660524 883337 970555   106662 080002 423890 447925
  160892 392716 509595 584185   535488 700281 111277 248502
  394532 911925 113929 522483   429989 544626 836259 400541
  538892 994842 744145 086089   511876 963852 128821 116348
  039858 455216 756079 596573   967329 334976 038297 133367
  402817 628565 916488 812515   380687 742781 305025 653580
  728753 210386 173088 966757   711378 207632 891096 515627
  357151 818462 399703 878972   640730 560025 021197 769641
  215048 922057 571446 945537   749333 835398 871059 637280
  877198 044821 110147 572840   699086 649174 856654 729581
  547640 214007 339981 880917   083669 297023 611994 361983
  697626 421384 886016 564044   826330 975982 008885 429448
  530566 007079 682679 273674   896983 344174 279412 080258
  555145 484187 678982 633175   555607 547698 075849 884389
  579502 476841 480256 200849   353239 256438 817528 601437
  813195 631199 672309 849860   043106 523552 702158 500697
  773403 624365 064657 227447   547548 139963 549965 036998
`.match(/\d\d/g).map(x => x / 100)
const LOCKS = PENS.length / 12
// 头顶上只有几条分界勾得重：从分缝往两边弯下来，把两鬓和刘海分开的那两道。按绺号记，左边的边、右边的边各有多重。
// 别的分界和里头的线在头顶上都只留淡淡一点，线一多，圆的头顶看着就是一排竖条。
const FAINT = .22, PARTED = { 1: [FAINT, 1], 2: [2, FAINT], 12: [FAINT, 2.4], 13: [1, FAINT] }
let table
function pens() {
  if (table) return table
  // 一绺占一行，一行四格。前三格每格是四笔的同一个数，末一格是两条边在头顶上各有多重。
  table = new DataTexture(Float32Array.from({ length: 16 * LOCKS }, (_, i) => {
    const lock = i >> 4, k = i % 16
    return k < 12 ? PENS[12 * lock + 3 * (k % 4) + (k >> 2)] : (PARTED[lock + 1] ?? [FAINT, FAINT])[k - 12] ?? 0
  }), 4, LOCKS, RGBAFormat, FloatType)
  table.needsUpdate = true
  return table
}

const given = /* glsl */ `
  #define HAIR_STRANDS
  attribute vec4 strand, postEven, postOdd, lockAt;
  attribute float deep;
  uniform highp sampler2D pens;
  varying vec4 strandEven, strandOdd, strandWay, tressAt;
  varying vec4 tressOn;
  varying vec4 penAt, penOn, penFat, penSoft, penLoud;
  varying vec2 penRim;
  // 这一绺的四笔各在横着的哪里、走了几成、多粗（的一半）、影子多宽（的倒数）、多重。第一、三笔从根上往下，第二、四笔从梢上往上。
  void ruled(vec4 at) {
    penAt = penOn = penFat = penSoft = penLoud = vec4(0.);
    penRim = vec2(0.);
    if (at.x < .5) return;
    int lock = (int(at.x + .5) - 1) % ${LOCKS};
    vec4 a = texelFetch(pens, ivec2(0,lock), 0), b = texelFetch(pens, ivec2(1,lock), 0), c = texelFetch(pens, ivec2(2,lock), 0), root = vec4(1.,0.,1.,0.);
    vec4 from = mix(.40 + .30*b, .02 + .10*c, root), to = mix(vec4(1.02), .42 + .45*b, root);
    penAt = mix(vec4(-.86), vec4(.86), (vec4(.15,1.15,2.15,3.15) + .7*a)/4.) + .10*sin(4.*at.y + 6.28*c)*(1. - at.y);
    penOn = (at.y - from)/(to - from);
    // 窄的一绺里头不勾，不然密密地挤成一条条棱。
    penFat = .0044 + .0055*c; penSoft = 1./(.05 + .06*b); penLoud = (.65 + .35*a) * smoothstep(.06,.18,at.w);
    penRim = texelFetch(pens, ivec2(3,lock), 0).xy;
  }
`
// 走向跟着骨头转。它在 strandTo 里，后面再把头发挪开、弄弯的，要照它重算 strandWay。
const turned = /* glsl */ `
  #include <skinnormal_vertex>
  vec3 strandTo = strand.xyz;
  #ifdef USE_SKINNING
    strandTo = (skinMatrix * vec4(strandTo,0.)).xyz;
  #endif
  strandEven = postEven; strandOdd = postOdd; tressAt = lockAt; tressOn = vec4(position, deep); ruled(lockAt);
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
  // 这一绺的四笔，见上面的 ruled。
  varying vec4 penAt, penOn, penFat, penSoft, penLoud;
  varying vec2 penRim;

  // 查噪点，平均是 0，起伏大约是 1。格子和格子之间磨圆，照它勾出来的线才顺。
  float grained(vec3 p) {
    p = p*${SIZE.toFixed(1)} + .5;
    vec3 cell = floor(p), f = p - cell;
    return texture(grain, (cell + f*f*(3. - 2.*f) - .5)/${SIZE.toFixed(1)}).r;
  }
  // 站在一根桩上，粗细是 wide 的一笔有多深。seed 换一个数，就是另一副深浅。
  float posted(vec3 post, float wide, float seed) { return grained(post/(${(.62 * SIZE).toFixed(2)}*wide) + seed); }
  // 一大笔、一笔、一笔里头的一缕。
  vec3 combed(vec3 post) { return vec3(posted(post,.17,.37), posted(post,.10,.06), posted(post,.05,.63)); }
  // 离前后两根桩各有多近。
  vec2 nearing() { float far = 1.5708 * strandWay.w; return abs(vec2(cos(far), sin(far))); }
  // 这一处的发丝有多深。
  vec3 combedHere() {
    vec3 even = combed(strandEven.xyz);
    // 分好绺的只有一根桩。
    if (tressAt.x > .5) return even;
    // 一根淡下去，另一根接上来。换桩的那几块三角面上，换的那一根要淡干净，不然会横着冒出几道细纹。
    vec2 share = max(vec2(0.), nearing() - .16);
    share *= vec2(strandEven.w, strandOdd.w) / length(share);
    return share.x*even + share.y*combed(strandOdd.xyz);
  }

  vec4 eased(vec4 t) { t = clamp(t, 0., 1.); return t*t*(3. - 2.*t); }
  // 一次勾四条。off 是离线的正中多远，dots 是每一单位有几个像素，side 是往画面的右下偏了几成。fat 是线有多粗（的一半），soft 是影子有多宽（的倒数）。
  // here 从 0 到 1，越小越细，两头就收尖了。返回四条线各有多深，dusk 是影子各有多深。
  vec4 inked(vec4 off, vec4 dots, vec4 side, vec4 fat, vec4 soft, vec4 here, out vec4 dusk) {
    // 影子落在右下，背着左上方的光，贴着线最深，慢慢淡开。
    vec4 down = off*sign(side);
    dusk = step(0., down) * (1. - eased(down*soft)) * eased(2.*abs(side)) * here;
    // 细到不足一个像素就淡下去，不再变细。
    vec4 wide = fat*here*dots, core = max(vec4(.5), wide);
    return (1. - eased((abs(off)*dots - core + .5)/1.2)) * min(vec4(1.), 2.*wide);
  }
  float most(vec4 x) { return max(max(x.x, x.y), max(x.z, x.w)); }
  // 没有分绺的长头发，顺着噪点的等高线勾，深浅正好是某个数的地方就是一条。粗的、细的各一种，各照前后两根桩勾一遍，一根淡下去，另一根接上来。
  // 两根桩的深浅混在一起再勾，线会乱拐，像裂纹。
  vec2 strokes() {
    vec3 even = strandEven.xyz, odd = strandOdd.xyz;
    vec4 n = vec4(posted(even,.20,.37), posted(odd,.20,.37), posted(even,.11,.06), posted(odd,.11,.06)) - vec4(.15,.15,.75,.75);
    vec2 here = smoothstep(.30, .85, nearing() * smoothstep(.2, .7, vec2(strandEven.w, strandOdd.w)));
    // 深浅往画面的哪边变，变得多快。顺着那边，每一单位有几个像素。
    vec4 x = dFdx(n), y = dFdy(n), slow = inversesqrt(x*x + y*y + 1e-12), dusk;
    vec3 right = dFdx(tressOn.xyz), up = dFdy(tressOn.xyz);
    x *= slow; y *= slow;
    vec4 dots = inversesqrt(max(vec4(1e-10), dot(right,right)*x*x + 2.*dot(right,up)*x*y + dot(up,up)*y*y));
    // 最平缓的地方也当每一单位差这么多，免得平的一片全涂黑。
    vec4 off = n / max(.21/vec4(.20,.20,.11,.11), dots/slow);
    vec4 line = inked(off, dots, .94*x - .34*y, .5*vec4(.027,.027,.016,.016), 1./vec4(.16,.16,.08,.08), here.xyxy, dusk);
    return vec2(most(line*vec4(1.,1.,.7,.7)), most(dusk*vec4(1.,1.,.6,.6)));
  }
  // 分好绺的，每一绺里头四笔，两边的边上各一条。
  vec2 within() {
    // 一绺里的几笔差不多朝着一个方向，往画面的哪边偏、每一单位有几个像素，量一次就够。
    vec2 slope = vec2(dFdx(tressAt.z), dFdy(tressAt.z)) * tressAt.w;
    float dots = 1. / max(1e-5, length(slope));
    vec4 here = eased(penOn/.30) * (1. - eased((penOn - .45)/.55)), dusk;
    vec4 line = inked((tressAt.z - penAt)*tressAt.w, vec4(dots), vec4(dot(slope, vec2(.94,-.34))*dots), penFat, penSoft, here, dusk);
    float off = (1. - abs(tressAt.z))*tressAt.w, on = smoothstep(.02,.25,tressAt.y)*(1. - smoothstep(.75,.98,tressAt.y));
    // 头顶上淡，往下半截慢慢勾重。分缝那两道一路都重，压在底下的那一边（2）靠近分缝时露出一片叶子一样的影子。
    float low = smoothstep(.30,.72,tressAt.y), rim = tressAt.z < 0. ? penRim.x : penRim.y, leaf = max(0., rim - 1.)*smoothstep(.0,.06,tressAt.y)*(1. - smoothstep(.08,.40,tressAt.y));
    float edge = max(.9*on*mix(min(rim,1.),1.,low), .85*step(.02,leaf)) * (1. - smoothstep(.004 + .15*leaf, .004 + .014*on + .012*step(.9,rim)*(1. - low) + .17*leaf + abs(slope.x) + abs(slope.y), off));
    return vec2(max(edge, most(line*penLoud)*mix(.14,1.,low)), .8*most(dusk)*mix(.25,1.,low));
  }
  // 给头发上墨。ink 是照着光算好的颜色，hair 是 combedHere() 查到的。
  vec3 strandInk(vec3 ink, vec3 hair) {
    vec2 line;
    if (tressAt.x > .5) {
      line = within();
      // 梢上浅一点，往紫里带。刘海的梢挨着额头，映着肤色，照视频里浅得更多，薄薄的像透着光。
      float bangs = 1. - step(14.5,tressAt.x);
      ink = mix(ink, ink*vec3(1.42,1.22,1.20) + vec3(.006,.003,.012), .55*smoothstep(.55,1.,tressAt.y));
      ink = mix(ink, ink*vec3(1.40,1.34,1.18) + vec3(.026,.024,.030), bangs*smoothstep(.58,1.,tressAt.y));
    } else line = strokes();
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
  // 头顶正中那一小片亮，照视频画：几笔挨着，上下的边一笔一个长短，中间连成一块，往两旁越来越窄，断成一两点。
  // arc 是从头的正中看过来朝哪边，middle 是反光正对着哪边，up 是头顶朝哪边，hair 是 combedHere() 查到的。
  float strandPatch(vec3 arc, vec3 middle, vec3 up, vec3 hair) {
    vec3 side = normalize(cross(up, middle)), rise = cross(middle, side);
    float u = dot(arc, side), v = dot(arc, rise);
    float tall = .070*(1.15 - 3.9*abs(u) + .36*hair.y + .22*hair.z), field = min(tall, .095) - abs(v - .016*hair.y);
    return step(0., dot(arc, middle)) * smoothstep(-.5, .5, field/max(fwidth(field), 1e-5));
  }
  // 一笔笔各往外竖起来多少，反光照它错开，连不成一整条带子。
  float strandTilt(vec3 hair) { return dot(hair, vec3(.35,.65,.55)); }
`

/** 把发丝接进一块头发的着色器。网格要先过一遍 comb.mjs 的 comb()。噪点和表挂在材质上，收摊时跟着材质一起回收，再打开还能接着用。 */
export function thread(shader, material) {
  material.grain = noise()
  material.pens = pens()
  shader.uniforms.grain = { value: material.grain }
  shader.uniforms.pens = { value: material.pens }
  shader.vertexShader = given + shader.vertexShader.replace('#include <skinnormal_vertex>', turned)
  shader.fragmentShader = drawn + shader.fragmentShader
}
