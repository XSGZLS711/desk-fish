// 弧顶绒鲸。先用一只手扶膝，另一只手翻掌越过鲸背，再顺着表面来回抚摸。
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {phase,limitHeight} from '@desk/room3d/actor/steps.mjs'
import {flatHand} from '@desk/desktop3d/desk-hands.mjs'
import {V,pulse,local} from './rest.mjs'
import {backAt} from '../../art/plush.mjs'
import {weightHand} from './fit.mjs'
const {sin,cos,PI}=Math
export function fond(a,pose,t,w,release){
  // 前臂先卸力，指腹脱离绒面才向身体收回。只在手确实接近绒面时延后起身。
  const over=pulse(t,1.415,1.785,3.915,4.34)
  const keep=w+over*(1-phase(release,.089,.42)-w)
  const feel=keep*pulse(t,.29,1.68,4.28,5.34)
  const crouch=keep*pulse(t,.29,1.41,4.17,5.26)
  const reach=keep*pulse(t,.52,1.51,4.18,5.09)
  const settleOff=over*phase(release,.049,.094)
  const free=over*phase(release,0,0.079)
  const retract=over*phase(release,0.075,0.269)
  const look=w*pulse(t,.02,.67,4.73,5.69)
  const alert=w*pulse(t,2.07,2.6,2.83,3.34)
  const tap1=pulse(t,1.788,2.011,2.19,2.71)
  const tap2=pulse(t,2.76,3.09,3.54,3.91)
  const sweep=phase(t,1.85,2.43)-phase(t,3.04,3.81)
  const pet=(tap1+tap2)*(1-phase(release,0,0.079))
  const settle=over*(1-phase(release,0.06,0.191))
  const push=pet
  const lean=0.083*crouch
  pose.yaw+=.098*feel
  pose.p.x+=lean*sin(pose.yaw)
  pose.p.z+=lean*cos(pose.yaw)
  pose.p.y-=.083*crouch+.007*pet
  limitHeight(pose.p,pose.L,pose.R,pose.yaw,0,0)
  a.tilt+=.432*crouch
  a.shoulders+=.182*feel
  a.chestRoll=-.197*crouch
  a.yaw-=.307*look-.21*alert
  a.pitch+=.39*look-.11*alert+.037*pet
  a.roll-=.078*look+.058*alert
  a.down+=.56*look
  a.intent+=.23*feel
  a.twitch+=.101*pet
  a.notice+=.37*look+.41*alert
  a.smile+=.45*look+.33*pet
  a.sweep=.45*reach
  a.parted=.314*alert
  a.close=Math.max(a.close,.97*pulse(t,3.41,3.64,3.86,4.27)*w)
  a.fish={settleOff,free,retract,sweep,push,pet,settle,crouch,reach,feel}
}
export function petArms(rig,a,p,layout){
  const {settleOff,free,retract,sweep:f,push,pet,settle,crouch,reach}=a.fish
  const top=V(...layout.contact.plush.top)
  const Q=rotate(0,-p.yaw,0)
  const h=sin(PI*reach)
  const to=top.clone().add(V(-.085+.023*f,.097-(.094-.003*f)*settle-layout.contact.plush.press*pet+.013*h,.024-.038*f+.089*h))
  to.x-=0.11*retract
  to.y+=0.012*free+0.002*retract
  const palm=Q.multiply(rotate(.104-.266*f,0,.089-.16*f)).multiply(rotate(-.218,1.796,-.058+.104*f)).multiply(flatHand('R',.128))
  weightHand(rig,'R',to,palm,reach,.94,-.021)
  const knee=rig.bones.ShinL.getWorldPosition(V())
  const rest=local(knee,p.yaw,.164,.136,.118)
  weightHand(rig,'L',rest,rotate(1.14,-.091,-.131).multiply(flatHand('L',.26)),crouch,.16,.034)
  rig.poseFingers(1,0,0,1-.99*reach)
  // 拇指微微向外让开，四指沿鲸背依序搭下。
  const fit=(finger,rx,rz)=>{
    const b=rig.bones[finger+'01R']
    const q=b.parent.getWorldQuaternion(rotate(0,0,0))
    const change=rotate(rx*reach,0,rz*reach)
    b.quaternion.premultiply(q.clone().invert().multiply(change).multiply(q))
  }
  fit('Thumb',.34,.29)
  fit('Index',0,-.135-.031*f)
  fit('Middle',0,-.176-.017*f)
  fit('Ring',0,-.101)
  fit('Little',0,-.249)
  if(!reach)return
  if(settle>.4&&reach>.99&&settleOff<1){
    // H3.5 原版蒙皮上，按掌根和五个指腹的落点拟合弧顶的局部凹陷。
    // 把接触量反馈给整条手臂，不在最终顶点上单独钉死手指。
    const sites=rig.pads??=[
      [rig.root.getObjectByName('30__右臂和手'),[22,24,26,29,31,1057,2816,2821,826,827,890,992,993,2486,2549,2796,2818,2819]],
      [rig.root.getObjectByName('38__右指末节'),[118,589,599,716,718,743,745]]
    ]
    // 绑定逆矩阵要与这一帧身体一致。只刷新普通父子矩阵会让指腹多走一帧。
    const q=V()
    for(let i=0;i<3;i++){
      rig.bones.UpperArmR.updateWorldMatrix(true,true)
      let gap=Infinity
      for(const [o,indices] of sites){
        o.updateMatrixWorld(true)
        for(const j of indices){
          o.getVertexPosition(j,q).applyMatrix4(o.matrixWorld)
          const height=backAt(q,layout,push)
          if(height!=null)gap=Math.min(gap,q.y-height)
        }
      }
      const correction=.00055+0.0049*free+(1-settle)*.096-gap
      if(!Number.isFinite(correction)||Math.abs(correction)<.0002)break
      to.y+=(1-settleOff)*Math.min(1,phase(settle,.4,.978))*Math.max(-.013,Math.min(.013,correction))
      weightHand(rig,'R',to,palm,1,.94,-.021)
    }
  }
  // 阴影中心跟着五处真实指腹移动。松手时继续返回指腹高度供软影自行淡出。
  const pads=rig.touchPads??=[
    [rig.root.getObjectByName('30__右臂和手'),[26,1057,2796,2816]],
    [rig.root.getObjectByName('38__右指末节'),[589,718]]]
  rig.bones.UpperArmR.updateWorldMatrix(true,true)
  const center=V(),mark=V()
  for(const [o,indices] of pads){
    o.updateMatrixWorld(true)
    for(const i of indices)center.add(o.getVertexPosition(i,mark).applyMatrix4(o.matrixWorld))
  }
  return center.multiplyScalar(1/6)
}
