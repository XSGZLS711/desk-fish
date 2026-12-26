// 腰后的飘带和裙侧是软的，胳膊垂下来或往后摆时被轻轻压向身子，手一离开就回到原来的样子。
// 坐下、躺下时手不在这里，保持原形，和坐垫的接触不受影响。侧着睡时一边压在身子底下，一边压在被子底下，两边都扁着。
import {Float32BufferAttribute,Quaternion,Vector3} from 'three'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
const {sin,cos}=Math
// 飘带绕腰侧的结往下垂，离结越远转得越多。撑得最宽的结环也被压扁一些，一起往身后让。
function drape(mesh,side){
 const g=mesh.geometry,p=g.attributes.position,delta=new Float32Array(3*p.count),flat=new Float32Array(3*p.count)
 for(let i=0;i<p.count;i++){
   const x=p.getX(i)*side-.42,y=p.getY(i)+.60
   const far=phase(Math.hypot(x,y),.12,.95),turn=-.30*far
   let across=x*cos(turn)-y*sin(turn)+.42
   const wide=phase(across,.62,1)
   across-=.55*Math.max(0,across-.70)
   delta[3*i]=(across-.42-x)*side
   delta[3*i+1]=x*sin(turn)+y*cos(turn)-y
   delta[3*i+2]=-.07*far-.09*wide
   // 从腰侧往外支着的全收回来，只留一点厚。
   flat[3*i]=-.80*Math.max(0,p.getX(i)*side-.44)*side
 }
 g.morphTargetsRelative=true
 const targets=g.morphAttributes.position??=[]
 const index=targets.length
 targets.push(new Float32BufferAttribute(delta,3),new Float32BufferAttribute(flat,3))
 mesh.updateMorphTargets()
 return (amount,pressed)=>{mesh.morphTargetInfluences[index]=amount;mesh.morphTargetInfluences[index+1]=pressed}
}
export function yielding(rig){
 const {root,bones}=rig,place=b=>root.worldToLocal(b.getWorldPosition(new Vector3()))
 const sides=[['L','08__左侧腰结',1],['R','26__右侧腰结',-1]].map(([side,name,n])=>({side,n,set:drape(root.getObjectByName(name),n)}))
 return pose=>{
   const free=1-phase(pose.sit??0,0,.45),pressed=phase(pose.spin??0,.25,1.05)
   for(const {side,n,set} of sides){
     // 腕点相对髋的位置，换算成米。手垂在胯旁或身后时才压得到，抬起来或伸到身前就松开。
     const wrist=place(bones['Hand'+side]).sub(place(bones.Hips)).multiplyScalar(root.scale.x)
     const low=free*(1-phase(wrist.y,.09,.17))
     set(low*(1-phase(wrist.z,.045,.125)),pressed)
     const skirt=bones['Skirt'+side],frame=skirt.parent.getWorldQuaternion(new Quaternion()).invert().multiply(root.quaternion)
     const press=low*phase(wrist.z,-.075,.0)*(1-phase(wrist.z,.075,.15))
     skirt.quaternion.premultiply(frame.clone().multiply(rotate(0,0,-.17*n*press)).multiply(frame.invert()))
     skirt.updateMatrixWorld(true)
   }
 }
}
