// 走路时两手离身子多远。用真实角色的骨架和网格直走一趟，量两腕的左右间距，再查前臂和手有没有穿进裙子。
// 走直线、不靠近小鲸时，手要垂在身侧，不能像架着胳膊那样岔开。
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
let clock=0,leg=0
function walk(style) {
  const from=ends[leg%2],to=ends[++leg%2],width=[],reach=[],touched=[]
  for(let i=0;i<900;i++) {
    const state=actor.update({time:clock+=1/60,style,target:i<30?from:to})
    if(i>60&&!state.moving)break
    // 只看走稳以后的中段，起步、转身和收步不算。
    if(i<60||Math.abs(state.z)>.45||Math.abs(Math.sin(state.yaw))>.02)continue
    actor.root.updateMatrixWorld(true)
    const inverse=actor.root.getWorldQuaternion(new T.Quaternion()).invert(),hips=bone('Hips').getWorldPosition(V())
    const local=name=>bone(name).getWorldPosition(V()).sub(hips).applyQuaternion(inverse)
    const left=local('HandL'),right=local('HandR')
    width.push((left.x-right.x)*1000)
    reach.push(left.z*1000,right.z*1000)
    if(i%3)continue
    for(const s of [...arms,...dress])s.refresh()
    for(const a of arms)for(const b of dress) {
      const found=hit(a,b)
      // 上臂根部套在袖子里，本来就和衣身相接，只查前臂以下。
      if(found&&[...found.joints].some(j=>!/UpperArm|Clavicle/.test(j)))touched.push(i)
    }
  }
  assert.ok(width.length>20,style+' 没有走稳的一段')
  return {average:width.reduce((a,b)=>a+b)/width.length,widest:Math.max(...width),swing:Math.max(...reach)-Math.min(...reach),touched:new Set(touched).size}
}
const limits={daily:530,happy:530,curious:530,hurry:530,sleepy:530,run:435}
for(const [style,limit] of Object.entries(limits))test('走姿 '+style+' 的两手贴着身侧前后摆，不岔开也不穿裙子',()=>{
  const {average,widest,swing,touched}=walk(style)
  console.log(style,'两腕平均间距mm',average.toFixed(0),'最宽',widest.toFixed(0),'前后摆幅mm',swing.toFixed(0),'穿裙帧',touched)
  assert.ok(widest<limit)
  assert.ok(swing>60,'手臂还要摆起来')
  assert.equal(touched,0)
})
