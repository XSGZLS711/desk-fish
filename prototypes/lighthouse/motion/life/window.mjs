// 坐到弧窗前沿，撑手挪入，先左脚后右脚探上软垫。转头看雨时书仍由腿和两手共同托住。
// 看视频时同样坐上来，书留在窗台上，撑稳以后两手去捧平板。
import {turnOut} from './rising.mjs'
import {loadSeat,settling} from '../support.mjs'
import {SLIP} from './shoes.mjs'
import { phase } from '@desk/room3d/actor/steps.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
import { DOFF,V,mix,pulse,local,sitStart,landing } from './rest.mjs'
import {readArms,propArms} from './reading.mjs'
const {cos,sin,PI}=Math
const enter=8.3,stay=13.1
// 落脚点在身体前后交替，髋部经过两脚支撑线上方，不能跟着迈出的脚移到极限。
// 坐下时刻、最后双脚位置与起身后的路径端点不变。
const route=[
 [.34,1,-.096,-1.216,-2.20],
 [.68,-1,-.220,-1.271,-1.89],
 [1.02,1,-.369,-1.316,-1.52],
 [1.36,-1,-.545,-1.337,-.955],
 [1.70,1,-.590,-1.328,-.246],
 [2.06,-1,-.645,-1.356,.016],
 [2.39,1,-.645,-1.356,0],
]
// 这一行程同时驱动指腹与纸页，第二次翻回沿完全相同的曲面。
// 中途换活动时，先保留原方向的切向速度，再缓入回翻动作。纸页未动就直接还书。
function leafAge(age){
 const u=Math.max(0,Math.min(2.37,(age%13.1)-9.01))
 return age%26.2<13.1?u:2.37-u
}
function release(age,dt){
 const start=leafAge(age)
 const duration=Math.max(.83,.23+start/1.61)
 const speed=(leafAge(age+.0005)-leafAge(age-.0005))*1000
 const brake=.18,x=Math.min(dt/brake,1)
 const travel=(dt<brake?dt*x*(1-x/3):dt-brake/3)
 // 还书前指腹往回拂，前段先借力过中缝，再放轻掌根。若翻页尚未完成则先刹住。
 const k=Math.min(1,travel/(duration-brake/3))
 const u=k+.083*phase(start,1.75,2.37)*sin(PI*k)**2
 return {duration,leaf:Math.max(0,Math.min(2.37,start*(1-u)+speed*dt*(1-x)**2))}
}
// 几时碰着软垫。撑着手往里挪三下，出来时往前挪两下，每一下几时落定、落得多重。
const touchdown=3.10,inward=[[3.94,.013],[4.70,.019],[5.64,.018]],outward=[[5.10,.015],[4.13,.017]]
// walked 是连脱鞋一共走了几秒，倒着走的时候往回数。
function sit(t,l,out,bare,walked=t+SLIP*bare){
 const {seat,yaw}=l.contact.window
 const s=sitStart(l.spots.window,route,t,V(seat[0],0,-1.633),seat[1],true,out,bare),short=s.p.y-seat[1]-.072
 const a=phase(t,3.52,4.15),b=phase(t,4.14,4.99),c=phase(t,5.15,5.91)
 s.p.z-=.074*a+.212*b+.156*c
 s.p.y+=.012*sin(a*PI)+.021*sin(b*PI)+.017*sin(c*PI)
 s.p.x-=.031*sin(a*PI)-.023*sin(b*PI)
 s.yaw+=yaw*(.36*a+.56*b+.08*c)
 // 脚跟踩进软垫里一厘米多。
 const pivot=V(seat[0],.274,-1.919)
 for(const [side,sign] of [['L',1],['R',-1]]){
   const lift=sign>0?phase(t,3.67,4.86):phase(t,3.89,5.12)
   const heading=yaw+.094*sign
   const mid=local(pivot,yaw,.066*sign,0,.367)
   const high=side==='L'?.079:.099
   s[side]=landing(s[side],mid,heading,sign>0?-.397:-.18,lift,high)
   const travel=sin(PI*lift)
   s[side].position.x+=(sign>0?.027:.103)*travel
   s[side].position.z+=(sign>0?.164:.067)*travel-.156*c
   s[side].position.y+=.021*sin(c*PI)-c*(sign>0?.0055:.0114)
   s[side].position.x+=.018*c
   // 上窗时两脚沿身前绕上软垫，一只平稳后另一只才收起。膝盖始终在围裙下。
   const moving=s[side].position
   const extend=phase(lift,.061,.391)*(1-phase(t,4.97,5.45))
   const arc=local(s.p,s.yaw,sign*(.071+.035*travel),0,.383)
   arc.y=Math.min(moving.y,.290+.002*travel)
   moving.lerp(arc,extend)
 }
 s.look=.25*pulse(t,.11,.45,1.82,2.52)+.33*pulse(t,3.36,4.53,5.5,6.07)
 s.out=out
 turnOut(s,t,false,out)
 // 坐上来软垫先压到底，再把她弹起来，颠几下，慢慢陷下去。往里挪、往外挪，每落一下也轻轻颠一颠。
 const since=at=>walked-at-(at>DOFF?SLIP:0),each=(hits,way)=>hits.reduce((all,[at,much])=>all+settling(way*since(at),much),0)
 return loadSeat(s,'window',{plopped:{at:since(touchdown),short},bob:mix(each(inward,1),each(outward,-1),out),out})
}
function body(t,idle,fade,l,variant,exit,out=0,view=0,doze=0,bare=0,{walked}={}){
 const s=sit(t,l,out,bare,walked)
 const book=l.contact.book
 const touch=phase(t,5.99,6.76)
 const move=phase(t,6.71,8.05)
 const turn=phase(t,6.93,7.95)
 const hold=phase(t,7.51,8.27)
 const rest=V(...book.hinge)
 const edge=phase(t,6.47,6.96)*(1-phase(t,7.06,7.62))
 const roll=-.045*edge
 const pivotQ=rotate(0,book.yaw,0)
 const ramp=rotate(-.578*edge,book.yaw,roll)
 const b0=V(.103,0,-.086).applyQuaternion(pivotQ).add(rest).sub(V(.103,0,-.086).applyQuaternion(ramp))
 const lap=local(s.p,s.yaw,0,.1725,.263)
 const position=b0.lerp(lap,move)
 // 合上画页后沿半弧把书送回窗台，掌心继续留在书底，临落垫时再松开。
 const carry=out*sin(move*PI)*.63
 position.addScaledVector(V(sin(s.yaw),0,cos(s.yaw)),.015*carry)
 position.y+=.012*carry
 // 书脊在封底接近膝前裙褶时先略作托举，再缓缓靠实。
 position.y+=.116*sin(move*PI)+.0037*pulse(t,7.847,7.947,7.997,8.098)
 position.addScaledVector(V(sin(s.yaw),0,cos(s.yaw)),.059*sin(PI*move)+.051*pulse(t,6.66,7.005,7.21,7.6))
 position.addScaledVector(V(cos(s.yaw),0,-sin(s.yaw)),.064*sin(PI*move)-.031*pulse(t,6.65,7.022,7.42,7.905))
 const quaternion=ramp.slerp(rotate(.195,s.yaw-PI,.014),turn)
 const clock=idle%13.1
 const leaf=exit?.leaf??leafAge(idle)
 const watch=pulse(clock,1.35,3.19,6.59,8.41)*fade
 const page=phase(leaf,.79,1.86)
 const flip=pulse(leaf,0,.79,1.727,2.37)
 const brush=out*pulse(leaf,0,.28,.48,.77)
 const catchLeaf=out*pulse(leaf,1.76,1.96,2.11,2.37)
 // 掀页时把书轻轻斜推，远离胸前领结。左手托着的角随书轻移。
 position.addScaledVector(V(sin(s.yaw),0,cos(s.yaw)),.0105*flip)
 const reach=pulse(t,5.77,6.52,6.80,7.73)
 const relax=hold*(.12+.05*watch)
 Object.assign(s,{brush,catchLeaf,move,reach,touch,hold,relax,roll,watch,clock,flip,
   book:{position,quaternion,turn:page},
   phase:hold===1?watch>.5?'watch':flip>.1?'page':'read':move>0?'lift':s.sit?'settle':'approach'})
 return s
}
function expression(a,s){
 const {at:t,sit,bow,reach,relax,hold,watch,clock,fade,move}=s
 const lean=pulse(t,3.53,4.07,5.22,6.17)
 a.pitch+=.165*bow+.127*sit+.232*reach+.24*hold-.69*watch-.089*s.flip+s.jolt
 a.tilt+=.29*bow+.149*(s.exitLean??0)+.122*lean+.19*reach-relax
 a.shoulders-=.23*(s.exitTwist??0)
 a.shoulders+=.14*reach-.082*watch
 a.chestRoll=.107*(s.exitLean??0)-.425*reach-.08*lean+.032*hold
 a.yaw-=.39*(s.exitTwist??0)
 a.yaw+=.51*reach+.096*watch+hold*fade*(1-watch)*.117*sin(12*PI*clock/13.1)
 a.roll+=-.147*reach-.081*watch+.045*hold
 a.smile+=.54*watch+.092*hold
 a.intent=.32*hold*(1-watch)
 a.down+=.5*sit+.25*hold-.85*watch
 a.notice+=.46*watch
 a.close=Math.max(a.close,.95*fade*pulse(clock,1.69,1.78,1.85,2.06),.88*fade*pulse(clock,7.19,7.28,7.31,7.46))
 a.parted+=.12*watch
 a.eyes+=3.96*watch+5*hold*fade*sin(clock*12*PI/13.1+.47)
 a.sweep=.51*move
}
// 平板比站着时抬高一掌、放平一些，往怀里收一点，下沿刚好在裙子上方，两臂还弯着。起身时上身往前倾，鬓角垂下来，平板拿远一点。
// 大半时间盯着屏幕，隔半分钟抬头望一眼海，再朝屋里笑笑。
const cycle=31.4
function lounge(t,idle,fade,l,variant,exit,out=0,view=0,doze=0,bare=0,{walked}={}){
 const s=sit(t,l,out,bare,walked),clock=Math.max(0,idle%cycle-cycle+8.9)
 const watch=pulse(clock,1.35,3.19,6.59,8.41)*fade
 const hold=phase(t,5.13,5.91)
 return Object.assign(s,{reach:0,move:0,flip:0,hold,watch,clock,relax:hold*(.12+.05*watch),
   roomy:t<1.5,spare:t<1.95||t>=(out?5.78:5.16),free:t>=5.36,ahead:Math.max(watch,pulse(clock,6.49,7.37,8.07,8.88)*fade),desk:{tilt:.4,lift:.190,out:mix(-.045,-.01,out),cup:.5,elbows:{L:.6,R:.4}},
   phase:s.sit<1?'approach':t<5.91?'settle':'view'})
}
export const windowVisit={landings:route.map(step=>step[0]),enter,stay,leave:release(stay,0).duration,release,body,expression,arms:readArms}
export const windowView={landings:windowVisit.landings,enter:5.95,stay,leave:.66,body:lounge,expression,arms:propArms}
