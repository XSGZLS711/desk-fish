// 枕头是软的：头枕下去的地方凹，旁边鼓起来托着脸，人走了慢慢鼓回原样。脸、手都不从枕面里穿过去。
// 枕头每一刻什么样是照她的动作离线算好的（motion/studio/pillow/build/）。她的动作、床或者脖子改了却没有重算，这里会报。
// 用真实的人物、枕头和被子量，从上床、四趟翻身一直量到起床。
import test from 'node:test'
import assert from 'node:assert/strict'
import {surface} from '../motion/life/readproof/mesh.mjs'
import {above,apart} from './probe.mjs'
import {T,stage} from '../motion/studio/pillow/build/stage.mjs'
import {spans as baked} from '../motion/studio/pillow/build/takes.mjs'
import {cols,rows} from '../motion/studio/pillow/nodes.mjs'
const {pillowFree,topAt}=await import('../motion/studio/pillow.mjs')
const {max,min,abs,round,hypot}=Math
const mm=x=>(1000*x).toFixed(1),names={enter:'躺下',view:'抱着平板躺下',leave:'起床',curl:'侧过去',flop:'摊开',tuck:'又侧过去',unroll:'转回仰着'}
// 每一趟从第几秒看到第几秒，和算枕头时一样。起床从还躺着时看起。
const spans={...baked,leave:[0,baked.leave[1]]}

// p 陷进枕面多深，没有陷进去、不在枕头上方的是 0。
const sunk=(face,p)=>above([face],p)<0?abs(apart(face,p,.1)):0
const points=(mesh,each,every=1)=>{
  mesh.skeleton.update()
  const p=new T.Vector3()
  for(let i=0;i<mesh.geometry.attributes.position.count;i+=every)each(mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld))
}

for(const which of Object.keys(spans))test(names[which]+'时脸和手不穿过枕头，枕头一帧一帧接得上',async()=>{
  const scene=await stage(which),[from,to]=spans[which],face=surface(scene.bed.getObjectByName('bed_PillowFace'),'枕面')
  // 脸，和两只手、小臂。
  const parts={脸:scene.skins(/^09__|^右脸颊/),右手:scene.skins(/^30__/),左手:scene.skins(/^31__/)}
  const deepest=Object.fromEntries(Object.keys(parts).map(name=>[name,{k:0,time:0}]))
  let before=null,jump={k:0},seen=0
  scene.to(from)
  while(scene.time<to){
    scene.step()
    // 每一帧看枕头跳没跳，每十分之一秒量一次陷进去多深。
    const {x}=scene.state.pillow
    if(before&&x!==before)for(let i=0;i<x.length;i+=3){const k=hypot(x[i]-before[i],x[i+1]-before[i+1],x[i+2]-before[i+2]);if(k>jump.k)jump={k,time:scene.time}}
    before=x
    if(round(scene.time*60)%6)continue
    seen++
    scene.look();face.refresh()
    for(const [name,meshes] of Object.entries(parts))for(const mesh of meshes)points(mesh,p=>{const k=sunk(face,p);if(k>deepest[name].k)deepest[name]={k,time:scene.time}},2)
  }
  assert.ok(seen>20,'只量了 '+seen+' 次')
  console.log(names[which],'量了',seen,'次，陷进枕面最深 mm',Object.entries(deepest).map(([name,{k,time}])=>name+' '+mm(k)+'（'+time.toFixed(1)+' 秒）').join(' '),'枕头一帧最多动 mm',mm(jump.k)+'（'+(jump.time??0).toFixed(2)+' 秒）')
  // 脸和枕头都是软的，挨着的地方差一厘米看不出来。
  assert.ok(deepest.脸.k<.015,'脸陷进枕头里了')
  assert.ok(deepest.右手.k<.006&&deepest.左手.k<.006,'手穿进枕头里了')
  assert.ok(jump.k<.012,'枕头跳了一下')
})

test('头一落，枕头凹下去、朝屋里这边撑开、旁边鼓起来，多晃一下才停；起床以后和没人枕过一模一样',async()=>{
  const {x:rest}=pillowFree,at=(i,j)=>3*(i*rows+j),each=(range,f)=>{for(let i=range[0];i<=range[1];i++)for(let j=range[2];j<=range[3];j++)f(at(i,j))}
  // 凹：上面哪一点往下最多。鼓：朝屋里这边哪一点往上最多。撑开：朝屋里那条缝往外挪了多少。
  const shape=x=>{
    let hollow=0,swell=0,out=0,n=0
    each([0,cols-1,0,rows-1],k=>{hollow=max(hollow,rest[k+1]-x[k+1])})
    each([4,14,6,18],k=>{swell=max(swell,x[k+1]-rest[k+1])})
    each([0,0,6,rows-7],k=>{out+=rest[k]-x[k];n++})
    return {hollow,swell,out:out/n}
  }
  const enter=await stage('enter'),lands=[]
  enter.to(spans.enter[0])
  const early=enter.state.pillow.x.reduce((k,x,i)=>max(k,abs(x-rest[i])),0)
  assert.ok(early<.002,'头还没碰到，枕头先动了 '+mm(early)+' 毫米')
  while(enter.time<spans.enter[1]){enter.step();lands.push({time:enter.time,...shape(enter.state.pillow.x)})}
  const lain=lands.at(-1),most=lands.reduce((a,b)=>b.swell>a.swell?b:a),first=lands.findIndex(s=>s.hollow>.02),calm=lands.slice(lands.indexOf(most)),least=calm.reduce((a,b)=>b.swell<a.swell?b:a)
  console.log('躺稳时凹 / 鼓 / 往外撑 mm',mm(lain.hollow),mm(lain.swell),mm(lain.out),'第几秒碰到',lands[first].time.toFixed(2),'鼓得最高 mm',mm(most.swell)+'（'+most.time.toFixed(2)+' 秒）','回落到 mm',mm(least.swell)+'（'+least.time.toFixed(2)+' 秒）')
  assert.ok(lain.hollow>.10,'头没有把枕头压凹')
  assert.ok(lain.swell>.015,'旁边没有鼓起来')
  assert.ok(lain.out>.010,'枕头没有往外撑开')
  assert.ok(most.swell-least.swell>.004&&least.time>most.time,'落下去没有晃一下')
  const leave=await stage('leave')
  leave.to(0)
  assert.ok(shape(leave.state.pillow.x).hollow>.10)
  leave.to(spans.leave[1]+1)
  leave.look()
  assert.equal(leave.state.pillow,pillowFree,'人走了枕头没有还原')
  // 画出来的那一层也回到原样。
  const now=leave.bed.getObjectByName('bed_PillowFace').geometry.attributes.position.array,fresh=(await stage('leave')).bed.getObjectByName('bed_PillowFace').geometry.attributes.position.array
  assert.deepEqual(now,fresh)
})

test('头落枕以后，右鬓角搭在枕头上往屋里铺开，不像被枕头吞掉一截，也不铺出枕头',async()=>{
  const scene=await stage('enter')
  scene.to(spans.enter[1]);scene.look()
  const {x,top}=scene.state.pillow,high=p=>p.y-topAt(top,p.x,p.z),lock=[]
  let low=9,cheek=9,side=9
  for(const mesh of scene.skins(/^07__/))points(mesh,p=>{const h=high(p);low=min(low,h);if(h<.02)lock.push(p.x)})
  // 脸挨着枕头的地方，最靠屋里的一点；枕头最靠屋里的一点。
  for(const mesh of scene.skins(/^09__|^右脸颊/))points(mesh,p=>{if(abs(high(p))<.01)cheek=min(cheek,p.x)})
  for(let i=0;i<x.length;i+=3)side=min(side,x[i])
  lock.sort((a,b)=>a-b)
  const half=cheek-lock[lock.length>>1],far=cheek-lock[0]
  console.log('右鬓角搭在枕头上',lock.length,'点，一半铺到脸外 mm',mm(half),'最远 mm',mm(far),'离枕头边 mm',mm(lock[0]-side),'离枕面最近 mm',mm(low))
  assert.ok(lock.length>1000,'鬓角没有搭在枕头上')
  assert.ok(low>0,'鬓角陷进枕头里了')
  assert.ok(half>.04,'鬓角缩在脸底下')
  assert.ok(lock[0]>side+.02,'鬓角铺出枕头了')
})
