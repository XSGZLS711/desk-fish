// 刘海在屋里动起来的样子，用真的模型量：站着、走、跑、坐飘窗、上床各演一段，刘海跟着头晃，不戳进额头，不会一帧弹开，落在脸上的影子跟着它挪。
// 弹簧骨自己的快慢、帧率和接缝在 apps/widget/test/desktop3d-bangs.test.mjs 里查。好不好看仍要连着看画面。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {abs,ceil,hypot,max,min,round,floor}=Math
const V=(...a)=>new T.Vector3(...a)
const handset=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
// 长度单位和 desktop3d/bangs.mjs 一样，200 是模型里的 1。五绺刘海的发梢看着像 [x, y]。
const tips=[[-151,499],[-14,512],[10,520],[111,491],[97,422]]

async function enter(start=layout.start) {
  const parts={}
  for(const name of ['neck','hair'])parts[name]=(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
  const actor=createMotion({model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts,scene:new T.Scene(),layout:{...layout,start},planWalk,floorY,
    social:(rig,pack)=>createSocial({rig,phone:handset.clone(),pack})})
  const all=[]
  actor.root.traverse(o=>{if(o.isSkinnedMesh)all.push(o)})
  const face=all.find(o=>/^09__/.test(o.name)&&o.material.drift),fringe=all.filter(o=>/^(03|27)__/.test(o.name)&&o.geometry.index)
  const {bones,boneInverses}=fringe[0].skeleton,head=bones.findIndex(b=>b.name==='Head'),own=new Set(bones.flatMap((b,i)=>b.name.startsWith('刘海')?[i]:[]))
  // 跟着刘海那几节骨头走的点。
  const spots=fringe.flatMap(mesh=>{
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    return Array.from({length:position.count},(_,i)=>({mesh,i,rest:V().fromBufferAttribute(position,i),
      swings:[0,1,2,3].some(k=>skinWeight.getComponent(i,k)>.02&&own.has(skinIndex.getComponent(i,k)))})).filter(s=>s.swings)
  })
  const back=new T.Matrix4(),p=V()
  // 一批点此刻在头上的哪里，照建模时的坐标。
  const now=some=>{
    back.multiplyMatrices(bones[head].matrixWorld,boneInverses[head]).invert()
    for(const {skeleton} of fringe)skeleton.update()
    return some.map(({mesh,i})=>mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld).applyMatrix4(back))
  }
  // 额头的皮肤有多靠前，每四个单位一格。
  const skin=new Map(),cell=(x,y)=>round(50*x)+','+round(50*y),{position}=face.geometry.attributes,{index}=face.geometry
  for(let i=0;i<index.count;i+=3) {
    const [a,b,c]=[0,1,2].map(k=>V().fromBufferAttribute(position,index.getX(i+k)))
    if(max(a.z,b.z,c.z)<.7||max(a.y,b.y,c.y)<.8)continue
    const n=ceil(max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))/.015)
    for(let u=0;u<=n;u++)for(let v=0;u+v<=n;v++) {
      p.copy(a).multiplyScalar(1-(u+v)/n).addScaledVector(b,u/n).addScaledVector(c,v/n)
      const key=cell(p.x,p.y);skin.set(key,max(skin.get(key)??-Infinity,p.z))
    }
  }
  const over=q=>200*(q.z-(skin.get(cell(q.x,q.y))??-Infinity))
  const ends=tips.map(([x,y])=>spots.reduce((a,b)=>{const far=({rest:q})=>hypot(200*q.x-x,701-200*q.y-y);return far(b)<far(a)?b:a}))
  return {actor,face,spots,ends,now,over}
}
const lap=[{x:-.9,z:.6},{x:.65,z:.5},{x:.4,z:-.75},{x:-.9,z:-.6}]
const sit=site=>()=>({things:{tablet:'desk',phone:'pocket'},target:layout.spots[site],gesture:{name:site,at:.5,hold:true,variant:'read'}})
const scenes={
  站着:{seconds:10,input:()=>({})},
  走一圈:{seconds:9,input:t=>({style:'daily',target:lap[min(3,floor(t/3))]})},
  跑一圈:{seconds:7,input:t=>({style:'run',target:lap[min(3,floor(t/2))]})},
  坐飘窗:{start:'window',seconds:14,input:sit('window')},
  上床睡觉:{start:'bed',seconds:20,input:sit('bed')},
}
for(const [name,{start,seconds,input}] of Object.entries(scenes))test(name+'时刘海跟着头晃，不戳进额头，不忽然弹开',async()=>{
  const {actor,spots,ends,now,over}=await enter(start?layout.spots[start]:undefined),clear=spots.map(({rest})=>min(0,over(rest)))
  let last,far=0,quick=0,deep=0
  for(let i=0;i<=seconds*60;i++) {
    actor.update({time:i/60,...input(i/60)})
    const at=now(ends)
    at.forEach((p,k)=>{far=max(far,200*p.distanceTo(ends[k].rest));if(last)quick=max(quick,200*p.distanceTo(last[k]))})
    last=at
    // 再往两边是贴着脸侧的头发，底下没有额头。
    if(i%10===0)now(spots).forEach((p,k)=>{if(abs(p.x)<.6&&p.distanceTo(spots[k].rest)>.01)deep=max(deep,clear[k]-over(p))})
  }
  console.log(name,'发梢最多挪',far.toFixed(0),'一帧最多动',quick.toFixed(1),'进皮肤',deep.toFixed(1))
  assert.ok(far>12&&far<80,'发梢挪了 '+far)
  assert.ok(quick<12,'一帧里动了 '+quick)
  assert.ok(deep<9,'戳进额头 '+deep)
})

test('落在脸上的影子跟着刘海挪',async()=>{
  const {actor,face,spots,now}=await enter(),{drift}=face.material,{data}=drift.image
  // 额头正中那一格，和它附近的头发。
  const k=drift.places.findIndex(([x,y])=>abs(x)<=10&&abs(y-460)<=10),[x,y]=drift.places[k],near=spots.filter(({rest:p})=>hypot(200*p.x-x,701-200*p.y-y)<14)
  let most=0
  for(let i=0;i<=8*60;i++) {
    const seen=drift.version
    actor.update({time:i/60,...scenes.走一圈.input(i/60)})
    assert.ok(drift.version>seen,'影子没有重画')
    if(i%6)continue
    const mean=200*now(near).reduce((sum,p,j)=>sum+p.x-near[j].rest.x,0)/near.length,told=(data[2*k]-128)/2
    most=max(most,abs(mean))
    assert.ok(abs(told-mean)<.25*abs(mean)+1,`第 ${i/60} 秒影子挪了 ${told}，头发挪了 ${mean}`)
  }
  assert.ok(most>4,'头发只挪了 '+most)
})
