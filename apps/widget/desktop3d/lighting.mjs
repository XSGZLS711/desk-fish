// 保留主光投影和接触处的阴影。发束、布纹和鞋面使用模型局部坐标，随各自的部件运动。
import {
  BackSide, DepthTexture, DirectionalLight, DoubleSide, HemisphereLight,
  MeshBasicMaterial, PCFShadowMap, Vector2, Vector3, WebGLRenderTarget,
} from '../spike3d/vendor/three.module.js'
import { comb } from './comb.mjs'
import { fluff } from './fluff.mjs'
import { fin, palette, shoe, toSkin, tress } from './paint.mjs'
import { thread } from './strands.mjs'

// 头发。勾的线和反光顺着发丝走，见 strands.mjs。画室里的由屋里的灯照，见 prototypes/lighthouse/portrait/gloss.mjs。
// 桌面上的灯和镜头都不动，她一转头，亮的那一圈就在头发上挪。
const hair = /* glsl */ `
  vec3 hair = combedHere();
  shadow = max(shadow, insideOf(cloth, normal.z));
  vec3 color = tressDye(cloth, diffuseColor.rgb, tressAt);
  vec3 lamp = directionalLights[0].direction, middle = normalize(lamp + geometryViewDir), arc = normalize(-vViewPosition - headCenter), way = normalize(strandWay.xyz);
  // 明暗八成看整个头怎么鼓，两成看这一绺自己的，大片才是平的，像上了一层颜色。每一绺都亮暗分明，就像一根根塑料管。
  vec3 whole = normalize(mix(normal, normalize(arc*vec3(1.,.8,1.)), .6*smoothstep(-1.2,.8,cloth.y)));
  float light = mix(.53*tone + .30*smoothstep(-.30,.45,key) + .17*smoothstep(.45,.95,key), smoothstep(-.65,1.15,dot(whole,lamp)), .82);
  // 天蓝的那一截颜色淡，背着光、在影子里也不压得那么深，不然右边垂下来的还是一片深蓝。
  float pale = smoothstep(.09,.24,color.g);
  light = max(light, .42*pale);
  shadow *= 1. - .55*pale;
  // 头顶和刘海照一个圆球上大片的明暗：正对着镜头和灯的亮，往两边、往发带底下慢慢收暗。垂下来的还照原来的。
  float ball = smoothstep(.75,1.25,cloth.y);
  light = mix(light, .10 + .62*smoothstep(-.25,1.,dot(arc,middle)) + .12*light, ball);
  vec3 ink = strandInk(color * mix(vec3(.56,.57,.72), vec3(1.90,1.82,1.82), light) + vec3(.002,.003,.010), hair);
  // 越往发带底下越深。
  ink *= 1. - vec3(.40,.40,.28) * smoothstep(1.86,2.70,cloth.y) * (1. - smoothstep(2.77,3.,cloth.y));
  ink *= mix(.86,1.,smoothstep(.04,.60,abs(normal.z)));
  ink *= 1. - shadow * vec3(.42,.40,.24);
  // 头顶和刘海照整个头的弧找反光，一片片的才连得起来，只亮在正对着灯的那一处。垂下来的照自己的弯。
  float dome = smoothstep(.75,1.25,cloth.y) * strandClose(cloth, dot(way,arc)), tilt = strandTilt(hair);
  vec3 facing = normalize(mix(normal, arc, dome));
  way = normalize(way - dome*dot(way,arc)*arc);
  float lit = mix(1., smoothstep(.35,.95,dot(arc,middle)), dome) * smoothstep(-.05,.60,dot(normalize(mix(normal,arc,.5*dome)),lamp)) * smoothstep(0.,.45,normal.z);
  float over = strandGleam(normalize(way + (.17*tilt - .02)*facing), middle) * (1. - .8*shadow) * mix(.40,.12,dome);
  float below = .35*strandShine(normalize(way + .05*tilt*facing), middle, 8.) * (1. - .7*shadow);
  // 再亮也是头发自己的蓝，发白就像塑料。
  outgoingLight = ink + lit * (over*(.26*color + vec3(.025,.036,.066)) + below*(.20*color + vec3(.002,.004,.008)));
  // 头顶正中点一小片亮蓝。
  vec3 crown = normalize((viewMatrix * vec4(0.,1.,0.,0.)).xyz);
  outgoingLight = mix(outgoingLight, tressGlint, .95 * dome * (1. - .7*shadow) * strandPatch(arc, normalize(middle + .22*geometryViewDir - .13*crown), crown, hair));
`
const fins = 'outgoingLight = paintFin(plumeAt, tone, shadow);'

// 纹路按模型上的位置绘制，缩小后逐渐淡去，避免织纹在运动中闪烁。
const weave = /* glsl */ `
  vec2 uv = (cloth.xy + vec2(.69,-.42) * cloth.z) * vec2(135.,127.);
  vec2 thread = sin(uv) * (1. - smoothstep(vec2(1.25),vec2(3.1),fwidth(uv)));
  float yarn = .60 * thread.x + .40 * thread.y;
`

// 明暗 t 由主光的朝向、落下来的影子和相接处的遮挡一起定。离左上方的主光越远越暗，大片平布上才有深浅。
// 裙摆投在腿和袜子上的影子放轻，不然两条腿整个发乌。
const shade = ({ cast, under, touch, far }) => /* glsl */ `
  float under = 1. - smoothstep(-1.95, -1.45, cloth.y);
  float away = smoothstep(-.75, 1.55, dot(cloth.xy - vec2(-.35,.15), vec2(.50,-.866))) * (1. - .75 * under);
  float t = clamp(smoothstep(-.38, 1.12, key) - mix(${cast}, ${under}, under) * shadow - ${touch} * occlusion - ${far} * away, 0., 1.);
`

const fabric = /* glsl */ `
  ${weave}
  ${shade({ cast: '.50', under: '.24', touch: '.58', far: '.30' })}
  // 袜子在裙摆的影子里，别发灰。
  t = mix(t, max(t, .50 + .40 * t), under);
  // 发带顶着天光，低头时也别发灰。
  t = max(t, step(1.5, cloth.y) * (.58 + .34 * t));
  outgoingLight = diffuseColor.rgb * linenRamp(t) * (1. + .020*yarn);
  outgoingLight = underWhite(mix(outgoingLight, diffuseColor.rgb * (.92 + .08 * t), whaleOf(diffuseColor.rgb)));
`

// 短绒在掠射角处散射，阴影保留少量蓝紫色。深浅不一的绒簇比衣裙织纹更宽。
const plush = /* glsl */ `
  vec2 st = (cloth.xy + cloth.z * vec2(.29,-.58)) * 48.;
  st += vec2(sin(st.y*.42+st.x*.26),cos(st.x*.63-st.y*.23)) * 1.23;
  float comb = sin(st.x+st.y*.81) * cos(st.y*.82) * (1.-smoothstep(.8,2.8,length(fwidth(st))));
  float fluff = sin(14.*cloth.x+21.*cloth.y) * sin(17.*cloth.z-8.*cloth.y+6.*cloth.x);
  float velvet = pow(max(0.,1.-abs(normal.z)),1.65);
  vec3 dye = diffuseColor.rgb * (1. + .073*comb + .044*fluff);
  vec3 light = mix(vec3(.45,.395,.63), vec3(1.22,1.12,1.04),smoothstep(-.67,.94,key));
  outgoingLight = dye * light + velvet * mix(dye,vec3(1.,.88,.83),.56) * (.25+.19*tone);
  outgoingLight *= 1. - shadow * vec3(.274,.293,.165);
`

const navy = /* glsl */ `
  ${weave}
  ${shade({ cast: '.50', under: '.24', touch: '.58', far: '.18' })}
  vec3 dye = diffuseColor.rgb * rampOf(t, vec3(.30,.33,.44), vec3(.56,.60,.66), vec3(1.04,1.12,1.02), vec3(1.66,1.80,1.42));
  outgoingLight = underWhite((dye + vec3(.003,.005,.009)) * (1. + .042*yarn));
`

// 腿和手臂的暗面别压成棕色，和脸接得上。膝头、指尖略红。
const skin = /* glsl */ `
  ${shade({ cast: '.34', under: '.14', touch: '.30', far: '.10' })}
  vec3 color = diffuseColor.rgb * skinRamp(max(t, mix(.30, .62 + .25 * t, under)));
  float flush = smoothstep(1.89,2.33,abs(cloth.x)) + .81 * smoothstep(1.90,2.21,-cloth.y);
  color *= mix(vec3(1.), vec3(1.,.80,.76), .30*flush);
  color *= mix(vec3(.985,.86,.875),vec3(1.),smoothstep(.025,.45,abs(normal.z)));
  float bounce = exp(-3.9 * dot(padOffset, padOffset));
  color = mix(color, vec3(.73,.824,1.), bounce * .105);
  outgoingLight = underWhite(color * mix(vec3(1.), ${toSkin(255, 228, 216)}, smoothstep(.10, .62, luminance(color))));
`

const base = /* glsl */ `
  // 保留鞋扣与平板金属边框的小面积反光。
  outgoingLight = mix(diffuseColor.rgb * (.69 + .34 * tone), outgoingLight, .34);
  outgoingLight *= 1. - shadow * vec3(.34,.35,.31);
`
// 笔尖与指腹下的短影跟随真实三维距离。手举起来时阴影自行散开，
// 纸转过来时也不会把手指在桌上的暗斑一起带起来。
const desktop = /* glsl */ `
  ${base}
  float handShade = 0.;
  for (int i = 0; i < 6; i++) {
    vec3 toTip = contactPoints[i] + vViewPosition;
    float height = dot(normal, toTip);
    float radius = i == 5 ? .061 : .154;
    float d = dot(toTip, toTip) / (radius * radius);
    handShade += exp(-d) * smoothstep(-.03,.025,height);
  }
  outgoingLight *= 1. - min(1.,handShade) * vec3(.19,.245,.225);
`
const metal = /* glsl */ `
  // 平板背面带一点上方环境的反光，指尖压在背壳上时留下短影。
  float sky = smoothstep(-.59,.71,padOffset.y - .32 * padOffset.x);
  outgoingLight = mix(diffuseColor.rgb * (.73 + .44 * sky), outgoingLight, .28);
  outgoingLight += vec3(.016,.016,.022) * sky * sky;
  outgoingLight *= 1. - shadow * vec3(.385,.385,.33);
`
const shoes = 'outgoingLight = paintShoe(cloth, tone, shadow);'
const pigments = { hair, fabric, plush, navy, skin, fins, shoes, metal, base, desktop }
// 跟灯塔画室里同一份的颜料，见 paint.mjs。
const brushes = { hair: tress + 'uniform vec3 headCenter;\n', fins: 'varying vec4 plumeAt;\n' + fin, shoes: shoe, fabric: palette, navy: palette, skin: palette }
// 这几样算明暗时已经算进了相接处的遮挡，亮处也自己收过。
const settled = new Set(['fabric', 'navy', 'skin'])
function category(material) {
  const name = material.name
  if (name === '桌边小物') return 'desktop'
  if (name === '短绒') return 'plush'
  if (name.startsWith('夜蓝')) return 'hair'
  if (name.startsWith('蕾丝')) return 'fabric'
  if (name.startsWith('缎面')) return 'navy'
  if (name.startsWith('暖瓷')) return 'skin'
  if (name.startsWith('鳍耳')) return 'fins'
  if (name.startsWith('漆皮')) return 'shoes'
  if (name.startsWith('平板 · 雾蓝铝')) return 'metal'
  return 'base'
}

// 取身边两圈深度，只在表面上方有近邻的时候压低环境光。
const contact = /* glsl */ `
  varying vec3 screenAt;
  uniform sampler2D layerDepth;
  uniform vec2 depthScale;
  uniform vec2 depthEnds; // 镜头看得见的最近和最远
  uniform vec3 contactPoints[6];

  // 这一处往旁边 offset，画面上那里的东西比它靠前多少。far 是它自己离镜头多远。
  float nearby(vec2 offset, vec3 n, float far) {
    float sampleZ = texture2D(layerDepth, .5 * screenAt.xy / screenAt.z + .5 + offset * depthScale / far).x;
    float z = far - depthEnds.x * depthEnds.y / mix(depthEnds.y, depthEnds.x, sampleZ);
    float angle = max(dot(n, normalize(vec3(offset, z))) - .095, 0.);
    return angle * smoothstep(-.01,.034,z) * (1. - smoothstep(.21, .95, z));
  }

  // 内外圈各四个方向，错开 45 度。半径按模型尺寸计算，不随窗口缩放。
  float overlap(vec3 n, float far) {
    vec2 dir = vec2(.97,.243);
    float sum = 0.;
    for (int i = 0; i < 4; i++) {
      sum += nearby(.052 * dir, n, far);
      sum += nearby(.134 * mat2(.7071,.7071,-.7071,.7071) * dir, n, far);
      dir = vec2(-dir.y,dir.x);
    }
    return min(.61, sum * .171);
  }
`

function shadeMaterial(material, pad, key, depth) {
  // 人物用哑光底色。眼睛另由面部绘制，平板与金属扣保留原来的反光。
  if (key !== 'base' && key !== 'metal') {
    material.roughness = Math.max(material.roughness, key === 'shoes' ? .75 : .91)
    if (material.isMeshPhysicalMaterial) {
      material.clearcoat = 0
      material.specularIntensity = Math.min(material.specularIntensity, .085)
    }
  }
  material.customProgramCacheKey = () => 'paint-' + key
  material.onBeforeCompile = shader => {
    shader.uniforms.tabletCenter = pad
    Object.assign(shader.uniforms, depth)
    shader.vertexShader = 'varying vec3 cloth;\nvarying vec3 screenAt;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      'cloth = position;\n#include <begin_vertex>')
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nscreenAt = gl_Position.xyw;')
    if (key === 'hair') thread(shader, material)
    if (key === 'fins') shader.vertexShader = 'attribute vec4 plume;\nvarying vec4 plumeAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', 'plumeAt = plume;\n#include <begin_vertex>')
    shader.fragmentShader = contact + (brushes[key] ?? '') + 'varying vec3 cloth;\nuniform vec3 tabletCenter;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 padOffset = -vViewPosition - tabletCenter;
      float key = dot(normal, directionalLights[0].direction);
      float blocked = 0.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        DirectionalLightShadow sun = directionalLightShadows[0];
        blocked = 1. - getShadow(directionalShadowMap[0], sun.shadowMapSize, sun.shadowBias, sun.shadowRadius, vDirectionalShadowCoord[0]);
      #endif
      // 先用法线塑造亮暗面，再按材质分别叠加主光投影和近处遮挡。
      float shade = clamp(dot(reflectedLight.directDiffuse / max(vec3(.015),diffuseColor.rgb),vec3(.34)),0.,1.);
      float tone = .76 * smoothstep(-.42,1.07,key) + .24 * smoothstep(.0,.65,shade);
      float shadow = blocked * smoothstep(-.48,.47,key);
      float occlusion = overlap(normal, vViewPosition.z);
      ${pigments[key]}
      ${settled.has(key) ? '' : `
        outgoingLight *= 1. - occlusion * vec3(.61,.66,.51);
        float peak = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
        if (peak > .80) outgoingLight *= (1.0 - .04 / (peak - .60)) / peak;
      `}
      #include <opaque_fragment>
    `)
  }
}

// 用原骨架的背面勾出极细的彩色边沿。共享网格数据，不再导入第二份模型。头发的线细一点，到梢上收成尖的，粗了就像剪纸。
function trace(root) {
  const outlines = new Map()
  const parts = []
  root.traverse(mesh => {
    // 脸是平涂的，只沿着腮边和下巴勾一道，和脖子、头发分得开。眼睛一圈的网格是碎的，不勾。
    const face = /^09__/.test(mesh.name)
    if (!mesh.isSkinnedMesh || !/^\d\d__/.test(mesh.name) || mesh.material.isMeshBasicMaterial && !face) return
    // 手指挨在一起时颜色一样，全靠线分开，手臂和手的线比脸上的深一点。
    const arm = /^3[01]__/.test(mesh.name), kind = face ? 'face' : arm ? 'arm' : category(mesh.material)
    const skin = kind === 'skin', light = kind === 'fabric', hair = kind === 'hair'
    const width = face ? .0105 : skin || arm ? .008 : hair ? .0082 : light ? .009 : .0132
    const color = face ? 0x5c3148 : arm ? 0xa4645a : skin ? 0xbd7c70 : light ? 0xa99bb5 : hair ? 0x1d1c48 : 0x29264e
    if (!outlines.has(kind)) {
      const line = new MeshBasicMaterial({ color, side: BackSide })
      line.customProgramCacheKey = () => 'line-' + kind
      line.onBeforeCompile = shader => {
        shader.uniforms.stroke = { value: width }
        // 腮边从下眼皮底下起，往下慢慢粗到下巴。脖子在下巴后面，也不勾。
        if (face) shader.fragmentShader = 'varying float jaw;\n' + shader.fragmentShader.replace('#include <map_fragment>', 'if (jaw < .02) discard;')
        // 白布的线是淡紫的，只有头箍照视频勾成深蓝，褶边一瓣一瓣才看得清。
        if (light) shader.fragmentShader = 'varying float high;\n' + shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.041,.036,.122), high);')
        shader.vertexShader = 'uniform float stroke;\n' + (hair ? 'attribute vec4 lockAt;\n' : face ? 'varying float jaw;\n' : light ? 'varying float high;\n' : '') + shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          ${face ? 'jaw = smoothstep(.47,.38,position.y) * smoothstep(.62,.72,position.z);' : light ? 'high = step(1.4, position.y);' : ''}
          float thick = stroke${hair ? ' * (1. - .85*smoothstep(.62,.95,lockAt.y))' : face ? ' * jaw' : light ? ' * (1. + .5*high)' : ''};
          gl_Position.xy -= normalize(transformedNormal).xy * thick * vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
          // 壳往后退一点，不和自己的面抢。
          vec4 behind = projectionMatrix * (mvPosition - vec4(0., 0., .02, 0.));
          gl_Position.z = behind.z / behind.w * gl_Position.w;
        `)
      }
      outlines.set(kind,line)
    }
    const edge = mesh.clone(false)
    edge.material = outlines.get(kind)
    edge.layers.set(0) // 只在最终画面描边，不让勾线本身再投下一层阴影。
    if (mesh.morphTargetInfluences) edge.morphTargetInfluences = mesh.morphTargetInfluences
    edge.name = '轮廓 · ' + mesh.name
    edge.castShadow = edge.receiveShadow = false
    edge.renderOrder = 1
    parts.push([mesh, edge])
  })
  for (const [mesh,edge] of parts) mesh.parent.add(edge)
}

// 同一相机先画深度，主画面只用它计算物体相接处的软阴影。
function createContactPass(renderer, scene, model) {
  // 深度图只需外形与平板，排除勾线和细小的面部装饰。
  const buffer = new WebGLRenderTarget(340, 410)
  buffer.depthTexture = new DepthTexture(buffer.width, buffer.height)
  const uniforms = { layerDepth: { value: buffer.depthTexture }, depthScale: { value: new Vector2() }, depthEnds: { value: new Vector2() } }
  const solid = new MeshBasicMaterial({ side: DoubleSide, colorWrite: false })
  const skeletons = new Set()
  model.traverse(o => {
    if (!o.isMesh || (!/^\d\d__/.test(o.name) && category(o.material) !== 'metal')) return
    o.layers.enable(1)
    if (o.isSkinnedMesh) skeletons.add(o.skeleton)
  })
  function draw(camera) {
    // 前一次投影会缓存骨骼矩阵，提前同步，免得手已经离开而平板还留着指影。
    for (const skeleton of skeletons) skeleton.update()
    const matrix = camera.projectionMatrix.elements
    uniforms.depthScale.value.set(.5 * matrix[0], .5 * matrix[5])
    uniforms.depthEnds.value.set(camera.near, camera.far)
    const previous = renderer.getRenderTarget()
    const mask = camera.layers.mask
    const update = renderer.shadowMap.autoUpdate
    const override = scene.overrideMaterial
    try {
      camera.layers.set(1)
      renderer.shadowMap.autoUpdate = false
      scene.overrideMaterial = solid
      renderer.setRenderTarget(buffer)
      renderer.render(scene, camera)
    } finally {
      camera.layers.mask = mask
      scene.overrideMaterial = override
      renderer.shadowMap.autoUpdate = update
      renderer.setRenderTarget(previous)
    }
  }
  return { uniforms, draw, dispose() { buffer.dispose(); solid.dispose() } }
}

export function lightDesk(renderer, scene, model) {
  function light(rgb, power, x, y, z) {
    const lamp = new DirectionalLight(rgb, power)
    lamp.position.set(x, y, z)
    scene.add(lamp)
    return lamp
  }
  scene.add(new HemisphereLight(0xfff9ef, 0xffe1ef, 1.36))
  const main = light(0xffecd9, 2.18, -3.15, 6.95, 6.54)
  light(0xc3d9ff, .57, 6, 3, 1)
  light(0xbcdcff, 1.04, 2, 4, -5)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  main.castShadow = true
  Object.assign(main.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .1, far: 18 })
  main.shadow.camera.updateProjectionMatrix()
  main.shadow.mapSize.set(1024, 1024)
  main.shadow.radius = 3.65
  main.shadow.normalBias = .016
  main.shadow.bias = -.00058
  const tablet = model.getObjectByName('Tablet')
  const pad = { value: new Vector3() }
  const contactPass = createContactPass(renderer, scene, model)
  const desk = model.getObjectByName('翻译')
  const anchors = ['Index03L', 'Thumb03L', 'Index03R', 'Thumb03R', 'Little03R', '铅笔']
    .map(name => model.getObjectByName(name))
  const shadowPoints = anchors.map(() => new Vector3())
  contactPass.uniforms.contactPoints = { value: shadowPoints }
  // 头的正中，头骨里的位置。
  const head = model.getObjectByName('Head'), headCenter = new Vector3()
  contactPass.uniforms.headCenter = { value: headCenter }
  const seen = new Set()
  model.traverse(mesh => {
    // 脸不受光，影子要投：落在领口和肩膀上，头才像在身子前面。
    if (/^09__/.test(mesh.name)) mesh.castShadow = true
    if (!mesh.isMesh || mesh.material.isMeshBasicMaterial) return
    // 鞋扣和腰带上的小饰物投不出看得见的影子。
    mesh.castShadow = !/^(皮鞋|腰带)_/.test(mesh.name)
    mesh.receiveShadow = true
    const kind = category(mesh.material)
    if (kind === 'hair') comb(mesh.geometry)
    if (seen.has(mesh.material)) return
    seen.add(mesh.material)
    shadeMaterial(mesh.material, pad, kind, contactPass.uniforms)
  })
  fluff(model)
  trace(model)
  // 同一种材质，有没有形变要用两个着色程序。形变一样的挨着画，每帧少换近一半。投影照部件在骨架下的先后画，也这样排。
  const kind = ({ isMesh, isSkinnedMesh, geometry }) => {
    const shapes = geometry?.morphAttributes
    return isMesh ? (isSkinnedMesh ? 0 : 8) + 2 * (shapes.position?.length ?? 0) + !!shapes.normal : 0
  }
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder ||
    kind(a.object) - kind(b.object) || a.material.id - b.material.id || a.z - b.z || a.id - b.id)
  const holders = new Set()
  model.traverse(mesh => { if (mesh.isSkinnedMesh) holders.add(mesh.parent) })
  for (const { children } of holders) children.sort((a, b) => kind(a) - kind(b))
  function illuminate(camera) {
    contactPass.draw(camera)
    camera.updateMatrixWorld()
    headCenter.set(0, 1.07, -.235).applyMatrix4(head.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    if (desk?.visible) {
      anchors.forEach((bone, i) => {
        const p = shadowPoints[i].set(0, i === 5 ? .018 : .055, 0)
        p.applyMatrix4(bone.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      })
    }
    if (tablet.visible) tablet.getWorldPosition(pad.value).applyMatrix4(camera.matrixWorldInverse)
    else pad.value.set(0, 0, 0) // 收起平板后，指尖不再映屏幕的冷光。
  }
  // 深度缓冲和替换材质不在场景树上，随舞台单独回收。
  illuminate.dispose = contactPass.dispose
  return illuminate
}
