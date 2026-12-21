// 在与正常窗座相同的相机下，量关节交接到静立时小指和百褶裙间的边面求交线。
// 按交线可见性给上界。仅作人物自遮挡剔除，不排除家具遮挡和后期像素差异。
import {actor,go,scene,T,V,fmt,mm,read} from './rig.mjs'
import {surface,hit} from './mesh.mjs'
const {studioCamera}=await read('camera.mjs')
const camera=new T.PerspectiveCamera(50,1.6,.01,200)
const photo=studioCamera(camera,[],[],null)
photo.go('window')
const active=[],all=[]
const skirt=[]
actor.root.traverseVisible(m=>{
  if(!m.isSkinnedMesh)return
  const id=m.name.slice(0,2)
  if(!/^(0[0-9]|1[0-9]|2[0-9]|3[0-9])/.test(id))return
  const part=surface(m,id)
  all.push(part)
  if(['30','38'].includes(id))active.push(part)
  if(id==='02'||id==='05')skirt.push(part)
})
const ray=new T.Ray(),unit=V(),test=V()
function inFront(node,eye,dist){
 if(!ray.intersectsBox(node.b))return false
 if(node.ts){
   for(const a of node.ts){
     if(ray.intersectTriangle(a.a,a.b0,a.c,false,test)&&eye.distanceTo(test)<dist-.00015)return true
   }
   return false
 }
 return inFront(node.l,eye,dist)||inFront(node.r,eye,dist)
}
function inspect(t,w){
 const points=[],fingers=new Set()
 for(const o of [...skirt,...active])o.refresh()
 for(const arm of active)for(const cloth of skirt){
   const h=hit(arm,cloth,v=>points.push(v.clone()))
   if(h)for(const k of h.joints)fingers.add(cloth.label+'@'+k)
 }
 if(!points.length)return
 const bounds=new T.Box3().setFromPoints(points)
 for(const o of all)if(!active.includes(o)&&!skirt.includes(o))o.refresh()
 const vis=[]
 for(const p of points){
   const eye=camera.position,dist=p.distanceTo(eye)
   ray.set(eye,unit.copy(p).sub(eye).normalize())
   if(!all.some(o=>inFront(o.root,eye,dist)))vis.push(p)
 }
 const screen=pts=>{
   if(!pts.length)return '-'
   const box=new T.Box3().setFromPoints(pts.map(v=>v.clone().project(camera)))
   return ((box.max.x-box.min.x)*480).toFixed(2)+'x'+((box.max.y-box.min.y)*300).toFixed(2)
 }
 console.log(t.toFixed(4),w.phase??'idle',[...fingers].join('/'),points.length,fmt(bounds.getSize(V())),screen(points),vis.length,screen(vis))
}
const cut=Number(process.env.CUT||18.65),hz=60
const natural=process.env.IDLE==='1'
console.log('秒 状态 指节 三角面相交对 空间包络毫米 960x600投影范围 可能可见交点数 可见交线范围')
for(let i=0;i<=(natural?7:cut+11)*hz;i++){
 const t=i/hz
 const p=natural?actor.update({time:t,dt:1/hz}):go(t,1/hz,cut)
 if(natural)scene.updateMatrixWorld(true)
 photo.frame(1/hz,1.6,p)
 camera.updateMatrixWorld(true)
 if(!natural&&p.atWindow&&t>.23&&(!p.returning||p.z<-1.202))continue
 if(natural&&i%4!==0)continue
 inspect(t,p)
}
