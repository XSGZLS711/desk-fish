// 走路和跑步像不像人。用真实角色的骨架在空地上走，逐帧取关节点。
// 每一步身子不能顿一下。脚跟先着地，这时后面那只脚的脚跟已经抬起。两手在身前身后都摆到，半路改道也不猛甩。
import test from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const root=process.env.SAMPLE_ROOT?pathToFileURL(process.env.SAMPLE_ROOT+'/'):new URL('../../',import.meta.url)
const load=path=>import(new URL(path,root))
const {model,T}=await load('motion/model-test.mjs')
const {layout}=await load('layout.mjs'),{createMotion}=await load('motion/index.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60
const start={x:0,z:0,yaw:0}
const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start},planWalk:(a,b)=>[a,b],floorY:()=>0,seating:false,painting:false})
const bone=name=>actor.root.getObjectByName(name)
const joints=['Hips','Head','FootL','FootR','HandL','HandR']
actor.update({time:0,target:null})
const flat=['FootL','FootR'].map(k=>bone(k).getWorldQuaternion(new T.Quaternion()).invert())
// 放平为 0，脚跟抬起为正，脚尖翘起为负。
const pitch=i=>{
  const forward=V(0,0,1).applyQuaternion(bone(['FootL','FootR'][i]).getWorldQuaternion(new T.Quaternion()).multiply(flat[i]))
  return -Math.asin(forward.y)
}
// events 是 [秒,目标]。每段都从头走起，前一段的脚印不会带过来。
function walk(style,events,seconds) {
  const frames=[]
  for(let i=0;i<seconds*hz;i++) {
    const time=i/hz,target=events.findLast(e=>e[0]<=time)?.[1]??null
    const {yaw}=actor.update({time,style,target})
    actor.root.updateMatrixWorld(true)
    frames.push({time,yaw,pitch:[pitch(0),pitch(1)],...Object.fromEntries(joints.map(k=>[k,bone(k).getWorldPosition(V())]))})
  }
  return frames
}
const jolt=(frames,names)=>{
  let most=0
  for(let i=2;i<frames.length;i++)for(const k of names) {
    const a=frames[i][k].clone().sub(frames[i-1][k]).sub(frames[i-1][k]).add(frames[i-2][k])
    most=Math.max(most,a.length()*hz*hz)
  }
  return most
}
const ahead=(frame,name)=>{
  const d=frame[name].clone().sub(frame.Hips)
  return d.x*Math.sin(frame.yaw)+d.z*Math.cos(frame.yaw)
}
const far={x:0,z:3}
for(const style of ['daily','happy','curious','hurry','sleepy'])test('走姿 '+style+' 脚跟先着地，身子不顿，两手前后摆',()=>{
  const frames=walk(style,[[.3,far]],4),steady=frames.filter(f=>f.time>2)
  const body=jolt(frames,['Hips','Head'])
  // 两脚前后拉得最开的那一刻，前脚刚落地。
  const gap=f=>ahead(f,'FootL')-ahead(f,'FootR'),lands=[]
  for(let i=1;i<steady.length-1;i++) {
    const now=Math.abs(gap(steady[i]))
    if(now>.12&&now>=Math.abs(gap(steady[i-1]))&&now>Math.abs(gap(steady[i+1])))lands.push(steady[i])
  }
  const front=lands.map(f=>f.pitch[gap(f)>0?0:1]),rear=lands.map(f=>f.pitch[gap(f)>0?1:0])
  const hands=steady.flatMap(f=>[ahead(f,'HandL'),ahead(f,'HandR')])
  console.log(style,'身子最大加速度 m/s²',body.toFixed(1),'落地时前脚俯仰',Math.max(...front).toFixed(2),'后脚俯仰',Math.min(...rear).toFixed(2),
    '手在身后最远 mm',(Math.min(...hands)*1000).toFixed(0),'身前最远 mm',(Math.max(...hands)*1000).toFixed(0))
  assert.ok(lands.length>=2,'没有走出连续的几步')
  assert.ok(body<15,'身子每步顿一下')
  assert.ok(Math.max(...front)<-.05,'前脚不是脚跟先着地')
  assert.ok(Math.min(...rear)>.12,'后脚跟没有先抬起来')
  assert.ok(Math.min(...hands)<0&&Math.max(...hands)>.05,'手没有在身前身后都摆到')
})
// 站在房间平时的镜头里，步子和起伏太小就看不出她在走。以腿长为一，和现成走路动作对照。
test('走路步子迈得开，后腿伸到身后，脚跟抬得起来，身子有起伏',()=>{
  const at=k=>bone(k).getWorldPosition(V()),leg=at('ThighL').distanceTo(at('ShinL'))+at('ShinL').distanceTo(at('FootL'))
  for(const style of ['daily','happy','curious','hurry']) {
    const steady=walk(style,[[.3,far]],3.2).filter(f=>f.time>1.4&&f.time<2.6)
    const span=Math.max(...steady.map(f=>Math.abs(ahead(f,'FootL')-ahead(f,'FootR'))))/leg
    const back=-Math.min(...steady.flatMap(f=>[ahead(f,'FootL'),ahead(f,'FootR')]))/leg
    const kick=Math.max(...steady.flatMap(f=>f.pitch)),heights=steady.map(f=>f.Hips.y),bob=(Math.max(...heights)-Math.min(...heights))/leg
    console.log(style,'两脚拉开',span.toFixed(2),'后脚在身后',back.toFixed(2),'脚跟抬起',kick.toFixed(2),'身子起伏',bob.toFixed(3))
    assert.ok(span>.55,style+' 步子太小')
    assert.ok(back>.33,style+' 后腿没有伸到身后')
    assert.ok(kick>.85,style+' 脚跟没有抬起来')
    assert.ok(bob>.075&&bob<.16,style+' 身子的起伏不对')
  }
})
test('小跑时小腿往后收，两手屈肘前后摆，身子起伏平顺',()=>{
  const frames=walk('run',[[.3,far]],3),steady=frames.filter(f=>f.time>1.2&&f.time<2.4)
  const body=jolt(frames,['Hips','Head']),kick=Math.max(...steady.flatMap(f=>[f.FootL.y,f.FootR.y]))
  const hands=steady.flatMap(f=>[ahead(f,'HandL'),ahead(f,'HandR')])
  console.log('run 身子最大加速度 m/s²',body.toFixed(1),'后踢时踝高 mm',(kick*1000).toFixed(0),
    '手在身后最远 mm',(Math.min(...hands)*1000).toFixed(0),'身前最远 mm',(Math.max(...hands)*1000).toFixed(0))
  assert.ok(body<40)
  assert.ok(kick>.24,'小腿没有往后收起来')
  assert.ok(Math.max(...hands)-Math.min(...hands)>.18,'两手只端着没有摆')
})
for(const [style,limit] of [['daily',40],['run',70]])test(style+' 半路改道时手不猛甩',()=>{
  let worst=0
  for(const at of [1.02,1.12,1.22,1.32,1.42])for(const degree of [60,120,180]) {
    const a=degree*Math.PI/180
    worst=Math.max(worst,jolt(walk(style,[[.3,far],[at,{x:1.6*Math.sin(a),z:.7+1.6*Math.cos(a)}]],2.4),['HandL','HandR']))
  }
  console.log(style,'改道时手腕最大加速度 m/s²',worst.toFixed(1))
  assert.ok(worst<limit)
})
