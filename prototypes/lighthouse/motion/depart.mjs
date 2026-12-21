// 起身与自由行走之间保留原有的两只落地脚。走近时被打断，收完当前一步即可离开。
// 已坐下或手里还有东西时，先按原动作归还物件、站起，站稳以后不再回放来时的脚步。
import {phase,limitHeight} from '@desk/room3d/actor/steps.mjs'
import {plant} from './walk.mjs'
import {floorY} from '../navigation.mjs'
export const releaseTime=.41
export function interruptStep(cut,t,landings,site){
  const stop=landings.find(at=>at>=cut)??landings.at(-1)
  const i=landings.indexOf(stop),start=landings[i-1]??0
  // 同进场的双脚着地时段。上一只脚落下后，到下一只脚真正抬起前不再启动新步子。
  const desk=site==='desk'
  const lift=start+(desk ? .04 : .06*(stop-start))
  if(cut<=lift+1e-6||cut>=stop-1e-6)return {tick:cut,elapsed:t-cut}

  // 临座向后收脚时，取消后只随惯性走一小段，再把空中的脚放下。
  // 刚离地就叫停时剩余行程从零连续增加，快落地时沿原轨迹收尾。
  // 床前末步是右脚，窗前末步是左脚，画凳前最后两步按右、左落位。
  const last=stop===landings.at(-1)
  const side=last ? (site==='bed'?'R':'L') : desk&&stop===landings.at(-2) ? 'R' : null
  if(side && stop-cut>.10){
    const brake=.10*phase(cut,lift,lift+.12)
    const duration=2*brake
    const dt=t-cut,u=Math.min(1,dt/duration)
    const tick=cut+brake*u*(2-u)
    const down=Math.min(.25*phase(cut,lift,lift+.095),stop-cut+.10)
    return {tick,elapsed:dt-Math.max(down,duration),land:{side,u:phase(dt,0,down)}}
  }
  const ease=Math.min(.10,stop-cut)
  const dt=t-stop
  // 落脚前后平滑减速，保持原来的支撑脚和抬脚的方向。
  const tick=dt<=-ease?t:dt>=ease?stop:stop-(ease-dt)**2/(4*ease)
  return {tick,elapsed:dt-ease}
}

export function settleStep(p,elapsed,land) {
  if(land){
    const {side,u}=land
    const shoe=p[side],sign=side==='L'?1:-1
    const {yaw,pitch,position:f}=shoe
    // 抬脚时脚跟绕踝前支点滚动，缩步落地同时消去 swing 加入的前滚偏移。
    const roll=.078*(Math.sin(pitch)-Math.sin(pitch*(1-u)))
    f.x-=Math.sin(yaw)*roll
    f.z-=Math.cos(yaw)*roll
    const base=plant({x:f.x,z:f.z,width:0,yaw},sign,floorY)
    f.y+=(base.position.y-f.y)*u
    shoe.pitch*=1-u
    limitHeight(p.p,p.L,p.R,p.yaw+p.twist,p.sway,p.active)
  }
  if(!(elapsed>=0))return
  const u=phase(elapsed,0,releaseTime)
  for(const k of ['active','sway','beat','twist','look','fold','lift','comb'])if(Number.isFinite(p[k]))p[k]*=1-u
  const h=.475+Math.min(p.L.position.y,p.R.position.y)-.088
  p.p.y+=(h-p.p.y)*u
  limitHeight(p.p,p.L,p.R,p.yaw+p.twist,p.sway,p.active)
  // 手指先放开，随后恢复自然垂臂。只缩短手势权重，足印与骨盆不沿进场路线回滚。
  // 手势的时间用来控制手掌接触，眼神和走姿则独立地用满整个卸力时段。
  p.releaseWeight=1-u
  p.at=Math.max(0,p.at-elapsed-.36*u)
  p.departure=elapsed
}

export function handoff(gait,pose,site){
  if(!(pose.departure>=releaseTime))return false
  const {p,yaw,L,R}=pose
  gait.start={x:p.x,z:p.z,yaw,exit:site,stance:{L,R}}
  gait.gait=null
  return true
}

// 在原座起身又改回同一处，先还完道具，到双脚着地的共同姿势才接下一轮。
// 若手已经开始松开，沿同一权重平滑扶回。中途再改主意，接着放手，绝不缓存旧目标。
export function atSeat(play,gait,site,stop,t,pose,sample){
  if(!(pose.departure>=0))return pose
  const again=gait.reenter===site
  const previous=play.hands
  if(again||previous?.changed){
    const dt=previous?Math.max(0,t-previous.t):0
    const progress=Math.max(0,(previous?.progress??0)+(again?-dt:dt))
    pose=sample(t,progress)
    play.hands={t,progress,changed:true}
    if(again&&progress===0){
      pose.reenter={site,offset:stop}
      play.resumeAt=play.at+t-stop
    }
  }else play.hands={t,progress:pose.departure,changed:false}
  return pose
}

// 只有入口同一帧确认了刚才那一次请求才续接，不让过期手势复活。
// 两只脚与手仍在接触点，发梢弹簧也继续沿用，只把内部时钟拨到就座前一刻。
export function resumeSeat(play,gesture,site,offset){
  if(!gesture?.resume||gesture.name!==site||!(Math.abs(gesture.at-play.resumeAt)<1e-6))return false
  play.at=gesture.at
  play.tick=Math.floor(offset*60)+1
  play.hands=play.resumeAt=play.leave=undefined
  return true
}
