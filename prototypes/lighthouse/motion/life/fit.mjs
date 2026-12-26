// 粗细胫骨长度都取自母版。小腿抬到坐垫上时膝盖朝上，避免脚接近水平时反折。
import * as T from 'three'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {V} from './rest.mjs'
const world=o=>o.getWorldPosition(V())
// 腿伸到最直的那一下，差几毫米膝盖就会弹高一厘米多。快伸直时先留一点点弯，膝盖就慢慢地起来、慢慢地放平。这里一格是二十厘米。
const GIVE=.01
export function limbAngles(rig){
 const legs=[]
 for(const side of ['L','R']){
   const a=rig.bones['Thigh'+side],b=rig.bones['Shin'+side],c=rig.bones['Foot'+side]
   const u=world(b).sub(world(a)),v=world(c).sub(world(b))
   const upper=u.length(),lower=v.length()
   u.normalize();v.normalize()
   legs.push((s,k)=>{
     const goal=s[side],delta=goal.yaw-s.yaw
     const axis=rig.root.worldToLocal(goal.position.clone()).sub(rig.root.worldToLocal(world(a)))
     const full=upper+lower,d=Math.max(.05,full-GIVE*Math.log1p(Math.exp((full-axis.length())/GIVE)))
     axis.normalize()
     const split=(d*d+upper*upper-lower*lower)/(2*d)
     const radius=Math.sqrt(Math.max(0,upper*upper-split*split)),sign=side==='L'?1:-1
     const pole=V(.08*sign,0,1).applyQuaternion(rotate(0,.42*delta,0)).lerp(V(.092*sign,1,.21),k)
     pole.addScaledVector(axis,-pole.dot(axis)).normalize()
     const thigh=axis.clone().multiplyScalar(split).addScaledVector(pole,radius)
     const shin=axis.multiplyScalar(d).sub(thigh)
     rig.orient('Thigh'+side,new T.Quaternion().setFromUnitVectors(u,thigh.normalize()))
     rig.orient('Shin'+side,new T.Quaternion().setFromUnitVectors(v,shin.normalize()))
     rig.orient('Foot'+side,rotate(goal.pitch,delta,0))
   })
 }
 return s=>{const k=phase(s.at,2.78,3.71);if(k)for(const pose of legs)pose(s,k)}
}
// 保证活动接触前后使用同一条手臂。探书时肘自然垂下，手掌按书页角度旋转，手腕不折进袖口。
export function weightHand(rig,side,target,palm,amount,support=.83,elbow=-.02){
 if(!amount)return
 const wrist=rig.root.worldToLocal(target.clone())
 const bones=['UpperArm','Forearm','Hand'].map(k=>rig.bones[k+side])
 const saved=amount===1?null:bones.map(b=>b.quaternion.clone())
 rig.poseHand(side,wrist,palm,1,0,{weight:support,y:wrist.y+elbow/.2})
 if(saved)bones.forEach((bone,i)=>bone.quaternion.slerp(saved[i],1-amount))
}
