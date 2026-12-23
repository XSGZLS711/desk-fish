// 真实相机和凳边站姿的地面检查点，墙和岛使用空物体。真实双鞋的逐顶点投影另见“画桌取景”。
import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {T} from '../motion/model-test.mjs'
import {near} from './near.mjs'
const load=root=>import(pathToFileURL(root+'/camera.mjs'))
const {studioCamera}=await load(process.env.SAMPLE_ROOT||fileURLToPath(new URL('..',import.meta.url)))
const {studioCamera:before}=await import('./fixtures/expressive/camera.mjs')
function camera(create,w,h){
 const c=new T.PerspectiveCamera(48,1,.025,160)
 const photo=create(c,[],[],new T.Group())
 const world=new T.Vector3(-1.095,.01,-.525)
 function run(n,atDesk,age,returning,step=1/60){
   const state={atDesk,age,x:-1.24,z:-.44,site:atDesk?'desk':undefined,returning}
   for(let i=0;i<n;i++)photo.frame(step,w/h,state,returning?0:age)
   return {bottom:h*(1+world.clone().project(c).y)/2,pose:photo.pose}
 }
 photo.go('desk')
 return {photo,run}
}
for(const [w,h] of [[1120,760],[890,600],[540,360],[390,844],[320,568]]){
 test('画桌 '+w+' × '+h+' 离席和自然结束站立时鞋尖在底栏上方',()=>{
   const current=camera(studioCamera,w,h)
   for(const args of [[240,true,18,true],[240,false,0,false]]){
     const row=current.run(...args)
     assert.ok(row.bottom>(h<450?51:60),row.bottom.toFixed(2)+' px')
   }
 })
 test('画桌 '+w+' × '+h+' 画画、手动绕看和缩放采用相同机位',()=>{
   const a=camera(studioCamera,w,h),b=camera(before,w,h)
   for(const age of [3.5,6.72,10.8,12.1])
     near(a.run(90,true,age,false).pose,b.run(90,true,age,false).pose)
   for(const obj of [a,b])obj.photo.adjust(-.42,.13,.81)
   const [now,then]=[a,b].map(q=>q.run(180,true,15,true))
   near(now.pose,then.pose)
   near([now.bottom],[then.bottom],.05)
 })
}
test('离开、重新坐下、换去别处与暂停的画桌机位连续',()=>{
 const q=camera(studioCamera,540,360)
 let old=q.run(180,true,5,true).pose
 function step(args){
   const pose=q.run(1,...args).pose
   for(const [j,val] of pose.entries())assert.ok(Math.abs(val-old[j])<.085,'第 '+j+' 项偏移 '+(val-old[j]))
   old=pose
 }
 for(let i=0;i<=400;i++)step([true,2.54+i/60,i>=330])
 const frozen=q.run(1,true,9,true,0)
 assert.deepEqual(frozen.pose,old)
 q.photo.go('home')
 for(let i=0;i<150;i++)step([false,0,false])
})
test('立屏到宽屏连续取景，靠桌处不突变',()=>{
 let prev
 for(let width=320;width<=1410;width+=2){
   const frame=camera(studioCamera,width,568).run(185,false,0,false)
   assert.ok(frame.bottom>64,'鞋尖距离下边缘 '+frame.bottom)
   if(prev)assert.ok(Math.abs(prev-frame.bottom)<2)
   prev=frame.bottom
 }
})
