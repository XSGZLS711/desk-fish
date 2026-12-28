// 进出窗湾、卧榻共用支撑时序。走近时被叫停，只完成正在进行的落脚。
// 已躺下或已经持书时，先还原到起身姿势，再归还给地板导航。
import {standFrom} from './rising.mjs'
import {SLIP,slip} from './shoes.mjs'
import * as T from 'three'
import {interruptStep, settleStep, handoff, atSeat, resumeSeat} from '../depart.mjs'
import {plant} from '../walk.mjs'
import {floorY} from '../../navigation.mjs'
import { phase, swing, limitHeight } from '@desk/room3d/actor/steps.mjs'
import { hairMotion } from '@desk/room3d/actor/hair.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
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
export function sitStart(mark,route,t,edge,level,centered=false,out=0,bare=0){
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
  slip(f,bare,level<.26)
  return f
}
export function landing(shoe,end,yaw,pitch,u,h=.09){
 const pos=shoe.position.clone().lerp(end,u)
 pos.y+=h*sin(u*PI)
 return {position:pos,yaw:mix(shoe.yaw,yaw,u),pitch:mix(shoe.pitch,pitch,u)}
}
// 坐稳、脚还踩着地时停在这一刻脱鞋，前后的动作照旧，只是晚一段。停下、接着动，前后各缓 CALM 秒，不会忽然定住。
export const DOFF=3.42
const CALM=.18
const soft=x=>x>CALM?x:x<-CALM?0:(x+CALM)**2/(4*CALM)
// 连脱鞋一共过了 tick 秒，动作走到第几秒。
const acted=tick=>DOFF+soft(tick-DOFF-SLIP)-soft(DOFF-tick)
/** 上去这一趟连脱鞋一共多少秒。 */
export const whole=r=>r.enter+SLIP
// 躺着看困了，平板落回怀里，过一会儿才合上眼。手里有东西就不翻身，也不拉被子。
const nod=[.52,2.55]
export function restCycle(layout,actions){
 let s=null
 const routineOf=(site,variant)=>variant==='tablet'?actions[site].view:actions[site]
 function sample(t,progress){
   const {at,cut,routine:r}=s
   // 上床时有一段坐着拢头发，从第 comb 秒开始。
   const {stay,gather}=r,enter=whole(r),comb=gather?gather.at+SLIP:Infinity
   const limit=s.hold?Infinity:enter+stay
   const end=Math.min(cut,limit)
   // 头发拢起来了、被子还没拉到胸口就叫她：照躺下的动作倒着坐起来。坐直了先停一下，等两手从头发上、从床上回到被头。拢头发那一段跳过去。
   const undo=t>=end&&end>comb&&end<enter+gather.undo
   const exiting=t>=end&&end>=enter&&!undo?r.release?.(end-enter,t-end,{seed:at,limit:limit-enter,tablet:s.tablet}):null
   const leave=exiting?.duration??r.leave??.83
   // 没躺稳就叫她的，转身以前先停下把拉过来的被子推回去，sooner 是推了几秒，joined 是接到起床的动作上几成。过了 wait 秒头和身子才往外转，那时两手已经让开了。
   let tick=Math.min(enter,t),rest=Math.max(0,t-enter),fade=1,ready=0,wait=0,sooner,joined
   if(t>=end){
     const dt=t-end
     if(undo){
       const from=Math.min(end,enter),brake=Math.min(.22,enter-from),back=brake?Math.max(0,dt-brake)-Math.min(dt,brake)*(1-Math.min(1,dt/brake)):dt
       const combed=comb+gather.long,rise=from<combed?0:brake+from-combed,upright=from<combed?dt:back-(from-combed),push=r.push(comb-SLIP)
       ready=Math.min(1,Math.max(0,upright/gather.ready))
       const after=soft(upright-gather.ready-CALM)
       sooner=Math.min(after,push);joined=phase(after,0,r.join)
       wait=rise+gather.ready+CALM+.3*push
       tick=upright<0?from-back:comb-(after-sooner)
       rest=Math.max(0,end-enter)*(1-phase(dt,0,.49))
     }else if(end<enter){
       // 先收住，再倒着走。被子已经拉过来的，在收住的那一刻停 push 秒，被子照旧倒着推回去。
       const brake=Math.min(.22,enter-end),push=r.push?.(acted(end))??0,back=q=>Math.min(q,brake)*(1-Math.min(1,q/brake))-Math.max(0,q-brake)
       const turned=back(dt-Math.min(push,Math.max(0,dt-brake/2)))
       tick=end+turned
       sooner=turned-back(dt);joined=phase(dt-brake,0,r.join??1)
       if(push)wait=brake+.3*push
       rest=0
     }else{
       rest=end-enter+Math.min(dt,leave*.66)
       fade=1-phase(dt,0,leave)
       tick=enter-Math.max(0,dt-leave)
       if(gather&&tick<comb+gather.long)tick-=gather.long
     }
   }
   const stop=r.landings.at(-1)
   let elapsed,land
   if(t>=end){
     if(end<stop)({tick,elapsed,land}=interruptStep(end,t,r.landings,s.site))
     else {elapsed=stop-tick;tick=Math.max(stop,tick)}
   }
   const nap=s.tablet?t-(s.nap??Infinity):0,doze=phase(nap,...nod)
   const bare=T.MathUtils.clamp((tick-DOFF)/SLIP,0,1),moment=tick+rest,walked=tick
   tick=acted(tick)
   const pose=r.body(Math.max(tick,0),rest,fade,layout,s.variant,exiting,t>=end?phase(t-end,wait,wait+.49):0,+s.tablet,doze,bare,
    {seed:at,limit:limit-enter,dozed:nap-nod[1],woken:t>=end?end-enter:Infinity,left:Math.max(0,t-end),cut:t>=end&&(undo||end<enter)?acted(end):undefined,ready,sooner,joined,walked})
   // 存下来的头发照这两个数放。moment 从走过来算起，连脱鞋、躺稳以后一直数下去。
   // rising 是醒神那一刻起过了几秒，还得先翻回仰面时那几秒是负的。没躺稳就叫她的，照身子倒着走到哪换算。
   pose.moment=moment
   if(t>=end)pose.rising=end>=enter&&!undo?t-end-(leave-(r.leave??0)):r.upright?.(walked,joined)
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
 moving:false,seated:s.sit===1,returning:s.returning,phase:s.returning?'return':s.phase,book:s.book,cover:s.cover,zzz:s.zzz})
}
