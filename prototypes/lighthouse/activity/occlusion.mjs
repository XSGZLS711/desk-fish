// 只在支撑人物的真实材质上计算厘米级遮蔽。脚、臀与发尾使用世界坐标，随起身或抬脚自然散开。
// 远离坐卧位置的材质只走一次区域判断，场景里没有悬在织物上的透明贴片。
import * as T from 'three'
// 离身体多近、压得多实。底图用同一段算哪些地方要重画。
const pars=`
  uniform vec3 supports[10];
  uniform float loadOnBed;
  float occlusionAt(vec3 p,vec3 o,vec3 axis) {
    vec3 k=(p-o)/axis;
    return max(0.,1.-dot(k,k));
  }
  float segmentShadow(vec3 p,vec3 a,vec3 b,vec3 axis){
    vec3 d=b-a;
    float m=clamp(dot(p-a,d)/max(.00001,dot(d,d)),0.,1.);
    return occlusionAt(p,a+m*d,axis);
  }
`
const squash=`
    float squash=.61*occlusionAt(loc,supports[0],vec3(.34,.215,.33));
    squash+=.34*segmentShadow(loc,supports[0],supports[1],vec3(.42,.277,.34));
    squash+=.39*occlusionAt(loc,supports[2],vec3(.336,.30,.34));
    squash+=.39*occlusionAt(loc,supports[3],vec3(.244,.33,.315));
    for(int j=0;j<2;j++){
      vec3 heel=supports[4+j],knee=supports[8+j];
      squash+=.41*segmentShadow(loc,heel,knee,vec3(.134,.148,.111));
      squash+=.64*occlusionAt(loc,heel,vec3(.128,.134,.111));
      squash+=.39*segmentShadow(loc,knee,supports[0],vec3(.174,.178,.146));
      squash+=.52*occlusionAt(loc,supports[6+j],vec3(.116,.12,.128));
    }
`
const joints=['Hips','Spine','Head','HairEnd','FootL','FootR','HandL','HandR','ShinL','ShinR']
export function fabricContact(scene){
  const bones=joints.map(name=>scene.getObjectByName(name))
  const p=joints.map(()=>new T.Vector3())
  const active={value:0}
  const offsets={value:p}
  const bookLight={value:1}
  function update(){
    if(!bones[0])return
    for(let i=0;i<p.length;i++)if(bones[i])p[i].setFromMatrixPosition(bones[i].matrixWorld)
    active.value=T.MathUtils.smoothstep(Math.max(-p[0].z,p[0].x),.95,1.45)
    const bulb=scene.getObjectByName('readingLamp')
    bookLight.value=bulb?Math.min(1,bulb.intensity/.58):1
  }
  function connect(shader){
    Object.assign(shader.uniforms,{supports:offsets,loadOnBed:active,bedLight:bookLight})
    shader.fragmentShader='uniform float bedLight;'+pars+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      bool windowSide=sampleWorld.z < -1.51 && sampleWorld.y<1.20 && abs(sampleWorld.x)<1.79;
      bool bedSide=sampleWorld.x>1.41 && abs(sampleWorld.z)<1.09 && sampleWorld.y<1.22;
      if(windowSide){
        float deskSide=smoothstep(-1.16,.16,dot(wallNormal,normalize(vec3(-1.,.62,.18))));
        outgoingLight+=diffuseColor.rgb * vec3(.176,.072,.023)*deskSide*(1.-.45*dayMix.x);
      }
      if(bedSide)outgoingLight*=mix(vec3(.77,.847,.96),vec3(1.),bedLight);
      if(loadOnBed>.001 && (windowSide || bedSide)){
        vec3 loc=sampleWorld;
        ${squash}        outgoingLight*=exp2(-1.105*min(2.4,squash)*loadOnBed);
      }
      #include <opaque_fragment>`)
  }
  return {connect,update,uniforms:{supports:offsets,loadOnBed:active},pressed:pars+`float pressed(vec3 loc){${squash}return squash;}
`}
}
