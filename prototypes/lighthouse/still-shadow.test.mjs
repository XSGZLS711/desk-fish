// 影子的底图。用假的引擎验：贴图是一张小格子，每一格记着谁的影子落在上面、画的时候什么样。
// 每一帧都要和整屋重画的一格不差，又不能真的每帧整屋重画、整张重拷。显卡上逐像素一样不在这里看。
import test from 'node:test'
import assert from 'node:assert/strict'
import './motion/alias.mjs'
const T=await import('three')
const {stillShadows}=await import('./still-shadow.mjs')
const {facing}=await import('./facing.mjs')
const SIDE=40

// 站着不动的柜子、凳子，会走的她，还有一件不投影子的灰尘。
function house() {
  const scene=new T.Scene(),sun=new T.DirectionalLight()
  const box=(name,x,casts=true)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(.6,.6,.6),new T.MeshStandardMaterial())
    mesh.name=name;mesh.castShadow=casts;mesh.position.x=x
    scene.add(mesh)
    return mesh
  }
  const shelf=box('柜子',-1),stool=box('凳子',1),dust=box('灰尘',0,false)
  const her=new T.SkinnedMesh(new T.BoxGeometry(.25,.25,.25),new T.MeshStandardMaterial()),bone=new T.Bone()
  her.name='啾啾';her.castShadow=true
  her.add(bone);her.bind(new T.Skeleton([bone]))
  scene.add(sun,sun.target,her)
  sun.position.set(1,2,-3);sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-2.5,right:2.5,bottom:-2.5,top:2.5})
  sun.shadow.camera.updateProjectionMatrix()

  const pictures=new Map(),bound={},at=new T.Vector3()
  let target=null,clip=null,drawn=0,copied=0
  const blank=()=>Array.from({length:SIDE*SIDE},()=>[])
  const look=o=>`${o.name} ${o.matrixWorld.elements.map(v=>v.toFixed(3))} ${o.geometry.attributes.position.version}`
  const casters=layers=>{const list=[];scene.traverseVisible(o=>{if(o.isMesh&&o.castShadow&&o.material.visible&&o.layers.test(layers))list.push(o)});return list}
  // 一件东西的影子盖住哪几格：八个角照过去，框起来的都算。
  function cast(picture,o,edge) {
    const {position}=o.geometry.attributes,x=[],y=[]
    for(let i=0;i<position.count;i++){
      at.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld).applyMatrix4(sun.shadow.matrix)
      x.push(Math.floor(at.x*SIDE));y.push(Math.floor(at.y*SIDE))
    }
    const [l,b,r,t]=edge?[edge.x,edge.y,edge.x+edge.z-1,edge.y+edge.w-1]:[0,0,SIDE-1,SIDE-1]
    for(let j=Math.max(b,Math.min(...y));j<=Math.min(t,Math.max(...y));j++)
      for(let i=Math.max(l,Math.min(...x));i<=Math.min(r,Math.max(...x));i++)picture[j*SIDE+i].push(look(o))
  }
  const paint=(lights,_,camera)=>{
    for(const {shadow} of lights){
      shadow.map??={width:SIDE,height:SIDE}
      renderer.setRenderTarget(shadow.map)
      renderer.clear()
      for(const o of casters(camera.layers)){cast(pictures.get(shadow.map),o,clip);drawn++}
      shadow.needsUpdate=false
    }
    renderer.setRenderTarget(null)
  }
  const gl={READ_FRAMEBUFFER:'读',DRAW_FRAMEBUFFER:'写',COLOR_BUFFER_BIT:1,DEPTH_BUFFER_BIT:2,NEAREST:0,
    blitFramebuffer(l,b,r,t){
      const from=pictures.get(bound.读),to=pictures.get(bound.写)
      for(let j=b;j<t;j++)for(let i=l;i<r;i++){to[j*SIDE+i]=[...from[j*SIDE+i]];copied++}
    }}
  const renderer={
    capabilities:{isWebGL2:true},
    shadowMap:{enabled:true,autoUpdate:true,needsUpdate:false,render:paint},
    state:{bindFramebuffer:(kind,at)=>{bound[kind]=at},scissor:v=>{clip=v.clone()},setScissorTest:on=>{if(!on)clip=null}},
    properties:{get:at=>({__webglFramebuffer:at})},
    getContext:()=>gl,getRenderTarget:()=>target,
    setRenderTarget(at){target=at;clip=null;bound.写=at;if(at&&!pictures.has(at))pictures.set(at,blank())},
    clear(){pictures.set(target,blank())},
  }
  const clear=renderer.clear,attach=stillShadows(renderer)
  const plain=picture=>picture.map(cell=>[...cell].sort().join('；'))
  const now=()=>plain(pictures.get(sun.shadow.map))
  // 画一帧。返回这一帧画了几件，顺便核对贴图和整屋重画的一样。
  function frame(whole=true) {
    scene.updateMatrixWorld()
    drawn=copied=0
    renderer.shadowMap.render([sun],scene,new T.PerspectiveCamera())
    if(whole){
      const all=blank()
      for(const o of casters(new T.Layers()))cast(all,o)
      assert.deepEqual(now(),plain(all))
    }
    assert.equal(renderer.clear,clear,'清空画面的办法没有还回去')
    return drawn
  }
  return {scene,sun,shelf,stool,dust,her,renderer,paint,attach,frame,now,copied:()=>copied}
}

test('屋里没动静时每帧只重画她，影子和整屋重画的一样',()=>{
  const {her,frame}=house()
  assert.equal(frame(),3)
  for(let i=1;i<200;i++){her.position.x=i*.01;assert.equal(frame(),1)}
})

test('走来走去只重拷她刚待过的那一块，走过的地方不留残影',()=>{
  const {her,frame,copied}=house()
  frame()
  for(let i=1;i<240;i++){
    her.position.set(1.8*Math.sin(i*.09),.9*Math.cos(i*.07),.5*Math.sin(i*.05))
    frame()
    assert.ok(copied()<SIDE*SIDE*.2,`第 ${i} 帧拷了 ${copied()} 格`)
  }
})

test('伸到框外面的一截不画，收回去以后贴图上什么也没留下',()=>{
  const {her,frame,now}=house()
  her.visible=false
  frame()
  const empty=now()
  her.visible=true
  her.geometry=new T.BoxGeometry(4,.1,.1)
  for(let i=0;i<20;i++){her.position.y=i*.05;frame(false)}
  assert.notDeepEqual(now(),empty)
  her.visible=false
  frame(false)
  assert.deepEqual(now(),empty)
})

test('有一件说不准多大的在动，就照旧整张重拷',()=>{
  const {stool,frame,copied}=house()
  frame()
  stool.customDepthMaterial=new T.MeshDepthMaterial()
  frame()
  for(let i=1;i<20;i++){stool.position.y=i*.05;frame();assert.equal(copied(),SIDE*SIDE)}
})

test('挪动、换形状、藏起来、拿出来，影子都马上跟上，停稳以后又不用重画',()=>{
  const {stool,shelf,her,frame}=house()
  frame()
  const quiet=()=>{let n=0;for(let i=0;i<200;i++)n=frame();return n}
  for(const change of [
    ()=>{stool.position.x=.4},
    ()=>{stool.geometry.attributes.position.needsUpdate=true},
    ()=>{shelf.visible=false},
    ()=>{shelf.visible=true},
    ()=>{shelf.material.visible=false},
    ()=>{shelf.material.visible=true},
    ()=>{stool.castShadow=false},
    ()=>{shelf.parent.position.y=.2},
  ]){
    change()
    frame()
    assert.equal(quiet(),1,String(change))
  }
  her.visible=false
  assert.equal(frame(),0)
})

test('一直在动的东西每帧只画它自己，不会带着整屋重画',()=>{
  const {stool,frame}=house()
  frame()
  // 刚动起来的那一帧要把它从底图里去掉，整屋重画一次，后面就不用了。
  stool.rotation.y=.02
  assert.equal(frame(),3)
  for(let i=2;i<300;i++){stool.rotation.y=i*.02;assert.equal(frame(),2)}
})

test('灯挪了位置要整屋重画，显卡还回画面以后也重新接上',()=>{
  const {sun,renderer,paint,attach,frame}=house()
  frame();frame()
  sun.position.x=2
  assert.equal(frame(),3)
  assert.equal(frame(),1)
  renderer.shadowMap={enabled:true,autoUpdate:true,needsUpdate:false,render:paint}
  attach()
  assert.equal(frame(),3)
  assert.equal(frame(),1)
})

test('不投影子的灰尘不进账，也不改它的图层',()=>{
  const {dust,frame}=house()
  frame()
  dust.position.x=1
  assert.equal(frame(),1)
  assert.equal(dust.layers.mask,1)
})

test('点灯、画灯和太阳，都先看照不照得到再算影子和高光，重复接一次不变',()=>{
  facing()
  const once=T.ShaderChunk.lights_fragment_begin
  facing()
  assert.equal(T.ShaderChunk.lights_fragment_begin,once)
  for(const kind of ['Point','Spot','Directional']){
    const loop=once.slice(once.indexOf(`get${kind}LightInfo(`)).split('#pragma unroll_loop_end')[0]
    const guard=loop.indexOf('if(directLight.visible&&')
    assert.ok(guard>0,kind)
    for(const work of ['Shadow( ','RE_Direct( '])assert.ok(loop.indexOf(work)>guard,kind+' '+work)
    // 循环自己的左括号在截取处之前，所以右括号正好多一个。
    assert.equal(loop.split('}').length-loop.split('{').length,1,kind)
  }
})
