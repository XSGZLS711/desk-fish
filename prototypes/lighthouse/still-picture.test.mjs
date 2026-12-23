// 画面的底图。用假的引擎验：每张画布记着画了哪件东西、画的时候什么样，每一帧都要和整屋重画的一样，
// 又不能真的每帧整屋重画。逐像素一样、挖掉的地方对不对，在显卡上看，不在这里。
import test from 'node:test'
import assert from 'node:assert/strict'
import './motion/alias.mjs'
const T=await import('three')
const {stillPicture}=await import('./still-picture.mjs'),{studioCamera}=await import('./camera.mjs')

// 柜子和书不动，她会走，玻璃是透明的，海自己会动。灯笼忽明忽暗，别的灯不变。
function house({tiles=true}={}) {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1.5,.025,160),target={width:12,height:8}
  scene.background=new T.Color(.1,.2,.3)
  const add=(name,material,Kind=T.Mesh)=>{
    const mesh=new Kind(new T.BoxGeometry(),material)
    mesh.name=name
    scene.add(mesh)
    return mesh
  }
  const shelf=add('柜子',new T.MeshStandardMaterial()),book=add('书',new T.MeshStandardMaterial({map:new T.Texture()}))
  const glass=add('玻璃',new T.MeshStandardMaterial({transparent:true})),sea=add('海',new T.ShaderMaterial())
  const her=add('啾啾',new T.MeshStandardMaterial(),T.SkinnedMesh)
  const sun=new T.DirectionalLight(),lamp=new T.SpotLight(),lantern=new T.PointLight(0xffffff,.65)
  sun.castShadow=lamp.castShadow=true;lantern.userData.breathes=true
  scene.add(sun,lamp,lantern)

  const look=o=>`${o.name} ${o.matrixWorld.elements[12].toFixed(3)} ${o.material.color?.getHexString()} ${o.material.map?.version}`
  const light=()=>`灯 ${sun.intensity.toFixed(3)} ${lamp.intensity.toFixed(3)} 天 ${scene.background?.getHexString()}`
  const seen=layers=>{const list=[];scene.traverseVisible(o=>{if(o.isMesh&&o.layers.test(layers))list.push(o)});return list}
  // 画布里的每样东西：什么时候画的不重要，画的时候什么样才重要。
  const canvases=new Map(),load={value:0}
  let now=null,shaded=0,heavy=0,passes=0,revision=1,soon=0,borrowed=false,cast=0,queue=null
  const renderer={
    autoClear:true,shadowMap:{autoUpdate:true},properties:{get:()=>({uniforms:{}})},
    setRenderTarget(at){now=at},setOpaqueSort(sort){queue=sort},
    render(what,eye){
      passes++
      if(!what.isScene){
        // 铺底图的那一遍：底图里有什么，画布上就有什么。
        const {here,there,glow}=what.material.uniforms
        if(!here)return
        const [a,b]=[here,there].map(u=>canvases.get([...canvases.keys()].find(k=>k.texture===u.value)))
        // 两张底图只有灯笼的亮度不同，按比例混出来。
        canvases.set(now,{...a,glow:a.glow+(b.glow-a.glow)*glow.value})
        return
      }
      assert.equal(what.matrixWorldAutoUpdate,false)
      if(renderer.shadowMap.autoUpdate)cast++
      const things=seen(eye.layers),page=renderer.autoClear?{sky:light(),glow:lantern.intensity,shadows:revision}:canvases.get(now)
      canvases.set(now,page)
      if(borrowed){assert.equal(load.value,0,'底图里不该有压痕');assert.ok(!things.includes(her),'底图里不该有她')}
      // 先画深度的那一遍，不上色。
      if(things.some(o=>!o.material.visible||!o.material.colorWrite)){
        assert.ok(!renderer.shadowMap.autoUpdate,'材质换掉了，不能拿去画影子')
        assert.ok(renderer.autoClear||!borrowed)
        if(eye.layers.isEnabled(0))heavy++
        return
      }
      for(const o of things){
        // 底图已经有的，深度挡着，不会真的再算一遍。
        if(page[o.name]===look(o))continue
        page[o.name]=look(o);shaded++
      }
    },
  }
  const shadows={bare(run){heavy++;borrowed=true;try{run()}finally{borrowed=false}},soon(){soon++},get revision(){return revision}}
  const contact={pressed:'',uniforms:{supports:{value:[]},loadOnBed:load}}
  const draw=stillPicture(renderer,scene,camera,{shadows,contact,tiles:tiles?{uniforms:{sunTiles:{value:null},lampTiles:{value:null}}}:null})
  // 画一帧，核对画布和整屋重画的一样，再看引擎有没有还原。返回这一帧真的画了几件。
  function frame() {
    lantern.intensity=.65+.02*Math.sin(passes)
    load.value=.5
    shaded=cast=0
    const before={mask:camera.layers.mask,background:scene.background,strength:lantern.intensity}
    draw(target)
    assert.equal(cast,1,'影子每帧画一次')
    const whole={sky:light(),shadows:revision},{glow,...page}=canvases.get(target)
    for(const o of seen(new T.Layers()))whole[o.name]=look(o)
    assert.deepEqual(page,whole)
    assert.ok(Math.abs(glow-lantern.intensity)<1e-9,`灯笼该是 ${lantern.intensity}，画成了 ${glow}`)
    assert.deepEqual({mask:camera.layers.mask,background:scene.background,strength:lantern.intensity},before)
    assert.ok(renderer.autoClear&&renderer.shadowMap.autoUpdate&&scene.matrixWorldAutoUpdate&&load.value===.5,'引擎没有还原')
    return shaded
  }
  // 连画几帧，数出整屋重画和存底图一共几回。
  const busy=n=>{const was=heavy;for(let i=0;i<n;i++)frame();return heavy-was}
  // 引擎画不透明的东西时照这个先后。
  const order=()=>[her,sea,book,shelf].map(object=>({object,groupOrder:0,renderOrder:object.renderOrder,material:object.material,z:0,id:object.id})).sort(queue).map(item=>item.object.name)
  return {scene,camera,target,shelf,book,glass,sea,her,sun,lamp,lantern,renderer,frame,busy,order,redrawShadows(){revision++},get soon(){return soon}}
}

test('镜头停下以后存两张底图，往后每帧只画她、玻璃和海',()=>{
  const {her,frame,busy}=house()
  assert.equal(frame(),5)
  busy(4)
  for(let i=0;i<300;i++){her.position.x=i*.01;assert.equal(frame(),3)}
})

test('东西挪了、换了颜色、换了贴图、藏起来、拿出来、换了太阳，当帧就对，停稳以后又省回来',()=>{
  const {scene,shelf,book,sun,lamp,frame,busy,redrawShadows}=house()
  busy(10)
  for(const change of [
    ()=>{shelf.position.x=.4},
    ()=>{shelf.material.color.set(0x336699)},
    ()=>{book.material.map.needsUpdate=true},
    ()=>{book.visible=false},
    ()=>{book.visible=true},
    ()=>{shelf.material.transparent=true},
    ()=>{shelf.material.transparent=false},
    ()=>{sun.intensity=2},
    ()=>{lamp.position.x=1},
    ()=>{scene.background.set(0x112233)},
    ()=>{redrawShadows()},
  ]){
    change()
    // 每一帧的画面在 frame 里核对过。这里看费了几回：当帧重存，过一阵把停稳的收回底图再存，每回两张。
    assert.ok(busy(2000)<=5,String(change))
    assert.equal(busy(60),0,String(change))
    assert.equal(frame(),shelf.material.transparent?4:3,String(change))
  }
})

test('一直在动的东西留在外面，不会带着整屋重画',()=>{
  const {book,busy,frame}=house()
  busy(10)
  book.position.x=.01
  frame();frame()
  for(let i=2;i<400;i++){book.position.x=i*.01;assert.equal(frame(),4)}
})

test('镜头在动就整屋重画，停下的第二帧就存好，让影子也马上收好底图',()=>{
  const room=house(),{camera,book,frame,busy}=room
  busy(10)
  const asked=room.soon
  for(let i=1;i<20;i++){
    camera.position.x=i*.01;camera.updateMatrixWorld()
    book.position.x=i*.01
    assert.equal(frame(),5)
  }
  assert.equal(room.soon,asked)
  // 停下第一帧整屋画，接着两帧各存一张，往后就省了。书跟着停下，也马上收进去。
  assert.equal(busy(3),3)
  assert.equal(room.soon,asked+1)
  assert.equal(busy(300),0)
  // 小到看不出来的抖动不算动。
  for(let i=0;i<20;i++){camera.position.x+=i%2?1e-9:-1e-9;camera.updateMatrixWorld();assert.equal(frame(),3)}
})

test('整屋重画时，不动的也排在会动的前面，交叉在同一个深度的地方才和铺底图留下同一个',()=>{
  const {her,sea,shelf,busy,order}=house()
  busy(10)
  assert.ok(shelf.material.id<sea.material.id&&sea.material.id<her.material.id)
  assert.deepEqual(order(),['柜子','书','海','啾啾'])
  sea.renderOrder=10
  assert.deepEqual(order(),['柜子','书','啾啾','海'])
  shelf.position.x=1
  busy(1)
  assert.deepEqual(order(),['书','柜子','啾啾','海'])
})

test('窗口变大变小，底图跟着换尺寸重存',()=>{
  const {target,frame,busy}=house()
  busy(10)
  target.width=24
  assert.equal(busy(10),4)
  assert.equal(busy(60),0)
})

test('显卡不支持小格时照原来整屋画',()=>{
  const {camera,renderer,scene,target}=house({tiles:false})
  const drawn=[]
  renderer.render=(what,eye)=>drawn.push([what,eye])
  const draw=stillPicture(renderer,scene,camera,{shadows:null,tiles:null})
  draw(target);draw(target)
  assert.deepEqual(drawn,[[scene,camera],[scene,camera]])
})

test('镜头几秒内真的停住。绕了好几圈再切回来，也不会一圈圈倒回去',()=>{
  const camera=new T.PerspectiveCamera(48,1,.025,160),photo=studioCamera(camera,[],[],new T.Group()),her={x:0,z:0,age:0}
  const run=n=>{for(let i=0;i<n;i++)photo.frame(1/60,1.5,her);return camera.matrixWorld.toArray()}
  const settle=()=>{const still=run(210);for(let i=0;i<30;i++)assert.deepEqual(run(1),still)}
  for(const view of ['window','bed','island','home']){photo.go(view);settle()}
  Object.assign(her,{x:.8,z:.9})
  settle()
  for(let i=0;i<8;i++){photo.adjust(1.9,.03);settle()}
  const yaw=photo.pose[3]
  photo.go('home');settle()
  assert.ok(Math.abs(photo.pose[3]-yaw)<=Math.PI)
})
