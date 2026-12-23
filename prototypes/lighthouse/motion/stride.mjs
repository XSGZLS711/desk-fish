// 一只脚的完整一步：身子越过它时脚跟先抬，蹬离、收腿、前摆，脚跟先着地再放平。
// 由站姿蒙皮逐点测得鞋跟和前掌的包络，不把踝骨当作鞋底。支撑时锁住接触点，离地后方可转向。
import {phase,left,swing} from '@desk/room3d/actor/steps.mjs'
import {Vector3} from 'three'
const {sin,cos,abs,PI,max,min}=Math
const ahead=yaw=>new Vector3(sin(yaw),0,cos(yaw))
const blend=(a,b,t)=>a+(b-a)*t
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
const groundPoint=(heel,side)=>heel?[side>0?.04577:.04667,side>0?.07974:.07954]:[side>0?.11512:.11468,.088]
// 过几个定点的平滑曲线，每个定点处变化率为零，不会冲过头。
const through=(keys,u)=>{
 let i=1
 while(i<keys.length-1&&u>keys[i][0])i++
 const [a,x]=keys[i-1],[b,y]=keys[i]
 return blend(x,y,phase(u,a,b))
}
// 鞋子绕鞋尖或鞋跟转过 pitch 时，踝心相对平放位置前移和升高多少。
function pivot(pitch,side){
 const [z,h]=groundPoint(pitch<0,side)
 const angle=pitch<0?-1:1
 const roll=h*sin(pitch)+angle*z*(1-cos(pitch))
 // 后跟抬得很高时，先着地的依次是鞋尖的圆边和鞋头。
 const high=pitch<0?max(.088*cos(pitch)+.111*sin(pitch),h*cos(pitch)-z*sin(pitch))
   :max(...[[z,h],[.1197,.0845],[.1265,.0632]].map(([z,h])=>h*cos(pitch)+z*sin(pitch)))
 return {roll,high:high-.088}
}
function tilt(shoe,pitch,side,lift=0){
 const {roll,high}=pivot(pitch,side)
 const position=shoe.position.clone().addScaledVector(ahead(shoe.yaw),roll)
 position.y+=high+lift
 return {...shoe,position,pitch}
}
// 横挪、收脚和原地转身没有前摆，仍以整个前掌支撑，避免两脚尖互绊。
export function reach(a,b){
 const turn=abs(b.yaw-a.yaw)
 const advance=b.position.clone().sub(a.position).dot(ahead(a.yaw))
 return {stride:phase(advance,.07,.62),room:turn>1.17?0:(1-phase(turn,.58,1.17))*phase(advance,.044,.16)}
}
const push=(mood,run)=>blend(.47+.06*(mood.happy??0)+.05*(mood.hurry??0)-.20*(mood.sleepy??0),.60,run)
const strike=(mood,run)=>blend(.31+.04*(mood.hurry??0)+.03*(mood.happy??0)-.15*(mood.sleepy??0),.12,run)

// 支撑脚：刚落地时从脚跟滚到放平，身子越过去以后脚跟抬起。小跑时抬着脚跟离地，小腿向后收。
export function support(shoe,u,side,{landed=0,heel=0,loft=0},mood={}){
 const down=landed*strike(mood,loft)*(1-phase(u,0,.23))
 const run=loft
 const up=heel*through([[blend(.40,.14,run),0],[blend(1,.62,run),push(mood,run)],[1.0001,blend(push(mood,0),1.19,run)]],u)
 const pitch=up-down
 return tilt(shoe,pitch,side,.088*loft*phase(u,.60,1))
}

// 摆动脚：从支撑末尾的样子接着走，脚跟着地前收住。
export function rollStep(a,b,u,side,mood={},{heel=0,loft=0,land=1,run=0}={}){
 const {stride,room}=reach(a,b)
 const start=heel*blend(push(mood,0),1.19,loft)
 const from=.088*loft
 const flat=1-phase(u,0,.34)
 if(!room){
   const old=swing(a,b,u,side)
   if(!start&&!from)return old
   // 脚跟已经抬起来了才改成横挪，先接着原样离地，再转成平放。
   const k=pivot(start*flat,side)
   old.position.addScaledVector(ahead(old.yaw),k.roll)
   old.position.y+=k.high+from*flat
   old.pitch+=start*flat
   return old
 }
 const {happy=0,hurry=0,sleepy=0}=mood
 const peak=max(start,blend((.46+.58*stride+.10*happy-.24*sleepy)*blend(.62,1,room),1.22,run))
 const heelDown=land*room*strike(mood,run)
 const pitch=through([[0,start],[blend(.40,.10,run),peak],[blend(.80,.60,run),0],[blend(.97,.86,run),-heelDown],[1.0001,-heelDown]],u)
 const s=phase(u,blend(.15,0,max(run,loft)),blend(1,.90,run))
 const yaw=blend(a.yaw,b.yaw,s)
 const arch=sin(PI*phase(u,blend(.14,-.30,loft),1))
 const clearance=(.021+.013*stride+.013*happy-.006*sleepy+.004*hurry)*blend(1,1.7,run)*arch
 const base={position:a.position.clone().lerp(b.position,s),yaw}
 const step=tilt(base,pitch,side,clearance+from*(1-phase(u,0,.62)))
 step.position.addScaledVector(left(yaw),side*.012*phase(arch,.04,.93))
 const edge=max(a.edge??0,b.edge??0,abs(a.position.y-b.position.y))
 if(edge>.001)step.position.y+=(edge+.0012)*pulse(u,.10,.24,.90,1)
 if(room===1)return {position:step.position,yaw,pitch}
 const old=swing(a,b,u,side)
 const k=pivot(start*flat,side)
 old.position.addScaledVector(ahead(old.yaw),k.roll)
 old.position.y+=k.high+from*flat
 old.position.lerp(step.position,room)
 if(edge>.001)old.position.y+=edge*.72*(1-room)*pulse(u,0,.12,.84,1)
 return {position:old.position,yaw:blend(old.yaw,yaw,room),pitch:blend(old.pitch+start*flat,pitch,room)}
}
