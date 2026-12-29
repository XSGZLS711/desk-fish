// 每秒画几帧：屏幕刷新有早有晚时一帧不漏，高刷屏上不多画。
import test from 'node:test'
import assert from 'node:assert/strict'
import {due,lively} from './pace.mjs'

// 按屏幕的刷新走十秒。Mac 上量到每次最多晚两毫秒，这里换几种先后都试一遍。
function fps(hz,lively,order){
  let last=0,drawn=0
  for(let i=1;i<=hz*10;i++){
    const now=i/hz+i*order%5*.0005
    if(due(now-last,lively)){last=now;drawn++}
  }
  return drawn/10
}
for(const hz of [60,120])test(`${hz} 赫兹的屏幕上，走动时每秒 60 帧，歇着时 30 帧`,()=>{
  for(const order of [0,1,2,3,4]){
    assert.equal(fps(hz,true,order),60)
    assert.equal(fps(hz,false,order),30)
  }
})

// 坐下、躺下时画满，起身时却只画一半，看着就一顿一顿的。
const still={moving:false,busy:false},sat={moving:false,busy:true}
const pace=(pose,rest={})=>lively({pose,errand:null,gesture:null,pressing:false,time:100,...rest})
test('坐下和起身一样画满 60 帧，闲站着才减半',()=>{
  assert.equal(pace({...still,moving:true}),true)
  assert.equal(pace(still,{errand:{}}),true)
  assert.equal(pace(sat,{gesture:{name:'window',at:98}}),true)
  assert.equal(pace({...sat,phase:'return',returning:true}),true)
  assert.equal(pace(still),false)
})
test('睡着、捧着平板看久了减半，翻身、收尾和赶着回话时照常',()=>{
  const job={activity:'sleep'},bed=(rest,pose={})=>pace({...sat,...pose},{gesture:{name:'bed',job,at:98,...rest?.gesture},...rest?.other})
  assert.equal(bed(),true)
  assert.equal(bed({gesture:{at:60}}),false)
  assert.equal(bed({gesture:{at:60}},{phase:'roll'}),true)
  assert.equal(bed({gesture:{at:60,until:99}}),true)
  assert.equal(bed({gesture:{at:60},other:{pressing:true}}),true)
  // 你点她坐下的不算她自己的事，坐多久都画满。
  assert.equal(pace(sat,{gesture:{name:'window',at:0}}),true)
})
