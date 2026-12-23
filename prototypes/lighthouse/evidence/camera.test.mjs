// 使用真实相机和投影，墙体与岛套空对象。检查离场时鞋尖避开底栏，普通和手动取景不受改变。
import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {T} from '../motion/model-test.mjs'
const load=root=>import(pathToFileURL(root+'/camera.mjs'))
const {studioCamera}=await load(process.env.SAMPLE_ROOT||fileURLToPath(new URL('..',import.meta.url)))
const {studioCamera:before}=await import('./fixtures/expressive/camera.mjs')
function shot(create,name,w,h,returning,manual){
 const c=new T.PerspectiveCamera(48,1,.025,160)
 const photo=create(c,[],[],new T.Group())
 const bed=name==='bed',eye=new T.Vector3(...(bed?[.64,0,.04]:[-.52,0,-.694]))
 const state={site:name,x:eye.x,z:eye.z,age:18,atWindow:!bed,atBed:bed,returning}
 photo.go(name)
 if(manual)photo.adjust(.3,.1,.9)
 for(let i=0;i<300;i++)photo.frame(1/60,w/h,state)
 return {bottom:h*(1+eye.project(c).y)/2,params:photo.pose}
}
for(const name of ['bed','window'])for(const [w,h] of [[1120,760],[890,600],[540,360],[390,844],[320,568]]){
 test(name+' '+w+' × '+h+' 站稳时鞋尖在底栏上方',()=>{
   const frame=shot(studioCamera,name,w,h,true,false)
   assert.ok(frame.bottom>(h<460?49:60),frame.bottom.toFixed(1)+' px')
 })
 test(name+' '+w+' × '+h+' 进场和用户拖动缩放与旧版一致',()=>{
   for(const args of [[true,true],[false,false],[false,true]])
     assert.deepEqual(shot(studioCamera,name,w,h,...args).params,shot(before,name,w,h,...args).params)
 })
}
test('镜头绕到家具背后会切开它看里面，她正要去那儿拿东西、放东西时留着',()=>{
 for(const key of ['bed','desk']){
   const object=new T.Group(),c=new T.PerspectiveCamera(48,1,.025,160),photo=studioCamera(c,[],[{object,key}],new T.Group())
   const state={x:0,z:.4,age:0},hidden=[]
   photo.go('home')
   for(let i=0;i<24;i++){
     photo.adjust(Math.PI/12,0,1)
     for(let k=0;k<90;k++)photo.frame(1/60,1.5,state)
     if(object.visible)continue
     hidden.push(i)
     photo.frame(1/60,1.5,{...state,using:key})
     assert.equal(object.visible,true,key)
     photo.frame(1/60,1.5,{...state,using:key==='bed'?'desk':'bed'})
     assert.equal(object.visible,false,'只留她要去的那一件')
   }
   assert.ok(hidden.length>2,key+' 转一圈应当有几个角度切开')
 }
})
