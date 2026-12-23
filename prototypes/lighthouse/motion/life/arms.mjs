// 臂链的 +Y 都是骨轴。先按腕的空间姿态反推前臂滚转，再把转动分到上臂，
// 只改相邻两骨的局部坐标，腕点、手掌、指端在世界空间的位置和朝向不变。
import {Matrix4,Quaternion,Vector3} from 'three'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {layout} from '../../layout.mjs'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {swingOf} from '../gait.mjs'
const V=(...a)=>new Vector3(...a)
const Q=()=>new Quaternion()
const joint=(rig,name)=>rig.bones[name]
const spin=q=>2*Math.atan2(q.y,q.w)
const twist=(a,b,angle,w)=>{
 const diff=spin(b.quaternion)-angle
 const k=Math.atan2(Math.sin(diff),Math.cos(diff))
 const roll=rotate(0,k*w,0)
 a.quaternion.multiply(roll)
 b.quaternion.premultiply(roll.invert())
}
export function alignPalm(rig,side,w,wrist=.29,elbow=.67){
 if(!w)return
 const n=side==='L'?1:-1
 const a=joint(rig,'UpperArm'+side),b=joint(rig,'Forearm'+side),c=joint(rig,'Hand'+side)
 twist(b,c,n*wrist,w)
 twist(a,b,n*elbow,w)
}
// 接力时把腕点沿弧线送到目标，掌面直接在角色空间插值，不在互相运动的三个关节上各取最短路。
export function guideArm(rig,side,goal,palm,amount,support=.3,elbow=-.026,arc=.02,flare=0){
 if(!amount)return
 const hand=joint(rig,'Hand'+side),shoulder=joint(rig,'UpperArm'+side).getWorldPosition(V())
 const sign=side==='L'?1:-1
 const mix=Math.sin(Math.PI*amount)
 const v=hand.getWorldPosition(V()).lerp(goal,amount)
 v.addScaledVector(V(sign*.42,1,.75).applyQuaternion(rig.root.quaternion),arc*mix)
 const d=v.distanceTo(shoulder)
 // 不让胳膊绷到最直。刚接手时原来的手臂可能正绷着，要慢慢收，一帧收完肘会跳一厘米。
 if(d>.237){
   const length=.237+.014*(1-Math.exp((.237-d)/.014))
   v.lerp(shoulder,(1-length/d)*phase(amount,0,.3))
 }
 const q=hand.getWorldQuaternion(Q()).premultiply(rig.root.quaternion.clone().invert()).slerp(palm,amount)
 const wrist=rig.root.worldToLocal(v)
 const upper=joint(rig,'UpperArm'+side),fore=joint(rig,'Forearm'+side)
 const old=fore.getWorldPosition(V())
 const roll=b=>{const a=spin(b.quaternion);return sign*Math.atan2(Math.sin(a),Math.cos(a))}
 const wristStart=roll(hand),foreStart=roll(fore)
 rig.poseHand(side,wrist,q,1,0,{weight:support,y:wrist.y+elbow/.2})
 // 肘尖沿肩腕轴的圆周滑到新的弯曲平面，保留两节原长。
 const start=upper.getWorldPosition(V()),end=hand.getWorldPosition(V())
 const axis=end.sub(start).normalize()
 const radial=p=>{p.sub(start);return p.addScaledVector(axis,-axis.dot(p)).normalize()}
 const a=radial(fore.getWorldPosition(V()))
 const outside=V(sign*( .5+.31*support+flare),-.44+elbow*3,-.79).applyQuaternion(rig.root.quaternion)
 // 用身体后下方作为弯肘平面，在肩腕轴与默认指向重合前就定好肘尖朝向。
 const pole=outside.addScaledVector(axis,-axis.dot(outside)).normalize()
 const b=radial(old).lerp(pole,amount).normalize()
 const delta=Math.atan2(axis.dot(a.clone().cross(b)),a.dot(b))
 const q0=hand.getWorldQuaternion(Q())
 const world=upper.getWorldQuaternion(Q()).premultiply(Q().setFromAxisAngle(axis,delta))
 upper.quaternion.copy(upper.parent.getWorldQuaternion(Q()).invert().multiply(world))
 hand.quaternion.copy(fore.getWorldQuaternion(Q()).invert().multiply(q0))
 alignPalm(rig,side,1,wristStart*(1-amount)+.36*amount,foreStart*(1-amount)+.93*amount)
}
// 坐着、躺着时把手从支撑的地方送到平板边上。腕往外、往上绕开裙子，手掌、肘尖和两节胳膊的滚转
// 都从眼下的样子平着过去，两头分别等于原来的姿势和握好的姿势。
export function handover(rig,side,wrist,palm,amount){
 const upper=joint(rig,'UpperArm'+side),fore=joint(rig,'Forearm'+side),hand=joint(rig,'Hand'+side)
 const n=side==='L'?1:-1,space=rig.root.quaternion.clone().invert()
 const at=b=>rig.root.worldToLocal(b.getWorldPosition(V()))
 const roll=b=>{const a=spin(b.quaternion);return n*Math.atan2(Math.sin(a),Math.cos(a))}
 const line=()=>at(hand).sub(at(upper)).normalize()
 const flat=(p,axis)=>p.addScaledVector(axis,-axis.dot(p)).normalize()
 const elbow=()=>flat(at(fore).sub(at(upper)),line())
 const from=at(hand),q=hand.getWorldQuaternion(Q()).premultiply(space),old=elbow(),start=line(),h=roll(hand),f=roll(fore)
 rig.hold(side,wrist,palm,1)
 if(!(amount<1))return
 const bent=elbow(),end=line(),near=(a,b)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*amount,wristRoll=near(h,roll(hand)),foreRoll=near(f,roll(fore))
 from.lerp(wrist,amount).addScaledVector(V(n*.8,.7,.1),.35*Math.sin(Math.PI*amount))
 rig.hold(side,from,q.slerp(palm,amount),1)
 const axis=line(),now=elbow()
 // 两头的肘尖各自平移到眼下这条肩腕线上，再按夹角匀着转过去。
 const bring=(p,own)=>p.applyQuaternion(Q().setFromUnitVectors(own,axis))
 bring(old,start);bring(bent,end)
 const swing=Math.atan2(axis.dot(old.clone().cross(bent)),old.dot(bent))
 const goal=old.applyAxisAngle(axis,swing*amount)
 const keep=hand.getWorldQuaternion(Q()),turn=Q().setFromAxisAngle(axis,Math.atan2(axis.dot(now.clone().cross(goal)),now.dot(goal)))
 const world=upper.getWorldQuaternion(Q()).premultiply(space).premultiply(turn).premultiply(rig.root.quaternion)
 upper.quaternion.copy(upper.parent.getWorldQuaternion(Q()).invert().multiply(world))
 hand.quaternion.copy(fore.getWorldQuaternion(Q()).invert().multiply(keep))
 alignPalm(rig,side,1,wristRoll,foreRoll)
}
export function easeBend(rig,side,limit,weight){
 if(!weight)return
 const hand=joint(rig,'Hand'+side)
 const middle=joint(rig,'Middle01'+side)
 const fingers=middle.position.clone().normalize().applyQuaternion(hand.quaternion)
 const forward=V(0,1,0)
 const theta=fingers.angleTo(forward)
 if(theta<limit)return
 const swing=Q().setFromUnitVectors(fingers,forward)
 hand.quaternion.premultiply(Q().slerp(swing,weight*(1-limit/theta)))
}
// 抬肘时上臂只负责把肘送到脸的轮廓外，手掌的左右弧线由弯起的前臂带出。
// 掌心始终朝向客人，指根晚于肘部展开，小指最后松开。
export function greet(rig,a){
 const {wave:w,hello:s,flick:f}=a
 if(!w)return
 const {UpperArmR:u,ForearmR:v,HandR:h}=rig.bones
 const q=rig.root.quaternion
 const model=b=>b.getWorldQuaternion(Q()).premultiply(q.clone().invert())
 const rotateTo=(b,target)=>b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q).multiply(target))
 const Y=V(0,1,0)
 const upper=model(u),fore=model(v),hand=model(h)
 const sign=b=>{const a=spin(b.quaternion);return -Math.atan2(Math.sin(a),Math.cos(a))}
 const oldH=sign(h),oldV=sign(v)
 const aim=(from,to,k)=>{
   const axis=Y.clone().applyQuaternion(from)
   const delta=Q().setFromUnitVectors(axis,to.normalize())
   return from.premultiply(Q().slerp(delta,k))
 }
 const raised=V(-.87,-.105+.041*s,.474)
 const outward=.338*s-.424
 const sweep=V(outward,.94-.062*s*s,.216+.104*f)
 const lag=Math.sin(Math.PI*w)
 rotateTo(u,aim(upper,raised,w+.079*lag))
 rotateTo(v,aim(fore,sweep,w-.061*lag))
 const palm=rotate(.146+.041*f,1.55,.021+.089*f).premultiply(rotate(0,0,.431-.41*s-.23*f))
 // 维持指根顺着前臂的方向，只留下腕口柔和的滞后和侧摆。
 const posed=model(v)
 const dir=Y.clone().applyQuaternion(posed)
 const halfway=hand.slerp(palm,w)
 const direction=Y.clone().applyQuaternion(halfway)
 halfway.premultiply(Q().slerp(Q().setFromUnitVectors(direction,dir),.8*lag))
 rotateTo(h,halfway)
 alignPalm(rig,'R',1,oldH*(1-w)+.19*w,oldV*(1-w)+.69*w)
 const left=[]
 for(const [name,b] of Object.entries(rig.bones))if(/0[12]L$/.test(name))left.push([b,b.quaternion.clone()])
 rig.poseFingers(0,0,0,1-.90*a.relax)
 for(const [b,original] of left)b.quaternion.copy(original)
}
export function restHands(rig,p,a){
 const {idle,inspect,curl}=a
 if(a.loose){
   const breathe=Math.sin(p.lifeTime*1.11-.5),settle=Math.sin(p.lifeTime*.71+.23)
   const touch=a.foldHands
   // 手挨着裙边，换重心扭胯时跟着裙摆一起转，不然一侧会蹭进去，另一侧又空出一截。
   const hips=rotate(a.hipTilt??0,p.twist,0).premultiply(rig.root.quaternion)
   for(const side of ['R','L']){
     const n=side==='L'?1:-1,tug=n<0?a.drawHem:0
     const wrist=V(n*(.238-.003*breathe-.039*tug),.004+.003*settle+.042*tug,(n>0?.062:.070)-n*.009*settle+.057*tug)
     wrist.lerp(n>0?V(.1081,.1334+.006*settle,.209):V(-.101,.096+.006*settle,.194),touch)
     // 从裙侧收到身前要绕过撑开的裙摆，走直线会擦过围裙。
     wrist.addScaledVector(V(n*.35,.55,.80),.055*Math.sin(Math.PI*touch))
     // 手掌顺着裙子的坡度略往外斜，指尖不会先戳到裙子。
     const y=V(-n*.923,-.36,.179).normalize()
     const x=V(-.42,n*.13,-n*.801)
     x.addScaledVector(y,-x.dot(y)).normalize()
     const folded=Q().setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y)))
     const palm=rotate(-.27,-n*.22,Math.PI+n*.38).slerp(folded,touch)
     // 叠手时左手盖在上面，肘比右边抬高一点。
     const over=n>0?touch:0
     guideArm(rig,side,wrist.applyQuaternion(hips).add(p.p),palm,a.hold,.24+.02*over,-.025-.022*over,.019,.46*over)
     easeBend(rig,side,.713+.267*touch,a.hold)
   }
 }
 if(inspect){
   const wrist=V(.219-.023*curl,.154+.031*curl,.188+.012*Math.sin(p.lifeTime*3.1))
     .applyQuaternion(rig.root.quaternion).add(p.p)
   guideArm(rig,'L',wrist,rotate(-.49,-.51,1.09+.29*curl).multiply(rotate(1.05,0,0)),inspect,.58,-.067,.014)
   easeBend(rig,'L',.56,inspect)
 }
 for(const side of ['R','L']){
   const n=side==='L'?1:-1
   let i=0
   for(const name of ['Index','Middle','Ring','Little']){
     const flex=.087*idle*(1-(a.foldHands??0))*Math.sin(2.29*p.lifeTime-.28*i+.95*n)+(n>0?(.22+.035*i)*curl-.19*inspect:0)
     for(const part of ['01','02']){
       const b=rig.bones[name+part+side]
       b.quaternion.multiply(rotate(0,0,-n*flex*(part==='01'?.65:1)))
     }
     i++
   }
 }
}
// 持笔或摸鲸时保留原来的腕位、指节和接触求解，只让肘与腕按自由垂臂时的局部分量逐步接力。
export function supportArms(rig){
 const start=[]
 for(const side of ['R','L']){
   const sign=side==='L'?1:-1
   const roll=name=>{const a=spin(rig.bones[name+side].quaternion);return sign*Math.atan2(Math.sin(a),Math.cos(a))}
   start.push({side,h:roll('Hand'),e:roll('Forearm')})
 }
 return (left,right)=>{
   for(const {side,h,e}of start){
     const w=side==='L'?left:right
     if(w)alignPalm(rig,side,1,h*(1-w)+.34*w,e*(1-w)+.995*w)
   }
 }
}
// 垂手时四指并拢微弯，小指弯得最多，拇指收到食指旁。原来的站姿母版五指张开，直接用会像爪子。
const curls={Index:[-.08,.22,.40],Middle:[0,.26,.43],Ring:[.12,.30,.46],Little:[.26,.34,.50]}
export function loosen(rig,w=1,fist=0){
 if(!w)return
 for(const side of ['L','R']){
   const n=side==='L'?1:-1
   for(const [name,[fan,root,tip]] of Object.entries(curls)){
     joint(rig,name+'01'+side).quaternion.multiply(rotate(fan*w,0,-n*(root+.66*fist)*w))
     joint(rig,name+'02'+side).quaternion.multiply(rotate(0,0,-n*(tip+.80*fist)*w))
   }
   joint(rig,'Thumb01'+side).quaternion.multiply(rotate(-.42*w,0,-n*(.12+.10*fist)*w))
 }
}
// 走跑时的摆臂沿用现成动作的节奏，上臂先走，前臂和手依次跟上，身前身后都摆到。
// 裙子撑得宽，手经过胯旁时要让开裙摆，摆到身前才收回来。小跑屈肘，肘从腰结上方往后带。
export function swingArms(rig,p){
 if(!p.active)return
 const r=p.run??0,w=p.active
 const {happy=0,hurry=0,sleepy=0}=p.mood
 const yaw=rig.root.quaternion
 const [x,,z]=layout.contact.plush.top,dx=x-p.p.x,dz=z-p.p.z
 const near=1-phase(Math.hypot(dx,dz),.46,.715)
 const sideways=dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw)
 const mix=(walk,run)=>walk*(1-r)+run*r
 // 起跑时先屈肘再收拢，拳头不从裙面上蹭过去。
 const tuck=phase(r,.35,1)
 // 起步、收步和原地转身迈得小，手臂也摆得小，走开了再甩起来。
 const size=mix((1.54+.16*happy+.08*hurry-.77*sleepy)*(.4+.6*w),.80)
 const bent=.26*hurry+.13*happy-.06*sleepy
 for(const side of ['L','R']){
   const n=side==='L'?1:-1
   const turn=name=>mix(swingOf('walk',name,p.cycle,side),swingOf('run',name,p.cycle,side))*size
   const arm=turn('arm'),fore=turn('fore'),lag=turn('hand')
   const ahead=arm/mix(.36,.60)
   const upper=joint(rig,'UpperArm'+side),elbow=joint(rig,'Forearm'+side),palm=joint(rig,'Hand'+side)
   const current=b=>b.getWorldQuaternion(Q()).premultiply(yaw.clone().invert())
   const up=current(upper),down=current(elbow),hand=current(palm)
   const model=(b,q)=>b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(yaw).multiply(q))
   const aim=(b,q,angle,x)=>{
     const d=V(x*n,-Math.cos(angle),Math.sin(angle)).normalize()
     const from=V(0,1,0).applyQuaternion(q)
     model(b,q.premultiply(Q().slerp(Q().setFromUnitVectors(from,d),w)))
   }
   // 只收靠近布偶的那一侧。跑动中本身已收肘。
   // 困倦时手臂低垂，赶路急停时转弯的手肘仍向外摆，给这两段多留一点空间。
   const margin=.17+.23*sleepy+.39*hurry*(p.turning??0)
   const close=near*phase(n*sideways,.194,.396)*(1-r)*margin
   const out=(.385+.04*happy-.13*ahead-.025*ahead**2)*(1-tuck)+(-.10-.225*ahead)*tuck
   aim(upper,up,mix(-.07-.06*hurry-.05*sleepy,-.47)+arm,mix(.62-.10*ahead,.645-.13*ahead)-.67*close)
   aim(elbow,down,mix(.36,1.28)+bent+fore,out-close)
   const goal=rotate(-(mix(.40,1.36)+bent+.8*lag),n*mix(-.24,-.16),Math.PI+n*(.62*out-.5*close))
   model(palm,hand.slerp(goal,w))
   alignPalm(rig,side,w,mix(.234,.359),mix(.72,.91))
 }
}
