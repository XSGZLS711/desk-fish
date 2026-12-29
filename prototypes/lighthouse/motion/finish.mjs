// 上色之前先备好要用的量：每一点在模型上、在屋里的位置，布上的褶子和针脚，头发哪里鼓哪里是缝。颜色和明暗由 living-light.mjs 照屋里的光定。
import * as T from 'three'
import {comb} from '@desk/desktop3d/comb.mjs'
import {thread} from '@desk/desktop3d/strands.mjs'
import {weave,pleatedNormal} from '../portrait/satin.mjs'
import {gloss} from '../portrait/gloss.mjs'
import {carve} from '../portrait/relief.mjs'

// 缎面按裁片编号画褶子，23 是胸前的领结。脑后那只借它的画法，用小数区分开。
const backBow=23.2
// 每一样在顶点着色器里多交出什么：先声明，再赋值。seamLocal 是模型上的位置，每样都有。
const carried={
  woven:['varying float softEdge,cutID;',`
    cutID=tailoringPiece;softEdge=smoothstep(.52,.78,length(position.xz-vec2(.0,.48)));
    // 脑后的蝴蝶结是胸前那只放大、转到背后做的，褶子按胸前那只的位置画。
    if(abs(cutID-${backBow})<.05)seamLocal=vec3(-position.x,position.y-1.478,-1.328-position.z)/2.05+vec3(0.,.03,.92);`],
  neck:['varying float collarHeight;','collarHeight=uv.y;'],
  hair:['varying float inCleft;','inCleft=cleft;'],
  fin:['varying vec4 plumeAt;','plumeAt=plume;'],
}
// 每个顶点上另外记着的数，这里读进来。
const noted={woven:'float tailoringPiece',hair:'float cleft',fin:'vec4 plume'}
// 脸不按一粒一粒的面受光，换成一个光滑的蛋形，眼皮的褶、眼角的小碎片就不会脏。两侧往里收一点，藏在鬓发底下。
const egg=`
  #include <morphnormal_vertex>
  objectNormal=normalize((position-vec3(0.,.98,.22))/vec3(1.08,1.16,1.));`
// 脸上有几小片是背面朝外的，引擎会把它们的朝向反过来，边上就冒出几个亮点。蛋形没有背面。
const eggshell='normal=normalize(vNormal);\n'
const tuck=`
  transformed.z-=.055*smoothstep(.735,.80,abs(position.x))*(1.-smoothstep(1.105,1.305,position.y))*smoothstep(.505,.705,position.y);
  #include <skinning_vertex>`

function finish(material,kind,uniforms) {
  const draw=material.onBeforeCompile,[declared='',given='']=carried[kind]??[]
  material.customProgramCacheKey=()=>'studio-'+kind
  // 她的颜色在 living-light.mjs 里就定了，不再过房间的色调曲线，见 optics.mjs。
  material.toneMapped=false
  // 平涂的那几样用不着这些。
  if(!material.isMeshStandardMaterial)return
  const varyings='varying vec3 roomPoint,seamLocal;\n'+declared+'\n'
  material.onBeforeCompile=(shader,renderer)=>{
    draw(shader,renderer)
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader=varyings+(noted[kind]?`attribute ${noted[kind]};\n`:'')+shader.vertexShader
      .replace('#include <project_vertex>',`
        roomPoint=(modelMatrix*vec4(transformed,1.)).xyz;
        seamLocal=position;
        ${given}
        #include <project_vertex>`)
    if(kind==='face')shader.vertexShader=shader.vertexShader.replace('#include <morphnormal_vertex>',egg).replace('#include <skinning_vertex>',tuck)
    if(kind==='hair'){
      thread(shader,material)
      shader.fragmentShader='uniform vec3 headCenter,nape,herLeft,ahead,aloft,lamp;\n'+gloss(shader.fragmentShader)
    }
    shader.fragmentShader=varyings+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+(kind==='woven'?weave:''))
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+(kind==='woven'?pleatedNormal:kind==='face'?eggshell:''))
      .replace('#include <opaque_fragment>',`
        vec3 roomNormal=inverseTransformDirection(normal,viewMatrix);
        #include <opaque_fragment>`)
  }
}
// 模型自己的材质名字的头两个字，对应哪一样。
const kinds={暖瓷:'skin',鳍耳:'fin',夜蓝:'hair',缎面:'woven',蕾丝:'woven',漆皮:'shoe'}
export function shadeActor(rig) {
  // ahead、aloft 是她的脸和头顶朝哪边，lamp 是屋里最亮的光从哪边来，和脸上用的是同一个，见 portrait/lamp.mjs。
  const uniforms={headCenter:{value:new T.Vector3()},nape:{value:new T.Vector3()},herLeft:{value:new T.Vector3()},ahead:{value:new T.Vector3()},aloft:{value:new T.Vector3()},lamp:{value:rig.lamp}}
  const seen=new Map()
  // 同一种料子，换个颜色另存一份，几块用同一种的合用。
  const dyed=new Map(),dye=(material,name,...color)=>{
    if(!dyed.has(name)){
      const own=material.clone()
      own.color.multiply(new T.Color(...color))
      dyed.set(name,own)
    }
    return dyed.get(name)
  }
  rig.root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    let m=mesh.material
    // 腰结在手臂后方，借长发的冷色暗部把白丝带与裸露前臂区分开。
    if(/^(08|26)__/.test(mesh.name))m=dye(m,'腰结',.41,.49,.72)
    // 耳根的蝴蝶结别在头发跟前，颜色又和头发挨着，屋里暗下来要亮一点才看得出来。
    if(/耳蝴蝶结$/.test(mesh.name))m=dye(m,'耳根',1.42,1.46,1.36)
    // 领口里那片内衬也是布，没有裁片编号。
    const kind=m.isMeshBasicMaterial?m.customProgramCacheKey().split('-')[1]:m.name==='暖瓷颈部'?'neck':m.name==='neck_Poplin'?'woven':kinds[m.name.slice(0,2)]??'trinket'
    if(kind==='woven'){
      const index=mesh.name==='脑后蝴蝶结'?backBow:Number.parseInt(mesh.name,10)||0
      const sheet=new Float32Array(mesh.geometry.attributes.position.count).fill(index)
      mesh.geometry.setAttribute('tailoringPiece',new T.BufferAttribute(sheet,1))
    }
    if(kind==='hair'){carve(mesh.geometry);comb(mesh.geometry)}
    if(!seen.has(m)){
      let own=m
      // 脸原来是平涂的，换成受光的材质，画法照旧。
      if(kind==='face'){
        own=new T.MeshStandardMaterial({side:m.side,roughness:1})
        own.onBeforeCompile=m.onBeforeCompile
        own.fringe=m.fringe
        own.drift=m.drift
        // 太阳照着时，刘海落在额头上的影子边要软，清楚一点就是几道灰印，像脏了。
        own.defines.SOFTEST='8.'
      }
      if(kind==='skin')own.emissive.setHex(0)
      if(kind==='woven')own.roughness=.84
      // 鳍耳和皮鞋是滑的，灯在上面照得出光点。鳍耳是软的，光要散一点，太利就像塑料壳。
      if(kind==='fin')Object.assign(own,{roughness:.46,specularIntensity:.7})
      if(kind==='shoe')Object.assign(own,{roughness:.36,specularIntensity:.8})
      finish(own,kind,uniforms)
      seen.set(m,own)
    }
    mesh.material=seen.get(m)
    mesh.material.shadowSide=T.BackSide
  })
  return ()=>{
    uniforms.headCenter.value.set(0,1.04,0).applyMatrix4(rig.bones.Head.matrixWorld)
    uniforms.nape.value.setFromMatrixPosition(rig.bones.Hair.matrixWorld)
    uniforms.herLeft.value.setFromMatrixColumn(rig.root.matrixWorld,0).normalize()
    uniforms.ahead.value.setFromMatrixColumn(rig.bones.Head.matrixWorld,2).normalize()
    uniforms.aloft.value.setFromMatrixColumn(rig.bones.Head.matrixWorld,1).normalize()
  }
}
