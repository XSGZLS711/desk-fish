// 站着弯腰去够桌上、床沿的东西。两脚不动，胯往前倒一点、膝盖微屈，腰背再往下折，眼睛一直看着要拿的那样。
import {phase,limitHeight} from '@desk/room3d/actor/steps.mjs'
const {sin,cos,atan2,hypot,min}=Math
const mix=(a,b,k)=>a+(b-a)*k
// 髋心到腰、腰到头根的高度，单位米。弯到底时按这两节估出眼睛在哪，低头的角度跟着东西走。
const waist=.119,neck=.262
// 身子往前一探，呆毛往后甩几成，不戳到脸前面的帘子和藤叶。
export const trailing=k=>({back:.6*k,aside:.3*k,roll:.6*k})
export function stoop(a,pose,spot,{bow,look}){
 const {drop,lean,hip,back}=spot.bow,{p,yaw}=pose
 const s=sin(yaw),c=cos(yaw)
 p.x+=lean*bow*s
 p.z+=lean*bow*c
 p.y-=drop*bow
 limitHeight(p,pose.L,pose.R,yaw,0,0)
 a.hipTilt=(a.hipTilt??0)+hip*bow
 // 胯往前倒多少，围裙下半截就往回垂多少。
 a.apron=hip*bow
 a.tilt=mix(a.tilt,back,bow)
 a.tuft=trailing(bow)
 gaze(a,pose,spot.at,look)
 a.roll*=1-.6*look
 a.notice+=.22*look*(1-bow)
 // 屈膝时大腿抬到身前，把裙摆往前顶一点。
 a.pointing=Math.max(a.pointing??0,.8*bow)
}
// 头转过去看屋里的一点。
export function gaze(a,{p,yaw},[x,y,z],look){
 if(!look)return
 const s=sin(yaw),c=cos(yaw),hip=a.hipTilt??0,dx=x-p.x,dz=z-p.z,ahead=dx*s+dz*c,side=dx*c-dz*s
 const eye=waist*sin(hip)+neck*sin(a.tilt),high=p.y+waist*cos(hip)+neck*cos(a.tilt)
 // 头只低一多半，剩下的靠垂下眼睛去看，脸不会埋进怀里，长发也不会整片甩到身前。
 const down=min(.62*atan2(high-y,Math.max(.04,ahead-eye)),.30+.6*a.tilt)
 a.pitch=mix(a.pitch,down,look)
 a.yaw=mix(a.yaw,atan2(side,hypot(ahead,high-y)),look)
 a.eyes*=1-look
 // 和眼睛差不多高的，不用垂下眼皮。
 a.down=mix(a.down,phase(high-y,0,.16),look)
}
