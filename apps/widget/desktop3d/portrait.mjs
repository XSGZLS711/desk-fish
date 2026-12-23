// 坐姿工程的脸部坐标以鼻梁为中线，头顶到鞋底共 1402 个绘图单位。
// 在眼皮变形之后、骨骼旋转之前计算轮廓，让眼线、眼白和皮肤一起转动。
import { MeshBasicMaterial, DoubleSide } from '../spike3d/vendor/three.module.js'

const surface = /* glsl */ `
  uniform float warmth;
  uniform float reading;
  uniform float gaze;
  uniform float notice;
  uniform float startled;
  uniform float delight;
  uniform float yawn;
  uniform float intent;
  uniform float parted;
  uniform float rounded;
  uniform float laugh;
  varying float windowLight;
  varying vec3 portrait;
  varying vec3 original;
`
const shape = /* glsl */ `
  original = vec3(position.x * 200., 701. - position.y * 200., position.z * 200.);
  vec3 v = vec3(transformed.x * 200., 701. - transformed.y * 200., transformed.z * 200.);
  float u = abs(v.x);
  float orbit = smoothstep(405., 489., v.y) * (1. - smoothstep(565., 630., v.y)) * smoothstep(122., 202., v.z);
  // 眼尾放松。微笑时颧骨抬起，带动下眼睑。
  float soften = 25. * smoothstep(106., 165., u) - (2.6 + 1.5 * notice) * smoothstep(43., 80., u);
  // 低头时内眼角随视线微提，避免从上方看时眼尾远高过眼头。
  soften -= (1. - delight) * (2.7 + 3.2 * reading) * smoothstep(8., 40., u) * (1. - smoothstep(43., 93., u));
  float cheek = smoothstep(530., 577., v.y) * smoothstep(13., 76., u) * (1. - smoothstep(106., 155., u));
  v.y += orbit * (soften - (10. * warmth + 6. * laugh) * cheek + (.099 + .093 * notice + .1 * startled) * (v.y - 538.));
  float arch = 1. - smoothstep(2.,69.,abs(u - 89.));
  v.y -= orbit * delight * (18. * arch - 2.);
  v.x -= sign(v.x) * (.075 * (u - 86.) + 5. * smoothstep(125.,178.,u)) * smoothstep(8.,35.,u) * orbit;
  transformed.x = v.x / 200.;
  portrait = v;
  transformed.y = (701. - v.y) / 200.;
  // 用骨骼转过后的法线接住左上方窗光。相机改变时光仍固定在房间内。
  windowLight = dot(inverseTransformDirection(transformedNormal, viewMatrix), normalize(vec3(-3.15,6.95,6.54)));
`

const paint = /* glsl */ `
  float spot(vec2 p, vec2 size) {
    p /= size;
    return exp(-dot(p,p));
  }

  float oval(vec2 p, vec2 size) {
    float r = length(p / size);
    float aa = max(.022, .65 * fwidth(r));
    return 1. - smoothstep(1. - aa, 1. + aa, r);
  }

  vec3 complexion() {
    vec2 p = vec2(abs(portrait.x), portrait.y);
    vec3 skin = mix(vec3(1.,.923,.878), vec3(.984,.808,.776), smoothstep(64.,184.,p.x) * .75);
    float shade = (1. - smoothstep(457., 539.,p.y)) * .90 + smoothstep(613.,689.,p.y)*.59;
    skin = mix(skin,vec3(.914,.659,.658),shade);
    skin = mix(skin,vec3(.978,.536,.55),spot(p-vec2(94.,584. - 7. * delight),vec2(41. + 6. * laugh,17.)) * (.40 + .27 * warmth + .18 * laugh));
    skin = mix(skin,vec3(1.,.643,.565),spot(p-vec2(0.,575.),vec2(13.,7.)) * .26);
    skin = mix(skin,vec3(.939,.593,.533),spot(p-vec2(94.,510.),vec2(55.,15.)) * .28);
    skin = mix(skin,vec3(.861,.91,1.), reading * spot(p-vec2(0.,640.),vec2(90.,27.)) * .23);
    // 笑时仍保留手绘腮红，只在脸颊到下颌的弧面上过渡到暖暗色。
    float side = smoothstep(542.,590.,p.y) * smoothstep(12.,93.,p.x) + smoothstep(612.,658.,p.y);
    float soft = smoothstep(-.43,.81,windowLight);
    skin *= 1. + min(1.,side) * (soft - .68) * vec3(.069,.128,.105);
    // 将开口大小和嘴角弧度分开。小圆口有上下两段弧，笑时口角逐渐向两侧拉开。
    float width = mix(16.2 + warmth * 10.4 + 4. * laugh - 4. * intent, 11.7 + 4.4 * startled, rounded);
    float x = p.x / mix(width, 22., yawn);
    float arch = max(0.,1. - x*x);
    float bend = 4.5 + 3.6 * warmth - 12. * intent - 6.2 * parted;
    float lip = mix(609. - 6. * warmth + bend * arch, 612. - 12. * sqrt(arch), rounded);
    float edge = mix(lip, 612. - 18. * sqrt(arch), yawn);
    float gap = mix((24. * parted + 5. * laugh + 9. * startled * rounded) * mix(arch, sqrt(arch), rounded), 42. * sqrt(arch), yawn);
    float toLine = max(edge - p.y, p.y - edge - gap);
    float aa = max(.6,.56 * fwidth(p.y));
    float fill = (1. - smoothstep(1.21-aa,1.6+aa,toLine)) * (1. - smoothstep(.91,1.09,x));
    vec3 lips = mix(vec3(.451,.12,.19),vec3(.791,.253,.32),smoothstep(1.,12.,p.y - edge));
    float tongue = smoothstep(.53,.75,(p.y - edge) / max(1.,gap) - .49 * x*x);
    lips = mix(lips,vec3(1.,.55,.54),tongue * smoothstep(7.,16.,gap));
    // 哈欠时口腔上方有一层暖暗部，舌尖在下半部轻轻抬起来。
    vec3 mouth = mix(vec3(.576,.218,.255), vec3(.872,.362,.357), smoothstep(600.,623.,p.y));
    mouth = mix(mouth, vec3(1.,.621,.573), smoothstep(614.,619.,p.y - 7.*x*x));
    lips = mix(lips,mouth,yawn);
    skin = mix(skin,lips,fill);
    skin += vec3(.0,.051,.048) * spot(p-vec2(0.,617.3),vec2(8.,1.85));
    return skin;
  }

  vec3 eye() {
    // 左右虹膜独立定位，反光共享左上方的窗光。瞳孔保持深色，下面留一弯天蓝。
    vec2 p = original.xy - vec2(sign(original.x) * (85.8 - 3.2 * reading) + gaze, 543.6 + 6.9 * reading - 2.5 * notice);
    // 吓一跳时瞳仁缩小一圈，露出更多眼白，和漫画里一样。
    p /= 1. - .24 * startled;
    vec2 uv = p / vec2(39.6,37.5);
    float radius = length(uv);
    float y = uv.y + .13 * uv.x * uv.x;
    vec3 white = mix(vec3(.776,.674,.724),vec3(1.,.971,.948),smoothstep(508.,548.,portrait.y));
    vec3 iris = mix(vec3(.132,.105,.249),vec3(.261,.278,.608),smoothstep(-.48,.21,y));
    iris = mix(iris,vec3(.237,.449,.75),smoothstep(.025,.78,y));
    iris = mix(iris,vec3(.515,.804,.996),.83 * spot(uv-vec2(-.04,.628),vec2(.59,.198)));
    iris += vec3(.208,.155,.257) * spot(uv-vec2(.65,.025),vec2(.2,.33));
    iris = mix(iris,vec3(.152,.111,.235),.9 * smoothstep(.832,.978,radius));
    iris = mix(iris,vec3(.102,.083,.202),oval(p-vec2(0.,-.6),vec2(16.,16.7)));
    iris += vec3(.113,.091,.217) * spot(p-vec2(-1.,8.),vec2(11.,10.));
    float arc = spot(uv-vec2(-.04,.69),vec2(.39,.16)) * smoothstep(.56,.74,radius);
    iris += vec3(.181,.127,.074) * arc;
    iris += vec3(.2,.13,.193) * spot(uv-vec2(-.63,.11),vec2(.19,.18));
    iris += vec3(.235,.214,.18) * spot(p-vec2(-14.,-10.),vec2(12.,9.));
    iris = mix(iris,vec3(1.,.992,.967),oval(p-vec2(-13.,-9.),vec2(7.6,6.7))*.98);
    iris = mix(iris,vec3(.849,.968,1.),oval(p-vec2(19.,14.),vec2(3.9,3.4))*.91);
    iris = mix(iris,vec3(.95,.92,1.),oval(p-vec2(-22.,-3.),vec2(1.8,2.2))*.78);
    iris += vec3(.101,.078,.107) * spot(uv-vec2(.52,-.16),vec2(.21,.055));
    return mix(white,iris,oval(uv,vec2(1.)));
  }
`

const inks = {
  face: 'complexion()',
  iris: 'eye()',
  lash: 'mix(vec3(.147,.098,.149),vec3(.279,.151,.178),smoothstep(104.,170.,abs(portrait.x)))',
  crease: 'vec3(.798,.422,.422)',
  lashGlow: 'vec3(.394,.267,.428)',
  blush: 'vec3(.95,.584,.548)',
  dot: 'vec3(1.,.98,.936)',
}

function ink(name) {
  if (/^3[67]__/.test(name)) return 'iris'
  if (/^09__|^上眼睑|^下眼睑.*001$/.test(name)) return 'face'
  if (/^睫|^外眼角/.test(name)) return 'lash'
  if (/^眼线反光|^眼尾高光/.test(name)) return 'lashGlow'
  if (/^眼睑|^下眼睑/.test(name)) return 'crease'
  if (/^面颊_·_细纹/.test(name)) return 'blush'
  if (/^鼻尖|^面颊_·_星点/.test(name)) return 'dot'
}

export function paintPortrait(root) {
  const warmth = { value: 0 }, reading = { value: 0 }, gaze = { value: 0 }
  const notice = { value: 0 }, startled = { value: 0 }, delight = { value: 0 }, yawn = { value: 0 }
  const intent = { value: 0 }, parted = { value: 0 }, rounded = { value: 0 }, laugh = { value: 0 }
  const materials = new Map()
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return
    if (/^嘴角|^下唇/.test(mesh.name)) {
      mesh.visible = false
      return
    }
    const key = ink(mesh.name)
    if (!key) return
    if (!materials.has(key)) {
      const material = new MeshBasicMaterial({ side: DoubleSide })
      material.customProgramCacheKey = () => 'portrait-' + key
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, { warmth, reading, gaze, notice, startled, delight, yawn, intent, parted, rounded, laugh })
        shader.vertexShader = surface + shader.vertexShader.replace('#include <skinning_vertex>', shape + '\n#include <skinning_vertex>')
        shader.fragmentShader = surface + paint + shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 pigment = ${inks[key]};
          outgoingLight = pow((pigment + .055) / 1.055, vec3(2.4));
          #include <opaque_fragment>
        `)
      }
      materials.set(key, material)
    }
    mesh.material = materials.get(key)
  })
  return pose => {
    warmth.value = pose.smile
    reading.value = pose.down
    gaze.value = pose.gaze
    notice.value = pose.notice
    startled.value = pose.start ?? 0
    rounded.value = pose.round
    parted.value = pose.parted
    laugh.value = pose.laugh
    intent.value = (pose.intent ?? 0) * (1 - (pose.travel?.bodies ?? 0))
    delight.value = pose.delight
    yawn.value = pose.bed?.yawn ?? 0
  }
}
