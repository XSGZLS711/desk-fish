// 受控演出时钟，验证天气、手动接管、保持与播放开关，避免把睡着的人自动叫醒。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {routine,keys,manualSite,labels} from './activity/routine.mjs'
test('日常不会中断已选活动或点灯等待，退出后先停一停',()=>{
  const life=routine()
  for(let t=0;t<=650;t+=.5)assert.equal(life.next(t,'night',true),undefined)
  assert.equal(life.next(651,'night',false),undefined)
  assert.equal(life.next(654,'night',false),'orb')
  life.renew(660)
  assert.equal(life.next(678,'sunset',false),undefined)
  assert.ok(life.next(697,'sunset',false))
})
test('关掉自主活动能长期停留，打开后可立即试一轮，雨天先读书',()=>{
  const life=routine()
  assert.equal(life.toggle(0),false)
  assert.equal(life.next(600,'sunset',false),undefined)
  assert.equal(life.toggle(602),true)
  assert.equal(life.next(602,'rain',false),undefined)
  assert.equal(life.next(605,'rain',false),'window')
  assert.equal(life.next(605.1,'rain',false),undefined)
})
test('四个直接活动和四件陈设可键盘点选，手动读书与睡觉保留',()=>{
  assert.deepEqual(Object.values(keys),['window','plush','desk','bed','starLight','orb','artwork','bedLight'])
  assert.deepEqual(Object.values(keys).filter(manualSite),['window','bed'])
  for(const item of Object.values(keys))assert.ok(labels[item]?.length)
})
