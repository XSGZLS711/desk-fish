// 先坐到床前边，撑床转身把脚放到毯下，再靠到压软的枕心。起身前还有一个醒神、回看的间隙。
// view 为 1 时躺着看平板：被子只拉到腰，两手都在外面，睁着眼。doze 到 1 就这样抱着平板睡着。
import {turnOut} from './rising.mjs'
import {bounce,loadSeat} from '../support.mjs'
import {SLIP} from './shoes.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {flatHand} from '@desk/desktop3d/desk-hands.mjs'
import {V,mix,pulse,local,sitStart,landing} from './rest.mjs'
import {restOnFold} from './fold.mjs'
import {guideArm,easeBend} from './arms.mjs'
import {quiltAt} from '../studio/quilt.mjs'
const {PI,sin,cos}=Math
const enter=8.33,stay=14.32,leave=1.49
const route=[
 [.48,-1,.962,-.349,.972],
 [.95, 1,1.11,-.197,.53],
 [1.39,-1,1.100,-.078,-.68],
 [1.87,1,1.226,-.065,-1.37],
 [2.36,-1,1.25,-.062,-PI/2]
]
function body(t,idle,fade,l,variant,exit,out=0,view=0,doze=0,bare=0){
 const s=sitStart(l.spots.bed,route,t,V(1.499,0,-.062),.322,true,out,bare)
 const brace=phase(t,3.39,4.28),pivot=phase(t,3.98,5.32),settle=phase(t,5.12,5.94)
 const recline=mix(phase(t,6.19,7.92),phase(t,5.63,7.32),out)
 const weight=mix(phase(t,5.73,7.67),phase(t,5.68,8.10),out)
 const breath=sin(idle*1.653+.7)*fade,slow=sin(.693*idle)*fade
 const cycle=idle%18.34
 const turn=pulse(cycle,4.68,6.42,10.34,12.89)*fade*(1-view)
 const roll=turn+.035*slow
 const sleep=1-view*(1-doze)
 const awake=(fade<1?1-fade:0)*sleep
 s.p.x+=.11*brace+.174*pivot+.11*settle-.018*turn
 s.p.z+=.037*pivot-.021*settle
 s.p.y+=.025*sin(brace*PI)+.018*sin(pivot*PI)+.011*sin(settle*PI)+.020*recline+.0028*breath*recline
 s.yaw+=PI/2*(.21*brace+.73*pivot+.06*settle)-.059*roll
 for(const [side,sign] of [['L',1],['R',-1]]){
   const rise=sign>0?phase(t,3.67,4.99):phase(t,3.98,5.29)
   const step=sin(PI*rise)
   // 先屈着膝，脚离得近，身子一探就够得着床尾的被子。往后躺时腿再在被子底下伸直。
   const v=V(1.783+.068*sign,.424-.031*recline,.262-.011*sign+.080*recline)
   v.x+=.11*settle-.048*roll
   v.y+=.013*sin(PI*settle)
   v.z-=.019*roll
   s[side]=landing(s[side],v,.086*sign-.119*roll,-.80+.105*sign-.15*recline,rise,.116)
   s[side].position.z+=.124*step
   s[side].position.x-=(sign>0?.129:.094)*step
 }
 s.out=out
 s.pull=pulse(t,4.82,5.56,6.15,6.91)*(1-out)
 s.reachDown=pulse(t,5.04,5.6,5.79,6.18)*(1-out)
 s.leadElbow=out*pulse(t,5.82,6.38,6.77,7.59)
 // 坐起来以后往前探，把被子一直送到脚边。
 s.push=out*pulse(t,5.30,5.70,6.05,6.75)
 s.stretch=out*pulse(t,4.11,4.66,4.92,5.42)
 s.p.z+=.052*s.pull+.022*s.leadElbow+.035*s.push
 s.p.x-=.018*s.reachDown

 turnOut(s,t,true,out)
 // 一坐上去床垫颠两下才停，脱鞋那一段动作里的时间不走，要另外算上。躺下去再轻轻沉一下。
 loadSeat(s,'bed',{recline,bob:(bounce(t-3.02+SLIP*bare,.036)+bounce(t-7.28,.015))*(1-out)})
 // 枕稳以后枕头上的窝在哪。头发铺在窝边上，窝不跟着头的每一点小动作变。
 s.support.nest={at:V(1.902-.010*turn,.314+.033*turn,-.558+.013*turn),k:phase(recline,.90,1)}
 s.look=-.17*pulse(t,.18,.74,1.6,2.4)+.22*pulse(t,3.55,4.39,5.62,6.09)
 // 平板收好以前两手放在被头上，起身前先回到被头，把被子推开。
 const rest=view*mix(phase(t,7.18,7.66),phase(t,6.65,7.55),out)*phase(fade,.02,.46)
 // 拉、推被子时平板让到左手边，等被头过了胸口再端回来。躺下时让得高一点、靠枕头一点，不蹭着拉上来的被头。
 const aside=view*pulse(t,4.83,5.58,mix(6.75,7.55,out),mix(7.45,8.25,out))
 Object.assign(s,{brace,pivot,settle,recline,slow,breath,roll,turn,awake,view,sleep,rest,
   cover:{weight,clock:t,out,view,side:roll,breath:breath*weight},
   roomy:t<1.5||recline>.9&&(!out||doze>.5&&t>8.3),spare:t<1.9||!out&&t>=7.02,free:view===1&&t>=7.62,lean:-1.05*recline,
   desk:{aside:{k:aside,at:V(s.p.x+.28,.575+.05*recline*(1-out),s.p.z+.13-mix(.27,.21,out)*recline),turn:rotate(-.12,PI/2,0),rise:1-.7*recline*out},tilt:mix(.4,.35,recline),lift:mix(.155,.14,recline)+.02*sin(PI*recline**1.4),out:mix(-.045,.02,recline),flat:recline,cup:.5*(1-recline**2),
     elbows:{L:.6*(1-recline**2),R:.4*(1-recline**2)},both:rest},
   phase:awake?'wake':turn>.18?'roll':recline===1?sleep<.5?'view':'sleep':weight>0?'tuck':s.sit?'settle':'approach'})
 return s
}
function expression(a,s){
 const {at:t,sit,bow,recline:r,settle,slow,breath,roll,turn,awake,sleep}=s
 const lean=pulse(t,3.36,4.27,5.01,5.65)
 const sigh=pulse(t,3.5,4.3,4.65,5.46)*(1-s.out)+.86*s.stretch
 const lie=mix(phase(t,5.98,7.92),phase(t,5.45,7.01),s.out)
 const waking=sin(awake*PI)
 a.hipTilt=-1.47*r;a.lay=r
 a.chestRoll=.086*lean+.075*s.pull-.146*(s.exitLean??0)
 a.tilt=mix(a.tilt+.84*s.pull+.28*s.reachDown+.56*s.push+.12*s.leadElbow+.279*bow+.157*(s.exitLean??0)+.098*lean-.172*settle,-1.50+.030*breath,r)
 a.side=r*(.045+.16*turn)-.21*s.leadElbow
 a.shoulders+=.26*s.leadElbow-.17*s.stretch+.194*lean-.094*r-.28*(s.exitTwist??0)
 a.pitch=mix(a.pitch+.27*s.pull+.16*s.push+.183*bow+.121*sit-.174*sigh,-.93+.089*turn+.042*slow+.163*waking,lie)
 a.yaw=mix(a.yaw-.19*s.pull+.206*lean-.41*(s.exitTwist??0),-.143-.181*turn+.043*slow,lie)
 a.nod=lie*(.453+.473*roll-.145*waking)*(.14+.86*sleep)
 a.roll-=.168*s.stretch
 a.roll+=.062*sigh-.04*lean
 a.smile=mix(a.smile,.188+.091*slow,lie)
 a.yawn=.83*sigh+.51*waking
 a.parted=.054*lie+.043*breath*lie
 a.close=Math.max(a.close,.71*sigh,.69*pulse(t,5.59,6.03,6.46,6.92),phase(t,6.78,7.71)*sleep*(1-phase(awake,.09,.65))*(1-s.out*phase(8.33-t,0,.46)),.98*pulse(awake,.59,.68,.71,.87))
 a.down+=.39*sit-.28*r
 // 右鬓角拨到耳后，梢头跟着落向枕头。
 a.sweep=.64*settle
 a.droop=settle
}
// 右手捏着被头近侧，左手在里面托着远侧，一路跟着被子走。盖好以后右手把被面往外抹平，搭在上面，左手在被子里放下。
// 起身时左肘撑着，右手把被子推到脚边再松开。
const held={R:.575,L:.25}
function arms(rig,s){
 const {at:t,recline:r,roll,awake,out,cover,view,rest}=s
 const grip=mix(phase(t,4.84,5.46),phase(t,5.55,6.12),out)*(1-rest)
 const hand=phase(t,1.96,2.82),release=phase(t,7.50,8.17)
 const w=cover.weight,lead=s.leadElbow
 const tuck=phase(t,4.90,5.50),lay=phase(t,7.36,8.04)
 const wake=sin(awake*PI)
 rig.hands.L.toward('lap',hand)
 rig.hands.R.toward('lap',hand).toward('quilt',grip).toward('drape',grip*release)
 for(const side of ['L','R']){
   const n=side==='L'?1:-1,near=side==='R'
   const pressure=pulse(t,2.66,3.33,4.68,5.31)
   const support=near?pressure:pressure*(1-.36*out)
   const wrist=local(s.p,s.yaw,n*(.215+.01*pressure),.016+.040*pressure,.103-.106*pressure)
   const palm=rotate(.91-.69*pressure,0,.06*n).multiply(flatHand(side,.07))
   if(near){
     const draw=phase(w,.18,.64)
     const {point}=quiltAt(cover,'Turn',mix(.16+.18*phase(t,5.5,6.1),.42,release),held.R+.10*release)
     const close=phase(w,.68,.997)
     const yaw=.24+.31*draw+.25*close
     const pitch=.22-.31*phase(w,0,.18)+.21*draw-.053*close
     const q=rotate(pitch,0,-.08+.64*close).multiply(flatHand(side,yaw))
     const grasp=point.sub(V(-.031,.104,-.004).applyQuaternion(q))
     grasp.y+=.002+.001*wake
     wrist.lerp(grasp,grip)
     wrist.y+=.055*sin(PI*grip)
     wrist.z-=.013*sin(PI*grip)
     palm.slerp(q,grip)
     // 醒后手背擦过耳侧，伸懒腰时肘领着腕抬起，另一手继续撑住身体。
     const stretch=local(s.p,s.yaw,-.272,.295,.145)
     wrist.lerp(stretch,s.stretch)
     const relaxed=rotate(-.94,0,.38+.19*sin(4.8*t)).multiply(flatHand(side,.046))
     palm.slerp(relaxed,s.stretch)
     wrist.y+=.031*s.stretch*sin(4.8*t)
     wrist.addScaledVector(V(-.045,.013,.082).applyQuaternion(rig.root.quaternion),sin(PI*s.stretch))
   }else{
     // 手背从里面顶着被头，腕在手后面。放下以后贴着身子，在被子底下。
     const {point,normal}=quiltAt(cover,'Turn',.45,held.L)
     const hold=point.addScaledVector(normal,-.055).add(V(-.01,-.012,-.082))
     const under=V(s.p.x+.167-.017*r-.028*roll-.054*lead,.441-.052*r+.018*roll+.013*lead,s.p.z+.211-.197*r)
     wrist.lerp(hold.lerp(under,mix(lay,1,out)),tuck)
     const brace=local(s.p,s.yaw,.214,.046,-.089)
     wrist.lerp(brace,lead)
     wrist.y+=.031*sin(PI*tuck)
     palm.slerp(rotate(.34-.04*r,0,.24).multiply(flatHand(side,.25+.48*r)),tuck)
   }
   // 躺着看时两手先搁在肚子上，平板就从这里拿起来。身子往后靠，搁手的地方跟着转。
   const belly=V(n*.095,.171,.199).applyQuaternion(rotate(-1.50*r,0,0))
   const idle=near?rest:view*phase(t,7.18,7.66)*(1-out*(1-phase(t,6.75,8.2)))
   wrist.lerp(local(s.p,s.yaw,belly.x,belly.y,belly.z),idle)
   palm.slerp(rotate(-1.05,0,n*.62).multiply(flatHand(side,.2)),idle)
   const solve=()=>guideArm(rig,side,wrist,palm,hand,near?.4+.22*grip:.27+.42*lead,-.031-.036*r)
   solve()
   // 手指贴着被面。要腾出这只手去扶平板时先松开，不然平板那边刚接过去又被拽回来，手会闪一下。loose 是这只手离开平板几成。
   const press=phase(grip,.90,1)*(1-view*(1-out)*phase(t,6.72,7.02))
   if(near&&press)s.finishHands=loose=>restOnFold(rig,s,press*loose,held.R+.10*release,d=>{wrist.y+=d;solve()})
   easeBend(rig,side,near?.78:.67,near?1-grip:1)

 }
}
export const bedVisit={landings:route.map(step=>step[0]),enter,stay,leave,body,expression,arms}
