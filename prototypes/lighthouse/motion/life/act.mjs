// 照真人演一段。takes.mjs 里每个量都是「比站直时多了多少」，这里加到她的身子、头和一只胳膊上，胳膊离肩膀的远近也照真人。
// 屋里的东西和真人面前的不在同一个地方，碰到东西的那几下由各个动作自己把手挪准，见 postcard.mjs、pull.mjs 和 press.mjs。
import {Quaternion,Vector3} from 'three'
import {reader} from '@desk/desktop3d/curves.mjs'
import {grips} from '@desk/hands/grips.mjs'
import {aim} from '@desk/hands/rig.mjs'
import {left,limitHeight,phase} from '@desk/room3d/actor/steps.mjs'
import {neutral,takes} from './takes.mjs'
const V=(...a)=>new Vector3(...a),Q=(...a)=>new Quaternion(...a)
const {sin,cos,atan2,min,max,sqrt}=Math
const unit=.2
export const {enact}=reader(takes)

// 两脚不动，重心、胯、腰背和头照真人动。
export function embody(a,pose,act,k=1){
  const get=name=>k*(act[name]??0),{p,yaw}=pose,shift=get('shift')
  p.addScaledVector(left(yaw),unit*shift)
  p.x+=unit*get('push')*sin(yaw)
  p.z+=unit*get('push')*cos(yaw)
  p.y-=unit*get('squat')
  pose.twist+=get('hipY')
  limitHeight(p,pose.L,pose.R,yaw+pose.twist,pose.sway,0)
  a.hipTilt=(a.hipTilt??0)+get('hipX')
  // 重心移到哪条腿上，那一侧的胯抬高一点，上身往回找平。
  a.hipRoll=(a.hipRoll??0)+get('hipZ')+.62*shift
  a.tilt+=get('lean')
  a.shoulders+=get('twist')
  a.chestRoll=(a.chestRoll??0)+get('bend')-.3*shift
  a.pitch+=get('tiltX')
  a.yaw+=get('tiltY')
  a.roll+=get('tiltZ')
}

// 她一转头，背后的长发就甩到另一边。那一边垂着的手往前让开几厘米，头发从手后面过去，不从手里穿。
// far 是两只手各让开多远，按人物单位量。叫停时她转回来得急，头发甩得高，两只手再各多让 more 这么远。
export function makeWay(a,far,{way,hasty},more){
  a.front=Object.fromEntries(['L','R'].map(side=>[side,(far[side]??0)*way+(more[side]??0)*hasty]))
}

// 胳膊挂在肩上，跟着胸口左右转，不跟着前后左右歪。
const axes=['X','Y','Z'],home=side=>aim(side,grips.restR.fingers,grips.restR.palm)
export function armOf(act,side){
  const n=side==='L'?1:-1
  const from=part=>V(...axes.map((axis,i)=>(i?1:n)*(neutral[part][i]+(act[part+side+axis]??0))))
  const turn=V(...axes.map((axis,i)=>(i?n:1)*(act['palm'+side+axis]??0))),angle=turn.length()
  return {at:from('wrist'),pole:from('elbow'),turn:Q().setFromAxisAngle(angle?turn.divideScalar(angle):turn,angle).multiply(home(side))}
}
// 从肩膀量的位置和朝向，换到她整个人的坐标里。
export function shoulderOf(rig,pose,side){
  const about=Q(0,pose.chest.y,0,pose.chest.w).normalize(),joint=rig.root.worldToLocal(rig.bones['UpperArm'+side].getWorldPosition(V()))
  return {
    joint,
    out:({at,turn})=>({at:at.clone().applyQuaternion(about).add(joint),turn:about.clone().multiply(turn)}),
    aim:pole=>pole.clone().applyQuaternion(about),
  }
}
// 手为了碰到东西挪了地方，肘还照真人那样张开：绕着「肩到腕」离正下方转开多少，一直和真人的一样。
const below=axis=>V(0,-1,0).addScaledVector(axis,axis.y).normalize()
export function elbow({at,pole},reach){
  const a=at.clone().normalize(),b=reach.clone().normalize(),down=below(a),low=below(b)
  const open=atan2(pole.dot(down.clone().cross(a)),pole.dot(down)),side=low.clone().cross(b)
  return low.multiplyScalar(cos(open)).addScaledVector(side,sin(open))
}
// 手挪了地方，手掌跟着小臂一起转，腕子折多少还和真人那一刻一样。arm 是真人的手此刻在哪、朝哪，pole 是肘朝哪，reach 是挪到了哪，都从肩膀量。
const lengths=rig=>rig.arm??=['UpperArmR','ForearmR','HandR'].map(name=>rig.bones[name].getWorldPosition(V())).reduce((sum,p,i,all)=>i?[...sum,p.distanceTo(all[i-1])/unit]:sum,[])
function forearm([upper,lower],at,pole){
  const d=min(at.length(),.999*(upper+lower)),out=at.clone().normalize(),k=(upper**2+d**2-lower**2)/(2*upper*d)
  const side=pole.clone().addScaledVector(out,-pole.dot(out)).normalize()
  return at.clone().addScaledVector(out,-upper*k).addScaledVector(side,-upper*sqrt(max(0,1-k*k))).normalize()
}
export const carry=(rig,{at,turn},pole,reach,bent)=>{
  const size=lengths(rig)
  return Q().setFromUnitVectors(forearm(size,at,pole),forearm(size,reach,bent)).multiply(turn)
}
const joints=['Index','Middle','Ring','Little']
/** 手指跟着真人弯，加在 relaxed 上。 */
export const curls=(act,side)=>Object.fromEntries(joints.map(name=>[name,[1,2].map(i=>act['curl'+side+name+i]??0)]))
