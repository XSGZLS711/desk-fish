// 看视频时换着地方看：每处待多久，被叫走后回不回去，绕圈的路好不好走。只推演出时钟，不载入模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRoam,ramble,spotOf} from './roam.mjs'
import {canStand,clear} from '../navigation.mjs'
import {layout} from '../layout.mjs'
const dt=.1
// 一直看着视频，记下先后在哪儿、各待了几秒。
function watch(roam,seconds,clock,settled=()=>true) {
  const stays=[]
  for(let i=Math.round(seconds/dt);i--;) {
    const place=roam.step(clock.time+=dt,true,settled(clock.time))
    if(stays.at(-1)?.place!==place)stays.push({place,seconds:0})
    stays.at(-1).seconds+=dt
  }
  return stays
}
test('站累了先走走，再去飘窗坐着、床上躺着，坐和躺的时间比站着长，转完从头来',()=>{
  const stays=watch(createRoam(),700,{time:0}).slice(0,-1)
  assert.deepEqual(stays.slice(0,7).map(s=>s.place),['stand','stroll','window','stand','stroll','bed','stand'])
  const [stand,stroll,window,,,bed]=stays.map(s=>s.seconds)
  assert.ok(stand>=20&&stroll>=20,'每处至少看上一阵')
  assert.ok(window>2*stand&&bed>2*stand)
  assert.deepEqual(['stand','stroll','window','bed'].map(spotOf),['device','device','window','bed'])
})
test('还在路上、平板没拿稳时不算时间',()=>{
  const roam=createRoam(),clock={time:0}
  assert.deepEqual(watch(roam,300,clock,()=>false).map(s=>s.place),['stand'])
  const [stand]=watch(roam,60,clock)
  assert.ok(stand.seconds>20,'拿稳以后才从头数')
})
test('被叫走时先站着办事，刚坐下的回来接着坐，坐了大半的换下一处',()=>{
  const seated=spent=>{
    const roam=createRoam(),clock={time:0}
    roam.begin(1)
    assert.equal(roam.step(clock.time,true),'window')
    watch(roam,spent,clock)
    for(let i=0;i<50;i++)assert.equal(roam.step(clock.time+=dt,false),'stand')
    return roam.step(clock.time+=dt,true)
  }
  assert.equal(seated(10),'window')
  assert.equal(seated(80),'stand')
  // 站着看也一样攒着时间，两段视频之间停一停不会从头数。
  const roam=createRoam(),clock={time:0}
  let seconds=0
  for(;roam.step(clock.time,true)==='stand'&&seconds<200;seconds+=5) {
    watch(roam,5,clock)
    for(let i=0;i<100;i++)roam.step(clock.time+=dt,false)
  }
  assert.ok(seconds>=20&&seconds<60,'站够了照样去走走，共站了 '+seconds+' 秒')
})
test('推开门时可能站着、坐着或躺着，同一件事每次都一样',()=>{
  const opened=id=>{const roam=createRoam();roam.begin(id);return roam.step(0,true)}
  assert.deepEqual(new Set([1,2,3,4,5,6].map(opened)),new Set(['stand','window','bed']))
  for(const id of [1,2,3,17])assert.equal(opened(id),opened(id))
})
test('那里正睡着或看着书时跳过，去下一处',()=>{
  const roam=createRoam()
  roam.begin(2)
  assert.equal(roam.step(0,true),'bed')
  assert.equal(roam.skip(),'stand')
  assert.equal(roam.step(1,true),'stand')
})
test('绕圈的路每一步都走得过去，慢慢拐弯，走完接着走也不会出圈',()=>{
  let from={...layout.start},turned=0
  const begin={...from}
  for(let lap=0;lap<6;lap++) {
    const trail=ramble(from)
    assert.ok(trail.length>=20,'第 '+(lap+1)+' 圈只走了 '+trail.length+' 步')
    for(const to of trail) {
      assert.ok(canStand(to)&&clear(from,to),'这一步走不过去 '+JSON.stringify(to))
      const length=Math.hypot(to.x-from.x,to.z-from.z),turn=to.yaw-from.yaw
      assert.ok(length>.15&&length<.27,'步子要小 '+length)
      assert.ok(Math.abs(turn)<.4,'一步拐了 '+turn)
      assert.ok(Math.cos(Math.atan2(to.x-from.x,to.z-from.z)-to.yaw)>.999,'脸朝着走的方向')
      turned+=turn
      from=to
    }
    if(!lap)assert.ok(Math.hypot(from.x-begin.x,from.z-begin.z)<.7,'一圈回到原处附近')
  }
  assert.ok(Math.abs(turned)>9*Math.PI,'一直绕着走 '+turned)
})
