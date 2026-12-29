// 先坐到床前边，撑床转身把脚放到毯下，被子拉到腿上，拢起头发靠到枕头上，再把被子拉到胸口。起身前还有一个醒神、回看的间隙。
// 躺稳以后翻身、换睡姿、做梦在 asleep.mjs。
// view 为 1 时躺着看平板：被子只拉到腰，两手都在外面，睁着眼。doze 到 1 就这样抱着平板睡着。
// 起床照真人来（卡内基梅隆大学动作捕捉库第 140 号第 3 段）：醒了先把手挪到身边按住床，胳膊从弯着慢慢伸直，把身子撑起来，被子自己滑到腿上。
// 坐稳了两手才去把被子推到脚边，再落回胯边撑着转身下床。手撑在哪写在 brace.mjs。
import {turnOut} from './rising.mjs'
import {bounce,loadSeat} from '../support.mjs'
import {SLIP} from './shoes.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {flatHand} from '@desk/desktop3d/desk-hands.mjs'
import {aim,shape} from '@desk/hands/rig.mjs'
import {V,mix,pulse,local,sitStart,landing} from './rest.mjs'
import {restOnFold} from './fold.mjs'
import {guideArm,easeBend,pointElbow,putHand} from './arms.mjs'
import {trailing} from './reach.mjs'
import {SETTLE,lieDown,lying,passes,placeHand,rouse,sleeper,snore,turns} from './asleep.mjs'
import {GATHER,cradle,dodged,planted,retrace,steadied} from './cradle.mjs'
import {brace} from './brace.mjs'
import {AFTER,quiltAt} from '../studio/quilt.mjs'
const {PI,sin,cos}=Math
// 不拢头发时，动作走到这一秒就躺稳了。
const DOWN=8.33
const enter=DOWN+GATHER.long,stay=14.32,leave=1.95
// 躺稳了起来的，坐起来从动作的这一秒倒着走到这一秒。推被子比躺下时拉被子早这么多，推完才转身。
const RISE=[6.72,8.32],SOONER=.48
// 屁股几时碰着床沿，坐在床沿上比躺着多陷多少。
const TOUCHDOWN=3.10,EDGE=.018
// 看平板时往后靠是从第几秒到第几秒。
const RECLINE=[6.19,7.92]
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
// 没躺稳就叫起来时平板让到身边几成。身子一停一倒，还照钟走平板会甩出去，所以从叫的那一刻起慢慢让开、慢慢端回来。cut 是叫的时候动作走到第几秒，since 是换过来几成。
function swerve(t,cut,since){
 const peak=Math.max(t,cut),out=phase(peak,4.5,5.2)*(1-since),back=phase(t,mix(4.5,4.38,since),mix(5.2,5.68,since))
 return mix(out,back,phase(cut,5.2,5.65))*mix(1-phase(peak,6.75,7.45),1,since)
}
/**
 * clock 是动作的钟，连拢头发那一段。nap 里 cut 是没躺稳就叫她时动作走到第几秒，躺稳了才叫的没有，left 是叫了几秒了，ready 是坐直以后两手放回被头上几成。
 * 没躺稳就叫的，sooner 是停着没转身、先把被子推回去了几秒，joined 是接到起床的动作上几成。
 */
function body(clock,idle,fade,l,variant,exit,out=0,view=0,doze=0,bare=0,nap={}){
 const {cut,left,ready=0,sooner,joined,walked=clock+SLIP*bare}=nap,half=!view&&cut>GATHER.at,from=cut-GATHER.at,early=sooner!==undefined
 // gather 是从开始拢头发算起过了几秒，躺稳以后接着数。
 const t=acting(clock,view),gather=view?0:!half?clock-GATHER.at+idle:ready<1?retrace(from,left,ready):clock-GATHER.at-sooner
 // 已经松开头发、两手落到床上才叫的，就照起床那样撑着坐起来，prop 是撑稳了几成。
 const prop=half?planted(from,left):0
 // 两手还照拢头发那一段摆几成。叫她起来就收回来，比撑稳晚三分之一秒，手才不会一下子甩出去。
 const kept=(1-out)*(half?1-planted(from,left-.35):1)
 // 躺到一半就起来，拢头发那段跳过去。两手放回被头上的时候，被子也从搭稳的样子回到刚拉上来的样子，再照原路推回去。
 const skipped=half&&clock<=GATHER.at?Math.min(GATHER.long,from):0
 const lap=clock-(sooner??0)+Math.min(.58,skipped)*(1-phase(ready,.2,1))+Math.max(0,skipped-.58)*(1-phase(ready,0,.2))
 if(exit)fade=1-phase(exit.since-(exit.duration-leave),0,leave)
 const night=view?null:sleeper(idle,nap,exit?.back,exit?.since)
 // 照起床的动作做几成，从醒神算起过了几秒。没躺稳就叫的，先照躺下的动作倒着走，推开被子以后也接到起床的动作上。
 const up=early?joined:idle>0?out:0,woke=early?leave+DOWN-mix(ahead(t),t,up):up?exit?exit.since-(exit.duration-leave):left:0
 // 拉被子、推被子的钟。
 const haul=t-(early?sooner:SOONER*up),wide=view*(1-up)
 const s=sitStart(l.spots.bed,route,t,V(1.499,0,.118),.322,true,out,bare),short=s.p.y-.394
 const brace=phase(t,3.39,4.28),pivot=phase(t,3.98,5.32),settle=phase(t,5.12,5.94)
 const recline=mix(view?phase(t,...RECLINE):phase(t,6.42,8.28),phase(t,...RISE),up)
 // 被子先拉到腿上，躺稳以后再拉到胸口。看平板时一趟拉到腰。
 const weight=mix(view?phase(haul,5.73,7.67):.28*phase(haul,5.60,6.42)+.72*phase(idle,1.35,2.65),phase(t,6.10,8.20),early?0:up)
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
 // 两腿抬到身前时胯往后仰一点，腿根不从围裙腰里顶出来。上身不动，胯往前挪一点接住：腰离胯 .119 米。
 const curl=.05*pulse(t,3.85,4.25,4.45,4.95)*(1-out)
 s.p.x+=.119*curl*sin(s.yaw);s.p.z+=.119*curl*cos(s.yaw)
 for(const [side,sign] of [['L',1],['R',-1]]){
   const rise=sign>0?phase(t,3.70,5.04):phase(t,3.80,5.14)
   const step=sin(PI*rise)
   // 先屈着膝，脚离得近，停在床尾叠着的被子前头，等去拉被子了才往底下伸。往后躺时腿再在被子底下伸直。
   const v=V(1.783+.068*sign,.424-.031*recline,.392-.011*sign+.050*phase(t,5.0,5.55)+.080*recline)
   v.x+=.11*settle-.048*roll
   v.y+=.013*sin(PI*settle)
   v.z-=.019*roll
   s[side]=landing(s[side],v,.086*sign-.119*roll,-.80+.105*sign-.15*recline,rise,.116)
   s[side].position.z+=.095*step
   s[side].position.x-=(sign>0?.129:.094)*step
 }
 s.out=out
 // 往前探身。上床时把被子拉过来，起床时把它推到脚边，倒着走就是。
 s.pull=pulse(haul,4.82,5.56,mix(5.92,6.15,wide),mix(6.42,6.91,wide))
 s.reachDown=pulse(haul,5.04,5.6,5.79,6.18)
 // 上床时猛地一探，呆毛往后一甩再弹回来。床尾的帘子就在额头跟前，正好让开。
 s.dip=(1-up)*pulse(haul,4.82,5.28,5.48,6.08)
 s.stretch=out*pulse(t,4.11,4.66,4.92,5.42)
 s.p.z+=.052*s.pull
 s.p.x-=.018*s.reachDown

 turnOut(s,t,true,out)
 if(idle>0&&night)lieDown(s,night)
 // 一坐上去床垫先压下去再把她弹起来，颠两下才停，连着四周一大片床沿跟着塌。往里挪就不塌那么一大片了，躺下去再轻轻沉一下。
 const slump=1-phase(s.p.x,1.50,1.70)
 loadSeat(s,'bed',{recline,plopped:{at:walked-TOUCHDOWN,short},bob:bounce(t-(view?7.28:8.05),.015)*(1-out),out,slump,deep:EDGE*slump})
 s.look=-.17*pulse(t,.18,.74,1.6,2.4)+.22*pulse(t,3.55,4.39,5.62,6.09)
 // 平板收好以前两手放在被头上，起身前先回到被头，把被子推开。
 const rest=view*mix(phase(t,7.18,7.66),phase(t,6.65,7.55),out)*phase(fade,.02,.46)
 // 拉、推被子时平板让到左手边，等被头过了胸口再端回来。躺下时让得高一点、靠枕头一点，不蹭着拉上来的被头。
 // 起身时绕得更宽，走得更久，平板举到身前：头发是照空手起床的胳膊算的，举在旁边就从左胳膊里穿过去。
 // 还要抬高一点。躺到一半叫她，从盖在腿上的被子上面过；转身下床，从床尾的被子上面过。
 const since=early?phase(left,.10,1.45):out,forth=early?phase(left,0,.45):out
 const aside=view*(early?swerve(t,cut,since):pulse(t,mix(4.5,4.38,out),mix(5.2,5.68,out),mix(6.75,7.3,out),mix(7.45,8.25,out)))
 // 被子走到哪一趟的第几秒。翻过去以后停在那一趟的最后一刻。
 const pass=night?.pass??night?.came
 Object.assign(s,{curl,gather,kept,up,early,prop,woke,haul,wide,brace,pivot,settle,recline,slow,breath,roll,turn,behind,awake,view,sleep,rest,night,idle,zzz,
   // 侧着睡时压在下面的那只鳍耳往后折平几成。
   tuckFin:idle>0&&!view?phase(turn,.10,.62):0,
   // 拢头发时两只耳朵抬起几成。
   raiseFins:view?0:kept*dodged(gather),
   // 低头去拉、去推被子时，平板正端在左手边，左耳往后折几成让开它。
   foldFin:aside*phase(s.pull,0,.7),
   // 起身时从盖着的样子接到推开的样子。被子还没拉好就叫她起来，要多用一会儿。
   cover:{weight,clock:up&&!early?t:clock,from:up&&!early?enter:lap,after:Math.min(AFTER,idle),out:up&&!early?phase(left,0,1.4):0,view,back:up&&view&&!early?mix(...RECLINE,(t-RISE[0])/(RISE[1]-RISE[0])):0,breath:breath*weight,pass:turns.indexOf(pass)+1,t:night?.pass?night.t:pass?passes[pass].long+Math.min(SETTLE,night.since):0},
   roomy:t<1.5||recline>.9&&(!out&&!early||doze>.5&&t>8.3),spare:t<1.9||!out&&!early&&t>=7.02,free:view===1&&t>=7.62,lean:-1.05*recline,
   desk:{aside:{k:aside,at:V(s.p.x+.38,.575+.05*recline*(1-out)+forth*(.02+.15*(1-settle)*phase(aside,.4,.7)),s.p.z+.13+.29*forth-mix(.27,.21,out)*recline),turn:rotate(-.02,PI/2,0),round:V(.06,.04,.12).lerp(V(.17,.12*settle,.20).multiplyScalar(1-.7*recline),forth)},tilt:mix(.4,.35,recline),lift:mix(.155,.14,recline)+.02*sin(PI*recline**1.4),out:mix(-.045,.02,recline),flat:recline,cup:.5*(1-recline**2),
     elbows:{L:.6*(1-recline**2),R:.4*(1-recline**2)},both:rest},
   phase:awake?'wake':night?.pass?'roll':recline===1?sleep<.5?'view':'sleep':weight>0?'tuck':s.sit?'settle':'approach'})
 return s
}
function expression(a,s){
 const {gather,kept,up,haul,wide,view,sit,bow,recline:r,settle,slow,breath,roll,awake,sleep,night}=s,t=acting(s.at,view)
 const of=night?.of??((part,pick)=>pick(lying.back)),spin=s.spin??0
 const lean=pulse(t,3.36,4.27,5.01,5.65)
 const sigh=pulse(t,3.5,4.3,4.65,5.46)*(1-s.out)+.86*s.stretch
 const lie=mix(view?phase(t,5.98,7.92):phase(t,6.62,DOWN),phase(t,6.55,8.02),up)
 const waking=sin(awake*PI)
 a.hipTilt=-1.47*r-s.curl;a.lay=r
 a.chestRoll=.086*lean+.075*s.pull-.146*(s.exitLean??0)
 a.tuft=trailing(s.dip)
 a.tilt=mix(a.tilt+.84*s.pull+.28*s.reachDown+.279*bow+.157*(s.exitLean??0)+.098*lean-.172*settle,of('chest',q=>q.tilt)+.014*breath,r)
 a.side=r*(of('chest',q=>q.chest)-spin)
 a.shoulders+=.194*lean-.094*r-.28*(s.exitTwist??0)
 // 头枕着就不晃了，只跟着呼吸轻轻动一点，不然会在枕头的窝里来回蹭。探身时少低一点，刘海才不戳进床尾的帘子。
 a.pitch=mix(a.pitch+.14*s.pull+.183*bow+.121*sit-.174*sigh+s.jolt,of('head',q=>q.pitch)+.010*slow+.163*waking,lie)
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
 const clear=pulse(haul,5.25,5.85,mix(6.0,6.45,wide),mix(6.42,7.1,wide))
 a.pitch-=(view?.36:.30)*clear;a.roll-=.20*clear
 // 坐起来把被子推到脚边，手一松身子就直起来，脸朝屋里偏开，围裙肩上的荷叶边才不会从右边脸颊穿出来。
 const shy=s.out*pulse(haul,4.9,5.35,6.0,6.5)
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
  const lift=kept*phase(t,6.0,GATHER.at)*(1-phase(gather,1.0,1.7)),up=kept*pulse(gather,1.05,1.65,1.75,2.35),nestle=kept*pulse(s.idle,.02,.28,.36,.80)
  a.pitch-=.115*lift+.10*up-.05*nestle;a.roll+=.05*lift;a.tilt-=.02*lift+.07*up;a.nod+=.05*nestle
 }
 // 头快落枕时右鬓角才拨到耳后，梢头跟着落向枕头。坐着的时候照旧垂在脸边。
 const fall=mix(phase(r,.45,1),phase(t,6.30,7.30),up)
 // 探身拉被子时先拨到耳后，不然梢头正垂在右胳膊弯里。右手要来拢头发了就落回去。
 const back=view?phase(t,6.35,6.60):kept*phase(gather,-.12,.14)
 a.sweep=Math.max(.64*fall,.5*phase(t,5.40,5.75)*(1-back))
 a.steady=view?0:kept*steadied(gather)
 a.droop=fall
}
// 右手捏着被头近侧，左手在里面托着远侧，跟着被子走：先拉到腿上，腾出两手拢头发，躺稳了再回来拉到胸口才松开。然后右手搭到肚子上，左手在被子里放下。
// 起床时坐稳了照原路推回脚边。
const held={R:.575,L:.25}
// 起床时扶得开一点：右手靠外，裙角才不会从手腕里戳出来；左手靠墙，让开荷叶边。
const apart={R:.64,L:.16}
// 右手搭在肚子上：掌心底下是被头那条翻边上的哪一点，腕子离那里多高，指尖、掌心和肘尖朝屋里的哪边（指尖和掌心按左手写）。被面在这里朝屋里斜，掌心照着它斜。
const onBelly={a:.82,b:.51,up:.025,fingers:[-.655,.632,.413],palm:[-.707,-.706,-.041],elbow:V(-1,-.5,.3)}
// 肚子是鼓的，指根弯得多，指节差不多伸直，五根手指顺着被面趴下去，每根都挨着。
const overBelly=shape({Index:[24,14,3],Middle:[31,13,0],Ring:[31,14,-2],Little:[31,17,-6],Thumb:[12,9,-12,5,14]})
// 起床时把被子往前推，右手不用从上面提着：扶在腿旁边，手指往前搭过翻边，手腕跟被头差不多高，肘尖往后下方垂。胳膊伸到 REACH 这么长为止，最后 EASE 这么一截越伸越慢，剩下一小截被子自己从指尖底下滑过去。
const REACH=.232,EASE=.04
function shove(rig,edge){
 const at=edge.add(V(-.012,.054,-.092)),shoulder=rig.bones.UpperArmR.getWorldPosition(V()),far=at.distanceTo(shoulder)
 if(far>REACH-EASE)at.lerp(shoulder,1-(REACH-EASE*Math.exp((REACH-EASE-far)/EASE))/far)
 return {at,fingers:V(.14,-.22,.96),face:V(0,-1,-.22),to:V(-.42,-.72,-.70)}
}
// 左手躺稳了再去够被头时搭在裙子上：手腕多高，往外让多少，没伸进去以前离被头远多少，手掌比托着被头时放平、转正多少，肘尖朝哪。
// 躺了几秒到几秒往被头底下伸，几秒到几秒往下放。伸进去以后手腕不再往头那边挪过离胯 z 这么远的地方。
const RESTED={y:.515,out:.015,back:.095,z:.020,flat:.55,roll:.12,yaw:.25,elbow:V(1,.4,0),in:[1.6,2.1],down:[2.1,2.6]}
// 左手在被子里放下时肘尖靠墙那边。翻身时从这里转起。
const under=V(1,-.6,.3)
// 从上面捏住被头：指尖落在 point，手腕在它上面。
function pinched(side,point,pitch,roll,yaw){
 const n=side==='L'?1:-1,q=rotate(pitch,0,n*roll).multiply(flatHand(side,yaw))
 return {q,at:point.sub(V(.031*n,.104,-.004).applyQuaternion(q)).add(V(0,.010,0))}
}
// 转过身往里挪的时候，两手在胯边各往外让开多少，不擦着裙子。回到床沿坐着时左手也多让一点。
const CLEAR={L:.052,R:.025}
function arms(rig,s){
 const {gather,kept,up,early,prop,woke,haul,recline:r,roll,awake,out,cover,view,rest,night,idle}=s,t=acting(s.at,view)
 const grip=phase(haul,4.84,5.46)*(1-rest)
 // 左手躺了几秒。叫她起来以后不再往下走，被子没盖好就叫的，停在裙子上等着去按床，不往被子里伸。
 const lain=up&&!early?idle-woke:idle
 // 松手以后动作的钟就快停了，接着看躺了几秒。起床时两手一按住床，就算离开了原来搁着的地方，坐稳了再去捏被头。
 const hand=phase(t,1.96,2.82),sat=up*phase(woke,1.80,2.40),laid=1-sat,letGo=phase(idle,2.75,3.6)*laid*(1-view)
 const w=cover.weight
 // 没躺稳就起来的，右手推被子，左手松开被头撑到身边，头低下来时鬓角才不挂在手上。
 const tuck=phase(haul,4.90,5.50)*(early?1-up:1),lay=mix(phase(lain,2.7,3.5)*laid,phase(t,7.36,8.04),view)
 const wake=sin(awake*PI)
 // 躺稳了再来捏被头时，围裙的一角就在手底下：手张开、抬高一点，从旁边伸过去，被头提起来了才捏紧。
 const again=phase(t,6.5,8.0)*(1-view),draw=phase(w,.18,.64),over=again*(1-draw),pinch=mix(held.R+.03*again,apart.R,sat)
 // 坐着头一回把被子拉到腿上占几成。这一回两只手都从上面捏着被头；看平板时左手端着平板，只有右手去拉。
 const once=(1-again)*(1-up),aside=early?sin(PI*up):0,first=(1-again)*(early?1:1-up)*(1-view)
 rig.hands.L.toward('lap',hand).toward('quilt',tuck*first)
 rig.hands.R.toward('lap',hand).toward('quilt',grip*(1-.9*over)).toward(view?'drape':overBelly,grip*mix(letGo,phase(t,7.50,8.17),view))
 for(const side of ['L','R']){
   const n=side==='L'?1:-1,near=side==='R'
   const pressure=pulse(t,2.66,3.33,4.68,5.31)
   const wrist=local(s.p,s.yaw,n*(.215+(near?0:mix(.004,.012,out))+.01*pressure+CLEAR[side]*(near?once:1-again)*phase(t,3.7,4.2)),.016+.040*pressure,.103-.106*pressure)
   const palm=rotate(.91-.69*pressure,0,.06*n).multiply(flatHand(side,.07))
   const elbow={to:near?onBelly.elbow:under,k:0}
  let atop=0
   if(near){
     const {point}=quiltAt(cover,'Turn',.16+.18*phase(haul,5.5,6.1),pinch)
     const close=phase(w,.68,.997)
     const yaw=.24+.31*draw+.25*close
     const pitch=.22-.31*phase(w,0,.18)+.21*draw-.053*close
     const {at:grasp,q}=pinched(side,point,pitch,.08-.64*close,yaw)
     grasp.y+=.001*wake+.022*over+.016*(1-view)*pulse(gather,-.4,.02,.2,.6)
     wrist.lerp(grasp,grip)
     wrist.y+=.055*sin(PI*grip)
     // 从右膝外面绕过去，小臂不扫着裙子。
     wrist.x-=.05*once*sin(PI*grip)
     wrist.z-=.013*sin(PI*grip)
     palm.slerp(q,grip)
     if(letGo){
       const {point,normal}=quiltAt(cover,'Turn',onBelly.a,onBelly.b),[x,y,z]=onBelly.fingers,ahead=V(-x,y,z).normalize()
       wrist.lerp(point.addScaledVector(ahead,-.085).addScaledVector(normal,onBelly.up),letGo)
       wrist.y+=.022*sin(PI*letGo)
       palm.slerp(aim('R',onBelly.fingers,onBelly.palm).premultiply(rig.root.quaternion.clone().invert()),letGo)
     }
   }else{
     // 手背从里面顶着被头，腕在手后面。放下以后贴着身子，在被子底下。
     const {point,normal}=quiltAt(cover,'Turn',.45,mix(held.L,apart.L,sat))
     const hold=point.addScaledVector(normal,-.055).add(V(-.01+.035*sat,-.012+.015*sat,-.082))
     const beside=V(s.p.x+.167-.017*r-.028*roll,.441-.052*r+.018*roll,s.p.z+.211-.197*r)
     // 躺稳了再来的那一回先平搭在裙子上，不从裙子和腿里穿过去。被头提起来了再往底下伸，盖过来了就留在那里，慢慢放下。
     const on=again*(1-(early?up:sat)),top=on*(1-phase(lain,...RESTED.down)),inward=phase(lain,...RESTED.in)
     hold.add(V(RESTED.out,Math.max(0,RESTED.y-hold.y),-RESTED.back*(1-inward)).multiplyScalar(top))
     hold.z+=on*Math.max(inward,up)*Math.max(0,s.p.z+RESTED.z-hold.z)
     // 放下以后肘尖交回被子底下那个朝向。睡着翻身时从这里起步、也回到这里，留着朝上的，胳膊肘会从被子里立起来。
     atop=top
     if(top){elbow.to=RESTED.elbow;elbow.k=top}
     wrist.lerp(hold.lerp(beside,lay),tuck)
     // 还没拉到被子就叫的，左手抬一抬再跟着身子退出去，不从摊开的裙边里拖过去。
     wrist.x+=.09*aside;wrist.y+=.04*aside*(1-phase(t,4.2,4.8))
     wrist.y+=.031*sin(PI*tuck)
     palm.slerp(rotate(.34-.04*r-RESTED.flat*top,0,.24-RESTED.roll*top).multiply(flatHand(side,.25+.48*r-RESTED.yaw*top)),tuck)
     // 转过去、转回来的时候手底下是床尾的毯子和摊开的裙边，手抬高一点。
     wrist.y+=.026*phase(t,3.75,4.15)*(1-tuck)*(1-view)
     // 半路叫起来时长发还垂在左边，手撑得靠前一点，胳膊不插在头发里。
     if(early)wrist.z+=.10*phase(t,3.9,4.3)*(1-tuck)*(1-view)
     // 头一回和右手一样从上面捏着，不从膝盖上的裙子里穿过去。捏得靠外一点，头偏过来时鬓角不扫着胳膊。
     if(first){
       const {at,q}=pinched(side,quiltAt(cover,'Turn',.16+.18*phase(haul,5.5,6.1),apart.L).point,.22-.31*phase(w,0,.18),.08,.24)
       at.y+=.014*phase(haul,6.2,6.45)
       wrist.lerp(at,tuck*first);palm.slerp(q,tuck*first)
       elbow.to=under;elbow.k=.8*tuck*first
     }
   }
   const push=near?sat*grip*(1-letGo):0
   if(push)putHand(rig,side,push,shove(rig,quiltAt(cover,'Turn',.10,apart.R).point),wrist,palm,elbow)
   // 躺着看时两手先搁在肚子上，平板就从这里拿起来。身子往后靠，搁手的地方跟着转。
   const belly=V(n*.095,.171,.199).applyQuaternion(rotate(-1.50*r,0,0))
   const parked=near?rest:view*phase(t,7.18,7.66)*(1-out*(1-phase(t,6.75,8.2)))
   wrist.lerp(local(s.p,s.yaw,belly.x,belly.y,belly.z),parked)
   palm.slerp(rotate(-1.05,0,n*.62).multiply(flatHand(side,.2)),parked)
   // 被头快拉到胸口时肘尖就往外让，不顶着枕头角。
   if(near)elbow.k=Math.max(elbow.k,letGo,.5*grip*phase(w,.80,.95)*(1-up))
   const away=idle>0&&night?placeHand(night,side,wrist,palm,elbow,rig.root.quaternion):0
   if(near&&away)rig.hands.R.toward('lap',away)
   const {k:cradled,hair}=view||!kept?{k:0}:cradle(rig,gather,side,s.p,wrist,palm,elbow,kept)
   if(cradled)rig.hands[side].toward('lap',cradled).toward('comb',hair)
   // 看平板起来时左手还拿着平板，只用右手撑。
   const propped=(up||prop)&&(near||!view)?brace(rig,woke,side,wrist,palm,elbow,Math.max(up,prop)):0
   if(propped)rig.hands[side].toward('lap',propped)
  // 左手还搭在裙子上的，先抬起来越过裙边，再落到床上。
  if(atop)wrist.addScaledVector(V(.03,.04,0),atop*sin(PI*propped))
   const solve=()=>{
     guideArm(rig,side,wrist,palm,hand,near?.4+.22*grip:.27,-.031-.036*r)
     pointElbow(rig,side,elbow.to,elbow.k)
   }
   solve()
   // 手指贴着被面。要腾出这只手去扶平板时先松开，不然平板那边刚接过去又被拽回来，手会闪一下。翻身时也先松开再挪，不让指尖越过被边时手一沉。loose 是这只手离开平板几成。
   const press=phase(grip,.90,1)*(1-view*(1-out)*phase(t,6.72,7.02))*(1-phase(away,0,.35))*(1-cradled)*(1-phase(propped,0,.25))*(1-push)
   if(near&&press)s.finishHands=loose=>restOnFold(rig,s,press*loose,mix(pinch,onBelly.b,letGo),d=>{wrist.y+=d;solve()})
   // 撑着床时小臂快竖直了，手腕要弯过来手掌才贴得住床面。去拢头发时右手也不折过去。
   easeBend(rig,side,mix(near?.78:.67,1.40,propped),near?1-grip*(1-Math.max(propped,cradled)):1)
 }
}
// 起来时动作倒着走，连脱鞋走到第 tick 秒，相当于正常起床过了几秒。头发照正常起床的放。
const risen=tick=>leave+DOWN+SLIP-tick
// 还没躺稳就倒着坐起来的，拢头发那一段不算。坐起来的快慢和正常起床不一样，照靠到几成对上；推被子晚 SOONER 秒，转过身以后两边又一样了。
const MATCH=[[4.4,4.4],[5.3,5.3+SOONER],[GATHER.at,GATHER.at+SOONER],[8.28,RISE[1]]]
function ahead(t){
 const i=MATCH.findIndex(([a])=>t<a)
 if(i<=0)return t+(i?RISE[1]-8.28:0)
 const [[a,p],[b,q]]=MATCH.slice(i-1,i+1)
 return p+(t-a)*(q-p)/(b-a)
}
function upright(tick,joined=0){
 const t=acting(tick-SLIP)
 return risen(SLIP+mix(ahead(t),t,joined))
}
/** 动作走到第 t 秒时叫她起来，转身以前先停下几秒，把已经拉过来的被子推回去。 */
const push=t=>Math.min(SOONER,Math.max(0,t-4.82))
export const bedVisit={landings:route.map(step=>step[0]),enter,gather:GATHER,push,join:SOONER,upright,stay,leave,release,body,expression,arms}
/** 躺着看平板。 */
export const bedView={...bedVisit,enter:DOWN,gather:null,upright:risen}
