// 太阳和画灯每帧都要从自己的方向把整间屋子画一遍，才知道影子落在哪。屋里大半东西不动，
// 不动的只画一次，存成底图。每帧先拷回底图，再画会动的。颜色和深度一起拷，结果和全部重画一样。
// 太阳那张有四百多万个点，整张拷一遍，Mac 上每帧要多花半毫秒多，所以只拷会动的东西上一帧待过的那一块。
import * as T from 'three'

// 只给阴影用的两个图层。主画面的相机和点选只看第 0 层，不受影响。
export const STILL=29,MOVING=30
// 停稳这么多帧才并回底图。走走停停的东西留在外面，省得为它反复重画整张底。
const REST=90,BATCH=30
// 从太阳那边看过去，她的头发、裙子和鞋最多超出所有骨头围成的框 13 厘米，走坐躺都量过。留将近一倍。
const LOOSE=.25

// 一件东西的影子由这些决定。有一样变了，底图里的那份就过时了。
function changed(o,log) {
  let n=0,news=false
  const put=v=>{if(log[n]!==v){log[n]=v;news=true}n++}
  const {geometry:g,material}=o,p=g.attributes.position
  for(const v of o.matrixWorld.elements)put(v)
  put(g.id);put((p.data??p).version);put(g.index?.version);put(g.drawRange.start);put(g.drawRange.count)
  put(o.count);put(o.instanceMatrix?.version)
  for(const m of Array.isArray(material)?material:[material]){put(m.id);put(m.visible)}
  for(const v of o.morphTargetInfluences??[])put(v)
  if(log.length!==n){log.length=n;news=true}
  return news
}

// 记着每件投影的东西上一帧的样子，分成不动的和会动的两层。返回会动的那几件和底图的版本号，号变了就要重画底图。
export function ledger({rest=REST,batch=BATCH}={}) {
  const known=new Map(),movers=[]
  let frame=0,version=1
  const put=(o,r,still)=>{
    if(r.still===still)return
    if(r.still||still)version++
    r.still=still
    o.layers.disable(still?MOVING:STILL);o.layers.enable(still?STILL:MOVING)
  }
  function visit(o) {
    // 藏起来的不投影子，和引擎的规矩一样，连同它下面的都跳过。
    if(!o.visible)return
    if((o.isMesh||o.isLine||o.isPoints)&&o.castShadow){
      const fresh=!known.has(o)
      if(fresh)known.set(o,{log:[],at:frame})
      const r=known.get(o),news=changed(o,r.log)
      // 骨骼带着走的和自带深度材质的，形状在显卡里才算出来，一直当会动的。
      const alive=o.isSkinnedMesh||!!o.customDepthMaterial
      if(news)r.at=frame
      if(alive)put(o,r,false)
      // 刚开门时先都当不动的，下一帧就知道哪些在动。后来才出现的先当会动的。
      else if(fresh)put(o,r,frame===1)
      else if(news)put(o,r,false)
      else if(!r.still&&frame-r.at>=rest&&frame%batch===0)put(o,r,true)
      r.seen=frame
      if(!r.still)movers.push(o)
    }
    for(const child of o.children)visit(child)
  }
  return scene=>{
    frame++
    movers.length=0
    visit(scene)
    for(const [o,r] of known)if(r.seen!==frame){known.delete(o);if(r.still)version++}
    return {version,movers}
  }
}

// 会动的东西的影子最多落到贴图的哪一块：左、下、宽、高，单位是贴图上的点。
// 带骨骼的照骨头此刻在哪算，别的照外接球，谁改了顶点谁管好自己的球。有一件说不准多大就返回空，当成整张。
export function cover({isDirectionalLight,shadow},movers) {
  if(!isDirectionalLight)return null
  const m=shadow.matrix.elements,{width,height}=shadow.map,ball=new T.Sphere(),counted=new Set()
  const wide=Math.hypot(m[0],m[4],m[8]),tall=Math.hypot(m[1],m[5],m[9])
  let left=1,right=0,low=1,high=0
  const reach=(x,y,z,far)=>{
    const u=m[0]*x+m[4]*y+m[8]*z+m[12],v=m[1]*x+m[5]*y+m[9]*z+m[13]
    left=Math.min(left,u-far*wide);right=Math.max(right,u+far*wide)
    low=Math.min(low,v-far*tall);high=Math.max(high,v+far*tall)
  }
  for(const o of movers){
    const {geometry:g,skeleton}=o
    if(skeleton){
      if(counted.has(skeleton))continue
      counted.add(skeleton)
      for(const {matrixWorld:{elements:e}} of skeleton.bones)reach(e[12],e[13],e[14],LOOSE)
      continue
    }
    if(!o.isMesh||o.isInstancedMesh||o.customDepthMaterial||o.morphTargetInfluences?.length)return null
    if(!g.boundingSphere)g.computeBoundingSphere()
    const {center,radius}=ball.copy(g.boundingSphere).applyMatrix4(o.matrixWorld)
    reach(center.x,center.y,center.z,radius)
  }
  // 斜边只盖到半个点的也会画上，四周各多留一点。
  const from=(a,n)=>Math.max(0,Math.floor(a*n)-1),to=(b,n)=>Math.min(n,Math.ceil(b*n)+1)
  const x=from(left,width),y=from(low,height)
  return new T.Vector4(x,y,Math.max(0,to(right,width)-x),Math.max(0,to(high,height)-y))
}

// 返回一个函数，每帧画之前叫一次，保证接着。拷底图要 WebGL 2，没有就照引擎原来的画。
export function stillShadows(renderer) {
  if(!renderer.capabilities.isWebGL2)return ()=>{}
  const survey=ledger(),bases=new Map()
  const only=n=>{const layers=new T.Layers();layers.set(n);return {layers}}
  const still=only(STILL),moving=only(MOVING)
  let paint
  function copy(from,to,part) {
    const {state,properties}=renderer,gl=renderer.getContext()
    const {x,y,z:w,w:h}=part??new T.Vector4(0,0,from.width,from.height),box=[x,y,x+w,y+h]
    state.bindFramebuffer(gl.READ_FRAMEBUFFER,properties.get(from).__webglFramebuffer)
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER,properties.get(to).__webglFramebuffer)
    gl.blitFramebuffer(...box,...box,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
    state.bindFramebuffer(gl.READ_FRAMEBUFFER,null)
  }
  // 引擎每画一张阴影都先清空。画会动的时候不清空，换成 start。
  function draw(light,scene,layer,start) {
    const clear=renderer.clear
    if(start)renderer.clear=start
    light.shadow.needsUpdate=renderer.shadowMap.needsUpdate=true
    try{paint.call(renderer.shadowMap,[light],scene,layer)}finally{renderer.clear=clear}
  }
  function cast(light,scene,{version,movers}) {
    const {shadow}=light
    shadow.updateMatrices(light)
    let base=bases.get(light)
    const ready=base&&base.version===version&&base.matrix.equals(shadow.matrix)
    if(!ready){
      draw(light,scene,still)
      if(!base){
        const {width,height}=shadow.map
        base={target:new T.WebGLRenderTarget(width,height,{minFilter:T.NearestFilter,magFilter:T.NearestFilter}),matrix:new T.Matrix4()}
        const now=renderer.getRenderTarget()
        renderer.setRenderTarget(base.target);renderer.setRenderTarget(now)
        bases.set(light,base)
      }
      copy(shadow.map,base.target)
      base.version=version;base.matrix.copy(shadow.matrix)
    }
    // 刚画完底图时贴图上只有底图，不用拷。会动的只许画在框里：万一有一截伸出去，也不会在贴图上留下擦不掉的影子。
    const part=cover(light,movers)
    draw(light,scene,moving,()=>{
      if(ready)copy(base.target,shadow.map,base.part)
      if(part){renderer.state.scissor(part);renderer.state.setScissorTest(true)}
    })
    base.part=part
  }
  function render(lights,scene) {
    const map=renderer.shadowMap
    if(!map.enabled||!map.autoUpdate&&!map.needsUpdate)return
    const due=lights.filter(({shadow:s})=>s.autoUpdate||s.needsUpdate)
    if(!due.length)return
    const found=survey(scene)
    for(const light of due)cast(light,scene,found)
  }
  // 显卡收回画面再还回来时，引擎换了新的阴影对象，底图也没了，重新接上。
  function attach() {
    if(renderer.shadowMap.render===render)return
    paint=renderer.shadowMap.render
    renderer.shadowMap.render=render
    bases.clear()
  }
  attach()
  return attach
}
