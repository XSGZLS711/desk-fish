// 背后的半扎。用真实的骨架、头发模型和家具位置，把站、走、跑、坐飘窗、画画和上床各演一遍。
// 旧长发要换干净，站着时保持捏好的样子。发束不陷进身子、家具和玻璃，不从胸前和手臂里穿过，也不会一帧弹开。
// 帧率不同、时钟跳过一段、屋里有两个人时都要稳得住。好不好看仍要连着看画面。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {hypot,min,max,abs,floor,sin,cos,PI}=Math
const V=(...a)=>new T.Vector3(...a)

async function enter(start=layout.start) {
  const parts={}
  for(const name of ['neck','eyes','fringe','hair'])parts[name]=(await glb(new URL('../studio/models/'+name+'.glb',import.meta.url))).scene
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
  const actor=createMotion({model,parts,scene:new T.Scene(),layout:{...layout,start},planWalk,floorY,fringeInertia:true})
  const hair=actor.root.getObjectByName('半扎长发'),{bones,boneInverses}=hair.skeleton
  // 第一根是头，后面是十一列发骨，每列七节，从发根到发梢。
  return {actor,hair,bones,binds:boneInverses.map(m=>m.clone()),
    places:()=>bones.slice(1).map(b=>V().setFromMatrixPosition(b.matrixWorld))}
}
const farthest=(a,b)=>max(...a.map((p,i)=>p.distanceTo(b[i])))

test('旧长发换干净，正面的头发还在，新的三块和头共用一副骨架',async()=>{
  const {actor,bones}=await enter(),meshes=[],named=pattern=>meshes.filter(o=>pattern.test(o.name))
  actor.root.traverse(o=>{if(o.isMesh)meshes.push(o)})
  assert.deepEqual(named(/^(00|01|04|11|14|22|27)__/).map(o=>o.name),[],'还留着旧长发')
  for(const front of [/^03__/,/^07__/,/^15__/,/^额发/,/^游丝/])assert.equal(named(front).length,1,'正面的头发不对 '+front)
  assert.equal(bones.length,1+11*7)
  assert.equal(bones[0],actor.root.getObjectByName('Head'))
  assert.equal(actor.root.getObjectsByProperty('name','Head').length,1)
  for(const name of ['半扎长发','半扎两侧','脑后蝴蝶结']) {
    const mesh=actor.root.getObjectByName(name),{position,normal,skinWeight}=mesh.geometry.attributes
    assert.equal(mesh.skeleton.bones,bones,name+' 没挂在同一副骨架上')
    for(const a of [position,normal,skinWeight])assert.ok(a.array.every(Number.isFinite),name)
    for(let i=0;i<skinWeight.count;i++)assert.ok(abs(skinWeight.getX(i)+skinWeight.getY(i)+skinWeight.getZ(i)+skinWeight.getW(i)-1)<.003,name+' 权重')
  }
  // 原来垂在长发外面的细丝不要了，只留眉边的几缕。
  const {index,attributes:{uv}}=named(/^游丝/)[0].geometry
  for(let i=0;i<index.count;i++)assert.ok(uv.getX(index.getX(i))>=24)
})

for(const yaw of [layout.start.yaw,2.4])test('站着时头发就是捏好的样子，朝向 '+yaw,async()=>{
  const {actor,bones,binds,places}=await enter({...layout.start,yaw})
  const sculpted=binds.slice(1).map(m=>V().setFromMatrixPosition(m.clone().invert()).applyMatrix4(binds[0]))
  let far=0,before,step=0
  // 两秒以后她会开始左右看。这之前头只随着呼吸轻轻动，发梢跟着差几厘米。
  for(let i=0;i<=120;i++) {
    actor.update({time:i/60})
    const now=places()
    far=max(far,farthest(now,sculpted.map(p=>p.clone().applyMatrix4(bones[0].matrixWorld))))
    if(before)step=max(step,farthest(now,before))
    before=now
  }
  console.log('离捏好的位置最远 mm',(far*1000).toFixed(1),'一帧最多动 mm',(step*1000).toFixed(2))
  assert.ok(far<.045,'头发变了样')
  assert.ok(step<.003,'站着还在抖')
})

// 每列的方位角，正后方为零，往她左手边为正。
const columns=[-108,-90,-72,-48,-24,0,24,48,72,90,108]
// 陷进去多深，单位米，不大于零就是在外面。尺寸从家具模型量来，和代码里推头发的那几个面分开写。
const solids={
  地板:(x,y)=>-y,
  玻璃:(x,y,z)=>z<-1.5?hypot(x,z)-2.76:0,
  飘窗坐垫:(x,y,z)=>z<-.95&&abs(x)<-.75*z&&y>.02?min(.198-y,hypot(x,z)-1.64):0,
  床垫:(x,y,z)=>z>-.88&&z<.77&&x<2.6?min(.33-y,x-1.45):0,
  床头板:(x,y,z)=>x>1.46&&x<2.55&&z>-1?min(-.915-z,.83-y):0,
  塔墙:(x,y,z)=>x>0?hypot(x,z)-2.73:0,
  桌面:(x,y,z)=>abs(z)<1.05&&y>.35?min(.405-y,-1.83-x):0,
}
const lap=[{x:-.9,z:.6},{x:.65,z:.5},{x:.4,z:-.75},{x:-.9,z:-.6}]
const sit=(site,until)=>t=>({target:layout.spots[site],gesture:{name:site,at:.5,hold:site!=='desk',variant:'read',...(t>until&&{until})}})
const scenes={
  走一圈:{seconds:14,input:t=>({style:'daily',target:lap[min(3,floor(t/3))]})},
  跑一圈:{seconds:12,input:t=>({style:'run',target:lap[min(3,floor(t/2))]})},
  坐飘窗:{start:'window',seconds:34,input:sit('window',22),settled:[9,21],hang:[0,0,1]},
  画画:{start:'desk',seconds:30,input:sit('desk',Infinity)},
  上床睡觉:{start:'bed',seconds:36,input:sit('bed',22),settled:[9,21],hang:[-1,0,0],lying:true},
}
const arms=[['UpperArmL','ForearmL',.036],['ForearmL','HandL',.030],['UpperArmR','ForearmR',.036],['ForearmR','HandR',.030]]
for(const [name,{start,seconds,input,settled,hang,lying}] of Object.entries(scenes))test(name+'时头发不陷进身子和家具，不会一帧弹开',async()=>{
  const {actor,hair,bones,places}=await enter(start?layout.spots[start]:layout.start),bone=n=>actor.root.getObjectByName(n)
  // 身子的几个球和胶囊。代码里一步只往外挪一点，这里用库里原来的算法，按骨头真正在的地方量实际陷了多深。
  const body=[]
  actor.root.traverse(o=>{if(o.shape?.calculateCollision&&o.parent.isBone)body.push([o,Object.getPrototypeOf(o.shape).calculateCollision,new T.Matrix4()])})
  assert.equal(body.length,8)
  const p=V(),a=V(),b=V(),out=V(),hip=V(),up=V(),front=V(),side=V(),deep={}
  const note=(what,depth,time)=>{if(depth>(deep[what]?.[0]??0))deep[what]=[depth,time]}
  const count=hair.geometry.attributes.position.count
  let before,peak=0,when=0,facing=1,pierced=0
  for(let i=0;i<=seconds*60;i++) {
    const time=i/60
    actor.update({time,...input(time)})
    const now=places()
    if(before){const v=farthest(now,before)*60;if(v>peak){peak=v;when=time}}
    before=now
    for(const [o,,here] of body) {
      here.copy(o.parent.matrixWorld).setPosition(p.copy(o.shape.offset).applyMatrix4(o.parent.matrixWorld))
      assert.ok(p.distanceTo(out.setFromMatrixPosition(o.colliderMatrix))<1e-6,'挡头发的身子没有跟着她走')
    }
    if(i%3===0) {
      bone('Hips').getWorldPosition(hip);bone('Head').getWorldPosition(up).sub(hip)
      const tall=up.length(),yaw=actor.root.rotation.y
      front.set(sin(yaw),0,cos(yaw)).projectOnPlane(up.normalize()).normalize();side.crossVectors(up,front)
      now.forEach((q,k)=>{
        const r=k%7,c=(k-r)/7
        if(!r)return
        for(const [what,depth] of Object.entries(solids))note('发束中心进'+what,depth(q.x,q.y,q.z),time)
        // 躺着时头枕在头发上，后脑那个球不算。
        for(const [o,measure,here] of body)if(!lying||o.parent!==bones[0])note('发束中心进身子',-measure.call(o.shape,here,q,0,out),time)
        // 胸前和肚子前面，左右各十一厘米。
        a.lerpVectors(now[k-1],q,.5).sub(hip)
        const h=a.dot(up)
        if(h>0&&h<tall&&a.dot(front)>-.02)note('发束从胸前穿过',.11-abs(a.dot(side)),time)
        // 坐稳、躺稳以后，平铺在床上的一节外面朝上，垂着的朝屋里。最外侧两绺细，不算。
        if(!settled||time<settled[0]||time>settled[1]||r<2||r>5||c<1||c>7)return
        b.subVectors(now[k+1],q).normalize()
        const turn=columns[c]*PI/180
        out.set(sin(turn),0,-cos(turn)).transformDirection(bones[1+k].matrixWorld)
        if(b.y<-.85)facing=min(facing,out.dot(p.set(...hang)))
        else if(lying&&b.y>-.45)facing=min(facing,out.y)
      })
    }
    if(i%6===0) {
      const limbs=arms.map(([from,to,r])=>[bone(from).getWorldPosition(V()),bone(to).getWorldPosition(V()),r])
      let inside=0
      for(let j=3;j<count;j+=29) {
        hair.getVertexPosition(j,p).applyMatrix4(hair.matrixWorld)
        for(const [what,depth] of Object.entries(solids))note('发面进'+what,depth(p.x,p.y,p.z),time)
        if(limbs.some(([from,to,r])=>{b.subVectors(to,from);a.subVectors(p,from);return a.addScaledVector(b,-min(1,max(0,a.dot(b)/b.lengthSq()))).length()<r}))inside+=29
      }
      pierced=max(pierced,inside/count)
    }
  }
  assert.ok(before.every(q=>q.toArray().every(Number.isFinite)))
  console.log(name,'发骨最快 m/s',peak.toFixed(2),'在 '+when.toFixed(1)+' 秒',Object.entries(deep).map(([k,[d,t]])=>`${k} ${(d*1000).toFixed(0)} mm（${t.toFixed(1)} 秒）`).join('，')||'哪里都没陷进去','在手臂里的发面 ‰',(pierced*1000).toFixed(1),settled?'朝外最少 '+facing.toFixed(2):'')
  assert.ok(peak<3,'头发弹了一下')
  assert.ok(facing>.4,'头发拧过来了')
  assert.ok(pierced<.012,'头发从手臂里穿过')
  // 发束有几厘米粗，搭在边角上时外层会陷进一点，上床和起身时滑过床沿最明显。
  for(const [what,[depth]] of Object.entries(deep))assert.ok(depth<(what.startsWith('发面')?.075:what==='发束中心进身子'?.02:.03),what)
})

test('三十帧和六十帧、一百二十帧走出来的头发差不多',async()=>{
  const {seconds,input}=scenes.走一圈,runs=[]
  for(const hz of [60,30,120]) {
    const {actor,places}=await enter(),rows=[]
    for(let i=0;i<=seconds*hz;i++){actor.update({time:i/hz,...input(i/hz)});if(i%(hz/10)===0)rows.push(places())}
    runs.push(rows)
  }
  for(const [k,hz] of [[1,30],[2,120]]) {
    const gaps=runs[0].flatMap((row,i)=>row.map((p,j)=>p.distanceTo(runs[k][i][j]))),mean=gaps.reduce((a,b)=>a+b)/gaps.length
    console.log(hz,'帧和 60 帧比，平均差 mm',(mean*1000).toFixed(1),'最多',(max(...gaps)*1000).toFixed(0))
    assert.ok(mean<.016&&max(...gaps)<.1)
  }
})

test('时钟跳过一大段或倒回去，头发就地落好，不从别处甩过来',async()=>{
  const {actor,places}=await enter()
  for(let i=0;i<120;i++)actor.update({time:i/60})
  for(const time of [50,1.5]) {
    actor.update({time})
    let before=places()
    for(let i=1;i<=30;i++) {
      actor.update({time:time+i/60})
      const now=places(),moved=farthest(now,before)
      assert.ok(moved<.006,`跳到 ${time} 秒后第 ${i} 帧动了 ${(moved*1000).toFixed(1)} mm`)
      before=now
    }
  }
})

test('屋里有两个人，一个躺下不影响另一个站着的头发',async()=>{
  const {input}=scenes.上床睡觉
  async function stand(beside) {
    const {actor,places}=await enter(),rows=[]
    for(let i=0;i<=11*60;i++) {
      beside?.actor.update({time:i/60,...input(i/60)})
      actor.update({time:i/60})
      if(i%20===0)rows.push(places())
    }
    return rows
  }
  // 先一个人站完，再换成旁边有人上床，两次要一模一样。
  const alone=await stand(),near=await stand(await enter(layout.spots.bed))
  alone.forEach((row,i)=>assert.equal(farthest(row,near[i]),0))
})
