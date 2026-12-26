// 摇雪景球：肩先朝向它，随后抬手，中途换目标时从当前触点收回，眼神由表情层控制。
// 看明信片、拉床头灯、按星星灯整段照真人演，在 motion/life/ 的 postcard.mjs、pull.mjs、press.mjs，从 objects.acts 取。
import * as T from 'three'
import {phase,limitHeight} from '@desk/room3d/actor/steps.mjs'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {flatHand} from '@desk/desktop3d/desk-hands.mjs'
import {weightHand} from '../motion/life/fit.mjs'
const v=(...p)=>new T.Vector3(...p)
const {sin,cos,PI}=Math
function flow(g,time){
  const t=Math.min(g.until??time,time)-g.at
  const amount=1-phase(time-(g.until??Infinity),0,.42)
  const beat=(a,b,c,d)=>amount*phase(t,a,b)*(1-phase(t,c,d))
  return {t,beat}
}
export function reactions(objects){
  function body(a,p,g,time){
    const act=objects.acts?.[g.variant]
    if(act)return act.body(a,p,g,time)
    const {t,beat}=flow(g,time)
    if(g.variant==='orb'){
      const forward=v(sin(p.yaw),0,cos(p.yaw)),side=v(cos(p.yaw),0,-sin(p.yaw))
      const lift=beat(.1,.97,1.39,2.53)
      const wonder=beat(1.31,2.12,2.73,3.81)
      const lean=beat(.12,1.019,1.51,2.11)
      const recoil=beat(1.38,1.84,2.04,2.8)
      p.p.addScaledVector(forward,.061*lean-.019*recoil)
      p.p.addScaledVector(side,-.024*lift)
      p.p.y-=.055*lean+.026*recoil
      a.bow+=.514*lift
      a.tilt+=.174*lean-.052*recoil
      a.chestRoll=(a.chestRoll??0)+.048*lift
      a.leftArm=.78*lift
      a.yaw-=.075*lift
      a.roll+=.041*lift
      a.pitch+=.065*lean-.078*recoil
      a.eyes+=3.2*sin(6.6*t)*wonder
      a.twitch+=.066*wonder
      a.round+=.56*recoil
    }
    limitHeight(p.p,p.L,p.R,p.yaw+p.twist,p.sway,p.active)
  }
  function hands(rig,a,p,g,time,point){
    const act=objects.acts?.[g.variant]
    if(act)return act.hands(rig,a,p,g,time)
    if(!point||g.variant!=='orb')return
    const {t,beat}=flow(g,time)
    const local=(x,y,z)=>v(x,y,z).applyQuaternion(rig.root.quaternion).add(p.p)
    const amount=beat(.245,.958,1.47,2.32)
    const contact=beat(.82,1.176,1.21,1.56)
    const reach=local(-.199,.184,.277)
    const front=v(sin(p.yaw),0,cos(p.yaw))
    const hand=point.clone().addScaledVector(front,-.219)
    hand.y+=.014
    reach.lerp(hand,contact)
    reach.y+=.044*sin(amount*PI)
    const palm=rotate(-.057+.123*amount,.061,.076-.142*contact).multiply(flatHand('R',0))
    weightHand(rig,'R',reach,palm,amount,.84,-.037)
    rig.hands.R.toward('wave',.9*amount,{roll:.3,lead:-1})
    const follow=beat(1.68,2.05,2.69,3.72)
    weightHand(rig,'R',local(-.214,.2+.029*sin(4*t),.274),palm,follow*.69,.85,-.051)
  }
  function rest(a,p,time){
    const {age,state}=objects.lastLight(time)
    const reaction=phase(age,0,.37)*(1-phase(age,.64,1.88))
    if(!reaction)return
    a.close=Math.max(a.close,.88*reaction)
    a.pitch+=(state?.038:-.012)*reaction
    a.roll+=.026*reaction
    a.parted+=.23*reaction
    a.twitch+=.093*reaction
  }
  return {body,hands,rest}
}
