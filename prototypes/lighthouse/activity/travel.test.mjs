// 测试远处和近处的同一只小鲸，纯数学坐标，不发起真实点击。
import test from 'node:test'
import assert from 'node:assert/strict'
import {layout} from '../layout.mjs'
import {travelMood} from './travel.mjs'
test('远处见到小鲸才主动跑近，起床、灯光和画桌按原心情',()=>{
 const p=layout.spots.plush
 assert.equal(travelMood('plush',layout.start,p),'run')
 assert.equal(travelMood('plush',layout.spots.window,p),'run')
 assert.equal(travelMood('plush',{x:.3,z:1.5},p),'curious')
 assert.equal(travelMood('plush',p,p),'curious')
 for(const name of ['bed','desk','gaze','window'])assert.equal(travelMood(name,p,layout.spots[name]),undefined)
 assert.equal(travelMood(null,p,null),undefined)
})
