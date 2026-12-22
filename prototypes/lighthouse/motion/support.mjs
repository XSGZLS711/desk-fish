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
const {sin,cos,exp,hypot}=Math
const bell=(d,s)=>exp(-d*d/(s*s))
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
  if(kind==='indigo'||kind==='sailor'){
    const main=kind==='indigo',yaw=main?.947:1.162
    const dx=x+(main?1.068:1.014),dz=z+(main?2.061:1.711)
    const a=dx*cos(yaw)-dz*sin(yaw),b=dx*sin(yaw)+dz*cos(yaw)
    const reach=bell(s.x+.65,.237)*bell(s.z+(main?2.057:1.71),main?.256:.211)
    const pressure=s.load*reach*smooth(b,-.079,.093)
    const d=bell(a-.08,.168)*bell(y-.43,.203)
    const shift=pressure*(-.034*d+.004*bell(d-.22,.137))
    q.x+=sin(yaw)*shift;q.z+=cos(yaw)*shift
    q.y-=.008*pressure*d
    return q
  }
  const dx=x-s.x,dz=z-s.z
  const desk=kind==='desk',bed=kind==='bed'
  const d2=dx*dx+dz*dz
  if(d2>(desk?.175**2:bed?.68**2:.34**2))return q
  const top=desk?smooth(y,.174,.196):bed?smooth(y,.224,.313):smooth(y,.133,.191)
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
