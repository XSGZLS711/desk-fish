// 走到架子前、床边、桌角，把平板和手机拿起来再放回去，手机还要从围裙上的小兜里掏出来、揣回去。用真实骨架、家具和东西从头演一遍，逐格量。
// 东西只在手指捏住以后才动，拿起放下的那一刻不跳。手腕往拇指那边只能歪一点，手臂不绷直，换手时手指不从平板里穿。旁边那样横着挪一步就到。
import assert from 'node:assert/strict'
import test from 'node:test'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {wrist}=await import('@desk/test/arms.mjs')
const {places,spotOf,restingAt}=await import('../activity/places.mjs')
const {lasts,beatAt}=await import('../motion/handling.mjs')
const {surface,hit}=await import('../motion/life/readproof/mesh.mjs')
const {inPouch}=await import('../portrait/pouch.mjs')
const V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion(),hz=60
const handset=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')

async function enter() {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),scene=new T.Scene(),parts={}
  for(const key of ['desk','bed'])scene.add(parts[key]=(await glb(new URL('../studio/models/'+key+'.glb',import.meta.url))).scene)
  scene.updateMatrixWorld(true)
  let items
  const actor=createMotion({scene,model,parts,layout,floorY,planWalk,painting:false,
    social:(rig,pack)=>{const kit=createSocial({rig,phone:handset.clone(),pack});items=kit.items;return kit}})
  const bone=name=>actor.root.getObjectByName(name),at=name=>bone(name).getWorldPosition(V())
  const things={tablet:'desk',phone:'pocket'},order={target:null,errand:null}
  let frame=0,state
  const her={actor,scene,parts,items,things,order,time:()=>frame/hz,pose:()=>state,
    step(){state=actor.update({time:++frame/hz,things,...order});scene.updateMatrixWorld(true);return state},
    rest(seconds){for(let i=0;i<seconds*hz;i++)her.step()},
    walk(to,visit,pause=.4){
      order.target=to
      for(let i=0;i<30*hz;i++)if(her.step(),visit?.(),state.target===to&&!state.moving&&Math.hypot(state.x-to.x,state.z-to.z)<.004)return her.rest(pause)
      assert.fail('没有走到')
    },
    // 做一下，每格给 visit 看这一拍走到哪、东西和两手在哪。
    act(kind,item,place,visit) {
      order.errand={kind,item,place,at:her.time()}
      const start=her.time()
      while(her.time()-start<lasts(kind)-1e-6) {
        her.step()
        visit?.({t:her.time()-start,beat:beatAt(kind,her.time()-start),...her.look(item)})
      }
      things[item]=kind==='take'||kind==='draw'?'hand':kind==='stow'?'pocket':place
      order.errand=null
      her.step()
    },
    look(item) {
      const thing=items[item],turn=thing.getWorldQuaternion(Q()).normalize(),back=turn.clone().invert(),p=thing.getWorldPosition(V())
      const hands=Object.fromEntries(['L','R'].map(side=>{
        const [upper,fore,hand]=['UpperArm','Forearm','Hand'].map(n=>at(n+side))
        return [side,{...wrist(bone,side),stretch:upper.distanceTo(hand)/(upper.distanceTo(fore)+fore.distanceTo(hand)),
          grip:hand.clone().sub(p).applyQuaternion(back)}]
      }))
      return {at:p,turn,hands,shown:thing.visible}
    },
  }
  return her
}
// 逐格记下东西的速度和加速度。
function gauge() {
  let last=null,speed=null
  const peak={speed:0,force:0}
  return {peak,add(p){
    if(last){const v=p.clone().sub(last).multiplyScalar(hz);peak.speed=Math.max(peak.speed,v.length());if(speed)peak.force=Math.max(peak.force,v.distanceTo(speed)*hz);speed=v}
    last=p.clone()
  }}
}
const range=()=>{
  const r={bend:[99,-99],lean:[99,-99],stretch:[9,0]}
  return {r,add(h){for(const k in r)r[k]=[Math.min(r[k][0],h[k]),Math.max(r[k][1],h[k])]},
    text:()=>'弯 '+r.bend.map(x=>x.toFixed(0)).join('…')+' 歪 '+r.lean.map(x=>x.toFixed(0)).join('…')+' 直 '+r.stretch[1].toFixed(2)}
}

for(const name in places)for(const item of ['tablet','phone'])test('在 '+name+' 拿起、放下 '+item,async()=>{
  const her=await enter(),spot=spotOf(name,item),lay=V(...spot.at),rest=restingAt(spot),sides=item==='tablet'?['L','R']:['L']
  her.things[item]=name
  her.walk(spot.stand)
  const before=her.look(item)
  assert.ok(before.at.distanceTo(lay)<1e-6&&before.turn.angleTo(rest)<1e-5,'东西平时就在这儿')
  for(const kind of ['take','put']) {
    const move=gauge(),wrists=Object.fromEntries(sides.map(k=>[k,range()])),grips=Object.fromEntries(sides.map(k=>[k,[]]))
    move.add(her.look(item).at)
    her.act(kind,item,name,({t,beat,at,turn,hands})=>{
      move.add(at)
      if(beat.there===1)assert.ok(at.distanceTo(lay)<1e-5&&turn.angleTo(rest)<1e-4,kind+' '+t.toFixed(2)+' 秒，手还没捏住，东西自己动了')
      for(const k of sides)if(beat.grip===1&&beat.reach===1){wrists[k].add(hands[k]);grips[k].push({t,there:beat.there,grip:hands[k].grip})}
    })
    const after=her.look(item)
    if(kind==='put')assert.ok(after.at.distanceTo(lay)<1e-5&&after.turn.angleTo(rest)<1e-4,'没有放回原处')
    move.add(after.at)
    console.log(name,item,kind,'东西最快 m/s',move.peak.speed.toFixed(2),'最大加速度',move.peak.force.toFixed(0),...sides.map(k=>k+' '+wrists[k].text()))
    assert.ok(move.peak.speed<.9&&move.peak.force<12,'东西一顿一顿')
    for(const k of sides) {
      const {bend,lean,stretch}=wrists[k].r
      assert.ok(lean[0]>-25&&lean[1]<20&&bend[0]>-30&&bend[1]<30,kind+' '+k+' 手腕折了 '+wrists[k].text())
      assert.ok(stretch[1]<.94,kind+' '+k+' 手臂绷直了')
      // 东西还在原处、和已经收到身前的时候，手在它身上各是一个固定的地方。
      for(const there of [0,1]) {
        const held=grips[k].filter(g=>g.there===there).map(g=>g.grip)
        assert.ok(held.length>1,kind+' '+there)
        assert.ok(Math.max(...held.map(p=>p.distanceTo(held[0])))<.004,kind+' '+k+' 手在东西上滑')
      }
    }
  }
})

test('手机从围裙正中的小兜里掏出来，抬到眼前，再原样揣回去，手和手机都不从布里穿过去',async()=>{
  const her=await enter(),{root}=her.actor,skins=[],spot=V()
  root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  const cloth=pattern=>skins.filter(o=>pattern.test(o.name)).map(o=>surface(o,o.name))
  const [hand]=cloth(/^31__/),[pouch]=cloth(/小兜$/),dress=cloth(/^(02|05|06|08|24|25|26|33|34)|小兜$/)
  const bone=name=>root.getObjectByName(name),at=name=>bone(name).getWorldPosition(V())
  // 小兜跟着髋走。把它自己的坐标搬到屋里：兜口正中是原点，out 朝外。
  const seam=()=>{
    const {skeleton}=pouch.mesh,k=skeleton.bones.indexOf(bone('Hips')),there=skeleton.bones[k].matrixWorld.clone().multiply(skeleton.boneInverses[k])
    const [o,down,out]=[[0,0,0],[0,1,0],[0,0,1]].map(p=>inPouch(...p).applyMatrix4(there))
    for(const axis of [down,out])axis.sub(o).normalize()
    return {depth:p=>p.clone().sub(o).dot(down),out}
  }
  const ray=new T.Ray(),behind=(p,out)=>{
    ray.set(p,out)
    const seek=node=>ray.intersectsBox(node.b)&&(node.ts?node.ts.some(t=>ray.intersectTriangle(t.a,t.b0,t.c,false,spot)):seek(node.l)||seek(node.r))
    return seek(pouch.root)
  }
  her.rest(1)
  assert.equal(her.items.phone.visible,false,'揣着时看不见')
  for(const kind of ['draw','stow']) {
    const move=gauge(),seen=range(),out=[],brushed=[],poked=[]
    let frame=0,inside=0
    her.act(kind,'phone',null,({t,beat,at:p,hands,shown})=>{
      if(shown){move.add(p);out.push(p)}
      assert.equal(shown,beat.deep<.995,'出了兜才看得见')
      if(beat.grip===1&&beat.reach===1)seen.add(hands.L)
      if(frame++%3)return
      hand.refresh()
      if(!beat.dip){
        for(const s of dress){s.refresh();if([...hit(hand,s)?.joints??[]].some(j=>!/UpperArm|Clavicle/.test(j)))brushed.push(t.toFixed(2)+' '+s.label)}
        return
      }
      pouch.refresh()
      const {depth,out:outward}=seam(),{phone}=her.items
      const tips=['Index','Middle','Ring','Little'].flatMap(name=>['02L','03L'].map(joint=>at(name+joint)))
      const corners=shown?[-1,1].flatMap(x=>[-1,0,1].map(y=>phone.localToWorld(V(.19*x,.34*y,.03)))):[]
      for(const q of beat.dip===1&&beat.deep>.2?[...tips,...corners]:[])if(depth(q)>.004){inside++;if(!behind(q,outward))poked.push(t.toFixed(2))}
    })
    // 露出来和不见了的那一刻，手机在她身子正中、围裙前面，和胯差不多高。
    const edge=root.worldToLocal((kind==='draw'?out[0]:out.at(-1)).clone()).sub(root.worldToLocal(at('Hips'))).multiplyScalar(root.scale.x)
    const lifted=Math.max(...out.map(p=>p.y))-(kind==='draw'?out[0]:out.at(-1)).y
    console.log(kind,'手机最快 m/s',move.peak.speed.toFixed(2),'最大加速度',move.peak.force.toFixed(0),'左手',seen.text(),'在兜里 左前上',edge.toArray().map(x=>x.toFixed(3)).join(' '),'抬高',lifted.toFixed(2),'兜里查了',inside)
    assert.ok(Math.abs(edge.x)<.03&&edge.y>0&&edge.y<.05&&edge.z>.13&&edge.z<.18,'不是从小兜里出来的')
    assert.ok(lifted>.08,'没有抬到身前')
    assert.ok(move.peak.speed<1.2&&move.peak.force<14,'手机一顿一顿')
    const {bend,lean,stretch}=seen.r
    assert.ok(lean[0]>-25&&lean[1]<20&&bend[0]>-32&&bend[1]<36,kind+' 手腕折了 '+seen.text())
    assert.ok(stretch[1]<.94,kind+' 手臂绷直了')
    assert.deepEqual(brushed,[],'手从裙子里穿过去')
    assert.ok(inside>20)
    assert.deepEqual(poked,[],'从兜面戳出来')
  }
  assert.equal(her.items.phone.visible,false)
})

test('弯腰拿起平板收进怀里，再放下、退开，蓝裙一直在围裙底下，围裙和小兜不从平板里穿过去',async()=>{
  const her=await enter(),{root}=her.actor,{tablet}=her.items,skins=[],ray=new T.Ray(),met=V(),p=V(),half=[.6225,.4875,.045]
  root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  const cloth=pattern=>skins.filter(o=>pattern.test(o.name)).map(o=>surface(o,o.name)),[blue]=cloth(/^02__/),fronts=cloth(/^06__|小兜$/)
  // 从她身前略高处看过来，这一点外面七厘米以内还有没有蓝裙，最远的一层离它多远。
  function covered(point) {
    const {yaw}=her.pose()
    let far=0
    ray.set(point,p.set(Math.sin(yaw)*Math.cos(.3),Math.sin(.3),Math.cos(yaw)*Math.cos(.3)))
    const seek=node=>{
      if(!ray.intersectsBox(node.b))return
      if(!node.ts){seek(node.l);seek(node.r);return}
      for(const t of node.ts)if(ray.intersectTriangle(t.a,t.b0,t.c,false,met)&&met.distanceTo(point)<.07)far=Math.max(far,met.distanceTo(point))
    }
    seek(blue.root)
    return far
  }
  let through=0
  // 着急、好奇、犯困时头一步抬腿高，裙子顶得最远。
  for(const [name,style] of [['desk','hurry'],['bed','curious'],['corner','sleepy']]) {
    her.things.tablet=name
    her.walk(spotOf(name,'tablet').stand)
    her.order.style=style
    for(const s of [blue,...fronts])s.refresh()
    // 站着时露在外面的那些点，弯下腰也要露着。
    const shown=fronts.flatMap(s=>s.vs.filter((v,i)=>i%3===0&&s.mesh.geometry.attributes.position.getZ(i)>.3&&!covered(v))),worst={poke:0,sunk:0}
    let frame=0
    const look=bent=>{
      if(frame++%5)return
      for(const s of [blue,...fronts])s.refresh()
      let sunk=0
      for(const v of shown) {
        if(bent)worst.poke=Math.max(worst.poke,covered(v))
        tablet.worldToLocal(p.copy(v))
        sunk=Math.max(sunk,Math.min(...half.map((h,k)=>h-Math.abs(p.getComponent(k))))*root.scale.x)
      }
      worst.sunk=Math.max(worst.sunk,sunk)
      if(sunk>.005)through++
    }
    const leave=()=>{her.order.target={x:0,z:.3,yaw:0};for(let i=0;i<1.2*hz;i++){her.step();look()}}
    her.act('take','tablet',name,look)
    leave()
    // 一到跟前就放，步子带起来的裙子还没落稳。
    her.walk(spotOf(name,'tablet').stand,null,0)
    her.act('put','tablet',name,look)
    leave()
    console.log(name,style,'看了几点',shown.length,'蓝裙顶出围裙 mm',(1000*worst.poke).toFixed(1),'围裙陷进平板 mm',(1000*worst.sunk).toFixed(1),'超过五毫米的有几格',through)
    assert.ok(shown.length>3000)
    // 花边最外沿本来就挨着蓝裙的褶子，一厘米出头看不出来。
    assert.ok(worst.poke<.018,'蓝裙从围裙里顶出来')
  }
  // 平板有两厘米厚，偶尔一两格陷进去几毫米看不出来。
  assert.ok(through<6,'围裙从平板里穿过去')
})

test('抱着平板从画桌走到床边，左手一直搂在平板外面，右手空着跟着步子摆，平板下沿不陷进小兜',async()=>{
  const her=await enter(),hold=range(),free=range(),grip=[],swing=[],front=[],p=V()
  her.walk(spotOf('desk','tablet').stand)
  her.act('take','tablet','desk')
  her.rest(1)
  const {root}=her.actor,joint=name=>root.getObjectByName(name).getWorldPosition(V())
  root.traverse(o=>{if(o.isSkinnedMesh&&/^(06|25)__|小兜$/.test(o.name))front.push(o)})
  let frame=0,sunk=-1
  her.walk(spotOf('bed','tablet').stand,()=>{
    const {hands,at}=her.look('tablet')
    hold.add(hands.L);free.add(hands.R);grip.push(hands.L.grip)
    swing.push(root.worldToLocal(joint('HandR')).z*root.scale.x)
    assert.ok(at.distanceTo(joint('Hips'))<.26,'平板离开了怀里')
    // 走路时大腿会把裙子往前顶。量围裙、小兜和衣襟越过平板朝里那一面多少。
    if(frame++%4)return
    for(const cloth of front)for(let i=0;i<cloth.geometry.attributes.position.count;i+=3) {
      her.items.tablet.worldToLocal(cloth.getVertexPosition(i,p).applyMatrix4(cloth.matrixWorld))
      if(Math.abs(p.x)<.60&&Math.abs(p.y)<.47)sunk=Math.max(sunk,(p.z+.05)*root.scale.x)
    }
  })
  const slip=Math.max(...grip.map(p=>p.distanceTo(grip[0]))),span=Math.max(...swing)-Math.min(...swing)
  console.log('抱着走 左',hold.text(),'右',free.text(),'左手在平板上挪了 mm',(slip*1000).toFixed(1),'右手前后摆 m',span.toFixed(2),'布陷进平板 mm',(sunk*1000).toFixed(1))
  assert.ok(slip<.003&&span>.15)
  // 平板下沿有两厘米厚，陷进去不到一厘米从外面看不出来。
  assert.ok(sunk<.010,'平板陷进小兜里')
  // 手掌贴着平板往怀里拢，腕子要往掌心弯，这是搂东西本来的样子。往拇指、小指那边不能歪。
  const {bend,lean,stretch}=hold.r
  assert.ok(bend[0]>30&&bend[1]<56&&lean[0]>-10&&lean[1]<20&&stretch[1]<.94,'搂着的手不顺 '+hold.text())
  assert.ok(free.r.lean[0]>-25&&free.r.lean[1]<20,'空着的手不顺 '+free.text())
})

test('抱着换成捧着，躺着搂住它睡着再醒来，拇指都从平板边框外面绕，不从中间穿过去',async()=>{
  const her=await enter(),{order,items:{tablet},actor:{root}}=her,last={},passes=[]
  her.things.tablet='hand'
  const job=(activity,id)=>({site:activity==='sleep'?'bed':'device',activity,command:{activity,id}})
  // 拇指尖在屏幕和后盖两面之间来回时，看它经过平板那个平面的一刻离边框多远。
  function play(seconds) {
    for(let i=0;i<seconds*hz;i++) {
      her.step()
      const back=tablet.getWorldQuaternion(Q()).invert(),centre=tablet.getWorldPosition(V())
      for(const side of ['L','R']) {
        const [knuckle,tip]=['Thumb02','Thumb03'].map(name=>root.getObjectByName(name+side).getWorldPosition(V()).sub(centre).applyQuaternion(back))
        tip.add(tip.clone().sub(knuckle).multiplyScalar(.8))
        const was=last[side]
        last[side]=tip
        if(was&&was.z*tip.z<0)passes.push({side,time:her.time(),out:Math.abs(was.clone().lerp(tip,was.z/(was.z-tip.z)).x)-.125})
      }
    }
  }
  play(1.2)
  order.gesture={name:'device',at:her.time(),job:job('view',1)}
  play(1.2)
  order.gesture.until=her.time()
  play(1.2)
  assert.equal(passes.filter(p=>p.side==='L').length,3,'抱进怀里，捧起来，再抱回去')
  order.gesture=null
  her.walk(layout.spots.bed)
  order.gesture={name:'bed',at:her.time(),hold:true,variant:'tablet',job:job('view',2)}
  play(10)
  const before=passes.length
  order.gesture.job=job('sleep',3)
  play(2)
  order.gesture.job=job('view',4)
  play(2)
  assert.deepEqual(passes.slice(before).map(p=>p.side).sort(),['L','L','R','R'])
  console.log('拇指离边框 mm',passes.map(p=>p.side+(p.out*1000).toFixed(0)).join(' '))
  for(const {side,time,out} of passes)assert.ok(out>.006,side+' '+time.toFixed(2)+' 秒，拇指从平板里穿过去')
})

test('放好平板接着放手机，脸朝着画桌横着挪两小步，不转圈，两脚不交叉',async()=>{
  const her=await enter(),{root}=her.actor,joint=name=>root.getObjectByName(name).getWorldPosition(V())
  her.walk(spotOf('desk','tablet').stand)
  for(const item of ['phone','tablet']) {
    const start=her.time(),yaw=root.rotation.y
    let turned=0,feet=9
    her.walk(spotOf('desk',item).stand,()=>{
      turned=Math.max(turned,Math.abs(root.rotation.y-yaw))
      feet=Math.min(feet,joint('FootL').distanceTo(joint('FootR')))
    })
    console.log('挪到',item,(her.time()-start).toFixed(2),'秒 转了',turned.toFixed(2),'两脚最近',feet.toFixed(3))
    assert.ok(her.time()-start<2.4&&turned<.1&&feet>.12)
  }
})
