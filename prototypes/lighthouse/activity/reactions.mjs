// 眼神由表情层控制。肩先朝向要看的物体，随后抬手；中途换目标时从当前触点收回。
// 右手掌朝向灯和球，挂画只用手比画远山轮廓；较高的床头灯没有虚构碰触。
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
    const {t,beat}=flow(g,time)
    const forward=v(sin(p.yaw),0,cos(p.yaw)),side=v(cos(p.yaw),0,-sin(p.yaw))
    const orb=g.variant==='orb',lamp=g.variant==='starLight'
    const lift=beat(.1,.97,1.39,2.53)
    const wonder=beat(1.31,2.12,2.73,3.81)
    if(orb||lamp){
      const lean=beat(.12,1.019,1.51,2.11)
      const recoil=beat(1.38,1.84,2.04,2.8)
      p.p.addScaledVector(forward,(orb?.061:.029)*lean-.019*recoil)
      p.p.addScaledVector(side,-.024*lift)
      p.p.y-=(orb?.055:.02)*lean+.026*recoil
      a.bow+=.514*lift
      a.tilt+=(orb?.174:.078)*lean-.052*recoil
      a.chestRoll=(a.chestRoll??0)+.048*lift
      a.leftArm=.78*lift
      a.yaw-=.075*lift
      a.roll+=orb?.041*lift:-.18*wonder
      a.pitch+=orb?.065*lean-.078*recoil:-.124*recoil
      if(orb){
        a.eyes+=3.2*sin(6.6*t)*wonder
        a.twitch+=.066*wonder
        a.round+=.56*recoil
      }else{
        a.close=Math.max(a.close,.96*beat(1.14,1.38,1.68,2.13))
        a.yaw-=.445*wonder
        a.delight+=.57*wonder
      }
    }else if(g.variant==='artwork'){
      const trace=beat(.34,.96,2.56,3.34)
      a.yaw+=.32*trace*sin((t-1.22)*3.5)
      a.roll-=.245*beat(.64,1.39,2.02,3.12)
      p.p.addScaledVector(side,.037*trace)
      a.eyes+=2.1*trace*sin((t-1.12)*3.5)
      a.shoulders+=.15*trace
    }else if(g.variant==='bedLight'){
      const shade=beat(.16,.45,.82,1.7)
      a.close+=.91*shade
      a.pitch+=.153*shade
      a.roll-=.134*shade
      a.yawn=.58*beat(1.77,2.35,2.68,3.6)
      a.sleeve=.7*wonder
    }
    limitHeight(p.p,p.L,p.R,p.yaw+p.twist,p.sway,p.active)
  }
  function hands(rig,a,p,g,time,point){
    if(!point)return
    const {t,beat}=flow(g,time)
    const orb=g.variant==='orb',lamp=g.variant==='starLight'
    const local=(x,y,z)=>v(x,y,z).applyQuaternion(rig.root.quaternion).add(p.p)
    if(orb||lamp){
      const amount=beat(.245,.958,1.47,2.32)
      const contact=orb?beat(.82,1.176,1.21,1.56):beat(.832,1.067,1.339,1.63)
      const reach=local(-.199,.184,.277)
      const front=v(sin(p.yaw),0,cos(p.yaw))
      const hand=point.clone().addScaledVector(front,orb?-.21685:-.113)
      hand.y+=orb?.014:.04425-.009*beat(1.081,1.172,1.219,1.336)
      reach.lerp(hand,contact)
      reach.y+=.044*sin(amount*PI)
      const palm=rotate(-.057+.123*amount,.061,.076-.142*contact).multiply(flatHand('R',0))
      weightHand(rig,'R',reach,palm,amount,.84,-.037)
      rig.poseFingers(0,.92*amount,0,1-.85*amount)
      if(orb){
        const follow=beat(1.68,2.05,2.69,3.72)
        weightHand(rig,'R',local(-.214,.2+.029*sin(4*t),.274),palm,follow*.69,.85,-.051)
      }
    }else if(g.variant==='artwork'){
      const w=beat(.29,.9,2.48,3.49)
      const q=(t-1.22)*3.5
      const palm=rotate(-.604,.758,-.503+.194*sin(q))
      weightHand(rig,'R',local(-.231+.062*sin(q),.266+.029*cos(q),.295),palm,.964*w,.68,-.071)
      rig.poseFingers(0,.5*w,0,1-.7*w)
    }else if(g.variant==='bedLight'){
      const shade=beat(.13,.57,.85,1.89)
      const palm=rotate(-.41,1.29,-.282)
      weightHand(rig,'R',local(-.244,.308,.247),palm,shade,.73,-.057)
      rig.poseFingers(0,.584*shade,0,1-.69*shade)
    }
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
