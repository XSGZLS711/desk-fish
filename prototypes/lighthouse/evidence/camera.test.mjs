// 使用真实相机和投影，墙体与岛套空对象。检查离场时鞋尖避开底栏，普通和手动取景不受改变。
import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {T} from '../motion/model-test.mjs'
import {near} from './near.mjs'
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
     near(shot(studioCamera,name,w,h,...args).params,shot(before,name,w,h,...args).params)
 })
}
