// 奔跑、减速与停稳时，后发跟随身体水平惯性与落地节拍。普通走路沿用原轨迹。
import {Quaternion} from 'three'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {spring} from './sway.mjs'
const turns=new WeakMap()
const {sin,cos,abs}=Math
export function sprintHair(rig,pose,time){
 let k=turns.get(rig)
 const speed=pose.run??0
 if(!k){
   if(!speed)return
   k={root:spring(17,.59),end:spring(12.4,.43),curl:spring(14,.48),time:time-1/60}
   turns.set(rig,k)
 }
 const dt=time-k.time
 if(dt<0||dt>.24){turns.delete(rig);return}
 k.time=time
 const c=pose.cycle??0
 const mid=k.root(dt,speed),end=k.end(dt,speed),curl=k.curl(dt,speed)
 if(!speed&&abs(mid)+abs(end)+abs(curl)<.0002)return
 const {root,bones}=rig
 const tilt=(name,x,y,z)=>{
   const b=bones[name],q=b.parent.getWorldQuaternion(new Quaternion()).invert().multiply(root.quaternion)
   b.quaternion.premultiply(q.clone().multiply(rotate(x,y,z)).multiply(q.invert()))
 }
 tilt('Hair',.146*mid+.037*speed*sin(2*c-1),.026*mid*sin(c),.026*speed*cos(c))
 tilt('HairEnd',.183*end+.084*speed*sin(2*c-2.5),.076*end*sin(c-1.3),.068*speed*cos(c-1.84))
 for(const sign of [1,-1]){
   tilt(sign>0?'CurlL':'CurlR',.209*curl+.072*speed*sin(2*c-1.6+.36*sign),
     .026*sign*curl,.075*sign*curl+.038*speed*cos(c-1.12))
 }
}
