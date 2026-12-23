// 走跑、减速与停稳时，后发跟着身体的惯性走。走路时随每一步左右荡、上下颠，小跑时整把往后扬，停下后自己晃两下再停。
import {Quaternion} from 'three'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {spring} from './sway.mjs'
const turns=new WeakMap()
const {sin,cos,abs}=Math
export function strideHair(rig,pose,time){
 let k=turns.get(rig)
 const speed=pose.run??0,walk=(pose.active??0)*(1-speed)
 if(!k){
   if(!speed&&!walk)return
   k={root:spring(17,.59),end:spring(12.4,.43),curl:spring(14,.48),
     air:spring(7,.8),swing:spring(9.5,.34),tail:spring(8.6,.36),bob:spring(17,.42),tip:spring(14,.40),time:time-1/60}
   turns.set(rig,k)
 }
 const dt=time-k.time
 if(dt<0||dt>.24){turns.delete(rig);return}
 k.time=time
 const c=pose.cycle??0
 const mid=k.root(dt,speed),end=k.end(dt,speed),curl=k.curl(dt,speed)
 // 头往哪边移，头发就慢半拍跟过去。身子一沉一起，发尾跟着颠。
 const air=k.air(dt,walk),swing=k.swing(dt,-(pose.sway??0)*(1-speed)),tail=k.tail(dt,swing)
 const bob=k.bob(dt,walk*sin(2*c-.6)),tip=k.tip(dt,bob)
 if(!speed&&!walk&&[mid,end,curl,air,swing,tail,bob,tip].every(v=>abs(v)<.0002))return
 const {root,bones}=rig
 const tilt=(name,x,y,z)=>{
   const b=bones[name],q=b.parent.getWorldQuaternion(new Quaternion()).invert().multiply(root.quaternion)
   b.quaternion.premultiply(q.clone().multiply(rotate(x,y,z)).multiply(q.invert()))
 }
 tilt('Hair',.146*mid+.037*speed*sin(2*c-1)+.045*air+.022*bob,.026*mid*sin(c),.026*speed*cos(c)+.040*swing)
 tilt('HairEnd',.183*end+.084*speed*sin(2*c-2.5)+.075*air+.040*tip,.076*end*sin(c-1.3),.068*speed*cos(c-1.84)+.052*tail)
 for(const sign of [1,-1]){
   tilt(sign>0?'CurlL':'CurlR',.209*curl+.072*speed*sin(2*c-1.6+.36*sign)+.06*air+.035*tip,
     .026*sign*curl,.075*sign*curl+.038*speed*cos(c-1.12)+.045*tail+.03*sign*tip)
 }
}
