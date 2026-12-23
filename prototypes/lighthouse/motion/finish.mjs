import * as T from 'three'
import {weave,sheen,pleatedNormal,peach} from '../portrait/satin.mjs'
import * as satin from '../portrait/hair/paint.mjs'
// 用材质自身的坐标顺着发丝留细线，让窗光、灯光分别决定哪一侧亮起。depth 是细线画多深。
const hair = depth => /* glsl */ `
  float crown = smoothstep(.30, 1.24, strand.y);
  diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.87,.815,.652), vec3(.049,.058,.164), crown * .68);
  // 顺着卷束的弧面分出宽窄不一的笔触，镜头拉远时先淡去细线。
  float flow = foldAcross * (.58 + .26 * crown) + .34 * strand.x + .046 * sin(3.4 * strand.y + strand.x);
  float width = fwidth(flow);
  float brush = sin(flow * 11. + strand.y) * .073 * (1. - smoothstep(.044,.18,width))
    + sin(flow * 45. + .79 * sin(flow * 11.)) * .077 * (1. - smoothstep(.012,.059,width));
  brush *= smoothstep(-1.47,.17,strand.y) * .71 + .29;
  brush *= ${depth};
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
  float warmEdge = lampOn * smoothstep(-.14,.87,dot(guide,normalize(toShade))) * (1./(1.+4.*dot(toShade,toShade)));
  // 发束边缘收深。大弧面留宽而柔的缎光，法线突变的窄边滤去亮点。
  float lock = smoothstep(.025,.81,abs(dot(roomNormal,view)));
  float smoothArea = 1. - smoothstep(.16,.94,length(fwidth(roomNormal)));
  vec3 halfRay = normalize(view + .79 * normalize(moonDirection));
  float sheen = smoothstep(.56,.981,dot(roomNormal,halfRay)) * (.58 + .42 * throughWindow);
  // 高光只留在弧面朝光的一侧。发顶及发尾分别衰减，避免在后脑围出横向的一整圈。
  float crest = 1. - smoothstep(.04,.42,abs(foldAcross - .21 + .14 * sin(strand.y * 2.6 + strand.x)));
  float taper = smoothstep(-1.51,-.18,strand.y) * (1. - smoothstep(2.08,2.64,strand.y));
  float light = .23 + .36 * sheen + .41 * skyEdge;
  // 沿束切线产生非对称光带。两绺的亮面随观察方向错开，根部和沟底留冷色。
  float stroke=sin(strand.x*5.7+2.8*strand.z+1.6*strand.y);
  float flash=dot(roomNormal,halfRay)-.113*stroke;
  float ribbon=exp(-14.*(flash-.71)*(flash-.71));
  float glint=crest*taper*light*(.72+1.77*brush)+ribbon*(.58+.31*stroke)*(.45+.55*taper);
  outgoingLight = .743 * totalDiffuse + diffuseColor.rgb * vec3(.108,.095,.131);
  outgoingLight += vec3(.032,.047,.096) * (.32 * sheen + glint) * lock * smoothArea;
  outgoingLight *= .69 + .31 * lock;
  float contour = (.093 + .907 * edge) * (.47 + .53 * smoothstep(.75,1.,crown));
  outgoingLight += contour * (vec3(.053,.134,.264) * skyEdge + vec3(.40,.192,.082) * warmEdge);
  // 亮带随发顶弧度断开，在扭转处露出偏紫的一段侧光。
  float slope=strand.y-.12*stroke+.09*foldAcross+.14*dot(roomNormal,view);
  float combLight=exp(-15.*(slope-1.968)*(slope-1.968))*(.37+.63*smoothstep(-.5,.59,stroke));
  outgoingLight+=vec3(.041,.023,.078)*combLight*lock*smoothArea*(.61+sheen+1.45*brush);
  outgoingLight+=vec3(.011,.004,.021)*crown*(.34+.63*lock);
  outgoingLight += vec3(.024,.011,.004) * warmEdge;
`


// 缎面按裁片编号画褶子，23 是胸前的领结。脑后那只借它的画法，用小数区分开。
const backBow=23.2
// 沿用小屋的发丝笔触、头部轮廓和手绘五官。光量来自圆屋自身的场景光。
function tint(kind) {
  if(kind==='fin') return 'outgoingLight=totalDiffuse*.79+diffuseColor.rgb*vec3(.15,.17,.235)+.065*totalSpecular+vec3(.014,.021,.047)*pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),2.);'
  if(kind==='skin') return peach
  if(kind==='hair'||kind==='side') return rim
  if(kind==='satin') return satin.finish
  if(kind==='woven') return sheen
  if(kind==='clothes') return 'outgoingLight = totalDiffuse*.73 + diffuseColor.rgb*vec3(.138,.14,.16) + totalSpecular*.26;'
  const ink=kind==='portrait-iris' || kind==='portrait-dot'
  return 'outgoingLight *= mix(vec3(1.), totalDiffuse*vec3(.58,.57,.54)+vec3(.42,.39,.38), '+(ink?'.35':'.86')+');'
}
function finish(material,kind,uniforms) {
  const draw = material.onBeforeCompile
  material.customProgramCacheKey = () => 'studio-'+kind
  material.onBeforeCompile = (shader, renderer) => {
    draw(shader,renderer)
    Object.assign(shader.uniforms,uniforms)
    // 笑起来时下眼睑托起虹膜，眼睛仍保留圆润的下缘。
    if(kind==='portrait-iris')shader.fragmentShader=shader.fragmentShader
      .replace('return mix(white,iris,oval(uv,vec2(1.)));',`
        float xSide=abs(original.x)*.005;
        float backRim=1.124-.52*(xSide-.55)+.085*((701.-original.y)*.005-.8)-original.z*.005;
        float behind=smoothstep(.485,.522,xSide)*smoothstep(0.,.011,backRim);
        return mix(white,iris,oval(uv,vec2(1.))*(1.-behind));`)
      .replace('543.6 + 6.9 * reading - 2.5 * notice','541.6 + 6.9 * reading - 3.2 * notice - 7.4 * delight - 4.2 * laugh')
      .replace('vec2(39.6,37.5)','(vec2(39.6,37.5)*(1. - .083*delight - .042*laugh))')
    const locks=kind==='hair'||kind==='side',cloth=kind==='woven',silk=kind==='satin'
    const strand=locks?'varying vec3 strand; varying float foldAcross; uniform vec3 headCenter,nape;\n':cloth?'varying vec3 seamLocal; varying float softEdge,cutID;\n':kind==='skin'?'varying vec3 seamLocal;\n':silk?satin.varyings:''
    shader.vertexShader='varying vec3 roomPoint;\n'+strand+(cloth?'attribute float tailoringPiece;\n':silk?satin.attributes:'')+shader.vertexShader
      .replace('#include <skinnormal_vertex>',silk?satin.flattened:'#include <skinnormal_vertex>')
      .replace('#include <project_vertex>',`
      roomPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      ${locks?`
        strand=position;
        vec2 across=vec2(.35+abs(position.z),position.x*(1.-2.*smoothstep(-.55,.73,position.z)));
        foldAcross=dot(normal.xz,normalize(across));
      `:cloth?`
        seamLocal=position;cutID=tailoringPiece;softEdge=smoothstep(.52,.78,length(position.xz-vec2(.0,.48)));
        // 脑后的蝴蝶结是胸前那只放大、转到背后做的，褶子按胸前那只的位置画。
        if(abs(cutID-${backBow})<.05)seamLocal=vec3(-position.x,position.y-1.478,-1.328-position.z)/2.05+vec3(0.,.03,.92);
      `:kind==='skin'?'seamLocal=position;':silk?satin.vertex:''}
      #include <project_vertex>
    `)
    shader.fragmentShader='varying vec3 roomPoint; uniform vec3 lampCenter;\n'+strand+(silk?satin.paint:'')+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+(locks?hair(kind==='side'?'.4':'1.'):cloth?weave:''))
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+(cloth?pleatedNormal:''))
      .replace('#include <opaque_fragment>',`
        vec3 roomNormal=inverseTransformDirection(normal,viewMatrix);
        ${locks?`
          vec3 moonDirection=vec3(.42,.7,-.84);
          float throughWindow=.86;
          float lampOn=.60;
        `:''}
        ${tint(kind)}
        #include <opaque_fragment>
      `)
  }
}
export function shadeActor(rig,layout) {
  const uniforms={
    headCenter:{value:new T.Vector3()},nape:{value:new T.Vector3()},
    lampCenter:{value:new T.Vector3(...layout.lamp)},
  }
  const seen=new Map()
  let ribbon
  rig.root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    // 腰结在手臂后方，借长发的冷色暗部把白丝带与裸露前臂区分开。
    let m=mesh.material
    if(/^(08|26)__/.test(mesh.name)){
      if(!ribbon) {
        ribbon=m.clone()
        ribbon.color.multiply(new T.Color(.41,.49,.72))
      }
      m=ribbon
    }
    if(/^(缎面|蕾丝|棉布)/.test(m.name)){
      const index=mesh.name==='脑后蝴蝶结'?backBow:Number.parseInt(mesh.name,10)||0
      const sheet=new Float32Array(mesh.geometry.attributes.position.count).fill(index)
      mesh.geometry.setAttribute('tailoringPiece',new T.BufferAttribute(sheet,1))
    }
    if(!seen.has(m)){
      if(m.isMeshBasicMaterial){
        const paper=new T.MeshStandardMaterial({side:m.side,roughness:1})
        paper.onBeforeCompile=m.onBeforeCompile
        finish(paper,m.customProgramCacheKey(),uniforms)
        seen.set(m,paper)
      }else{
        const skin=m.name.startsWith('暖瓷')
        if(skin)m.emissive.setHex(0)
        const soft=/^(缎面|蕾丝|棉布)/.test(m.name)
        if(soft)m.roughness=.84
        finish(m,skin?'skin':m.name.startsWith('鳍耳')?'fin':m.name.startsWith('夜蓝')?'hair':m.name.startsWith('侧发')?'side':m.name.startsWith('缎发')?'satin':soft?'woven':'clothes',uniforms)
        seen.set(m,m)
      }
    }
    mesh.material=seen.get(m)
    mesh.material.shadowSide=T.BackSide
  })
  return ()=>{
    uniforms.headCenter.value.set(0,1.04,0).applyMatrix4(rig.bones.Head.matrixWorld)
    uniforms.nape.value.setFromMatrixPosition(rig.bones.Hair.matrixWorld)
  }
}
