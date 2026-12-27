// 眼睛和神气跟着手上的事走：低头先收上睑，窗外亮起后抬眸，回到书页前朝室内轻轻看一眼。
// 所有权重在收书前衰减，交还原有手、书脊和肩部支撑。
import * as T from 'three'
const {cos,max,min,sin}=Math
const smooth=T.MathUtils.smoothstep,sat=x=>T.MathUtils.clamp(x,0,1)
const beat=(t,p,q,r,s)=>smooth(t,p,q)*(1-smooth(t,r,s))

export function attentive(){
 let ranAt=-Infinity,last=-Infinity,free=0
 return function attend(a,seat,pose,time,gesture){
  const {p,yaw,active,sit}=pose
  const sprint=pose.run??0
  a.stream={p,yaw,time,seat:sit,activity:active,run:sprint}
  a.parted+=sprint*(.214+.083*sin(pose.cycle-.51))
  a.smile+=.27*sprint
  a.laugh+=.344*sprint
  a.delight+=.291*sprint
  a.notice+=.39*sprint
  a.down*=1-.49*sprint
  const rush=(pose.mood.hurry||0)*active
  a.parted+=rush*(.135+.081*cos(pose.cycle-.33))
  a.notice+=.25*rush
  a.smile+=.18*pose.mood.happy*active
  // 空着手站着才有的小心思。一有事做就慢慢收起来，不一下子没了。
  const h=time-last,idle=!seat&&!gesture
  free=h>=0&&h<.4?sat(free+(idle?h:-h)/.25):+idle
  if(free){
   const u=(time+1.91)%17.84,w=free*(1-active)*(1-(pose.visit?.sit??0))
   const know=beat(u,3.34,3.88,4.1,5.37)*w
   a.smile+=.36*know
   a.delight+=.24*know
   a.parted+=.078*beat(u,3.59,3.87,4.11,4.52)*w
   a.intent+=.21*w*beat(u,8.4,8.7,9.3,9.78)
  }
  if(gesture?.name==='wave'){
   const age=min(time,gesture.until??Infinity)-gesture.at
   const w=1-smooth(time-(gesture.until??Infinity),0,.42)
   const find=w*beat(age,.025,.15,.32,.55)
   const laugh=w*beat(age,.39,.93,1.86,2.59)
   a.down*=1-.83*find
   a.smile+=.38*laugh+.19*find
   a.parted+=.091*find+.084*laugh
   a.round+=.094*find
   a.delight+=.22*laugh
   a.notice+=.52*find
   a.eyes+=.7*find-1.2*laugh
  }
  if(seat?.site==='window'){
   const {watch,clock,fade,hold}=seat
   const w=hold*fade
   const rain=w*beat(clock,1.01,1.24,1.64,2.58)
   const curious=w*beat(clock,1.4,2.28,3.11,4.34)
   const seek=w*beat(clock,6.08,6.39,6.89,7.51)
   const room=w*beat(clock,6.49,7.37,8.07,8.88)
   const smile=w*beat(clock,6.86,7.64,7.97,8.77)
   const scan=w*(1-rain)*(1-watch)*(1-room)
   const line=beat(clock,.16,.47,.71,.91)-beat(clock,8.89,9.17,9.89,10.5)+beat(clock,11.46,11.88,12.26,12.83)
   a.yaw+=.26*watch-.37*room
   a.pitch-=.203*room+.052*curious+.034*rain
   a.roll+=.064*room-.046*curious
   a.eyes=a.eyes*(1-.97*room)+3.9*watch+2.8*room+11.1*rain-14.7*seek+4.23*scan*line
   a.down*=1-.98*max(room,seek,rain)
   a.notice+=.51*rain+.43*curious+.44*seek-.41*smile
   a.smile+=.66*smile-.39*curious-.22*rain+.064*scan
   a.intent*=1-max(seek,rain,room)
   a.round+=.63*curious
   a.parted+=.16*curious+.231*smile
   a.laugh+=.17*smile
   a.delight+=.52*smile+.18*watch
   a.close=max(a.close,.09*smile*beat(clock,7.4,7.71,7.82,8.17))
  }
  if(seat?.site==='bed'){
   const {at,awake,recline}=seat
   a.foldFin=(.753+.51*seat.turn)*smooth(recline,.17,.61)
   const soften=beat(at,4.95,5.27,6.02,6.66)
   a.down+=.29*soften
   a.intent+=.11*soften
   a.smile+=.27*beat(awake,.34,.6,.67,.98)*recline
   a.notice+=.49*beat(awake,.78,.88,.93,1)*recline
  }
  // 跑完停下来，张着嘴喘两口气。
  if(time<last)ranAt=-Infinity
  if(sprint>.29)ranAt=time
  last=time
  const since=time-ranAt
  if(since<1.69){
   const u=beat(since,.04,.38,.76,1.69)*(1-sit),breath=u*(.63+.37*cos(8.87*(since-.32)))
   a.parted+=.31*breath
   a.round+=.43*breath
   a.smile+=.22*u
   a.close=max(a.close,.54*u*beat(since,.31,.47,.51,.72))
  }
  for(const k of ['down','notice','smile','delight','parted','laugh','round'])a[k]=sat(a[k])
 }
}

// 睡上枕头时，软鳍由耳根缓缓向外侧折下；先让整片转过，再由枕面托起剩下的薄边。
export function foldFin(rig,much){
 const fin=rig.bones.FinR
 const reach=1-smooth(fin.getWorldPosition(new T.Vector3()).y,.455,.627)
 const parent=fin.parent.getWorldQuaternion(new T.Quaternion())
 const fold=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-reach*much)
 fin.quaternion.premultiply(parent.clone().invert().multiply(fold).multiply(parent))
}
