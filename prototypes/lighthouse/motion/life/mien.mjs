// 她在屋里做每件事时脸上的样子。身子怎么动由各个动作自己管，这里照它们的钟点排表情：手碰到什么，脸上先惊讶，再笑出来。
// 表情的配方、隔多久动一下、眼珠多久跳一次，和桌面挂件是同一份，见 desktop3d/express.mjs 和 gaze.mjs。
import {phase} from '@desk/room3d/actor/steps.mjs'
import {ease,faceOf,moods,pick,recipes} from '@desk/desktop3d/express.mjs'
import {aside,nextSaccade} from '@desk/desktop3d/gaze.mjs'
const {atan2,cos,exp,floor,hypot,max,min,sin}=Math
const clamp=(x,a,b)=>min(b,max(a,x))
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
// 同一个号码总得到同一个数，重播时表情和上回一样。
const dice=(n,k=0)=>{const x=sin(n*127.1+k*311.7+74.7)*43758.5453;return x-floor(x)}
const both=(name,k)=>({[name+'Left']:k,[name+'Right']:k})

// —— 按着时刻演的 ——
// 一段写成 [配方,从第几秒起,停几秒,做几成,快慢,收多久]，快慢小于一更快，后三样可以不写。look 不是配方，是眼睛看着镜头前的你。
const wave=[['look',0,3.1],['bright',.02,.12,.55,.4],['grin',.62,.42,.9,.9],['laugh',1.24,.3,.9,.5]]
const gestures={
 // 认出你先挑一下眉，挥着手笑开，笑得眼睛弯起来。最后有时朝你眨一只眼。
 wave:n=>dice(n)<.45?[...wave,['wink',2.05,.38,.95,.55]]:[...wave,['smile',1.95,.75,.85]],
 // 手先够过去，摸到了才发现这么软，摸着摸着眯起眼。
 plush:()=>[['smile',.1,1.1,.9],['bright',1.72,.35,.75,.5],['smile',2.6,.9,.6],['sweet',4.35,.7,.9,.9]],
 // 先回头看你一眼，星星亮起来时张大了嘴，看清是小鲸鱼才笑。
 gaze:()=>[['look',.12,1.05],['bright',.15,.9,.6,.8],['scream',1.42,1.02,.62,.25],['bright',2.6,1.35,.85],['sweet',4.7,1,1]],
 // 雪花一下子扬起来，往后一缩，再看着它们慢慢落。
 orb:()=>[['bright',.06,.35,.5,.4],['scream',1.34,.3,.45,.25],['flush',1.34,.3,.55,.2],['bright',2.05,.9,.9,.9],['sweet',3.3,.4,.8,.8]],
 // 看准了铜帽才按。灯就在脸跟前，一亮晃得眯起眼，睁开以后满脸都是高兴；熄了就笑眯眯地看它暗下去。
 starLight:(n,{lit}={})=>[['listen',.4,1,.35],...lit?[['wince',1.83,.42,.95,.3],['bright',2.45,.55,.9,.6],['sweet',3.15,.6,.95,.7]]:[['bright',1.85,.25,.5,.5],['sweet',2.35,1,.85,.7]]],
 // 先瞧墙上那张，再把匣子里的拿到眼前。抬头一比，咦，是同一头鲸。低头再细看一遍，举到旁边比了又比，笑着放回去。
 artwork:()=>[['listen',.3,1.1,.7],['bright',3.7,.45,.8,.6],['smile',4.3,.6,.7],['think',5.45,.6,.85,.6],['bright',6.35,.4,.95,.5],
  ['smile',7.2,1.1,.65],['grin',8.95,1,.85],['sweet',10.3,.55,.95],['smile',11.3,1.3,.8]],
 // 看准了绳头再捏，往下一拉。灯亮了眯起眼笑一下，灯灭了只是满意地笑笑。
 bedLight:(n,{lit}={})=>[['listen',.5,.9,.35],...lit?[['wince',2.36,.4,.85,.4],['smile',2.4,1.5,.85,.6],['bright',2.95,.4,.6,.6]]:[['bright',2.37,.25,.45,.5],['smile',2.75,1.2,.75]]],
 notice:()=>[['bright',.1,.4,.6,.5],['smile',1.3,1.5,.85]],
}
// 眼睛亮起来、瞳孔放大的那一阵。星星亮了，光映在眼睛里。
const sparkles={
 gaze:t=>pulse(t,1.5,2,5.9,6.8),notice:t=>pulse(t,1.35,1.9,3.3,4.2),bedLight:()=>0,
 starLight:(t,{lit})=>lit?pulse(t,2.4,2.85,3.7,4.2):0,
 artwork:t=>pulse(t,6.35,6.6,7,7.5)+pulse(t,8.9,9.5,10.8,11.4),
}
// 被戳了先一惊，瞪你一眼，又笑起来。
const poked=[['look',.5,2.1],['scream',0,.28,.45,.14,.16],['flush',0,.28,.55,.2,.16],['pout',.5,.42,.9,.3],['sweet',1.24,.95,1,.6]]
// 画完一颗星，左看右看，挺得意。
const starred=[['bright',4.95,.3,.75,.6],['smug',5.75,.7,.85,.9]]
const offered=[['look',2.65,2.35],['bright',2.7,.45,1,.7],['laugh',3.72,.35,.85,.6],['smug',4.45,.45,.8,.7]]
// 坐在飘窗边每 13.1 秒一轮：抬头听海，想一阵，朝屋里笑一笑。
const seaside=[['bright',.92,.3,.6,.4],['flush',1.75,.9,.45,.45],['smile',3.9,1.6,.85],['look',6.9,1.35],['sweet',6.85,1,1,.9]]
const raining=[['bright',.92,.3,.6,.4],['smile',2.1,1,.5],['sigh',4.1,1.3,.8],['look',6.9,1.35],['sweet',6.85,1,1,.9]]
// 翻过一页，书里有时吓人一跳，有时好笑，有时看不懂，有时叫人难过。
const pages=[
 [['flush',11.3,.5,.8,.3]],
 [['sweet',11.3,.8,.95,.8]],
 [['think',11.1,1,.85,.6]],
 [['plead',11.2,.75,.8,.5]],
 [['grin',11.4,.6,.8,.7]],
]
// 站着没事：看看你，听听动静，想点什么，想通了又高兴起来。第几秒跟着 performance.mjs 里歪头、低头的那几下。
const leisure=[
 ['look',.8,2.9],['bright',.8,.14,.55,.4],['smile',1,2.1,.9],
 ['bright',8.8,.15,.6,.4],['listen',9,2.6],['smile',12.3,.6,.7],
 ['think',19.15,2.2,.95,.7],['look',22.4,2.2],['bright',22.45,.8,.9,.6],
]
const asides=[
 [['look',13.7,2.6],['sweet',13.9,1.6,.95]],
 [['look',13.7,2.6],['smile',13.9,2,.7],['wink',14.3,.34,.9,.6]],
 [['smug',13.9,1.5,.9]],
]
const endings=[
 [['look',26,2.6],['smile',26.1,2,1]],
 [['blank',26,1.1,.7],['bright',27.6,.6,.6,.6]],
 [['sweet',26.1,1.7,.9]],
]
// 拿着手机、平板时一轮多长，每一轮从后面挑一段来演。钟点照 desktop3d/motion.mjs 里抬头、划屏、按键的那几下。
const screens={
 view:[33,[['bright',1.1,.8,.6,.8],['smile',2.7,1.4,.7],['look',5.45,1.5],['sweet',5.7,.9,.95],['flush',9,.6,.8,.35],['bright',10.3,1.2,.8],
  ['think',13.3,1.3,.8,.7],['laugh',16.1,.9,.95,.8],['smile',17.7,1.4,.8],['look',21.85,1.5],['smile',21.9,1.4,1],['plead',25.4,1.3,.8,.7],['grin',28.7,1,.9]]],
 browse:[7.75,[['flush',1.15,.2,.5,.3],['grin',1.85,.8,.7]],[['bored',1.2,1.1,.8,.45]],[['bright',1.3,1,.85,.7]]],
 subtitles:[6.36,[['flush',1.4,.35,.5,.35]],[['think',2,1.2,.6,.7]],[['smile',1.6,1.4,.8]]],
 comments:[5.24,[['flush',2.75,.25,.5,.3],['laugh',3.45,.5,.9,.7]],[['cross',2.75,.8,.55,.35]],[['sweet',3.1,.9,.9]]],
 draft:[5.72,[['think',.12,.75,.85,.6],['smile',4.05,.8,.8]]],
 comment:[4.91,[['smug',3.55,.6,.9]],[['smile',3.55,.6,.9]]],
 message:[Infinity,[['flush',.95,.4,.65,.3],['sweet',2.45,1,1,.8]]],
 write:[6.3,[['sweet',1.5,.8,.7]],[['think',2.6,.8,.7,.6]]],
 waitReply:[8.4,[['think',2.2,.7,.85,.6],['plead',5.2,1.4,.7,.7]],[['think',2.2,.7,.85,.6],['bored',5.2,1.3,.6,.7]]],
 // 回复真的写进记录才抬眼，先是一愣，马上笑起来。
 reply:[Infinity,[['look',2.4,1.5],['bright',2.33,.35,.95,.45],['laugh',3.02,.35,1,.5],['smile',3.7,.6,.85]]],
 share:[Infinity,[['bright',.26,.35,.65,.4],['look',1.05,4.8],['grin',1.5,.7,.95],['smile',3.5,1.1,.85],['plead',5.2,.85,.8,.5],['smile',6.6,.8,.85]]],
}
const errands={
 take:[['bright',1.1,.3,.7,.5],['smile',1.45,.4,.7]],
 put:[['sweet',1.3,.4,.85,.8]],
 draw:[['bright',.98,.2,.65,.35]],
 stow:[['smile',1.05,.3,.6,.8]],
}

// —— 演多久看身子的 ——
// 配方里没有的几张脸，还是用苹果 ARKit 的名字搭。
const more={
 wince:{seconds:[.25,1],shapes:{...both('browDown',.9),...both('eyeSquint',1),eyesClosed:.42,...both('mouthStretch',1),...both('mouthFrown',.35)}},
 pout:{seconds:[.5,1],shapes:{...both('browDown',.8),...both('mouthFrown',.7),mouthPucker:.9}},
 listen:{seconds:[.4,2],shapes:{browOuterUpLeft:.6,browOuterUpRight:1,...both('eyeWide',.35),mouthPucker:.4}},
 sigh:{seconds:[.9,1.4],shapes:{browInnerUp:.8,mouthSmile:.2,mouthPucker:.3}},
}
const focus={...both('browDown',.34),...both('eyeSquint',.3),mouthPucker:.45,mouthRollLower:.3}
const gaits={
 happy:{browInnerUp:.45,mouthSmile:.3,mouthOpen:.22},
 // 赶路时眉头提着，嘴抿不住。
 hurry:{browInnerUp:1.45,...both('eyeWide',.3),...both('mouthStretch',.8),jawOpen:.07},
 curious:{browOuterUpRight:1.1,browInnerUp:.2,...both('eyeWide',.5),mouthPucker:.7},
 sleepy:{browInnerUp:.75,...both('mouthFrown',.24),eyesClosed:.14},
 run:{browInnerUp:.6,mouthSmile:.35,mouthOpen:.45},
}

// 眉眼、嘴角没事时自己动一下。每一格里动一次，什么时候动、动多少由格子的号码定。
const SLOT=5.6
function drift(part,time,mood) {
 const n=floor(time/SLOT),t=time-n*SLOT,{delay,move,hold,shapes}=mood[part]
 let k=part.length*40
 const some=range=>pick(range,()=>dice(n,k++))
 const start=min(2.4,some(delay)),up=some(move),stay=min(SLOT-start-up-.5,some(hold)),end=start+up+stay
 const much=t<start?0:t<end?ease((t-start)/up):1-ease((t-end)/.45)
 return [Object.fromEntries(Object.entries(shapes).map(([name,range])=>[name,some(range)])),much]
}
// 盯着一处时，眼珠隔一两秒轻轻跳一下。先排好一串，转完从头来。
const hops=[{at:0,x:0,y:0}]
for(let i=0;hops.at(-1).at<90;i++)hops.push({at:hops.at(-1).at+nextSaccade(()=>dice(i,9)),x:.055*(2*dice(i,10)-1),y:.035*(2*dice(i,11)-1)})
const hopAt=t=>{const u=t%hops.at(-1).at;return hops.findLast(hop=>hop.at<=u)}

// 脸上每一样多快到位，数字越大越快，没写的是 12。
const quick={lidL:22,lidR:22,arc:16,open:15,round:18,flush:1.6,pupil:5,shine:5,lookX:45,lookY:45}
const FADE=.42

/** 一张脸从头到尾用同一个。时间往回走或者跳了一大截，就直接换到那一刻的样子。 */
export function expressive() {
 let last=-Infinity,ranAt=-Infinity,face=null
 return function mien(a,{pose,time,gesture=null,held=null,poke=null,camera=null,rain=false}) {
  const h=time-last,{visit,mood,active=0,run=0}=pose
  last=time
  if(h<0)ranAt=-Infinity
  if(run>.29)ranAt=time
  const shapes={},f={flush:0,shine:0,pupil:0,cat:0,wave:0}
  let you=0,busy=0
  const add=(set,k)=>{if(k)for(const name in set)shapes[name]=(shapes[name]??0)+set[name]*k}
  // t 是这件事做了几秒，w 是还剩几成。
  function play(beats,t,w=1) {
   for(const [name,at,hold,gain=1,pace=1,fade=FADE] of beats) {
    const s=t-at
    if(s<=0||w<=0)continue
    const {seconds:[rise],shapes:set}=name==='look'?{seconds:[.12]}:recipes[name]??more[name]
    const up=rise*pace,k=s<up+hold?ease(s/up):1-ease((s-up-hold)/fade)
    if(k<=0)continue
    if(name==='look'){you=max(you,w*k);continue}
    add(set,gain*w*k)
    busy=max(busy,w*k)
   }
  }
  const cycle=(clock,long)=>{const n=long<Infinity?floor(clock/long):0;return [n,n?clock-n*long:clock]}

  // 被戳到时手上的事先放一放，脸听这一下的。
  const hit=poke?time-poke.at:-1,startled=hit>=0&&hit<3?1-phase(hit,2.3,3):0
  if(startled&&poke.asleep){
   const grumble=pulse(hit,.05,.3,.9,1.5)
   add({...both('browDown',.5),...both('mouthFrown',.4)},grumble)
   f.wave+=1.6*grumble
  }else if(startled){
   play(poked,hit)
   f.flush+=.6*pulse(hit,.2,.5,1.9,2.7)
  }
  const w=1-.9*startled*(poke?.asleep?0:1)
  // 正听着动静圆着嘴、挑着眉的，也一起放下。
  if(w<1)for(const key of ['round','parted','notice','smile'])a[key]*=1-(1-w)*phase(hit,0,.15)

  // —— 手势 ——
  if(gesture){
   const t=max(0,min(time,gesture.until??Infinity)-gesture.at),k=w*(1-phase(time-(gesture.until??Infinity),0,FADE))
   const script=gestures[gesture.variant]??gestures[gesture.name]
   if(script)play(script(floor(gesture.at*7),gesture),t,k)
   if(gesture.name==='wave')f.flush+=.3*k*pulse(t,.6,1,2.4,3.2)
   if(gesture.name==='plush'){
    // 摸得舒服，眯起眼，嘴角抿成小猫那样。
    const soft=k*pulse(t,3.16,3.55,3.95,4.35)
    f.arc=soft;f.cat+=7*soft;f.flush+=.45*k*pulse(t,2,2.8,4.8,5.7)
   }
   const wonder=k*(sparkles[gesture.variant]??sparkles[gesture.name]??(()=>0))(t,gesture)
   f.shine+=.5*wonder;f.pupil+=.16*wonder
  }

  // —— 坐着、躺着 ——
  const {site,draw}=visit??{}
  if(draw){
   // 画星星时抿着嘴往一边使劲，画完才松开。写稿时想词、对原稿各是各的样子。
   const {look,turn=0}=visit,{work}=draw,k=w*look
   if(!work?.busy){
    add(focus,k*pulse(turn,2.2,2.8,4.6,4.95));add({mouthRight:.6},k*pulse(turn,2.2,2.8,4.6,4.95))
    play(starred,turn,k)
   }else{
    const {page,offer,turn:next,hold}=work,{think,check,kind,row}=page
    add(focus,k*(1-think)*(1-check)*(1-hold.up)*(kind==='write'?1:.4))
    add(recipes.think.shapes,.95*k*think)
    add({browInnerUp:.3,browOuterUpRight:.8,...both('eyeSquint',.5),mouthPucker:.4},k*check)
    // 想好了下一句，一边回行一边笑。
    if(kind==='back'&&row===2||kind==='write'&&row===3)add(recipes.smile.shapes,k*(kind==='back'?page.next:1-phase(page.u,.12,.5)))
    if(next)play([['bright',.15,.35,.6,.6],['smile',.9,.7,.8]],next,k)
    if(offer){play(offered,offer,w);f.flush+=.45*w*pulse(offer,3.3,4,5,6)}
   }
  }
  if(site==='window'){
   const {hold,fade,clock,at,returning}=visit,k=w*hold*fade
   play(rain?raining:seaside,clock,k)
   if(rain)add({eyesClosed:.3},k*pulse(clock,3.9,5,5.6,6.2))
   if(visit.book&&clock>8.4){
    // 每次坐下来翻到的都不一样。
    const book=floor((time-visit.time)*3.7+.123),page=floor(visit.restAge/13.1)
    add(focus,.55*k*pulse(clock,8.5,9.2,10.9,11.3))
    play(pages[floor(dice(page,book)*pages.length)],clock,k)
   }
   // 坐稳了舒一口气。
   if(!returning)play([['smile',4.6,.8,.9]],at,w)
  }
  let peek=0
  if(site==='bed'){
   const {at,awake=0,out,sleep=1}=visit
   // 做了不开心的梦，扁着嘴，嘴唇一抖一抖的。
   const woe=w*(a.knit??0)
   add({...both('mouthFrown',.3),mouthPucker:.3},woe)
   f.wave+=woe*(.35+.25*sin(7*time))
   // 梦里笑弯的眼睛，叫醒时慢一点放平。
   f.arc=max(f.arc??0,phase((a.delight??0)+.79*(a.laugh??0),.18,.7))
   if(!out)play([['sweet',5.9,.5,.8]],at,w*sleep)
   f.cat+=5*w*sleep*pulse(visit.restAge,0,.8,2.2,4)
   // 醒来先睁开朝着屋里的那只眼看看，另一只舍不得睁开。
   peek=w*pulse(awake,.06,.3,.62,.95)
   add({browOuterUpRight:1,eyeBlinkLeft:1,mouthPucker:.4},peek)
   if(out)play([['smile',.3,1.6,.9]],3.9-at,w*(at<3.9?1:0))
  }
  // 打哈欠时眼睛挤到一块儿，眉头提起来。正往外看的那只留条缝。
  const gape=w*phase(a.yawn??0,.12,.55)
  add({browInnerUp:1,eyesClosed:1-.5*peek},gape)

  // —— 手机和平板 ——
  if(held?.action&&held.look){
   const {activity,t}=held.action,[long,...ways]=screens[activity]??[Infinity,[]],[n,s]=cycle(t,long),k=w*held.look
   play(ways[ways.length>1?floor(dice(n,activity.length)*ways.length):0],s,k)
   if(/^(write|comment|draft|subtitles)$/.test(activity)||activity==='reply'&&t<2.27)add(focus,.8*k*(1-busy))
   if(activity==='message')f.flush+=.4*k*pulse(t,2.4,3,4.5,6)
   if(activity==='reply')f.flush+=.45*k*pulse(t,2.5,3,3.9,5)
   if(activity==='share')f.shine+=.4*k*pulse(t,1.2,1.8,6,7)
  }
  if(held?.errand?.at!=null&&held.beat){
   const {kind,at}=held.errand,{look=0,dip=0,deep=0}=held.beat
   add({browInnerUp:.4,...both('eyeWide',.25),mouthPucker:.45},w*look*(1-dip))
   // 手伸在小兜里摸，嘴歪到一边。
   add({browOuterUpRight:.9,browDownLeft:.3,mouthLeft:.9,mouthPucker:.4},w*dip*deep)
   play(errands[kind]??[],time-at,w)
  }

  // —— 走着、站着 ——
  if(active&&!visit){
   const k=w*active*(1-.8*(held?.look??0))
   for(const style in gaits)add(gaits[style],k*(style==='run'?run:(mood[style]??0)*(1-run)))
   const [n,s]=cycle(time,3.7)
   play([['sweet',.6,.9,.9]],s,k*(mood.happy??0)*(1-run))
   if(dice(n,3)<.5)play([['smile',1,1.2,.8]],s,k*(1-run)*(1-max(mood.hurry??0,mood.sleepy??0,mood.curious??0)))
   // 困得眼皮打架，忽然一激灵。
   const nod=k*(mood.sleepy??0)
   add({eyesClosed:.7},nod*pulse(s,1.2,2.5,2.7,2.85));add({browInnerUp:.5,...both('eyeWide',1.4)},nod*pulse(s,2.7,2.86,3.1,3.6))
  }
  // 跑完站住，喘几口气才缓过来。
  const since=time-ranAt
  if(since>0&&since<3.4&&!gesture&&!visit){
   add({browInnerUp:.8,...both('eyeSquint',.4)},w*pulse(since,.05,.35,1.1,1.6))
   play([['sweet',1.5,.8,.85]],since,w*(1-active))
  }
  const calm=w*(pose.idleWeight??0)*(1-active)
  if(calm&&!visit&&!gesture&&!held){
   const [n,s]=cycle(pose.idleClock,30.14)
   play(leisure,s,calm)
   play(asides[floor(dice(n,5)*asides.length)],s,calm)
   play(endings[floor(dice(n,6)*endings.length)],s,calm)
   // 低头看指尖。
   add({browInnerUp:.35,mouthPucker:.45,mouthLeft:.4},calm*(a.inspect??0)*(1-busy))
   add({mouthSmile:.35},a.curl??0)
  }

  // —— 什么时候都有的 ——
  const still=1-(site==='bed'?phase(a.close,.5,.95):0),free=still*(1-.75*busy)
  for(const part of ['mouth','brows']){
   const [set,k]=drift(part,time,(mood?.happy??0)>.5||f.flush>.2?moods.happy:moods.neutral)
   add(set,1.7*k*free)
  }
  const drawn=faceOf(shapes)
  for(const [side,name] of [['L','Left'],['R','Right']]){
   // 眯眼在这张脸上是下眼皮托起来，不是上眼皮落下去。眼睛本来就快闭上了，就让它闭紧。
   const squint=min(1,shapes['eyeSquint'+name]??0)*(1-drawn.arc)
   const lid=drawn['lid'+side]-.26*squint*(1-phase(drawn['lid'+side],.6,.85))
   drawn['squint'+side]=.9*squint
   drawn['lid'+side]=lid+(1-lid)*phase(lid,.78,.94)
  }
  // 笑弯了闭着的眼，是这里另外给的和配方里的取大的一边。
  const arc=max(drawn.arc,f.arc??0)
  Object.assign(drawn,f,{arc,lidL:max(drawn.lidL,arc),lidR:max(drawn.lidR,arc)})
  const hop=hopAt(time)
  drawn.lookX=aside(hop.x)*still
  drawn.lookY=40*hop.y*still
  if(you&&camera&&!visit?.recline){
   // 镜头在她脸的哪一边。头偏开太多、躺着的时候不勉强。
   const dx=camera.x-pose.p.x,dz=camera.z-pose.p.z,turn=atan2(dx,dz)-pose.yaw,gaze=clamp(7*a.yaw+a.eyes,-11,11)
   const yaw=atan2(sin(turn),cos(turn))-a.yaw,pitch=-atan2(camera.y-pose.p.y-.43,hypot(dx,dz))-a.pitch
   const k=you*(1-phase(hypot(yaw,pitch),.6,.95))
   drawn.lookX+=k*(clamp(aside(yaw),-15,15)-gaze)
   drawn.lookY+=k*clamp(30*pitch,-8,8)
  }
  // 往下看时眼皮跟着放低，往上看时抬起来。
  const lower=(drawn.lookY>0?.018:.008)*drawn.lookY
  drawn.lidL+=lower
  drawn.lidR+=lower
  if(!face||!(h>=0&&h<.4))return face={...drawn}
  for(const key in drawn)face[key]=(face[key]??0)+(drawn[key]-(face[key]??0))*(1-exp(-h*(quick[key]??12)))
  return {...face}
 }
}
