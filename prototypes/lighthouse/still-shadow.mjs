// 太阳和画灯每帧都要从自己的方向把整间屋子画一遍，才知道影子落在哪。屋里大半东西不动，
// 不动的只画一次，存成底图。每帧先拷回底图，再画会动的。颜色和深度一起拷，结果和全部重画一样。
import * as T from 'three'
import {ledger} from './ledger.mjs'

// 只给阴影用的两个图层。主画面的相机和点选只看第 0 层，不受影响。
export const STILL=29,MOVING=30
const casts=o=>o.castShadow&&!o.isSprite
// 骨骼带着走的和自带深度材质的，形状在显卡里才算出来，一直当会动的。
const bends=o=>o.isSkinnedMesh||!!o.customDepthMaterial

// attach 每帧画之前叫一次，保证接着。拷底图要 WebGL 2，没有就返回空，照引擎原来的画。
// tiles 是阴影的小格，每画完一盏灯就跟着重算。
export function stillShadows(renderer,tiles=null) {
  if(!renderer.capabilities.isWebGL2)return null
  const survey=ledger({layers:[STILL,MOVING],picks:casts,alive:bends}),bases=new Map()
  const only=n=>{const layers=new T.Layers();layers.set(n);return {layers}}
  const still=only(STILL),moving=only(MOVING)
  let paint,revision=0,hurry=false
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
      revision++
    }
    draw(light,scene,moving,ready?()=>copy(base.target,shadow.map):()=>{})
    tiles?.update(light,base.target,!ready)
  }
  function render(lights,scene) {
    const map=renderer.shadowMap
    if(!map.enabled||!map.autoUpdate&&!map.needsUpdate)return
    const due=lights.filter(({shadow:s})=>s.autoUpdate||s.needsUpdate)
    if(!due.length)return
    const version=survey(scene,hurry)
    hurry=false
    for(const light of due)cast(light,scene,version)
  }
  // 显卡收回画面再还回来时，引擎换了新的阴影对象，底图也没了，重新接上。
  function attach() {
    if(renderer.shadowMap.render===render)return
    paint=renderer.shadowMap.render
    renderer.shadowMap.render=render
    bases.clear()
  }
  // 借底图画一次：run 里看到的影子只有不动的东西投的，没有她的。
  function bare(run) {
    const was=[...bases].map(([{shadow},{target}])=>{const {map}=shadow;shadow.map=target;return ()=>{shadow.map=map}})
    try{tiles?tiles.bare(run):run()}finally{for(const back of was)back()}
  }
  attach()
  // revision 是底图重画过几次，号变了，照着旧底图画的东西都过时了。soon 是下一次就把停着的都收进底图，不等它们停稳。
  return {attach,bare,soon(){hurry=true},get revision(){return revision}}
}
