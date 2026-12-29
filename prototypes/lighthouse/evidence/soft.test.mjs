// 使用已导出的 Blender 原件、实物三角形及动态裁片。Node 中仅跳过图像解码，不替换几何。
import assert from 'node:assert/strict'
import test from 'node:test'
import {T,glb} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
const {dressBed}=await import('../motion/studio/linens.mjs')
const {AFTER,lasts,quiltAt,rolls}=await import('../motion/studio/quilt.mjs')
const {loadSeat,deformSupport,dent,pads,presser,settled:soaked}=await import('../motion/support.mjs')
const {upholstery}=await import('../motion/upholstery.mjs')
const {plump,puff}=await import('../motion/plump.mjs'),{plots,round,springs}=await import('../motion/springy.mjs'),{padded}=await import('../studio/desk.mjs')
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
// 飘窗靠左的一块垫子和搭毯、画凳上的圆垫，照屋里的做法做鼓。
const {part,staticSet}=await import('../art/studio/index.mjs')
const cushioned={
 async window(){const bay=await get('bay');return ['Pad05','Pad06','StripedThrow'].map(name=>staticSet(puff(part(bay,'bay_'+name))))},
 async desk(){return [padded((await get('desk')).getObjectByName('desk_Stool'))]},
}
// 她坐在 (x,z) 压稳了的样子，连四周塌下去的一大片。
function sunken(site,x,z,much={}){
 const {support}=settled(site,x,z,much),swell=springs(site).settle(support.press)
 return {support:{...support,swell}}
}
// 底下的木板多高，离塔心多远才算在垫子上面：搭毯有一截垂在垫子前面。
const seats={window:{at:[-.64,-1.72],deck:.133,from:1.62},desk:{at:[layout.stool.x,layout.stool.z],deck:.178,from:0}}
for(const site of ['window','desk'])test({window:'飘窗的垫子',desk:'画凳的圆垫'}[site]+'在网上算的，和一个点一个点老实算的看不出差别；翻身移重时垫面跟着偏，压不穿底下的木板，凳脚不动，人走了逐位还原',async()=>{
 const groups=await cushioned[site](),press=plump(site,groups),cloth=groups.flatMap(g=>g.getObjectsByProperty('isMesh',true)).map(m=>({m,world:xyz(m),still:m.geometry.attributes.position.array.slice()}))
 const {at:[cx,cz],deck,from}=seats[site],{level,rest}=plots[site],a=new T.Vector3(),b=new T.Vector3()
 const legs=site==='desk'?groups[0].parent.getObjectsByProperty('isMesh',true).filter(m=>!cloth.some(c=>c.m===m)).map(m=>[m,xyz(m).array]):[]
 let worst=0,off=0,many=0,deepest=0,floor=Infinity,before
 for(const [dx,dz,load] of [[0,0,1],[.03,-.02,.6]]){
  const pose=sunken(site,cx+dx,cz+dz,{load}),{support:s}=pose,{swell}=s
  press(pose)
  const first=xyz(cloth[0].m).array
  assert.notDeepEqual(first,before,'挪了地方垫面没有跟着变')
  before=first
  for(const {m,world} of cloth){
   const now=xyz(m)
   for(let i=0;i<world.count;i++){
    const {x,y,z}=a.fromBufferAttribute(world,i),moved=b.fromBufferAttribute(now,i)
    if(y>deck)floor=Math.min(floor,moved.y)
    // 只看朝上的那一面，侧面还会往外鼓。
    if(Math.abs(y-level-rest(x,z))>.004||Math.hypot(x,z)<from)continue
    const lid=level+swell.at(x,z),low=swell.sag(x,z)+soaked(site,x,z,dent(s.press,x,lid,z,pads[site].far),s),d=Math.abs(y-low-moved.y)
    worst=Math.max(worst,d);off+=d>.002;many++;deepest=Math.max(deepest,low)
   }
  }
 }
 console.log(site,'最多差 mm',(1000*worst).toFixed(2),'差过两毫米的点',(100*off/many).toFixed(2)+'%','最深陷 mm',(1000*deepest).toFixed(1),'最低 mm',(1000*floor).toFixed(1))
 assert.ok(deepest>.05,'垫子几乎没有陷')
 assert.ok(floor>=deck-1e-6,'压穿了木板')
 // 差得多的几个点都在她身子底下的坑里，看不见。
 assert.ok(worst<.006&&off/many<.005)
 for(const [m,was] of legs)assert.deepEqual(xyz(m).array,was)
 press()
 for(const {m,still} of cloth)assert.deepEqual(m.geometry.attributes.position.array,still)
})
for(const site of ['window','desk'])test({window:'飘窗的垫子',desk:'画凳的圆垫'}[site]+'只铺变了的几格、只送改过的一段：坐下、颠、挪一挪、起身，一路画出来的和每回从头铺一遍看不出差别',async()=>{
 const [one,two]=[await cushioned[site](),await cushioned[site]()],[press,again]=[one,two].map(groups=>plump(site,groups))
 const [woven,rewoven]=[one,two].map(groups=>groups.flatMap(g=>g.getObjectsByProperty('isMesh',true)).map(m=>m.geometry)),[cloth,fresh]=[woven,rewoven].map(all=>all.map(g=>g.attributes)),names=['position','normal','color']
 // 布面照三角形算出来朝哪边。
 const facing=g=>{const bent=new T.BufferGeometry().setAttribute('position',g.attributes.position).setIndex(g.index);bent.computeVertexNormals();return bent.attributes.normal.array},flat=rewoven.map(facing)
 // 显卡上的那一份。three 只把 updateRanges 里的几段送过去，送完就清掉。
 const card=cloth.map(a=>names.map(n=>({version:a[n].version,array:a[n].array.slice()}))),bare=card.map(m=>m.map(({array})=>array.slice()))
 let sent=0,all=0,turned=0,off=0
 const draw=()=>cloth.forEach((a,k)=>names.forEach((n,i)=>{
  const it=a[n],mine=card[k][i]
  all+=it.array.length
  if(it.version===mine.version)return
  mine.version=it.version
  assert.ok(it.updateRanges.length,'整块都送过去了')
  for(const {start,count} of it.updateRanges){mine.array.set(it.array.subarray(start,start+count),start);sent+=count}
  it.clearUpdateRanges()
 }))
 const {at:[x,z]}=seats[site],{support}=settled(site,x,z),field=springs(site),worst={position:0,normal:0,color:0}
 for(let f=1;f<=150;f++){
  const t=f/60,up=.07*Math.max(0,1-t/.2)**2+.4*Math.max(0,t-1.7),aside=.02*Math.min(1,Math.max(0,4*(t-1)))
  const on=support.press.map(c=>({...c,ax:c.ax+aside,bx:c.bx+aside,ay:c.ay+up,by:c.by+up})),pose={support:{...support,press:on,swell:field.step(1/60,on)}}
  press(pose)
  // 隔一格才画一张，中间那格改过的也得送到。
  if(f%2)draw()
  if(f%15)continue
  draw();again();again(pose)
  fresh.forEach((a,k)=>names.forEach((n,i)=>{const now=card[k][i].array,want=a[n].array;for(let j=0;j<want.length;j++)worst[n]=Math.max(worst[n],Math.abs(now[j]-want[j]))}))
  // 坐稳了，歪过去的布面，记着的朝向得跟着歪过去。缝和扣眼上原来就对不上的不看。
  if(f===90)rewoven.forEach((g,k)=>{
   const now=facing(g),told=g.attributes.normal.array,first=bare[k][1],apart=(a,b,j)=>Math.hypot(a[j]-b[j],a[j+1]-b[j+1],a[j+2]-b[j+2])
   for(let j=0;j<now.length;j+=3)if(apart(first,flat[k],j)<.05&&apart(now,flat[k],j)>.15){turned++;off+=apart(told,now,j)/apart(now,flat[k],j)}
  })
 }
 console.log(site,'最多差 mm',(1000*worst.position).toFixed(2),'朝向',worst.normal.toFixed(3),'颜色',worst.color.toFixed(3),'送过去的占',(100*sent/all).toFixed(0)+'%','歪过去的点',turned,'朝向和三角形差几成',(off/turned).toFixed(2))
 assert.ok(worst.position<.0005&&worst.normal<.03&&worst.color<.02)
 assert.ok(turned>1000&&off/turned<.45,'布面歪过去了，朝向没有跟着歪')
 press();draw()
 card.forEach((m,k)=>m.forEach(({array},i)=>assert.deepEqual(array,bare[k][i],'人走了没有还原')))
})
test('省着算的几条公式，和一截一截老实算的是同一个数',async()=>{
 const {denting}=await import('../motion/support.mjs'),{stools}=await import('../motion/life/cushion.mjs'),TILE=.06
 for(const [site,[x,z]] of [['window',seats.window.at],['bed',[1.50,.12]],['desk',seats.desk.at]]){
  const {support}=sunken(site,x,z),{far}=pads[site],{level}=plots[site],top=level+.1
  // 有一只手悬在半空，压不着。
  support.press.push(limb(x+.1,.6,z,x+.15,.62,z,.045))
  const {press}=support,seat=stools[site](support,layout),low=denting(press,far,top),every=presser(press,far,top),near=presser(press,far,top)
  let deepest=0,skipped=0,many=0
  for(let i=-8;i<8;i++)for(let j=-8;j<8;j++){
   // 一块一块地问，够不着这一块的几截不看。
   const left=x+i*TILE,back=z+j*TILE
   skipped+=press.length-near.aim(left,left+TILE,back,back+TILE)
   for(const [u,v,up] of [[0,0,0],[.3,.8,.03],[1,1,-.02]]){
    const at=[left+u*TILE,level+up,back+v*TILE],w=dent(press,...at,far)
    assert.ok(Math.abs(low(...at)-w)<1e-12,[site,at].join(' '))
    assert.equal(near.at(...at),every.at(...at));assert.equal(near.shadow,every.shadow)
    // 手上的点先拿 crest 挑，垫面真的比它还高就会挑漏，手指埋进垫子。边沿以外不问。
    if(seat.crest&&seat.deep(at[0],at[2])>0){many++;assert.ok(seat.top(at[0],at[2])<=seat.crest(at[0],at[2])+1e-12,[site,at].join(' '))}
    deepest=Math.max(deepest,w)
   }
  }
  assert.ok(deepest>.03&&skipped>press.length*20&&(many>200||!seat.crest),[site,deepest,skipped,many].join(' '))
 }
})
test('垫子自己有弹性：她一坐四周跟着塌，起身先弹回一大半，再慢慢鼓满，最后和没人坐过一样；画面快慢不同，走出来的差不多',()=>{
 // 看她身子外面二十多厘米的一处。画凳小，看凳心。
 for(const [site,x,z,dx,dz] of [['window',-.64,-1.72,.25,.05],['bed',1.50,.12,0,.27],['desk',layout.stool.x,layout.stool.z,0,0]]){
  const {support:{press}}=settled(site,x,z),run=hz=>{
   // 身子头 0.2 秒从七厘米高的地方落到位。
   const falling=t=>press.map(c=>{const up=.07*Math.max(0,1-t/.2)**2;return {...c,ay:c.ay+up,by:c.by+up}})
   const field=springs(site),log=[]
   for(let i=1;i<=10*hz;i++){field.step(1/hz,i<=2*hz?falling(i/hz):[]);log.push(field.sag(x+dx,z+dz))}
   return {field,at:t=>log[Math.round(t*hz)-1],most:Math.max(...log)}
  }
  const {field,at,most}=run(60),slow=run(30),mm=[.3,2,2.2,2.6,4].map(t=>(1000*at(t)).toFixed(1))
  console.log(site,'坐下 0.3 秒、坐稳、起身 0.2、0.6、2 秒矮多少 mm',mm.join(' / '),'最多',(1000*most).toFixed(1))
  assert.ok(at(2)>.015,site+' 四周几乎没有动')
  assert.ok(most<1.8*at(2),site+' 弹得太过')
  assert.ok(at(2.6)<.62*at(2),site+' 起身以后弹得太慢')
  assert.ok(at(2.6)>.08*at(2),site+' 一下就鼓满了，不像软的')
  assert.ok(at(4)<.25*at(2),site+' 半天鼓不起来')
  assert.ok(field.still&&field.sunk.every(d=>d===0),site+' 没有还原')
  for(const t of [.2,.4,1,2,2.2,2.4,3])assert.ok(Math.abs(at(t)-slow.at(t))<.003,[site,t,at(t),slow.at(t)].join(' '))
 }
})
test('从一张垫子起来就坐到另一张上，前一张不留着没鼓完的坑',async()=>{
 const {createMotion}=await import('../motion/index.mjs'),{bearing}=await import('../motion/bearing.mjs'),{floorY,planWalk}=await import('../navigation.mjs')
 const {window:from}=layout.spots,{root,update}=createMotion({model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),scene:new T.Scene(),layout:{...layout,start:from},floorY,planWalk,painting:false})
 for(let i=0;i<=200;i++)update({time:i/60,things:{tablet:'desk',phone:'pocket'},target:from,gesture:{name:'window',at:0,hold:true}})
 // 她刚在飘窗上坐下。照这个样子整个挪到画凳上。
 const bones={};root.traverse(o=>{if(o.isBone)bones[o.name]=o})
 const weigh=bearing({root,bones}),deepest=({sunk})=>Math.max(...sunk),hips=bones.Hips.getWorldPosition(new T.Vector3())
 let i=0,bay,stool
 for(;i<30;i++)bay=weigh({site:'window'},i/60).swell
 assert.ok(deepest(bay)>.03,'飘窗的垫子没有塌下去')
 root.position.add(new T.Vector3(layout.stool.x-hips.x,0,layout.stool.z-hips.z));root.updateMatrixWorld(true)
 for(;i<45;i++)stool=weigh({site:'desk'},i/60).swell
 assert.ok(deepest(stool)>.01,'画凳的圆垫没有塌下去')
 assert.ok(bay.still&&deepest(bay)===0,'飘窗上还留着 '+deepest(bay))
})
test('一屁股坐下去先压到底，再弹起来两厘米以上，颠两下停住；最深的时候也碰不到底下的硬框，刚坐下就叫她起来也不顿',async()=>{
 const {restCycle}=await import('../motion/life/rest.mjs'),{windowView,windowVisit}=await import('../motion/life/window.mjs'),{seatFrame}=await import('../motion/seat/move.mjs')
 const act={window:{...windowVisit,view:windowView},bed:{...bedVisit,view:bedView}}
 const visit=(site,cut=Infinity,to=6)=>{
  const cycle=restCycle(layout,act),g={name:site,at:0,until:Infinity,hold:true},walk={...layout.spots[site],moving:false},ys=[]
  for(let i=0;i<=to*60;i++){const t=i/60;if(t>=cut)g.until=cut;const s=cycle.update(t,g,{},walk);if(!s)break;ys.push(s.p.y)}
  return ys
 }
 const seated=site=>site==='desk'?Array.from({length:349},(_,i)=>seatFrame(i/60,layout).p.y):visit(site)
 // frame 是垫子底下的硬框多高，屁股比髋骨低七厘米多。
 for(const [site,touch,frame] of [['window',3.10,.133],['bed',3.10,.230],['desk',3.27,.178]]){
  const ys=seated(site),part=(a,b)=>ys.slice(Math.round((touch+a)*60),Math.round((touch+b)*60)),low=Math.min(...part(0,.45)),bottom=ys.lastIndexOf(low,Math.round((touch+.45)*60)),high=Math.max(...ys.slice(bottom,bottom+24)),rest=part(1.3,1.7)
  console.log(site,'最低',low.toFixed(4),'弹到',high.toFixed(4),'停在',rest.at(-1).toFixed(4),'屁股离硬框 mm',(1000*(low-.073-frame)).toFixed(1))
  assert.ok(high-low>.02,site+' 没有弹起来')
  assert.ok(low<rest.at(-1)-.008&&high>rest.at(-1)+.004,site+' 没有压过头再弹回')
  assert.ok(Math.max(...rest)-Math.min(...rest)<.004,site+' 颠个没完')
  assert.ok(low-.073>frame,site+' 坐到了硬框上')
 }
 let jolt=0
 for(const [site,cuts] of [['window',[3.05,3.22,3.4,3.7]],['bed',[3.1,3.25,3.45,3.8]]])for(const cut of cuts){
  const ys=visit(site,cut,cut+3)
  for(let i=Math.round(cut*60);i<ys.length-1;i++)jolt=Math.max(jolt,Math.abs(ys[i+1]-2*ys[i]+ys[i-1])*60)
 }
 console.log('刚坐下就叫起来，相邻两格快慢最多差 m/s',jolt.toFixed(2))
 assert.ok(jolt<.32)
})
test('坐画凳时裙子摊在圆垫上，从垫边搭下去，不陷进垫子里，也不悬着；起身时也一样',async()=>{
 const {createMotion}=await import('../motion/index.mjs'),{floorY,planWalk}=await import('../navigation.mjs')
 const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start:layout.spots.desk},floorY,planWalk,painting:false})
 const [pad]=await cushioned.desk(),press=plump('desk',[pad]),face=meshed(part(pad,'desk_Cushion'),'圆垫'),skirts=[],gesture={name:'desk',at:0,until:7},spot=new T.Vector3(),ray=new T.Ray(),hit=new T.Vector3(),{stool}=layout
 actor.root.traverse(o=>{if(o.isSkinnedMesh&&/^(02|05|06|24)__/.test(o.name))skirts.push(meshed(o,o.name))})
 // 从这一点竖直往上或者往下，碰到的每一层多高。
 const layers=(s,x,y,z,way)=>{
  const all=[],seek=n=>{if(!ray.intersectsBox(n.b))return;if(!n.ts){seek(n.l);seek(n.r);return}for(const f of n.ts)if(ray.intersectTriangle(f.a,f.b0,f.c,false,hit))all.push(hit.y)}
  ray.origin.set(x,y,z);ray.direction.set(0,way,0);seek(s.root)
  return all
 }
 const top=(x,z)=>Math.max(-1,...layers(face,x,.4,z,-1)),resting=[]
 let i=0,worst=0,when=0
 for(const t of [3.1,3.3,3.5,3.8,5,11.2,11.6,12]){
  let pose
  for(;i<=t*60;i++)pose=actor.update({time:i/60,things:{tablet:'desk',phone:'pocket'},target:layout.spots.desk,gesture})
  press(pose);actor.root.updateMatrixWorld(true);face.refresh()
  for(const {mesh:o} of skirts)for(let k=0;k<o.geometry.attributes.position.count;k+=3){
   o.getVertexPosition(k,spot).applyMatrix4(o.matrixWorld)
   if(Math.hypot(spot.x-stool.x,spot.z-stool.z)>round.r-.012||spot.y>.27)continue
   // 从上往下看，圆垫比布高出多少。
   const high=top(spot.x,spot.z)-spot.y
   if(high>worst)[worst,when]=[high,t]
  }
  // 坐稳以后，绕着垫边走一圈，每十五度算一个方向，里头隔三度量一次。褶子有高有低，最低那一处离垫面不到一厘米才算搭在上面。
  if(t<3.5||t>6)continue
  for(const s of skirts)s.refresh()
  const gap=a=>{const x=stool.x+.155*Math.sin(a),z=stool.z+.155*Math.cos(a),y=top(x,z);return Math.min(...skirts.flatMap(s=>layers(s,x,y,z,1)))-y}
  resting.push(Array.from({length:24},(_,k)=>Math.min(...[0,1,2,3,4].map(n=>gap((5*k+n)*Math.PI/60)))).filter(d=>d<.01).length)
 }
 console.log('裙子陷进圆垫最多 mm',(1000*worst).toFixed(1),'在第',when,'秒，坐稳后一圈二十四个方向里挨着垫边的',resting.join('、'))
 assert.ok(Math.min(...resting)>5,'裙子悬在垫边上')
 assert.ok(worst<.004)
})
test('垫子只重算她压着的一圈，形状和法线同整块重算逐位相同',async()=>{
 const bay=await get('bay'),bed=await get('bed')
 const seat=name=>staticSet(part(bay,'bay_'+name))
 for(const [site,cx,cz,groups] of [
   ['window',-.64,-1.65,[['indigo',seat('IndigoRest')],['sailor',seat('SailorRest')]]],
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
 const deep=layout.contact.plush.press
 assert.ok(Math.abs(min(back,backStart)+deep)<.0005,min(back,backStart))
 assert.ok(min(pad,padStart)<-.010,'墩顶没有跟着陷')
 assert.ok(tail.rotation.z<-.13)
 assert.ok(Math.abs(sample(0,0).y-(top[1]-deep))<.0003)
 press(0)
 assert.ok(Math.abs(tail.rotation.z)>.08)
 for(let i=0;i<180;i++)press(0)
 assert.ok(Math.abs(tail.rotation.z)<.001)
 assert.deepEqual(xyz(back).array,backStart.array)
 assert.deepEqual(xyz(pad).array,padStart.array)
 console.log('实物鲸背与掌心采样最大偏差 mm',worst*1000)
})
