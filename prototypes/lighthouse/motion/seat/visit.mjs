// 所有请求共享一个座位状态。从点下的那一帧减速，身体替最后一个目标归位后再交还导航。
import { paperTime,paintDuration } from './paint.mjs'
import { phase } from '@desk/room3d/actor/steps.mjs'
import { hairMotion } from '@desk/room3d/actor/hair.mjs'
import {interruptStep,settleStep,handoff,releaseTime,atSeat,resumeSeat} from '../depart.mjs'
import { seatFrame, enterTime, landings } from './move.mjs'
import { writer,onDesk,doodle } from './draft.mjs'
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
export const deskDuration=2*enterTime+2.80
export const drawingDuration=2*enterTime+paintDuration

// desk 是桌上几张纸的样子。离座以后还是她走时那样，下回接着用。
export function deskVisit(layout,drawing=false,desk=onDesk()) {
  const pause=drawing?paintDuration:2.80
  const mark=layout.spots.desk
  let play
  // 有真的译稿时不按画一颗星的时长离席。写到交稿或取消，把笔放回去才起身。
  const limit=()=>play.leave??(play.work?Infinity:enterTime+pause)
  function start(walk,gesture,time) {
    if(gesture?.name!=='desk'||walk.moving||gesture.until<=time) return
    if(Math.hypot(mark.x-walk.x,mark.z-walk.z)>.002 || Math.cos(walk.yaw-mark.yaw)<.9999) return
    play={at:gesture.at, hair:hairMotion(seatFrame(0,layout)),tick:0}
  }
  function route(t) {
    const stop=play.cut
    if(stop!=null && stop<enterTime && t>stop){
      // 来不及坐下也要保留当下的身体速度。先卸力再反向，避免脚掌突跳。
      const dt=t-stop, brake=.28
      return stop+Math.min(dt,brake)*(1-Math.min(dt,brake)/brake)-Math.max(0,dt-brake)
    }
    return Math.min(enterTime,t,limit()+enterTime-t)
  }
  function bodyAt(t,progress) {
    let age=route(t), elapsed,land
    const interrupted=play.cut!=null&&play.cut<enterTime
    const stop=landings.at(-1)
    const out=interrupted?play.cut>=stop&&age<stop&&t>play.cut:t>limit()
    if(interrupted&&play.cut<stop&&t>=play.cut){
      ({tick:age,elapsed,land}=interruptStep(play.cut,t,landings,'desk'))
    }else if(out){
      elapsed=stop-age
      age=Math.max(stop,age)
    }
    elapsed=progress??elapsed
    const frame=seatFrame(age,layout,out)
    frame.out=out
    frame.at=age
    frame.lookAway=-.32*pulse(age,.03,.68,1.48,2.44)*(1-phase(elapsed??0,0,releaseTime))
    settleStep(frame,elapsed,land)
    return frame
  }
  // 译稿接在画画之后。画到一半的星先画完，还笔途中来的稿子就从笔走到的地方折回纸上。
  function write(t,job){
    const star=paperTime(t-enterTime)
    star.age=Math.max(0,star.age)
    const free=t>=enterTime&&(star.ink===0||star.ink===1)
    const state=play.work.step(Math.max(0,t-(play.wrote??t)),play.used||free?job:null,star)
    play.wrote=t
    play.used||=state.busy
    return state
  }
  function update({time,gesture},gait) {
    if(!play)return null
    const stop=landings.at(-1)
    if(resumeSeat(play,gesture,'desk',stop))play.cut=play.work=play.wrote=play.used=undefined
    const t=time-play.at
    if(t<0){play=null;return null}
    const mine=!!gesture&&gesture.at===play.at&&!(gesture.until<=time)
    if(drawing&&mine&&gesture.job&&play.cut==null)play.work??=writer(desk)
    if(play.cut==null&&!mine){
      play.cut=gesture?.at===play.at?Math.max(0,gesture.until-play.at):t
      if(!play.used){
        const release=drawing?enterTime+paperTime(t-enterTime,play.cut-enterTime).finish:play.cut+.35
        play.leave=Math.min(enterTime+pause,release)
      }
    }
    const work=play.work&&write(t,mine?gesture.job:null)
    if(work&&play.cut!=null&&!work.busy)play.leave??=t
    let frame=bodyAt(t)
    if(play.cut==null||play.cut>=stop)frame=atSeat(play,gait,'desk',stop,t,frame,bodyAt)
    if(handoff(gait,frame,'desk')){
      play=null
      return null
    }
    while(play.tick<=t*60+1e-6){
      play.strands=play.hair(bodyAt(play.tick++/60))
    }
    const cut=play.cut??Infinity, wait=Math.min(enterTime+pause,cut+.35)
    const draw=drawing?play.used?{age:work.age,ink:work.ink}:paperTime(t-enterTime,cut-enterTime):null
    if(work)draw.work=work
    if(draw)draw.star=desk.star=Math.max(desk.star,draw.ink)
    const look=work?.busy?Math.max(phase(draw.age,0,1.15),work.hold.left)*(1-.9*work.hold.up):
      draw?phase(draw.age,0,1.15):pulse(Math.min(t,cut),enterTime,enterTime+.67,enterTime+2,enterTime+pause)*
      (1-phase(t,Math.min(cut,enterTime+pause),wait+.001))
    return {...frame,draw,look,turn:Math.min(t,work?.busy?t:cut)-enterTime, strands:play.strands,
      told:work,returning:t>=Math.min(cut,limit()),time:t}
  }
  return {start,update}
}

export function applyDesk(pose,walk,seat) {
  const w=phase(seat.at,0,.56)*(seat.releaseWeight??1)
  const {strands,look,turn,returning,at,out,...base}=seat
  pose.visit=seat
  pose.mood=Object.fromEntries(Object.entries(pose.mood).map(([k,v])=>[k,v*(1-w)]))
  Object.assign(pose,base)
  pose.strands=pose.strands.map((x,i)=>x*(1-w)+strands[i]*w)
  pose.look=pose.eyes=seat.departure!=null?seat.lookAway:(out?-.30:-.32)*pulse(at,.03,.68,1.48,2.44)+.22*pulse(at,3.06,3.80,4.13,5.48)
  pose.shoulders=.17*pose.look
  Object.assign(walk,{x:pose.x,z:pose.z,yaw:pose.yaw,moving:false,atDesk:true,returning,seated:seat.sit===1})
}

// 写译稿时眼睛跟着笔走，隔两行看一眼原稿，卡住了就抬头想。递稿时把头抬起来看着你。
function translate(a,{page,offer,turn,hold,mix},look,cameraYaw) {
  const {u,next,think,check}=page
  const along=(u*(1-next))*mix*look*(1-check)
  a.yaw+=-.25*along+.35*check
  a.eyes+=-2.1*along+2.2*check-3.1*think
  a.pitch+=-.10*check-.24*think
  a.roll+=.12*think-.05*check
  a.down-=.16*check+.55*think
  a.round+=.38*think
  a.notice+=.34*think+.12*check
  a.intent=(a.intent??0)+.36*look*(1-think)*(1-hold.up)
  a.smile-=.12*look*(1-hold.up)
  const pleased=turn?pulse(turn,.2,.7,1.2,2):0
  a.smile+=.26*pleased
  a.twitch+=.05*pleased+.06*think
  const {up}=hold
  if(!up)return
  const nod=pulse(offer,3.85,4.1,4.16,4.5)
  a.yaw+=Math.max(-.55,Math.min(.55,cameraYaw))*up
  a.pitch+=-.37*up+.10*nod
  a.roll+=.075*up*Math.sin((offer-3)*1.9)
  a.down*=1-up
  a.notice+=.42*pulse(offer,2.7,3.1,3.4,4)
  a.smile+=.62*up
  a.delight+=.55*pulse(offer,3.5,3.95,4.7,5.2)
  a.parted+=.30*pulse(offer,3.2,3.5,4.2,4.8)
  a.twitch+=.11*pulse(offer,3.1,3.3,3.4,3.9)
}

export function study(a,{visit:s},cameraYaw=0) {
  const {look,turn,sit,tilt,head,bow}=s
  a.tilt+=tilt+.070*look
  a.pitch+=head+.16*look+.052*look*Math.sin(turn*3.6)
  a.roll+=.095*look
  a.down+=.54*sit+.19*bow+.16*look
  a.yaw+=.14*look*Math.sin(turn*2.65-.75)
  a.smile+=.33*look
  a.notice+=.29*look
  a.twitch+=.08*look
  if(s.draw){
    const {age,work}=s.draw,transfer=phase(age,1.48,2.57)
    a.tilt+=.20*look
    a.pitch+=.045*look
    a.roll-=.16*look
    a.yaw-=.14*look*Math.sin(turn*2.65-.75)+look*(.31-.235*transfer)
    a.shoulders+=.15*look
    a.sweep=.84*look
    // 画星星时眼睛落在段末那颗星上。
    const star=doodle.u*transfer*look*(work?.busy?1-work.mix:1)
    a.yaw-=.25*star
    a.eyes-=2.1*star
    if(work?.busy)translate(a,work,look,cameraYaw)
  }
}
