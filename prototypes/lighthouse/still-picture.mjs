// 镜头停着的时候，屋里大半东西每一帧都一样。不动的只画一次，存成底图，每帧铺上，再画她、海、天和会动的。
// 她的影子新盖住的地方、她压着的被褥会变，这些地方从底图上挖掉，照常重画。画出来和整屋重画的一样。
import * as T from 'three'
import {sheet} from './quad.mjs'
import {diary,ledger,shape} from './ledger.mjs'
import {depthFirst,loose} from './depth-first.mjs'

// 灯、不动的、会动的各占一个图层，分几遍画。主画面的相机和点选只看第 0 层，不受影响。
const LAMPS=26,FIXED=27,LIVE=28

// 铺底图。灯笼一直在忽明忽暗，按现在的亮度在两张底图之间取。
// 要重画的地方写上原来的深度，不动的东西再画过来，只有最前面那一层会重新算光。其余写成最近，全都挡掉。
const spread=pressed=>`
uniform sampler2D here,there;
uniform highp sampler2D depths,sunTiles,lampTiles;
uniform float glow;
uniform mat4 toWorld,toSun,toLamp;
${pressed}
// 旁边有没有新盖上来的影子，比这一点离灯更近。
bool shaded(highp sampler2D tiles,vec4 p,float slack){
  vec3 at=p.xyz/p.w;
  return p.w>0.&&at==clamp(at,0.,1.)&&texture2D(tiles,at.xy).w<at.z+slack;
}
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);
  float depth=texelFetch(depths,at,0).r;
  gl_FragColor=mix(texelFetch(here,at,0),texelFetch(there,at,0),glow);
  gl_FragDepth=0.;
  if(depth<1.){
    vec4 p=toWorld*vec4(vec3(coord,depth)*2.-1.,1.);
    p/=p.w;
    bool fresh=shaded(sunTiles,toSun*p,.002)||shaded(lampTiles,toLamp*p,.01)||loadOnBed>.001&&pressed(p.xyz)>0.;
    if(fresh)gl_FragDepth=depth;
  }
}`
// 不动的都画完了，再把真正的深度还回去，后面的她、海和光晕才知道自己在前还是在后。
const settle=`
uniform highp sampler2D depths;
void main(){gl_FragDepth=texelFetch(depths,ivec2(gl_FragCoord.xy),0).r;}`
const plain=T.Object3D.prototype.onBeforeRender
// 骨骼带着走的、透明的、着色器自己会动的，一直当会动的。
const fluid=o=>!o.isMesh||o.isSkinnedMesh||o.onBeforeRender!==plain||loose(o)
// 两样东西正好交叉在同一个深度时，后画的留下。不动的总排在会动的前面，整屋重画和铺底图才会留下同一个。
const late=o=>o.layers.isEnabled(FIXED)?0:1
const queue=(a,b)=>late(a.object)-late(b.object)||a.renderOrder-b.renderOrder||a.material.id-b.material.id||a.z-b.z||a.id-b.id

// 材质里的一个数、颜色、向量或贴图。
function value(v,put) {
  if(typeof v!=='object'||!v)put(v)
  else if(v.isTexture){put(v.id);put(v.version);put(v.offset.x);put(v.offset.y);put(v.repeat.x);put(v.repeat.y);put(v.rotation)}
  else if(v.isColor){put(v.r);put(v.g);put(v.b)}
  else if(v.isVector2||v.isVector3||v.isVector4){put(v.x);put(v.y);put(v.z);put(v.w)}
}

// 返回 draw(target)，代替整屋画一遍。shadows、tiles、contact 是影子的底图、影子的小格和坐卧的压痕，
// 前两样要 WebGL 2 和浮点画布，缺了就照原来的画。
export function stillPicture(renderer,scene,camera,{shadows,tiles,contact}) {
  const show=target=>{renderer.setRenderTarget(target);renderer.render(scene,camera)}
  if(!shadows||!tiles)return show
  const paint=depthFirst(renderer,scene,camera)
  renderer.setOpaqueSort(queue)
  const lights=[]
  scene.traverse(o=>{if(o.isLight){o.layers.enable(LAMPS);lights.push(o)}})
  const lantern=lights.find(l=>l.userData.breathes),sun=lights.find(l=>l.isDirectionalLight&&l.castShadow),lamp=lights.find(l=>l.isSpotLight&&l.castShadow)
  const {supports,loadOnBed}=contact.uniforms,steady=new Set([supports,loadOnBed,...Object.values(tiles.uniforms)])
  const usual={...T.ShaderLib.physical.uniforms,...T.ShaderLib.basic.uniforms}
  let frame=0
  // 一种材质每帧只看一遍，里面的数变过就换个号。画面里另外加进去的数也算，压痕和小格除外，那些由挖洞管。
  const inks=new Map()
  function ink(m) {
    let r=inks.get(m)
    if(!r)inks.set(m,r={log:diary(),frame:0,mark:0})
    if(r.frame!==frame){
      r.frame=frame
      if(r.version!==m.version||!r.boxes){
        const {uniforms}=renderer.properties.get(m)
        r.version=m.version
        r.keys=Object.keys(m).filter(k=>m[k]!==null&&(typeof m[k]==='number'||typeof m[k]==='boolean'||m[k].isTexture||m[k].isColor||m[k].isVector2))
        r.boxes=uniforms&&Object.keys(uniforms).filter(k=>!(k in usual)&&!steady.has(uniforms[k])).map(k=>uniforms[k])
      }
      r.log.put(m.version)
      for(const k of r.keys)value(m[k],r.log.put)
      if(r.boxes)for(const box of r.boxes)value(box.value,r.log.put)
      if(r.log.close())r.mark++
    }
    return r.mark
  }
  function look(o,put) {
    shape(o,put)
    const {attributes}=o.geometry
    for(const k in attributes){const a=attributes[k];put((a.data??a).version)}
    put(o.instanceColor?.version);put(o.renderOrder);put(o.receiveShadow)
    if(Array.isArray(o.material))for(const m of o.material)put(ink(m))
    else put(ink(o.material))
  }
  const survey=ledger({layers:[FIXED,LIVE],picks:o=>o.layers.isEnabled(0),alive:fluid,look})
  const eye=diary(),mood=diary()
  function watch(target) {
    // 只差百万分之一，画面上不到千分之二个像素，当作没动。
    for(const m of [camera.matrixWorldInverse,camera.projectionMatrix])for(const v of m.elements)eye.put(Math.round(v*1e6))
    eye.put(target.width);eye.put(target.height)
    return eye.close()
  }
  function feel() {
    value(scene.background,mood.put);mood.put(scene.environment?.id)
    for(const l of lights){
      mood.put(l.visible);if(l!==lantern)mood.put(l.intensity)
      value(l.color,mood.put);value(l.groundColor,mood.put)
      mood.put(l.distance);mood.put(l.angle);mood.put(l.penumbra);mood.put(l.decay)
      for(const o of [l,l.target])if(o)for(let i=12;i<15;i++)mood.put(o.matrixWorld.elements[i])
    }
    return mood.close()
  }
  const make=(w,h,options)=>new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,...options})
  // here 是存底图那一刻的亮度，there 是灯笼换一个亮度的样子。光是相加的，中间的亮度都能由这两张算出来。
  const depthTexture=new T.DepthTexture(1,1,T.FloatType),dot=make(1,1,{depthBuffer:false})
  const here=make(1,1,{depthTexture}),there=make(1,1,{depthTexture})
  // ready 是存好了几张，calm 是镜头和灯光停了几帧。
  let level=0,far=0,ready=0,calm=0,seen=0,revision=0
  const uniforms={here:{value:here.texture},there:{value:null},depths:{value:depthTexture},glow:{value:0},supports,loadOnBed,...tiles.uniforms,
    toWorld:{value:new T.Matrix4()},toSun:{value:sun.shadow.matrix},toLamp:{value:lamp.shadow.matrix}}
  const deep={depthWrite:true,depthTest:true}
  const lay=sheet(renderer,spread(contact.pressed),uniforms,{...deep,depthFunc:T.AlwaysDepth})
  const back=sheet(renderer,settle,{depths:uniforms.depths},{...deep,depthFunc:T.GreaterDepth,colorWrite:false})
  function pass(layer,target,draw=show) {
    camera.layers.mask=1<<LAMPS|1<<layer
    draw(target)
  }
  // 底图里没有她投的影子，也没有她压出来的暗处。
  function keep(target,strength) {
    const load=loadOnBed.value,now=lantern?.intensity
    loadOnBed.value=0
    if(lantern)lantern.intensity=strength
    try{shadows.bare(()=>pass(FIXED,target,paint))}
    finally{
      loadOnBed.value=load
      if(lantern)lantern.intensity=now
    }
  }
  function layers(target) {
    const {width:w,height:h}=target,strength=lantern?.intensity??0
    // 影子的底图换过，画面的底图也跟着换。
    if(revision!==shadows.revision){revision=shadows.revision;ready=0}
    here.setSize(w,h);there.setSize(w,h)
    if(!ready){level=strength;far=level>.1?0:1;keep(here,level);ready=1}
    else if(ready===1&&strength!==level){keep(there,far);ready=2}
    uniforms.there.value=(ready===2?there:here).texture
    uniforms.glow.value=ready===2?(strength-level)/(far-level):0
    uniforms.toWorld.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
    lay(target)
    scene.background=null;renderer.autoClear=false
    pass(FIXED,target)
    back(target)
    pass(LIVE,target,paint)
  }
  return target=>{
    const {shadowMap,autoClear}=renderer,{autoUpdate}=shadowMap,{background,matrixWorldAutoUpdate}=scene,{mask}=camera.layers
    scene.updateMatrixWorld()
    scene.matrixWorldAutoUpdate=false
    try{
      frame++
      calm=watch(target)?0:calm+1
      if(calm){
        // 刚停下的头两帧手头没有底图，停着的东西马上都收进来。
        const version=survey(scene,calm<3)
        if(version!==seen){seen=version;ready=0}
        if(feel())calm=0
      }
      // 先把影子画好，再画颜色时就不会重画，也知道底图上哪些地方要重画。
      if(calm===2)shadows.soon()
      pass(LAMPS,dot)
      shadowMap.autoUpdate=false
      // 镜头、灯和天色在变，就整屋重画。停下的头一帧还看不出谁在动，下一帧再存底图。
      if(calm<2){ready=0;camera.layers.mask=mask;paint(target)}
      else layers(target)
    }finally{
      Object.assign(scene,{background,matrixWorldAutoUpdate})
      renderer.autoClear=autoClear;shadowMap.autoUpdate=autoUpdate;camera.layers.mask=mask
    }
  }
}
