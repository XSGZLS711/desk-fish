// 生产装配路径读取十个实际 GLB。Node 中替代纹理解码和画布，不启动应用，不改动源文件。
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
import {T} from './three.mjs'
import {layout} from '../../layout.mjs'
const root=process.env.DESK_SOURCE?pathToFileURL(process.env.DESK_SOURCE+'/'):new URL('../../../../',import.meta.url)
const vendor=new URL('apps/widget/spike3d/vendor/GLTFLoader.js',root)
registerHooks({resolve(spec,ctx,next){
  if(spec==='three/addons/loaders/GLTFLoader.js')return {url:vendor.href,shortCircuit:true}
  return next(spec,ctx)
}})
const dummy=new Proxy({getImageData:()=>({data:[]})},{get:(o,k)=>o[k]||(()=>dummy)})
global.self=global
global.document={createElement:()=>({getContext:()=>dummy})}
global.Path2D=class{constructor(){return dummy}}
global.createImageBitmap=async()=>({width:32,height:32})
const {room}=await import('../../studio/load.mjs')
const {livingObjects}=await import('../../activity/objects.mjs')
const {createArt}=await import('../index.mjs')
const {allSpots,restingAt}=await import('../../activity/places.mjs')
const scene=new T.Scene(),camera=new T.PerspectiveCamera(47,1,.025,160)
const records=[]
function assets(k){
  const input=k==='eyes'&&process.env.STUDIO_EYES
    ? process.env.STUDIO_EYES
    : process.env.STUDIO_VERIFY?process.env.STUDIO_VERIFY+'/'+k+'.glb':new URL('../../studio/models/'+k+'.glb',import.meta.url)
  const buf=readFileSync(input)
  return buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)
}
const art=await room({scene,assets,layout,register:(object,key,opt)=>records.push({object,key,opt})})
const obj=livingObjects(scene,records)
const by=name=>records.filter(e=>e.key===name).map(e=>e.object)
const q=k=>{const o=scene.getObjectByName(k);assert(o,'找不到 '+k);return o}
function update(time,pose={},weather={sunset:0,night:0,rain:1},windowRain=false){
  const s={time,pose,weather,windowRain,stars:2,camera,dt:.5}
  art.update(s);obj.update(s)
  scene.updateMatrixWorld(true)
}
test('运行时入口拒绝任一实物分区缺失，不触发旧版生成代码',async()=>{
  for(const name of ['bay','tower','coast','plush','bed','desk']){
    const parts={...art.parts,[name]:undefined}
    await assert.rejects(createArt({parts}),new RegExp(name))
  }
})
test('主程序直接装配，点按、遮挡和室外层保持各自角色',()=>{
  update(.25)
  for(const key of ['floor','lamp','star','whale','plush','window','book','desk','bed','stool','wall','orb','artwork','starLight','bedLight','exterior']){
    assert(by(key).length>0,key+' 未挂接')
  }
  for(const key of ['exterior','book','starLight','orb','lamp'])assert.equal(by(key).length,1)
  assert.equal(by('artwork').length,3)
  assert.equal(by('exterior')[0].visible,false)
  assert(!art.parts.coast.children.some(o=>o.castShadow))
  assert(q('coast_Dinghy').parent.name==='coast_Dock')
  assert(q('tower_PressCap').parent.name==='tower_PressRing')
  assert(q('bay_Book').parent.name==='bay_root')
})
test('星灯柱塞在环内压下九毫米再回位，不带动开关外圈',()=>{
  const cap=q('tower_PressCap'),ring=q('tower_PressRing')
  const y=cap.position.y,base=ring.position.clone()
  for(const [time,shift] of [[1.02,0],[1.19,.009],[1.51,0]]){
    obj.update({time,dt:.12,gesture:{variant:'starLight',at:0,until:1.8}})
    assert(Math.abs(cap.position.y+shift-y)<1e-6)
    assert(ring.position.equals(base))
  }
})
test('真实玻璃雨膜、海水和天球接受同一气象时钟，雨滴合流可复位',()=>{
  const rain=q('bay_RainPane'),water=q('立体涌浪'),sky=q('流云天穹')
  assert(water.geometry.attributes.position.count>33000)
  assert(rain.geometry.attributes.position.count>250)
  const meeting=rain.material.uniforms.meeting
  update(2,{},undefined,true)
  assert.equal(meeting.value,0)
  update(3.3,{},undefined,true)
  assert(Math.abs(meeting.value-1.3)<1e-6)
  assert.equal(water.material.uniforms.time.value,3.3)
  assert.equal(water.material.uniforms.weather,sky.material.uniforms.weather)
  update(4,{},{sunset:1,rain:0,night:0})
  assert.equal(meeting.value,-1);assert(!rain.visible)
})
test('星灯、雪景球、明信片、翻页、系艇由独立轴驱动',()=>{
  const light=q('starLamp'),on=light.intensity,ball=q('orbWorld'),start=ball.rotation.y
  const hinge=by('book')[0].position.clone(),page=q('bay_Recto')
  const tender=q('coast_Dinghy'),rest=tender.position.y
  obj.hit('starLight',5);obj.hit('orb',5);obj.hit('artwork',5)
  update(5.35,{book:{position:new T.Vector3(-.574,.442,-1.84),quaternion:new T.Quaternion(),turn:.5}})
  assert(light.intensity<.1*on)
  assert(Math.abs(start-ball.rotation.y)>.03)
  assert(Math.abs(tender.position.y-rest)>.001)
  assert(hinge.distanceTo(by('book')[0].position)>.24)
  page.geometry.computeBoundingBox()
  assert(page.geometry.boundingBox.max.y>.2)
  update(8)
  assert(hinge.distanceTo(by('book')[0].position)<.00001)
})
test('大窗两边的柱子落到地面，从屋里往柱脚看不到外面',()=>{
  const solid=[],box=new T.Box3(),ray=new T.Raycaster()
  for(const root of [art.parts.bay,art.parts.tower])root.traverse(o=>{if(o.isMesh&&!o.material.transparent)solid.push(o)})
  for(const side of [-1,1]){
    // 飘窗座背板和墙脚板之间那条缝，半径约 2.68 米
    const a=side*layout.window.angle*Math.PI/180,foot=new T.Vector3(2.68*Math.sin(a),0,-2.68*Math.cos(a))
    for(const from of [[side*1.0,.4,-.6],[side*.6,.9,.8],[0,.4,1.1]])for(const y of [.03,.08,.13]){
      const eye=new T.Vector3(...from)
      ray.set(eye,foot.clone().setY(y).sub(eye).normalize())
      const hit=ray.intersectObjects(solid,false)[0]
      assert(hit&&Math.hypot(hit.point.x,hit.point.z)<layout.window.outer,`${side<0?'左':'右'}边柱脚离地 ${y} 米处漏了`)
    }
  }
  box.setFromObject(q('bay_Sash'))
  assert(Math.abs(box.min.y)<1e-3,'柱脚应当正好在地面上，现在是 '+box.min.y)
})
test('木架、床沿和桌角托得住平板和手机，不悬空，也不陷进去',()=>{
  update(9)
  const solid=[]
  scene.traverse(o=>{if(o.isMesh&&!o.material.transparent&&!o.userData.passThrough&&o.visible)solid.push(o)})
  const ray=new T.Raycaster(),size={tablet:[.25,.197,.025],phone:[.081,.144,.015]}
  for(const spot of allSpots()) {
    const [w,h,t]=size[spot.item],turn=restingAt(spot),at=new T.Vector3(...spot.at),flat=spot.lean>1,gaps=[]
    // 平放的看整个背面，斜靠着的看下沿后边那条棱。架子比平板窄，只看中间。
    for(const u of flat?[-.4,-.2,0,.2,.4]:[-.2,0,.2])for(const v of flat?[-.4,-.2,0,.2,.4]:[-.5]) {
      const p=new T.Vector3(u*w,v*h,t/2).applyQuaternion(turn).add(at)
      ray.set(p.clone().setY(p.y+.03),new T.Vector3(0,-1,0))
      gaps.push(p.y-ray.intersectObjects(solid,false).find(k=>k.point.y<p.y+.014).point.y)
    }
    const mean=gaps.reduce((a,b)=>a+b)/gaps.length
    const said=spot.name+' '+spot.item+' 离下面 '+gaps.map(g=>(g*1000).toFixed(0)).join(' ')+' 毫米'
    // 被面是软的，有褶子，东西压下去一点。木头上只容得下背面镜头那一小圈。
    const [low,high,off]=spot.on==='bed'?[-.008,.010,.004]:[-.004,.002,.004]
    assert(Math.min(...gaps)>low&&Math.max(...gaps)<high&&Math.abs(mean)<off,said)
  }
})
test('完整装配的顶点和法线有限，透明物件不投影',()=>{
  let count=0,tri=0
  scene.traverse(o=>{
    if(!o.isMesh)return
    count++
    const geo=o.geometry
    assert(geo.attributes.position.array.every(Number.isFinite),o.name)
    assert(!geo.attributes.normal||geo.attributes.normal.array.every(Number.isFinite),o.name+' 法线')
    tri+=(geo.index?.count??geo.attributes.position.count)/3
    if(o.userData.passThrough)assert(!o.castShadow,o.name)
  })
  console.log('装配网格（不计角色，含动态及隐藏层）',count,tri)
})
test('眼眶六件、额发二十五束和独立游丝原生输入齐备，各自保留演员绑定与形态目标',()=>{
 const {eyes,fringe}=art.parts
 const count=o=>{let n=0;o.traverse(m=>{if(m.isMesh)n++});return n}
 assert.equal(count(eyes),6)
 const wisps=fringe.getObjectByName('fringe_Whispers')
 assert.ok(wisps?.isMesh&&wisps.geometry.attributes.position.count>2700)
 assert.equal(count(fringe)-count(wisps),25)
 assert.equal(count(fringe),26)
 for(const label of ['Cheek','Left','Right','Ink','Violet','Line']){
   const obj=eyes.getObjectByName('eyes_'+label)
   assert.deepEqual(Object.keys(obj.morphTargetDictionary),['Blink','Smile','Wide','Read','Joy'])
 }
 assert.ok(!scene.getObjectByName('eyes_Left')&&!scene.getObjectByName('fringe_Forelock'))
})
test('头发的几块网格共用一副骨架，随人物挂上去，不单独摆进房间',()=>{
 const {hair}=art.parts,names=['半扎长发','半扎两侧','脑后蝴蝶结']
 const skins=names.map(name=>hair.getObjectByName(name))
 for(const mesh of skins)assert.ok(mesh?.isSkinnedMesh)
 const {bones}=skins[0].skeleton,{columns,rows,tips}=skins[0].userData
 assert.ok(skins.every(mesh=>mesh.skeleton.bones.every((bone,i)=>bone===bones[i])))
 assert.equal(bones[0].name,'Head')
 assert.equal(bones.length,1+columns.length*rows)
 assert.equal(tips.length,columns.length)
 for(const name of ['_hair','_comb','_flow'])assert.ok(skins[0].geometry.attributes[name],'画头发要用的数缺了 '+name)
 // 坐下、躺下时换上的那一副，和它要照着铺的床面、窗面。每一缕存着三种躺姿。
 const spare=['长发','侧发','里层','头顶','骨节','床面','窗面'].map(name=>'散开·'+name)
 for(const name of [...names,...spare])assert.ok(hair.getObjectByName(name)&&!scene.getObjectByName(name),name)
 const {geometry,userData:{rows:joints,ways,heads,covers}}=hair.getObjectByName('散开·骨节')
 assert.deepEqual([heads.length,covers.length,geometry.attributes.position.count],[3,3,ways.length*joints])
})
