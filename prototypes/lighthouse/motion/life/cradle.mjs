// 躺下以前先把头发拢起来：坐着，两手伸到脖子后面，手肘弯着往外撑，把两侧的头发收到手后面拢成一束，搭到枕头上，再慢慢往后靠。头落了枕，两手才从两边抽出来。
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
 [LAND-.25,[.152,-.165,-.070],[-.70,.28,-.65],[-.52,.56,.62],[1,.45,.05]],
 // 头落了枕，两手贴着枕头从脸的两边抽出来。
 [LAND+.28,[.165,-.165,-.055],[-.62,.30,-.72],[-.50,.48,.72],[1,.30,.10]],
 [LAND+.72,[.255,-.150,-.010],[-.62,.30,-.72],[-.45,.40,.80],[1,.10,.25]],
 [LAND+1.10,[.285,-.200,.100],[-.60,-.20,-.50],[-.75,-.10,.30],[1,-.2,.4]],
]
// 圆滑地走过这几个点，k 是取哪一列。
function along(k,t){
 const last=KEYS.length-1
 if(t<=KEYS[0][0])return V(...KEYS[0][k])
 if(t>=KEYS[last][0])return V(...KEYS[last][k])
 let i=0
 while(KEYS[i+1][0]<t)i++
 const a=KEYS[i],b=KEYS[i+1],h=b[0]-a[0],u=(t-a[0])/h,lean=(q,r)=>q&&q<last?(KEYS[q+1][k][r]-KEYS[q-1][k][r])/(KEYS[q+1][0]-KEYS[q-1][0])*h:0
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
 * 手腕、手掌、肘尖就地改成 t 这一刻托着头发的样子。t 从开始拢算起，躺稳以后接着数，左手慢半拍。
 * elbow 是 {to 肘尖朝哪, k 听几成}，kept 是还托着几成。返回这只手有几成在头发上。
 */
export function cradle(rig,t,side,wrist,palm,elbow,kept){
 const n=side==='L'?1:-1,late=side==='L'?1:0
 const k=phase(t-.05*late,.02,.58)*(1-phase(t-.10*late,LAND+.34,LAND+1.10))*kept
 if(!k)return 0
 t-=.05*late
 const {Head}=rig.bones
 Head.updateWorldMatrix(true,false)
 turn.setFromRotationMatrix(home.multiplyMatrices(Head.matrixWorld,restOf(rig)))
 const mirror=v=>V(n*v.x,v.y,v.z).applyQuaternion(turn)
 const at=mirror(along(1,t)).add(HEAD.clone().applyMatrix4(home)),fingers=mirror(along(2,t)).normalize(),face=mirror(along(3,t)),to=mirror(along(4,t)).normalize()
 face.addScaledVector(fingers,-face.dot(fingers)).normalize()
 // 从身前到脖子后面往外绕，不从头里穿过去。左手从被头远处过来，绕得大一点，不蹭下巴。
 wrist.lerp(at,k).addScaledVector(mirror(V(1,.1,.25)),(side==='L'?.115:.070)*Math.sin(Math.PI*k))
 palm.slerp(aim(side,[n*fingers.x,fingers.y,fingers.z],[n*face.x,face.y,face.z]).premultiply(rig.root.quaternion.clone().invert()),k)
 elbow.to=elbow.to.clone().normalize().lerp(to,k);elbow.k=Math.max(elbow.k,k)
 return k
}
