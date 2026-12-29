// 躺下以前先把头发拢起来：坐着，两手伸到脖子后面，手肘弯着往外撑，把两侧的头发收到手后面拢成一束，再慢慢往后靠。头发搭上枕头就松手，两手从两边放下来撑住床，头才落枕。
// 披着头发睡的人多半这样做，头发搭在枕头上沿外面，不压在背底下，也不扯着。
// 头发怎么跟着手走，是照这里的动作算好存下来的（portrait/hair/lying/build/），改了这里要重算。
import {Matrix4,Quaternion,Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {putHand} from './arms.mjs'
const V=(...p)=>new Vector3(...p)
/** 坐着拢头发插在原来那串动作的第几秒，要多久，原来的动作停在那一秒等着。躺稳以后 undo 秒以内叫她，就照躺下的动作倒着起来，坐直了用 ready 秒把两手放回被头上。 */
export const GATHER={at:6.42,long:1.75,undo:1.2,ready:.95}
// 从开始拢算起第几秒头落枕。
const LAND=GATHER.long+1.91
// 第几秒，手腕在哪，指尖、掌心、肘尖朝哪。写她左手的，照头的坐标：x 朝她左边，y 朝头顶，z 朝脸，从头心量起，单位米。右手左右对调。
// 手贴着脖子两侧，不往后脑勺中间伸：她头大手短，伸过去胳膊就绷直了。
// 从第几秒松手。这时头发已经搭在枕头上，头离枕头还有十几厘米。
const LET=2.50
const HELD=[
 // 鬓角垂在脸旁边。手竖起来，从它外面绕到后面，再往里收，不从鬓角里穿过去。
 [.22,[.327,-.205,.060],[.12,1,.05],[-1,.07,.1],[.4,-.9,0]],
 [.38,[.294,-.195,-.030],[-.15,.85,-.50],[-.85,.10,.50],[.8,-.5,.1]],
 [.64,[.172,-.193,-.022],[-.62,.22,-.76],[-.62,.44,.66],[1,.30,.15]],
 [1.02,[.155,-.181,-.052],[-.70,.25,-.66],[-.55,.55,.60],[1,.55,.10]],
 [1.75,[.148,-.163,-.067],[-.70,.30,-.64],[-.52,.58,.60],[1,.60,.05]],
 [LET,[.152,-.160,-.080],[-.70,.28,-.65],[-.52,.56,.62],[1,.45,.05]],
 // 鬓角在手前面垂着，先贴着它后面往外抽出来，再绕到前头。
 [LET+.24,[.262,-.160,-.045],[-.35,.35,-.87],[-.55,.60,.58],[.80,-.20,.55]],
]
// 接着落到身子两边：手肘先落到床上，小臂再绕着手肘往外放平，掌心撑住床。胳膊一直不折回来，手不从自己的肩膀和袖子里过。
// 照屋里的方向写：x 从身子正中往她左边，y 是屋里多高，z 从胯往脚那边。
const LAID=[
 [LET+.48,[.334,.455,-.289],[.22,.58,-.78],[.10,.75,.60],[.20,-.85,.50]],
 [LET+.72,[.350,.420,-.168],[.86,.42,.28],[.05,-.62,.78],[.10,-.90,-.40]],
 [LET+.98,[.303,.354,-.114],[.50,-.06,.86],[0,-1,-.05],[.50,-.14,-.86]],
]
// 撑到第几秒才抬手去够被子，到第几秒够着。
const REACH=[LAND+.40,LAND+1.25]
/** 手伸过去以前先稳住鬓角，不让它晃到手指中间来，松手以后放开。t 从开始拢算起，返回稳住几成。 */
export const steadied=t=>phase(t,-.35,-.02)*(1-phase(t,LET+.15,LET+.55))
/** 两手从耳朵底下绕到脖子后面、松手后再抽出来时，耳朵往上抬，给手让开，头落枕以前放下。t 从开始拢算起，返回抬起几成。 */
export const dodged=t=>phase(t,-.15,.20)*(1-phase(t,LET+.50,LET+1.05))
/**
 * 从开始拢算起 from 秒时叫她起来，又过了 left 秒，这时照哪一刻摆手。ready 是坐直以后两手往被头那边放好了几成。
 * 手还在头发上就照原路退出来，已经松手了就先落到床上撑着。
 */
export function retrace(from,left,ready){
 if(from<LET)return (from+(Math.min(from,.64)-from)*phase(left,0,.4))*(1-phase(ready,0,1))
 const down=LAND+.30
 return from<down?Math.min(from+left,down):from+(down-from)*phase(left,0,.4)
}
/** 松开头发以后才叫她的，又过了 left 秒，两手在床上撑稳了几成。 */
export const planted=(from,left)=>from<LET?0:phase(left,0,.7)*phase(from+left,LET+.5,LET+1.1)
// 圆滑地走过这几个点，times 是各自在第几秒。
function along(points,times,t){
 const last=times.length-1
 if(t<=times[0])return points[0].clone()
 if(t>=times[last])return points[last].clone()
 let i=0
 while(times[i+1]<t)i++
 const h=times[i+1]-times[i],u=(t-times[i])/h,lean=q=>q&&q<last?points[q+1].clone().sub(points[q-1]).multiplyScalar(h/(times[q+1]-times[q-1])):V(0,0,0)
 return V(0,0,0).addScaledVector(points[i],2*u**3-3*u*u+1).addScaledVector(lean(i),u**3-2*u*u+u).addScaledVector(points[i+1],3*u*u-2*u**3).addScaledVector(lean(i+1),u**3-u*u)
}
// 头心，人物模型的坐标。
const HEAD=V(0,1.25,.2)
// 头那节骨头初始姿势的逆矩阵，每副骨架找一次。
const inverses=new WeakMap()
function restOf({root,bones}){
 if(!inverses.has(root))root.traverse(({skeleton})=>{
  const i=skeleton?.bones.indexOf(bones.Head)??-1
  if(i>=0&&!inverses.has(root))inverses.set(root,skeleton.boneInverses[i])
 })
 return inverses.get(root)
}
const TIMES=[...HELD,...LAID].map(([t])=>t)
const home=new Matrix4(),turn=new Quaternion(),heart=new Vector3(),size=new Vector3()
/**
 * 手腕、手掌、肘尖就地改成 t 这一刻的样子：托着头发，松手以后撑着床。t 从开始拢算起，躺稳以后接着数，左手慢半拍。hips 是胯在屋里哪。
 * elbow 是 {to 肘尖朝哪, k 听几成}，kept 是还照这里做几成。返回这只手有几成照这里走，其中几成还在头发上。
 */
export function cradle(rig,t,side,hips,wrist,palm,elbow,kept){
 const n=side==='L'?1:-1,late=side==='L'?1:0
 const k=phase(t-.05*late,.02,late?.38:.32)*(1-phase(t-.10*late,...REACH))*kept
 if(!k)return {k:0,hair:0}
 t-=.05*late
 const {Head}=rig.bones
 Head.updateWorldMatrix(true,false)
 home.multiplyMatrices(Head.matrixWorld,restOf(rig)).decompose(heart,turn,size)
 heart.copy(HEAD).applyMatrix4(home)
 const mirror=([x,y,z])=>V(n*x,y,z).applyQuaternion(turn),level=([x,y,z])=>V(n*x,y,z)
 // 前几个点跟着头走，后几个点在屋里不动，连成一条线。
 const [at,fingers,face,to]=[1,2,3,4].map(c=>along([...HELD.map(q=>c>1?mirror(q[c]):mirror(q[c]).add(heart)),...LAID.map(q=>c>1?level(q[c]):V(hips.x+n*q[c][0],q[c][1],hips.z+q[c][2]))],TIMES,t))
 putHand(rig,side,k,{at,fingers,face,to},wrist,palm,elbow)
 // 刚松开被头时往外让一让。左手从被头远处过来，让得多一点，不蹭下巴。
 if(t<LET)wrist.addScaledVector(mirror([1,.1,.25]),(side==='L'?.100:.050)*Math.sin(Math.PI*k))
 // 离开床面时往上抬一点，从被头上面过去。左手要翻过摊开的裙边，抬得高一点。
 else wrist.y+=(side==='L'?.050:.030)*Math.sin(Math.PI*k)
 return {k,hair:k*(1-phase(t,LET,LET+.35))}
}
