// 两盏灯各自的开关，用只有名字和材质的替身物件，不读模型。灯光怎么变亮变暗不在这里看。
import test from 'node:test'
import assert from 'node:assert/strict'
import '../motion/alias.mjs'
const T=await import('three')
const {livingObjects}=await import('./objects.mjs')

function house() {
  const scene=new T.Scene(),pressed=[]
  const things=Object.fromEntries(['starLight','bedLight','orb'].map(key=>[key,new T.Group()]))
  const cap=new T.Object3D(),world=new T.Object3D()
  cap.name='tower_PressCap';world.name='orbWorld'
  things.starLight.add(cap);things.orb.add(world)
  for(const [key,name] of [['starLight','starLamp'],['bedLight','readingLamp']]){
    const bulb=new T.PointLight(0xffffff,2)
    bulb.name=name
    things[key].add(bulb)
  }
  scene.add(...Object.values(things))
  const objects=livingObjects(scene,Object.entries(things).map(([key,object])=>({key,object})),lamps=>pressed.push(lamps))
  // 等灯完全亮起或熄掉，再读两盏灯剩下几成亮。
  function glow(){
    objects.update({time:0,dt:5,gesture:null})
    return ['starLight','bedLight'].map(key=>Math.round(objects.power(key)))
  }
  return {objects,pressed,glow}
}

test('按一盏灯只动那一盏，告诉挂件两盏各自开没开，摇雪景球不算按灯',()=>{
  const {objects,pressed,glow}=house()
  assert.deepEqual(glow(),[1,1])
  objects.trigger('bedLight',1)
  assert.deepEqual(glow(),[1,0])
  objects.trigger('starLight',2)
  objects.trigger('bedLight',3)
  objects.trigger('orb',4)
  assert.deepEqual(glow(),[0,1])
  assert.deepEqual(pressed,[{starLight:true,bedLight:false},{starLight:false,bedLight:false},{starLight:false,bedLight:true}])
})

test('作息让两盏灯一起亮灭，重开房间时照你按过的来',()=>{
  const {objects,glow}=house()
  objects.light(false)
  assert.deepEqual(glow(),[0,0])
  objects.light(true)
  assert.deepEqual(glow(),[1,1])
  objects.light(true,{starLight:false,bedLight:true})
  assert.deepEqual(glow(),[0,1])
  objects.light(false,null)
  assert.deepEqual(glow(),[0,0])
})
