// 长发的物理。每列七节骨头用 three-vrm 的弹簧骨推动，虚拟形象的头发通用这一套。
// 站直不动时重力和弹力正好抵消，头发就是模型捏好的样子。低头、转身、坐下、躺下时自己找位置。
import * as T from 'three'
import {VRMSpringBoneJoint as Joint,VRMSpringBoneLimitCone as Cone,VRMSpringBoneManager as Manager} from '@desk/spike3d/vendor/three-vrm-springbone.module.js'
import {obstacles} from './obstacles.mjs'
import {parting} from './parting.mjs'
const {hypot,max,sqrt,sin,cos,exp,abs,ceil}=Math
const smooth=T.MathUtils.smoothstep
// 下面的弹力、阻力和重力都按六十分之一秒一步给，从后颈到发梢逐节变软，粗细单位是米。
const step=1/60
const stiffness=[.62,.50,.40,.33,.28,.25,.23],drag=[.36,.34,.32,.31,.30,.30,.30],thickness=[.012,.018,.024,.030,.034,.036,.036]
const gravity=.17,widest=T.MathUtils.degToRad(62)
// 往前走时迎面的风，走得越快越大。转身时头发往后拖，取走同样快时的一半。风比身子慢这么多秒跟上。
const wind=.14,power=1.9,swirl=.5,lag=.17
// 身子上下颠，九成不传给头发。
const bob=.9
// 挨着的几列往一处走，整片头发一起摆，不会各甩各的把中间扯长。
const link=.3
// 躺下和起身那一下多加的阻力，压在背后的几束慢慢滑出来，不会弹出来。
const sticky=.6
// 平摊着的卷束压到原来的三成厚，用这么多秒压下去。
const flat=.30,press=.25
// skeleton 的第一根骨头是头，后面按列排，每列从发根到发梢。tips 是最末一节骨头到发尾的位移。
export function springs(rig,{bones:[head,...bones],boneInverses:[,...inverses]},{columns,rows,tips},layout){
  const n=bones.length,{groups,ease}=obstacles(rig,layout,columns)
  // 惯性只算身子以内的晃动。整个人往前走、转身时的风另外加，走得稳就飘得稳，不会一步一甩。
  const pace=new T.Object3D(),down=new T.Vector3(0,-1,0)
  // 每节骨头外面套一个不受力的节点，躺下拨开时转它，弹簧仍在里面自己晃。
  const combs=bones.map(bone=>{
    const comb=new T.Object3D()
    comb.position.copy(bone.position);comb.quaternion.copy(bone.quaternion)
    bone.parent.add(comb);comb.add(bone)
    bone.position.set(0,0,0);bone.quaternion.identity()
    return comb
  })
  const rests=combs.map(comb=>comb.quaternion.clone())
  const ends=bones.map((bone,i)=>{
    if((i+1)%rows)return combs[i+1]
    const tip=new T.Object3D()
    tip.position.set(...tips[(i+1)/rows-1])
    bone.add(tip)
    return tip
  })
  const axes=ends.map(end=>end.position.clone().normalize())
  const manager=new Manager()
  const joints=bones.map((bone,i)=>{
    const c=(i-i%rows)/rows,k=i%rows,spring=stiffness[k]*(abs(columns[c])>80?1.15:1)
    // 弹力和重力合起来要正好指着捏好的走向，由此反推弹力该指向哪里。
    const along=axes[i].dot(down)
    const pull=gravity*along+sqrt(max(0,gravity**2*(along**2-1)+spring**2))
    const aim=axes[i].clone().multiplyScalar(pull).addScaledVector(down,-gravity).normalize()
    bone.quaternion.setFromUnitVectors(axes[i],aim)
    const joint=new Joint(bone,ends[i],{hitRadius:thickness[k]},groups[c])
    joint.center=pace
    joint.limit=new Cone({angle:widest})
    joint.spring=spring
    joint.drag=drag[k]
    manager.addJoint(joint)
    return joint
  })
  rig.root.updateWorldMatrix(true,true)
  manager.setInitState()
  const turns=parting(axes,columns,rows)
  let clock,last=step,spin=0,facing=0,lying=0
  const at=new T.Vector3(),was=new T.Vector3(),air=new T.Vector3()
  // 每一节指着哪边，和左右两列的平均差多少。捏好的样子里本来就有的差别按头的朝向记下来，不算在内。
  const heading=new Float32Array(3*n),apart=new Float32Array(3*n),usual=new Float32Array(3*n)
  const half=columns.findIndex(q=>q>=0)*rows
  function compare(){
    // 躺下时头发从中间分开，分缝两边各走各的。
    const seam=1-lying
    for(let i=0;i<n;i++){
      const l=i<rows?0:i>=half&&i<half+rows?seam:1,r=i>=n-rows?0:i<half&&i>=half-rows?seam:1
      for(let j=3*i;j<3*i+3;j++)apart[j]=(l&&l*(heading[j-3*rows]-heading[j]))+(r&&r*(heading[j+3*rows]-heading[j]))
    }
  }
  const whole=new T.Quaternion()
  rests.forEach((rest,i)=>{
    if(i%rows===0)whole.identity()
    axes[i].clone().applyQuaternion(whole.multiply(rest)).toArray(heading,3*i)
  })
  compare()
  usual.set(apart)
  // 一帧一步，步长跟着帧间隔走：力按时间平方缩放，速度按前后两步的比例换算。
  function advance(dt){
    const u=dt/step,v=dt/last
    ease(dt,lying)
    for(let i=0;i<n;i++){
      const e=bones[i].matrixWorld.elements,{x,y,z}=axes[i]
      const a=e[0]*x+e[4]*y+e[8]*z,b=e[1]*x+e[5]*y+e[9]*z,c=e[2]*x+e[6]*y+e[10]*z,m=hypot(a,b,c)
      heading[3*i]=a/m;heading[3*i+1]=b/m;heading[3*i+2]=c/m
    }
    compare()
    const h=head.matrixWorld.elements,keep=(1-lying)/hypot(h[0],h[1],h[2]),free=1-4*sticky*lying*(1-lying)
    for(let i=0;i<n;i++){
      const {settings,spring,drag}=joints[i],e=bones[i].matrixWorld.elements,j=3*i
      // 每一节自己的风：往前走的速度，加上转身时绕着身子扫过去的速度。
      const x=air.x+swirl*spin*(e[14]-at.z),z=air.z-swirl*spin*(e[12]-at.x),flow=hypot(x,z)
      const gust=flow>1e-4?wind*flow**(power-1):0
      const p=usual[j]*keep,q=usual[j+1]*keep,w=usual[j+2]*keep
      const force=settings.gravityDir.set(
        link/2*(apart[j]-h[0]*p-h[4]*q-h[8]*w)-x*gust,
        link/2*(apart[j+1]-h[1]*p-h[5]*q-h[9]*w)-gravity,
        link/2*(apart[j+2]-h[2]*p-h[6]*q-h[10]*w)-z*gust)
      settings.gravityPower=force.length()*u
      force.normalize()
      settings.stiffness=spring*u
      settings.dragForce=1-((1-drag)*free)**u*v
    }
    manager.update(dt)
    last=dt
  }
  // 头发平摊在坐垫或床上时，卷束被自己压扁：沿着原来朝外的方向收薄，发尾不会一片片竖起来。走着跑着飘平了不算。
  const binds=inverses.map(m=>m.clone()),flatness=new Float32Array(n),want=new Float32Array(n),squash=new T.Matrix4()
  function flatten(k){
    const still=1-smooth(hypot(air.x,air.z)+.2*abs(spin),.08,.35)
    for(let i=0;i<n;i++)want[i]=still*smooth(hypot(heading[3*i],heading[3*i+2]),.80,.96)
    for(let i=0;i<n;i++){
      const r=i%rows,to=.25*(r?want[i-1]:0)+.5*want[i]+.25*want[r<rows-1?i+1:i]
      if(abs(to-flatness[i])<1e-4)continue
      flatness[i]+=(to-flatness[i])*k
      const q=T.MathUtils.degToRad(columns[(i-r)/rows]),x=sin(q),z=-cos(q),s=(flat-1)*flatness[i]
      squash.set(1+s*x*x,0,s*x*z,0, 0,1,0,0, s*x*z,0,1+s*z*z,0, 0,0,0,1)
      inverses[i].multiplyMatrices(squash,binds[i])
    }
  }
  function anchor(){
    rig.bones.Hips.getWorldPosition(at)
    pace.matrixWorld.makeRotationY(rig.root.rotation.y).setPosition(at.x,at.y*bob,at.z)
  }
  // 刚出场，或者时钟跳了一段：就地落好，不从别处甩过来。
  function settle(){
    anchor()
    was.copy(at);air.set(0,0,0);last=step;spin=0;facing=rig.root.rotation.y
    manager.reset()
    for(let i=0;i<150;i++)advance(step)
    flatten(1)
  }
  const none=new T.Quaternion()
  function follow(time,recline=0){
    const lie=smooth(recline,.12,.85)
    if(lie!==lying){
      lying=lie
      combs.forEach((comb,i)=>comb.quaternion.copy(rests[i]).multiply(none.identity().slerp(turns[i],lying)))
    }
    const dt=time-clock
    clock=time
    if(!(dt>=0&&dt<=.6)){settle();return}
    if(dt<1e-6)return
    anchor()
    // 每秒两米封顶，换场时位置跳一下不会变成一阵大风。
    const x=(at.x-was.x)/dt,z=(at.z-was.z)/dt,fast=max(1,hypot(x,z)/2),k=1-exp(-dt/lag)
    air.x+=(x/fast-air.x)*k;air.z+=(z/fast-air.z)*k
    spin+=((rig.root.rotation.y-facing)/dt-spin)*k
    was.copy(at);facing=rig.root.rotation.y
    const parts=ceil(dt/.034)
    for(let i=0;i<parts;i++)advance(dt/parts)
    flatten(1-exp(-dt/press))
  }
  return {follow}
}
