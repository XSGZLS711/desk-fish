// 桌面上的她只有巴掌大，脸上的变化要画得比屋里那张脸大。portrait.mjs 由灯塔画室锁定，
// 这里接着它往下画：眉毛，能张大的嘴，能往四面看的眼珠，左右能分开合的眼皮。
// 单位和 portrait.mjs 一样：x 从鼻梁起，y 从头顶往下，200 个单位是模型里的 1。挂件上 5 个单位约合 1 个像素。
import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector2, Vector3, Vector4,
} from '../spike3d/vendor/three.module.js'
import { eyelidClosure } from './motion.mjs'

const { max, min, hypot } = Math
const mix = (a, b, k) => a + (b - a) * k
const clamp = (x, a, b) => min(b, max(a, x))

// 脸上另外加的量，平时全为零。
export const plain = Object.freeze({
  browL: 0, browR: 0, // 眉毛抬多高，正数往上
  knitL: 0, knitR: 0, // 正数眉头往下压，负数眉头往上提
  lidL: 0, lidR: 0, // 眼皮再合上多少，负数睁大
  lookX: 0, lookY: 0, // 眼珠往画面右边、往下偏多少
  pupil: 0, shine: 0, flush: 0, // 瞳孔放大、眼里的光变亮、脸红
  wide: 0, lift: 0, open: 0, round: 0, cat: 0, wave: 0, skew: 0, side: 0, // 嘴
})

// 闭着是一条线，张开是两条线夹着的一块，小圆口是一个椭圆。x 从左嘴角 -1 到右嘴角 1，往下为正。
const lips = /* glsl */ `
  uniform vec4 lipSize; // 半宽、嘴角翘多高、张开多高、多圆
  uniform vec4 lipShape; // 猫嘴、波浪、歪、往旁边偏
  uniform vec2 lipMore; // 往下移、露出上牙
  uniform float flush;

  float lipTop(float x) {
    float line = lipSize.y * (.38 - x * x) + lipShape.x * (sqrt(abs(sin(3.14159 * x)) + .004) - .56);
    return line + lipShape.y * sin(7.2 * x) - lipShape.z * x;
  }
  float lipLow(float x) { return lipTop(x) + lipSize.z * pow(max(0., 1. - x * x), .62); }
  vec3 mouthOn(vec3 skin) {
    vec2 q = vec2(portrait.x - lipShape.w, portrait.y - 610. - lipMore.x);
    if (abs(q.x) > 64. || abs(q.y) > 64. || portrait.z < 200.) return skin;
    float w = lipSize.x, x = clamp(q.x / w, -1., 1.), top = lipTop(x), low = lipLow(x), aa = max(.7, .6 * fwidth(portrait.y));
    // 离嘴唇多远，嘴里面是负数。线斜着走时按斜率折算，猫嘴和笑脸的粗细才一样。
    float a = max(-1., x - .03), b = min(1., x + .03), run = w * (b - a);
    float over = (top - q.y) / sqrt(1. + pow((lipTop(b) - lipTop(a)) / run, 2.));
    float under = (q.y - low) / sqrt(1. + pow((lipLow(b) - lipLow(a)) / run, 2.));
    float past = max(0., abs(q.x) - w), d = max(over, under);
    d = past > 0. ? length(vec2(past, max(0., d))) : d;
    vec2 r = vec2(w, max(2., .5 * lipSize.z));
    float k = length(q / r), ring = k < .001 ? -min(r.x, r.y) : k * (k - 1.) / length(q / (r * r));
    d = mix(d, ring, lipSize.w);
    top = mix(top, -r.y * sqrt(max(0., 1. - x * x)), lipSize.w);
    low = mix(low, r.y * sqrt(max(0., 1. - x * x)), lipSize.w);
    float gap = low - top;
    vec3 cave = mix(vec3(.482, .118, .18), vec3(.72, .235, .29), (q.y - top) / max(1., gap));
    // 舌头从下面拱起来一块，上牙只露窄窄一条。
    float hump = lipLow(0.) * (1. - lipSize.w) + r.y * lipSize.w - lipSize.z * .46 * max(0., 1. - pow(q.x / (.74 * w), 2.));
    vec3 tongue = mix(vec3(1., .56, .55), vec3(.94, .43, .45), smoothstep(0., .5 * lipSize.z, q.y - hump));
    cave = mix(cave, tongue, smoothstep(-aa, aa, q.y - hump) * smoothstep(9., 17., lipSize.z));
    float bite = top + min(8., .2 * lipSize.z);
    cave = mix(cave, vec3(1., .975, .955), lipMore.y * smoothstep(aa, -aa, q.y - bite) * smoothstep(12., 20., lipSize.z) * smoothstep(.93, .85, abs(x)));
    skin = mix(skin, cave, smoothstep(aa, -aa, d) * smoothstep(1., 4., lipSize.z));
    float ink = 1. - smoothstep(2.05 - aa, 2.05 + aa, abs(d));
    skin = mix(skin, mix(vec3(.45, .125, .19), vec3(.64, .21, .27), smoothstep(8., 24., lipSize.z) * smoothstep(top, low, q.y)), ink);
    return skin + vec3(.0, .051, .048) * spot(q - vec2(0., low + 8.), vec2(8., 1.85)) * smoothstep(0., 3., d);
  }
`

function swap(text, from, to) {
  if (!text.includes(from)) throw new Error('portrait.mjs 改过了，接不上：' + from)
  return text.replace(from, to)
}

// 眉毛是贴着额头的两小片，照原画透过刘海看得见。往镜头这边挪一点再比远近，挡得住头发，挡不住举到脸前的手。
const browVertex = /* glsl */ `
  varying vec2 at;
  void main() {
    at = vec2(position.x * 200., 701. - position.y * 200.);
    vec4 seen = modelViewMatrix * vec4(position, 1.), near = projectionMatrix * (seen + vec4(0., 0., .34, 0.));
    gl_Position = projectionMatrix * seen;
    gl_Position.z = near.z / near.w * gl_Position.w;
  }
`
const browFragment = /* glsl */ `
  uniform vec4 brows; // 左右各抬多高，眉头各压多低。左右都是她自己的左右
  uniform float shown;
  varying vec2 at;
  void main() {
    float left = step(0., at.x), raise = mix(brows.y, brows.x, left), knit = mix(brows.w, brows.z, left);
    // u 从眉头到眉梢。压眉头时眉毛往中间挤，提眉头时弯得更弯。
    float x = abs(at.x) + 4. * max(0., knit), u = (x - 46.) / 78.;
    float line = 466. - raise - 13. * (1. - (u - .56) * (u - .56) * 3.2) + 7. * u + knit * (11. - 19. * u);
    float slope = (13. * 6.4 * (u - .56) + 7. - 19. * knit) / 78.;
    float d = (at.y - line) / sqrt(1. + slope * slope);
    float past = max(0., max(-u, u - 1.)) * 78.;
    float thick = mix(1.7, 5., smoothstep(0., .22, u) * smoothstep(1.06, .4, u));
    float far = length(vec2(past, d)), aa = max(.7, .62 * fwidth(at.y));
    float ink = 1. - smoothstep(thick - aa, thick + aa, far);
    // 头发上先垫一圈淡淡的肤色，像透过刘海看见额头，眉毛才跳得出来。
    float veil = .3 * (1. - smoothstep(thick, thick + 5., far));
    vec3 color = mix(vec3(.93, .72, .72), vec3(.125, .094, .24), ink);
    float alpha = max(ink * .94, veil) * shown;
    if (alpha < .004) discard;
    gl_FragColor = vec4(pow((color + .055) / 1.055, vec3(2.4)), alpha);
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
export function liven(root, bones) {
  const value = {
    lipSize: { value: new Vector4(24, 8, 0, 0) }, lipShape: { value: new Vector4() }, lipMore: { value: new Vector2() },
    flush: { value: 0 }, look: { value: new Vector2() }, pupil: { value: 1 }, shine: { value: 1 },
  }
  const brows = { value: new Vector4() }, shown = { value: 1 }
  let skin, iris, head
  const lids = []
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return
    if (/^09__/.test(mesh.name)) { skin = mesh.material; head = mesh }
    if (/^36__/.test(mesh.name)) iris = mesh.material
    if (mesh.morphTargetDictionary && '闭眼' in mesh.morphTargetDictionary) lids.push([mesh, mesh.name.includes('左')])
  })
  const extend = (material, key, edit) => {
    const before = material.onBeforeCompile
    material.customProgramCacheKey = () => 'face-' + key
    material.onBeforeCompile = shader => {
      before(shader)
      Object.assign(shader.uniforms, value)
      shader.fragmentShader = edit(shader.fragmentShader)
    }
  }
  extend(skin, 'skin', text => {
    text = swap(text, 'vec3 complexion() {', lips + '\n  vec3 complexion() {')
    text = swap(text, 'skin = mix(skin,lips,fill);', `skin = mix(skin, vec3(.985, .47, .5), flush * (.62 * spot(p - vec2(92., 581.), vec2(48., 21.)) + .2 * spot(p - vec2(0., 566.), vec2(60., 10.))));
    skin = mouthOn(skin);`)
    return swap(text, 'skin += vec3(.0,.051,.048) * spot(p-vec2(0.,617.3),vec2(8.,1.85));', '')
  })
  extend(iris, 'iris', text => {
    text = swap(text, '  vec3 eye() {', '  uniform vec2 look;\n  uniform float pupil;\n  uniform float shine;\n  vec3 eye() {')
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
  }))
  const bone = head.skeleton.bones.indexOf(bones?.Head ?? root.getObjectByName('Head'))
  patch.matrixAutoUpdate = false
  patch.matrix.copy(head.skeleton.boneInverses[bone]).multiply(head.bindMatrix)
  head.skeleton.bones[bone].add(patch)

  return p => {
    const f = p.face ? { ...plain, ...p.face } : plain
    const { smile = 0, laugh = 0, parted = 0, round = 0, start = 0, notice = 0, joy = 0, down = 0 } = p
    const intent = (p.intent ?? 0) * (1 - (p.travel?.bodies ?? 0)), yawn = p.bed?.yawn ?? 0
    const circle = clamp(max(round, yawn, f.round), 0, 1), gape = 25 * parted + 17 * laugh
    value.lipSize.value.set(
      max(6, mix(mix(22 + 10 * smile + 5 * laugh - 5 * intent, 12 + 5 * start, round), 21, yawn) + f.wide),
      (5 + 11 * smile - 17 * intent + f.lift) * (1 - .55 * clamp((gape + f.open) / 40, 0, 1)),
      clamp(mix(gape + 10 * start * round, 45, yawn) + f.open, 0, 46),
      circle)
    value.lipShape.value.set(f.cat, f.wave, f.skew, f.side)
    value.lipMore.value.set(5 * yawn - .34 * (gape + f.open) * (1 - circle), laugh)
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
