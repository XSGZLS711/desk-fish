// 进出窗湾、卧榻共用支撑时序。走近时被叫停，只完成正在进行的落脚。
// 已躺下或已经持书时，先还原到起身姿势，再归还给地板导航。
import {standFrom} from './rising.mjs'
import * as T from 'three'
import {interruptStep, settleStep, handoff, atSeat, resumeSeat} from '../depart.mjs'
import {plant} from '../walk.mjs'
import {floorY} from '../../navigation.mjs'
import { phase, swing, limitHeight } from '@desk/room3d/actor/steps.mjs'
import { hairMotion } from '@desk/room3d/actor/hair.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
import { flatHand } from '@desk/desktop3d/desk-hands.mjs'
export const V=(...v)=>new T.Vector3(...v)
export const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
export const mix=(a,b,t)=>a+(b-a)*t
export const local=(p,yaw,x,y,z)=>V(x,y,z).applyQuaternion(rotate(0,yaw,0)).add(p)
const {sin,cos,PI}=Math

// 每只脚从上个脚印出发。先完成落脚，转身时相邻脚印的身体朝向和前进速度连续。
function approach(mark,steps,t,stop,centered){
  const at=(x,z,y,sign,width=.069)=>plant({x,z,yaw:y,width},sign,floorY)
  const shoe={L:at(mark.x,mark.z,mark.yaw,1),R:at(mark.x,mark.z,mark.yaw,-1)}
  // 转过弧窗，前足不等于髋心。先按实际足印求支撑线中点，再在中点间连续插值。
  const stance={L:shoe.L,R:shoe.R}
  const marks=[[0,mark.x,mark.z,mark.yaw]]
  for(const [end,sign,x,z,q,w] of steps){
    stance[sign===1?'L':'R']=at(x,z,q,sign,w)
    const l=stance.L.position,r=stance.R.position
    marks.push([end,centered?(l.x+r.x)/2:x,centered?(l.z+r.z)/2:z,q])
  }
  const p=V(mark.x,.475,mark.z)
  let yaw=mark.yaw,sway=0,beat=0,active=0,cycle=0
  for(let i=0;i<steps.length;i++){
    const [end,sign,x,z,q,w]=steps[i],start=marks[i][0]
    const side=sign===1?'L':'R',goal=at(x,z,q,sign,w)
    if(t>=end) {
      shoe[side]=goal
      p.x=marks[i+1][1];p.z=marks[i+1][2];yaw=q
      continue
    }
    const u=(t-start)/(end-start)
    shoe[side]=swing(shoe[side],goal,T.MathUtils.clamp((u-.06)/.88,0,1),sign)
    const cubic=k=>{
      const a=marks[i][k],b=marks[i+1][k],last=marks[i-1]?.[k],next=marks[i+2]?.[k]
      const da=i?.5*(b-last):0,db=i+1<steps.length?.5*(next-a):0
      return mix(a,b,phase(u,0,1))+u*(1-u)*(da*(1-u)-db*u)
    }
    yaw=cubic(3)
    cycle=((sign===1?0:1)+u)*PI
    active=.76*pulse(t,0,.39,stop-.44,stop)
    beat=-active*cos(cycle)
    sway=-active*sin(cycle)
    p.set(cubic(1)+.015*sway*cos(yaw),.475-.023*active*cos(cycle-.32)**2,cubic(2)-.015*sway*sin(yaw))
    break
  }
  p.y+=Math.min(shoe.L.position.y,shoe.R.position.y)-.088
  limitHeight(p,shoe.L,shoe.R,yaw,sway,active)
  return {p,...shoe,yaw,active,sway,beat,cycle}
}
export function sitStart(mark,route,t,edge,level,centered=false,out=0){
  const stop=route.at(-1)[0]
  const f=approach(mark,route,t,stop,centered)
  f.base=f.p.clone()
  f.plants={L:{...f.L,position:f.L.position.clone()},R:{...f.R,position:f.R.position.clone()}}
  const u=phase(t,stop,stop+1.12),k=phase(t,stop,stop+.95)
  f.p.x=mix(f.p.x,edge.x,u)
  f.p.z=mix(f.p.z,edge.z,u)
  f.p.y=mix(f.p.y,level+.072,.63*k+.37*u)
  f.sit=u;f.bow=sin(PI*u);f.twist=-.045*f.beat
  standFrom(f,level>.26?'bed':'window',t,stop,edge,level+.072,out)
  f.x=f.p.x;f.z=f.p.z
  return f
}
export function landing(shoe,end,yaw,pitch,u,h=.09){
 const pos=shoe.position.clone().lerp(end,u)
 pos.y+=h*sin(u*PI)
 return {position:pos,yaw:mix(shoe.yaw,yaw,u),pitch:mix(shoe.pitch,pitch,u)}
}
// 躺着看困了，先收平板，再在这段时间里拉上被子合眼。
const nod=[.52,2.55]
export function restCycle(layout,actions){
 let s=null
 const routineOf=(site,variant)=>variant==='tablet'?actions[site].view:actions[site]
 function sample(t,progress){
   const {at,cut,routine:r}=s
   const {enter,stay}=r
   const limit=s.hold?Infinity:enter+stay
   const end=Math.min(cut,limit)
   const exiting=t>=end&&end>=enter?r.release?.(end-enter,t-end):null
   const leave=exiting?.duration??r.leave??.83
   let tick=Math.min(enter,t),rest=Math.max(0,t-enter),fade=1
   if(t>=end){
     const dt=t-end
     if(end<enter){
       const brake=Math.min(.22,enter-end)
       tick=end+Math.min(dt,brake)*(1-Math.min(1,dt/brake))-Math.max(0,dt-brake)
       rest=0
     }else{
       rest=end-enter+Math.min(dt,leave*.66)
       fade=1-phase(dt,0,leave)
       tick=enter-Math.max(0,dt-leave)
     }
   }
   const stop=r.landings.at(-1)
   let elapsed,land
   if(t>=end){
     if(end<stop)({tick,elapsed,land}=interruptStep(end,t,r.landings,s.site))
     else {elapsed=stop-tick;tick=Math.max(stop,tick)}
   }
   const view=s.tablet?1-phase(t-(s.nap??Infinity),...nod):0
   const pose=r.body(Math.max(tick,0),rest,fade,layout,s.variant,exiting,t>=end?phase(t-end,0,.49):0,view)
   pose.routine=r
   pose.enter=tick;pose.restAge=rest;pose.fade=fade
   pose.returning=t>=end;pose.at=Math.max(tick,0)
   pose.site=s.site;pose.time=t
   settleStep(pose,progress??elapsed,land)
   return pose
 }
 function update(time,gesture,gait,walk){
   if(!s){
    if(!walk||walk.moving||!actions[gesture?.name]||gesture.until<=time||time-gesture.at>.2)return
    const site=gesture.name,point=layout.spots[site]
    if(Math.hypot(point.x-walk.x,point.z-walk.z)>.003)return
    s={at:gesture.at,hold:gesture.hold,site,variant:gesture.variant,cut:Infinity,routine:routineOf(site,gesture.variant),
      tablet:gesture.variant==='tablet',tick:0}
    s.hair=hairMotion(sample(0))
   }
   const stop=s.routine.landings.at(-1)
   if(resumeSeat(s,gesture,s.site,stop)){
     s.hold=gesture.hold
     s.variant=gesture.variant
     s.routine=routineOf(s.site,s.variant)
     s.tablet=s.variant==='tablet'
     s.nap=undefined
     s.cut=Infinity
   }
   const t=time-s.at
   if(s.tablet&&gesture?.at===s.at&&gesture.variant!=='tablet')s.nap??=t
   if(t<0){s=null;return}
   if(s.cut===Infinity&&(gesture?.at!==s.at||gesture.until<=time))s.cut=gesture?.at===s.at?Math.max(0,gesture.until-s.at):t
   let pose=sample(t)
   if(s.cut>=stop)pose=atSeat(s,gait,s.site,stop,t,pose,sample)
   if(handoff(gait,pose,s.site)){
     s=null
     return
   }
   // 切回久置窗口时，只重放弹簧可以感知的一段历史。
   if(t*60-s.tick>180){s.tick=Math.floor(t*60)-120;s.hair=hairMotion(sample(s.tick/60))}
   while(s.tick<=t*60+1e-6)s.strands=s.hair(sample(s.tick++/60))
   pose.strands=s.strands
   return pose
 }
 return {update}
}
export function blendRest(p,w,s){
 const k=phase(s.at,0,.48)*(s.releaseWeight??1)
 s.strands=s.strands.map((x,i)=>mix(p.strands[i],x,k))
 p.mood=Object.fromEntries(Object.entries(p.mood).map(([key,v])=>[key,v*(1-k)]))
 Object.assign(p,s)
 p.visit=s
 p.look=s.look??0;p.eyes=p.look;p.shoulders=.27*p.look
 Object.assign(w,{site:s.site,age:s.time,busy:true,atBed:s.site==='bed',atWindow:s.site==='window',x:s.p.x,z:s.p.z,yaw:s.yaw,
 moving:false,seated:s.sit===1,returning:s.returning,phase:s.returning?'return':s.phase,book:s.book,cover:s.cover})
}
export function placeHand(rig,s,side,goal,rot,w){
 if(w<=0)return
 const wrist=rig.root.worldToLocal(goal.clone())
 rig.hold(side,wrist,rot,w)
}
export function brace(rig,s,hand){
 const k=phase(s.at,1.97,2.75)
 for(const side of ['L','R']){
   const sign=side==='L'?1:-1
   const position=local(s.p,s.yaw,sign*mix(.236,.216,s.sit),mix(-.031,-.052,s.sit),mix(.127,-.021,s.sit))
   placeHand(rig,s,side,position,rotate(.23,0,.10*sign).multiply(flatHand(side,-.19)),k)
 }
 rig.poseFingers(1,0,0,1-.95*k)
}
