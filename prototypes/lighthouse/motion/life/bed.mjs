// 先坐到床前边，撑床转身把脚放到毯下，再靠到压软的枕心。起身前还有一个醒神、回看的间隙。
// view 为 1 时躺着看平板：被子只拉到腰，两手都在外面，睁着眼。doze 到 1 就这样抱着平板睡着。
import {turnOut} from './rising.mjs'
import {loadSeat} from '../support.mjs'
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
function body(t,idle,fade,l,variant,exit,out=0,view=0,doze=0){
 const s=sitStart(l.spots.bed,route,t,V(1.499,0,-.062),.322,true,out)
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
 s.p.y+=.025*sin(brace*PI)+.018*sin(pivot*PI)+.011*sin(settle*PI)+.005*recline+.0028*breath*recline
 s.yaw+=PI/2*(.21*brace+.73*pivot+.06*settle)-.059*roll
 for(const [side,sign] of [['L',1],['R',-1]]){
   const rise=sign>0?phase(t,3.67,4.99):phase(t,3.98,5.29)
   const step=sin(PI*rise)
   const v=V(1.783+.068*sign,.424,.328-.011*sign)
   v.x+=.11*settle-.048*roll
   v.y+=.013*sin(PI*settle)
   v.z-=.019*roll
   s[side]=landing(s[side],v,.086*sign-.119*roll,-.71+.105*sign,rise,.116)
   s[side].position.z+=.124*step
   s[side].position.x-=(sign>0?.129:.094)*step
 }
 s.out=out
 s.pull=pulse(t,4.82,5.56,6.15,6.91)*(1-out)
 s.reachDown=pulse(t,5.04,5.6,5.79,6.18)*(1-out)
 s.leadElbow=out*pulse(t,5.09,5.83,6.77,7.59)
 s.stretch=out*pulse(t,4.11,4.81,5.25,5.92)
 s.peel=out*pulse(t,5.74,6.88,7.36,8.24)
 s.unfold=out*pulse(t,5.49,6.02,6.67,7.24)
 s.p.z+=.041*s.pull+.022*s.leadElbow
 s.p.x-=.018*s.reachDown

 turnOut(s,t,true,out)
 loadSeat(s,'bed',recline)
 s.look=-.17*pulse(t,.18,.74,1.6,2.4)+.22*pulse(t,3.55,4.39,5.62,6.09)
 // 平板收好以前两手放在被头上，起身前先回到被头，把被子推开。
 const rest=view*phase(t,7.18,7.66)*phase(fade,.02,.46)
 Object.assign(s,{brace,pivot,settle,recline,slow,breath,roll,turn,awake,view,sleep,rest,
   cover:{weight,side:roll,breath:breath*weight,peel:s.peel,low:.165*view},
   roomy:t<1.5||recline>.9,spare:t<1.9||t>=(out?7.6:7.02),free:view===1&&t>=7.62,lean:-1.385*recline,
   desk:{tilt:mix(.4,-.16,recline),lift:mix(.155,.02,recline)+.11*sin(PI*recline**1.4),out:mix(-.045,.01,recline),flat:recline,cup:.5*(1-recline**2),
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
 a.hipTilt=-.475*r
 a.chestRoll=.086*lean+.075*s.pull-.146*(s.exitLean??0)
 a.tilt=mix(a.tilt+.39*s.pull+.19*s.reachDown+.12*s.leadElbow+.279*bow+.157*(s.exitLean??0)+.098*lean-.172*settle,-1.23+.038*breath,r)
 a.side=r*(.137+.214*turn)-.21*s.leadElbow
 a.shoulders+=.26*s.leadElbow-.17*s.stretch+.194*lean-.094*r-.28*(s.exitTwist??0)
 a.pitch=mix(a.pitch+.27*s.pull+.183*bow+.121*sit-.174*sigh,-1.385+.089*turn+.042*slow+.163*waking,lie)
 a.yaw=mix(a.yaw-.19*s.pull+.206*lean-.41*(s.exitTwist??0),-.143-.181*turn+.043*slow,lie)
 a.nod=lie*(.453+.473*roll-.145*waking)*(.14+.86*sleep)
 a.roll-=.168*s.stretch
 a.roll+=.062*sigh-.04*lean
 a.smile=mix(a.smile,.188+.091*slow,lie)
 a.yawn=.83*sigh+.51*waking
 a.parted=.054*lie+.043*breath*lie
 a.close=Math.max(a.close,.71*sigh,.69*pulse(t,5.59,6.03,6.46,6.92),phase(t,6.78,7.71)*sleep*(1-phase(awake,.09,.65))*(1-s.out*phase(8.33-t,0,.46)),.98*pulse(awake,.59,.68,.71,.87))
 a.down+=.39*sit-.28*r
 a.sweep=.64*settle
}
// 指腹接住近侧斜卷，举被时拇指先扣住翻边，最后顺着胸口的坡面滑下。
// 另一手从掖被开始留在里衬以下，侧睡时肘窝朝外，不在身体与被面间翻腕。
function arms(rig,s){
 const {at:t,recline:r,roll,awake,out,cover,view,rest}=s
 const grip=mix(phase(t,4.84,5.66),phase(t,6.93,7.76),out)*(1-rest)
 const hand=phase(t,1.96,2.82),release=phase(t,7.44,8.17)
 const w=cover.weight,lead=s.leadElbow
 const tuck=phase(t,4.96,6.54)*(1-view),fold=phase(t,5.54,5.78)*(1-.72*release)
 const wake=sin(awake*PI)
 // 左手平放着，右手捏住被边，放好以后手指松开，搭在被子上。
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
     const slide=.016*release-.003*lead
     const {point}=quiltAt(cover,'Turn',.42,.685+slide)
     const close=phase(w,.68,.997)
     const yaw=.24+.31*draw+.25*close
     const pitch=.22-.31*phase(w,0,.18)+.21*draw-.053*close
     const q=rotate(pitch,0,-.08+.64*close).multiply(flatHand(side,yaw))
     const delta=V(-.031-.006*fold,.104-.009*fold,-.004).applyQuaternion(q)
     const grasp=point.sub(delta)
     grasp.y+=.002+.002*fold+.001*wake+.012*pulse(t,5.28,5.47,5.56,5.72)
     grasp.y+=-.0018*fold-.007*pulse(t,5.81,5.97,6.08,6.32)+.009*pulse(t,6.69,6.99,7.03,7.29)-.006*pulse(t,7.31,7.46,7.63,8.15)
     const pushOff=local(s.p,s.yaw,-.181,.207,.157)
     wrist.lerp(pushOff,s.unfold)
     wrist.lerp(grasp,grip)
     // 掀被中途被叫醒，先越过还在抬高的翻边，再收肘。早段给手腕留空间，避免肘尖急转。
     const leaving=phase(out,0,.039)*pulse(t,5.49,5.78,7.61,8.02)*(1-phase(out,.17,.905))
     wrist.y+=(.055+.095*out+(.061+.047*phase(t,6.7,7.25))*leaving)*sin(PI*grip)
     const away=phase(out,.09,.52)*pulse(t,5.45,5.72,6.06,6.57)
     wrist.z-=(.013+.121*out-.081*away)*sin(PI*grip)
     palm.slerp(q,grip)
     // 醒后手背擦过耳侧，伸懒腰时肘领着腕抬起，另一手继续撑住身体。
     const stretch=local(s.p,s.yaw,-.272,.295,.145)
     wrist.lerp(stretch,s.stretch)
     const relaxed=rotate(-.94,0,.38+.19*sin(4.8*t)).multiply(flatHand(side,.046))
     palm.slerp(relaxed,s.stretch)
     wrist.y+=.031*s.stretch*sin(4.8*t)
     wrist.addScaledVector(V(-.045,.013,.082).applyQuaternion(rig.root.quaternion),sin(PI*s.stretch))

   }else{
     const under=V(s.p.x+.167-.017*r-.028*roll-.054*lead,.441+.018*roll+.013*lead,s.p.z+.211-.197*r)
     wrist.lerp(under,tuck)
     const brace=local(s.p,s.yaw,.214,.046,-.089)
     wrist.lerp(brace,lead)
     wrist.y+=.031*sin(PI*tuck)
     palm.slerp(rotate(.34-.04*r,0,.24).multiply(flatHand(side,.25+.48*r)),tuck)
   }
   // 躺着看时两手先搁在肚子上，平板就从这里拿起来。身子往后靠，搁手的地方跟着转。
   const belly=V(n*.095,.171,.199).applyQuaternion(rotate(-1.23*r,0,0))
   const lay=near?rest:view*phase(t,4.96,6.54)*(1-out*(1-phase(t,6.75,8.2)))
   wrist.lerp(local(s.p,s.yaw,belly.x,belly.y,belly.z),lay)
   palm.slerp(rotate(-1.05,0,n*.62).multiply(flatHand(side,.2)),lay)
   const solve=()=>guideArm(rig,side,wrist,palm,hand,near?.4+.22*grip:.27+.42*lead,-.031-.036*r)
   solve()
   if(near&&grip>.90)s.finishHands=()=>restOnFold(rig,s,phase(grip,.90,1)*mix(phase(t,5.56,5.67),1,out),d=>{wrist.y+=d;solve()})
   easeBend(rig,side,near?.78:.67,near?1-grip:1)

 }
}
function drape(rig,s){
 const f=s.recline
 if(f<=0)return
 for(const [joint,pitch,yaw,twist] of [
    ['Hair',-1.45,.10,.08],['HairEnd',-1.61,-.04,-.075],['CurlL',-1.54,.47,-.19],['CurlR',-1.51,-.57,.08]]){
   const bone=rig.bones[joint],before=bone.quaternion.clone()
   rig.orient(joint,rotate(pitch,yaw+.1*s.roll,twist))
   bone.quaternion.slerp(before,1-f)
 }
}
export const bedVisit={landings:route.map(step=>step[0]),enter,stay,leave,body,expression,arms,drape}
