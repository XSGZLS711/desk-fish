// 骨盆与垫面共用世界坐标和受力进度。位移写在解算膝、臂、书脊前，脚印仍是地板与坐具原有锚点。
const smooth=(x,a,b)=>{const u=Math.min(1,Math.max(0,(x-a)/(b-a)));return u*u*(3-2*u)}
const depth={window:.015,desk:.006,bed:.020}
export function loadSeat(s,site,recline=0){
  const {x,z}=s.p
  const load=smooth(s.sit,.72,1)
  const sink=depth[site]*load
  s.sink=sink
  s.p.y-=sink
  s.support={site,x,z,sink,recline,yaw:s.yaw,load}
  return s
}

// 从实际世界位置算压深。床的肩窝、枕心、窗边靠垫与座面分开承重，外圈保留回鼓与压褶。
const {sin,cos,exp}=Math
const bell=(d,s)=>exp(-d*d/(s*s))
// 座面和床垫只压得动落点周围 far 米以内、高过 low 的点，到 high 才压足。
const pads={window:{far:.34,low:.133,high:.191},desk:{far:.175,low:.174,high:.196},bed:{far:.68,low:.224,high:.313}}
// 两只靠垫斜立在窗边，只有朝着她的那一面会动。
const lean=(x,z,yaw)=>({x,z,sin:sin(yaw),cos:cos(yaw)})
const cushions={indigo:lean(1.068,2.061,.947),sailor:lean(1.014,1.711,1.162)}
const front=(c,x,z)=>(x+c.x)*c.sin+(z+c.z)*c.cos
// 她落在 (cx,cz) 周围 slack 米以内时，这一点会不会动。垫面只重算会动的点，范围要和下面的公式一致。
export function reaches(kind,x,y,z,cx,cz,slack){
  if(kind==='pillow')return y>.344
  if(cushions[kind])return front(cushions[kind],x,z)>-.079
  const {far,low}=pads[kind]
  return y>low&&(x-cx)**2+(z-cz)**2<=(far+slack)**2
}
// 座面和床垫上动的地方跟着她走，靠垫和枕头总是同一片。
export const follows=kind=>kind in pads
export function deformSupport(kind,q,s){
  if(!s?.load)return q
  const {x,y,z}=q
  if(kind==='pillow'){
    const a=x-(1.897+(s.x-1.893)*1.6),b=z+.546
    const roll=smooth(s.recline,.35,.95)
    const t=roll*s.load*smooth(y,.344,.432)
    const d=bell(a,.215)*bell(b,.152)
    q.y+=t*(-.053*d+.006*bell(d-.29,.19)+.0014*sin(103*a+5*b)*d)
    q.x+=.008*a*t*d
    return q
  }
  const c=cushions[kind]
  if(c){
    const main=kind==='indigo'
    const a=(x+c.x)*c.cos-(z+c.z)*c.sin,b=front(c,x,z)
    const reach=bell(s.x+.65,.237)*bell(s.z+(main?2.057:1.71),main?.256:.211)
    const pressure=s.load*reach*smooth(b,-.079,.093)
    const d=bell(a-.08,.168)*bell(y-.43,.203)
    const shift=pressure*(-.034*d+.004*bell(d-.22,.137))
    q.x+=c.sin*shift;q.z+=c.cos*shift
    q.y-=.008*pressure*d
    return q
  }
  const dx=x-s.x,dz=z-s.z
  const desk=kind==='desk',bed=kind==='bed'
  const d2=dx*dx+dz*dz,pad=pads[kind]
  if(d2>pad.far**2)return q
  const top=smooth(y,pad.low,pad.high)
  if(!top)return q
  const d=Math.sqrt(d2),r=desk?.153:.242
  const press=1-smooth(d,desk?.047:.09,r)
  const rim=bell(d-(desk?.125:.214),desk?.021:.043)
  // 垫芯沿边缘轻微鼓起。两道放射褶只落在实际承压环带，包边和明线跟着面料走。
  const fold=sin(69*dx+19*dz)*sin(38*dz-12*dx)
  let bend=s.sink*(-press+(.202+.081*fold)*rim)
  if(bed){
    const shoulder=bell(dx,.224)*bell(dz+.217,.158)
    bend-=.017*s.recline*shoulder
  }
  q.y+=top*bend
  return q
}
