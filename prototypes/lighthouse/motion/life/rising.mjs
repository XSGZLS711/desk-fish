// 离座不用进场的落脚次序。秒表从双脚站稳的共同接点往前量，手、脚和髋各有自己的支点。
// 中途叫停时从当时所在相位连续接管，已经落在地板上的那只脚不重新抬起。
import {phase} from '@desk/room3d/actor/steps.mjs'
import {Vector3} from 'three'
const {sin,cos,PI}=Math
const mix=(a,b,t)=>a+(b-a)*t
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))
const V=(...p)=>new Vector3(...p)
// 床尾堆着被子，脚踝往那头最远到这里，脚尖正好在被子前头。快到的时候慢慢停住。单位米。
const SHORT=.385,NEAR=.03
const past=d=>d>NEAR?d:d<-NEAR?0:(d+NEAR)**2/(4*NEAR)
export function standFrom(s,site,t,start,edge,level,w){
 const desk=site==='desk',bed=site==='bed'
 const duration=desk?1.21:1.12
 const k=(t-start)/duration
 if(k<=0||k>=1||!w)return
 // 髋移到前脚上方才伸膝，手先撑住，胯离开后肩膀和头再各自跟上。
 const push=phase(k,.07,.72)
 const nose=phase(k,.04,.66)*(1-phase(k,.70,.982))
 const compress=pulse(k,.63,.81,.85,1)
 const u=.55*phase(k,.09,.76)+.45*phase(k,.36,.94)
 const rise=bed?.024:.048
 const next=V(mix(s.base.x,edge.x,u),mix(s.base.y,level,push),mix(s.base.z,edge.z,u))
 const front=V(sin(s.yaw),0,cos(s.yaw))
 next.addScaledVector(front,rise*nose)
 next.y-=.007*compress+.004*pulse(k,0,.056,.09,.18)
 next.addScaledVector(V(cos(s.yaw),0,-sin(s.yaw)),(desk?-.014:bed?.014:-.019)*pulse(k,.02,.31,.53,.92))
 s.p.lerp(next,w)
 s.sit=mix(s.sit,.66*push+.34*phase(k,.42,.84),w)
 s.bow=mix(s.bow,1.28*nose,w)
 s.pushOff=w*nose
 s.press=w*compress
}
// 下床时以右手为支撑，先屈着膝，脚从堆着的被子底下收回来，两条腿再并着转出床沿、一起放下，踩稳了才把上身送向两脚中间。
// 一条先放一条后放，两个膝盖一高一低，裙子前面会从腿中间撕开一道口子。
// 离窗则先侧探、收膝，两脚依次绕开搭毯落地，左手一直撑在身后。
export function turnOut(s,t,bed,w){
 if(!w)return
 const start=bed?3.48:3.51,end=bed?5.93:5.91
 const time=end-t
 // 坐在床沿、窗沿的那一头也慢慢接上，两边算的髋差着几毫米。
 const blend=w*phase(time,0,.52)*phase(t,start,start+.25)
 if(t<=start||time<=0)return
 const drift=bed?time:time*.97
 const swivel=phase(drift,.09,1.72)
 const lean=pulse(drift,.06,.5,1.43,2.08)
 // 弧窗前缘向身前探出。双膝越过包边再放低脚，落脚后不再移动骨盆越过支撑面。
 const advance=bed?.47*phase(drift,.08,.94)+.53*phase(drift,.99,2.13)
   :.46*phase(drift,.08,.84)+.54*phase(drift,.77,1.67)
 const lift=pulse(drift,.09,.47,.57,.96)+.79*pulse(drift,1.05,1.39,1.47,1.91)
 const x=bed?1.893-.394*advance:-.645+.043*lean
 const z=bed?.134-.016*advance+.036*lean:-2.075+.442*advance
 const yaw=bed?-PI/2*swivel:1.08*(1-swivel)
 const level=bed?.394:.272
 s.p.lerp(V(x,level+.016*lift,z),blend)
 s.yaw=mix(s.yaw,yaw,blend)
 s.exitLean=lean*blend
 s.exitTwist=sin(PI*swivel)*blend
 for(const [side,n] of [['L',1],['R',-1]]){
   const grounded=s.plants[side],shoe=s[side]
   const front=n===1
   // 右腿靠着床沿，早一点点。
   const late=front?.06:0
   const fall=bed?phase(drift,.26+late,1.86+late):phase(drift,front?.13:.52,front?1.97:2.23)
   const reach=bed?phase(drift,.28+late,1.50+late):phase(drift,front?.15:.54,front?1.43:1.7)
   const drop=bed?phase(drift,1.05+late,1.87+late):phase(drift,front?1.14:1.42,front?1.97:2.23)
   const take=sin(PI*fall)
   const fend=grounded.position
   // 膝盖跟随髋的转向绕外侧画弧，保持两腿左右顺序。靠外的脚先收膝再向地板伸出。
   const stride=mix(bed?.372:.377,bed?.251:.277,reach)
   const lat=n*(.069+.039*take),forward=stride-(front?.038:.021)*take
   const v=V(x+lat*cos(yaw)+forward*sin(yaw),0,z-lat*sin(yaw)+forward*cos(yaw))
   v.lerp(fend,bed?phase(drift,1.34+late,1.87+late):phase(drift,front?1.33:1.55,front?1.97:2.23))
   v.y=mix(bed?.424:.274-(front?.0055:.0114),fend.y,drop)+(bed?.035:.069)*take
   {
     // 大腿连小腿一起绕出床沿。脚跟越过软垫后才屈膝，避免拖脚时膝盖折向胸口。在床上转的时候脚收得近，转过被子才伸出去。
     const arc=phase(drift,0,.35)*(1-phase(drop,.22,.87))
     const reach=bed?mix(.306-.011*n,.388,phase(drift,.83+2*late,1.28+2*late))-.043*phase(drop,0,.61):.384-.024*phase(drop,0,.61)
     const extension=V(x+lat*cos(yaw)+reach*sin(yaw),(bed?.416:.285)+.007*take,z-lat*sin(yaw)+reach*cos(yaw))
     extension.y=mix(extension.y,fend.y,drop)
     v.lerp(extension,arc)
   }
   if(bed)v.z-=past(v.z-SHORT)
   const angle=mix(bed?.086*n:1.08+.094*n,grounded.yaw,swivel)
   const point=mix(bed?-.71+.105*n:front?-.397:-.18,grounded.pitch,fall)-.12*take
   shoe.position.lerp(v,blend)
   shoe.yaw=mix(shoe.yaw,angle,blend)
   shoe.pitch=mix(shoe.pitch,point,blend)
 }
}
