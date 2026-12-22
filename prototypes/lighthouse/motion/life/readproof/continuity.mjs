// 重放已到窗座的角色。全程用真骨架、真实翻页节点。提前打断、翻中打断、归还、保持与自然离开都覆盖。
// 此处检测非有限值、逐帧大跳与书页复位，实际网格求交另见 probe.mjs。
import assert from 'node:assert/strict'
import {go,world,quat,book,V,mm,bone} from './rig.mjs'
const {PI,abs,min,max}=Math
const keys=['UpperArm','Forearm','Hand','Index02'].flatMap(k=>[k+'L',k+'R'])
const rest={p:book.position.clone(),q:book.quaternion.clone()}
const rates=process.env.RATE?[+process.env.RATE]:[25,30,60,100]
const cuts=process.argv.length>2?process.argv.slice(2).map(Number):[1.8,3.45,5.93,6.49,6.82,7.43,7.775,8.29,12.72,17.69,18.34,18.65,18.976,19.65,31.55,35.0,0]
const details={}
for(const rate of rates){
 let n=0
 const high={}
 for(const cut of cuts){
   const stop=cut||Infinity
   let prev,done=false,ret=false,t=0,tick=0
   for(;t<(cut||21.4)+13;){
     const dt=rate===100?(tick%29===7?.1:1/30):1/rate
     const w=go(t,dt,stop,!!cut)
     if(w.returning)ret=true
     const p=Object.fromEntries(keys.map(k=>[k,[world(k),quat(k)]]))
     p.book=[book.position.clone(),book.quaternion.clone()]
     const turn=w.book?.turn||0
     assert.ok(turn>=0&&turn<=1)
     const track=(name,x,k)=>{
       assert.ok(Number.isFinite(x))
       if(x>(high[name]?.value??-1))high[name]={value:x,bone:k,time:t,cut}
     }
     if(prev){
       for(const [k,[v,q]] of Object.entries(p)){
         const [pv,pq]=prev.p[k],d=pv.distanceTo(v),theta=pq.angleTo(q)
         const area=k==='book'?'书':'臂'
         track(area+'位移mm',1000*d,k)
         track(area+'速度m/s',d/prev.dt,k)
         track(area+'转角°',theta*180/PI,k)
         track(area+'角速度°/s',theta*180/PI/prev.dt,k)
       }
       track('翻页速度°/s',180*abs(prev.turn-turn)/prev.dt,'活动页')
     }
     n++;tick++
     if(t>0&&!w.atWindow){
       assert.equal(turn,0)
       assert.ok(book.position.distanceTo(rest.p)<1e-5&&book.quaternion.angleTo(rest.q)<1e-3)
       assert.ok(ret)
       done=true;break
     }
     prev={p,turn,dt}
     t+=dt
   }
   assert.ok(done,'超时 '+rate+' '+cut)
 }
 console.log(rate,n,...Object.entries(high).map(([k,d])=>k+'='+d.value.toFixed(3)+'@'+d.bone+'('+d.time.toFixed(3)+'s,cut'+d.cut+')'))
 details[rate]=high
}
for(const hi of Object.values(details)){
 assert.ok(hi['臂速度m/s'].value<3,'关节过快')
 assert.ok(hi['翻页速度°/s'].value<525,'突变翻页')
 assert.ok(hi['臂角速度°/s'].value<1320,'反向跳腕')
}
