// 长发的物理。每列七节骨头用 three-vrm 的弹簧骨推动，虚拟形象的头发通用这一套。
// 站直不动时重力和弹力正好抵消，头发就是模型捏好的样子。低头、转身时自己找位置，碰到家具以后怎么让见 drape.mjs。
import * as T from 'three'
import {VRMSpringBoneJoint as Joint,VRMSpringBoneLimitCone as Cone,VRMSpringBoneManager as Manager} from '@desk/spike3d/vendor/three-vrm-springbone.module.js'
import {solids,furniture} from './obstacles.mjs'
import {drape} from './drape.mjs'
const {hypot,max,sqrt,sin,cos,exp,abs,ceil,round,PI}=Math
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
// 坐下以后发尾挨着家具，平时那点漂只留这几成，用这么多秒收放。
const seated=.3,calm=.8
// 搭在家具上的卷束压到原来的一半厚，用这么多秒压下去。
const flat=.55,press=.25
// skeleton 的第一根骨头是头，后面按列排，每列从发根到发梢。tips 是最末一节骨头到发尾的位移。
// drift 是站着不动时发尾自己漂开多少米，像在水里一样，水波从一边走到另一边。
export function springs(rig,{bones:[head,...bones],boneInverses:[,...inverses]},{columns,rows,tips},layout,drift=0){
  const n=bones.length,solid=solids(rig,layout)
  // 惯性只算身子以内的晃动。整个人往前走、转身时的风另外加，走得稳就飘得稳，不会一步一甩。
  const pace=new T.Object3D(),down=new T.Vector3(0,-1,0)
  const rests=bones.map(bone=>bone.quaternion.clone())
  const ends=bones.map((bone,i)=>{
    if((i+1)%rows)return bones[i+1]
    const tip=new T.Object3D()
    tip.position.set(...tips[(i+1)/rows-1])
    bone.add(tip)
    return tip
  })
  const axes=ends.map(end=>end.position.clone().normalize())
  // 每一节都弯同样多时，发尾挪开的总长，按米算。
  const levers=columns.map((_,c)=>rig.root.scale.x*Array.from({length:rows},(_,k)=>(rows-k)*ends[c*rows+k].position.length()).reduce((a,b)=>a+b))
  const manager=new Manager()
  const joints=bones.map((bone,i)=>{
    const c=(i-i%rows)/rows,k=i%rows,spring=stiffness[k]*(abs(columns[c])>80?1.15:1)
    // 弹力和重力合起来要正好指着捏好的走向，由此反推弹力该指向哪里。
    const along=axes[i].dot(down)
    const pull=gravity*along+sqrt(max(0,gravity**2*(along**2-1)+spring**2))
    const aim=axes[i].clone().multiplyScalar(pull).addScaledVector(down,-gravity).normalize()
    bone.quaternion.setFromUnitVectors(axes[i],aim).premultiply(rests[i])
    const joint=new Joint(bone,ends[i],{hitRadius:thickness[k]},solid.group)
    joint.center=pace
    joint.limit=new Cone({angle:widest})
    joint.spring=spring
    joint.drag=drag[k]
    manager.addJoint(joint)
    return joint
  })
  rig.root.updateWorldMatrix(true,true)
  manager.setInitState()
  const lay=drape(joints,{columns,rows,center:pace,head,colliders:solid.body,faces:furniture(layout)})
  // away 是整头头发由 lying.mjs 或 nook.mjs 摆着，这里不用躲家具，lying 是躺下了几成。
  let clock,last=step,spin=0,facing=0,away=false,lying=0,loose=1
  const at=new T.Vector3(),was=new T.Vector3(),air=new T.Vector3()
  // 每一节指着哪边，和左右两列的平均差多少。捏好的样子里本来就有的差别按头的朝向记下来，不算在内。
  const heading=new Float32Array(3*n),apart=new Float32Array(3*n),usual=new Float32Array(3*n)
  function compare(){
    for(let i=0;i<n;i++)for(let j=3*i;j<3*i+3;j++)
      apart[j]=(i<rows?0:heading[j-3*rows]-heading[j])+(i>=n-rows?0:heading[j+3*rows]-heading[j])
  }
  const whole=new T.Quaternion()
  rests.forEach((rest,i)=>{
    if(i%rows===0)whole.identity()
    axes[i].clone().applyQuaternion(whole.multiply(rest)).toArray(heading,3*i)
  })
  compare()
  usual.set(apart)
  // 第 c 列第 k 节此刻被水波往哪边带：顺着后脑勺往两边的多，朝外朝里的少。按弹力的几成写进 wave。
  const wave=[0,0]
  function current(t,c,k){
    const q=T.MathUtils.degToRad(columns[c]),a=1.25*t-1.1*q-.42*k,power=loose*drift/levers[c],yaw=rig.root.rotation.y
    const side=power*(.62*sin(a)+.38*sin(1.7*a+2.3*c)),out=.45*power*sin(.8*a+1.9*c)
    // 在她身上的方向，再转到屋里。
    const x=side*cos(q)+out*sin(q),z=side*sin(q)-out*cos(q)
    wave[0]=x*cos(yaw)+z*sin(yaw);wave[1]=z*cos(yaw)-x*sin(yaw)
  }
  // 一帧一步，步长跟着帧间隔走：力按时间平方缩放，速度按前后两步的比例换算。
  function advance(dt,t=0){
    const u=dt/step,v=dt/last
    solid.ease(dt,lying)
    for(let i=0;i<n;i++){
      const e=bones[i].matrixWorld.elements,{x,y,z}=axes[i]
      const a=e[0]*x+e[4]*y+e[8]*z,b=e[1]*x+e[5]*y+e[9]*z,c=e[2]*x+e[6]*y+e[10]*z,m=hypot(a,b,c)
      heading[3*i]=a/m;heading[3*i+1]=b/m;heading[3*i+2]=c/m
    }
    compare()
    const h=head.matrixWorld.elements,keep=1/hypot(h[0],h[1],h[2])
    for(let i=0;i<n;i++){
      const {settings,spring,drag,limit}=joints[i],e=bones[i].matrixWorld.elements,j=3*i
      // 每一节自己的风：往前走的速度，加上转身时绕着身子扫过去的速度。
      const x=air.x+swirl*spin*(e[14]-at.z),z=air.z-swirl*spin*(e[12]-at.x),flow=hypot(x,z)
      const gust=flow>1e-4?wind*flow**(power-1):0
      current(t,(i-i%rows)/rows,i%rows)
      const p=usual[j]*keep,q=usual[j+1]*keep,w=usual[j+2]*keep
      const force=settings.gravityDir.set(
        link/2*(apart[j]-h[0]*p-h[4]*q-h[8]*w)-x*gust+spring*wave[0],
        link/2*(apart[j+1]-h[1]*p-h[5]*q-h[9]*w)-gravity,
        link/2*(apart[j+2]-h[2]*p-h[6]*q-h[10]*w)-z*gust+spring*wave[1])
      settings.gravityPower=force.length()*u
      force.normalize()
      settings.stiffness=spring*u
      settings.dragForce=1-(1-drag)**u*v
      // 贴着家具的几列转得开，不受平时的限制。
      limit.angle=widest+(PI-widest)*lay.live[(i-i%rows)/rows]
    }
    manager.update(dt)
    lay.step(dt,away,abs(spin))
    last=dt
  }
  // 头发平摊在家具上时，卷束被自己压扁：沿着原来朝外的方向收薄，发尾不会一片片竖起来。
  const binds=inverses.map(m=>m.clone()),flatness=new Float32Array(n),want=new Float32Array(n),squash=new T.Matrix4()
  function flatten(k){
    for(let i=0;i<n;i++)want[i]=lay.pressed(i)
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
    manager.reset();lay.reset()
    for(let i=0;i<150;i++)advance(step,clock)
    flatten(1)
  }
  function follow(time,seat,taken=false){
    away=taken;lying=seat?.recline||0
    const dt=time-clock
    clock=time
    if(!(dt>=0&&dt<=.6)){loose=seat?seated:1;settle();return}
    if(dt<1e-6)return
    loose+=((seat?seated:1)-loose)*(1-exp(-dt/calm))
    anchor()
    // 每秒两米封顶，换场时位置跳一下不会变成一阵大风。
    const x=(at.x-was.x)/dt,z=(at.z-was.z)/dt,fast=max(1,hypot(x,z)/2),k=1-exp(-dt/lag)
    air.x+=(x/fast-air.x)*k;air.z+=(z/fast-air.z)*k
    // 朝向从半圈跳到负半圈时只算转过的那一点，不当成一阵大风。
    const turned=rig.root.rotation.y-facing
    spin+=((turned-2*PI*round(turned/(2*PI)))/dt-spin)*k
    was.copy(at);facing=rig.root.rotation.y
    const parts=ceil(dt/.034)
    for(let i=1;i<=parts;i++)advance(dt/parts,time-dt+i*dt/parts)
    flatten(1-exp(-dt/press))
  }
  return {follow}
}
