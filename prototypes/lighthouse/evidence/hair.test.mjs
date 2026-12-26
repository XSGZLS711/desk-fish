// 背后的半扎。用真实的骨架、头发模型和家具，把站、走、跑、坐飘窗、画画和上床各演一遍。
// 旧长发要换干净，站着时保持捏好的样子。发束不陷进身子、家具和玻璃，不从胸前和手臂里穿过，也不会一帧弹开。
// 坐在飘窗上、躺在床上时换成拆开的那一副，拿看得见的发面和枕头、床单、被子、靠垫、窗子的实物网格比，不拿简化的碰撞面比。
// 帧率不同、时钟跳过一段、屋里有两个人时都要稳得住。好不好看仍要连着看画面。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
import {relief} from './relief.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {dressBed}=await import('../motion/studio/linens.mjs'),{upholstery}=await import('../motion/upholstery.mjs')
const {part,staticSet}=await import('../art/studio/index.mjs')
const {bedVisit}=await import('../motion/life/bed.mjs'),{whole:lying}=await import('../motion/life/rest.mjs')
const {SETTLE,firstTime,passes,turns}=await import('../motion/life/asleep.mjs')
const {hypot,min,max,abs,floor,atan2,PI}=Math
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

test('旧长发换干净，正面的头发还在，新的几块和头共用一副骨架',async()=>{
  const {actor,hair,bones}=await enter(),meshes=[],named=pattern=>meshes.filter(o=>pattern.test(o.name))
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
  // 坐下、躺下才换上的那一副，先藏着。一进房间先用同样的材质、网格画一个看不见的点，头一回坐下时才不会顿一下。
  const spare=named(/^散开·\S+$/)
  assert.equal(spare.length,4)
  for(const mesh of spare) {
    assert.ok(!mesh.visible&&mesh.skeleton===hair.skeleton,mesh.name)
    const dot=actor.root.getObjectByName(mesh.name+' · 先画一遍'),{index,attributes}=dot.geometry
    assert.ok(dot.visible&&dot.castShadow&&dot.material===mesh.material&&dot.customDepthMaterial===mesh.customDepthMaterial,dot.name)
    assert.ok(Object.entries(mesh.geometry.attributes).every(([k,a])=>attributes[k]===a)&&index.array.every(i=>i===0),dot.name)
    // 先画远近的那一遍换了材质，不算画过。
    dot.onAfterRender(null,null,null,null,new T.Material())
    assert.ok(dot.parent,'影子和远近还没画就拿掉了')
    dot.onAfterRender(null,null,null,null,mesh.material)
    assert.equal(dot.parent,null)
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
const sit=(site,until,variant='read')=>t=>({target:layout.spots[site],gesture:{name:site,at:.5,hold:site!=='desk',variant,...(t>until&&{until})}})
// 睡着以后的四趟翻身，每一趟从开始前两秒走到翻完落稳后一秒，中间的几十秒直接跳过去。
const rolls=turns.map(pass=>{const go=.5+lying(bedVisit)+firstTime(pass,.5);return {go,stop:go+passes[pass].long+SETTLE+1}})
const frames=(from,to)=>Array.from({length:floor((to-from)*60)+1},(_,i)=>from+i/60)
// furniture 按实物网格量的家具，settled 坐稳、躺稳的那几秒，clock 不从头走到尾时要走的每一刻。
const scenes={
  走一圈:{seconds:14,input:t=>({style:'daily',target:lap[min(3,floor(t/3))]})},
  跑一圈:{seconds:12,input:t=>({style:'run',target:lap[min(3,floor(t/2))]})},
  画画:{start:'desk',seconds:30,input:sit('desk',Infinity)},
  坐飘窗:{start:'window',seconds:34,input:sit('window',22),furniture:byWindow,settled:[[12,17]]},
  上床睡觉:{start:'bed',seconds:36,input:sit('bed',22),furniture:inBed,settled:[[11,17]]},
  睡着翻身:{start:'bed',clock:[...frames(0,11.5),...rolls.flatMap(({go,stop})=>frames(go-2,stop))],input:sit('bed',Infinity),furniture:inBed,settled:rolls.map(({go})=>[go-1,go])},
  躺着看平板:{start:'bed',seconds:28,input:sit('bed',14,'tablet'),furniture:inBed,settled:[[11,14]]},
}
// 实物网格照她这时坐着、躺着的样子压好，返回一组量陷进去多深的函数。
const load=async name=>{const {scene}=await glb(new URL('../studio/models/'+name+'.glb',import.meta.url));scene.updateMatrixWorld(true);return scene}
const above=p=>V(p.x,p.z,p.y),named=(root,pattern)=>{const all=[];root.traverse(o=>{if(o.isMesh&&pattern.test(o.name))all.push(o)});return all}
// 她自己身上：衣服、皮肤、鞋袜。头发和鳍耳不算。
const clothed=root=>named(root,/^(\d\d__(?!.*(鬓角|卷发|鳍耳))|颈部)/)
const areas={bed:[1.36,-1.1,2.7,.65],window:[-1.35,-2.75,.1,-1.3]}
async function inBed() {
  const bed=await load('bed'),dress=dressBed({parts:{bed},layout,register(){}}),area=areas.bed
  const soft=named(bed,/^bed_(FittedSheet|Pillow|Case)/),quilt=named(bed,/^bed_Fold/),toy=named(bed,/^bed_StripedCase/)
  return state=>{
    dress({pose:state})
    bed.updateMatrixWorld(true)
    return {枕头和床单:relief(soft,above,area),被子:relief(quilt,above,area,{hollow:true}),抱枕:relief(toy,above,area,{hollow:true})}
  }
}
async function byWindow() {
  const bay=await load('bay'),seat=part(bay,'bay_Seat'),rests=['Indigo','Sailor'].map(name=>staticSet(part(seat,`bay_${name}Rest`)))
  const press=upholstery('window',[['indigo',rests[0]],['sailor',rests[1]]])
  // 窗子从塔心往外看，横着按角度算。
  const outward=p=>V(atan2(p.x,-p.z),p.y,-hypot(p.x,p.z)),panes=relief(named(part(bay,'bay_Sash'),/./),outward,[-.7,.2,.3,1.4])
  for(const rest of rests)rest.removeFromParent()
  const pads=relief(named(seat,/./),above,areas.window)
  return state=>{
    press(state)
    return {坐垫:pads,窗子:panes,靠垫:relief(rests.flatMap(rest=>named(rest,/./)),p=>V(p.z,p.y,p.x),[-2.45,.15,-1.5,.75],{hollow:true})}
  }
}
// 最多许陷进去多深，单位米，照头一条对得上的算。停稳以后不许切进枕头、床单、坐垫、靠垫。被子软，压着它的几缕会陷进去一点。
// 平时那一副的发束有几厘米粗，搭在边角上时外层会陷进一些。
const limits=[[/^停稳时切进被子/,.015],[/^停稳时切进/,.002],[/^切进被子/,.03],[/^切进/,.006],[/^发面/,.075],[/^发束中心进身子/,.02],[/./,.03]]
// 拆开的每一缕，从头到梢隔几行取左右两边的一对点，用来看这一缕朝哪面。
function edges({geometry:{index,attributes:{_still,_stilln}}}) {
  const rows=new Map()
  for(const i of new Set(index.array)) {
    const row=_stilln.getW(i)+'/'+_still.getW(i),x=_still.getX(i),pair=rows.get(row)??rows.set(row,{x:[9,-9],i:[]}).get(row)
    if(x<pair.x[0]){pair.x[0]=x;pair.i[0]=i}
    if(x>pair.x[1]){pair.x[1]=x;pair.i[1]=i}
  }
  return [...rows.values()].filter((_,k)=>k%4===0).map(({i})=>i)
}
// 拆开的每一缕，梢头取一点，往回三节再取一点，用来看梢头是不是竖着。
function ends({geometry:{index,attributes:{_still,_stilln}}}) {
  const found=new Map()
  for(const i of new Set(index.array)) {
    const c=_stilln.getW(i),at=16*_still.getW(i),[tip,back]=found.get(c)??found.set(c,[{at:0},{at:0}]).get(c)
    if(at>tip.at)Object.assign(tip,{at,i})
    if(at<10&&at>back.at)Object.assign(back,{at,i})
  }
  return [...found.values()].map(pair=>pair.map(({i})=>i))
}
// 搭在被子上的那几缕离底下多高，底下是布面还是她的身子都行。一行取最低的点，整缕平均，返回最高的一缕。只有梢头搭上去的不算。
function floating({mesh,quilt,solids}) {
  const {index,attributes:{_still,_stilln}}=mesh.geometry,rows=new Map(),locks=new Map(),p=V(),gap=d=>d>0?0:d<0&&d>-1?-d:9
  for(const i of new Set(index.array)) {
    mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld)
    if(gap(quilt(p))===9)continue
    const lock=_stilln.getW(i),row=lock+'/'+_still.getW(i)
    rows.set(row,{lock,high:min(rows.get(row)?.high??9,...solids.map(depth=>gap(depth(p))))})
  }
  for(const {lock,high} of rows.values())locks.set(lock,[...locks.get(lock)??[],high])
  const long=[...locks.values()].filter(rows=>rows.length>=12)
  assert.ok(long.length>=5,'搭在被子上的头发只有 '+long.length+' 缕')
  return max(...long.map(rows=>rows.reduce((a,b)=>a+b)/rows.length))
}
const arms=[['UpperArmL','ForearmL',.036],['ForearmL','HandL',.030],['UpperArmR','ForearmR',.036],['ForearmR','HandR',.030]]
for(const [name,{start,seconds,clock=frames(0,seconds),input,furniture,settled}] of Object.entries(scenes))test(name+'时头发不陷进身子和家具，不会一帧弹开',async()=>{
  const {actor,hair,bones,places}=await enter(start?layout.spots[start]:layout.start),bone=n=>actor.root.getObjectByName(n)
  const loose=['长发','里层','侧发','头顶'].map(n=>bone('散开·'+n)),shape=await furniture?.(),pairs=edges(loose[0]),tails=ends(loose[0])
  // 身子的几个球和胶囊。代码里一步只往外挪一点，这里用库里原来的算法，按骨头真正在的地方量实际陷了多深。
  const body=[]
  actor.root.traverse(o=>{if(o.shape?.calculateCollision&&o.parent.isBone)body.push([o,Object.getPrototypeOf(o.shape).calculateCollision,new T.Matrix4()])})
  assert.equal(body.length,8)
  const p=V(),a=V(),b=V(),out=V(),hip=V(),up=V(),front=V(),side=V(),deep={}
  // 右鬓角的梢头，和拨到耳后的那一段。
  const lock=bone('07__右鬓角'),at=lock.geometry.attributes.position,on=i=>lock.getVertexPosition(i,p).applyMatrix4(lock.matrixWorld)
  const [tip,swept]=[[0,.6,-1,.5],[.8,2,.5,1.1]].map(([x,X,y,Y])=>[...new Set(lock.geometry.index.array)].filter(i=>abs(at.getX(i))>x&&abs(at.getX(i))<X&&at.getY(i)>y&&at.getY(i)<Y))
  const note=(what,depth,time)=>{if(depth>(deep[what]?.[0]??0))deep[what]=[depth,time]}
  // 发面上隔几个面取一个角。几块发面共用一份点，没有画出来的点不算。
  const every=(mesh,step,visit)=>{const {index}=mesh.geometry;for(let j=0;j<index.count;j+=3*step)visit(mesh.getVertexPosition(index.getX(j),p).applyMatrix4(mesh.matrixWorld))}
  let before,facing,peak=0,when=0,quick=0,flashed=0,pierced=0,worn=0,stood=0,arched=0
  for(const [i,time] of clock.entries()) {
    const state=actor.update({time,...input(time)}),whole=hair.visible
    if(i&&time-clock[i-1]>.02)before=facing=undefined
    assert.equal(loose[0].visible,!whole,'两副头发要正好穿着一副')
    // 看得见的那一副走得多快。换了一副的那一帧点数不同，不比。
    const now=whole?places():[]
    if(!whole)every(loose[0],97,p=>now.push(p.clone()))
    if(before?.length===now.length){
      const speeds=now.map((q,k)=>q.distanceTo(before[k])*60),v=max(...speeds)
      if(v>peak){peak=v;when=time}
      quick=max(quick,speeds.filter(v=>v>3).length/speeds.length)
    }
    before=now
    // 每一缕朝着哪面。一帧里转过四十五度，看着就是一闪。
    const faces=whole?undefined:pairs.map(([i,j])=>loose[0].getVertexPosition(j,V()).sub(loose[0].getVertexPosition(i,p)).normalize())
    if(facing&&faces)flashed=max(flashed,faces.filter((v,k)=>v.angleTo(facing[k])>PI/4).length/faces.length)
    facing=faces
    // 躺下、起身时发梢拖在床上，不会自己立起来。
    if(!whole&&start==='bed')for(const [i,j] of tails) {
      for(const [q,v] of [[p,i],[a,j]])loose[0].getVertexPosition(v,q).applyMatrix4(loose[0].matrixWorld)
      p.sub(a)
      if(p.y>1.2*hypot(p.x,p.z))stood=max(stood,p.y)
    }
    for(const [o,,here] of body) {
      here.copy(o.parent.matrixWorld).setPosition(p.copy(o.shape.offset).applyMatrix4(o.parent.matrixWorld))
      assert.ok(p.distanceTo(out.setFromMatrixPosition(o.colliderMatrix))<1e-6,'挡头发的身子没有跟着她走')
    }
    if(i%3===0) {
      bone('Hips').getWorldPosition(hip);bone('Head').getWorldPosition(up).sub(hip)
      const tall=up.length(),yaw=actor.root.rotation.y
      front.set(Math.sin(yaw),0,Math.cos(yaw)).projectOnPlane(up.normalize()).normalize();side.crossVectors(up,front)
      // 胸前和肚子前面，左右各十一厘米。
      const across=q=>{
        a.copy(q).sub(hip)
        const h=a.dot(up)
        if(h>0&&h<tall&&a.dot(front)>-.02)note('发束从胸前穿过',.11-abs(a.dot(side)),time)
      }
      // 躺着时搭过肩膀、铺在被子上的那几缕本来就在身前。
      if(!whole)up.y>.8&&now.forEach(across)
      else now.forEach((q,k)=>{
        if(k%7===0)return
        for(const [what,depth] of Object.entries(solids))note('发束中心进'+what,depth(q.x,q.y,q.z),time)
        for(const [o,measure,here] of body)note('发束中心进身子',-measure.call(o.shape,here,q,0,out),time)
        across(b.lerpVectors(now[k-1],q,.5))
      })
    }
    if(i%6===0) {
      const limbs=arms.map(([from,to,r])=>[bone(from).getWorldPosition(V()),bone(to).getWorldPosition(V()),r])
      let inside=0,seen=0
      every(whole?hair:loose[0],29,p=>{
        seen++
        if(whole)for(const [what,depth] of Object.entries(solids))note('发面进'+what,depth(p.x,p.y,p.z),time)
        if(limbs.some(([from,to,r])=>{b.subVectors(to,from);a.subVectors(p,from);return a.addScaledVector(b,-min(1,max(0,a.dot(b)/b.lengthSq()))).length()<r}))inside++
      })
      pierced=max(pierced,inside/seen)
    }
    if(i%15===0&&!whole) {
      // 坐稳、躺稳以后连她自己身上也量，衣服、手臂、脖子都算。
      const calm=settled.some(([a,b])=>time>=a&&time<=b),solid=Object.entries(shape(state)),own=calm?clothed(actor.root).map(mesh=>relief([mesh],above,areas[start],{hollow:true})):[]
      let cut=0,seen=0
      for(const [mesh,step] of [[loose[0],5],[loose[1],5],[loose[2],3],[loose[3],5]])if(mesh.visible)every(mesh,step,p=>{
        seen++
        for(const [what,depth] of solid){const d=depth(p);if(d>0){note('切进'+what,d,time);if(calm)note('停稳时切进'+what,d,time)}}
        if(own.some(depth=>depth(p)>.002))cut++
      })
      worn=max(worn,cut/seen)
      if(name==='上床睡觉'&&time===14)arched=floating({mesh:loose[0],quilt:solid.find(([what])=>what==='被子')[1],solids:[...solid.map(([,depth])=>depth),...own]})
      if(calm&&start==='bed') {
        const [low,middle]=[tip,swept].map(list=>list.map(i=>on(i).y).sort((a,b)=>a-b)[list.length>>1])
        // 侧着睡时脸贴着枕头，这一缕整条平躺在枕头上，梢头和中段差不多高。
        assert.ok(low<middle+(name==='睡着翻身'?.03:.02),'右鬓角的梢头没有落下去，支在脸颊上')
        assert.ok(!tip.some(i=>on(i)&&own.some(depth=>depth(p)>.002)),'右鬓角的梢头插进了衣服')
      }
    }
  }
  assert.ok(before.every(q=>q.toArray().every(Number.isFinite)))
  const list=o=>Object.entries(o).map(([k,[d,t]])=>`${k} ${(d*1000).toFixed(1)} mm（${t.toFixed(1)} 秒）`).join('，')||'哪里都没陷进去'
  console.log(name,'最快 m/s',peak.toFixed(2),'在 '+when.toFixed(1)+' 秒，快过 3 m/s 的 ‰',(quick*1000).toFixed(1),shape?'一帧里翻面的 ‰ 最多 '+(flashed*1000).toFixed(1):'',list(deep),'在手臂里的发面 ‰',(pierced*1000).toFixed(1),settled?'停稳时切进她身上的 ‰ '+(worn*1000).toFixed(1):'',arched?'搭在被子上的离底下 mm '+(arched*1000).toFixed(0):'')
  // 一缕打着弯翻过去时，外面零星几个点会快一点。
  assert.ok(peak<(furniture?7:3)&&quick<.01,'头发弹了一下')
  assert.ok(flashed<.007,'头发闪了一下')
  // 头落枕那一下有一缕会翘起六厘米，马上落平。
  assert.ok(stood<.08,`发梢竖起来 ${(stood*100).toFixed(1)} 厘米`)
  assert.ok(arched<.04,`搭在被子上的头发悬在半空 ${(arched*100).toFixed(1)} 厘米`)
  // 趴在画桌上时几缕搭着胳膊，算进来最多。
  assert.ok(pierced<.02,'头发从手臂里穿过')
  assert.ok(worn<.005,'停稳以后头发切进了衣服、手臂或者脖子')
  for(const [what,[depth]] of Object.entries(deep))assert.ok(depth<limits.find(([name])=>name.test(what))[1],what)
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
