// 刘海和两鬓在屋里动起来的样子，用真的模型量：站着、走、跑、坐飘窗、上床各演一段，每一绺跟着头晃，不戳进皮肤，不会一帧弹开，落在脸上的影子跟着刘海挪。
// 弹簧骨自己的快慢、帧率、谁压着谁在 apps/widget/test/desktop3d-dangle.test.mjs 里查。好不好看仍要连着看画面。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {faceShell}=await import('@desk/desktop3d/crown.mjs')
const {FRINGE,TEMPLE}=await import('@desk/desktop3d/haircut.mjs')
const {abs,hypot,max,min,floor}=Math
const V=(...a)=>new T.Vector3(...a)
const handset=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
// 长度单位和 desktop3d/dangle.mjs 一样，200 是模型里的 1。每一绺的名字照顶点上记的第几绺数。
const names=[...Object.keys(FRINGE),...['左','右'].flatMap(side=>Object.keys(TEMPLE).map(name=>side+name))]

async function enter(start=layout.start) {
  const parts={}
  for(const name of ['neck','hair'])parts[name]=(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
  const actor=createMotion({model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts,scene:new T.Scene(),layout:{...layout,start},planWalk,floorY,
    social:(rig,pack)=>createSocial({rig,phone:handset.clone(),pack})})
  const all=[]
  actor.root.traverse(o=>{if(o.isSkinnedMesh)all.push(o)})
  const face=all.find(o=>/^09__/.test(o.name)&&o.material.drift),front=all.filter(o=>/^(03|07|27)__/.test(o.name)&&o.geometry.index)
  const {bones,boneInverses}=front[0].skeleton,head=bones.findIndex(b=>b.name==='Head'),moving=new Set(bones.map(b=>names[/^绺(\d+)-0$/.exec(b.name)?.[1]-1]))
  // 会动的那几绺上的点。
  const spots=front.flatMap(mesh=>{
    const {position,lockAt}=mesh.geometry.attributes
    return Array.from({length:position.count},(_,i)=>({mesh,i,rest:V().fromBufferAttribute(position,i),lock:names[lockAt.getX(i)-1],along:lockAt.getY(i),across:lockAt.getZ(i)}))
  }).filter(({lock})=>moving.has(lock))
  const back=new T.Matrix4()
  // 一批点此刻在头上的哪里，照建模时的坐标。
  const now=some=>{
    back.multiplyMatrices(bones[head].matrixWorld,boneInverses[head]).invert()
    for(const {skeleton} of front)skeleton.update()
    return some.map(({mesh,i})=>mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld).applyMatrix4(back))
  }
  // 皮肤到发际为止，外面没有皮肤可戳。贴着发际的那一圈要照脑袋圆过去的样子量，不能当成和额头一样高。
  const edge=faceShell(actor.root,false),skin=faceShell(actor.root,false,2),over=p=>edge(p)===Infinity?Infinity:200*skin(p)
  const ends=[...moving].filter(Boolean).map(name=>spots.find(({lock,along,across})=>lock===name&&along===1&&!across))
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
for(const [name,{start,seconds,input}] of Object.entries(scenes))test(name+'时每一绺都跟着头晃，不戳进皮肤，不忽然弹开',async()=>{
  const {actor,spots,ends,now,over}=await enter(start?layout.spots[start]:undefined),fringe=spots.filter(({lock})=>lock in FRINGE),clear=fringe.map(({rest})=>min(0,over(rest)))
  const far=ends.map(()=>0),past=[]
  let kick=0,deep=0
  for(let i=0;i<=seconds*60;i++) {
    actor.update({time:i/60,...input(i/60)})
    past.push(now(ends))
    past.at(-1).forEach((p,k)=>{
      far[k]=max(far[k],200*p.distanceTo(ends[k].rest))
      // 相邻三帧里，快慢一下子变了多少。
      if(i>1)kick=max(kick,200*p.clone().addScaledVector(past.at(-2)[k],-2).add(past.at(-3)[k]).length())
    })
    if(i%10===0)now(fringe).forEach((p,k)=>{deep=max(deep,clear[k]-over(p))})
  }
  const most=max(...far.filter((_,k)=>ends[k].lock in FRINGE))
  console.log(name,'刘海的梢最多挪',most.toFixed(0),'动得最少的一绺',min(...far).toFixed(0),'一帧里快慢最多变',kick.toFixed(1),'进皮肤',deep.toFixed(1))
  assert.ok(min(...far)>15&&most<115,`梢头挪了 ${min(...far)} 到 ${most}`)
  assert.ok(kick<28,'忽然弹开 '+kick)
  assert.ok(deep<3,'戳进皮肤 '+deep)
})

test('落在脸上的影子跟着刘海挪',async()=>{
  const {actor,face,spots,now}=await enter(),{drift}=face.material,{data}=drift.image
  // 额头正中那一格，和它附近的头发。
  const k=drift.places.findIndex(([x,y])=>abs(x)<=10&&abs(y-460)<=10),[x,y]=drift.places[k],near=spots.filter(({lock,rest:p})=>lock in FRINGE&&hypot(200*p.x-x,701-200*p.y-y)<14)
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
