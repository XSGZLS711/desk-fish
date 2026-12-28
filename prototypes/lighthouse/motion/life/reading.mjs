// 读书臂姿按窗座角色与书脊两套坐标混合，再求肘位置。手指的弯法取自 hands/shapes.mjs。
import { phase } from '@desk/room3d/actor/steps.mjs'
import { rotate } from '@desk/room3d/actor/rig.mjs'
import { flatHand } from '@desk/desktop3d/desk-hands.mjs'
import { V,pulse,local,mix } from './rest.mjs'
import {alignPalm,easeBend,pointElbow} from './arms.mjs'
import {weightHand} from './fit.mjs'
import {grips} from '@desk/hands/grips.mjs'
import {place} from '@desk/hands/rig.mjs'
const {PI,sin}=Math
const at=(s,p)=>local(s.p,s.yaw,p.x,p.y,p.z)
const page=(s,v)=>v.applyQuaternion(s.book.quaternion).add(s.book.position)
const axis=s=>rotate(0,-s.yaw,0).multiply(s.book.quaternion)
// 左手撑在身边垫子上的那一段。
const prop=(side,t)=>side==='L'?pulse(t,2.70,3.16,5.2,6.0):0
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
 // 一屁股坐到边上时左手按在身边的垫子上，往里挪第一下时手还留在那里。
 const brim=side==='L'?pulse(t,2.70,3.16,3.56,4.40):0
 return {
   p:V(n*mix(.222,.245,a)-.014*brim+n*(.012*clear-.014*pad+.029*liftOut)+n*.032*pulse(t,2.1,2.59,2.892,3.176),mix(-.008,n===1?.015-.010*brim-.006*prop(side,t):support-s.p.y+.006*pulse(t,3.17,3.32,3.79,4.20)+.018*liftOut,a),mix(.147,.083,a)-.118*brim+.061*liftOut+(side==='R'?.014*pulse(t,2.75,3,4.13,4.5):0)),
   q:rotate(0,.6*prop(side,t),0).multiply(rotate(mix(.595,n===1?.12:.877,a),0,.098*n)).multiply(flatHand(side,-.076)).multiply(rotate(0,side==='L'?-.27+.41*phase(s.at,2.72,3.28):0,0)),
 }
}
// 刚坐下，手还没落到垫上时，不让直臂越过极限。逐渐释放弯肘半径，避免触地瞬间肘尖弹动。
function carry(rig,s,side,goal,palm,amount,support,elbow){
 if(!amount)return
 // 左手撑着时弯腰脱鞋，肩离得远了，胳膊也只是快要伸直，不绷直。
 const slack=side==='L'?1-phase(s.at,4.4,5.2):1-phase(s.at,3.12,3.46)
 if(slack){
   const root=rig.bones['UpperArm'+side].getWorldPosition(V())
   const d=goal.distanceTo(root)
   if(d>.232){
     const soft=.232+.016*(1-Math.exp(-((d-.232)/.016)))
     goal.lerp(root,(1-soft/d)*slack)
   }
 }
 // 腕的方向在身体局部插值，不让三节骨各取一次最短路后叠成额外的翻掌。
 const hand=rig.bones['Hand'+side],q=hand.getWorldQuaternion(rotate(0,0,0)).premultiply(rig.root.quaternion.clone().invert())
 const start=b=>{const a=2*Math.atan2(b.quaternion.y,b.quaternion.w);return (side==='L'?1:-1)*Math.atan2(Math.sin(a),Math.cos(a))}
 const wh=start(hand),fh=start(rig.bones['Forearm'+side])
 weightHand(rig,side,goal,palm,amount,support,elbow)
 const fore=rig.bones['Forearm'+side]
 if(amount<1)hand.quaternion.copy(fore.getWorldQuaternion(rotate(0,0,0)).invert().multiply(rig.root.quaternion).multiply(q.slerp(palm,amount)))
 // 撑着的时候肘尖朝后，小臂才立在手掌上面。
 const lean=prop(side,s.at)
 pointElbow(rig,side,V(.35,0,-1).applyQuaternion(rotate(0,s.yaw,0)),lean)
 const resting=phase(s.at,5.28,6.52),pass=phase(s.at,6.88,7.61)
 const l=side==='L'
 const spin=l?-.46+.22*resting:.38-.19*s.flip
 // 伸展时肘窝仍朝前，不沿手腕转动的反向再拧过上臂。随后随肩线和托书分两段放松。
 const bend=l?1.16-.76*phase(s.at,2.76,4.63)-.46*resting:.97-.51*pass-.33*s.flip
 alignPalm(rig,side,1,mix(wh,spin,amount),mix(fh,bend,amount))
 // 左手按在垫子上时手腕往手背那边仰着，手掌才是平的。
 easeBend(rig,side,.66+.56*lean,l?1-phase(s.at,5.42,6.24):pulse(s.at,5.28,5.85,7.32,7.49))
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
    // 指腹顺着书的近沿往下滑，到底了再伸进去。
    +.0085*pulse(t,6.04,6.24,6.46,6.6)+.0044*pulse(t,6.46,6.6,6.68,6.8)
 const grip=V(along,high,depth)
 const q=axis(s).multiply(rotate(-.697*(1-lift)+.071*tuck+.060*balance,0,.043*tuck)).multiply(rotate(0,PI,0)).multiply(flatHand('L',.84-.421*tuck)).multiply(rotate(0,PI,0))
 // 书放到双膝时，手掌滑进封皮之下，拇指留在左边缘，另外四指平着垫在底下。
 const lap=phase(t,7.717,8.245)
 grip.x+=.036*lap
 grip.y+=.0053*lap
 q.premultiply(rotate(0,PI,0).multiply(rotate(.03*lap,.0375*lap,-.0325*lap)).multiply(rotate(0,PI,0)))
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
 const target=V(.147-.013*pass,.109-.0028*pass-.00037*pulse(t,7.57,7.712,7.769,7.99)-.00178*s.book.turn,.086+.091*pass+.043*pulse(t,7.24,7.36,7.421,7.51))
 const palm=axis(s).multiply(rotate(0,PI,0)).multiply(rotate(.219,.086,-.13)).multiply(flatHand('R',.76))
 const ease=phase(t,7.657,8.276)*(1-phase(flip,0,.419))
 target.lerp(V(.134,.08132-.00178*s.book.turn,.050),ease)
 palm.slerp(axis(s).multiply(rotate(0,PI,0)).multiply(rotate(-.057,0,-.074)).multiply(flatHand('R',.88)),ease)
 if(flip){
   // 与真实活动页相同的卷曲曲线，取书脊向外第 5/24 处、靠近身体的真实边缘点。
   const a=PI*s.book.turn,arc=a+sin(a)*(.143*(1-5/24)-.091*.51)
   const tip=V(.03452*Math.cos(arc),.03394+.04292*sin(arc),.08491+.00033*(1-Math.cos(arc)))
   // 手腕跟着这一点走。页贴着书的两头，手往外侧抬一点，弯着的几根手指不碰到书。
   const raised=rotate(0,0,.157*(1-phase(s.book.turn,.015,.325))+.096*phase(s.book.turn,.765,.972))
   const {at:wrist,turn}=place('R',grips.leaf),pointing=axis(s).multiply(raised).multiply(turn)
   target.lerp(tip.add(wrist.multiplyScalar(.2).add(V(0,.0079*(1-sin(a)),0)).applyQuaternion(raised)),flip)
   target.y+=.045*sin(PI*flip)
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
function cuff(rig,s){
 for(const side of ['L','R'])rig.hands[side].toward('lap',phase(s.at,1.97,2.75))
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
 // 左手先兜着书底搬过来，手往书脊外退的同时手指跟着摊平，一直贴着封底。右手指腹搭在书页上，翻页时食指挑着纸边，其余三指收进掌心。
 rig.hands.L.toward('scoop',phase(s.at,5.26,6.45)).toward('cradle',.7*phase(s.at,7.5,7.7)+.3*phase(s.at,7.8,8.2))
 rig.hands.R.toward('page',phase(s.at,7.231,7.508)).toward('leaf',s.flip)
}
