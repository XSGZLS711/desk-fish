// 桌面上的她只有巴掌大，脸上的变化要画得比屋里那张脸大。portrait.mjs 由灯塔画室锁定，
// 这里接着它往下画：眉毛，能张大的嘴，能往四面看的眼珠，左右能分开合的眼皮。
// 单位和 portrait.mjs 一样：x 从鼻梁起，y 从头顶往下，200 个单位是模型里的 1。挂件上 5 个单位约合 1 个像素。
import {
  BufferGeometry, CustomBlending, DoubleSide, Float32BufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  ShaderMaterial, SrcAlphaFactor, Vector2, Vector4, ZeroFactor,
} from '../spike3d/vendor/three.module.js'
import { driftMap, fringeMap, sculpt, underLid } from './facelight.mjs'
import { browLine, mouth, plain, swap, withMouth } from './features.mjs'
import { eyelidClosure } from './motion.mjs'
import { toSkin } from './paint.mjs'

const { max, min, hypot } = Math
const mix = (a, b, k) => a + (b - a) * k
const clamp = (x, a, b) => min(b, max(a, x))

// 刘海底下、两鬓和下巴收一点珊瑚色，脸颊添一点红，脸中间照旧干净。画室里的明暗跟着屋里的光走，由那边另算。
const shaded = /* glsl */ `
  outgoingLight = pow((pigment + .055) / 1.055, vec3(2.4));
  outgoingLight *= mix(vec3(1.), ${toSkin(255, 228, 216)}, smoothstep(.10, .55, luminance(outgoingLight)));
  vec2 at = vec2(abs(portrait.x), portrait.y);
  float bangs = (1. - smoothstep(486.,560.,at.y)) * (.80 + .20 * smoothstep(20.,140.,at.x));
  float hollow = min(1., .62 * bangs + .50 * smoothstep(622.,684.,at.y) + .42 * smoothstep(96.,176.,at.x));
  outgoingLight *= mix(vec3(1.), vec3(.88,.74,.735), .85 * hollow);
  outgoingLight *= mix(vec3(1.), vec3(1.,.83,.81), .42 * spot(at - vec2(98.,590.), vec2(60.,30.)));
`

// 眉毛是贴着额头的两小片，照原画透过刘海看得见。往镜头这边挪一点再比远近，挡得住头发，挡不住举到脸前的手。
// 从头顶往下看时额头整个藏在刘海后面，眉毛再透出来就像浮在头发上，慢慢隐去。
// 头转到一边时，远处那道眉毛前面的刘海越来越厚，只剩一两处透得出来，像头发上粘了黑点。所以整道一起隐去，还没隐去时跟着刘海的厚薄多挪一点，不会先碎掉。
const browVertex = /* glsl */ `
  varying vec2 at;
  varying float level;
  void main() {
    at = vec2(position.x * 200., 701. - position.y * 200.);
    vec4 seen = modelViewMatrix * vec4(position, 1.);
    mat3 turn = mat3(modelViewMatrix);
    // 两道眉毛各看各的：这道眉毛底下的额头正对着镜头是 1，侧着是 0。
    float unit = length(turn[2]), side = sign(position.x);
    vec3 eye = projectionMatrix[2][3] == 0. ? vec3(0., 0., 1.) : -normalize((modelViewMatrix * vec4(.425 * side, 1.23, 1.29, 1.)).xyz);
    float facing = dot(turn * vec3(.44 * side, -.10, .89), eye) / unit;
    float ahead = .34 + 1.3 * clamp(.46 - facing, 0., .12);
    float whole = smoothstep(.34, .44, facing);
    vec4 near = projectionMatrix * (seen + vec4(0., 0., ahead * unit, 0.));
    gl_Position = projectionMatrix * seen;
    gl_Position.z = near.z / near.w * gl_Position.w;
    level = whole * (1. - smoothstep(.5, .8, dot(turn[1], eye) / unit));
  }
`
const browFragment = /* glsl */ `
  uniform float shown;
  varying vec2 at;
  varying float level;
  ${browLine}
  void main() {
    vec2 brow = browAt(at, 466., 5.);
    float far = brow.x, thick = brow.y, aa = max(.7, .62 * fwidth(at.y));
    float ink = 1. - smoothstep(thick - aa, thick + aa, far);
    // 头发上先垫一圈淡淡的肤色，像透过刘海看见额头，眉毛才跳得出来。画室的镜头凑得很近时看得清，不用垫。
    float veil = .3 * (1. - smoothstep(thick, thick + 5., far)) * smoothstep(.45, 2.2, fwidth(at.y));
    float solid = .99 * ink, under = (1. - solid) * veil, alpha = solid + under, seen = shown * level;
    if (alpha * seen < .004) discard;
    vec3 color = (vec3(.125, .094, .24) * solid + vec3(.93, .72, .72) * under) / alpha;
    gl_FragColor = vec4(pow((color + .055) / 1.055, vec3(2.4)), alpha * seen);
    #include <colorspace_fragment>
  }
`

// 额头是一块微微鼓起的面，从正前方量过几十个点，和这条式子差不到两个单位。
const forehead = (x, y) => 278 - .0022 * (y - 430) ** 2 - .0029 * x * x

function browPatch(material) {
  const at = [], index = [], cols = 14, rows = 8
  for (const side of [1, -1]) {
    const first = at.length / 3
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const x = side * mix(22, 146, i / cols), y = mix(398, 506, j / rows)
      at.push(x / 200, (701 - y) / 200, (forehead(x, y) + 2) / 200)
      if (i < cols && j < rows) {
        const a = first + j * (cols + 1) + i, b = a + cols + 1
        index.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(at, 3))
  g.setIndex(index)
  const patch = new Mesh(g, material)
  patch.name = '眉毛'
  patch.frustumCulled = false
  patch.renderOrder = 2
  return patch
}

// 在 paintPortrait 之后、第一次绘制之前调用。返回的函数排在 pose 之后，每画一张调一次。
// lamp 是照到她脸上的灯在哪个方向，只有画室给，每帧自己改。给了它，脸上的影子照 facelight.mjs 来，颜色由画室照屋里的光来定。
// drift 是刘海挪开了多少，也由画室每帧填。
export function liven(root, bones, lamp, drift = lamp && driftMap()) {
  const value = {
    lipSize: { value: new Vector4(24, 8, 0, 0) }, lipShape: { value: new Vector4() }, lipMore: { value: new Vector2() },
    flush: { value: 0 }, look: { value: new Vector2() }, pupil: { value: 1 }, shine: { value: 1 },
  }
  const brows = { value: new Vector4() }, shown = { value: 1 }
  let skin, iris, head
  const lids = [], bangs = []
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return
    if (/^09__/.test(mesh.name)) { skin = mesh.material; head = mesh }
    if (/^(03|07|27)__/.test(mesh.name)) bangs.push(mesh)
    if (/^36__/.test(mesh.name)) iris = mesh.material
    if (mesh.morphTargetDictionary && '闭眼' in mesh.morphTargetDictionary) lids.push([mesh, mesh.name.includes('左')])
  })
  if (lamp) {
    // 挂在材质上，收起窗口时一起回收。
    skin.fringe = fringeMap(bangs)
    skin.drift = drift
    Object.assign(value, { lamp: { value: lamp }, fringe: { value: skin.fringe }, drift: { value: drift } })
  }
  const extend = (material, edit, more) => {
    const before = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    // 画室认得原来的名字，接在后面。
    material.customProgramCacheKey = () => key + '-live'
    material.onBeforeCompile = shader => {
      before(shader)
      Object.assign(shader.uniforms, value)
      shader.fragmentShader = edit(shader.fragmentShader)
      more?.(shader)
    }
  }
  if (lamp) extend(skin, withMouth, sculpt)
  else extend(skin, text => swap(withMouth(text), 'outgoingLight = pow((pigment + .055) / 1.055, vec3(2.4));', shaded))
  extend(iris, text => {
    text = swap(lamp ? underLid(text) : text, '  vec3 eye() {', '  uniform vec2 look;\n  uniform float pupil;\n  uniform float shine;\n  vec3 eye() {')
    text = swap(text, '+ gaze, 543.6 + 6.9 * reading - 2.5 * notice);', '+ gaze + look.x, 543.6 + 6.9 * reading - 2.5 * notice + look.y);')
    text = swap(text, 'oval(p-vec2(0.,-.6),vec2(16.,16.7))', 'oval(p-vec2(0.,-.6),vec2(16.,16.7) * pupil)')
    // 眼里的反光是窗户照进来的，眼珠转过去时它留在后面一点。
    text = swap(text, 'oval(p-vec2(-13.,-9.),vec2(7.6,6.7))', 'oval(p-vec2(-13.,-9.) + .3 * look,vec2(7.6,6.7) * shine)')
    text = swap(text, 'oval(p-vec2(19.,14.),vec2(3.9,3.4))', 'oval(p-vec2(19.,14.) + .3 * look,vec2(3.9,3.4) * (2. * shine - 1.))')
    return text
  })
  const patch = browPatch(new ShaderMaterial({
    uniforms: { brows, shown }, vertexShader: browVertex, fragmentShader: browFragment,
    transparent: true, depthWrite: false, side: DoubleSide,
    // 透明度里记着底下是她身上哪一样，画室后期要用，眉毛盖上去不改它。
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  }))
  const bone = head.skeleton.bones.indexOf(bones?.Head ?? root.getObjectByName('Head'))
  patch.matrixAutoUpdate = false
  patch.matrix.copy(head.skeleton.boneInverses[bone]).multiply(head.bindMatrix)
  head.skeleton.bones[bone].add(patch)

  return p => {
    const f = p.face ? { ...plain, ...p.face } : plain
    const { notice = 0, joy = 0, laugh = 0, start = 0, down = 0 } = p, intent = (p.intent ?? 0) * (1 - (p.travel?.bodies ?? 0))
    mouth(value, { ...p, intent, yawn: p.bed?.yawn }, f)
    value.flush.value = clamp(f.flush, 0, 1)
    // 几处同时要眼珠往一边偏时，瞳仁也不能钻到眼皮底下去。
    const gaze = p.gaze ?? 0, far = max(1, hypot((f.lookX + gaze) / 25, f.lookY / 13))
    value.look.value.set((f.lookX + gaze) / far - gaze, f.lookY / far)
    value.pupil.value = 1 + f.pupil
    value.shine.value = 1 + f.shine
    // 惊讶、开心时眉毛扬起来，用力想事情时眉头压下去。
    const raise = 13 * notice + 5 * joy + 4 * laugh + 7 * start - 3 * down - 6 * intent
    brows.value.set(raise + f.browL, raise + f.browR, .7 * intent + f.knitL, .7 * intent + f.knitR)
    shown.value = 1 - (p.bed?.brush ?? 0)
    const base = eyelidClosure(p)
    for (const [mesh, left] of lids) {
      const more = left ? f.lidL : f.lidR
      mesh.morphTargetInfluences[mesh.morphTargetDictionary['闭眼']] = more < 0 ? base + more * (1 - base) : base + (1 - base) * min(1, more)
    }
  }
}
