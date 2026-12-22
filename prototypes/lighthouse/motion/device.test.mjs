// 拿起、换着用、放下手机和平板的先后，以及被戳时叠上去的一小段反应。姿势用替身，不载入模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const {carry}=await import('./device.mjs')
const {flinch,flinchTime}=await import('./life/poke.mjs')
const {roomActivity}=await import('@desk/room3d/activity.mjs')
const {createDuty}=await import('../activity/duty.mjs')
const dt=1/60

function standing(lasts={message:3,share:2}) {
  const log=[]
  const hold=carry({
    rest(){log.push('收好')},
    pose(action){return {...action}},
    duration:name=>lasts[name]??Infinity,
    face(){},hands(){},
  })
  let time=0
  const play=(gesture,seconds,settled)=>Array.from({length:Math.round(seconds*60)},()=>{
    time+=dt
    const held=hold.step(time,gesture,settled)
    return held&&{...held,action:{...held.action}}
  })
  return {log,play}
}
const doing=(activity,id=1)=>({name:'device',job:{activity,command:{activity,id}}})
// 挂件排的先后、她的安排和手上的动作接在一起跑，和画室一样画完一帧才回报。
function errands(lasts) {
  const {play}=standing(lasts),told=[]
  const room=roomActivity(command=>duty.perform(command))
  const duty=createDuty(event=>{told.push(event.activity+' '+event.phase);room.onActivity(event)})
  const signal={paused:false,jobId:null,activity:'idle',blocked:false,chat:null,shareId:null}
  let time=0
  room.setVisible(true)
  return {told,
    hear(next){room.update({...signal,...next})},
    run(seconds){
      for(let i=Math.round(seconds*60);i--;) {
        const {job}=duty.next({time:time+=dt})??{}
        const [held]=play(job?.site==='device'?{name:'device',job}:null,dt)
        for(const phase of ['ready','complete'])if(held?.[phase])duty.tell(phase)
      }
    },
  }
}

test('手抬稳才算拿好，读完或递完才算做完，看视频一直捧着',()=>{
  const {play}=standing()
  const raise=play(doing('message'),1)
  assert.equal(raise[0].weight,0)
  for(let i=1;i<raise.length;i++)assert.ok(raise[i].weight>=raise[i-1].weight&&raise[i].weight-raise[i-1].weight<.06)
  assert.equal(raise.at(-1).weight,1)
  assert.equal(raise.find(s=>s.ready).weight,1)
  assert.ok(raise.every(s=>!s.complete))
  assert.ok(play(doing('message'),2.1).at(-1).complete)
  const {play:watch}=standing()
  assert.ok(watch(doing('view'),60).every(s=>!s.complete))
})
test('同一件东西换着用时不放下重拿，从眼下的姿势接过去',()=>{
  const {play,log}=standing()
  play(doing('message'),3.2)
  const [first,...next]=play(doing('write'),.6)
  assert.equal(first.weight,1)
  assert.ok(next.every(s=>s.weight===1))
  assert.equal(first.action.activity,'write')
  assert.equal(first.action.previous.activity,'message')
  assert.ok(first.action.t<=dt,'新动作从头开始')
  assert.equal(next.at(-1).action.previous,null)
  assert.deepEqual(log,[])
})
test('手机换平板要先收好手机，放下以后才松开这个动作',()=>{
  const {play}=standing()
  play(doing('reply'),1)
  const swap=play(doing('share',2),2)
  const change=swap.findIndex(s=>s.action.activity==='share')
  assert.ok(change>30,'先把手机放下')
  assert.ok(swap[change-1].weight<.01)
  assert.ok(swap.slice(0,change).every(s=>!s.ready||s.action.activity==='reply'))
  assert.equal(swap.at(-1).weight,1)
})
test('回完信接着给你看视频，收手机那一小段不算看完，平板照样举起来递完',()=>{
  const {told,hear,run}=errands({reply:1,share:2})
  hear({chat:{id:1,stage:'written'}})
  run(.7)
  hear({shareId:3})
  run(.5)
  assert.deepEqual(told,['reply ready','reply complete'])
  run(2)
  assert.deepEqual(told.slice(2),['share ready'],'还在给你看')
  run(1)
  assert.deepEqual(told.slice(2),['share ready','share complete'])
})
test('刚回完信就来了译稿，收着手机去画桌，不算已经接过原稿',()=>{
  const {told,hear,run}=errands({reply:1})
  hear({chat:{id:1,stage:'written'}})
  run(1.1)
  hear({jobId:7})
  run(1)
  assert.deepEqual(told,['reply ready','reply complete'])
})
test('活动结束、改去别处或正要离开时收起来，收完不再占着手',()=>{
  for(const leave of [null,{name:'bed'},{...doing('view'),until:9}]) {
    const {play,log}=standing()
    play(doing('view'),1)
    const lower=play(leave,1)
    const end=lower.findIndex(s=>s===null)
    assert.ok(end>30&&end<45)
    for(let i=1;i<end;i++)assert.ok(lower[i].weight<=lower[i-1].weight)
    assert.equal(log.length,1)
    assert.ok(lower.slice(end).every(s=>s===null))
  }
})
test('在飘窗或床上，等坐好躺好、两手空出来才拿起平板，要起身就先收好',()=>{
  const {play,log}=standing()
  const seat={...doing('view'),name:'window'}
  assert.ok(play(seat,1,false).every(s=>s===null))
  assert.ok(play(seat,1,true).at(-1).ready)
  assert.equal(play(seat,1,false).at(-1),null)
  assert.equal(log.length,1)
})
test('拿到一半不拿了，或放到一半又要拿，手先慢下来再折回',()=>{
  const watch=doing('view')
  for(const swap of [[[watch,.26],[null,.5]],[[watch,1],[null,.3],[watch,.6]]]) {
    const {play}=standing()
    const weights=swap.flatMap(([gesture,seconds])=>play(gesture,seconds)).map(s=>s?.weight??0)
    const speeds=weights.slice(1).map((w,i)=>w-weights[i])
    assert.ok(Math.max(...speeds)>.04&&Math.min(...speeds)<-.02,'要真的折回')
    for(let i=1;i<speeds.length;i++)assert.ok(Math.abs(speeds[i]-speeds[i-1])<.02,'第 '+i+' 格手突然调头')
  }
})
test('醒着被戳时眯眼歪头再复原，睡着时只嘟囔，不睁眼也不笑',()=>{
  const face=()=>Object.fromEntries(['roll','pitch','tilt','shoulders','parted','close','smile','notice','twitch'].map(k=>[k,0]))
  const at=(time,asleep)=>{const a=face();a.close=asleep?1:0;flinch(a,{at:0,asleep},time);return a}
  const awake=Array.from({length:Math.ceil(flinchTime*60)+2},(_,i)=>at(i/60,false))
  assert.ok(Math.max(...awake.map(a=>a.roll))>.1&&Math.max(...awake.map(a=>a.smile))>.4)
  assert.ok(Math.max(...awake.map(a=>a.close))>.7)
  for(const [i,a] of awake.entries())if(i)for(const k in a)assert.ok(Math.abs(a[k]-awake[i-1][k])<.3,k+' 不能一下子变')
  assert.deepEqual(awake.at(-1),face())
  for(let i=0;i<90;i++) {
    const a=at(i/60,true)
    assert.deepEqual([a.close,a.smile,a.notice],[1,0,0])
  }
  const still=face()
  flinch(still,null,3)
  assert.deepEqual(still,face())
})
