// 对 Blender 原件的经纬、包边、绣线用同一位移场。以出厂坐标重算，长时间暂停或重新进入不积累形变。
import * as T from 'three'
import {deformSupport} from './support.mjs'
export function upholstery(site,groups){
  const meshes=[]
  for(const [kind,group] of groups){
    group.userData.keep=true
    group.updateWorldMatrix(true,true)
    group.traverse(m=>{
      if(!m.isMesh)return
      m.castShadow=m.receiveShadow=true
      const geo=m.geometry,p=geo.attributes.position
      const local=p.array.slice(),normals=geo.attributes.normal.array.slice()
      const source=p.clone().applyMatrix4(m.matrixWorld),inverse=m.matrixWorld.clone().invert()
      const c=geo.attributes.color??new T.BufferAttribute(new Float32Array(p.count*3).fill(1),3)
      const base=c.array.slice()
      if(!geo.attributes.color)geo.setAttribute('color',c)
      m.material=m.material.clone()
      m.material.vertexColors=true
      meshes.push({kind,source,local,normals,inverse,p,geo,c,base})
    })
  }
  let prev=''
  const v=new T.Vector3()
  return pose=>{
    const s=pose?.support
    const key=s?.site===site&&s.load?[s.x,s.z,s.load,s.recline].join(','):''
    if(key===prev)return
    prev=key
    for(const {kind,source,local,normals,inverse,p,geo,c,base} of meshes){
      if(!key){
        p.array.set(local);c.array.set(base)
        geo.attributes.normal.array.set(normals)
        geo.attributes.normal.needsUpdate=true
      }else{
        for(let i=0;i<p.count;i++){
          v.fromBufferAttribute(source,i)
          const y=v.y
          deformSupport(kind,v,s)
          const fall=Math.max(0,Math.min(.55,(y-v.y)*(kind==='pillow'?9:20)))
          const j=3*i
          c.setXYZ(i,base[j]*(1-fall),base[j+1]*(1-fall*1.06),base[j+2]*(1-fall*.97))
          v.applyMatrix4(inverse)
          p.setXYZ(i,v.x,v.y,v.z)
        }
        geo.computeVertexNormals()
      }
      p.needsUpdate=c.needsUpdate=true
      geo.computeBoundingSphere()
    }
  }
}
