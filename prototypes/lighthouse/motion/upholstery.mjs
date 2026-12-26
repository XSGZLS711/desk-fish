// 对 Blender 原件的经纬、包边、绣线用同一位移场。以出厂坐标重算，长时间暂停或重新进入不积累形变。
// 窗边的垫子有十一万个点，压得到的只有她身子周围一圈，所以只挪这一圈，法线也只重算挨着它的面。
import * as T from 'three'
import {deformSupport,follows,reaches} from './support.mjs'
import {all,smoothNormals} from './normals.mjs'
// 圈子多留的余地。落点挪动不超过这么远，就不用重新圈。
const SLACK=.05
// 圈出会动的点 near、法线跟着变的点 edge、算这些法线要用到的面 faces。
// 面的另一头还有一圈点 outer，法线会被顺带加乱，算完照原样放回。
function around(kind,{source,index},x,z){
  const mark=new Uint8Array(source.length/3),near=[],edge=[],outer=[],faces=[]
  for(let i=0,j=0;i<mark.length;i++,j+=3)if(reaches(kind,source[j],source[j+1],source[j+2],x,z,SLACK)){mark[i]=1;near.push(i)}
  const corners=(f,act)=>{for(let k=0;k<3;k++)act(index[3*f+k])}
  const touching=bit=>{
    const found=[]
    if(near.length)for(let f=0;f<index.length/3;f++)if((mark[index[3*f]]|mark[index[3*f+1]]|mark[index[3*f+2]])&bit)found.push(f)
    return found
  }
  for(const f of touching(1))corners(f,i=>{if(!(mark[i]&2)){mark[i]|=2;edge.push(i)}})
  for(const f of touching(2)){faces.push(f);corners(f,i=>{if(!(mark[i]&6)){mark[i]|=4;outer.push(i)}})}
  const pack=list=>Uint32Array.from(list)
  return {x,z,near:pack(near),edge:pack(edge),outer:pack(outer),faces:pack(faces)}
}
export function upholstery(site,groups){
  const meshes=[]
  const v=new T.Vector3()
  for(const [kind,group] of groups){
    group.userData.keep=true
    group.updateWorldMatrix(true,true)
    group.traverse(m=>{
      if(!m.isMesh)return
      m.castShadow=m.receiveShadow=true
      const geo=m.geometry,p=geo.attributes.position,n=geo.attributes.normal
      const local=p.array.slice(),normals=n.array.slice()
      const source=p.clone().applyMatrix4(m.matrixWorld).array,inverse=m.matrixWorld.clone().invert()
      const c=geo.attributes.color??new T.BufferAttribute(new Float32Array(p.count*3).fill(1),3)
      const base=c.array.slice()
      if(!geo.attributes.color)geo.setAttribute('color',c)
      m.material=m.material.clone()
      m.material.vertexColors=true
      // 有人坐着、但还没压到时的样子。挪过的点以它为底，落点走远了也放回它。
      const index=geo.index?.array??all(p.count),idle=local.slice(),flat=normals.slice()
      for(let j=0;j<idle.length;j+=3)v.fromArray(source,j).applyMatrix4(inverse).toArray(idle,j)
      smoothNormals(flat,idle,index,all(index.length/3),all(p.count))
      // 压得最深的地方也不到七厘米，外接球一次留够，不用每帧重算。
      geo.computeBoundingSphere()
      geo.boundingSphere.radius+=.07
      meshes.push({kind,source,local,normals,inverse,p,n,c,base,index,idle,flat,ring:null})
    })
  }
  let prev=''
  return pose=>{
    const s=pose?.support
    const key=s?.site===site&&s.load?[s.x,s.z,s.load,s.recline].join(','):''
    if(key===prev)return
    const first=!prev
    prev=key
    for(const mesh of meshes){
      const {kind,source,local,normals,inverse,p,n,c,base,index,idle,flat}=mesh
      let whole=first||!key
      if(whole){p.array.set(key?idle:local);n.array.set(key?flat:normals);c.array.set(base)}
      if(key){
        let {ring}=mesh
        if(!ring||follows(kind)&&Math.hypot(s.x-ring.x,s.z-ring.z)>SLACK){
          if(!whole&&ring?.near.length){p.array.set(idle);n.array.set(flat);c.array.set(base);whole=true}
          ring=mesh.ring=around(kind,mesh,s.x,s.z)
        }
        const {near,edge,outer,faces}=ring,points=p.array,colors=c.array
        if(!near.length&&!whole)continue
        for(let k=0;k<near.length;k++){
          const j=3*near[k],y=source[j+1]
          v.set(source[j],y,source[j+2])
          deformSupport(kind,v,s)
          const fall=Math.max(0,Math.min(.55,(y-v.y)*(kind==='pillow'?9:20)))
          colors[j]=base[j]*(1-fall);colors[j+1]=base[j+1]*(1-fall*1.06);colors[j+2]=base[j+2]*(1-fall*.97)
          v.applyMatrix4(inverse)
          points[j]=v.x;points[j+1]=v.y;points[j+2]=v.z
        }
        smoothNormals(n.array,p.array,index,faces,edge)
        for(let k=0;k<outer.length;k++){
          const j=3*outer[k]
          n.array[j]=flat[j];n.array[j+1]=flat[j+1];n.array[j+2]=flat[j+2]
        }
      }
      p.needsUpdate=n.needsUpdate=c.needsUpdate=true
    }
  }
}
