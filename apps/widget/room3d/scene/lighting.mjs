// 房间里的光以米为尺度。三台相机和人物共用窗洞、灯泡、桌面反光与同一张月光投影。
import {
  BackSide, DirectionalLight, HemisphereLight, MeshStandardMaterial, PCFShadowMap, PointLight, ShaderChunk, Vector3, Vector4,
} from '../../spike3d/vendor/three.module.js'
import { bakeFurniture } from './occlusion.mjs'

// 反拍时窗墙需要让开摄影机，不能用墙本身遮光。沿平行月光回到窗孔，
// 离玻璃越远窗棂投影越柔。只限制这一束直射光，不削暗桌灯及室内反射。
const lighting = ShaderChunk.lights_fragment_begin
  // 灯罩和床铃不是无限小的光源。近处摊开光斑，避免相邻木板被照成一块纯橙色。
  .replace('getPointLightInfo( pointLight, geometryPosition, directLight );',
    `$&
      directLight.color *= .42 + .58 * smoothstep(.076,.318,length(pointLight.position - geometryPosition));
      if (distance(pointLight.position,(viewMatrix * vec4(lampCenter,1.)).xyz) < .008)
        directLight.color *= lampBeam;`)
  .replace('getDirectionalLightInfo( directionalLight, directLight );', '$&\n directLight.color *= throughWindow;')
  .replace('directionalLightShadow.shadowRadius,', 'directionalLightShadow.shadowRadius * penumbra,')

const room = /* glsl */ `
  varying vec3 roomPoint;
  uniform vec3 moonDirection;
  uniform vec3 lampCenter;
  uniform float lampOn;

  // 灯罩下方朝向纸面的主光和穿过亚麻的弱光。地板直接读预计算的桌板遮挡，
  // 地面以上的凳子、鞋和衣摆再按当前高度求交。
  float lampBeamAt(vec3 p) {
    vec3 v = p - lampCenter;
    float axial = dot(normalize(v),normalize(vec3(.365,-.347,.209)));
    float beam = .143 + 1.19 * smoothstep(.18,.97,axial);
    if (p.y >= .012 && p.y < .395) {
      vec2 hit = lampCenter.xz + v.xz * ((lampCenter.y - .393) / (lampCenter.y - p.y));
      vec2 edge = abs(hit - vec2(-.8,-1.015)) - vec2(.68,.235);
      float spread = .005 + .074 * clamp((.393 - p.y) / .393,0.,1.);
      beam *= smoothstep(-spread,spread,max(edge.x,edge.y));
    }
    return beam;
  }
  float windowLightAt(vec3 p) {
    float depth = max(.0, p.z + 1.32);
    vec2 glass = p.xy + depth * moonDirection.xy / -moonDirection.z;
    float blur = .034 + depth * .072;
    vec2 aperture = vec2(1.064,.534) - abs(glass - vec2(0.,1.134));
    vec2 edge = smoothstep(vec2(-blur), vec2(blur), aperture);
    vec2 bar = abs(mod(glass - vec2(0.,.955) + vec2(.28,.185), vec2(.56,.37)) - vec2(.28,.185));
    float mullion = 1. - smoothstep(.0, .034 + depth * .021, min(bar.x, bar.y));
    return .025 + .975 * edge.x * edge.y * (1. - .61 * mullion / (1. + .40 * depth));
  }

  float falloff(vec3 d) { return 1. / (1. + dot(d,d)); }
  vec3 bounceLight(vec3 p, vec3 n, float throughWindow) {
    // 漫射天光打向窗框和相邻的墙。台灯照亮的纸页、木桌向上反射，随开关一起变化。
    float sky = falloff((p - vec3(0.,1.03,-1.32)) * vec3(.72,1.17,1.38));
    vec3 reflected = vec3(.1,.202,.46) * sky * (.86 - .46 * n.z);
    float facing = smoothstep(-.54, .86, dot(n,normalize(moonDirection)));
    reflected += vec3(.188,.398,.674) * facing * throughWindow;
    float desk = falloff((p - vec3(-1.,.44,-.97)) * vec3(2.45,2.68,2.92));
    reflected += lampOn * vec3(.86,.45,.169) * desk * (.74 - .47 * n.y) * (.12 + .88 * smoothstep(.305,.444,p.y));
    // 床侧浅色护墙板把窗外散射光送回被面。只补床边，保留枕缝和褶皱的明暗。
    float linen = falloff((p - vec3(1.61,.48,-.32)) * vec3(1.53,1.9,.98));
    reflected += vec3(.29,.39,.61) * linen * (.64 + .34 * n.y);
    // 地毯反射窗光，星灯从门侧照回来。前后墙和角落不跟着整体提亮。
    float rug = falloff((p - vec3(-.13,.39,.62)) * vec3(1.22,.91,1.18));
    reflected += vec3(.31,.422,.72) * rug * (.83 - .77 * n.y);
    float front = falloff((p - vec3(.25,1.2,1.26)) * vec3(.73,1.18,1.06));
    reflected += vec3(.636,.396,.229) * front * (.5 + .48 * n.z);
    float garland = clamp((2.1 - p.x)/.175, 0., 23.);
    vec3 fairy = vec3(2.1 - floor(garland + .5) * .175, 1.56 + .14 * cos(.523599 * garland), 2.71);
    vec3 d = p - fairy;
    reflected += vec3(1.,.416,.121) * (.19 * falloff(d * 1.22) + 5.2 * falloff(d * 14.));
    return reflected;
  }
`

// 桌边小阴影在世界坐标里计算，无需给灯泡再画六张阴影图。脚掌用鞋底前后两个点，
// 手腕、指腹和笔尖用不同半径。提笔、离座或抬脚时三维距离会自然拉开。
const contact = /* glsl */ `
  uniform sampler2D furniture;
  uniform vec3 soles[4];
  uniform vec3 wrists[8];
  uniform vec3 hips;
  uniform vec3 penTip;
  uniform vec3 pencilEnd;
  uniform float penVisible, padVisible, sheetVisible, paperTop;
  uniform vec4 sheetEdges[4];
  uniform float chairShift;

  vec2 furnitureLight(vec3 p) {
    if (p.y < .012) return texture2D(furniture,(p.xz + vec2(2.2,1.41)) / vec2(4.4,4.56)).rg;
    if (abs(p.y - .405) < .001 && p.x >= -1.48 && p.x <= -.12 && p.z >= -1.25 && p.z <= -.78)
      return texture2D(furniture,(p.xz + vec2(1.48,1.25)) / vec2(1.36,.47)).ba;
    return vec2(1.);
  }

  // 用关节间的线段近似不透明物。按灯与接收面的相对高度投射，软边随物体离桌高度增大。
  float castSegment(vec3 p,vec3 a,vec3 b,float ra,float rb) {
    float mask=smoothstep(-.004,.004,max(a.y,b.y)-p.y) * (1. - smoothstep(.56,.69,min(a.y,b.y)));
    float h=lampCenter.y-p.y;
    float ka=h/max(.08,lampCenter.y-max(a.y,p.y));
    float kb=h/max(.08,lampCenter.y-max(b.y,p.y));
    vec2 start=lampCenter.xz+(a.xz-lampCenter.xz)*ka;
    vec2 end=lampCenter.xz+(b.xz-lampCenter.xz)*kb;
    vec2 u=end-start;
    float t=clamp(dot(p.xz-start,u)/max(.0000001,dot(u,u)),0.,1.);
    float r=mix(ra*ka,rb*kb,t);
    float blur=.002+.085*(mix(ka,kb,t)-1.);
    float reach=length(p.xz-start-u*t);
    return mask * min(1.,r/blur) * (1.-smoothstep(max(0.,r-blur),r+blur,reach));
  }
  float handVisibility(vec3 p) {
    if(lampOn<.01||p.x < -1.51||p.x > -.11||p.z < -1.26||p.z > -.771||p.y<.401||p.y>.436) return 1.;
    float nearLeft=castSegment(p,wrists[0],wrists[3],.037,.013);
    nearLeft=max(nearLeft,castSegment(p,wrists[0],wrists[4],.035,.011));
    nearLeft=max(nearLeft,castSegment(p,wrists[0],wrists[2],.035,.012));
    float nearRight=castSegment(p,wrists[1],wrists[5],.035,.012);
    nearRight=max(nearRight,castSegment(p,wrists[1],wrists[6],.035,.013));
    nearRight=max(nearRight,castSegment(p,wrists[1],wrists[7],.035,.011));
    float pencil=penVisible * castSegment(p,penTip,pencilEnd,.0022,.011);
    float cover=max(max(nearLeft,nearRight),pencil);
    if (sheetVisible > .0 && p.y <= paperTop + .00003) {
      float sheet=sheetVisible;
      for (int i=0; i<4; ++i) {
        vec4 edge=sheetEdges[i];
        sheet *= smoothstep(-edge.w,edge.w,dot(vec3(p.xz,1.),edge.xyz));
      }
      cover=max(cover,sheet);
    }
    return 1.-.92*cover;
  }
  float softContact(vec3 v) {
    float weight = max(0., 1. - dot(v,v));
    return weight * weight;
  }
  float shoe(vec3 p, vec3 heel, vec3 toe) {
    vec3 axis = toe - heel;
    float along = clamp(dot(p - heel,axis) / max(.0001, dot(axis,axis)), 0., 1.);
    // 贴地脚跟和前掌有窄暗边。抬脚时先散开，再由月光投影接手。
    vec3 gap = p - heel - axis * along;
    float core = softContact(gap * vec3(15.,37.,15.));
    gap.xz -= min(.0,gap.y) * moonDirection.xz / moonDirection.y;
    return .56 * core + .44 * softContact(gap * vec3(9.,12.,9.));
  }
  // 只有压在一起的床品和床头板相接的窄缝遮挡环境光，床铃仍照亮朝上的褶皱。
  float bedding(vec3 p) {
    float back = smoothstep(1.06,1.13,-p.z) * (1. - smoothstep(.63,.83,p.y));
    vec2 cushion = max(abs(p.xy - vec2(1.39,.521)) - vec2(.325,.136), vec2(0.));
    float pillow = smoothstep(.806,.948,-p.z) * (1. - smoothstep(.0,.178,length(cushion)));
    float star = smoothstep(.721,.781,-p.z) * (1. - smoothstep(.073,.201,length(p.xy - vec2(1.674,.54))));
    float seam = smoothstep(.51,.718,-p.z) * (1. - smoothstep(.39,.529,p.y));
    return (1. - .54 * back) * (1. - .46 * pillow) * (1. - .42 * star) * (1. - .55 * seam);
  }
  float contactLight(vec3 p) {
    if (p.y < .012) {
      float foot = max(shoe(p, soles[0], soles[1]), shoe(p, soles[2], soles[3]));
      vec2 legs = abs(p.xz - vec2(-.8, -.615 + chairShift)) - vec2(.195,.078);
      float stool = softContact(vec3(legs * 14.,0.));
      return (1. - .85 * foot) * (1. - .56 * stool);
    }
    if (p.y > .15 && p.y < .205 && p.x < .0)
      return 1. - .56 * softContact((p - hips + vec3(0.,.075,0.)) * vec3(3.61,8.,4.64));
    if (p.x > .765 && p.z < -.51 && p.y < .94 && p.y > .21) return bedding(p);
    if (p.y < .39 || p.y > .48 || p.z > -.756 || p.x > .0) return 1.;
    float shade = .0;
    for (int i=0; i<8; ++i) {
      float size = i < 2 ? .088 : .041;
      shade += softContact((p - wrists[i]) / size);
    }
    float nib = penVisible * softContact((p - penTip) * 65.);
    vec2 card = abs(p.xz - vec2(-.914,-.926)) - vec2(.276,.111);
    float stack = (1. - smoothstep(.0,.028,max(card.x,card.y))) * (1. - smoothstep(.405,.409,p.y));
    return (1. - .50 * min(shade, 1.)) * (1. - .53 * nib) * (1. - .56 * padVisible * stack);
  }
  float corners(vec3 p) {
    float side = 1. - smoothstep(.0,.51,2.10 - abs(p.x));
    float end = 1. - smoothstep(.0,.51,min(p.z + 1.29, 2.73 - p.z));
    float low = 1. - smoothstep(.0,.58,p.y);
    return (1. - .32 * side * end) * (1. - .44 * max(side,end) * low);
  }
`

// 原站姿的染色和高光烘在同一层。把发顶的大块固定反光收回到底色，
// 用材质自身的坐标顺着发丝留细线，让窗光、灯光分别决定哪一侧亮起。
const hair = /* glsl */ `
  float crown = smoothstep(.30, 1.24, strand.y);
  diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.87,.815,.652), vec3(.057,.063,.172), crown * .82);
  // 顺着卷束的弧面分出宽窄不一的笔触，镜头拉远时先淡去细线。
  float flow = foldAcross * (.58 + .26 * crown) + .34 * strand.x + .046 * sin(3.4 * strand.y + strand.x);
  float width = fwidth(flow);
  float brush = sin(flow * 11. + strand.y) * .073 * (1. - smoothstep(.044,.18,width))
    + sin(flow * 45. + .79 * sin(flow * 11.)) * .077 * (1. - smoothstep(.012,.059,width));
  brush *= smoothstep(-1.47,.17,strand.y) * .71 + .29;
  diffuseColor.rgb *= 1. + brush;
`

// 发丝间的窄缝不应和外轮廓一样发亮。只在整团头发与光线相切的一侧留淡色，
// 发束本身仍用变形后的法线受光。头部和垂发的中心各随对应骨骼移动。
const rim = /* glsl */ `
  vec3 guide = roomPoint - mix(nape, headCenter, crown);
  guide.y *= mix(.34,1.,crown);
  guide *= inversesqrt(.003 + dot(guide,guide));
  vec3 view = inverseTransformDirection(geometryViewDir,viewMatrix);
  float edge = 1. - smoothstep(.03,.71,abs(dot(guide,view)));
  float skyEdge = smoothstep(-.30,.68,dot(guide,normalize(moonDirection))) * (.32 + .68 * throughWindow);
  vec3 toShade = lampCenter - roomPoint;
  float warmEdge = lampOn * smoothstep(-.14,.87,dot(guide,normalize(toShade))) * falloff(toShade * 2.);
  // 发束边缘收深。大弧面留宽而柔的缎光，法线突变的窄边滤去亮点。
  float lock = smoothstep(.025,.81,abs(dot(roomNormal,view)));
  float smoothArea = 1. - smoothstep(.16,.94,length(fwidth(roomNormal)));
  vec3 halfRay = normalize(view + .79 * normalize(moonDirection));
  float sheen = smoothstep(.56,.981,dot(roomNormal,halfRay)) * (.58 + .42 * throughWindow);
  // 高光只留在弧面朝光的一侧。发顶及发尾分别衰减，避免在后脑围出横向的一整圈。
  float crest = 1. - smoothstep(.04,.42,abs(foldAcross - .21 + .14 * sin(strand.y * 2.6 + strand.x)));
  float taper = smoothstep(-1.51,-.18,strand.y) * (1. - smoothstep(2.08,2.64,strand.y));
  float light = .23 + .36 * sheen + .41 * skyEdge;
  float glint = crest * taper * light * (.75 + 2.4 * brush);
  outgoingLight = .743 * totalDiffuse + diffuseColor.rgb * vec3(.108,.095,.131);
  outgoingLight += vec3(.025,.036,.079) * (.54 * sheen + glint) * lock * smoothArea;
  outgoingLight *= .69 + .31 * lock;
  float contour = (.093 + .907 * edge) * (.47 + .53 * smoothstep(.75,1.,crown));
  outgoingLight += contour * (vec3(.053,.134,.264) * skyEdge + vec3(.40,.192,.082) * warmEdge);
  outgoingLight += vec3(.024,.011,.004) * warmEdge;
`

// 手绘层原有的补光在桌边由灯罩和纸面承担。关灯只收回此处的暖光，窗边的冷色轮廓保留。
function deskFill(kind) {
  if (!['skin','clothes','hair'].includes(kind) && !kind.startsWith('portrait-')) return ''
  const eye = kind === 'portrait-iris' || kind === 'portrait-dot'
  return `
    float nearDesk = 1. - smoothstep(.64,1.48,distance(roomPoint,lampCenter));
    outgoingLight *= 1. - ${eye ? '.42' : '1.'} * nearDesk * (1. - lampOn) * vec3(.335,.266,.149);
  `
}

// 五官仍由桌边原有的手绘着色器绘制。以白色漫反射面接住场景灯光和发梢投影，
// 将光量作用到原来的笔触，虹膜与眼中高光只接受较轻的明暗变化。
function tint(kind) {
  if (kind === 'skin') return 'outgoingLight = totalDiffuse * .681 + diffuseColor.rgb * vec3(.245,.21,.193);'
  if (kind === 'clothes') return 'outgoingLight = totalDiffuse * .735 + diffuseColor.rgb * vec3(.114,.117,.146) + totalSpecular * .22;'
  if (kind.startsWith('portrait-')) {
    const amount = kind === 'portrait-iris' || kind === 'portrait-dot' ? '.41' : '1.'
    return `
      vec3 toShade = lampCenter - roomPoint;
      float cheek = lampOn * min(1.,lampBeam) * falloff(toShade * 1.64) * smoothstep(-.38,.85,dot(roomNormal,normalize(toShade)));
      vec3 glow = totalDiffuse * vec3(.645,.624,.529) + vec3(.281,.251,.247);
      glow += vec3(.301,.192,.014) * cheek;
      outgoingLight *= mix(vec3(1.), glow, ${amount});`
  }
  if (kind === 'hair') return rim
  if (kind === 'star') return 'outgoingLight += diffuseColor.rgb * .87;'
  if (kind === 'room') return 'outgoingLight *= fixedLight.x * contactLight(roomPoint) * corners(roomPoint);'
  return ''
}

function finish(material, kind, uniforms) {
  const paint = material.onBeforeCompile
  material.customProgramCacheKey = () => 'night-' + kind
  material.onBeforeCompile = (shader, renderer) => {
    paint(shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    const locks = kind === 'hair'
    const strand = locks ? 'varying vec3 strand;\nvarying float foldAcross;\nuniform vec3 headCenter, nape;\n' : ''
    shader.vertexShader = 'varying vec3 roomPoint;\n' + strand + shader.vertexShader.replace('#include <project_vertex>', `
      roomPoint = (modelMatrix * vec4(transformed, 1.)).xyz;
      ${locks ? `
        strand = position;
        // 以原姿的横截面为基准，发梢摆动时笔触跟随网格，不随镜头游移。
        vec2 across = vec2(.35 + abs(position.z), position.x * (1. - 2. * smoothstep(-.55,.73,position.z)));
        foldAcross = dot(normal.xz, normalize(across));
      ` : ''}
      #include <project_vertex>
    `)
    shader.fragmentShader = room + strand + (kind === 'room' ? contact : '') + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (locks ? hair : ''))
      .replace('#include <emissivemap_fragment>', kind === 'shade' ? `
        #include <emissivemap_fragment>
        float core = 1. - smoothstep(.0,.099,abs(roomPoint.y - lampCenter.y));
        totalEmissiveRadiance *= mix(diffuseColor.rgb,sqrt(diffuseColor.rgb),.34) * (.44 + .92 * core);
      ` : '$&')
      .replace('#include <lights_fragment_begin>', `
        float lampBeam = lampBeamAt(roomPoint);
        ${kind === 'room' ? `
          vec2 fixedLight = furnitureLight(roomPoint);
          lampBeam *= fixedLight.y * handVisibility(roomPoint);` : ''}
        float throughWindow = windowLightAt(roomPoint);
        float penumbra = .26 + .74 * (1. - smoothstep(.006,.33,roomPoint.y));
        vec3 roomNormal = inverseTransformDirection(normal, viewMatrix);
        ${lighting}
        irradiance += bounceLight(roomPoint, roomNormal, throughWindow);
      `)
      .replace('#include <opaque_fragment>', `
        ${tint(kind)}
        ${deskFill(kind)}
        // 只把超出显示范围的高光柔和收住，保留色相与中、暗部层次。
        float peak = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
        if (peak > .79) outgoingLight *= (1. - .0441 / (peak - .58)) / peak;
        #include <opaque_fragment>
      `)
  }
}

function dress(model, uniforms) {
  const painted = new Map()
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return
    const m = mesh.material
    if (!painted.has(m)) {
      if (m.isMeshBasicMaterial) {
        const paper = new MeshStandardMaterial({ side: m.side, roughness: 1 })
        paper.onBeforeCompile = m.onBeforeCompile
        finish(paper, m.customProgramCacheKey(), uniforms)
        painted.set(m, paper)
      } else {
        const skin = m.name.startsWith('暖瓷')
        if (skin) m.emissive.setHex(0)
        finish(m, skin ? 'skin' : m.name.startsWith('夜蓝') ? 'hair' : 'clothes', uniforms)
        painted.set(m, m)
      }
    }
    mesh.material = painted.get(m)
    // 只让实体背面写入遮挡深度，避免薄发束及袖口在自己身上投下一串斑点。
    mesh.material.shadowSide = BackSide
  })
}

function visible(item) {
  if (!item?.parent) return false
  for (let node = item; node; node = node.parent) if (!node.visible) return false
  return true
}

// 移页和递稿共用一组边界。先找到四个角的顶点编号，翻页时只取这四处的实际弯曲量。
// 以桌上本子的上表面作为接收面，把沿灯光投下来的四边形写成四条朝内的边。
function paperShadow(uniforms, desk, pad) {
  const plane = pad.localToWorld(new Vector3(0, pad.geometry.parameters.height / 2, 0)).y
  uniforms.paperTop.value = plane
  const pages = ['书桌 · 移页', '书桌 · 译稿'].map(name => desk.getObjectByName(name)).filter(Boolean)
  const sheets = pages.map(mesh => {
    const p = mesh.geometry.attributes.position
    const ids = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([x,z]) => {
      let best = -Infinity, index = 0
      for (let i = 0; i < p.count; ++i) {
        const score = p.getX(i) * x + p.getZ(i) * z + p.getY(i)
        if (score > best) { best = score; index = i }
      }
      return index
    })
    return { mesh, ids }
  })
  const corners = Array.from({ length: 4 }, () => new Vector3())
  const lamp = uniforms.lampCenter.value
  return () => {
    if (!uniforms.lampOn.value) return 0
    const sheet = sheets.find(item => visible(item.mesh))
    if (!sheet) return 0
    const { mesh, ids } = sheet
    mesh.updateWorldMatrix(true, false)
    let lift = 0
    for (let i = 0; i < 4; ++i) {
      const p = mesh.getVertexPosition(ids[i], corners[i]).applyMatrix4(mesh.matrixWorld)
      lift = Math.max(lift, p.y - plane)
      const k = (lamp.y - plane) / Math.max(.06, lamp.y - p.y)
      p.x = lamp.x + (p.x - lamp.x) * k
      p.z = lamp.z + (p.z - lamp.z) * k
    }
    for (let i = 0; i < 4; ++i) {
      const a = corners[i], b = corners[(i + 1) % 4]
      const x = a.z - b.z, z = b.x - a.x, len = Math.max(.0001, Math.hypot(x, z))
      const blur = .001 + .22 * Math.max(0, (a.y + b.y) / 2 - plane)
      uniforms.sheetEdges.value[i].set(x / len, z / len, -(a.x * x + a.z * z) / len, blur)
    }
    return Math.min(1, lift / .005, Math.max(0, (.29 - lift) / .11))
  }
}

function contacts(uniforms, model, chair, desk) {
  const pen = desk.getObjectByName('书桌 · 铅笔'), pad = desk.getObjectByName('书桌 · 信纸')
  const sheet = paperShadow(uniforms, desk, pad)
  const feet = ['FootL','FootR'].map(name => model.getObjectByName(name))
  const hands = ['HandL','HandR','Index02L','Middle02L','Thumb02L','Index02R','Middle02R','Thumb02R']
    .map(name => model.getObjectByName(name))
  const pelvis = model.getObjectByName('Hips')
  const head = model.getObjectByName('Head'), hair = model.getObjectByName('HairEnd')
  return () => {
    const soles = uniforms.soles.value, wrists = uniforms.wrists.value
    for (let i = 0; i < 2; ++i) {
      const sign = i === 0 ? -1 : 1
      soles[i * 2].set(.01 * sign,.107,.411).applyMatrix4(feet[i].matrixWorld)
      soles[i * 2 + 1].set(.032 * sign,.574,.193).applyMatrix4(feet[i].matrixWorld)
    }
    for (let i = 0; i < hands.length; ++i)
      wrists[i].set(0, i < 2 ? .086 : .119, 0).applyMatrix4(hands[i].matrixWorld)
    uniforms.hips.value.setFromMatrixPosition(pelvis.matrixWorld)
    uniforms.headCenter.value.set(0,1.04,0).applyMatrix4(head.matrixWorld)
    uniforms.nape.value.setFromMatrixPosition(hair.matrixWorld)
    uniforms.penTip.value.setFromMatrixPosition(pen.matrixWorld)
    uniforms.pencilEnd.value.set(0,.86,0).applyMatrix4(pen.matrixWorld)
    uniforms.penVisible.value = Number(visible(pen))
    uniforms.padVisible.value = Number(visible(pad))
    uniforms.sheetVisible.value = sheet()
    uniforms.chairShift.value = chair.position.z
  }
}

export function lightRoom(scene, renderer, root) {
  const ambient = new HemisphereLight(0xbecfff, 0xcfa8b4, .56)
  const moon = new DirectionalLight(0x98c1ff, 1.62)
  moon.position.set(1.23, 2.69, -4.64)
  moon.castShadow = true
  Object.assign(moon.shadow.camera, { left: -2.46, right: 2.46, top: 2.36, bottom: -1.72, near: .1, far: 9 })
  moon.shadow.camera.updateProjectionMatrix()
  moon.shadow.mapSize.set(1024, 1024)
  moon.shadow.normalBias = .0034
  moon.shadow.radius = 5.2
  moon.shadow.bias = -.00032
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const shade = root.getObjectByName('Shade')
  const bulb = new PointLight(0xffb86e, 0, 1.89, 1.45)
  shade.getWorldPosition(bulb.position)
  const mobile = new PointLight(0xffc38c, .72, 1.86, 1.55)
  mobile.position.set(1.49, 1.45, -.816)
  scene.add(ambient, moon, bulb, mobile)
  const furniture = bakeFurniture(bulb.position)
  // 贴图由灯罩材质持有，跟随舞台统一释放，切换机位和开关灯不用重新生成。
  shade.material.addEventListener('dispose', () => furniture.dispose())
  const points = n => Array.from({ length: n }, () => new Vector3())
  const uniforms = {
    moonDirection: { value: moon.position }, lampCenter: { value: bulb.position }, lampOn: { value: 1 },
    soles: { value: points(4) }, wrists: { value: points(8) }, hips: { value: new Vector3() },
    headCenter: { value: new Vector3() }, nape: { value: new Vector3() },
    furniture: { value: furniture }, pencilEnd: { value: new Vector3() },
    penVisible: { value: 0 }, padVisible: { value: 0 }, sheetVisible: { value: 0 }, paperTop: { value: 0 },
    sheetEdges: { value: Array.from({ length: 4 }, () => new Vector4()) },
    penTip: { value: new Vector3() }, chairShift: { value: 0 },
  }
  const painted = new Set()
  function furnish(item) {
    const m = item.material
    if (!m?.isMeshStandardMaterial || painted.has(m)) return
    // 保留已有底纹，给上漆木头、黄铜件和釉面留强弱不同的反光，棉麻仍用原有的高粗糙度。
    if (m.name.startsWith('木纹')) m.roughness = .665
    if (m.name.startsWith('釉陶')) m.roughness = .39
    if (m.name.startsWith('叶脉')) m.roughness = .66
    if (['f2bd71','d39d63','cc9457'].includes(m.name)) {
      m.metalness = .38
      m.roughness = .43
    }
    const star = item.parent.name === 'Bed' && /^星星\d*$/.test(item.name)
    finish(m, item === shade ? 'shade' : star ? 'star' : 'room', uniforms)
    painted.add(m)
  }
  root.traverse(furnish)
  let update
  function bindActor(model) {
    const desk = scene.getObjectByName('书桌 · 写信')
    desk.traverse(furnish)
    dress(model, uniforms)
    update = contacts(uniforms, model, root.getObjectByName('Chair'), desk)
  }
  function setLamp(on) {
    uniforms.lampOn.value = on ? 1 : 0
    bulb.intensity = on ? 1.08 : 0
    shade.material.emissive.setHex(on ? 0xffdfac : 0)
    shade.material.emissiveIntensity = on ? 1.12 : 0
  }
  setLamp(true)
  return { bindActor, setLamp, update() { update?.() } }
}
