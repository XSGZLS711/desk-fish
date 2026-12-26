// 先找视线，再让呼吸、支撑腿和手势接上。眼、头、锁骨和手腕使用不同到达时刻。
import * as T from 'three'
import { left, phase, limitHeight } from '@desk/room3d/actor/steps.mjs'
import { lasting,leaving } from './spans.mjs'
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
const clamp=T.MathUtils.clamp
const ahead=yaw=>new T.Vector3(Math.sin(yaw),0,Math.cos(yaw))
const {sin,cos,PI}=Math
export function hello(a,p,t,w,cameraYaw,floorY){
 const act=(...beats)=>w*pulse(t,...beats)
 const turn=clamp(cameraYaw,-.84,.84)
 const focus=act(.025,.33,2.59,3.18)
 const reach=act(.32,.92,2.05,2.87)
 const roll=act(.16,.79,1.89,2.77)
 const lift=act(.14,.58,2.65,3.21)
 const listen=act(.11,.41,.47,.85)
 const lean=act(.3,.97,2.17,3.05)
 const shift=act(.19,.67,2.61,3.24)
 const play=act(.68,.95,2.02,2.33)
 const x=t-.76
 const wave=sin(x*8.71-.16*sin(4*x))
 const flick=sin((x-.105)*8.71)
 const spring=act(.59,.98,1.88,2.4)*sin(8.71*x-.46)
 const step=act(.53,.963,2.02,2.46)
 // 右脚点步。取消时沿同一抬脚弧线退回；左脚的鞋跟和鞋尖固定。
 // 脚抬得低，手放下来压到裙侧以前就收回，膝盖不会从裙子里露出来。
 const R=p.R,y=p.yaw,ankle=R.position.clone()
 const point=ankle.clone().addScaledVector(left(y),-.052).addScaledVector(ahead(y),.095)
 const floor=floorY(point.x+.106*sin(y-.23),point.z+.106*cos(y-.23))
 const pitch=.178*step,arc=sin(PI*step)**2
 point.y=.088+floor+(floor>0?.0007:0)
 ankle.lerp(point,step)
 ankle.y+=.015*arc+.117*sin(pitch)+.088*(cos(pitch)-1)
 p.R={position:ankle,pitch,yaw:R.yaw-.19*step}
 a.pointing=act(.38,.55,2.46,2.8)
 p.p.addScaledVector(left(y),.052*shift).addScaledVector(ahead(y),.019*lean)
 p.p.y-=.022*listen+.007*shift+.008*act(2.1,2.42,2.5,3)-.0032*spring
 p.twist-=.027*lean
 p.sway+=.16*lift
 limitHeight(p.p,p.L,p.R,p.yaw+p.twist,p.sway,p.active)
 a.eyes+=6.4*turn*focus
 a.yaw+=turn*act(.05,.59,2.40,3.23)-.075*roll
 a.shoulders+=.13*turn*act(.13,.71,2.24,3.12)-.034*reach
 a.pitch+=.055*listen-.125*lean+.019*spring
 a.tilt+=.068*lean+.03*listen
 a.roll+=.17*roll+.018*spring
 a.chestRoll=-.009*lift+.004*spring
 a.leftArm=-.86*act(.16,.94,2.02,3.09)
 a.wave=reach
 a.hello=wave*play
 a.flick=flick*play
 a.relax=act(.30,.69,2.23,2.79)
 a.close=Math.max(a.close,.68*act(.23,.32,.346,.46),.87*act(1.31,1.46,1.61,1.76))
 a.notice+=.81*act(.02,.31,.43,.91)
 a.delight=(.216+.61*a.close)*act(.62,.94,1.99,2.37)
 a.smile+=.75*act(.17,.64,2.16,3.18)
 a.laugh=.48*act(.55,.91,1.94,2.36)
 a.parted=.18*listen+.45*act(.44,.85,1.88,2.28)+.06*spring
 a.twitch=.124*act(.06,.26,.48,.82)+.058*spring
}
export function notice(a,p,t,w,yaw,point,kind){
 const act=(...beats)=>w*pulse(t,...beats)
 const obj=clamp(yaw,-1.03,1.03)
 const angle=point?Math.atan2(point.y-p.p.y-.43,Math.hypot(point.x-p.p.x,point.z-p.p.z)):0
 const high=clamp(angle,-.51,.67)
 const eye=act(.01,.19,3.46,4.07)
 const head=act(.12,.61,3.51,4.38)
 const torso=act(.24,.93,3.2,4.3)
 const glint=act(.4,.72,1.03,1.57)
 const gaze=act(1.29,2.01,2.46,3.65)
 const orb=kind==='orb'||kind==='starLight'
 a.eyes+=8*obj*eye+(orb?5*sin(4*t):2.8)*gaze
 a.yaw+=obj*.89*head+(orb?.045*sin(3.7*t):-.057)*gaze
 a.roll+=(orb?-.174:.087)*gaze+.032*glint
 a.shoulders+=.39*obj*torso
 a.pitch+=-(high+.071)*head+.047*gaze
 a.tilt+=(-.16*high+.096)*torso
 a.down+=(high<0?.58:-.19)*eye
 a.smile+=.57*gaze-.22*glint
 a.notice+=.92*glint+.51*gaze
 a.delight=.39*gaze
 a.round=.86*glint;a.parted=.45*glint+.125*gaze
 a.twitch=.12*glint
 a.close=Math.max(a.close,.89*act(1.13,1.23,1.25,1.38))
}
export function presence(a,p,time,gesture,poke=null){
 const {active,mood,visit}=p
 const rest=1-active
 const duration=gesture?lasting(gesture,{wave:3.25,plush:5.75,gaze:7,notice:4.4}[gesture.name]??100000):0
 const gone=gesture?.until===undefined?0:phase(time-gesture.until,leaving(gesture)-.42,leaving(gesture))
 const occupied=gesture?pulse(time-gesture.at,.0,.33,duration-.55,duration)*(1-gone):0
 const free=visit?1-phase(visit.at??1,0,.44)*(visit.releaseWeight??1):1-occupied
 const t=(time+1.31)%17.84, u=(time+2.83)%11.29
 const glance=pulse(t,3.1,3.34,4.23,4.46)-pulse(t,8.6,8.76,9.74,10.02)+.74*pulse(t,12.06,12.31,14.3,14.58)
 const follow=pulse(t,3.2,3.85,4.16,5.07)-pulse(t,8.72,9.26,9.83,10.53)+.74*pulse(t,12.21,13.1,14.4,15.04)
 const blink=Math.max(...[3.58,5.75,5.99,10.06,13.84,17.52].map((q,i)=>pulse(t,q,q+.081,q+.102,q+(i===3?.316:.223))))
 const transfer=.82*sin(.94*time+.56)+.18*sin(.43*time)
 const relaxed=free*rest
 // 站久后轮换支撑腿，偶尔低头看指尖、屈起手指，放下时手背先回正。
 const idle=(p.idleClock+2.41)%33.79,play=p.idleWeight*pulse(idle,7.07,8.13,9.73,10.96)
 const gaze=p.idleWeight*pulse(idle,6.83,7.42,9.3,10.59)
 // 闲时把重心留在一侧，放松另一只膝。手在腰间停一阵，再顺着围裙边放松。
 const leisure=phase(p.idleClock,.08,.69)*p.idleWeight*relaxed
 if(leisure){
   const hold=p.idleClock%30.14
   const toLeft=Math.tanh(2.1*sin(.614*p.idleClock+.77)+.47*sin(1.355*p.idleClock))
   const listen=pulse(hold,9.02,9.68,11.67,13.46)
   const mind=pulse(hold,19.28,20.05,22.15,23.17)
   const glanceAt=listen-mind*.78
   p.p.addScaledVector(left(p.yaw),.026*toLeft*leisure)
   p.p.y-=(.008+.003*(1-toLeft**2))*leisure
   p.twist+=.083*leisure*toLeft
   a.chestRoll=(a.chestRoll??0)+.048*leisure*toLeft
   a.yaw-=.318*leisure*glanceAt
   a.pitch-=.139*leisure*glanceAt
   a.down-=.217*leisure*glanceAt
   a.eyes-=3.93*leisure*(pulse(hold,8.78,9.1,11.62,12.01)-mind*.64)
   a.shoulders-=leisure*(.154*glanceAt+.086*toLeft)
   a.roll+=leisure*(.129*listen+.041*sin(time*1.83))
   a.loose=leisure
   a.hold=leisure*(1-.26*pulse(hold,6.71,8.42,11.68,13.15)-.33*pulse(hold,22.05,24.14,26.59,29.03))
   a.drawHem=leisure*pulse(hold,12.72,13.98,15.41,17.21)
   a.foldHands=leisure*pulse(hold,15.62,17.43,19.71,21.94)
 }
 a.idle=relaxed
 a.inspect=relaxed*play
 a.curl=relaxed*p.idleWeight*pulse(idle,8.04,8.55,8.82,9.35)
 a.yaw+=.285*relaxed*gaze
 a.eyes+=2.1*relaxed*gaze
 a.pitch+=.211*relaxed*gaze
 a.down+=.42*relaxed*gaze
 a.smile+=.18*a.curl
 a.roll-=.12*relaxed*gaze
 // 星星亮起来那一下、被戳得一惊又瞪着你的时候，眼睛睁得大大的，不眨。
 const awed=Math.max(gesture?.name==='gaze'?pulse(time-gesture.at,1.2,1.45,2.9,3.2):0,poke?pulse(time-poke.at,0,.06,1.2,1.5):0)
 a.close=Math.max(a.close,blink*(gesture?.name==='wave'?free:1)*(1-awed))
 a.eyes+=relaxed*7.6*(glance-.66*follow)+free*.63*sin(2.49*time)
 a.yaw+=.163*follow*relaxed
 a.roll+=relaxed*(.051*follow+.044*transfer)
 a.pitch+=relaxed*(.054*pulse(u,4.8,5.99,6.79,7.85)-.048*follow)
 a.twitch+=free*(.082*pulse(u,1.91,2.04,2.15,2.48)+.038*sin(3.84*time))
 a.delight+=relaxed*.34*pulse(u,.42,1.59,2.28,3.41)
 a.smile+=relaxed*(.21*sin(.86*time)+.19*follow)
 a.notice+=.4*relaxed*Math.abs(glance)
 a.parted+=relaxed*(.044+.038*a.breath+.118*pulse(t,8.69,9.01,9.14,9.73))
 if(!visit||free>0){
   const sway=(.018*transfer+.009*sin(.51*time))*relaxed*(1-.52*(p.turning??0))
   p.p.addScaledVector(left(p.yaw),sway)
   p.p.y+=relaxed*(.0014*a.breath-.004*(1-transfer**2))
   p.twist+=.049*transfer*relaxed
   a.tilt+=.013*a.breath*relaxed-.008*active*p.beat
   a.chestRoll=(a.chestRoll??0)+.024*transfer*relaxed-.016*p.sway*active
   a.shoulders+=.042*relaxed*sin(.77*time)+.052*active*p.beat
   a.sleeve=relaxed
   a.pitch+=.025*active*sin(p.cycle*2-.58)
   a.roll+=.017*active*p.beat
   a.delight+=.29*active*mood.happy
   a.parted+=active*(.145*mood.hurry+.122*mood.happy)
 }
 a.down=clamp(a.down,0,1);a.smile=clamp(a.smile,0,1);a.notice=clamp(a.notice,0,1)
}
