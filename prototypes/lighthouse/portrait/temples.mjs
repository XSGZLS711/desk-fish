// 两侧贴腮的鬓角根在头上，头一动，梢头慢半拍跟过去。背后的长发另有弹簧骨，见 portrait/hair。
// 形态在蒙皮前生效，桌面、枕垫与阴影使用落座后的同一组终点。
import * as T from 'three'
const {sin,cos,tanh,exp,sqrt,abs}=Math
const smooth=T.MathUtils.smoothstep
function bend(o){
  const g=o.geometry,p=g.attributes.position,count=p.count,right=o.name.startsWith('07__')
  const targets=g.morphAttributes.position??=[]
  const start=targets.length
  const bends=['侧拂','回卷','浮起','延迟',...right?['垂落']:[]].map(name=>{
    const b=new T.BufferAttribute(new Float32Array(count*3),3)
    b.name='灯塔 · '+name;targets.push(b);return b
  })
  for(let i=0;i<count;i++){
    const x=p.getX(i),y=p.getY(i),s=Math.sign(x)
    const t=smooth(1.06-y,.15,1.05)*smooth(abs(x),.47,.94),sweep=.11*t,wave=.178*t*t
    bends[0].setXYZ(i,.135*sweep,-.021*sweep*x,.038*sweep*x)
    bends[1].setXYZ(i,.067*s*wave,.064*wave,-.149*wave)
    bends[2].setXYZ(i,.038*s*wave,.081*wave,-.045*sweep)
    bends[3].setXYZ(i,.084*wave,-.019*x*wave,.047*x*wave)
    // 躺下时右边这一绺要拨到耳后，那个形状只管到 |x| 大于 .56 的地方。梢头不跟着，会被扯直，支在脸颊上指着眼睛。
    if(right){
      const tip=(1-smooth(abs(x),.56,.785))*(1-smooth(y,.75,1.35))
      bends[4].setXYZ(i,-.11*tip,-.03*tip,-.57*tip)
    }
  }
  g.morphTargetsRelative=true
  o.updateMorphTargets()
  return (x,z,y,lag,haze,fall)=>{
    const w=o.morphTargetInfluences
    w[start]=x;w[start+1]=z;w[start+2]=y;w[start+3]=lag+.32*haze
    if(right)w[start+4]=fall
  }
}
function spring(freq,zeta){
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
export function swingTemples(rig){
  const drives=[]
  rig.root.traverse(o=>{if(/^(03|07)__/.test(o.name))drives.push(bend(o))})
  const xy=spring(13.2,.52),back=spring(12.2,.54),up=spring(16.6,.52),last=spring(8.26,.45)
  const prev=new T.Vector3()
  let stamp,theta,angle
  const paint=rig.expression
  rig.expression=a=>{
    paint(a)
    const {time,p,yaw,seat,activity,run}=a.stream
    if(stamp===time)return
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
    for(const move of drives)move(scale*drift,scale*wave,scale*lift,scale*tail,air,a.droop??0)
    prev.copy(p);stamp=time;theta=heading;angle=a.pitch
  }
}
