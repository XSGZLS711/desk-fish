// 按真实蒙皮后的网格切腕/肘/袖。等效直径取截面凸包面积同面积圆，凹褶和重合的网格不重复计数。
// 这不是关节医学诊断，也不能用圆直径单独判断衣袖是否合身，须配合同一镜头和外表求交。
import {actor,go,world,wrist,V,fmt,quat,T,bone,mm,vertices} from './rig.mjs'
const {hypot,PI,atan2,sqrt}=Math
const faces={}
actor.root.traverseVisible(m=>{
 if(!m.isSkinnedMesh||!/^(19|21|30|31)__/.test(m.name))return
 const v=[],idx=m.geometry.index?.array??Array.from({length:m.geometry.attributes.position.count},(_,i)=>i)
 vertices(m,(p,j,i)=>v[i]=p.clone())
 faces[m.name.slice(0,2)]={v,idx,m}
})
const diff=(a,b)=>a.clone().sub(b).normalize()
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
function diameter(points){
 if(points.length<3)return 0
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 const line=ps=>{
  const out=[]
  for(const p of ps){
   while(out.length>1&&orient(out.at(-2),out.at(-1),p)<=0)out.pop()
   out.push(p)
  }
  out.pop()
  return out
 }
 const hull=line(points).concat(line(points.reverse()))
 let area=0
 for(let i=0;i<hull.length;i++){
   const a=hull[i],b=hull[(i+1)%hull.length]
   area+=a[0]*b[1]-a[1]*b[0]
 }
 return Math.sqrt(Math.abs(2*area/PI))*1000
}
function span({v,idx,m},o,n,offsets,limit){
 const x=V(1,0,0).cross(n).normalize(),y=x.clone().cross(n),cuts=offsets.map(()=>[])
 vertices(m,(p,j,i)=>{
   p.sub(o)
   v[i].set(x.dot(p),y.dot(p),n.dot(p)*1000)
 })
 function clip(a,b){
    const l=Math.min(a.z,b.z),r=Math.max(a.z,b.z)
    for(let j=0;j<offsets.length;j++){
      const u=offsets[j]
      if(l>u||r<=u)continue
      const w=(u-a.z)/(b.z-a.z)
      const x=a.x+(b.x-a.x)*w,y=a.y+(b.y-a.y)*w
      if(x*x+y*y<limit*limit)cuts[j].push([x,y])
    }
 }
 for(let i=0;i<idx.length;i+=3){
  const a=v[idx[i]],b=v[idx[i+1]],c=v[idx[i+2]]
  clip(a,b);clip(b,c);clip(c,a)
 }
 return Math.min(...cuts.map(diameter)).toFixed(2)
}
function twist(name){
 const q=bone(name).quaternion
 return Math.abs((atan2(q.y,q.w)*360/PI+540)%360-180).toFixed(2)
}
console.log('动作秒 侧别 掌相对前臂扭转° 腕最窄直径mm 前臂相对上臂扭转° 肘最窄直径mm 袖截面mm 屈腕° 肘夹角°')
let i=0
for(const mark of process.argv.slice(2).map(Number)){
 while(i/60<=mark+.00009)go(i++/60,1/60,Number(process.env.CUT??21.4))
 for(const side of ['R','L']){
   const {h,e,a,wrist:tilt,elbow}=wrist(side)
   const fore=diff(h,e),upper=diff(e,a),palm=V(0,1,0).applyQuaternion(quat('Hand'+side))
   const band=[-9,-6,-3,0,3,6,9],mesh=faces[side==='L'?'31':'30']
   const hand=span(mesh,h,fore.clone().add(palm).normalize(),band,.039)
   const elbowSize=span(mesh,e,upper.clone().add(fore).normalize(),band,.054)
   const cuff=span(faces[side==='L'?'19':'21'],a,upper,[35,45,55],.094)
   console.log(((i-1)/60).toFixed(3),side,twist('Hand'+side),hand,twist('Forearm'+side),elbowSize,cuff,tilt,elbow)
 }
}
