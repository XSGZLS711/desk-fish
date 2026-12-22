// 用真实角色原鞋的所有顶点和骨架重放小跑。既有五走姿逐帧整鞋锁住由旧测试独立执行。
// 小跑的腾空区没有支撑脚，另查腾空时长、落地点和无穿越，不套用步行全过程必须有一只静止脚的断言。
import assert from 'node:assert/strict'
import test from 'node:test'
import {model,T} from '../../motion/model-test.mjs'
const {layout}=await import('../../layout.mjs'),{floorY,planWalk}=await import('../../navigation.mjs'),{createMotion}=await import('../../motion/index.mjs')
const {surface,hit}=await import('../../motion/life/readproof/mesh.mjs')
const start={x:0,z:-.74,yaw:0},V=()=>new T.Vector3()
const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start},planWalk,floorY,painting:false})
const bone=name=>actor.root.getObjectByName(name)
const posFeet=()=>['FootL','FootR'].map(k=>bone(k).getWorldPosition(V()).toArray().map(z=>Math.round(z*10000)/10))
const shoes=['29__左皮鞋','28__右皮鞋'].map(n=>surface(bone(n),n))
const centre={x:0,z:0},straight={x:0,z:.91},side={x:.85,z:.09}
const scenarios=[
 ['直行',[[0,straight]]],['短距',[[0,{x:.05,z:-.622}]]],
 ['转身',[[0,{...start,yaw:Math.PI,face:true}]]],
 ['窄处',[[0,layout.spots.desk],[1.73,layout.spots.window]]],
 ['近处连点',[[0,straight],[.293,side],[.363,centre],[.423,layout.spots.bed]]],
 ['临停',[[0,straight],[.92,null]]],
 ['跑中换姿',[[0,straight],[.56,straight,'sleepy'],[1.32,straight,'run']]],
 ...[0,89.9,90,90.1,179.9,180,180.1,-90,-120,-179.9].map(angle=>['腾空改道 '+angle,[[0,straight],[.303,{x:.74*Math.sin(angle*Math.PI/180),z:.65*Math.cos(angle*Math.PI/180)}]]]),
 ...['bed','window','desk'].map(k=>[k+' 离开时直奔鲸鱼',[[0,layout.spots[k]]],k])
]
for(const [name,events,site] of scenarios)test(name,()=>{
 let prev,last,fly=0,flight=0,peak=0,speed=0,yaw=0,gap=1,hitCount=0,active=0,actual,target,style='run',startAt
 for(let i=0;i<2900;i++){
   const time=i/60
   const current=events.findLast(x=>x[0]<=time)
   target=current[1];style=current[2]??'run'
   if(site&&startAt!=null&&time-startAt>=10)target=layout.spots.plush
   const gesture=startAt!=null&&time-startAt<=10.42?{at:startAt,name:site,until:startAt+10,hold:true}:null
   const state=actor.update({time,style,target,gesture})
   if(site&&startAt==null&&!state.moving)startAt=time+1/60
   const p=bone('Hips').getWorldPosition(V())
   const q=bone('Hips').getWorldQuaternion(new T.Quaternion())
   if(prev){
     speed=Math.max(speed,p.distanceTo(prev.p)*60)
     yaw=Math.max(yaw,q.angleTo(prev.q)*180/Math.PI)
   }
   prev={p,q}
   if(state.moving){
     let floor=Infinity
     for(const shoe of shoes){
       shoe.refresh()
       for(const v of shoe.vs)floor=Math.min(floor,v.y-floorY(v.x,v.z))
     }
     if(process.env.TRACE&&floor<-.00035){const p=shoes.flatMap(s=>s.vs).find(v=>v.y-floorY(v.x,v.z)===floor);console.log('扎地',name,time,p.toArray().map(z=>Math.round(z*10000)/10),posFeet())}
     if(hit(...shoes))hitCount++
     if(floor>.004){fly++;flight++}else flight=0
     if(i===18)actual=floor
     peak=Math.max(peak,flight)
     gap=Math.min(gap,floor)
     active++
   }
   if(time>events.at(-1)[0]+.22&&!state.moving&&!state.busy&&(!site||startAt!=null&&time-startAt>10.5)){
     last=state
     break
   }
 }
 console.log(name,'跑动帧',active,'腾空帧',fly,'最长连续',peak,'最低鞋底mm',(gap*1000).toFixed(3),'交叉帧',hitCount,'峰速',speed.toFixed(2),'髋峰角',yaw.toFixed(1),'改道前余量mm',(actual*1000).toFixed(1))
 assert.ok(last)
 if(target)assert.ok(Math.hypot(last.x-target.x,last.z-target.z)<.002)
 assert.ok(gap>-.0005)
 assert.equal(hitCount,0)
 assert.ok(speed<2.5&&yaw<6&&peak<11)
 if(name==='直行')assert.ok(fly>12)
 if(['短距','转身'].includes(name))assert.equal(fly,0)
})
