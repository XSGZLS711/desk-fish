// 用人物实际的世界坐标、房间光源和蒙皮法线计算反光。直接光、遮挡与天气来自同一帧。
// 眼白、瞳孔和脸颊仍使用画像本身的颜料，不对整张画面套色。
import * as T from 'three'
import {light as satin} from './portrait/hair/paint.mjs'

const common=`
  vec3 actorView=inverseTransformDirection(geometryViewDir,viewMatrix);
  vec3 bayDir=normalize(vec3(.173,.328,-.985));
  float sideRoll=1.-smoothstep(.16,.96,abs(dot(roomNormal,actorView)));
  float toBay=clamp(.46+.54*dot(roomNormal,bayDir),0.,1.);
  float wing=smoothstep(.75,2.08,abs(roomPoint.x));
  float through=smoothstep(-1.69,2.04,-roomPoint.z)*(1.-.79*wing);
  float upFacing=clamp(roomNormal.y*.43+.55,.0,1.);
  float underChin=1.-smoothstep(.025,.164,distance(roomPoint,chinBase));
  vec3 fromBay=dayMix.x*vec3(1.12,.57,.25)+dayMix.y*vec3(.12,.22,.66)+dayMix.z*vec3(.32,.53,.68);
  vec3 softFloor=dayMix.x*vec3(.36,.147,.071)+dayMix.y*vec3(.115,.052,.044)+dayMix.z*vec3(.127,.112,.10);
  vec3 reflected=softFloor*(1.-upFacing)*(.37+.33*through);
  reflected+=fromBay*(.026+.19*through)*toBay;
  vec3 brassLamp=vec3(.0);
  for(int i=0;i<6;i++){
    vec3 r=roomLamps[i].xyz-roomPoint;
    float attenuation=roomLamps[i].w/(1.+2.79*dot(r,r));
    float incidence=clamp(.36+.64*dot(roomNormal,normalize(r)),0.,1.);
    brassLamp+=attenuation*incidence*vec3(1.,.47,.153);
  }
  // 床侧间接光与海窗光分属两个方向，夜色下保留柔和的肤色反差。
  float fromBed=smoothstep(-.52,.92,dot(roomNormal,normalize(vec3(.78,.22,.36))));
  vec3 warmSide=vec3(.34,.158,.068)*(.19+.81*fromBed)*dayMix.y;
  vec3 moonSide=vec3(.038,.088,.21)*(1.-fromBed)*dayMix.y;
  reflected+=brassLamp*.54;
  reflected+=.64*warmSide+.46*moonSide;
  float readingPlace=smoothstep(.92,2.04,-roomPoint.z)*(1.-smoothstep(.9,1.665,abs(roomPoint.x)));
  float lampEdge=smoothstep(-.86,.61,dot(roomNormal,normalize(vec3(-1.,.48,.15))));
  vec3 readingPool=readingPlace*(1.-.44*dayMix.x)*lampEdge*vec3(.365,.147,.044);
  reflected+=.47*readingPool;
`
const face=`
  // 额前的软阴影从发根向眉梢散开。下颌与领边用活动骨骼的位置锚定。
  float bang=(1.-smoothstep(470.,558.,portrait.y))*(.76+.24*abs(portrait.x)/153.);
  float jaw=smoothstep(595.,676.,portrait.y);
  float cheek=smoothstep(34.,165.,abs(portrait.x));
  float volume=.78+.22*smoothstep(-.68,.83,dot(roomNormal,normalize(vec3(-.57,.78,.48))));
  vec3 climate=dayMix.x*vec3(.384,.27,.209)+dayMix.y*vec3(.174,.159,.175)+dayMix.z*vec3(.179,.191,.231);
  vec3 diffuse=climate+.612*totalDiffuse+reflected+.36*warmSide+.41*moonSide;
  diffuse*=volume*(1.-.26*bang-.24*jaw-.056*cheek);
  diffuse+=sideRoll*toBay*fromBay*(.14+.34*through);
  vec3 makeup=pow((pigment+.055)/1.055,vec3(2.4));
  outgoingLight=makeup*max(vec3(.039),diffuse);
`
const fiber=`
  float baySide=smoothstep(-.27,.93,dot(guide,bayDir));
  float lockEdge=pow(max(.0,edge),1.66)*(.67+.33*taper);
  float strength=lockEdge*(.13+.87*sideRoll)*(.15+.85*baySide)*(.59+.41*smoothArea);
  vec3 tint=vec3(1.24,.455,.137)*dayMix.x+vec3(.12,.24,.674)*dayMix.y+vec3(.18,.39,.57)*dayMix.z;
  outgoingLight+=tint*strength*(.38+.79*through);
  outgoingLight+=vec3(.048,.041,.136)*(.59*glint+.76*sheen)*(.62+.38*through);
  outgoingLight+=brassLamp*(.18+.82*sideRoll)*(.14+.35*edge);
  outgoingLight+=diffuseColor.rgb*reflected*.92;
  outgoingLight+=readingPool*(.041+.48*sideRoll)*(.56+.44*edge);
`
const cloth=`
  outgoingLight+=diffuseColor.rgb*(.031+reflected);
  outgoingLight*=1.-.31*underChin;
  outgoingLight+=sideRoll*(.038*fromBay*toBay*through+.066*brassLamp);
`
const skin=`
  outgoingLight=diffuseColor.rgb*(vec3(.170,.140,.117)+reflected*.72)+totalDiffuse*.713+totalSpecular*.12;
  outgoingLight+=(.072+.14*sideRoll)*toBay*through*fromBay;
`
const neck=`
  float jawFalloff=smoothstep(.27,.67,collarHeight);
  vec3 ambient=vec3(.193,.144,.102)*dayMix.x+vec3(.11,.109,.135)*dayMix.y+vec3(.124,.149,.176)*dayMix.z;
  outgoingLight=diffuseColor.rgb*(ambient+reflected*.57)+totalDiffuse*.81;
  outgoingLight*=1.-.204*jawFalloff-.051*underChin;
`
const iris=`
  // 保持眼睛里最浅的高光，眼白与浅色的虹膜跟着脸侧色温变化。
  float highlight=smoothstep(.80,.99,min(pigment.g,pigment.b));
  outgoingLight*=mix(vec3(.80,.779,.77)+.13*totalDiffuse+.19*reflected,vec3(1.04),highlight);
`
// 耳下两绺离脸越远，灯光越只分明暗，不改头发自己的颜色，和背后的半扎接得上。
const side=fiber+`
  float own=mix(.45,.74,1.-smoothstep(.35,1.25,strand.y));
  const vec3 weight=vec3(.2126,.7152,.0722);
  outgoingLight=mix(outgoingLight,diffuseColor.rgb*dot(outgoingLight,weight)/max(.0004,dot(diffuseColor.rgb,weight)),own);
`
const accent='outgoingLight*=vec3(.895)+.14*reflected;outgoingLight+=readingPool*(.045+.154*sideRoll);'

export function actorLight(scene){
  const fixtures=[]
  const chinBase={value:new T.Vector3()}
  const roomLamps={value:Array.from({length:6},()=>new T.Vector4(0,1,0,0))}
  const joint=scene.getObjectByName('Head')
  const position=new T.Vector3()
  scene.traverse(n=>{if(n.isPointLight)fixtures.push(n)})
  function update(){
    if(joint)chinBase.value.setFromMatrixPosition(joint.matrixWorld)
    for(let i=0;i<Math.min(fixtures.length,6);i++){
      const p=fixtures[i]
      position.setFromMatrixPosition(p.matrixWorld)
      roomLamps.value[i].set(position.x,position.y,position.z,p.visible?p.intensity:0)
    }
  }
  function apply(shader,kind){
    Object.assign(shader.uniforms,{chinBase,roomLamps})
    if(kind==='studio-neck'){
      shader.vertexShader='varying float collarHeight;\n'+shader.vertexShader.replace('#include <project_vertex>','collarHeight=uv.y;\n#include <project_vertex>')
      shader.fragmentShader='varying float collarHeight;\n'+shader.fragmentShader
    }
    const coat=kind==='studio-neck'?neck:(kind==='studio-hair'||kind==='studio-fringe')?fiber:kind==='studio-side'?side:kind==='studio-satin'?satin:kind==='studio-clothes'?cloth:kind==='studio-skin'?skin:
      kind==='studio-portrait-face'?face:kind==='studio-portrait-iris'?iris:accent
    shader.fragmentShader='uniform vec3 chinBase; uniform vec4 roomLamps[6];\n'+shader.fragmentShader
      .replace('vec3 moonDirection=vec3(.42,.7,-.84);','vec3 moonDirection=vec3(.173,.33,-.985);')
      .replace('float throughWindow=.86;','float throughWindow=.35+.64*smoothstep(-1.68,1.62,-roomPoint.z);')
      .replace('float lampOn=.60;','float lampOn=.33;')
      .replace('#include <opaque_fragment>',common+coat+'\n#include <opaque_fragment>')
  }
  return {update,apply}
}
