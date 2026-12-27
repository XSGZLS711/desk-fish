// 使用已导出的 Blender 原件、实物三角形及动态裁片。Node 中仅跳过图像解码，不替换几何。
import assert from 'node:assert/strict'
import test from 'node:test'
import {T,glb} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
const {dressBed}=await import('../motion/studio/linens.mjs')
const {AFTER,lasts,quiltAt,rolls}=await import('../motion/studio/quilt.mjs')
const {loadSeat,deformSupport,dent,pads,presser}=await import('../motion/support.mjs')
const {upholstery}=await import('../motion/upholstery.mjs')
const {surface:meshed}=await import('../motion/life/readproof/mesh.mjs')
const {apart}=await import('./probe.mjs')
const {pillowFree,pillowIn,pillowNow}=await import('../motion/studio/pillow.mjs')
const {bedView,bedVisit}=await import('../motion/life/bed.mjs')
// 躺着时胯在哪。拢好头发躺稳是动作的第几秒，不拢头发的是第几秒。
const berth=layout.contact.bed.pillow[2]+.5,lain=bedVisit.enter,down=bedView.enter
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
// 身上压着垫子的几截，写法和 motion/bearing.mjs 给出来的一样，深浅照她坐稳、躺稳时的真实骨架。
const surface={window:.20,desk:.20,bed:.325}
const limb=(ax,ay,az,bx,by,bz,round)=>({ax,ay,az,bx,by,bz,under:.06,over:.06,round})
function settled(site,x,z,{load=1,recline=0}={}){
  const s=loadSeat({p:new T.Vector3(x,.394,z),yaw:0,sit:1},site,{recline}),{lerp}=T.MathUtils
  const y=surface[site]-s.support.sink*load,rest=surface[site]-.002
  s.support.load=load
  s.support.press=[limb(x-.068,y,z,x+.068,y,z,.15),...[-.068,.068].map(k=>limb(x+k,y+.003,z,x+k,y+.05,z+.2,.07))]
  if(recline)s.support.press.push(limb(x,lerp(.47,rest,recline),z-.12,x,lerp(.52,rest,recline),z-.22,.14),limb(x,lerp(.60,.314,recline),z-.51,x,lerp(.60,.314,recline),z-.51,.23))
  return s
}
// 她在床上第几秒时枕头的样子，和动作里给出来的一样。
const pillowAt=(moment,extra={},now=pillowNow())=>now(moment,{cover:{},support:{site:'bed'},moment,...extra})
test('实物床单与枕心分别在落座、躺倒时受压，离开后可精确还原',()=>{
 const sheet=pick('FittedSheet'),face=pick('PillowFace')
 update({})
 const a=xyz(sheet),b=xyz(face)
 const seat=settled('bed',1.893,berth)
 update({pose:seat})
 assert.ok(min(sheet,a)<-.045,'坐下去床垫只陷了 '+min(sheet,a))
 assert.equal(min(face,b),0)
 const lying={...settled('bed',1.893,berth,{recline:1}),pillow:pillowAt(Infinity)}
 update({pose:lying})
 assert.ok(min(face,b)<-.12,'枕头只陷了 '+min(face,b))
 const fixed=xyz(sheet).array
 update({pose:lying})
 assert.deepEqual(xyz(sheet).array,fixed)
 update({})
 assert.deepEqual(xyz(sheet).array,a.array)
 assert.deepEqual(xyz(face).array,b.array)
 console.log('接触测试完成，床单、枕心原位还原')
})
test('坐在床沿时床沿跟着塌下去，坑往外缓缓收，远处不动',()=>{
 const sheet=pick('FittedSheet'),a=xyz(sheet),x=1.50,z=-.06
 update({pose:settled('bed',x,z)})
 const b=xyz(sheet)
 // 离她坐的地方多远，陷下去多少。只看床面，不看垂下去的那一圈。
 const deep=(from,to)=>{
   const d=[]
   for(let i=0;i<a.count;i++)if(a.getY(i)>.305){const r=Math.hypot(a.getX(i)-x,a.getZ(i)-(z-.12));if(r>=from&&r<to&&a.getZ(i)<z-.10)d.push(a.getY(i)-b.getY(i))}
   assert.ok(d.length>5)
   return [Math.min(...d),Math.max(...d)]
 }
 const rim=[]
 for(let i=0;i<a.count;i++)if(a.getX(i)<1.445&&a.getY(i)>.26&&Math.abs(a.getZ(i)-z)<.05)rim.push(a.getY(i)-b.getY(i))
 console.log('床沿塌下去 mm',(1000*Math.max(...rim)).toFixed(1),'离她十厘米',deep(.08,.12).map(d=>(1000*d).toFixed(1)).join('/'),'离她五十厘米',deep(.5,.6).map(d=>(1000*d).toFixed(1)).join('/'))
 assert.ok(Math.max(...rim)>.025,'床沿硬邦邦的')
 assert.ok(deep(.08,.12)[1]>.008,'坑的边太陡，像按出来的模子')
 assert.ok(deep(.5,.6)[1]<.003,'离得那么远也跟着陷')
 update({})
})
test('画凳有支撑面，翻身移重时垫面随之偏移，椅脚固定',async()=>{
 const desk=await get('desk'),m=desk.getObjectByName('desk_Cushion'),leg=desk.getObjectByName('desk_Foot_008').getObjectsByProperty('isMesh',true)[0]
 const a=xyz(m),b=xyz(leg),press=upholstery('desk',[['desk',m]])
 const {x,z}=layout.stool
 press(settled('desk',x,z))
 assert.ok(min(m,a)<-.0058)
 const initial=xyz(m)
 press(settled('desk',x+.027,z))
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
   ['bed',1.893,berth,[['bed',bed.getObjectByName('bed_FeatherBed')]]],
 ]){
   for(const [,group] of groups)group.updateWorldMatrix(true,true)
   const cloth=groups.flatMap(([kind,group])=>group.getObjectsByProperty('isMesh',true).map(m=>({kind,m,world:xyz(m)})))
   const press=upholstery(site,groups),v=new T.Vector3()
   // 刚压上、挪一点、挪远到要重新圈、躺倒，最后一次离开后再坐回来。
   for(const at of [[0,0,.4,0],[.02,-.03,1,0],[.01,-.24,1,.6],[0,-.3,1,1],null,[0,-.1,.7,.2]]){
     if(!at){press();continue}
     const [dx,dz,load,recline]=at
     const {support}=settled(site,cx+dx,cz+dz,{load,recline})
     press({support})
     for(const {kind,m,world} of cloth){
       const whole=m.geometry.clone(),p=whole.attributes.position,back=m.matrixWorld.clone().invert()
       let top=pads[kind]?.high??0
       for(let i=0;i<p.count;i++)top=Math.max(top,world.getY(i))
       const pressing=pads[kind]&&presser(support.press,pads[kind].far,top)
       for(let i=0;i<p.count;i++){
         // 省掉的只是压不动一根头发丝的那几截，和一截一截老实算的差不到半毫米。
         if(pressing&&i%97===0){
           const {x,z}=v.fromBufferAttribute(world,i),y=Math.max(v.y,pads[kind].high)
           assert.ok(Math.abs(pressing.at(x,y,z)-dent(support.press,x,y,z,pads[kind].far))<.0005,[site,kind,at].join(' '))
         }
         deformSupport(kind,v.fromBufferAttribute(world,i),support,pressing).applyMatrix4(back)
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
test('枕头连着滚边、荷叶边只看此刻是哪一刻：一路放过来和直接放到那一刻逐位相同，枕面正好铺在算好的点上，人走了还原',async()=>{
 const {sewn}=await import('../motion/studio/pillow.mjs'),{cols,rows}=await import('../motion/studio/pillow/nodes.mjs')
 const pair=await Promise.all([get('bed'),get('bed')]),[a,b]=pair.map(bed=>bed.getObjectByName('bed_HeadRest')),[one,two]=[a,b].map(sewn),{support:{press}}=settled('bed',1.893,berth,{recline:1})
 const meshes=group=>group.getObjectsByProperty('isMesh',true),same=(x,y,why)=>meshes(x).forEach((m,k)=>{for(const name of ['position','normal','color'])assert.deepEqual(m.geometry.attributes[name].array,meshes(y)[k].geometry.attributes[name].array,why+m.name+name)})
 assert.ok(meshes(a).length>=5,'枕头上的滚边、荷叶边不见了')
 one(pillowFree);two(pillowFree)
 const fresh=meshes(a).map(m=>m.geometry.attributes.position.array.slice()),now=pillowNow()
 for(let k=0;k<=50;k++)one(pillowAt(9+k/8,{},now),press)
 two(pillowAt(9+50/8),press)
 same(a,b,'一路放过来的不一样 ')
 // 枕面从算好的点上穿过去。靠边的几格另有缝上抽线的一起一伏，不算。
 const x=pillowIn('enter',9+50/8),face=meshed(a.getObjectByName('bed_PillowFace'),'枕面')
 let far=0
 for(let i=6;i<cols-6;i++)for(let j=6;j<rows-6;j++)far=Math.max(far,Math.abs(apart(face,new T.Vector3().fromArray(x,3*(i*rows+j)),.1)))
 console.log('枕面离算好的点最远 mm',(1000*far).toFixed(1))
 assert.ok(far<.008,'枕面没有铺在算好的样子上')
 one(pillowFree)
 meshes(a).forEach((m,k)=>assert.deepEqual(m.geometry.attributes.position.array,fresh[k],'人走了枕头没有还原'))
})
test('针织毯在粗一点的网上算，和一个点一个点老实算的看不出差别；悬着的手脚怎么动都不重算',()=>{
 const knit=pick('KnittedThrow').getObjectsByProperty('isMesh',true).map(m=>({m,world:xyz(m)})),a=new T.Vector3(),b=new T.Vector3()
 let worst=0,deepest=0,many=0,off=0
 for(const [x,z,load,recline] of [[1.50,.24,1,0],[1.893,berth,1,1],[1.70,.22,.6,0]]){
  const {support}=settled('bed',x,z,{load,recline})
  update({pose:{support}})
  for(const {m,world} of knit){
   const now=xyz(m),pressing=presser(support.press,pads.throw.far,.6)
   for(let i=0;i<world.count;i++){
    a.fromBufferAttribute(world,i);const {y}=a
    deformSupport('throw',a,support,pressing)
    const d=b.fromBufferAttribute(now,i).distanceTo(a)
    worst=Math.max(worst,d);deepest=Math.max(deepest,y-b.y);many++;off+=d>.001
   }
  }
 }
 console.log('针织毯最多差 mm',(1000*worst).toFixed(2),'差过一毫米的点',(100*off/many).toFixed(2)+'%','最深陷 mm',(1000*deepest).toFixed(1))
 assert.ok(deepest>.03,'针织毯没有跟着床垫凹')
 assert.ok(worst<.0025&&off/many<.003)
 // 她坐着不动，只有抬在半空的那只手在挥。
 const all=bed.getObjectsByProperty('isMesh',true),{support}=settled('bed',1.50,-.06),wave=up=>({pose:{support:{...support,press:[...support.press,limb(1.6,up,.1,1.7,up,.1,.045)]}}})
 update(wave(.70))
 const before=all.map(m=>m.geometry.attributes.position.version)
 update(wave(.80))
 assert.deepEqual(all.map(m=>m.geometry.attributes.position.version),before)
 update(wave(.30))
 assert.notDeepEqual(all.map(m=>m.geometry.attributes.position.version),before,'手按下来，床却没有跟着陷')
 update({})
})
test('手部查询、近侧被面在盖上、翻身和推开时贴合同一条曲面',()=>{
 let worst=0,sum=0,count=0
 // 从叠在床尾、拉到一半、刚躺下、盖稳、看平板，睡着以后四趟翻身各取半路和停稳，到起身推回去。
 const turned=rolls.flatMap((_,i)=>[2,lasts(rolls[i])].map(t=>({weight:1,clock:lain,breath:.5,pass:i+1,t})))
 for(const cover of [{weight:0},{weight:.6,clock:6.4,breath:.26},{weight:1,clock:lain},{weight:1,clock:lain,after:AFTER},{weight:1,clock:down,view:1},...turned,{weight:1,clock:down,out:1,breath:.3},{weight:.5,clock:6.6,out:1}]){
   update({pose:{cover}})
   // 被头那条翻边单独是一块裁片，和被面接成一张。
   const cloth={Top:['Top','Turn'],Turn:['Turn'],HeadHem:['HeadHem']}
   for(const kind of ['Top','Turn','HeadHem']){
     const pieces=cloth[kind].map(k=>pick('Fold_'+k)).map(m=>({p:xyz(m),index:m.geometry.index}))
     for(const [u,v] of [[.42,.685],[.5,.48],[.113,.91],[0,.15],[.77,.33],[.26,.62]]){
       const {point,normal}=quiltAt(cover,kind,u,v)
       assert.ok(Math.abs(normal.length()-1)<1e-6)
       const tri=new T.Triangle(),near=new T.Vector3()
       let d=Infinity
       for(const {p,index} of pieces)for(let t=0;t<index.count;t+=3){
         tri.a.fromBufferAttribute(p,index.getX(t))
         tri.b.fromBufferAttribute(p,index.getX(t+1))
         tri.c.fromBufferAttribute(p,index.getX(t+2))
         d=Math.min(d,tri.closestPointToPoint(point,near).distanceTo(point))
       }
       worst=Math.max(worst,d);sum+=d;count++
       // 三角形在针脚的弯处抄近路，差的就是这一点。正好压在褶子里的多差一点。
       assert.ok(d<.0025,[JSON.stringify(cover),kind,u,v,d].join(','))
     }
   }
 }
 assert.ok(sum/count<.0004,'平均差了 '+sum/count)
 // 起身时被头从胸口推回脚边。坐直时已经推开了，两脚下床以后落稳。
 const edge=clock=>quiltAt({weight:1,clock,out:1},'Turn',.42,.5).point,chest=edge(down)
 const shove=edge(5.4).sub(chest).multiplyScalar(1000),rested=edge(4.2).sub(chest).multiplyScalar(1000)
 console.log('被边采样曲面误差最大、平均 mm',worst*1000,1000*sum/count,'推被位移 mm',shove.toArray(),'落稳',rested.toArray())
 assert.ok(shove.z>400&&shove.y<0)
 assert.ok(rested.z>400&&rested.y<-20)
 update({})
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
