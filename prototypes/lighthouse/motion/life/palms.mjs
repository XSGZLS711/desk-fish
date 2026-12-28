// 坐在飘窗上时手搁在垫子上。手腕照动作走，垫面却会塌、会颠，外面一圈比坑边高，毯子又厚一截，光照动作走，手指会埋进去压成薄薄一片。
// 每一帧量手的皮肤比垫面低多少：左手撑着，掌根低了把手腕抬起来，手指低了把手掌往上翘平；右手指尖点着毯子，整只抬起来。
import {Quaternion,SkinnedMesh,Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {outline} from '@desk/hands/touch.mjs'
import {stools} from './cushion.mjs'
const V=()=>new Vector3(),Q=()=>new Quaternion()
const {max,min,sqrt,atan2}=Math
// 手离垫面留这么多，中间隔着裙边。离手腕这么近的算掌根。快碰到的时候提前这么多开始收，不一下子顿住。单位米。
const OVER=.004,HEEL=.035,EARLY=.006
// 低了 k 就抬 k，差一点碰到时先慢慢抬起来。
const soft=k=>k>EARLY?k:k>-EARLY?(k+EARLY)**2/(4*EARLY):0
const world=(b,q)=>b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q))
/** 手腕挪到 to，手掌照 palm 摆，肘弯在原来那一面。 */
export function moveWrist(rig,side,to,palm){
  const [upper,fore,hand]=['UpperArm','Forearm','Hand'].map(n=>rig.bones[n+side]),[s,e,h]=[upper,fore,hand].map(b=>b.getWorldPosition(V()))
  const a=s.distanceTo(e),b=e.distanceTo(h),axis=to.clone().sub(s),d=min(axis.length(),.999*(a+b)),out=e.clone().sub(s)
  axis.normalize()
  const along=(a*a+d*d-b*b)/(2*d)
  out.addScaledVector(axis,-axis.dot(out)).normalize().multiplyScalar(sqrt(max(0,a*a-along*along))).addScaledVector(axis,along).add(s)
  const aim=(bone,from,mid,now)=>world(bone,bone.getWorldQuaternion(Q()).premultiply(Q().setFromUnitVectors(mid.clone().sub(from).normalize(),now.clone().normalize())))
  aim(upper,s,e,out.clone().sub(s))
  upper.updateWorldMatrix(false,true)
  const elbow=fore.getWorldPosition(V()),wrist=hand.getWorldPosition(V())
  aim(fore,elbow,wrist,axis.multiplyScalar(d).add(s).sub(elbow))
  fore.updateWorldMatrix(false,true)
  world(hand,palm)
  hand.updateWorldMatrix(false,true)
}
/** 一只手搁在软的东西上。sunk 给出屋里一点陷了多深；amount 是听几成；tilt 是手指低了时手掌翘起来补几成，剩下的整只抬。 */
function lay(rig,side,amount,tilt,sunk){
  if(!amount)return
  const mesh=rig.root.getObjectByName(side==='L'?'31__左臂和手':'30__右臂和手'),hand=rig.bones['Hand'+side],middle=rig.bones['Middle01'+side],p=V()
  const spots=(rig.palmspots??={})[side]??=outline(mesh,/^(Hand|Thumb|Index|Middle|Ring|Little)/)
  for(let pass=0;pass<2;pass++){
    mesh.updateMatrixWorld(true)
    const wrist=hand.getWorldPosition(V()),ahead=middle.getWorldPosition(V()).sub(wrist).setY(0).normalize(),low=[]
    for(const i of spots){
      // 不经过垫子那一层，不然陷进去的早被顶平了，量不出来。
      SkinnedMesh.prototype.getVertexPosition.call(mesh,i,p).applyMatrix4(mesh.matrixWorld)
      const k=sunk(p)+OVER
      if(k>-EARLY)low.push([amount*soft(k),p.sub(wrist).dot(ahead)])
    }
    if(!low.length)return
    const all=max(...low.map(([k])=>k)),heel=max(0,...low.map(([k,far])=>far<HEEL?k:0)),up=heel+(all-heel)*(1-tilt)
    const turn=max(0,...low.map(([k,far])=>far<HEEL?0:atan2(k-up,far)))
    wrist.y+=up
    moveWrist(rig,side,wrist,hand.getWorldQuaternion(Q()).premultiply(Q().setFromAxisAngle(V().crossVectors(ahead,V().set(0,1,0)),turn)))
  }
}
/** s 是飘窗上的动作，on 是上一格垫子的样子。去拿书以后手不在垫子上，不管。 */
export function onPad(rig,s,on){
  if(on?.site!=='window'||!on.press)return
  const seat=stools.window(on),sunk=p=>seat.deep(p.x,p.z)>0?seat.top(p.x,p.z)-p.y:-1
  lay(rig,'L',1-phase(s.at,5.26,5.9),1,sunk)
  lay(rig,'R',1-phase(s.at,5.61,6.2),0,sunk)
}
// 两手搭在腿上，坐稳的时候指根比底下那截腿骨高这么多。
const LAP=.114
/** 坐在画凳上两手搭在腿上。转过身去的时候两脚轮着挪，膝盖一抬，搭着的手跟着抬。 */
export function onLap(rig,seat){
  const one=rig.root.scale.y,at=name=>rig.root.worldToLocal(rig.bones[name].getWorldPosition(V())).multiplyScalar(one)
  for(const side of ['L','R']){
    const a=at('Thigh'+side),b=at('Shin'+side).sub(a),p=at('Middle01'+side).sub(a)
    // 腿还没放平的时候手没搭着，不管。
    const flat=sqrt(b.x*b.x+b.z*b.z),high=soft(LAP-p.y+b.y*(p.x*b.x+p.z*b.z)/(flat*flat))*seat.lift*seat.fold*phase(flat/b.length(),.7,.95)
    if(!high)continue
    const hand=rig.bones['Hand'+side],to=hand.getWorldPosition(V())
    to.y+=high
    moveWrist(rig,side,to,hand.getWorldQuaternion(Q()))
  }
}
