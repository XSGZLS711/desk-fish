// 取场景里的实际位置，近墙、灯池、窗台得到不同颜色的二次漫反射。
// 角色沿用原骨骼、发束曲面和脸部笔触，额外的暖边只在朝向窗光的一侧出现。
import * as T from 'three'
import {fabricContact} from './activity/occlusion.mjs'
import {actorLight} from './living-light.mjs'
const colors={value:new T.Vector3(1,0,0)}
const light=`
  vec3 wallNormal=inverseTransformDirection(normal,viewMatrix);
  {
  vec3 local=sampleWorld;
  float porch=smoothstep(.7,2.52,local.z);
  float windowLight=smoothstep(-.20,2.42,-local.z)*(1.-smoothstep(1.31,2.37,abs(local.x)));
  float opening=clamp(.48+.58*dot(wallNormal,vec3(.14,.1,-.97)),.14,1.);
  float clothShade=smoothstep(.05,.45,local.y);
  float raised=smoothstep(1.61,2.97,local.y);
  vec3 fromDesk=local-vec3(-1.928,.814,-.66);
  vec3 fromBed=local-vec3(1.87,.94,-.55);
  float pools=.78/(1.+2.*dot(fromDesk,fromDesk))+.62/(1.+2.3*dot(fromBed,fromBed));
  vec3 bounce=dayMix.x*vec3(.59,.30,.157)+dayMix.y*vec3(1.42,.59,.183)+dayMix.z*vec3(.75,.37,.21);
  vec3 coast=dayMix.x*vec3(.74,.36,.198)+dayMix.y*vec3(.11,.193,.49)+dayMix.z*vec3(.44,.499,.60);
  vec3 scattered=bounce*(pools*(.37+.31*clothShade)+.086*porch)+coast*windowLight*opening*.624;
  scattered+=raised*vec3(.11,.15,.24)*(.84+.16*dayMix.y);
  outgoingLight+=diffuseColor.rgb*(1.-metalnessFactor*.91)*scattered;
  // 透光带以外的曲面在梁脚、柜底和地角接收较少的二次反射。
  float rho=length(local.xz);
  float inside=1.-smoothstep(2.84,2.99,rho);
  float rim=smoothstep(2.27,2.71,rho);
  float floorCrease=1.-smoothstep(.0,.32,local.y);
  float eaves=smoothstep(1.73,2.1,local.y);
  float deskShelter=1.-smoothstep(.42,1.32,local.y);
  float deskRun=smoothstep(1.71,2.30,-local.x)*(1.-smoothstep(.9,1.16,abs(local.z)));
  float baseShade=deskRun*deskShelter*(1.-smoothstep(.23,.418,local.y));
  float room=smoothstep(-.08,0.,local.y)*inside;
  float wall=smoothstep(2.49,2.68,rho)*room;
  float edgeShade=room*(rim*(.315*floorCrease+.21*eaves)+.45*baseShade);
  outgoingLight*=clamp(1.-edgeShade,.372,1.);
  float stone=wall*(1.-smoothstep(.34,.89,abs(wallNormal.y)));
  vec3 cool=vec3(.24,.297,.395)+vec3(.034,.013,.065)*dayMix.y;
  outgoingLight*=mix(vec3(1.),cool,.796*stone*(1.-.396*windowLight));
  float floorShade=room*(1.-smoothstep(.021,.04,local.y));
  outgoingLight*=mix(vec3(1.),vec3(.78,.785,.861),floorShade);
  // 室内静物的近接触遮蔽只压在承重表面，不改变铜件、纸张和人物的基色。
  if(floorShade>.01){
    vec2 norm=local.xz-vec2(.30,2.13);
    float pouf=1.-smoothstep(.13,.346,length(norm));
    vec2 inner=vec2(smoothstep(2.14,2.49,rho),smoothstep(.17,.57,local.z));
    float side=1.-smoothstep(-2.178,-1.20,local.x);
    float caseFeet=smoothstep(1.55,1.932,local.z)*(1.-smoothstep(-1.03,-.71,local.x));
    outgoingLight*=max(.231,1.-floorShade*(.62*pouf+.36*caseFeet+.19*side));
  }
  }
`
// tiles 是阴影的小格，有就让每种材质先看小格再决定要不要取阴影贴图。
export function linkSurfaces(scene,tiles) {
  const seen=new Set(),actor=actorLight(scene),contact=fabricContact(scene)
  scene.traverse(node=>{
    const m=node.material
    if(!m?.isMeshStandardMaterial || seen.has(m))return
    seen.add(m)
    const old=m.onBeforeCompile,key=m.customProgramCacheKey()
    const kind=node.isSkinnedMesh?(m.name==='暖瓷颈部'?'studio-neck':key):'room'
    if(kind!=='room' && !kind.startsWith('studio-'))return
    m.customProgramCacheKey=()=>key+'-bay-'+kind
    m.onBeforeCompile=(shader,renderer)=>{
      old.call(m,shader,renderer)
      shader.uniforms.dayMix=colors
      shader.fragmentShader='uniform vec3 dayMix;\n'+shader.fragmentShader
      if(tiles){
        Object.assign(shader.uniforms,tiles)
        shader.fragmentShader='#define SHADOW_TILES\nuniform highp sampler2D sunTiles,lampTiles;\n'+shader.fragmentShader
      }
      if(kind!=='room')return actor.apply(shader,kind)
      if(kind==='room'){
        shader.vertexShader='varying vec3 sampleWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          sampleWorld=(modelMatrix*vec4(transformed,1.)).xyz;
          #include <project_vertex>`)
        shader.fragmentShader='varying vec3 sampleWorld;\n'+shader.fragmentShader
      }
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',light+'\n#include <opaque_fragment>')
      contact.connect(shader)
    }
  })
  return {contact,update({sunset,night,rain}){colors.value.set(sunset,night,rain);actor.update();contact.update()}}
}
