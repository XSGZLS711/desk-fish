// 真实活动、她自己的安排和你的点选谁先谁后。只推演出时钟，不载入模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import {createDuty,siteOf,deviceOf,pressing,gaitOf} from './duty.mjs'
const urgent=['receive','translate','deliver','message','write','waitReply','reply','share']
const relaxed=['browse','view','subtitles','comments','draft','comment']
test('译稿在画桌做，来信拿手机，看视频和分享捧平板，睡觉上床，空闲哪儿也不去',()=>{
  for(const name of ['receive','translate','deliver'])assert.equal(siteOf(name),'desk')
  for(const name of ['message','write','waitReply','reply'])assert.deepEqual([siteOf(name),deviceOf(name)],['device','phone'])
  for(const name of [...relaxed,'share'])assert.deepEqual([siteOf(name),deviceOf(name)],['device','tablet'])
  assert.equal(siteOf('sleep'),'bed')
  assert.equal(siteOf('idle'),null)
  assert.deepEqual([gaitOf('receive'),gaitOf('message'),gaitOf('view'),gaitOf('sleep')],['hurry','hurry','curious','sleepy'])
})
test('译稿、来信和分享马上接手，看视频和睡觉等她办完你点的事、再站稳六秒',()=>{
  for(const [i,activity] of urgent.entries()){
    const duty=createDuty()
    duty.perform({activity,id:i})
    assert.equal(duty.next({time:0,busy:true}).job.activity,activity)
    assert.ok(pressing(activity)&&duty.busy,activity)
  }
  for(const activity of [...relaxed,'sleep']){
    const duty=createDuty()
    duty.perform({activity,id:1})
    for(const time of [0,1,2,3])assert.equal(duty.next({time,busy:true}),null)
    assert.equal(duty.next({time:8.9}),null)
    assert.equal(duty.next({time:9.1}).job.activity,activity)
    assert.equal(duty.busy,false,'这时你点别处，她会让开')
  }
  const own=createDuty()
  own.perform({activity:'view',id:1})
  assert.ok(own.next({time:0,busy:true,own:true}).job,'她自己安排的活动可以马上放下')
})
test('你点了别处，看视频让开，等你的事办完再接着看',()=>{
  const duty=createDuty()
  duty.perform({activity:'view',id:1})
  duty.next({time:0})
  duty.yield(4)
  assert.equal(duty.job,null)
  assert.equal(duty.next({time:9,busy:true}),null)
  assert.equal(duty.next({time:14.9}),null)
  assert.equal(duty.next({time:15.1}).job.site,'device')
})
test('同一份译稿从接到递是一件事，换一份才重新接，手机和平板之间直接换',()=>{
  const duty=createDuty()
  duty.perform({activity:'receive',id:4})
  const {job}=duty.next({time:0})
  for(const activity of ['translate','deliver']){
    duty.perform({activity,id:4})
    assert.equal(duty.next({time:1}).job,job)
    assert.equal(job.activity,activity)
  }
  duty.perform({activity:'receive',id:5})
  const next=duty.next({time:2}).job
  assert.notEqual(next,job)
  assert.equal(next.id,5)
  duty.perform({activity:'message',id:6})
  const phone=duty.next({time:3,busy:true}).job
  duty.perform({activity:'browse',id:7})
  assert.equal(duty.next({time:4,busy:true}).job,phone,'站在原地换一件东西，不用重新走过来')
  duty.perform({activity:'idle',id:8})
  assert.deepEqual(duty.next({time:5}),{leave:phone})
  assert.equal(duty.next({time:5.1}),null)
})
test('作息说在睡就去睡，手上有真事时先做事，叫醒后至少陪你三十秒',()=>{
  const duty=createDuty()
  assert.equal(duty.next({time:0,asleep:false}),null)
  const bed=duty.next({time:1,asleep:true}).job
  assert.equal(bed.site,'bed')
  duty.rouse(5)
  assert.deepEqual(duty.next({time:5,asleep:true}),{leave:bed})
  assert.equal(duty.next({time:34.9,asleep:true}),null)
  duty.perform({activity:'translate',id:3})
  assert.equal(duty.next({time:20,asleep:true}).job.site,'desk','醒着时来了译稿照接')
  duty.perform({activity:'idle',id:4})
  assert.ok(duty.next({time:30,asleep:true}).leave)
  assert.equal(duty.next({time:36,asleep:true}).job.site,'bed')
  // 桥说在睡、作息说醒着，以作息为准。没有作息时才看活动。
  const nap=createDuty()
  nap.perform({activity:'sleep',id:1})
  assert.equal(nap.next({time:0,asleep:false}),null)
  assert.equal(nap.next({time:1,asleep:null}).job.site,'bed')
})
test('坐着、躺着看视频时，两段之间空一会儿不起身，空久了才走，来了别的事照样马上接',()=>{
  const seated=()=>{
    const told=[],duty=createDuty(event=>told.push(event))
    duty.perform({activity:'view',id:1})
    const {job}=duty.next({time:0,cosy:true})
    duty.perform({activity:'idle',id:2})
    return {told,duty,job}
  }
  const {told,duty,job}=seated()
  for(const time of [1,8,20]) {
    assert.equal(duty.next({time,cosy:true}).job,job)
    assert.equal(job.activity,'view','手里还是刚才那段')
    duty.tell('ready')
  }
  assert.deepEqual(told,[],'空着的时候不替下一段报进度')
  duty.perform({activity:'browse',id:3})
  assert.equal(duty.next({time:21,cosy:true}).job,job,'接着看，不用重新坐过来')
  duty.perform({activity:'idle',id:4})
  assert.equal(duty.next({time:40,cosy:true}).job,job,'从刚才那段看完重新数')
  assert.deepEqual(duty.next({time:60,cosy:true}),{leave:job})
  assert.equal(duty.next({time:60.1,cosy:true}),null)
  const standing=seated()
  assert.deepEqual(standing.duty.next({time:1}),{leave:standing.job},'站着看的照旧放下')
  for(const [activity,site] of [['message','device'],['translate','desk']]) {
    const {duty}=seated()
    duty.perform({activity,id:9})
    assert.deepEqual([duty.next({time:1,cosy:true}).job.activity,duty.job.site],[activity,site])
  }
  const sleepy=seated()
  assert.equal(sleepy.duty.next({time:1,asleep:true,cosy:true}).job.site,'bed','困了就睡')
})
test('每一步只报一次，换了活动以后旧的那一步不再算数',()=>{
  const told=[]
  const duty=createDuty(event=>told.push(event))
  duty.tell('ready')
  assert.deepEqual(told,[])
  duty.perform({activity:'translate',id:4})
  duty.next({time:0})
  duty.tell('ready');duty.tell('ready')
  assert.deepEqual(told,[{activity:'translate',id:4,phase:'ready'}])
  duty.perform({activity:'deliver',id:4})
  duty.tell('complete')
  assert.equal(told.length,1,'刚说要递稿，这一帧画的还是写稿')
  duty.next({time:1})
  duty.tell('complete')
  assert.deepEqual(told.at(-1),{activity:'deliver',id:4,phase:'complete'})
  duty.perform({activity:'idle',id:5})
  duty.tell('complete')
  assert.equal(told.length,2)
})
test('回报时马上收到下一件事，也从下一帧起才接手',()=>{
  let duty
  const told=[]
  duty=createDuty(event=>{told.push(event.activity);if(event.activity==='receive')duty.perform({activity:'translate',id:event.id})})
  duty.perform({activity:'receive',id:1})
  duty.next({time:0})
  duty.tell('ready');duty.tell('complete')
  assert.deepEqual(told,['receive'],'接稿的下一步不能顺手记到译稿头上')
  duty.next({time:.02})
  duty.tell('ready')
  assert.deepEqual(told,['receive','translate'])
})
