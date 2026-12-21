// 主束、耳侧薄绺和梢端回丝是一条有根的发辫。骨架决定大弧，新添三段只分担相对惯性。
// 形态在蒙皮前生效，桌面、枕垫与阴影使用落座后的同一组终点。
import * as T from 'three'
const {min,max,sin,cos,tanh,exp,sqrt,abs}=Math
const smooth=T.MathUtils.smoothstep
function lace(source,side) {
  const g=source.geometry,{position:p,uv}=g.attributes
  const n=p.count,skin=new Uint16Array(n*4),weights=new Float32Array(n*4)
  const indices=Object.fromEntries(side.skeleton.bones.map((b,i)=>[b.name,i]))
  // 同一组 UV 小数部分表示沿梢的进度，整数部分索引原生控制笼的发束。
  for(let j=0;j<n;j++){
    const x=p.getX(j),y=p.getY(j)*200,tag=Math.floor(uv.getX(j)),k=tag%12
    const head=tag>=24||k===11?1:smooth(y,k<5?38:16,k<5?262:240)
    const curl=(1-head)*smooth(k<5?165-y:44-y,0,k<5?165:174)*[1,.88,.99,.96,.93,.91,.85,.71,.28,0,0,0][k]
    const slow=(1-head-curl)*smooth(20-y,0,255)
    skin.set([indices.Head,indices.Hair,indices.HairEnd,x>0?indices.CurlL:indices.CurlR],j*4)
    weights.set([head,max(0,1-head-curl-slow),slow,curl],j*4)
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(skin,4))
  g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  const o=new T.SkinnedMesh(g,side.material)
  o.name='游丝 · 耳后与发尾'
  o.frustumCulled=false;o.castShadow=o.receiveShadow=true
  o.bind(side.skeleton,side.bindMatrix)
  side.parent.add(o)
  return o
}
function bend(o){
  const g=o.geometry,{position:p,uv}=g.attributes,count=p.count
  const wisp=o.name.startsWith('游丝'),side=/^(11|14)__/.test(o.name),cheek=/^(03|07)__/.test(o.name)
  const targets=g.morphAttributes.position??=[]
  const start=targets.length
  const bends=['侧拂','回卷','浮起','延迟'].map(name=>{
    const b=new T.BufferAttribute(new Float32Array(count*3),3)
    b.name='灯塔 · '+name;targets.push(b);return b
  })
  for(let i=0;i<count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),s=Math.sign(x)
    let t=smooth(.98-y,0,side?1.72:2.7),power=side?.81:1
    let layer=smooth(-z,.21,1.47)
    if(cheek){
      t=smooth(1.06-y,.15,1.05)*smooth(abs(x),.47,.94)
      power=.178;layer=.22
    }
    if(wisp){
      const tag=Math.floor(uv.getX(i)),seed=tag%12
      t=smooth(uv.getX(i)-tag,.046,.764)
      power=tag>=24?.246:seed===11?.185:(1.04+.27*sin(1.693*tag))
      layer=.5+.47*sin(2.18*tag)
    }
    const sweep=power*t*(.51+.49*layer),wave=t*t*power
    bends[0].setXYZ(i,.135*sweep,-.021*sweep*x,.038*sweep*x)
    bends[1].setXYZ(i,.067*s*wave,.064*wave,-.149*wave)
    bends[2].setXYZ(i,.038*s*wave,.081*wave,-.045*sweep)
    bends[3].setXYZ(i,.105*wave*(.74+.26*layer),-.019*x*wave,.047*x*wave)
  }
  g.morphAttributes.position=targets
  g.morphTargetsRelative=true
  o.updateMorphTargets()
  return (x,z,y,lag,haze)=>{
    const w=o.morphTargetInfluences
    w[start]=x;w[start+1]=z;w[start+2]=y;w[start+3]=lag+haze*(side?.7:wisp?1.:.32)
  }
}
export function spring(freq,zeta){
  let x=0,v=0
  const h=freq*zeta,b=sqrt(freq*freq-h*h)
  // 解析解。无论浏览器以 12 Hz 还是 60 Hz 更新，停步后都在相同时间回落。
  return (dt,target)=>{
    if(!dt){x=v=0;return 0}
    const u=x-target,d=exp(-h*dt),a=sin(b*dt)/b,c=cos(b*dt)
    x=target+d*((c+h*a)*u+a*v)
    v=d*((c-h*a)*v-a*freq*freq*u)
    return x
  }
}
export function trail(rig,source,side){
  if(!source)return
  const wisp=lace(source,side)
  const drives=[]
  rig.root.traverse(o=>{
    if(!o.isSkinnedMesh||!(o===wisp||/^(00|01|03|04|07|11|14|22)__/.test(o.name)))return
    drives.push(bend(o))
  })
  const xy=spring(13.2,.52),back=spring(12.2,.54),up=spring(16.6,.52),last=spring(8.26,.45)
  const prev=new T.Vector3()
  let stamp,theta,angle
  const paint=rig.expression
  rig.expression=a=>{
    paint(a)
    const k=a.stream
    if(!k||stamp===k.time)return
    const {time,p,yaw,seat,activity,run}=k
    const heading=yaw+.76*a.yaw
    let dt=time-stamp
    if(!(dt>0&&dt<.24)||p.distanceToSquared(prev)>.28)dt=0
    const dx=p.x-prev.x,dz=p.z-prev.z
    const spin=dt?Math.atan2(sin(heading-theta),cos(heading-theta))/dt:0
    const lateral=dt?(dx*cos(yaw)-dz*sin(yaw))/dt:0
    const fwd=dt?(dx*sin(yaw)+dz*cos(yaw))/dt:0
    const vertical=dt?(p.y-prev.y)/dt:0
    const pitch=dt?(a.pitch-angle)/dt:0
    const pull=tanh(.47*spin-2.35*lateral)
    const drift=xy(dt,pull),tail=last(dt,pull)
    const wave=back(dt,tanh(1.18*fwd+.32*pitch+.113*abs(spin)+.48*run))
    const lift=up(dt,tanh(-3.18*vertical+.39*activity))
    const scale=(1-.64*seat)*(1+.23*run)
    const air=scale*(.111+.057*activity)*sin(2.13*time-.8)*cos(.81*time)
    for(const move of drives)move(scale*drift,scale*wave,scale*lift,scale*tail,air)
    prev.copy(p);stamp=time;theta=heading;angle=a.pitch
  }
}
