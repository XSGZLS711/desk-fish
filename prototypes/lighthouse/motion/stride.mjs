// 由站姿蒙皮逐点测得鞋跟和前掌的包络，不把踝骨当作鞋底。
// 先以脚尖为轴，再让脚跟接地。支撑时锁住接触点，抬脚后方可转向。
import {phase,left,swing} from '@desk/room3d/actor/steps.mjs'
import {Vector3} from 'three'
const {sin,cos,abs,PI,max,min}=Math
const ahead=yaw=>new Vector3(sin(yaw),0,cos(yaw))
const blend=(a,b,t)=>a+(b-a)*t
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
const groundPoint=(heel,side)=>heel?[side>0?.04577:.04667,side>0?.07974:.07954]:[side>0?.11512:.11468,.088]
export function rollStep(a,b,u,side,mood={},effort=1){
 if(u<=0||u>=1)return {...(u<=0?a:b),position:(u<=0?a:b).position.clone()}
 const delta=b.position.clone().sub(a.position)
 const advance=delta.dot(ahead(a.yaw)),stride=phase(advance,.046,.42)
 const turn=abs(b.yaw-a.yaw)
 // 横挪和极小角落继续以整个前掌支撑，避免原地转向时两脚尖互绊。
 if(advance<=.044||turn>1.17)return swing(a,b,u,side)
 const room=(1-phase(turn,.58,1.17))*phase(advance,.044,.124)
 const {happy=0,hurry=0,sleepy=0}=mood
 const lift=effort*room
 const toe=(.232+.223*stride+.054*happy-.048*sleepy)*pulse(u,0,.286,.304,.618)
 const heel=(.162+.113*stride+.025*hurry-.039*sleepy)*pulse(u,.465,.706,.782,1)
 const pitch=toe-heel
 // 蹬离后才平移，落跟前先收住。稍分摊中段的速度，避免缩短腾挪时间后甩脚。
 const s=phase(u,.186,.786),v=s+.46*s*(1-s)*(.5-s),yaw=blend(a.yaw,b.yaw,v)
 const p=a.position.clone().lerp(b.position,v)
 const [z,h]=groundPoint(pitch<0,side)
 const angle=pitch<0?-1:1
 const roll=h*sin(pitch)+angle*z*(1-cos(pitch))
 const high=pitch<0?max(.088*cos(pitch)+.111*sin(pitch),h*cos(pitch)-z*sin(pitch)):.088*cos(pitch)+z*sin(pitch)
 const arch=sin(PI*phase(u,.138,.833))
 const clearance=(.042+.015*stride+.014*happy-.011*sleepy)*arch
 p.addScaledVector(ahead(yaw),roll).addScaledVector(left(yaw),side*.015*phase(arch,.04,.93))
 p.y+=high-.088+clearance+.00012*pulse(u,.002,.121,.832,.995)
 const edge=max(a.edge??0,b.edge??0,abs(a.position.y-b.position.y))
 if(edge>.001)p.y+=(edge+.0012)*pulse(u,0,.069,.94,1)
 if(lift===1)return {position:p,yaw,pitch}
 const old=swing(a,b,u,side)
 old.position.lerp(p,lift)
 old.yaw=blend(old.yaw,yaw,lift)
 old.pitch=blend(old.pitch,pitch,lift)
 if(edge>.001)old.position.y+=edge*.72*(1-lift)*pulse(u,0,.12,.84,1)
 return old
}
