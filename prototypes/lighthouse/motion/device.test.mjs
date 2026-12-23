// 举起、换着用、放低手机和平板的先后，去拿和放回怎么接上，以及被戳时叠上去的一小段反应。姿势用替身，不载入模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const {Object3D,Vector3}=await import('three')
const {carry}=await import('./device.mjs')
const {flinch,flinchTime}=await import('./life/poke.mjs')
const {roomActivity}=await import('@desk/room3d/activity.mjs')
const {createDuty,deviceOf}=await import('../activity/duty.mjs')
const {createBelongings}=await import('../activity/belongings.mjs')
const dt=1/60

// things 是东西此刻在哪，默认两样都不用现去拿：手机和平板哪样在用，哪样就在手里。
function standing(lasts={message:3,share:2},things=null) {
  const root=new Object3D(),spine=new Object3D()
  root.add(spine)
  const hold=carry({scene:new Object3D(),pouch:{shape(){}},rig:{root,bones:{Spine:spine},hip:new Vector3()},social:{
    items:{tablet:new Object3D(),phone:new Object3D()},
    light(){},pose(action){return {...action}},duration:name=>lasts[name]??Infinity,
  }})
  let time=0,mine={tablet:'desk',phone:'desk'}
  const step=(gesture,more={})=>{
    const held=hold.step(time+=dt,{gesture,things:things??mine,...more})
    return held&&{...held,action:held.action&&{...held.action}}
  }
  const play=(gesture,seconds,settled)=>{
    const need=deviceOf(gesture?.job?.activity)
    if(need)mine={tablet:'desk',phone:'desk',[need]:'hand'}
    return Array.from({length:Math.round(seconds*60)},()=>step(gesture,{settled}))
  }
  return {step,play}
}
const doing=(activity,id=1)=>({name:'device',job:{activity,command:{activity,id}}})
// 挂件排的先后、她的安排、去哪儿拿和手上的动作接在一起跑，和画室一样画完一帧才回报。走路用替身，下一格就到。
function errands(lasts,keep={things:{tablet:'desk',phone:'pocket'},tidied:new Date().toDateString()}) {
  const belongings=createBelongings(keep),{step}=standing(lasts,belongings.things),told=[],did=[]
  const room=roomActivity(command=>duty.perform(command))
  const duty=createDuty(event=>{told.push(event.activity+' '+event.phase);room.onActivity(event)})
  const signal={paused:false,jobId:null,activity:'idle',blocked:false,chat:null,shareId:null}
  let time=0,there=null,held=null,doing=null
  room.setVisible(true)
  return {told,did,things:belongings.things,
    hear(next){room.update({...signal,...next})},
    run(seconds){
      for(let i=Math.round(seconds*60);i--;) {
        const {job}=duty.next({time:time+=dt})??{},device=job?.site==='device'?job:null
        const errand=belongings.step({time,need:deviceOf(device?.activity),at:{x:0,z:0},there,still:true,clear:!held?.action,free:!job})
        there=errand?.target??null
        if(errand?.at!=null&&errand!==doing)did.push([errand.kind,errand.item,errand.place].filter(Boolean).join(' '))
        doing=errand?.at!=null?errand:null
        held=step(device&&!there?{name:'device',job}:null,{errand:doing})
        for(const phase of ['ready','complete'])if(held?.[phase])duty.tell(phase)
      }
    },
  }
}

test('举稳了才算拿好，读完或递完才算做完，看视频一直捧着',()=>{
  const {play}=standing()
  const raise=play(doing('message'),1)
  assert.equal(raise[0].look,0)
  for(let i=1;i<raise.length;i++)assert.ok(raise[i].look>=raise[i-1].look&&raise[i].look-raise[i-1].look<.06)
  assert.equal(raise.at(-1).look,1)
  assert.equal(raise.find(s=>s.ready).look,1)
  assert.ok(raise.every(s=>!s.complete))
  assert.ok(play(doing('message'),2.1).at(-1).complete)
  const {play:watch}=standing()
  assert.ok(watch(doing('view'),60).every(s=>!s.complete))
})
test('同一件东西换着用时不放下重拿，从眼下的姿势接过去',()=>{
  const {play}=standing()
  play(doing('message'),3.2)
  const [first,...next]=play(doing('write'),.6)
  assert.equal(first.look,1)
  assert.ok(next.every(s=>s.look===1&&s.item==='phone'))
  assert.equal(first.action.activity,'write')
  assert.equal(first.action.previous.activity,'message')
  assert.ok(first.action.t<=dt,'新动作从头开始')
  assert.equal(next.at(-1).action.previous,null)
})
test('回完信接着给你看视频：手机揣回小兜，走去拿起平板，再举起来递完',()=>{
  const {told,did,things,hear,run}=errands({reply:1,share:2})
  hear({chat:{id:1,stage:'written'}})
  run(3.4)
  assert.deepEqual([did,told],[['draw phone'],['reply ready','reply complete']])
  hear({shareId:3})
  run(4)
  assert.deepEqual(did.slice(1),['stow phone','take tablet desk'])
  assert.deepEqual(things,{tablet:'hand',phone:'pocket'})
  assert.deepEqual(told.slice(2),[],'收手机、拿平板的时候都不算递过')
  run(1)
  assert.deepEqual(told.slice(2),['share ready'],'还在给你看')
  run(1.5)
  assert.deepEqual(told.slice(2),['share ready','share complete'])
})
test('刚回完信就来了译稿，收着手机去画桌，不算已经接过原稿',()=>{
  const {told,hear,run}=errands({reply:1})
  hear({chat:{id:1,stage:'written'}})
  run(3.4)
  hear({jobId:7})
  run(1)
  assert.deepEqual(told,['reply ready','reply complete'])
})
test('活动结束、改去别处或正要离开时放低，东西还在她手里，等她去放',()=>{
  for(const leave of [null,{name:'bed'},{...doing('view'),until:9}]) {
    const {play}=standing()
    play(doing('view'),1)
    const lower=play(leave,1),end=lower.findIndex(s=>!s.action)
    assert.ok(end>30&&end<45)
    for(let i=1;i<lower.length;i++)assert.ok(lower[i].look<=lower[i-1].look)
    assert.ok(lower.every(s=>s.item==='tablet'&&!s.ready))
    assert.equal(lower.at(-1).clasp,1,'放低以后抱在怀里')
  }
})
test('去飘窗或床上看视频，路上抱着平板，坐好躺好才举起来，要起身就先抱回怀里',()=>{
  const {play}=standing(),seat={...doing('view'),name:'window'}
  assert.ok(play(seat,1,false).every(s=>s.item==='tablet'&&!s.look))
  assert.ok(play(seat,1,true).at(-1).ready)
  const up=play(seat,1,false).at(-1)
  assert.deepEqual([up.item,up.look,up.clasp],['tablet',0,1])
})
test('举到一半不看了，或放到一半又要看，手先慢下来再折回',()=>{
  const watch=doing('view')
  for(const swap of [[[watch,.26],[null,.5]],[[watch,1],[null,.3],[watch,.6]]]) {
    const {play}=standing()
    const looks=swap.flatMap(([gesture,seconds])=>play(gesture,seconds)).map(s=>s.look)
    const speeds=looks.slice(1).map((w,i)=>w-looks[i])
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
