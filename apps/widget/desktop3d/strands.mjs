// 画头发丝，桌面挂件和灯塔画室用同一份。走向和桩子由 comb.mjs 量好，这里拿桩子的位置去查一小块噪点。
// 同一根发丝查到的是同一处，从发根到发梢一个深浅，一绺怎么弯它就怎么弯。噪点带着一层层缩小的样子，头发在画面上小了，细的几根自己淡下去，不会闪。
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
  varying vec4 strandEven, strandOdd, strandWay;
`
// 走向跟着骨头转。它在 strandTo 里，后面再把头发挪开、弄弯的，要照它重算 strandWay。
const turned = /* glsl */ `
  #include <skinnormal_vertex>
  vec3 strandTo = strand.xyz;
  #ifdef USE_SKINNING
    strandTo = (skinMatrix * vec4(strandTo,0.)).xyz;
  #endif
  strandEven = postEven; strandOdd = postOdd;
  strandWay = vec4((modelViewMatrix * vec4(strandTo,0.)).xyz, strand.w);
`
const drawn = /* glsl */ `
  uniform highp sampler3D grain;
  // 前后两根桩在哪、准不准。走向是镜头坐标里的，第四个数是走了几根桩远。
  varying vec4 strandEven, strandOdd, strandWay;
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
    ink *= (1. + .13*hair.y + .11*hair.z) * (1. - .32*smoothstep(.6, 1.9, -.8*hair.y - .6*hair.z));
    return ink * (1. + .042*vec3(1.,-.2,-.3)*(hair.x + hair.y));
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
  // 表面那一层只挂在一部分发丝上，浅的几根亮，深的几根不亮。
  float strandCatch(vec3 hair) { return smoothstep(-1.6, 1.8, dot(hair, vec3(.35,.80,.55))); }
`

/** 把发丝接进一块头发的着色器。网格要先过一遍 comb.mjs 的 comb()。噪点挂在材质上，收摊时跟着材质一起回收，再打开还能接着用。 */
export function thread(shader, material) {
  material.grain = noise()
  shader.uniforms.grain = { value: material.grain }
  shader.vertexShader = given + shader.vertexShader.replace('#include <skinnormal_vertex>', turned)
  shader.fragmentShader = drawn + shader.fragmentShader
}
