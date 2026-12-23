// 太阳和画灯每帧都要从自己的方向把整间屋子画一遍，才知道影子落在哪。屋里大半东西不动，
// 不动的只画一次，存成底图。每帧先拷回底图，再画会动的。颜色和深度一起拷，结果和全部重画一样。
import * as T from 'three'

// 只给阴影用的两个图层。主画面的相机和点选只看第 0 层，不受影响。
export const STILL=29,MOVING=30
// 停稳这么多帧才并回底图。走走停停的东西留在外面，省得为它反复重画整张底。
const REST=90,BATCH=30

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

// 记着每件投影的东西上一帧的样子，分成不动的和会动的两层。返回底图的版本号，号变了就要重画底图。
export function ledger({rest=REST,batch=BATCH}={}) {
  const known=new Map()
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
    }
    for(const child of o.children)visit(child)
  }
  return scene=>{
    frame++
    visit(scene)
    for(const [o,r] of known)if(r.seen!==frame){known.delete(o);if(r.still)version++}
    return version
  }
}

// 返回一个函数，每帧画之前叫一次，保证接着。拷底图要 WebGL 2，没有就照引擎原来的画。
export function stillShadows(renderer) {
  if(!renderer.capabilities.isWebGL2)return ()=>{}
  const survey=ledger(),bases=new Map()
  const only=n=>{const layers=new T.Layers();layers.set(n);return {layers}}
  const still=only(STILL),moving=only(MOVING)
  let paint
  function copy(from,to) {
    const {state,properties}=renderer,gl=renderer.getContext(),{width:w,height:h}=from
    state.bindFramebuffer(gl.READ_FRAMEBUFFER,properties.get(from).__webglFramebuffer)
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER,properties.get(to).__webglFramebuffer)
    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
    state.bindFramebuffer(gl.READ_FRAMEBUFFER,null)
  }
  // 引擎每画一张阴影都先清空。存过底图就换成拷底图，刚画完底图就什么都不做。
  function draw(light,scene,layer,start) {
    const clear=renderer.clear
    if(start)renderer.clear=start
    light.shadow.needsUpdate=renderer.shadowMap.needsUpdate=true
    try{paint.call(renderer.shadowMap,[light],scene,layer)}finally{renderer.clear=clear}
  }
  function cast(light,scene,version) {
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
    draw(light,scene,moving,ready?()=>copy(base.target,shadow.map):()=>{})
  }
  function render(lights,scene) {
    const map=renderer.shadowMap
    if(!map.enabled||!map.autoUpdate&&!map.needsUpdate)return
    const due=lights.filter(({shadow:s})=>s.autoUpdate||s.needsUpdate)
    if(!due.length)return
    const version=survey(scene)
    for(const light of due)cast(light,scene,version)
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
