// 先坐到床前边，撑床转身把脚放到毯下，被子拉到腿上，拢起头发靠到枕头上，再把被子拉到胸口。起身前还有一个醒神、回看的间隙。
// 躺稳以后翻身、换睡姿、做梦在 asleep.mjs。
// view 为 1 时躺着看平板：被子只拉到腰，两手都在外面，睁着眼。doze 到 1 就这样抱着平板睡着。
import {turnOut} from './rising.mjs'
import {bounce,loadSeat} from '../support.mjs'
import {SLIP} from './shoes.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {flatHand} from '@desk/desktop3d/desk-hands.mjs'
import {aim,shape} from '@desk/hands/rig.mjs'
import {V,mix,pulse,local,sitStart,landing} from './rest.mjs'
import {restOnFold} from './fold.mjs'
import {guideArm,easeBend,pointElbow} from './arms.mjs'
import {SETTLE,lieDown,lying,passes,placeHand,rouse,sleeper,snore,turns} from './asleep.mjs'
import {GATHER,cradle} from './cradle.mjs'
import {AFTER,quiltAt} from '../studio/quilt.mjs'
const {PI,sin,cos}=Math
// 不拢头发时，动作走到这一秒就躺稳了。
const DOWN=8.33
const enter=DOWN+GATHER.long,stay=14.32,leave=1.49
const route=[
 [.48,-1,.962,-.169,.972],
 [.95, 1,1.11,-.017,.53],
 [1.39,-1,1.100,.102,-.68],
 [1.87,1,1.226,.115,-1.37],
 [2.36,-1,1.25,.118,-PI/2]
]
// 翻回仰面的最后这么多秒里就开始醒神。
const OVERLAP=1.4
/** 叫醒时要是侧着、摊着，先翻回来，起身晚一点。 */
function release(slept,since,{tablet,...nap}){
 const back=tablet?null:rouse(slept,nap.seed,nap.limit)
 return back?.long?{duration:Math.max(0,back.long-OVERLAP)+leave,since,back}:null
}
/** 拢头发那一段动作停在 GATHER.at 等着。clock 是连这一段的钟，换成动作走到第几秒。看平板时手里拿着东西，不拢头发，直接往后靠。 */
const acting=(clock,view)=>view||clock<GATHER.at?clock:Math.max(GATHER.at,clock-GATHER.long)
/**
 * clock 是动作的钟，连拢头发那一段。nap 里 cut 是躺到一半就叫她时动作走到第几秒，躺稳了才叫的没有，left 是叫了几秒了。
 */
function body(clock,idle,fade,l,variant,exit,out=0,view=0,doze=0,bare=0,nap={}){
 const {cut,left}=nap,half=cut!==undefined
 // gather 是从开始拢头发算起过了几秒，躺稳以后接着数。
 const t=acting(clock,view),gather=view?0:half?cut-GATHER.at:clock-GATHER.at+idle
 // 两手还托着头发几成。叫她起来就收回来。
 const kept=(1-out)*(half?1-phase(left,0,.49):1)
 // 躺到一半就起来，拢头发那段跳过去。被子搭在腿上没动的那一会儿也跳过，再照原路推回去。
 const skipped=half&&clock<=GATHER.at?Math.min(GATHER.long,cut-GATHER.at):0
 const lap=clock+Math.min(.58,skipped)*phase(clock,5.4,6.2)+Math.max(0,skipped-.58)*phase(clock,6.1,GATHER.at)
 if(exit)fade=1-phase(exit.since-(exit.duration-leave),0,leave)
 const night=view?null:sleeper(idle,nap,exit?.back,exit?.since)
 const s=sitStart(l.spots.bed,route,t,V(1.499,0,.118),.322,true,out,bare)
 const brace=phase(t,3.39,4.28),pivot=phase(t,3.98,5.32),settle=phase(t,5.12,5.94)
 const recline=mix(view?phase(t,6.19,7.92):phase(t,6.42,8.28),phase(t,5.63,7.32),out)
 // 被子先拉到腿上，躺稳以后再拉到胸口。看平板时一趟拉到腰。
 const weight=mix(view?phase(t,5.73,7.67):.28*phase(t,5.60,6.42)+.72*phase(idle,1.35,2.65),phase(t,5.68,8.10),out)
 const breath=sin(idle*1.653+.7)*fade,slow=sin(.693*idle)*fade
 const roll=.035*slow
 // 头侧到屋里那一面几成。头发、枕头照这个换样子。翻过身以后，搭在肩上的头发就落到身后去了。
 const turn=night?.parts.head.side??0,behind=night?.k>0
 const sleep=1-view*(1-doze)
 const awake=(fade<1?1-fade:0)*sleep
 // 抱着平板睡着的不翻身，从合上眼算起。一叫，zzz 和梦都散掉。
 const zzz=view?{t:(nap.dozed??-1)-1.5,much:1}:snore(idle,nap),hush=1-Math.max(phase(exit?.since??0,0,.9),phase(1-fade,0,.5))
 zzz.much*=hush
 if(night){night.joy*=hush;night.woe*=hush}
 s.p.x+=.11*brace+.174*pivot+.11*settle
 s.p.z+=.037*pivot-.021*settle
 s.p.y+=.025*sin(brace*PI)+.018*sin(pivot*PI)+.011*sin(settle*PI)+.020*recline+.0014*breath*recline
 s.yaw+=PI/2*(.21*brace+.73*pivot+.06*settle)-.059*roll
 for(const [side,sign] of [['L',1],['R',-1]]){
   const rise=sign>0?phase(t,3.67,4.99):phase(t,3.98,5.29)
   const step=sin(PI*rise)
   // 先屈着膝，脚离得近，身子一探就够得着床尾的被子。往后躺时腿再在被子底下伸直。
   const v=V(1.783+.068*sign,.424-.031*recline,.442-.011*sign+.080*recline)
   v.x+=.11*settle-.048*roll
   v.y+=.013*sin(PI*settle)
   v.z-=.019*roll
   s[side]=landing(s[side],v,.086*sign-.119*roll,-.80+.105*sign-.15*recline,rise,.116)
   s[side].position.z+=.124*step
   s[side].position.x-=(sign>0?.129:.094)*step
 }
 s.out=out
 s.pull=(view?pulse(t,4.82,5.56,6.15,6.91):pulse(t,4.82,5.56,5.92,6.42))*(1-out)
 s.reachDown=pulse(t,5.04,5.6,5.79,6.18)*(1-out)
 s.leadElbow=out*pulse(t,5.82,6.38,6.77,7.59)
 // 坐起来以后往前探，把被子一直送到脚边。
 s.push=out*pulse(t,5.30,5.70,6.05,6.75)
 s.stretch=out*pulse(t,4.11,4.66,4.92,5.42)
 s.p.z+=.052*s.pull+.022*s.leadElbow+.035*s.push
 s.p.x-=.018*s.reachDown

 turnOut(s,t,true,out)
 if(idle>0&&night)lieDown(s,night)
 // 一坐上去床垫颠两下才停，脱鞋那一段动作里的时间不走，要另外算上。躺下去再轻轻沉一下。
 loadSeat(s,'bed',{recline,bob:(bounce(t-3.02+SLIP*bare,.036)+bounce(t-(view?7.28:8.05),.015))*(1-out)})
 s.look=-.17*pulse(t,.18,.74,1.6,2.4)+.22*pulse(t,3.55,4.39,5.62,6.09)
 // 平板收好以前两手放在被头上，起身前先回到被头，把被子推开。
 const rest=view*mix(phase(t,7.18,7.66),phase(t,6.65,7.55),out)*phase(fade,.02,.46)
 // 拉、推被子时平板让到左手边，等被头过了胸口再端回来。躺下时让得高一点、靠枕头一点，不蹭着拉上来的被头。
 const aside=view*pulse(t,4.83,5.58,mix(6.75,7.55,out),mix(7.45,8.25,out))
 // 被子走到哪一趟的第几秒。翻过去以后停在那一趟的最后一刻。
 const pass=night?.pass??night?.came
 Object.assign(s,{gather,kept,brace,pivot,settle,recline,slow,breath,roll,turn,behind,awake,view,sleep,rest,night,idle,zzz,
   // 侧着睡时压在下面的那只鳍耳往后折平几成。
   tuckFin:idle>0&&!view?phase(turn,.10,.62):0,
   // 起身时从盖着的样子接到推开的样子。被子还没拉好就叫她起来，要多用一会儿。
   cover:{weight,clock:out?t:clock,from:out&&idle>0?enter:lap,after:Math.min(AFTER,idle),out:out&&idle>0?phase(left,0,1.4):out,view,breath:breath*weight,pass:turns.indexOf(pass)+1,t:night?.pass?night.t:pass?passes[pass].long+Math.min(SETTLE,night.since):0},
   roomy:t<1.5||recline>.9&&(!out||doze>.5&&t>8.3),spare:t<1.9||!out&&t>=7.02,free:view===1&&t>=7.62,lean:-1.05*recline,
   desk:{aside:{k:aside,at:V(s.p.x+.28,.575+.05*recline*(1-out),s.p.z+.13-mix(.27,.21,out)*recline),turn:rotate(-.12,PI/2,0),rise:1-.7*recline*out},tilt:mix(.4,.35,recline),lift:mix(.155,.14,recline)+.02*sin(PI*recline**1.4),out:mix(-.045,.02,recline),flat:recline,cup:.5*(1-recline**2),
     elbows:{L:.6*(1-recline**2),R:.4*(1-recline**2)},both:rest},
   phase:awake?'wake':night?.pass?'roll':recline===1?sleep<.5?'view':'sleep':weight>0?'tuck':s.sit?'settle':'approach'})
 return s
}
function expression(a,s){
 const {gather,kept,view,sit,bow,recline:r,settle,slow,breath,roll,awake,sleep,night}=s,t=acting(s.at,view)
 const of=night?.of??((part,pick)=>pick(lying.back)),spin=s.spin??0
 const lean=pulse(t,3.36,4.27,5.01,5.65)
 const sigh=pulse(t,3.5,4.3,4.65,5.46)*(1-s.out)+.86*s.stretch
 const lie=mix(view?phase(t,5.98,7.92):phase(t,6.62,DOWN),phase(t,5.45,7.01),s.out)
 const waking=sin(awake*PI)
 a.hipTilt=-1.47*r;a.lay=r
 a.chestRoll=.086*lean+.075*s.pull-.146*(s.exitLean??0)
 a.tilt=mix(a.tilt+.84*s.pull+.28*s.reachDown+.56*s.push*phase(t,5.95,6.3)+.12*s.leadElbow+.279*bow+.157*(s.exitLean??0)+.098*lean-.172*settle,of('chest',q=>q.tilt)+.014*breath,r)
 a.side=r*(of('chest',q=>q.chest)-spin)-.21*s.leadElbow
 a.shoulders+=.26*s.leadElbow-.17*s.stretch+.194*lean-.094*r-.28*(s.exitTwist??0)
 // 头枕着就不晃了，只跟着呼吸轻轻动一点，不然会在枕头的窝里来回蹭。
 a.pitch=mix(a.pitch+.27*s.pull+.16*s.push+.183*bow+.121*sit-.174*sigh,of('head',q=>q.pitch)+.010*slow+.163*waking,lie)
 a.yaw=mix(a.yaw-.19*s.pull+.206*lean-.41*(s.exitTwist??0),of('head',q=>q.yaw)+.010*slow,lie)
 a.nod=lie*(of('head',q=>q.head)-spin+.10*roll-.145*waking)*(.14+.86*sleep)
 a.roll*=1-.85*lie
 a.prop={chest:lie*of('chest',q=>q.prop[0]),neck:lie*of('head',q=>q.prop[1])}
 a.roll-=.168*s.stretch
 a.roll+=.062*sigh-.04*lean
 // 翻身时被头从嘴边过，下巴往上让一让。
 const [from,up0,down0,to,far]=passes[night?.pass]?.chin??[]
 if(far)a.pitch-=lie*far*pulse(night.t,from,up0,down0,to)
 // 拉被子时右手从脸边上过，被头从下巴底下过，头抬高一点、往左边偏开，不蹭着脸。
 const clear=(view?pulse(t,5.25,5.85,6.45,7.1):pulse(t,5.25,5.85,6.0,6.42))*(1-s.out)
 a.pitch-=(view?.36:.30)*clear;a.roll-=.20*clear
 // 坐起来把被子推到脚边，手一松身子就直起来，脸朝屋里偏开，围裙肩上的荷叶边才不会从右边脸颊穿出来。
 const shy=s.out*pulse(t,4.9,5.35,6.0,6.5)
 a.tilt-=.14*shy;a.yaw-=.27*shy;a.roll+=.04*shy
 // 做梦。开心的眼睛弯起来，笑得一颤一颤的；不开心的皱着眉，瘪着嘴。
 const {joy=0,woe=0,age=0}=night??{},giggle=joy*pulse(age,1.3,1.7,3.1,3.9)*sin(17*age)
 a.smile=mix(a.smile,.188+.091*slow+.62*joy-.17*woe,lie)
 a.delight+=.72*joy;a.laugh+=.42*joy+.16*giggle
 a.intent+=1.25*woe;a.knit=woe
 a.yawn=.83*sigh+.51*waking
 a.parted=(.054+.043*breath)*lie*(1-woe)+.10*joy+.05*giggle
 // 拢头发时垂着眼。躺下去眼皮先沉一半，盖好被子才合上。
 const lids=.38*phase(t,6.9,8.1)*(s.out?1:kept)+.62*phase(s.idle,2.7,3.6)
 a.close=Math.max(a.close,.71*sigh,view?.69*pulse(t,5.59,6.03,6.46,6.92):.48*pulse(gather,.10,.55,1.25,1.70)*kept,
  lids*sleep*(1-phase(awake,.09,.65))*(1-s.out*phase(DOWN-t,0,.46)),.98*pulse(awake,.59,.68,.71,.87))
 a.down+=.39*sit-.28*r
 if(kept){
  // 拢头发时下巴微微抬着：被头刚拉到下巴底下，一低头就蹭进被子里，从侧面看后脑勺也会高出前面一截。往后靠时下巴先收着，头最后才落枕，落下去再蹭一蹭。
  const lift=kept*phase(t,6.0,GATHER.at)*(1-phase(gather,.85,1.55)),up=kept*pulse(gather,1.05,1.65,1.75,2.35),nestle=kept*pulse(s.idle,.02,.28,.36,.80)
  a.pitch-=.05*lift+.10*up-.05*nestle;a.roll+=.05*lift;a.tilt-=.02*lift+.07*up;a.nod+=.05*nestle
 }
 // 头快落枕时右鬓角才拨到耳后，梢头跟着落向枕头。坐着的时候照旧垂在脸边。
 const fall=mix(phase(r,.45,1),settle,s.out)
 a.sweep=.64*fall
 a.droop=fall
}
// 右手捏着被头近侧，左手在里面托着远侧，跟着被子走：先拉到腿上，腾出两手拢头发，躺稳了再回来拉到胸口才松开。然后右手搭到肚子上，左手在被子里放下。
// 起身时左肘撑着，右手把被子推到脚边再松开。
const held={R:.575,L:.25}
// 右手搭在肚子上：掌心底下是被头那条翻边上的哪一点，指尖、掌心和肘尖朝屋里的哪边（指尖按左手写）。
const onBelly={a:.82,b:.51,fingers:[-.76,.48,.44],palm:[0,-1,.08],elbow:V(-1,-.5,.3)}
// 肚子是鼓的，手搭在上面，小指和拇指顺着两边往下弯一点，每根都挨着被面。
const overBelly=shape({Index:[11,15,3],Middle:[10,13,0],Ring:[22,28,-2],Little:[32,35,-6],Thumb:[38,31,20,19,0]})
// 左手在被子里放下时肘尖靠墙那边。翻身时从这里转起。
const under=V(1,-.6,.3)
function arms(rig,s){
 const {gather,kept,recline:r,roll,awake,out,cover,view,rest,night,idle}=s,t=acting(s.at,view)
 const grip=mix(phase(t,4.84,5.46),phase(t,5.55,6.12),out)*(1-rest)
 // 松手以后动作的钟就快停了，接着看躺了几秒。
 const hand=phase(t,1.96,2.82),letGo=mix(phase(idle,2.75,3.6),phase(t,7.50,8.25),out)*(1-view)
 const w=cover.weight,lead=s.leadElbow
 const tuck=phase(t,4.90,5.50),lay=mix(phase(idle,2.7,3.5),phase(t,7.36,8.04),view)
 const wake=sin(awake*PI)
 rig.hands.L.toward('lap',hand)
 rig.hands.R.toward('lap',hand).toward('quilt',grip).toward(view?'drape':overBelly,grip*mix(letGo,phase(t,7.50,8.17),view))
 for(const side of ['L','R']){
   const n=side==='L'?1:-1,near=side==='R'
   const pressure=pulse(t,2.66,3.33,4.68,5.31)
   const support=near?pressure:pressure*(1-.36*out)
   const wrist=local(s.p,s.yaw,n*(.215+.01*pressure),.016+.040*pressure,.103-.106*pressure)
   const palm=rotate(.91-.69*pressure,0,.06*n).multiply(flatHand(side,.07))
   if(near){
     const draw=phase(w,.18,.64)
     const {point}=quiltAt(cover,'Turn',.16+.18*phase(t,5.5,6.1),held.R)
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
     if(letGo){
       const {point,normal}=quiltAt(cover,'Turn',onBelly.a,onBelly.b),[x,y,z]=onBelly.fingers,ahead=V(-x,y,z).normalize()
       wrist.lerp(point.addScaledVector(ahead,-.085).addScaledVector(normal,.020),letGo)
       wrist.y+=.022*sin(PI*letGo)
       palm.slerp(aim('R',onBelly.fingers,onBelly.palm).premultiply(rig.root.quaternion.clone().invert()),letGo)
     }
   }else{
     // 手背从里面顶着被头，腕在手后面。放下以后贴着身子，在被子底下。
     const {point,normal}=quiltAt(cover,'Turn',.45,held.L)
     const hold=point.addScaledVector(normal,-.055).add(V(-.01,-.012,-.082))
     const beside=V(s.p.x+.167-.017*r-.028*roll-.054*lead,.441-.052*r+.018*roll+.013*lead,s.p.z+.211-.197*r)
     wrist.lerp(hold.lerp(beside,mix(lay,1,out)),tuck)
     const brace=local(s.p,s.yaw,.214,.046,-.089)
     wrist.lerp(brace,lead)
     wrist.y+=.031*sin(PI*tuck)
     palm.slerp(rotate(.34-.04*r,0,.24).multiply(flatHand(side,.25+.48*r)),tuck)
   }
   // 躺着看时两手先搁在肚子上，平板就从这里拿起来。身子往后靠，搁手的地方跟着转。
   const belly=V(n*.095,.171,.199).applyQuaternion(rotate(-1.50*r,0,0))
   const parked=near?rest:view*phase(t,7.18,7.66)*(1-out*(1-phase(t,6.75,8.2)))
   wrist.lerp(local(s.p,s.yaw,belly.x,belly.y,belly.z),parked)
   palm.slerp(rotate(-1.05,0,n*.62).multiply(flatHand(side,.2)),parked)
   // 被头快拉到胸口时肘尖就往外让，不顶着枕头角。
   const elbow={to:near?onBelly.elbow:under,k:near?Math.max(letGo,.5*grip*phase(w,.80,.95)):0},away=idle>0&&night?placeHand(night,side,wrist,palm,elbow,rig.root.quaternion):0
   if(near&&away)rig.hands.R.toward('lap',away)
   const {k:cradled,hair}=view||!kept?{k:0}:cradle(rig,gather,side,s.p,wrist,palm,elbow,kept)
   if(cradled)rig.hands[side].toward('lap',cradled).toward('comb',hair)
   const solve=()=>{
     guideArm(rig,side,wrist,palm,hand,near?.4+.22*grip:.27+.42*lead,-.031-.036*r)
     pointElbow(rig,side,elbow.to,elbow.k)
   }
   solve()
   // 手指贴着被面。要腾出这只手去扶平板时先松开，不然平板那边刚接过去又被拽回来，手会闪一下。翻身时也先松开再挪，不让指尖越过被边时手一沉。loose 是这只手离开平板几成。
   const press=phase(grip,.90,1)*(1-view*(1-out)*phase(t,6.72,7.02))*(1-phase(away,0,.35))*(1-cradled)
   if(near&&press)s.finishHands=loose=>restOnFold(rig,s,press*loose,mix(held.R,onBelly.b,letGo),d=>{wrist.y+=d;solve()})
   easeBend(rig,side,near?.78:.67,near?1-grip:1)

 }
}
// 起来时动作倒着走，连脱鞋走到第 tick 秒，相当于正常起床过了几秒。头发照正常起床的放。
const risen=tick=>leave+DOWN+SLIP-tick
// 还没躺稳就倒着坐起来的，拢头发那一段不算。往后靠的快慢和正常起床不一样，照靠到几成对上，5.3 秒往前两边就一样了。
function upright(tick){
 const t=acting(tick-SLIP)
 return risen(SLIP+(t>GATHER.at?5.63+(t-GATHER.at)*1.69/1.86:t>5.3?5.3+(t-5.3)*.33/(GATHER.at-5.3):t))
}
export const bedVisit={landings:route.map(step=>step[0]),enter,gather:GATHER,upright,stay,leave,release,body,expression,arms}
/** 躺着看平板。 */
export const bedView={...bedVisit,enter:DOWN,gather:null,upright:risen}
