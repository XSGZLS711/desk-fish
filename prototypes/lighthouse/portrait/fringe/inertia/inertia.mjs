// 独立试演。用原发束沿程坐标分配弯曲量，不改母版位置、法线、骨骼权重或静态造型。
import * as T from 'three'

// 两种弯曲刚度。大束形变较小，细缕稍后落回。每项依次为通道、尖端活动度、固定段长度。
export const braid={
  Forelock:[0,.84,.47], Parting:[0,.93,.52], WestVeil:[0,.44,.57], EastVeil:[0,.42,.59],
  EastReturn:[0,.61,.54], WestFan:[0,.17,.68], EastFan:[0,.16,.68],
  Air:[2,.38,.49], Lift:[2,.32,.53], PartedSilk:[2,1,.45],
  EastLight:[2,.46,.49], WestWhisper:[2,.83,.46],
  EastBreeze:[2,.32,.47], WestBreeze:[2,.35,.45], FlyWest:[2,.18,.54], FlyEast:[2,.21,.57]
}
export const keys=['拂过_横','拂过_抬','回丝_横','回丝_抬']

// 相对形态键。局部 1 单位为 200 mm，头部表面的左右弧度会让横移略带前后量。
// 端点为悬臂梁位移曲线。根部斜率为 0，同一截面上使用同一沿程因子。
function targets(geometry,part){
  const p=geometry.attributes.position
  const out=keys.map(key=>{
    const d=new T.BufferAttribute(new Float32Array(p.count*3),3)
    d.name=key
    return d
  })
  let offset=0,seen=0
  part.traverse(obj=>{
    if(!obj.isMesh||obj.name==='fringe_Whispers')return
    const {position:r,uv}=obj.geometry.attributes
    const spec=braid[obj.name.slice('fringe_'.length)]
    if(spec){
      const [j,m,start]=spec
      for(let i=0;i<r.count;i++){
        const n=i+offset
        if(p.getX(n)!==r.getX(i)||p.getY(n)!==r.getY(i)||p.getZ(n)!==r.getZ(i))throw Error('试演的发束排列不符')
        const s=Math.max(0,(1-uv.getY(i)-start)/(1-start))
        const w=m*.5*s*s*(3-s)/200
        const x=r.getX(i),a=1/Math.sqrt(1+.38*x*x)
        const span=j===2?14.6:7.34
        const slope=obj.name==='fringe_PartedSilk'?-.37:.085*x
        out[j].setXYZ(n,w*a*span,w*slope*span,-w*a*.57*x*span)
        const depth=j===2?8.92:5.41
        out[j+1].setXYZ(n,w*.15*x*depth,w*(j===2?.78:.44)*depth,w*depth)
      }
      seen++
    }
    offset+=r.count
  })
  if(offset!==p.count||seen!==Object.keys(braid).length)throw Error('试演的原生 UV 或发束不完整')
  return out
}

// 由真实头部运动激励的阻尼弹簧。x 为尖端相对位移，v 为绝对速度。
// x'=v-u，v'=-k*x-c*v+c_rel*u。在每段匀速输入下解析积分，停止后自动回落。
// 重力对短悬段的回复刚度随头顶朝上分量变化。弯曲刚度将平衡位固定在梳理后的原形。
function spring(stiffness,free,zeta,drive,limit){
  let x=0,v=0
  return {
    step(dt,speed,up){
      const k=stiffness+9.81*up/free,freq=Math.sqrt(k)
      const h=zeta*freq,b=Math.sqrt(k-h*h)
      const u=drive*speed,rest=-.75*h*u/k
      const pos=x-rest,vel=v-u
      const decay=Math.exp(-h*dt),cos=Math.cos(b*dt),sin=Math.sin(b*dt)/b
      x=rest+decay*((cos+h*sin)*pos+sin*vel)
      v=u+decay*((cos-h*sin)*vel-sin*k*pos)
      if(Math.abs(u)+Math.abs(x)+Math.abs(v)<1e-7)x=v=0
      const strain=x/limit
      return Math.tanh(strain)*strain**2/(strain**2+.127**2)
    },
    reset(){x=v=0}
  }
}

export function trial(hair,part){
  if(!hair||!part||hair.userData.follow||hair.geometry.morphAttributes.position)throw Error('试演需使用未修改的 V5 实例')
  const original=hair.geometry,weights=hair.morphTargetInfluences,names=hair.morphTargetDictionary
  const sk=hair.skeleton,j=sk.bones.findIndex(b=>b.name==='Head')
  const geometry=original.clone()
  geometry.morphAttributes.position=targets(original,part)
  geometry.morphTargetsRelative=true
  hair.geometry=geometry
  hair.updateMorphTargets()
  const now=hair.morphTargetInfluences
  const axes=[
    spring(324,.094,.59,.52,.00734),spring(324,.094,.59,.51,.00541),
    spring(138,.109,.49,.71,.0146),spring(138,.109,.49,.76,.00892)
  ]
  const pose=new T.Matrix4(),prev=new T.Vector3(),point=new T.Vector3(),travel=new T.Vector3()
  const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3()
  let last,disposed=false
  function reset(){
    last=undefined
    now.fill(0)
    for(const a of axes)a.reset()
  }
  function follow(time){
    if(disposed)return
    if(!Number.isFinite(time)){reset();return}
    const dt=time-last
    if(dt===0)return
    pose.multiplyMatrices(sk.bones[j].matrixWorld,sk.boneInverses[j])
    point.set(0,1.24,1.30).applyMatrix4(pose)
    travel.subVectors(point,prev)
    if(last===undefined||dt<0||dt>.15||travel.lengthSq()>.25*.25){
      reset()
    }else{
      pose.extractBasis(x,y,z)
      const up=Math.max(0,y.normalize().y)
      const right=travel.dot(x.normalize())/dt
      const back=(travel.dot(z.normalize())+.65*travel.dot(y))/dt
      for(let i=0;i<4;i++){
        const k=axes[i].step(dt,i%2?back:right,up)
        // 内摆受额面支撑，外摆自由，不向下压住眉眼。
        now[i]=i%2&&k<0?k/(1-2.75*k):k
      }
    }
    prev.copy(point);last=time
  }
  function dispose(){
    if(disposed)return
    reset()
    disposed=true
    delete hair.userData.follow
    hair.geometry=original
    hair.morphTargetDictionary=names
    hair.morphTargetInfluences=weights
    geometry.dispose()
  }
  hair.userData.follow=follow
  return {follow,reset,dispose}
}
