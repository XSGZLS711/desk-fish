// 使用已导出的 Blender 原件、实物三角形及动态裁片。Node 中仅跳过图像解码，不替换几何。
import assert from 'node:assert/strict'
import test from 'node:test'
import {T,glb} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
const {dressBed}=await import('../motion/studio/linens.mjs')
const {quiltAt}=await import('../motion/studio/quilt.mjs')
const {loadSeat,deformSupport}=await import('../motion/support.mjs')
const {upholstery}=await import('../motion/upholstery.mjs')
const get=async name=>{
  const scene=(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
  scene.updateMatrixWorld(true)
  return scene
}
const bed=await get('bed')
const update=dressBed({parts:{bed},layout,register(){}})
const pick=name=>bed.getObjectByName('bed_'+name)
const xyz=m=>m.geometry.attributes.position.clone().applyMatrix4(m.matrixWorld)
const min=(m,start)=>{
  const p=xyz(m)
  let y=0
  for(let k=0;k<p.count;k++)y=Math.min(y,p.getY(k)-start.getY(k))
  return y
}
test('实物床单与枕心分别在落座、躺倒时受压，离开后可精确还原',()=>{
 const sheet=pick('FittedSheet'),face=pick('PillowFace')
 const a=xyz(sheet),b=xyz(face)
 const seat=loadSeat({p:new T.Vector3(1.893,.394,-.046),sit:1},'bed')
 update({pose:seat})
 assert.ok(min(sheet,a)<-.019)
 assert.equal(min(face,b),0)
 const down=loadSeat({p:new T.Vector3(1.893,.394,-.046),sit:1},'bed',1)
 update({pose:down})
 assert.ok(min(face,b)<-.05)
 const fixed=xyz(sheet).array
 update({pose:down})
 assert.deepEqual(xyz(sheet).array,fixed)
 update({})
 assert.deepEqual(xyz(sheet).array,a.array)
 assert.deepEqual(xyz(face).array,b.array)
 console.log('接触测试完成，床单、枕心原位还原')
})
test('画凳有支撑面，翻身移重时垫面随之偏移，椅脚固定',async()=>{
 const desk=await get('desk'),m=desk.getObjectByName('desk_Cushion'),leg=desk.getObjectByName('desk_Foot_008').getObjectsByProperty('isMesh',true)[0]
 const a=xyz(m),b=xyz(leg),press=upholstery('desk',[['desk',m]])
 const {x,z}=layout.stool
 press(loadSeat({p:new T.Vector3(x,.27,z),sit:1},'desk'))
 assert.ok(min(m,a)<-.0058)
 const initial=xyz(m)
 press(loadSeat({p:new T.Vector3(x+.027,.27,z),sit:1},'desk'))
 assert.notDeepEqual(xyz(m).array,initial.array)
 assert.deepEqual(xyz(leg).array,b.array)
 press()
 assert.deepEqual(xyz(m).array,a.array)
})
test('垫子只重算她压着的一圈，形状和法线同整块重算逐位相同',async()=>{
 const {part,staticSet}=await import('../art/studio/index.mjs')
 const bay=await get('bay'),desk=await get('desk'),bed=await get('bed')
 const seat=name=>staticSet(part(bay,'bay_'+name)),{x,z}=layout.stool
 for(const [site,cx,cz,groups] of [
   ['window',-.64,-1.65,[['window',seat('Pad05')],['window',seat('Pad06')],['window',seat('StripedThrow')],['indigo',seat('IndigoRest')],['sailor',seat('SailorRest')]]],
   ['desk',x,z,[['desk',desk.getObjectByName('desk_Cushion')]]],
   ['bed',1.893,-.046,[['bed',bed.getObjectByName('bed_FeatherBed')],['pillow',bed.getObjectByName('bed_HeadRest')]]],
 ]){
   for(const [,group] of groups)group.updateWorldMatrix(true,true)
   const cloth=groups.flatMap(([kind,group])=>group.getObjectsByProperty('isMesh',true).map(m=>({kind,m,world:xyz(m)})))
   const press=upholstery(site,groups),v=new T.Vector3()
   // 刚压上、挪一点、挪远到要重新圈、躺倒，最后一次离开后再坐回来。
   for(const at of [[0,0,.4,0],[.02,-.03,1,0],[.01,-.24,1,.6],[0,-.3,1,1],null,[0,-.1,.7,.2]]){
     if(!at){press();continue}
     const [dx,dz,load,recline]=at
     const support={site,x:cx+dx,z:cz+dz,load,sink:.015*load,recline}
     press({support})
     for(const {kind,m,world} of cloth){
       const whole=m.geometry.clone(),p=whole.attributes.position,back=m.matrixWorld.clone().invert()
       for(let i=0;i<p.count;i++){
         deformSupport(kind,v.fromBufferAttribute(world,i),support).applyMatrix4(back)
         p.setXYZ(i,v.x,v.y,v.z)
       }
       whole.computeVertexNormals()
       for(const name of ['position','normal']){
         const a=m.geometry.attributes[name].array,b=whole.attributes[name].array
         assert.equal(a.findIndex((n,i)=>n!==b[i]),-1,[site,kind,m.name,name,at].join(' '))
       }
       const {center,radius}=m.geometry.boundingSphere
       for(let i=0;i<p.count;i++)assert.ok(v.fromBufferAttribute(p,i).distanceTo(center)<=radius)
     }
   }
 }
})
test('手部查询、近侧被面在盖上和推开时贴合同一条曲面',()=>{
 let worst=0
 for(const weight of [0,.13,.5,.75,1])for(const peel of [0,.45,1]){
   const cover={weight,peel,breath:.26,side:.13}
   update({pose:{cover}})
   for(const kind of ['Top','Turn','HeadHem']){
     const m=pick('Fold_'+kind),p=xyz(m),g=m.geometry
     for(const [u,v] of [[.42,.685],[.5,.48],[.113,.91],[0,.15]]){
       const {point,normal}=quiltAt(cover,kind,u,v)
       assert.ok(Math.abs(normal.length()-1)<1e-6)
       const tri=new T.Triangle(),near=new T.Vector3()
       let d=Infinity
       for(let t=0;t<g.index.count;t+=3){
         tri.a.fromBufferAttribute(p,g.index.getX(t))
         tri.b.fromBufferAttribute(p,g.index.getX(t+1))
         tri.c.fromBufferAttribute(p,g.index.getX(t+2))
         d=Math.min(d,tri.closestPointToPoint(point,near).distanceTo(point))
       }
       worst=Math.max(worst,d)
       assert.ok(d<.00002,[weight,peel,kind,u,v,d].join(','))
     }
   }
 }
 const c=peel=>quiltAt({weight:1,peel},'Turn',.42,.685).point
 const shove=c(1).sub(c(0))
 assert.ok(shove.z>.086&&shove.y<-.09)
 console.log('被边采样最大曲面误差 mm',worst*1000,'推被位移 mm',shove.multiplyScalar(1000).toArray())
})
test('背绒墨线、内芯和墩顶分层压缩，手指解算点与实物面一致，松手后尾柄回弹',async()=>{
 const {attachStudio}=await import('../motion/studio/index.mjs')
 const {backAt}=await import('../art/plush.mjs')
 const plush=await get('plush')
 const {update}=attachStudio({parts:{plush},layout,register(){}})
 const mesh=name=>plush.getObjectByName('plush_'+name)
 const back=mesh('Back'),pad=mesh('TuftedTop'),tail=mesh('Tail')
 const top=layout.contact.plush.top
 const backStart=xyz(back),padStart=xyz(pad)
 const point=new T.Vector3()
 const down=new T.Vector3(0,-1,0),ray=new T.Raycaster()
 const sample=(x,z)=>{
   ray.set(point.set(top[0]+x,top[1]+.08,top[2]+z),down)
   return ray.intersectObject(back)[0].point
 }
 let worst=0,t=0
 const press=touch=>{
   update({time:t+=1/60,pose:{touch}})
   plush.updateMatrixWorld(true)
 }
 for(let j=0;j<=21;j++){
   const w=j/21
   press(w)
   if(j%7===0)for(let k=0;k<7;k++)for(let i=0;i<4;i++){
     const p=sample((k-3)*.019,(i-2)*.015)
     const y=backAt(p,layout,w)
     worst=Math.max(worst,Math.abs(y-p.y))
   }
 }
 assert.ok(worst<.00034,worst)
 assert.ok(Math.abs(min(back,backStart)+.016)<.0001)
 assert.ok(min(pad,padStart)<-.0033)
 assert.ok(tail.rotation.z<-.13)
 assert.ok(Math.abs(sample(0,0).y-(top[1]-.016))<.00018)
 press(0)
 assert.ok(Math.abs(tail.rotation.z)>.08)
 for(let i=0;i<180;i++)press(0)
 assert.ok(Math.abs(tail.rotation.z)<.001)
 assert.deepEqual(xyz(back).array,backStart.array)
 assert.deepEqual(xyz(pad).array,padStart.array)
 console.log('实物鲸背与掌心采样最大偏差 mm',worst*1000)
})
