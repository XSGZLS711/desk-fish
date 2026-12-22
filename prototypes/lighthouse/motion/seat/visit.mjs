// 所有请求共享一个座位状态。从点下的那一帧减速，身体替最后一个目标归位后再交还导航。
import { paperTime,paintDuration } from './paint.mjs'
import { phase } from '@desk/room3d/actor/steps.mjs'
import { hairMotion } from '@desk/room3d/actor/hair.mjs'
import {interruptStep,settleStep,handoff,releaseTime,atSeat,resumeSeat} from '../depart.mjs'
import { seatFrame, enterTime, landings } from './move.mjs'
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
export const deskDuration=2*enterTime+2.80
export const drawingDuration=2*enterTime+paintDuration

export function deskVisit(layout,drawing=false) {
  const pause=drawing?paintDuration:2.80
  const mark=layout.spots.desk
  let play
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
    return Math.min(enterTime,t,(play.leave??enterTime+pause)+enterTime-t)
  }
  function bodyAt(t,progress) {
    let age=route(t), elapsed,land
    const interrupted=play.cut!=null&&play.cut<enterTime
    const stop=landings.at(-1)
    const out=interrupted?play.cut>=stop&&age<stop&&t>play.cut:t>(play.leave??enterTime+pause)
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
  function update({time,gesture},gait) {
    if(!play)return null
    const stop=landings.at(-1)
    if(resumeSeat(play,gesture,'desk',stop))play.cut=undefined
    const t=time-play.at
    if(t<0){play=null;return null}
    if(play.cut==null&&(!gesture||gesture.at!==play.at||gesture.until<=time)){
      play.cut=gesture?.at===play.at?Math.max(0,gesture.until-play.at):t
      const release=drawing?enterTime+paperTime(t-enterTime,play.cut-enterTime).finish:play.cut+.35
      play.leave=Math.min(enterTime+pause,release)
    }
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
    const draw=drawing?paperTime(t-enterTime,cut-enterTime):null
    const look=draw?phase(draw.age,0,1.15):pulse(Math.min(t,cut),enterTime,enterTime+.67,enterTime+2,enterTime+pause)*
      (1-phase(t,Math.min(cut,enterTime+pause),wait+.001))
    return {...frame,draw,look,turn:Math.min(t,cut)-enterTime, strands:play.strands,
      returning:t>=Math.min(cut,enterTime+pause),time:t}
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

export function study(a,{visit:s}) {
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
    const transfer=phase(s.draw.age,1.48,2.57)
    a.tilt+=.20*look
    a.pitch+=.045*look
    a.roll-=.16*look
    a.yaw-=.14*look*Math.sin(turn*2.65-.75)+look*(.31-.235*transfer)
    a.shoulders+=.15*look
    a.sweep=.84*look
  }
}
