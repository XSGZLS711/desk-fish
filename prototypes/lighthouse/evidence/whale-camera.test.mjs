// 同一台 Three.js 透视机和原始相机源。墙、灯壳、鲸及软墩使用注册替身，断言可见性和位姿。
import test from 'node:test'
import assert from 'node:assert/strict'
import {T} from '../motion/model-test.mjs'
import {near} from './near.mjs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {layout as L} from '../layout.mjs'
const load=root=>import(pathToFileURL(root+'/camera.mjs'))
const {studioCamera}=await load(fileURLToPath(new URL('..',import.meta.url)))
const {studioCamera:old}=process.env.VIS_BASE
  ? await load(process.env.VIS_BASE)
  : await import('./fixtures/lively/camera.mjs')
function scene(make=studioCamera){
 const camera=new T.PerspectiveCamera(48,1,.025,160)
 const toy=new T.Group(),seat=new T.Group(),outside=new T.Group()
 const walls=Array.from({length:24},(_,i)=>({azimuth:i*Math.PI/12,object:new T.Group()}))
 const ops=make(camera,walls,[{key:'plush',object:toy},{key:'plush',object:seat},{key:'exterior',object:outside}],new T.Group())
 function tick(state,count=1){
   for(let i=0;i<count;i++){
     ops.frame(1/60,1088/736,state)
     assert.equal(toy.visible,seat.visible,'布偶和墩必须同时显示')
   }
   return toy.visible
 }
 return {tick,ops,camera,walls}
}
test('正对门口但不遮人，反复进出旧的 16 厘米界线，两个物体都应保留',()=>{
 const q=scene()
 const p=L.spots.plush
 for(let t=0;t<330;t++){
   const step=.16+.08*Math.sin(t/23)
   assert.equal(q.tick({x:p.x-step*.505,z:p.z-step*.863}),true,t+' 帧')
 }
})
test('镜头与腰之间确实挡住，双方互动时恢复。离开遮挡后重回全景不残留',()=>{
 const q=scene()
 const p={x:L.plush.x,z:L.plush.z-.36}
 q.ops.go('plush');q.tick(p,180)
 q.ops.adjust(-2.196,-.059,.74)
 assert.equal(q.tick(p,180),false)
 assert.equal(q.tick({...p,interaction:'plush'}),true)
 assert.equal(q.tick(p),false)
 q.ops.adjust(1.865,.24)
 assert.equal(q.tick(p,180),true)
 q.ops.go('home')
 assert.equal(q.tick(L.start,180),true)
 q.ops.go('island')
 assert.equal(q.tick(L.start,180),false)
 q.ops.go('home')
 assert.equal(q.tick(L.start,180),true)
})
test('相机、墙壁和手动接管按原时间轴运行，绕看退回同一旧机位',()=>{
 const current=scene(),reference=scene(old)
 for(const [mode,adjust,state,frames] of [
   ['home',null,L.start,120],['plush',null,L.spots.plush,140],
   [null,[-1.13,.15,.87],{...L.spots.plush,interaction:'plush'},60],
   [null,[1.34,-.085,1],L.spots.plush,60],['home',null,{x:-.32,z:1.74},100],
   ['desk',null,L.spots.desk,124],['home',null,L.start,170]
 ]){
   for(const q of [reference,current]){if(mode)q.ops.go(mode);if(adjust)q.ops.adjust(...adjust)}
   for(let i=0;i<frames;i++){
     current.tick(state);reference.tick(state)
     assert.equal(current.ops.mode,reference.ops.mode)
     near(current.ops.pose,reference.ops.pose)
     near(current.camera.matrixWorld.elements,reference.camera.matrixWorld.elements,2e-4)
     assert.deepEqual(current.walls.map(w=>w.object.visible),reference.walls.map(w=>w.object.visible))
   }
 }
})
