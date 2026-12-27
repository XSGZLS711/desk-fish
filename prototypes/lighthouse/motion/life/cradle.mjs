// 躺下以前先把头发拢起来：坐着，两手伸到脖子后面，手肘弯着往外撑，把两侧的头发收到手后面拢成一束，再慢慢往后靠。头发搭上枕头就松手，两手从两边放下来撑住床，头才落枕。
// 披着头发睡的人多半这样做，头发搭在枕头上沿外面，不压在背底下，也不扯着。
// 头发怎么跟着手走，是照这里的动作算好存下来的（portrait/hair/lying/build/），改了这里要重算。
import {Matrix4,Quaternion,Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {aim} from '@desk/hands/rig.mjs'
const V=(...p)=>new Vector3(...p)
/** 坐着拢头发插在原来那串动作的第几秒，要多久，原来的动作停在那一秒等着。躺稳以后 undo 秒以内叫她，就照躺下的动作倒着起来。 */
export const GATHER={at:6.42,long:1.75,undo:1.2}
// 从开始拢算起第几秒头落枕。
const LAND=GATHER.long+1.91
// 第几秒，手腕在哪，指尖、掌心、肘尖朝哪。写她左手的，照头的坐标：x 朝她左边，y 朝头顶，z 朝脸，从头心量起，单位米。右手左右对调。
// 手贴着脖子两侧，不往后脑勺中间伸：她头大手短，伸过去胳膊就绷直了。
const KEYS=[
 [.50,[.172,-.190,-.030],[-.62,.22,-.76],[-.62,.44,.66],[1,.30,.15]],
 [1.02,[.155,-.178,-.060],[-.70,.25,-.66],[-.55,.55,.60],[1,.55,.10]],
 [1.75,[.148,-.160,-.075],[-.70,.30,-.64],[-.52,.58,.60],[1,.60,.05]],
 [2.50,[.152,-.165,-.070],[-.70,.28,-.65],[-.52,.56,.62],[1,.45,.05]],
]
// 从第几秒松手。这时头发已经搭在枕头上，头离枕头还有十几厘米。
const LET=2.50
// 松开以后往外张开，落下来撑在身子两边的床面上。照屋里的方向写：x 从身子正中往她左边，y 是屋里多高，z 从胯往脚那边。
const BRACE=[
 [LET+.30,[.285,.605,-.190],[.35,-.25,.85],[.35,-.90,-.10],[1,.55,-.15]],
 [LET+.72,[.262,.354,-.095],[.40,-.06,.91],[0,-1,-.05],[1,.40,-.30]],
]
// 撑到第几秒才抬手去够被子，到第几秒够着。
const REACH=[LAND+.40,LAND+1.25]
// 圆滑地走过这几个点，k 是取哪一列。
function along(keys,k,t){
 const last=keys.length-1
 if(t<=keys[0][0])return V(...keys[0][k])
 if(t>=keys[last][0])return V(...keys[last][k])
 let i=0
 while(keys[i+1][0]<t)i++
 const a=keys[i],b=keys[i+1],h=b[0]-a[0],u=(t-a[0])/h,lean=(q,r)=>q&&q<last?(keys[q+1][k][r]-keys[q-1][k][r])/(keys[q+1][0]-keys[q-1][0])*h:0
 return V(...[0,1,2].map(r=>(2*u**3-3*u*u+1)*a[k][r]+(u**3-2*u*u+u)*lean(i,r)+(3*u*u-2*u**3)*b[k][r]+(u**3-u*u)*lean(i+1,r)))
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
const home=new Matrix4(),turn=new Quaternion()
/**
 * 手腕、手掌、肘尖就地改成 t 这一刻的样子：托着头发，松手以后撑着床。t 从开始拢算起，躺稳以后接着数，左手慢半拍。hips 是胯在屋里哪。
 * elbow 是 {to 肘尖朝哪, k 听几成}，kept 是还照这里做几成。返回这只手有几成照这里走，其中几成还在头发上。
 */
export function cradle(rig,t,side,hips,wrist,palm,elbow,kept){
 const n=side==='L'?1:-1,late=side==='L'?1:0
 const k=phase(t-.05*late,.02,.58)*(1-phase(t-.10*late,...REACH))*kept
 if(!k)return {k:0,hair:0}
 t-=.05*late
 const {Head}=rig.bones,off=phase(t,LET,LET+.55)
 Head.updateWorldMatrix(true,false)
 turn.setFromRotationMatrix(home.multiplyMatrices(Head.matrixWorld,restOf(rig)))
 const mirror=v=>V(n*v.x,v.y,v.z).applyQuaternion(turn),level=v=>V(n*v.x,v.y,v.z)
 const [at,fingers,face,to]=[1,2,3,4].map(c=>mirror(along(KEYS,c,t)))
 at.add(HEAD.clone().applyMatrix4(home))
 if(off){
  const [p,...ways]=[1,2,3,4].map(c=>level(along(BRACE,c,t)))
  at.lerp(V(hips.x+p.x,p.y,hips.z+p.z),off)
  ;[fingers,face,to].forEach((v,i)=>v.normalize().lerp(ways[i].normalize(),off))
 }
 fingers.normalize();to.normalize()
 face.addScaledVector(fingers,-face.dot(fingers)).normalize()
 // 从身前到脖子后面往外绕，不从头里穿过去。左手从被头远处过来，绕得大一点，不蹭下巴。
 wrist.lerp(at,k).addScaledVector(mirror(V(1,.1,.25)),(1-off)*(side==='L'?.115:.070)*Math.sin(Math.PI*k))
 // 离开床面时往上抬一点，从被头上面过去。
 wrist.y+=.03*off*Math.sin(Math.PI*k)
 palm.slerp(aim(side,[n*fingers.x,fingers.y,fingers.z],[n*face.x,face.y,face.z]).premultiply(rig.root.quaternion.clone().invert()),k)
 elbow.to=elbow.to.clone().normalize().lerp(to,k);elbow.k=Math.max(elbow.k,k)
 return {k,hair:k*(1-phase(t,LET,LET+.35))}
}
