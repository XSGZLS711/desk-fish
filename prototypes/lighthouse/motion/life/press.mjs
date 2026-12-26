// 按星星灯。右手伸过去，食指先悬在灯座的铜帽上头，看准了往下一按，按到底灯才变，手指跟着铜帽弹回来，她抬眼看看星星。
// 伸手和收手是真人接过一张纸、又递回去把手放下的那两段，出自同一趟，见 takes.mjs 的 card。
import {Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {place} from '@desk/hands/rig.mjs'
import {grips} from '@desk/hands/grips.mjs'
import {armOf,carry,curls,elbow,embody,enact,makeWay,shoulderOf} from './act.mjs'
import {clock,mixed} from './clock.mjs'
import {gaze} from './reach.mjs'
const V=(...a)=>new Vector3(...a)
const {PI,sin}=Math

// 左边是屋里的第几秒，右边是真人那一段的第几秒。真人接过纸以后看了七八秒才递回去，这里伸到头就接上递回去的那一刻，跳过中间。
const later=7.75
const knots=[[0,1.35],[.35,1.6],[1.35,2.42],[1.65,2.57],[1.83,2.66],[2.1,2.76],[2.4,2.9],[2.85,3.15],[3.5,3.6],[4.2,3.95]]
export const {seconds,leaving,fired,course,when}=clock({knots,grab:2.57,free:2.78,clear:3.1,undo:[[1.5,3.4],[1.71,3.1],[1.94,2.91],[2.3,2.76],[2.57,2.76]]})
/** 按到底，灯变的那一刻是第几秒。 */
export const fires=when(2.65)
// 接上的那一刻两边手都伸在面前，差不了几厘米，叠着换过去。
function act(s){
  const a=enact('card',s),b=enact('card',s+later),k=phase(s,2.6,2.86)
  return Object.fromEntries(Object.keys(a).map(name=>[name,a[name]*(1-k)+b[name]*k]))
}
// 铜帽按到底下去多少米。手指悬着的时候离帽顶多远，按人物单位量。
export const travel=.009
const about=rotate(0,PI,0),grip=place('R',grips.tap),apart=V(-.02,.14,.07)
const beats=s=>{
  const reach=phase(s,1.7,2.42)*(1-phase(s,2.86,3.3)),over=sin(PI*reach),leave=s>2.7
  return {
    reach,
    // 抬手时先往外让开围裙，再从灯座上头过去；收回来时先离开灯座再往下放，手指不蹭着帽沿和柜子边。
    aside:phase(s,1.6,1.84)*(1-phase(s,1.95,2.2)),rise:(leave?.15:.2)*over,back:leave?.1*over:0,
    near:phase(s,2.36,2.52)*(1-phase(s,2.78,2.95)),
    settle:phase(s,2.05,2.42)*(1-phase(s,2.8,3.1)),
    down:phase(s,2.56,2.655)*(1-phase(s,2.69,2.78)),
    shape:phase(s,1.9,2.36)*(1-phase(s,2.9,3.35)),
    weight:phase(s,1.5,1.85)*(1-phase(s,3.3,3.8)),
  }
}
const looks=s=>({cap:phase(s,1.4,1.75)*(1-phase(s,2.68,2.85)),light:phase(s,2.7,2.9)*(1-phase(s,3.45,3.9))})

// button 是灯座上的铜帽：point 是帽顶在哪，star 是星星正脸在哪，set 让铜帽下去几成。
export function press({button}){
  const rest=button.point.clone(),[x,y,z]=rest.toArray(),star=button.star.toArray()
  const home=()=>button.set(0)
  function body(a,pose,gesture,time){
    const {moments,up,...rest}=course(gesture,time),{cap,light}=mixed(moments,looks)
    embody(a,pose,mixed(moments,act),up*phase(time-gesture.at,0,.42))
    makeWay(a,{L:.3},rest,{L:.3})
    gaze(a,pose,[x,y,z],.85*up*cap)
    gaze(a,pose,star,.8*up*light)
  }
  function hands(rig,a,pose,gesture,time){
    const {moments,left}=course(gesture,time),{root}=rig,own=mixed(moments,act)
    const {joint,out,aim}=shoulderOf(rig,pose,'R'),arm=armOf(own,'R'),free=out(arm)
    const {reach,aside,rise,back,near,settle,down:sunk,shape,weight}=mixed(moments,beats),down=fired(gesture)?sunk:0
    button.set(down)
    const top=root.worldToLocal(rest.clone().add(V(0,-travel*down,0)))
    const on={at:grip.at.clone().addScaledVector(apart,1-near).applyQuaternion(about).add(top),turn:about.clone().multiply(grip.turn)}
    const at=free.at.clone().lerp(on.at,reach).add(V(-.1*aside,.08*aside+rise,.06*aside-back))
    // 手掌先跟着小臂走，快碰到了才转成按的样子。
    const way=at.clone().sub(joint),bent=elbow(arm,way)
    const turn=carry(rig,{at:free.at.clone().sub(joint),turn:free.turn},aim(arm.pole),way,bent).slerp(on.turn,settle)
    rig.hands.R.add(curls(own,'R'),left*weight*(1-shape)).toward('tap',shape*left)
    rig.hold('R',at,turn,weight*left,bent)
  }
  return {body,hands,home}
}
