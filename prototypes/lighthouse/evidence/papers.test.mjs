// 画桌上那几张纸和笔座摆得开，写字的手不碰笔座，她走开再回来，没写完的那一页还在。用真实的桌子、骨架和手从头演一遍。
import assert from 'node:assert/strict'
import test from 'node:test'
import {glb,T,vertices} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
import {papers,finished,nib} from '../art/workbench/papers.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {wrist}=await import('@desk/test/arms.mjs')
const {allSpots,restingAt}=await import('../activity/places.mjs')
const {enterTime}=await import('../motion/seat/move.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60

async function room() {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),scene=new T.Scene()
  const desk=(await glb(new URL('../studio/models/desk.glb',import.meta.url))).scene
  scene.add(desk);scene.updateMatrixWorld(true)
  const actor=createMotion({scene,model,parts:{desk},layout:{...layout,start:layout.spots.desk},floorY,planWalk,painting:true})
  const table=scene.getObjectByName('画桌的铅笔与笔座')
  scene.updateMatrixWorld(true)
  return {scene,desk,actor,table,bone:name=>actor.root.getObjectByName(name)}
}
// 从上往下看，几个点围成的凸块。
function hull(points) {
  const p=points.map(({x,z})=>[x,z]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const turn=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
  const half=list=>{const h=[];for(const q of list){while(h.length>1&&turn(h.at(-2),h.at(-1),q)<=0)h.pop();h.push(q)}h.pop();return h}
  return [...half(p),...half(p.reverse())]
}
// 两个凸块离多远，重叠时是负数。
function gap(a,b) {
  let best=-9
  for(const shape of [a,b])for(const [i,p] of shape.entries()) {
    const q=shape[(i+1)%shape.length],x=p[1]-q[1],z=q[0]-p[0],l=Math.hypot(x,z)
    if(l<1e-6)continue
    const [m,n]=[a,b].map(s=>s.map(c=>(c[0]*x+c[1]*z)/l))
    best=Math.max(best,Math.min(...n)-Math.max(...m),Math.min(...m)-Math.max(...n))
  }
  return best
}

test('纸和笔座放的地方，桌上别的东西都让开了，随手搁下的平板和手机也不会盖住它们',async()=>{
  const {desk,table}=await room(),{w,d}=papers.pad
  const flat=({x,z,yaw,w,d})=>hull([[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>V(u*w/2,0,v*d/2).applyAxisAngle(V(0,1,0),yaw).add(V(x,0,z))))
  const mine={...Object.fromEntries(Object.entries(papers).map(([k,p])=>[k,flat(p)])),finished:flat({...finished,w,d}),
    nib:hull(Array.from({length:16},(_,i)=>V(nib.x+.029*Math.cos(i*Math.PI/8),0,nib.z+.029*Math.sin(i*Math.PI/8))))}
  const others={}
  for(const name of ['Laptop','BrushPot','Palette','WaterBrush']) {
    const points=[]
    desk.getObjectByName('desk_'+name).traverse(o=>{if(o.isMesh)vertices(o,p=>points.push(table.worldToLocal(p.clone())))})
    assert.ok(points.length>20,name)
    others[name]=hull(points)
  }
  for(const spot of allSpots().filter(s=>s.on==='desk')) {
    const size=spot.item==='tablet'?[.25,.197,.025]:[.081,.144,.015],turn=restingAt(spot)
    others[spot.name+' '+spot.item]=hull([-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>
      table.worldToLocal(V(x*size[0]/2,y*size[1]/2,z*size[2]/2).applyQuaternion(turn).add(V(...spot.at)))))))
  }
  for(const a in mine)for(const b in others)assert.ok(gap(mine[a],others[b])>.002,a+' 碰到 '+b+' '+(1000*gap(mine[a],others[b])).toFixed(1)+' 毫米')
  // 都平躺在桌面上：近身那边不伸出桌沿，里侧不压着围边。
  const top=[]
  desk.getObjectByName('desk_Worktop').traverse(o=>{if(o.isMesh)top.push(o)})
  const ray=new T.Raycaster()
  for(const [name,shape] of Object.entries(mine))for(const [x,z] of shape) {
    ray.set(table.localToWorld(V(x,.5,z)),V(0,-1,0))
    const y=ray.intersectObjects(top,false)[0]?.point.y
    assert.ok(Math.abs(y-.405)<.002,name+' 有一角没躺在桌面上')
  }
})

test('画星星、写译稿时右手不碰笔座，掌心不陷进纸里，手腕不往拇指那边折',async()=>{
  const {scene,actor,table,bone}=await room(),stand=scene.getObjectByName('镶铜笔座').position
  assert.ok(Math.hypot(stand.x-nib.x,stand.z-nib.z)<1e-6)
  const skin=[]
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skin.push(o)})
  let frame=0,state
  const job={id:1,activity:'translate'}
  const step=want=>{state=actor.update({time:++frame/hz,gesture:{name:'desk',at:0,hold:want?true:undefined,job:want}});scene.updateMatrixWorld(true)}
  let socket=9,paper=9
  const look=()=>{
    for(const mesh of skin)vertices(mesh,(p,name)=>{
      if(!/^(Hand|Thumb|Index|Middle|Ring|Little).*[RL]$/.test(name))return
      const {x,y,z}=table.worldToLocal(p.clone())
      if(name.endsWith('R')&&Math.hypot(x-stand.x,z-stand.z)<.029)socket=Math.min(socket,y-.425)
      const dx=x-papers.pad.x,dz=z-papers.pad.z,c=Math.cos(papers.pad.yaw),s=Math.sin(papers.pad.yaw)
      if(Math.abs(dx*c-dz*s)<papers.pad.w/2&&Math.abs(dx*s+dz*c)<papers.pad.d/2)paper=Math.min(paper,y-.4098)
    })
  }
  // 先画一颗星：坐稳以后 2.7 秒落笔，到 4.9 秒描完。
  let lean=-90
  while(frame<(enterTime+4.9)*hz) {
    step()
    if(frame<(enterTime+2.7)*hz)continue
    lean=Math.max(lean,wrist(bone,'L').lean,wrist(bone,'R').lean)
    if(frame%12===0)look()
  }
  assert.ok(lean>-90&&lean<20,'画星星时手腕往拇指那边歪了 '+lean.toFixed(0)+' 度')
  // 再写三行，行尾离笔座最近。
  while(frame<40*hz) {
    step(job)
    const page=state.told?.page
    if(state.told?.busy&&state.told.mix===1&&frame%15===0)look()
    if(page?.row===3)break
  }
  assert.equal(state.told.page.row,3)
  console.log('右手离笔座最近',(1000*socket).toFixed(1),'毫米，两手离纸最近',(1000*paper).toFixed(1),'毫米，画星星时手腕最多歪',lean.toFixed(0),'度')
  assert.ok(socket>.001,'右手陷进笔座 '+(1000*socket).toFixed(1)+' 毫米')
  assert.ok(paper>-.0015,'手陷进纸里 '+(1000*paper).toFixed(1)+' 毫米')
})

test('写到一半走开，字留在本子上，回来坐下接着写这一页，换了一份才翻过去',async()=>{
  const {scene,actor}=await room(),named=name=>scene.getObjectByName(name),ink=named('译稿上的字').geometry.drawRange
  const leaves=[];scene.traverse(o=>{if(o.name==='写好的一页')leaves.push(o)})
  let frame=0,state,gesture=null,target=null,fewest=0,turned=false
  function until(done,limit) {
    for(let i=0;i<limit*hz;i++) {
      state=actor.update({time:++frame/hz,gesture,target})
      if(!turned)assert.ok(ink.count>=fewest,(frame/hz).toFixed(2)+' 秒本子上的字少了')
      fewest=ink.count
      if(done(state))return
    }
    assert.fail('等了 '+limit+' 秒也没有等到')
  }
  const sit=id=>{gesture={name:'desk',at:frame/hz,hold:true,job:{id,activity:'translate'}}}
  // 你点她去别处：写完手上这个词，搁下笔，起身走开。
  function leave() {
    gesture={...gesture,hold:false,until:frame/hz};target={x:.1,z:.07}
    until(s=>!s.busy&&!s.moving&&Math.hypot(s.x-target.x,s.z-target.z)<.004,30)
    gesture=null;target=layout.spots.desk
    until(s=>!s.moving&&Math.hypot(s.x-target.x,s.z-target.z)<.004,20)
  }
  sit(1)
  until(s=>s.told?.page?.row===1&&s.told.page.u>.3,30)
  leave()
  const kept=ink.count
  assert.ok(kept>0&&leaves.every(o=>!o.visible))
  sit(1)
  until(s=>s.told?.mix===1&&ink.count>kept,30)
  assert.deepEqual([state.told.page.row,state.told.pages],[1,0],'接着上回那一行写')
  leave()
  sit(2);turned=true
  until(s=>s.told?.pages===1&&s.told.page.kind==='write',30)
  assert.deepEqual([state.told.page.row,leaves.filter(o=>o.visible).length],[0,1],'旧的那页收到一边，从空白的一页写起')
})
