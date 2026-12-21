// 受控 60 Hz 时钟打断真实进场。检查上一脚刚落、下一脚未抬、刚抬及半空中的取消。
// 只替代命令、时钟和贴图解码，取同一骨架的髋和双踝世界坐标，包含第三目标覆盖。
import test from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const root=process.env.SAMPLE_ROOT?pathToFileURL(process.env.SAMPLE_ROOT+'/'):new URL('../../',import.meta.url)
const load=path=>import(new URL(path,root))
const {glb,T}=await load('motion/model-test.mjs')
const {layout}=await load('layout.mjs')
const {createMotion}=await load('motion/index.mjs')
const {floorY,planWalk,exits}=await load('navigation.mjs')
const center={x:0,z:0},third=layout.spots.plush
const timing=[
 ['bed', [112,113], [114,115,118,123,127,134]],
 ['desk',[94,95,96,97,124,125,126,127], [98,99,102,107,115,119,128,132,137]],
 ['window',[123,124], [125,126,129,134]]
]
for(const [site,planted,raised] of timing)for(const command of ['取消','改中心','连续改点']){
 test(site+' 双脚落地前后'+command,async()=>{
   const spot=layout.spots[site]
   let worst=0,worstFoot=0,worstSpeed=0,worstDrift=0
   for(const tick of [...planted,...raised]){
     const actor=createMotion({scene:new T.Scene(),model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),layout:{...layout,start:spot},floorY,planWalk})
     const [hips,L,R]=['Hips','FootL','FootR'].map(k=>actor.root.getObjectByName(k))
     const g={name:site,at:0,hold:true}
     let last,feet,back=0,left=0,right=0,w
     const dest=command==='取消'?exits[site]:command==='改中心'?center:third
     for(let i=0;i<20*60;i++){
       const dt=i-tick
       if(dt===0)g.until=tick/60
       const target=dt<0?spot:command==='取消'?null:command==='改中心'?center:dt<5?center:dt<12?layout.spots.gaze:third
       w=actor.update({time:i/60,target,gesture:dt<26?g:null})
       if(dt< -1)continue
       const p=hips.getWorldPosition(new T.Vector3()),q=hips.getWorldQuaternion(new T.Quaternion())
       const f=[L,R].map(foot=>foot.getWorldPosition(new T.Vector3()))
       if(last){
         const axis=new T.Vector3(0,0,1).applyQuaternion(last.q).setY(0).normalize()
         if(dt>0&&dt<=45)back+=Math.max(0,-p.clone().sub(last.p).dot(axis))
         const d=f.map((v,j)=>v.distanceTo(last.f[j]))
         worstSpeed=Math.max(worstSpeed,...d.map(n=>n*60))
         worstDrift=Math.max(worstDrift,Math.min(...d))
         assert.ok(q.angleTo(last.q)<.11,site+' '+tick+' 单帧髋角异常')
       }
       if(dt===0)feet=f
       if(dt>=0&&dt<=20){
         left=Math.max(left,f[0].distanceTo(feet[0]))
         right=Math.max(right,f[1].distanceTo(feet[1]))
       }
       last={p,q,f}
       if(dt>30&&!w.busy&&!w.moving)break
     }
     actor.dispose()
     const both=planted.includes(tick)
     const label=site+' '+tick+'/60 秒'
     assert.ok(Math.hypot(w.x-dest.x,w.z-dest.z)<.002,label+' 未到达最新目标')
     assert.ok(back<(both?.006:.044),label+' 前 0.75 秒累计反向 '+(back*1000).toFixed(2)+' mm')
     assert.ok((both?Math.max(left,right):Math.min(left,right))<.0002,label+' 支撑脚移动')
     worst=Math.max(worst,back)
     if(both)worstFoot=Math.max(worstFoot,left,right)
   }
   console.log(site,command,'反向峰值 mm',(worst*1000).toFixed(2),'未抬脚时踝移动 mm',(worstFoot*1000).toFixed(3),'踝峰速 m/s',worstSpeed.toFixed(2))
   assert.ok(worstSpeed<2.4)
   assert.ok(worstDrift<.001)
 })
}
