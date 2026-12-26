// 拉床头灯。左手抬起来捏住绳头的小木球，往下一拉，拉到底灯才变，松开手，小球弹回去晃几下，她抬头看看灯。
// 身子、头和胳膊照真人抬手敲门、再放下的那一段从头演到尾，左右翻过来，见 takes.mjs 的 cord。
import {Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {place} from '@desk/hands/rig.mjs'
import {grips} from '@desk/hands/grips.mjs'
import {knob,swinging} from '../studio/cord.mjs'
import {armOf,curls,elbow,embody,enact,makeWay,shoulderOf} from './act.mjs'
import {clock,mixed} from './clock.mjs'
import {gaze} from './reach.mjs'
const V=(...a)=>new Vector3(...a)
const {PI,min}=Math
const unit=.2

// 左边是屋里的第几秒，右边是真人那一段的第几秒。去捏的时候慢一点，看准了再捏。绳子拉到底就拉不动了，手在那儿停一停，松开手指再往下放。
const knots=[[0,0],[.45,.2],[1.25,.82],[1.65,1.1],[1.95,1.5],[2.32,1.785],[2.46,1.8],[2.72,1.98],[3.25,2.4],[4.5,3.17]]
const [pinched,tug,end,let_go]=[1.1,1.5,1.785,1.8]
export const {seconds,leaving,fired,freedAt,course,when}=clock({knots,grab:tug,free:let_go,clear:2.2,undo:[[.08,2.8],[.17,2.36],[.21,2],[.3,1.8],[tug,1.8]]})
/** 拉到底，灯变的那一刻是第几秒。 */
export const fires=when(end)

const act=s=>enact('cord',s,{flip:true})
const reached=s=>armOf(act(s),'L').at
// 真人的手往下放时走的那条线，就是小球被拉下来的那条线。往她这边只带过来六成。
const ready=reached(tug)
const drawn=s=>s<=tug?V():reached(min(s,end)).sub(ready).multiply(V(.6,1,.6)).multiplyScalar(unit)
const farthest=drawn(end)
// 小球自己的坐标里 z 朝着她，她面前的坐标里 z 朝外，差半圈。
const about=rotate(0,PI,0),grip=place('L',grips.cord)
// 手从左下方迎上去，先到小球跟前，手指再合拢，这样哪根手指都不会从小球里穿过去。没到时离开这么多。
const apart=V(-.10,-.08,.10)
const beats=s=>({
  reach:phase(s,.45,.84)*(1-phase(s,let_go,2.10)),
  close:phase(s,.74,1.0)*(1-phase(s,end+.002,let_go+.07)),
  // 手指张开、合拢。
  open:phase(s,.5,.8)*(1-phase(s,1.95,2.25)),
  shut:phase(s,.88,pinched)*(1-phase(s,end,let_go-.001)),
  weight:phase(s,.1,.5)*(1-phase(s,2.35,2.95)),
})
const looks=s=>({ball:phase(s,.04,.3)*(1-phase(s,let_go,2.1)),light:phase(s,let_go,2.15)*(1-phase(s,2.62,3.05))})

// cord 是挂好的拉绳，lamp 是灯在哪。
export function pull({cord,lamp}){
  const rest=V(...knob.at),{hang}=cord.userData
  // 上一次松手是什么时候，离原处多远。
  let last=null
  function swing(time){
    const since=last?time-last.time:Infinity
    if(since>5||since<0)last=null
    hang(last?rest.clone().add(swinging(last.from,since)):rest)
  }
  function body(a,pose,gesture,time){
    const {moments,up,...rest}=course(gesture,time),{ball,light}=mixed(moments,looks)
    embody(a,pose,mixed(moments,act),up)
    makeWay(a,{R:.42},rest,{R:.3})
    gaze(a,pose,knob.at,.85*up*ball)
    gaze(a,pose,lamp,.85*up*light)
  }
  function hands(rig,a,pose,gesture,time){
    const {moments,left}=course(gesture,time),{root}=rig,own=mixed(moments,act)
    const {joint,out}=shoulderOf(rig,pose,'L'),arm=armOf(own,'L'),free=out(arm),{reach,close,open,shut,weight}=mixed(moments,beats)
    const freed=freedAt(gesture),pulling=fired(gesture),down=()=>pulling?drawn(moments[0][0]):V()
    const world=v=>v.applyQuaternion(root.quaternion)
    if(pulling&&time>=freed){
      if(last?.time!==freed)last={time:freed,from:world(farthest.clone())}
      swing(time)
    }else{
      last=null
      hang(rest.clone().add(world(down())))
    }
    const ball=root.worldToLocal(rest.clone().add(world(down())))
    const on={at:ball.add(grip.at.clone().addScaledVector(apart,1-close).applyQuaternion(about)),turn:about.clone().multiply(grip.turn)}
    free.at.lerp(on.at,reach);free.turn.slerp(on.turn,reach)
    rig.hands.L.add(curls(own,'L'),left*weight*(1-open)).toward('offer',.7*open*left).toward('cord',shut*left)
    rig.hold('L',free.at,free.turn,weight*left,elbow(arm,free.at.clone().sub(joint)))
  }
  return {body,hands,home:swing}
}
