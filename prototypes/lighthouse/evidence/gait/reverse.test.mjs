// 实际骨架的 60 Hz 离场回归。时间与落脚目标固定，贴图用无窗口占位，位置取自 Hips 和两只脚的世界坐标。
import test from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const root=process.env.SAMPLE_ROOT?pathToFileURL(process.env.SAMPLE_ROOT+'/'):new URL('../../',import.meta.url)
const load=path=>import(new URL(path,root))
const {model,T}=await load('motion/model-test.mjs')
const {layout}=await load('layout.mjs')
const {floorY,planWalk}=await load('navigation.mjs')
const {createMotion}=await load('motion/index.mjs')
const actor=createMotion({model,layout,scene:new T.Scene(),floorY,planWalk,painting:false})
const position=name=>actor.root.getObjectByName(name).getWorldPosition(new T.Vector3())
let frame=0
const step=data=>actor.update({time:frame++/60,...data})
for(const name of ['window','bed','desk'])for(const cut of [10,1.2]){
 test(name+' 进入 '+cut+' 秒后前往房间中心',()=>{
   const spot=layout.spots[name],goal={x:0,z:0}
   let state
   for(let i=0;i<1800;i++){
     state=step({target:spot})
     if(!state.busy&&!state.moving)break
   }
   assert.ok(Math.hypot(state.x-spot.x,state.z-spot.z)<.001)
   const at=frame/60,gesture={at,hold:true,until:at+cut,name}
   let last,reverse=0,maxBurst=0,burst=0,visited=false
   for(let i=0;i<1800;i++){
     const t=i/60
     state=step({target:t<cut?spot:goal,gesture:t<cut+.42?gesture:null})
     if(state.site===name)visited=true
     if(t<=cut)continue
     const p=position('Hips'),yaw=state.yaw
     const onFloor=p.y>.413&&Math.max(position('FootL').y,position('FootR').y)<.215
     if(onFloor&&last){
       const d=p.clone().sub(last.p)
       const along=d.x*Math.sin(last.yaw)+d.z*Math.cos(last.yaw)
       if(state.busy)reverse+=Math.max(0,-along)
       burst=Math.max(0,burst-along)
       maxBurst=Math.max(burst,maxBurst)
     }
     last=onFloor?{p,yaw}:null
     if(t>cut+.5&&!state.busy&&!state.moving)break
   }
   console.log(name,cut,'离场中累计反向位移 mm',Math.round(reverse*1000),'至目标最长连续倒退 mm',Math.round(maxBurst*1000))
   assert.ok(visited)
   assert.ok(Math.hypot(state.x,state.z)<.001)
   assert.ok(maxBurst<.044,'离开后反向行走 '+(maxBurst*1e3).toFixed(1)+' mm')
 })
}
