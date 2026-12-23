// 侧身走至凳前，退半步后低头落座，脚分四步绕凳转向纸张，离席时转回。
// 凳的位置全程不写，髋心只在坐下之前移动。单位为米，正 Y 向上。
import {standFrom} from '../life/rising.mjs'
import {loadSeat} from '../support.mjs'
import * as T from 'three'
import { foot, swing, phase, limitHeight } from '@desk/room3d/actor/steps.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
import { flatHand } from '@desk/desktop3d/desk-hands.mjs'
const pi=Math.PI
const mix=(x,y,t)=>x+(y-x)*t
const v=(...p)=>new T.Vector3(...p)
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
const leg=sign=>sign===1?'L':'R'
const end=5.8
export const enterTime=end
export const landings=[.55,1.07,1.59,2.09,2.54]
export function seatFrame(time,layout,out=false){
  const t=T.MathUtils.clamp(time,0,end)
  const {x,z}=layout.stool
  const spot=layout.spots.desk
  const legAt=(x,z,yaw,width,side)=>foot(x+side*width*Math.cos(yaw),z-side*width*Math.sin(yaw),yaw+.05*side)
  const start=side=>legAt(spot.x,spot.z,spot.yaw,.069,side)
  const footprint={L:start(1),R:start(-1)}
  // 只规划进场。离席时沿用凳前的最终足印，由自由行走直接接向下一处。
  const entry=[
    [0,.55,1,x+.217,z-.353,-1.69],
    [.55,1.07,-1,x+.265,z-.522,-2.14],
    [1.07,1.59,1,x-.057,z-.359,-2.85],
    [1.59,2.09,-1,x+.087,z-.261,-3.18],
    [2.09,2.54,1,x-.049,z-.262,-3.06],
  ]
  let sway=0,beat=0,activity=0,cycle=0
  for(let i=0;i<entry.length;i++) {
    const [a,b,sign,px,pz,heading]=entry[i]
    if(t<a)break
    const id=leg(sign)
    const u=T.MathUtils.clamp((t-a)/(b-a),0,1)
    const goal=foot(px,pz,heading)
    if(u===1)footprint[id]=goal
    else {
      const lift=T.MathUtils.clamp((t-a-.04)/(b-a-.08),0,1)
      footprint[id]=swing(footprint[id],goal,lift,sign)
      activity=.78*pulse(t,0,.38,1.48,2.54)
      cycle=(i+u)*pi
      sway=-activity*Math.sin(cycle)
      beat=-activity*Math.cos(cycle)
    }
  }
  // 站定后脚跟离开凳脚。坐稳才换支撑脚。每一脚沿圆弧外侧移，
  // 防止两点间直线经过木圈与铜脚。另一只脚的全部坐标保持不变。
  const pivot=[[3.80,4.28,1,-2.41],[4.28,4.76,-1,-2.41],[4.76,5.25,1,-pi/2],[5.25,5.74,-1,-pi/2]]
  for(const [a,b,sign,heading] of pivot){
    if(t<a)break
    const id=leg(sign)
    const to=legAt(x+Math.sin(heading)*.278,z+Math.cos(heading)*.278,heading,.07,sign)
    if(t>=b){footprint[id]=to;continue}
    const u=T.MathUtils.clamp((t-a-.04)/(b-a-.08),0,1)
    const step=out?swing(to,footprint[id],1-u,sign):swing(footprint[id],to,u,sign)
    const radius=step.position.clone().sub(v(x,step.position.y,z))
    const k=Math.sin(pi*u)**2
    step.position.addScaledVector(radius,.045*k/radius.length())
    step.position.y-=.014*k
    footprint[id]=step
  }
  const {L,R}=footprint
  const yaw=spot.yaw+(-pi-spot.yaw)*phase(t,.48,2.19)+pi/4*(phase(t,3.75,4.73)+phase(t,4.76,5.77))
  const knots=[
    [0,spot.x,spot.z],[.55,x+.343,z-.444],[1.07,x+.247,z-.408],[1.59,x+.125,z-.398],
    [2.09,x+.071,z-.307],[2.54,x+.076,z-.274]
  ]
  const pos=v(spot.x,.475,spot.z)
  for(let i=1;i<knots.length;i++){
    const [a,ax,az]=knots[i-1],[b,bx,bz]=knots[i]
    if(t<a)break
    const u=T.MathUtils.clamp((t-a)/(b-a),0,1)
    const before=knots[i-2],after=knots[i+1]
    const cubic=(key,from,to)=>{
      const v0=before?(to-before[key])/(b-before[0]):0
      const v1=after?(after[key]-from)/(after[0]-a):0
      return mix(from,to,phase(u,0,1))+u*(1-u)*(b-a)*((1-u)*v0-u*v1)
    }
    pos.x=cubic(1,ax,bx)
    pos.z=cubic(2,az,bz)
  }
  const sit=phase(t,2.54,3.75)
  pos.x=mix(pos.x+.014*sway*Math.cos(yaw),x+.004,sit)
  pos.z=mix(pos.z-.014*sway*Math.sin(yaw),z,sit)
  pos.y=mix(.475-.019*Math.cos(cycle-.15)**2*activity,.2708,.60*phase(t,2.54,3.55)+.40*sit)
  pos.y+=.0014*(pulse(t,3.86,4.13,4.30,4.61)+pulse(t,4.91,5.18,5.33,5.54))
  // 转着脚抬膝时，软垫的受力侧略微抬起。
  pos.y+=.00062*pulse(t,3.80,3.95,5.60,5.75)
  limitHeight(pos,L,R,yaw,sway,activity)
  const body={p:pos,base:v(x+.076,.475,z-.274),sit,bow:Math.sin(sit*pi),yaw}
  standFrom(body,'desk',t,2.54,v(x+.004,0,z),.2708,Number(out))
  limitHeight(pos,L,R,yaw,sway,activity)
  const {bow}=body
  const fold=phase(t,2.21,3.56)
  const lift=phase(t,1.98,2.67)
  return loadSeat({p:pos,x:pos.x,z:pos.z,yaw,L,R,active:activity,beat,sway,twist:0,cycle,
    sit:body.sit,bow,fold,lift,press:body.press,pushOff:body.pushOff,comb:pulse(t,1.69,2.53,4.2,5.26),tilt:.25*bow+.09*sit,head:.115*bow+.155*sit+.115*pulse(t,2.81,3.46,4.02,4.79)},'desk')
}
export function lapHands(rig,seat){
  if(!seat.lift)return
  for(const side of ['L','R']){
    const sign=side==='L'?1:-1
    const wrist=v(sign*mix(1.14,.59,seat.fold),mix(-.91,-.511,seat.fold),mix(.83,1.10,seat.fold))
    const palm=rotate(.18*seat.fold,0,0).multiply(flatHand(side,.42))
    rig.hold(side,wrist,palm,seat.lift)
    rig.hands[side].toward('lap',seat.fold)
  }
}

export function turnHair(rig,seat){
  if(!seat.comb)return
  const bone=rig.bones.CurlL
  const before=bone.quaternion.clone()
  rig.orient('CurlL',rotate(.40,.52,-.44))
  bone.quaternion.slerp(before,1-seat.comb)
}
