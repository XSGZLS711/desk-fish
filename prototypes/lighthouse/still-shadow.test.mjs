// 影子的底图。用假的引擎验：贴图里记着画了哪件东西、画的时候在哪，每一帧都要和整屋重画的一样，又不能真的每帧整屋重画。
// 显卡上逐像素一样不在这里看。
import test from 'node:test'
import assert from 'node:assert/strict'
import './motion/alias.mjs'
const T=await import('three')
const {stillShadows}=await import('./still-shadow.mjs')
const {facing}=await import('./facing.mjs')

// 站着不动的柜子、凳子，会走的她，还有一件不投影子的灰尘。
function house() {
  const scene=new T.Scene(),sun=new T.DirectionalLight()
  const box=(name,casts=true)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
    mesh.name=name;mesh.castShadow=casts
    scene.add(mesh)
    return mesh
  }
  const shelf=box('柜子'),stool=box('凳子'),dust=box('灰尘',false)
  const her=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
  her.name='啾啾';her.castShadow=true
  scene.add(sun,sun.target,her)
  sun.position.set(1,2,-3);sun.castShadow=true

  const pictures=new Map(),bound={}
  let target=null,drawn=0
  const look=o=>`${o.name} ${o.matrixWorld.elements.map(v=>v.toFixed(3))} ${o.geometry.attributes.position.version}`
  const casters=layers=>{const list=[];scene.traverseVisible(o=>{if(o.isMesh&&o.castShadow&&o.material.visible&&o.layers.test(layers))list.push(look(o))});return list}
  const paint=(lights,_,camera)=>{
    for(const {shadow} of lights){
      shadow.map??={width:8,height:8}
      renderer.setRenderTarget(shadow.map)
      renderer.clear()
      for(const line of casters(camera.layers)){pictures.get(shadow.map).add(line);drawn++}
      shadow.needsUpdate=false
    }
    renderer.setRenderTarget(null)
  }
  const gl={READ_FRAMEBUFFER:'读',DRAW_FRAMEBUFFER:'写',COLOR_BUFFER_BIT:1,DEPTH_BUFFER_BIT:2,NEAREST:0,
    blitFramebuffer:()=>pictures.set(bound.写,new Set(pictures.get(bound.读)))}
  const renderer={
    capabilities:{isWebGL2:true},
    shadowMap:{enabled:true,autoUpdate:true,needsUpdate:false,render:paint},
    state:{bindFramebuffer:(kind,at)=>{bound[kind]=at}},
    properties:{get:at=>({__webglFramebuffer:at})},
    getContext:()=>gl,getRenderTarget:()=>target,
    setRenderTarget(at){target=at;bound.写=at;if(at&&!pictures.has(at))pictures.set(at,new Set())},
    clear(){pictures.set(target,new Set())},
  }
  const clear=renderer.clear,still=stillShadows(renderer)
  // 画一帧。返回这一帧画了几件，顺便核对贴图和整屋重画的一样。
  function frame() {
    scene.updateMatrixWorld()
    drawn=0
    renderer.shadowMap.render([sun],scene,new T.PerspectiveCamera())
    assert.deepEqual([...pictures.get(sun.shadow.map)].sort(),casters(new T.Layers()).sort())
    assert.equal(renderer.clear,clear,'清空画面的办法没有还回去')
    return drawn
  }
  return {scene,sun,shelf,stool,dust,her,renderer,paint,still,frame}
}

test('屋里没动静时每帧只重画她，影子和整屋重画的一样',()=>{
  const {her,frame}=house()
  assert.equal(frame(),3)
  for(let i=1;i<200;i++){her.position.x=i*.01;assert.equal(frame(),1)}
})

test('挪动、换形状、藏起来、拿出来，影子都马上跟上，停稳以后又不用重画',()=>{
  const {stool,shelf,her,frame}=house()
  frame()
  // 停了又动的要多等一会儿才收，等够两千帧。
  const quiet=()=>{let n=0;for(let i=0;i<2000;i++)n=frame();return n}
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

test('走走停停的东西越等越久，不会每停一次就带着整屋重画两回',()=>{
  const {stool,frame}=house()
  frame()
  // 每四秒半动一下，动十回。头一回停下来还会收进底图，再动又拿出来，后来就一直留在外面。
  const whole=Array.from({length:10},()=>{
    let n=0
    stool.position.x+=.1
    for(let i=0;i<270;i++)if(frame()===3)n++
    return n
  })
  assert.deepEqual(whole,[2,1,0,0,0,0,0,0,0,0])
})

test('说了马上收，停着的东西下一帧就进底图，在动的还留在外面',()=>{
  const {stool,shelf,still,frame}=house()
  frame()
  stool.position.x=.4;shelf.rotation.y=.1
  frame()
  shelf.rotation.y=.2
  assert.equal(frame(),3)
  shelf.rotation.y=.3
  still.soon()
  frame()
  shelf.rotation.y=.4
  assert.equal(frame(),2)
  // 只管这一次，后来停下的照旧等停稳了再收。
  stool.position.x=.5
  frame();frame()
  assert.equal(frame(),3)
})

test('灯挪了位置要整屋重画，显卡还回画面以后也重新接上',()=>{
  const {sun,renderer,paint,still,frame}=house()
  frame();frame()
  sun.position.x=2
  assert.equal(frame(),3)
  assert.equal(frame(),1)
  renderer.shadowMap={enabled:true,autoUpdate:true,needsUpdate:false,render:paint}
  still.attach()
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
