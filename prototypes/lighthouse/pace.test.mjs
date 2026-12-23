// 每秒画几帧：屏幕刷新有早有晚时一帧不漏，高刷屏上不多画。
import test from 'node:test'
import assert from 'node:assert/strict'
import {due} from './pace.mjs'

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
