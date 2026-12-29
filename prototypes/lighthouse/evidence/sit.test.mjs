// 她坐下、脱鞋、坐着、起身，整段动作有没有穿模。从正上方、左前方、右前方看过去，该在里头的不能露到外头来。
// 只算画面上看得见的，被被子和她身上别处挡住的不算。袜子和鞋、袖口和胳膊另外量。用真实的骨架、网格和压过的垫子，隔零点一秒看一眼。
import test from 'node:test'
import assert from 'node:assert/strict'
import {T,glb} from '../motion/model-test.mjs'
import {camera,front,peek,solid} from './sight.mjs'
import {layout} from '../layout.mjs'
const {floorY,planWalk}=await import('../navigation.mjs'),{createMotion}=await import('../motion/index.mjs')
const {dressBed}=await import('../motion/studio/linens.mjs'),{softSeat}=await import('../art/studio/index.mjs')
const {plump}=await import('../motion/plump.mjs'),{padded}=await import('../studio/desk.mjs')
const {hit,surface}=await import('../motion/life/readproof/mesh.mjs'),{reach}=await import('./probe.mjs')
const {PI,sin,cos,max,round}=Math,V=(...p)=>new T.Vector3(...p),HZ=60
const views=[['正上方',0,90],['左前方',45,35],['右前方',-45,35]]
// 三个地方各是哪件家具，软的那几层怎么跟着她陷下去，会碰到裙子的是哪几块。
const seats={
  window:{model:'bay',soften:room=>softSeat(room),solid:room=>['bay_Chest','bay_Pad04','bay_Pad05','bay_Pad06','bay_Pad07','bay_StripedThrow'].map(n=>room.getObjectByName(n))},
  bed:{model:'bed',soften(room){const dress=dressBed({parts:{bed:room},layout,register(){}});return pose=>dress({pose})},
    solid:room=>[...['bed_FeatherBed','bed_KnittedThrow'].map(n=>room.getObjectByName(n)),...room.getObjectByName('bed_Suite').children.filter(o=>o.isMesh)],cover:room=>room.getObjectByName('bed_Quilt')},
  desk:{model:'desk',soften:room=>plump('desk',[padded(room.getObjectByName('desk_Stool'))]),solid:room=>[room.getObjectByName('desk_Stool')]},
}
const layers={蓝裙:/^02__/,里层:/^(05|24)__/,围裙:/^06__|^围裙_/,腿:/^(10|12|20|32)__|^打底裤/,手:/^3[01]__/,飘带:/^(08|26)__/}
// 该在里头的、该在外头的、最多能露出来几平方厘米。蓝裙、花边、内衬、围裙合起来算一整条裙子。
const pairs={
  腿从裙子里露出来:[m=>m.腿,m=>m.整条,1],
  垫子从裙子里顶出来:[m=>m.垫子,m=>m.整条,2],
  手陷进垫子:[m=>m.垫子,m=>m.手,.5],
  手陷进裙子:[m=>m.整条,m=>m.手,3],
  蓝裙从围裙底下冒出来:[m=>m.蓝裙,m=>m.围裙,2],
  飘带陷进裙子:[m=>m.整条,m=>m.飘带,8],
}
// 另外量的几样，前三样是相交的三角面有几对，后一样是断口露出百分之几。
// 脚刚抬起来那两成秒，脚背从鞋口前沿底下出来，和翻在那里的里子挨着，隔着鞋面看不见。
const least={袜子穿过鞋面:0,袜子陷进鞋里子:40,脚从被面穿出来:0,袖口露出胳膊的断口:5}
// 坐在床上脚伸在被子底下，和被子贴着不算。身子转过去这么多弧度，脚就该从被子底下收回来了。
const TURNED=.15
// 往后躺下去时飘带收到身子底下，本来就压在裙子后头。
const lying={飘带陷进裙子:.3}
// 两只脚各是哪几块：长袜、穿着鞋时鞋口里看得见的那截、整只袜脚，鞋的皮面、里子。袜脚和里子只在鞋离脚时才画。
const feet=[['32__左长袜','32·鞋口里的袜子','32·袜脚','29__左皮鞋','32·皮鞋里子'],['20__右长袜','20·鞋口里的袜子','20·袜脚','28__右皮鞋','20·皮鞋里子']]
// 胳膊上头敞着的那一圈口子，和该盖住它的袖子。
const cuffs=[['31__左臂和手','UpperArmL','ForearmL',/^(19|20)__左/],['30__右臂和手','UpperArmR','ForearmR',/^(21|22)__右/]]
const meshes=o=>{const all=[];o.traverse(m=>{if(m.isMesh)all.push(m)});return all}
// 只挨着一个三角形的边围成的口子，上头有哪些点。位置一样的点算一个。
function rim({geometry:{index,attributes:{position:p}}}){
  const first=new Map(),same=Array.from({length:p.count},(_,i)=>{const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>round(v*1e4)).join();return first.get(k)??(first.set(k,i),i)}),edges=new Map()
  for(let t=0;t<index.count;t+=3)for(let e=0;e<3;e++){const k=[same[index.getX(t+e)],same[index.getX(t+(e+1)%3)]].sort((a,b)=>a-b).join();edges.set(k,(edges.get(k)??0)+1)}
  return [...new Set([...edges].filter(([,n])=>n===1).flatMap(([k])=>k.split(',').map(Number)))]
}
/** 让她一格一格走到 end 秒，第 up 秒叫她起来。painting 是坐在画凳上一直画，不然画完自己就起来。每一格都给 look 看一眼。 */
async function visit(site,{up=Infinity,end,painting=false},look){
  const spot=layout.spots[site],model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),things={tablet:'desk',phone:'pocket'},gesture={name:site,at:0,hold:true,variant:'read'}
  const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start:spot},floorY,planWalk,painting}),skins=[]
  let state=actor.update({time:0,things})
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  for(let f=0;f<=round(end*HZ);f++){
    const time=f/HZ,going=time>=up
    if(going)gesture.until??=time
    state=actor.update({time,things,style:'daily',target:going?{x:0,z:.2}:spot,gesture:going&&!state.busy?null:gesture})
    look({f,time,state,actor,skins})
  }
}
/** 从 from 秒看到 to 秒，每一对各记下最厉害的一次。 */
async function watch(site,{from,to,up}){
  const {scene:room}=await glb(new URL('../studio/models/'+seats[site].model+'.glb',import.meta.url)),{soften,solid:hard,cover}=seats[site]
  room.updateMatrixWorld(true)
  const lay=soften(room),pad=solid(hard(room).flatMap(meshes)),quilt=solid(cover?meshes(cover(room)):[]),worst=Object.fromEntries(Object.keys(pairs).map(k=>[k,{area:0}]))
  for(const k in least)worst[k]={area:0}
  const face=cover&&surface(room.getObjectByName('bed_Fold_Top'),'被面')
  let her,rest,shod,sleeved,seen=0
  await visit(site,{up,end:to},({f,time,state,actor,skins})=>{
    her??=Object.fromEntries(Object.entries(layers).map(([k,p])=>[k,solid(skins.filter(o=>p.test(o.name)))]))
    rest??=solid(skins.filter(o=>!Object.values(layers).some(p=>p.test(o.name))))
    const named=name=>{const mesh=skins.find(o=>o.name===name);assert.ok(mesh,'没有找到 '+name);return {mesh,skin:surface(mesh,name)}}
    shod??=feet.map(all=>all.map(named))
    sleeved??=cuffs.map(([arm,shoulder,elbow,cloth])=>{const {mesh}=named(arm),cover=skins.filter(o=>cloth.test(o.name)).map(o=>surface(o,o.name));assert.ok(cover.length);return {mesh,edge:rim(mesh),shoulder,elbow,cover}})
    if(time<from-1e-6||f%6)return
    seen++
    lay(state);actor.root.updateMatrixWorld(true);room.updateMatrixWorld(true)
    for(const part of [...Object.values(her),rest,pad,quilt])part.refresh()
    const middle=actor.root.getObjectByName('Hips').getWorldPosition(V())
    for(const [name,side,high] of views){
      const a=state.yaw+side*PI/180,e=high*PI/180,eye=camera(V(cos(e)*sin(a),sin(e),cos(e)*cos(a)),middle),m={垫子:eye.shot(pad)}
      for(const k in her)m[k]=eye.shot(her[k])
      m.整条=front(m.蓝裙,m.里层,m.围裙)
      const over=front(eye.shot(quilt),eye.shot(rest)),bare=map=>map.map((d,k)=>over[k]>d?-Infinity:d)
      for(const [k,[inner,outer]] of Object.entries(pairs)){
        if((state.support?.recline??0)>(lying[k]??1))continue
        // 正上方看得深，两侧看过去裙摆和它后头的东西本来就离得近，只认贴得很近的。
        const {area,high,cell}=peek(bare(inner(m)),outer(m),.0015,name==='正上方'?.025:.012)
        if(area>worst[k].area)worst[k]={area,when:`第 ${time.toFixed(1)} 秒，${name}看，${area.toFixed(1)} 平方厘米，最多高出 ${(1000*high).toFixed(0)} 毫米，在 ${eye.spot(cell,inner(m)[cell]).toArray().map(c=>c.toFixed(2)).join()}`}
      }
    }
    const note=(k,area,text)=>{if(area>worst[k].area)worst[k]={area,when:`第 ${time.toFixed(1)} 秒，${text}`}}
    for(const [long,worn,foot,leather,lining] of shod){
      for(const {skin} of [long,worn,foot,leather,lining])skin.refresh()
      for(const [k,a,b] of [['袜子穿过鞋面',long,leather],...foot.mesh.visible?[['袜子穿过鞋面',foot,leather],['袜子陷进鞋里子',foot,lining]]:[['袜子穿过鞋面',worn,leather]]]){const n=hit(a.skin,b.skin)?.count??0;note(k,n,`${a.mesh.name} 和 ${b.mesh.name} 有 ${n} 对三角面相交`)}
    }
    if(face&&Math.abs(state.yaw)>TURNED){
      face.refresh()
      for(const [,,{mesh,skin}] of shod)if(mesh.visible)note('脚从被面穿出来',hit(skin,face)?.count??0,`${mesh.name} 和被面有 ${hit(skin,face)?.count} 对三角面相交`)
    }
    for(const {mesh,edge,shoulder,elbow,cover} of sleeved){
      for(const s of cover)s.refresh()
      const [a,b]=[shoulder,elbow].map(n=>actor.root.getObjectByName(n).getWorldPosition(V())),along=b.sub(a).normalize()
      const bared=edge.filter(i=>{const p=mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld),out=p.clone().sub(a);return reach(cover,p,out.addScaledVector(along,-out.dot(along)).normalize(),.12)>=.12}).length/edge.length
      note('袖口露出胳膊的断口',100*bared,`${mesh.name}露出 ${(100*bared).toFixed(0)}%`)
    }
  })
  assert.ok(seen>20,'没有看到几格')
  return worst
}
function tidy(worst){
  for(const [k,{area,when}] of Object.entries(worst))assert.ok(area<=(least[k]??pairs[k][2]),`${k}：${when}`)
}

test('坐上飘窗、脱鞋、坐着，再起身：腿、垫子不从裙子里露出来，手不陷进去，几层裙子和飘带不互相穿',async()=>{
  tidy(await watch('window',{from:2.7,to:15.4,up:9}))
})
test('坐上画凳再站起来，也一样',async()=>{
  tidy(await watch('desk',{from:2.7,to:11.6}))
})
test('坐到床沿、脱鞋、转身上床、躺下，也一样',async()=>{
  tidy(await watch('bed',{from:2.7,to:14.4}))
})
test('睡醒坐起来、脚从被子底下收回来、转身坐到床沿、穿鞋、站起来，也一样',async()=>{
  tidy(await watch('bed',{from:16.6,to:22.7,up:14.1}))
})
test('坐在床沿、转身上床的半路上叫她起来，也一样',async()=>{
  tidy(await watch('bed',{from:6.4,to:10.6,up:6.4}))
})
// 这时候被子还没盖上，叠在床尾，比睡醒时离脚更近。
test('正往后躺的时候叫她起来，也一样',async()=>{
  tidy(await watch('bed',{from:9.4,to:14.4,up:9.4}))
})

// 布搭在垫子边上一碰一离，自己推着自己晃，裙边就会快快地抖。一格一格看不出来，连着放才看得见。
// 半秒里来回折返六次、每次一毫米以上算抖。坐下那一颠裙边自己也会荡几下，所以留一点余地。
const TREMBLE=6,SWING=1e-3,SHARE=.02
// 胳膊蹭过腰后的飘带时，飘带要让开。让得再急，跟着胯看，尖上每秒也走不过这么多米，不然就是一格里翻了个面。
const FLICK=1.6
/** 每一格各点在哪，数出每半秒里有几成的点在抖。 */
function trembling(rows,from){
  const count=rows[0].length/3,halves=new Map()
  for(let i=0;i<count;i++){
    const most=new Map()
    for(let c=0;c<3;c++){
      const q=3*i+c,hits=new Map()
      let far=rows[0][q],way=0
      rows.forEach((row,f)=>{
        const v=row[q],half=Math.floor((from+f/HZ)*2)
        if(!way){if(Math.abs(v-far)>SWING){way=Math.sign(v-far);far=v}}
        else if((v-far)*way>0)far=v
        else if((far-v)*way>SWING){hits.set(half,(hits.get(half)??0)+1);far=v;way=-way}
      })
      for(const [half,n] of hits)most.set(half,max(n,most.get(half)??0))
    }
    for(const [half,n] of most)if(n>=TREMBLE)halves.set(half,(halves.get(half)??0)+1/count)
  }
  return halves
}
// 坐到 still 秒布就该落定了，到 up 秒叫她起来，看到 end 秒站直为止。坐在床沿一直有动作，没有坐稳的时候。
for(const [site,{still,up,end}] of Object.entries({window:{still:11.5,up:12.5,end:17.6},desk:{still:8.6,up:9.6,end:14.6},bed:{up:14.1,end:23.2}}))test({window:'坐上飘窗',desk:'坐上画凳',bed:'坐到床沿、睡下、睡醒'}[site]+'再站起来，裙子和花边不快快地抖，飘带不忽然翻面，坐稳以后一动不动',async()=>{
  const from=2.5,rows=[],flick={fast:0,when:0},free=new T.Matrix4()
  let picks,bands,stir=0
  await visit(site,{up,end,painting:site==='desk'},({time,state,actor,skins})=>{
    // 只看整个交给布算的那一截，腰带跟着身子起伏，不算。
    picks??=skins.filter(o=>o.geometry.attributes.gownAt).flatMap(mesh=>Array.from({length:Math.floor(mesh.geometry.attributes.position.count/37)},(_,k)=>[mesh,37*k])).filter(([mesh,i])=>mesh.geometry.attributes.gownAt.getW(i)>.99)
    if(time<from-1e-6)return
    actor.root.updateMatrixWorld(true)
    const row=new Float32Array(3*picks.length),p=V()
    picks.forEach(([mesh,i],k)=>mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).toArray(row,3*k))
    if(time>still&&time<up)row.forEach((v,q)=>{stir=max(stir,Math.abs(v-rows.at(-1)[q]))})
    rows.push(row)
    // 走起来以后飘带被手推着走，是另一套，不算。
    const fresh=!bands,hips=actor.root.getObjectByName('Hips'),size=hips.matrixWorld.getMaxScaleOnAxis()
    bands??=skins.filter(o=>layers.飘带.test(o.name)).flatMap(mesh=>Array.from({length:40},(_,k)=>({mesh,i:Math.floor(k*mesh.geometry.attributes.position.count/40),was:V()})))
    free.copy(hips.matrixWorld).invert()
    for(const {mesh,i,was} of bands){
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).applyMatrix4(free).multiplyScalar(size)
      const fast=p.distanceTo(was)*HZ;was.copy(p)
      if(!fresh&&!state.moving&&fast>flick.fast)Object.assign(flick,{fast,when:time})
    }
  })
  assert.ok(picks.length>400,'只量到 '+picks.length+' 个点')
  const worst=[...trembling(rows,from)].reduce((a,b)=>b[1]>a[1]?b:a,[0,0])
  console.log(site,'快快来回抖的点最多',(100*worst[1]).toFixed(1)+'%','在第',worst[0]/2,'秒，坐稳以后每格最多挪 mm',(1000*stir).toFixed(3),'，飘带尖上最快每秒',flick.fast.toFixed(2),'米，在第',flick.when.toFixed(2),'秒')
  assert.ok(worst[1]<SHARE,`第 ${worst[0]/2} 秒起半秒里，裙子上 ${(100*worst[1]).toFixed(1)}% 的点在快快地来回抖`)
  assert.equal(bands.length,80,'没有找到两条飘带')
  assert.ok(flick.fast>.2&&flick.fast<FLICK,`第 ${flick.when.toFixed(2)} 秒飘带尖上每秒走 ${flick.fast.toFixed(1)} 米`)
  assert.ok(stir<1e-4,'坐稳以后裙子每格还挪 '+(1000*stir).toFixed(2)+' 毫米')
})
