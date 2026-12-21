// 只统计正常着装时机位可见的材质及离折边最近深度差，不输出角色的隐藏表面。
// 使用窗座相机、蒙皮后顶点和逐三角形透视投影，检查指定可见点的前后遮挡次序。
import {actor,go,T,V,fmt,vertices,world,base,read,book} from './rig.mjs'
const {studioCamera}=await read('camera.mjs')
const w=1920,h=1200,camera=new T.PerspectiveCamera(50,w/h,.01,200)
const photo=studioCamera(camera,[],[],null)
photo.go('window')
const count=w*h,ids=new Uint8Array(count),z=new Float32Array(count),cloth=new Float32Array(count)
const clip=new T.Matrix4()
function raster(m,id){
 const pos=m.geometry.attributes.position,idx=m.geometry.index?.array??Array.from({length:pos.count},(_,j)=>j)
 const v=[]
 if(m.isSkinnedMesh)vertices(m,(p,j,i)=>v[i]=p.clone().applyMatrix4(clip))
 else {
  for(let i=0;i<pos.count;i++)v.push(V().fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld).applyMatrix4(clip))
 }
 for(const p of v)p.set(.5*(p.x+1)*w,.5*(1-p.y)*h,p.z)
 for(let i=0;i<idx.length;i+=3){
   const a=v[idx[i]],b=v[idx[i+1]],c=v[idx[i+2]]
   const det=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y)
   if(Math.abs(det)<1e-9)continue
   if(m.material.side===T.FrontSide&&det>0)continue
   const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),x1=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)))
   const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y))),y1=Math.min(h-1,Math.floor(Math.max(a.y,b.y,c.y)))
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
     const u=((x-a.x)*(c.y-a.y)-(y-a.y)*(c.x-a.x))/det
     if(u<0||u>1)continue
     const v=((y-a.y)*(b.x-a.x)-(x-a.x)*(b.y-a.y))/det
     if(v<0||v>1-u)continue
     const ix=x+w*y,d=a.z+u*(b.z-a.z)+v*(c.z-a.z)
     if(d<z[ix]){z[ix]=d;ids[ix]=id}
     if((id===2||id===5||id===6||id===24)&&d<cloth[ix])cloth[ix]=d
   }
 }
}
let i=0,pose
for(const mark of process.argv.slice(2).map(Number)){
 while(i/60<=mark+.00009){
   pose=go(i++/60,1/60,21.4)
   photo.frame(1/60,w/h,pose)
 }
 clip.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
 ids.fill(255);z.fill(2);cloth.fill(2)
 actor.root.traverseVisible(o=>{if(o.isSkinnedMesh)raster(o,/^\d/.test(o.name)?Number(o.name.slice(0,2)):81)})
 book.traverseVisible(o=>{if(o.isMesh)raster(o,82)})
 let box=new T.Box3(),seen=0,behind=0,within=0,between=0,near=0,along=1000
 const hips=world('Hips'),dir=world('ShinL').add(world('ShinR')).multiplyScalar(.5).sub(hips)
 dir.y=0;dir.normalize()
 const side=V(dir.z,0,-dir.x)
 const legs=['L','R'].map(k=>({thigh:world('Thigh'+k).sub(hips),knee:world('Shin'+k).sub(hips)}))
 let min=1,gap=0,proximal=0,dist=1
 const unproject=d=>2*camera.near*camera.far/(camera.far+camera.near-d*(camera.far-camera.near))
 for(let j=0;j<count;j++)if(ids[j]===10||ids[j]===12){
    const x=j%w,y=Math.floor(j/w)
    box.expandByPoint(V(x,y,0));seen++
    const p=V(x/w*2-1,1-y/h*2,z[j]).unproject(camera).sub(hips)
    if(Math.abs(p.dot(side))<.035){
      between++
      const {thigh,knee}=legs.slice().sort((a,b)=>a.knee.distanceTo(p)-b.knee.distanceTo(p))[0]
      const axis=knee.clone().sub(thigh)
      const station=p.clone().sub(thigh).dot(axis)/axis.lengthSq()
      min=Math.min(min,station)
      dist=Math.min(dist,p.length())
      gap=Math.max(gap,knee.distanceTo(p))
      if(station<.5)proximal++
      if(p.dot(dir)<.17)near++
      along=Math.min(along,Math.round(1000*p.dot(dir)))
    }
    if(cloth[j]<1){
      behind++
      if(unproject(cloth[j])-unproject(z[j])<.012)within++
    }
 }
 console.log(pose.age.toFixed(3),seen,seen?[box.min.x,box.min.y,box.max.x,box.max.y].join(','):'-',behind,within,between,near,along,proximal,+min.toFixed(2),Math.round(1000*dist),Math.round(1000*gap))
}
