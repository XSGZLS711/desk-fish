// 用可控时间核对手动点亮、等待、离开、快速连点和重放，完全脱离窗口与网络。
import test from 'node:test'
import assert from 'node:assert/strict'
import {createLantern} from './lantern-state.mjs'
test('点灯两颗亮，连点不会越过等待，抬头时第三颗才渐亮',()=>{
  const log=[]
  const s=createLantern((p,on)=>log.push([p,on]))
  assert.equal(s.handle('story',0),'lamp')
  assert.equal(s.visible,2)
  assert.equal(s.handle('story',.16),undefined)
  assert.equal(s.handle('lamp',1),'show')
  assert.equal(s.handle('star',1.6),'join')
  assert.equal(s.handle('star',2.1,true),undefined)
  assert.equal(s.visible,2)
  s.update(10,true,1.52)
  assert.equal(s.visible,2)
  assert.equal(s.update(10.15,true,1.67),'glow')
  assert.equal(s.visible,3)
  assert.equal(s.handle('story',11,true),undefined)
  assert.deepEqual(log,[[2,false],[3,false],[3,true]])
  assert.equal(s.handle('story',17),'lamp')
  assert.equal(s.visible,2)
})
test('途中改道会收光，不再偷偷点亮',()=>{
  for(const time of [.001,.9,1.2,15]){
    const s=createLantern(()=>{})
    s.handle('lamp',0)
    if(time>.6) s.handle('star',.5)
    s.handle('leave',time)
    assert.equal(s.update(time+40,true,11),undefined)
    assert.equal(s.visible,0)
  }
})
test('站定以后才开始等，五秒给提示，十一秒半只补一次',()=>{
  const s=createLantern(()=>{})
  s.handle('lamp',1)
  assert.equal(s.update(32,false),undefined)
  assert.equal(s.update(33,true),undefined)
  assert.equal(s.update(38,true),'hint')
  assert.equal(s.update(40,true),undefined)
  assert.equal(s.update(44.56,true),'join')
  assert.equal(s.update(44.9,true),undefined)
  assert.equal(s.visible,2)
  assert.equal(s.update(54,true,3),'glow')
  assert.equal(s.visible,3)
})
