// 看明信片、拉床头灯、按星星灯，照主程序把整间屋子装起来，让她真的走过去做一遍，逐格量。
// 手碰到了，东西才动：明信片捏住了才离开匣子，绳头只跟着两根手指走，铜帽只跟着指肚走，做完都回到原处。
// 手腕不折，胳膊不绷直，手不猛跳，手和袖子不穿进头发、衣服和家具。做到一半叫她去干别的，也一样。
import assert from 'node:assert/strict'
import test from 'node:test'
import {T,glb,layout,scene,art,objects,find,update} from '../art/verify/house.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {reactions}=await import('../activity/reactions.mjs')
const {within}=await import('../activity/places.mjs')
const {surface,hit,distance}=await import('../motion/life/readproof/mesh.mjs')
const {contact,landed,lasting,leaving}=await import('../motion/life/spans.mjs')
const {travel}=await import('../motion/life/press.mjs')
const {knob}=await import('../motion/studio/cord.mjs')
const {wrist}=await import('@desk/test/arms.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60,mm=x=>(x*1000).toFixed(1)
const doing={artwork:{spot:within.mail,side:'R'},bedLight:{spot:within.cord,side:'L'},starLight:{spot:within.star,side:'R'}}

const actor=createMotion({scene,parts:art.parts,model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),layout,floorY,planWalk,painting:false,response:reactions(objects)})
const bone=name=>actor.root.getObjectByName(name),at=name=>bone(name).getWorldPosition(V())
let frame=0,pose,target=null,gesture=null
const clock=()=>frame/hz
function step(){
  const time=++frame/hz
  pose=actor.update({time,target,gesture,lookAt:V(0,1,2)})
  update(time,pose,{gesture,dt:1/hz})
}
function rest(seconds){for(let i=0;i<seconds*hz;i++)step()}
function walk(to){
  target=to
  for(let i=0;i<30*hz;i++)if(step(),!pose.moving&&Math.hypot(pose.x-to.x,pose.z-to.z)<.004)return rest(.3)
  assert.fail('没有走到')
}
/** 从屋子中间走到跟前做一遍，cut 是做到第几秒叫停。每一格给 visit 看此刻是第几秒。 */
function play(variant,visit,cut=Infinity){
  walk({x:layout.start.x,z:layout.start.z})
  walk(doing[variant].spot.stand)
  const own=gesture={name:'notice',variant,at:clock()}
  for(;;){
    step()
    const t=clock()-own.at
    if(t>=cut)own.until??=clock()
    visit(t,own)
    if(own.until!==undefined?clock()>=own.until+leaving(own):t>=lasting(own))break
  }
  gesture=null
  // 收完手再看一会儿，接回平时站着的样子也不能跳。
  for(let i=0;i<.5*hz;i++){step();visit(clock()-own.at,own)}
  return own
}
// 逐格记下手和胳膊：弯多少、直多少、一格挪多远。手抬到腰那么高才算在做，垂着的时候胳膊本来就是直的。
function watch(side){
  const seen={bend:[99,-99],lean:[99,-99],straight:0,step:0},last={}
  return {seen,look(){
    const [upper,fore,hand]=['UpperArm','Forearm','Hand'].map(name=>at(name+side))
    if(hand.y>at('Hips').y+.1){
      const now=wrist(bone,side)
      for(const k of ['bend','lean'])seen[k]=[Math.min(seen[k][0],now[k]),Math.max(seen[k][1],now[k])]
      seen.straight=Math.max(seen.straight,upper.distanceTo(hand)/(upper.distanceTo(fore)+fore.distanceTo(hand)))
    }
    for(const name of ['HandL','HandR','ForearmL','ForearmR','Head']){
      const p=at(name)
      if(last[name])seen.step=Math.max(seen.step,p.distanceTo(last[name]))
      last[name]=p
    }
  },text:()=>'手腕弯 '+seen.bend.map(x=>x.toFixed(0)).join('…')+'，歪 '+seen.lean.map(x=>x.toFixed(0)).join('…')+'，胳膊最直 '+seen.straight.toFixed(2)+'，一格最多挪 '+mm(seen.step)+' 毫米'}
}

// 量网格用：她的两条胳膊连手、身上别的、跟前的家具。
const skins=[]
// 挂在一块网格底下的是照它再画一遍的那层，形状一样，不用再量。
actor.root.traverse(o=>{if(o.isSkinnedMesh&&!o.parent.isSkinnedMesh)skins.push(o)})
const shown=o=>{for(let a=o;a;a=a.parent)if(!a.visible)return false;return o.material.visible!==false}
const arms=skins.filter(o=>/^(30|31)/.test(o.name)).map(o=>surface(o,o.name)),hand=side=>arms.find(o=>o.label.startsWith(side==='R'?'30':'31'))
// 头顶、刘海、腿脚离手还远，不量，省一半时间。
const dress=skins.filter(o=>!/^(30|31)|眼|睫|虹|瞳|高光|腮|额发|游丝|头顶|鳍耳|发带|蝴蝶结|腿|袜|皮鞋/.test(o.name)&&shown(o)).map(o=>surface(o,o.name))
const pieces=name=>{const all=[];find(name).traverse(o=>o.isMesh&&all.push(surface(o,o.name||name)));return all}
// 会动的几样单独量。家具按材质并成了大块，只留她够得着的那一片三角形。
const letter=pieces('tower_Letter'),cap=pieces('tower_PressCap'),pull=[...pieces('bed_CordKnob'),...pieces('bed_CordLine')],loose=[...letter,...cap,...pull]
function nearby({x,z}){
  const area=new T.Box3(V(x-.6,.25,z-.6),V(x+.6,1.6,z+.6)),found=[]
  for(const root of Object.values(art.parts))root.traverse(o=>{
    if(!o.isMesh||!root.parent||o.userData.passThrough||!shown(o)||loose.some(s=>s.mesh===o)||!area.intersectsBox(new T.Box3().setFromObject(o)))return
    const {geometry:{index,attributes:{position:P}},matrixWorld}=o,corners=[V(),V(),V()],one=new T.Box3(),kept=[]
    for(let i=0,n=index?.count??P.count;i<n;i+=3){
      corners.forEach((v,j)=>v.fromBufferAttribute(P,index?index.getX(i+j):i+j).applyMatrix4(matrixWorld))
      if(area.intersectsBox(one.setFromPoints(corners)))for(const v of corners)kept.push(...v)
    }
    if(kept.length)found.push(surface(new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(kept,3))),o.name||o.parent.name,true))
  })
  return found
}
const still=Object.fromEntries(Object.entries(doing).map(([name,{spot}])=>[name,nearby(spot.stand)]))
/** 每隔几格查一次穿模。手本来就该碰着的那一样不算。 */
function checker(variant,every=8){
  const {side}=doing[variant],meant={artwork:letter,bedLight:pull,starLight:cap}[variant],bad=[]
  const say=(t,a,b,skip)=>{
    const found=hit(a,b),joints=found&&[...found.joints].filter(j=>!skip?.test(j))
    if(joints?.length)bad.push(t.toFixed(2)+' 秒 '+a.label+'（'+joints.join(' ')+'）穿进 '+b.label)
  }
  return {bad,look(t){
    if(frame%every)return
    for(const s of [...arms,...dress,...loose])s.refresh()
    // 上臂根部套在袖子里，本来就和衣身相接，只查前臂以下。
    for(const a of arms)for(const b of dress)say(t,a,b,/UpperArm|Clavicle/)
    for(const a of [...arms,...dress])for(const b of [...still[variant],...loose])if(!(a===hand(side)&&meant.includes(b)))say(t,a,b)
  }}
}
/** 这几根手指离东西最远的那一根，离多远。 */
function apart(side,joints,things){
  const own=hand(side)
  for(const s of [own,...things])s.refresh()
  return Math.max(...joints.map(j=>distance([own],things,name=>name===j,.06).d))
}
const fine=(name,{seen,text},{bad},said='')=>{
  console.log(name,said,text())
  const [bend,lean]=['bend','lean'].map(k=>Math.max(...seen[k].map(Math.abs)))
  assert.ok(bend<48&&lean<34,name+' 手腕折了，'+text())
  assert.ok(seen.straight<.95,name+' 胳膊绷直了 '+seen.straight.toFixed(3))
  assert.ok(seen.step<.026,name+' 猛地跳了一下，'+text())
  assert.deepEqual(bad,[],name)
}

test('看明信片：捏住了才离开匣子，拿在手里不滑，看完放回原处',()=>{
  const card=find('tower_Letter'),box=card.parent,lie=card.matrixWorld.clone(),seen=watch('R'),check=checker('artwork')
  let last=null,speed=null,held=0,slip=0,loosest=0,grip=null
  const peak={speed:0,force:0},moved=()=>Math.max(...card.matrixWorld.elements.map((v,i)=>Math.abs(v-lie.elements[i])))
  play('artwork',t=>{
    seen.look();check.look(t)
    const p=card.getWorldPosition(V())
    if(moved()>2e-4){
      held+=1/hz
      loosest=Math.max(loosest,apart('R',['Thumb03R','Index03R'],letter))
      const now=bone('HandR').worldToLocal(p.clone()).multiplyScalar(bone('HandR').getWorldScale(V()).x)
      slip=Math.max(slip,now.distanceTo(grip??=now))
    }
    if(last){
      const v=p.clone().sub(last).multiplyScalar(hz)
      peak.speed=Math.max(peak.speed,v.length())
      if(speed)peak.force=Math.max(peak.force,v.distanceTo(speed)*hz)
      speed=v
    }
    last=p
  })
  fine('看明信片',seen,check,'拿着 '+held.toFixed(1)+' 秒，手指离它最多 '+mm(loosest)+' 毫米，在手里滑动 '+mm(slip)+' 毫米，最快 '+peak.speed.toFixed(2)+' 米每秒，最急 '+peak.force.toFixed(1)+' 米每秒方')
  assert.ok(held>8,'拿起来没看多久')
  assert.ok(loosest<.0015&&slip<.004,'明信片没有捏在手里')
  assert.ok(peak.speed<.5&&peak.force<3,'明信片一下子窜出去了')
  assert.equal(card.parent,box)
  assert.ok(moved()<1e-9,'没有放回原处')
})
test('床头灯：手指捏着绳头往下拉，拉到底灯才变，手指张开了小球才弹回去，晃几下停在原处',()=>{
  const bead=find('bed_CordBead'),lie=V(...knob.at),ball=pull.filter(s=>s.mesh===bead),seen=watch('L'),check=checker('bedLight'),off=()=>lie.distanceTo(bead.getWorldPosition(V()))
  let lowest=0,loosest=0,ready=0,before=0
  play('bedLight',t=>{
    seen.look();check.look(t)
    const down=off(),gap=down>2e-4&&t<3?apart('L',['Thumb03L','Index03L'],ball):null
    // 往下走的每一格，两根手指都贴着它。
    if(down>before+1e-4&&t<=contact('bedLight'))loosest=Math.max(loosest,gap)
    if(t<=contact('bedLight'))ready=down
    else if(down>lowest+5e-4&&t<3)assert.ok(gap<.0015,t.toFixed(2)+' 秒，手指松开了小球还在往下走')
    lowest=Math.max(lowest,down);before=down
  })
  fine('床头灯',seen,check,'往下拉 '+mm(lowest)+' 毫米，手指离小球最多 '+mm(loosest)+' 毫米')
  assert.ok(lowest>.05&&loosest<.0015,'小球不是手指捏着拉下来的')
  assert.ok(lowest-ready<.004,'还没拉到底灯就变了')
  rest(3)
  assert.ok(off()<1e-6,'小球没有回到原处')
})
test('拉完床头灯转身往床边走，耳朵从垂着的拉绳旁边让过去，不挂在绳子上',()=>{
  const ears=skins.filter(o=>/鳍耳/.test(o.name)).map(o=>surface(o,o.name)),hung=[]
  let near=Infinity
  assert.equal(ears.length,2)
  play('bedLight',()=>{})
  target=layout.spots.bed
  for(let i=0;i<2.5*hz;i++){
    step()
    if(i%2)continue
    for(const s of [...ears,...pull])s.refresh()
    for(const ear of ears)for(const s of pull)if(hit(ear,s))hung.push((i/hz).toFixed(2)+' 秒 '+ear.label+' 碰到 '+s.label)
    near=Math.min(near,distance(ears,pull,null,.2).d)
  }
  console.log('转身往床边走，耳朵离拉绳最近',mm(near),'毫米')
  assert.deepEqual(hung,[])
  // 真的从绳子跟前过，不是绕开了。
  assert.ok(near>.002&&near<.08,mm(near))
})
test('星星灯：铜帽只跟着食指的指肚往下走，按到底灯才变，外圈不动，手指抬起来它也回来',()=>{
  const button=find('tower_PressCap'),ring=find('tower_PressRing'),high=button.position.y,base=ring.position.clone(),seen=watch('R'),check=checker('starLight')
  let deepest=0,loosest=0,ready=0
  play('starLight',t=>{
    seen.look();check.look(t)
    const down=high-button.position.y
    if(down>1e-4)loosest=Math.max(loosest,apart('R',['Index03R'],cap))
    if(t<=contact('starLight'))ready=down
    deepest=Math.max(deepest,down)
    assert.ok(ring.position.equals(base),'外圈跟着动了')
  })
  fine('星星灯',seen,check,'铜帽下去 '+mm(deepest)+' 毫米，指肚离它最多 '+mm(loosest)+' 毫米')
  assert.ok(Math.abs(deepest-travel)<1e-4&&loosest<.0015,'铜帽不是手指按下去的')
  assert.ok(deepest-ready<.001,'还没按到底灯就变了')
  assert.equal(button.position.y,high)
})
test('做到一半叫她去干别的：没碰到的东西一动不动，已经用上力的做完，拿着的先放回去，手顺着原路收回来',()=>{
  const card=find('tower_Letter'),bead=find('bed_CordBead'),button=find('tower_PressCap')
  const touched={artwork:()=>card.position.clone().applyMatrix4(card.parent.matrixWorld),bedLight:()=>bead.getWorldPosition(V()),starLight:()=>button.getWorldPosition(V())}
  for(const [variant,cuts] of Object.entries({artwork:[[2.1,false],[5.5,true]],bedLight:[[.95,false],[1.4,false],[2.1,true]],starLight:[[.6,false],[1.1,false],[1.75,true]]}))for(const [cut,used] of cuts){
    const name=variant+' '+cut+' 秒叫停',lie=touched[variant](),seen=watch(doing[variant].side),check=checker(variant)
    let moved=0
    const own=play(variant,t=>{seen.look();if(t>=cut)check.look(t);moved=Math.max(moved,lie.distanceTo(touched[variant]()))},cut)
    if(variant!=='artwork')assert.equal(landed(own),used,name)
    assert.equal(moved>.004,used,name+' 东西挪了 '+mm(moved)+' 毫米')
    fine(name,seen,check)
    rest(3)
    assert.ok(lie.distanceTo(touched[variant]())<1e-6,name+' 东西没有回到原处')
  }
})
