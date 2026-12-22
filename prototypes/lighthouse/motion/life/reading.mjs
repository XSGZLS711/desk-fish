// 读书臂姿按窗座角色与书脊两套坐标混合，再求肘位置。左右手始终使用同一套指骨。
import { phase } from '@desk/room3d/actor/steps.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
import { flatHand } from '@desk/desktop3d/desk-hands.mjs'
import { V,pulse,local,mix } from './rest.mjs'
import {alignPalm,easeBend} from './arms.mjs'
import {weightHand} from './fit.mjs'
const {PI,sin}=Math
const at=(s,p)=>local(s.p,s.yaw,p.x,p.y,p.z)
const page=(s,v)=>v.applyQuaternion(s.book.quaternion).add(s.book.position)
const axis=s=>rotate(0,-s.yaw,0).multiply(s.book.quaternion)
const ground=(side,s)=>{
 const n=side==='L'?1:-1
 const a=phase(s.at,2.31,3.28)
 // 右手越过搭毯上的几道凸褶，先承重再随骨盆向后挪。
 const t=s.at
 const support=.342-.0021*pulse(t,3.21,3.36,3.82,3.966)-.013*pulse(t,3.22,3.44,3.59,3.79)
    -.021*pulse(t,3.87,4.025,4.24,4.45)-.012*pulse(t,4.27,4.44,4.53,4.75)
    -.0042*pulse(t,4.49,4.62,4.75,4.84)-.024*pulse(t,4.668,4.85,5.25,5.544)-.007*pulse(t,5.283,5.49,5.63,5.71)
 const pad=side==='R'?pulse(s.at,2.74,3.29,3.62,3.85):0
 const liftOut=side==='R'?(s.out??0)*pulse(t,3.10,3.53,4.62,5.65):0
 const clear=side==='R'?pulse(s.at,3.66,3.93,4.25,4.66):0
 return {
   p:V(n*mix(.222,.245,a)+n*(.012*clear-.014*pad+.029*liftOut)+n*.032*pulse(t,2.1,2.59,2.892,3.176),mix(-.008,n===1?.015:support-s.p.y+.006*pulse(t,3.17,3.32,3.79,4.20)+.018*liftOut,a),mix(.147,.083,a)+.061*liftOut+(side==='R'?.014*pulse(t,2.75,3,4.13,4.5):0)),
   q:rotate(mix(.595,n===1?.966:.877,a),0,.098*n).multiply(flatHand(side,-.076)).multiply(rotate(0,side==='L'?-.27+.41*phase(s.at,2.72,3.28):0,0)),
 }
}
// 刚坐下，手还没落到垫上时，不让直臂越过极限。逐渐释放弯肘半径，避免触地瞬间肘尖弹动。
function carry(rig,s,side,goal,palm,amount,support,elbow){
 if(!amount)return
 if(s.at<3.46){
   const root=rig.bones['UpperArm'+side].getWorldPosition(V())
   const d=goal.distanceTo(root)
   if(d>.232){
     const soft=.232+.016*(1-Math.exp(-((d-.232)/.016)))
     goal.lerp(root,(1-soft/d)*(1-phase(s.at,3.12,3.46)))
   }
 }
 // 腕的方向在身体局部插值，不让三节骨各取一次最短路后叠成额外的翻掌。
 const hand=rig.bones['Hand'+side],q=hand.getWorldQuaternion(rotate(0,0,0)).premultiply(rig.root.quaternion.clone().invert())
 const start=b=>{const a=2*Math.atan2(b.quaternion.y,b.quaternion.w);return (side==='L'?1:-1)*Math.atan2(Math.sin(a),Math.cos(a))}
 const wh=start(hand),fh=start(rig.bones['Forearm'+side])
 weightHand(rig,side,goal,palm,amount,support,elbow)
 const fore=rig.bones['Forearm'+side]
 if(amount<1)hand.quaternion.copy(fore.getWorldQuaternion(rotate(0,0,0)).invert().multiply(rig.root.quaternion).multiply(q.slerp(palm,amount)))
 const resting=phase(s.at,5.28,6.52),pass=phase(s.at,6.88,7.61)
 const l=side==='L'
 const spin=l?-.46+.22*resting:.38-.19*s.flip
 // 伸展时肘窝仍朝前，不沿手腕转动的反向再拧过上臂。随后随肩线和托书分两段放松。
 const bend=l?1.16-.76*phase(s.at,2.76,4.63)-.46*resting:.97-.51*pass-.33*s.flip
 alignPalm(rig,side,1,mix(wh,spin,amount),mix(fh,bend,amount))
 easeBend(rig,side,.66,l?1-phase(s.at,5.42,6.24):pulse(s.at,5.28,5.85,7.32,7.49))
}
function left(rig,s){
 const {at:t,move}=s
 const load=phase(t,5.26,6.45),lift=phase(t,6.41,6.95),tuck=phase(t,7.17,7.84)
 const under=.0041*pulse(t,6.713,6.798,6.816,6.902)
 const cradle=.0024*pulse(t,6.833,6.927,7.306,7.57)+.0029*pulse(t,6.912,6.986,7.155,7.335)
 const g=ground('L',s)

 const balance=pulse(t,6.55,6.98,7.327,7.785)
 // 展开的封底不是平板。用骨架标定的局部接触轨迹依次经过拇指、食指和托页的掌根。
 // lift 是撬开近沿，balance 是手伸进重心之下，tuck 是收肘，最后的 lap 把书沿送进掌根。
 const along=-.075-.107*move-.041*tuck+.034*balance-.036*(1-phase(t,6.63,6.923))
 const high=.062-.087*lift-under-.0044*balance
    +.00175*pulse(t,6.814,6.841,6.852,6.889)-.006*pulse(t,6.539,6.689,6.746,6.82)
    -.00054*pulse(t,7.19,7.348,7.406,7.475)-.0014*pulse(t,7.535,7.581,7.708,7.768)
    -.0041*pulse(t,7.568,7.615,7.635,7.654)+cradle-.003*pulse(t,6.85,7.02,7.12,7.4)
    +.0039*tuck-.0042*pulse(t,7.22,7.48,7.56,7.657)+.0024*pulse(t,7.58,7.642,7.685,7.763)
 const depth=.1658+.0012*lift-.041*balance-.0011*pulse(t,6.21,6.395,6.518,6.636)
    +.0061*pulse(t,6.573,6.724,6.788,6.851)-.0015*pulse(t,6.612,6.672,6.694,6.743)
    -.0016*pulse(t,6.44,6.528,6.604,6.653)+.006*pulse(t,6.819,6.975,7.062,7.162)
    -.051*lift+.034*sin(PI*lift)+.012*pulse(t,6.61,6.77,6.99,7.31)-.033*tuck
 const grip=V(along,high,depth)
 const q=axis(s).multiply(rotate(-.697*(1-lift)+.071*tuck+.060*balance,0,.043*tuck)).multiply(rotate(0,PI,0)).multiply(flatHand('L',.84-.421*tuck)).multiply(rotate(0,PI,0))
 // 书放到双膝时，掌根滑进封皮之下，拇指留在左边缘，另外四指微曲分担重量。
 const lap=phase(t,7.717,8.245)
 grip.x+=.026*lap
 grip.y+=.006*lap
 q.premultiply(rotate(0,PI,0).multiply(rotate(0,.09*lap,-.07*lap)).multiply(rotate(0,PI,0)))
 const p=at(s,g.p).lerp(page(s,grip),load)
 p.y+=.093*sin(PI*load)
 p.addScaledVector(V(Math.cos(s.yaw),0,-Math.sin(s.yaw)),-.007*sin(PI*load))
 carry(rig,s,'L',p,g.q.slerp(q,load),phase(t,1.97,2.75),.24*load+.28*move,-.029-.022*pulse(t,6.719,6.875,7.13,7.38))
}
function right(rig,s){
 const {at:t,flip}=s
 const load=phase(t,5.61,6.84),take=phase(t,7.231,7.508),offer=phase(t,6.69,7.41)
 const g=ground('R',s)
 g.p.y+=.009*(s.out??0)*pulse(t,4.88,5.081,5.52,5.78)
 const v=g.p.lerp(V(-.203,.185,.206),load)
 v.x-=.028*sin(PI*load)
 v.y+=.031*sin(PI*load)
 v.lerp(V(-.161,.258,.160),offer)
 const q=g.q.slerp(rotate(-.13+.34*offer,0,-.045).multiply(flatHand('R',.31+.45*offer)),load)
 // 右手先越过衣襟，在封底离开左掌中心前分担重量，然后才摊平手指。
 const pass=1-phase(t,7.43,7.751)
 const target=V(.147-.013*pass,.107-.0028*pass-.00037*pulse(t,7.57,7.712,7.769,7.99)-.00178*s.book.turn,.086+.091*pass+.043*pulse(t,7.24,7.36,7.421,7.51))
 const palm=axis(s).multiply(rotate(0,PI,0)).multiply(rotate(.219,.086,-.13)).multiply(flatHand('R',.76))
 const ease=phase(t,7.657,8.276)*(1-phase(flip,0,.419))
 target.lerp(V(.134,.08132-.00178*s.book.turn,.050),ease)
 palm.slerp(axis(s).multiply(rotate(0,PI,0)).multiply(rotate(-.057,0,-.074)).multiply(flatHand('R',.88)),ease)
 if(flip){
   // 与真实活动页相同的卷曲曲线，取书脊向外第 5/24 处、靠近身体的真实边缘点。
   const a=PI*s.book.turn,arc=a+sin(a)*(.143*(1-5/24)-.091*.51)
   const tip=V(.03452*Math.cos(arc),.03394+.04292*sin(arc),.08491+.00033*(1-Math.cos(arc)))
   const raised=rotate(0,0,.132*(1-phase(s.book.turn,.015,.325))+.147*phase(s.book.turn,.765,.972))
   const pointing=axis(s).multiply(raised).multiply(rotate(0,PI,0)).multiply(rotate(.31,.06,-.161)).multiply(flatHand('R',1.09)).multiply(rotate(0,1.04,0))
   target.lerp(tip.add(V(.10064,.048+.0006*(1-sin(a)),.03895).applyQuaternion(raised)),flip)
   target.y+=.037*sin(PI*flip)
   palm.slerp(pointing,flip)
   // 还书的回拂先带起外沿，过中缝后腕向书边顺势掠出；拂动时食指仍锁定书页局部坐标。
   target.x+=.026*s.brush-.012*s.catchLeaf
   target.y+=.017*s.brush+.009*s.catchLeaf
   target.z-=.024*s.brush-.012*s.catchLeaf
   palm.multiply(rotate(.069*s.catchLeaf,.135*s.brush,0))
 }

 const p=at(s,v).lerp(page(s,target),take)
 p.y+=.011*sin(PI*take)
 p.addScaledVector(V(Math.cos(s.yaw),0,-Math.sin(s.yaw)),-.002*sin(PI*take))
 carry(rig,s,'R',p,q.slerp(palm,take),phase(t,1.97,2.75),.83*load+.46*pulse(t,3.42,3.78,3.92,4.26),-.019-.010*ease-.019*pulse(t,6.428,6.88,7.10,7.26))
}
function gestureIndex(rig,k,release){
 if(!k)return
 const palm=rig.bones.HandR.getWorldQuaternion(rotate(0,0,0)).invert()
 for(const [finger,angles] of Object.entries({Index:[-.22,-.22],Middle:[.58,.55],Ring:[.694,.621],Little:[.77,.758]})){
   for(let i=0;i<2;i++){
     const b=rig.bones[finger+'0'+(i+1)+'R']
     const local=palm.clone().multiply(b.getWorldQuaternion(rotate(0,0,0)))
     b.quaternion.multiply(local.clone().invert().multiply(rotate(k*(finger==='Little'?.13:finger==='Ring'?.091:finger==='Middle'?.045:0),0,k*angles[i]*(finger==='Index'?1:1-.185*release))).multiply(local))
   }
 }
}
function cuff(rig,s){
 rig.poseFingers(1,0,0,1-.95*phase(s.at,1.97,2.75))
 // 上臂抬起时保留荷叶边包住上臂，原握笔缩袖幅度仅在窗座减小。
 const sleeve=rig.root.getObjectByName('21__右泡袖')
 sleeve.morphTargetInfluences[0]*=1-.816*phase(s.at,2,2.74)
}
// 只撑着软垫挪进去坐稳，不去拿书。
export function propArms(rig,s){
 for(const side of ['L','R']){
   const {p,q}=ground(side,s)
   carry(rig,s,side,at(s,p),q,phase(s.at,1.97,2.75),side==='R'?.46*pulse(s.at,3.42,3.78,3.92,4.26):0,side==='L'?-.029:-.019)
 }
 cuff(rig,s)
}
export function readArms(rig,s){
 left(rig,s)
 right(rig,s)
 cuff(rig,s)
 gestureIndex(rig,s.flip,s.out??0)
 const fold=pulse(s.at,6.616,6.903,7.395,7.764)
 if(fold){
   const palm=rig.bones.HandL.getWorldQuaternion(rotate(0,0,0)).invert()
   for(const [name,curl] of Object.entries({Index:.225,Middle:.212,Ring:.17,Little:.151})){
     for(let i=1;i<=2;i++){
       const b=rig.bones[name+'0'+i+'L'],local=palm.clone().multiply(b.getWorldQuaternion(rotate(0,0,0)))
       b.quaternion.multiply(local.clone().invert().multiply(rotate(0,0,-curl*fold)).multiply(local))
     }
   }
 }
}
