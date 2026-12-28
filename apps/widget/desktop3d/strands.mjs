// 画头发丝，桌面挂件和灯塔画室用同一份。走向和桩子由 comb.mjs 量好，这里拿桩子的位置去查一小块噪点。
// 同一根发丝查到的是同一处，从发根到发梢一个深浅，一绺怎么弯它就怎么弯。噪点带着一层层缩小的样子，头发在画面上小了，细的几根自己淡下去，不会闪。
// 头发外面还盖着一层薄发束，一片片分得开，是 wisps.mjs 长出来的，也在这里画。
import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from '../spike3d/vendor/three.module.js'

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
  grain = new Data3DTexture(Uint8Array.from(list, x => Math.min(255, Math.max(0, 127.5 + 40 * x / loud))), SIZE, SIZE, SIZE)
  grain.format = RedFormat
  grain.wrapS = grain.wrapT = grain.wrapR = RepeatWrapping
  grain.magFilter = LinearFilter
  grain.minFilter = LinearMipmapLinearFilter
  grain.generateMipmaps = true
  grain.needsUpdate = true
  return grain
}

const given = /* glsl */ `
  #define HAIR_STRANDS
  attribute vec4 strand, postEven, postOdd;
  attribute vec4 wisp;
  varying vec4 strandEven, strandOdd, strandWay;
  varying vec4 wispAt;
`
// 走向跟着骨头转。它在 strandTo 里，后面再把头发挪开、弄弯的，要照它重算 strandWay。
const turned = /* glsl */ `
  #include <skinnormal_vertex>
  vec3 strandTo = strand.xyz;
  #ifdef USE_SKINNING
    strandTo = (skinMatrix * vec4(strandTo,0.)).xyz;
  #endif
  strandEven = postEven; strandOdd = postOdd; wispAt = wisp;
  strandWay = vec4((modelViewMatrix * vec4(strandTo,0.)).xyz, strand.w);
`
// 被薄发束盖住的那一层往里收一点，薄薄的几片才不会半截埋在里头。
const sunk = /* glsl */ `
  #include <begin_vertex>
  transformed += .014 * min(0., wisp.x) * (1. - wisp.z) * normal;
`
// 薄发束一片叠一片，几乎贴在一起。每一片定一个前后，浅的在上，深的在下，挨着的才不会你中有我、断成鳞片。只改远近，画在哪里不变。
const stacked = /* glsl */ `
  #include <project_vertex>
  // 底下那一层边上没有往里收，远近上照样让开。
  if (wisp.x != 0.) {
    vec4 raised = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + (wisp.x > 0. ? .02*(wisp.y + .5) : -.014*wisp.z), 1.);
    gl_Position.z = raised.z / raised.w * gl_Position.w;
  }
`
const drawn = /* glsl */ `
  uniform highp sampler3D grain;
  // 前后两根桩在哪、准不准。走向是镜头坐标里的，第四个数是走了几根桩远。
  varying vec4 strandEven, strandOdd, strandWay;
  // 薄发束从根到梢走了几成（1 到 2），这一片深还是浅，从这边到那边（-1 到 1）。被盖住的那一层第一个数是 -1。
  varying vec4 wispAt;
  // 粗细是 wide 的发丝在这里有多深，平均是 0，起伏大约是 1。seed 换一个数，就是另一副深浅。
  float combed(float wide, float seed) {
    float scale = 1. / (${(.62 * SIZE).toFixed(2)} * wide), far = 1.5708 * strandWay.w;
    vec2 k = vec2(texture(grain, strandEven.xyz*scale + seed).r, texture(grain, strandOdd.xyz*scale + seed).r) * 2. - 1.;
    // 一根淡下去，另一根接上来。换桩的那几块三角面上，换的那一根要淡干净，不然会横着冒出几道细纹。
    vec2 share = max(vec2(0.), abs(vec2(cos(far), sin(far))) - .16);
    return 3.2 * dot(k * vec2(strandEven.w, strandOdd.w), share) / length(share);
  }
  // 这一处的发丝：一小绺、一根、更细的一根，各有多深。
  vec3 combedHere() { return vec3(combed(.07,.37), combed(.03,.06), combed(.015,.63)); }
  // 一根根深浅、冷暖都差一点，陷在缝里的几根最深。
  vec3 strandInk(vec3 ink, vec3 hair) {
    ink *= max(.2, 1. + dot(hair, vec3(.08,.19,.20))) * (1. - .45*smoothstep(.5, 1.8, -.7*hair.y - .6*hair.z));
    ink *= 1. + .05*vec3(1.,-.1,-.4)*(hair.x + .7*hair.y);
    // 薄发束一片片也有深浅，两边沉下去，露出来的那一层最暗，发缝就是这么来的。尖上不沉，不然尖是黑的。
    float grown = wispAt.x - 1., rim = smoothstep(.35, 1., abs(wispAt.z)) * smoothstep(0., .2, grown) * (1. - smoothstep(.6, 1., grown)) * (1. - .8*smoothstep(.45, 1.3, fwidth(wispAt.z)));
    // 压在别的头发底下的，越往里越深，里外几层才分得开。
    ink *= 1. - vec3(.50,.50,.38)*smoothstep(.10,.95,wispAt.w);
    return ink * (1. + .19*wispAt.y) * (1. - .37*rim*vec3(1.,1.,.8)) * (1. + .42*min(0., wispAt.x));
  }
  // 头发的反光横在发丝上。做法照 Scheuermann《Practical Real-Time Hair Rendering and Shading》（ATI，2004）：
  // 表面一层窄而亮，透进去的一层宽、带着发色，两层顺着发丝错开一点，一根根又各错开一点，亮的地方才毛茸茸的。
  // https://web.engr.oregonstate.edu/~mjb/cs557/Projects/Papers/HairRendering.pdf
  float strandShine(vec3 way, vec3 middle, float power) {
    float along = dot(way, middle);
    return smoothstep(-1., 0., along) * pow(max(0., 1. - along*along), .5*power);
  }
  // 贴着头的那一层。at 是模型上的位置，lift 是发丝往外竖起来多少。呆毛和翘出去的发梢不算。
  float strandClose(vec3 at, float lift) { return (1. - smoothstep(1.36, 1.46, length(at - vec3(0.,1.38,.32)))) * (1. - smoothstep(.55, .80, abs(lift))); }
  // 一根根各往外竖起来多少，反光照它错开，连不成一整条带子。
  float strandTilt(vec3 hair) { return dot(hair, vec3(.35,.65,.55)); }
  // 表面那一层多半挂在浅的几根上，深的几根暗一截。
  float strandCatch(float tilt) { return mix(1., smoothstep(-1.4, 1.2, tilt), .55); }
`

/** 把发丝接进一块头发的着色器。网格要先过一遍 comb.mjs 的 comb()。噪点挂在材质上，收摊时跟着材质一起回收，再打开还能接着用。 */
export function thread(shader, material) {
  material.grain = noise()
  shader.uniforms.grain = { value: material.grain }
  shader.vertexShader = given + shader.vertexShader.replace('#include <begin_vertex>', sunk).replace('#include <skinnormal_vertex>', turned).replace('#include <project_vertex>', stacked)
  shader.fragmentShader = drawn + shader.fragmentShader
}
