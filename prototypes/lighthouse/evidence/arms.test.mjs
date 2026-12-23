// 走路和站着时两手离身子多远。用真实角色的骨架和网格直走一趟，量两腕的左右间距，再查前臂和手有没有穿进裙子。
// 走直线、不靠近小鲸时，手要垂在身侧，不能像架着胳膊那样岔开。站着时也一样，不能往前端着。
import assert from 'node:assert/strict'
import test from 'node:test'
import {model,T} from '../motion/model-test.mjs'
const {layout}=await import('../layout.mjs'),{floorY,planWalk}=await import('../navigation.mjs'),{createMotion}=await import('../motion/index.mjs')
const {surface,hit}=await import('../motion/life/readproof/mesh.mjs')
const V=(...a)=>new T.Vector3(...a)
const ends=[{x:0,z:-.85,yaw:0},{x:0,z:.95}]
const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start:ends[0]},planWalk,floorY,painting:false})
const bone=name=>actor.root.getObjectByName(name)
const skins=pattern=>{
  const found=[]
  actor.root.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))found.push(surface(o,o.name))})
  return found
}
const arms=skins(/^(30|31|35|38)/),dress=skins(/^(02|05|06|08|24|25|26|33|34)/)
assert.ok(arms.length>1&&dress.length>4)
// 上臂根部套在袖子里，本来就和衣身相接，只查前臂以下。
function touching() {
  for(const s of [...arms,...dress])s.refresh()
  return arms.some(a=>dress.some(b=>{
    const found=hit(a,b)
    return found&&[...found.joints].some(j=>!/UpperArm|Clavicle/.test(j))
  }))
}
// 腕点相对髋的位置，x 向左，z 向前，单位毫米。
function wrists() {
  actor.root.updateMatrixWorld(true)
  const inverse=actor.root.getWorldQuaternion(new T.Quaternion()).invert(),hips=bone('Hips').getWorldPosition(V())
  return ['HandL','HandR'].map(name=>bone(name).getWorldPosition(V()).sub(hips).applyQuaternion(inverse).multiplyScalar(1000))
}
let clock=0,leg=0
function walk(style) {
  const from=ends[leg%2],to=ends[++leg%2],width=[],reach=[]
  let touched=0
  for(let i=0;i<900;i++) {
    const state=actor.update({time:clock+=1/60,style,target:i<30?from:to})
    if(i>60&&!state.moving)break
    // 只看走稳以后的中段，起步、转身和收步不算。小跑的头两步手还在往里收，也不算。
    if(i<60||Math.abs(state.z)>.45||Math.abs(Math.sin(state.yaw))>.02||style==='run'&&Math.abs(state.z-from.z)<.65)continue
    const [left,right]=wrists()
    width.push(left.x-right.x)
    reach.push(left.z,right.z)
    if(i%3===0&&touching())touched++
  }
  assert.ok(width.length>20,style+' 没有走稳的一段')
  return {average:width.reduce((a,b)=>a+b)/width.length,widest:Math.max(...width),swing:Math.max(...reach)-Math.min(...reach),touched}
}
const limits={daily:530,happy:530,curious:530,hurry:530,sleepy:530,run:435}
for(const [style,limit] of Object.entries(limits))test('走姿 '+style+' 的两手贴着身侧前后摆，不岔开也不穿裙子',()=>{
  const {average,widest,swing,touched}=walk(style)
  console.log(style,'两腕平均间距mm',average.toFixed(0),'最宽',widest.toFixed(0),'前后摆幅mm',swing.toFixed(0),'穿裙帧',touched)
  assert.ok(widest<limit)
  assert.ok(swing>60,'手臂还要摆起来')
  assert.equal(touched,0)
})
test('站着时两手垂在身侧，不往前端，也不蹭裙子',()=>{
  // 走完停在原地静静站着，招呼、走动都没有。先等她收好脚，再看满一轮小动作。
  for(let i=0;i<120;i++)actor.update({time:clock+=1/60,style:'daily',target:ends[leg%2]})
  const seen=[]
  let touched=0
  for(let i=0;i<40*60;i++) {
    const state=actor.update({time:clock+=1/60,style:'daily',target:ends[leg%2]})
    assert.equal(state.moving,false)
    if(i%10)continue
    const [left,right]=wrists()
    // 两手叠到身前、低头看指尖这两段另有姿势，只量垂着手的时候。
    if(i<180)seen.push(left,right)
    if(touching())touched++
  }
  const front=Math.max(...seen.map(p=>p.z)),wide=Math.max(...seen.map(p=>Math.abs(p.x))),high=Math.max(...seen.map(p=>p.y))
  console.log('站着 手最靠前 mm',front.toFixed(0),'离身子中线 mm',wide.toFixed(0),'手腕比髋高 mm',high.toFixed(0),'穿裙帧',touched)
  assert.ok(front<100,'两手端在身前')
  assert.ok(wide<255,'两手岔开')
  assert.ok(high<45,'手没有垂下来')
  assert.equal(touched,0)
})
test('停下、站着、招手和再起步时手肘不猛跳',()=>{
  // 手换到新位置时肘的弯度也要慢慢过去。一帧跳一厘米，看着像抽了一下。
  let before,last,worst={acceleration:0}
  const watch=(name,frames,options)=>{
    for(let i=0;i<frames;i++) {
      actor.update({time:clock+=1/60,...options})
      actor.root.updateMatrixWorld(true)
      const now=['ForearmL','ForearmR'].map(id=>bone(id).getWorldPosition(V()))
      if(before)for(const [k,p] of now.entries()) {
        const acceleration=p.clone().sub(last[k]).sub(last[k].clone().sub(before[k])).length()*3600
        if(acceleration>worst.acceleration)worst={acceleration,name,at:i/60}
      }
      before=last;last=now
    }
  }
  for(const style of ['daily','happy','sleepy']) {
    const target=ends[++leg%2]
    watch(style+' 走过去停下',420,{style,target})
    watch(style+' 站着',180,{style,target})
  }
  watch('招手',300,{style:'daily',target:ends[leg%2],gesture:{name:'wave',at:clock}})
  watch('招手后',120,{style:'daily',target:ends[leg%2]})
  console.log('手肘最大加速度 m/s²',worst.acceleration.toFixed(1),worst.name,worst.at.toFixed(2)+' 秒')
  assert.ok(worst.acceleration<18)
})
