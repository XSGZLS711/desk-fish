// 摸小鲸、举稿子、翻绘本时手腕弯到哪里。用真实骨架和道具从头演一遍，逐格量。
// 手腕往拇指那边只能歪一点，往小指那边稍多些，朝手背仰、朝掌心弯都有限。过了头，看着就像手折了。
import assert from 'node:assert/strict'
import test from 'node:test'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {wrist}=await import('@desk/test/arms.mjs')
const hz=60
async function enter(part,start) {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),scene=new T.Scene()
  const parts={[part]:(await glb(new URL('../studio/models/'+part+'.glb',import.meta.url))).scene}
  scene.add(parts[part])
  scene.updateMatrixWorld(true)
  const actor=createMotion({scene,model,parts,layout:{...layout,start},floorY,planWalk,painting:part==='desk'})
  const bone=name=>actor.root.getObjectByName(name)
  let frame=0,state
  return {time:()=>frame/hz,get state(){return state},
    wrists:()=>['L','R'].map(side=>wrist(bone,side)),
    // gesture 是这一格的命令，visit 看摆好的每一格，返回真就停。
    run(until,gesture,visit) {
      while(frame<until*hz) {
        const time=++frame/hz
        state=actor.update({time,gesture:gesture(time)})
        scene.updateMatrixWorld(true)
        if(visit?.(time))return true
      }
    },
  }
}
// 记下两个方向各自的最大最小，顺便记住是哪一刻。
function range() {
  const all={bend:[Infinity,-Infinity],lean:[Infinity,-Infinity]}
  return {all,add(one){for(const k of ['bend','lean'])all[k]=[Math.min(all[k][0],one[k]),Math.max(all[k][1],one[k])]},
    text:()=>['bend','lean'].map(k=>(k==='bend'?'弯 ':'歪 ')+all[k].map(x=>x.toFixed(0)).join('…')).join(' ')}
}
test('摸小鲸时右手腕顺着小臂，不往拇指那边歪',async()=>{
  const her=await enter('plush',layout.spots.plush),seen=range()
  her.run(4.2,()=>({name:'plush',at:0,hold:true}),t=>{if(t>1.4)seen.add(her.wrists()[1])})
  console.log('摸小鲸 右腕',seen.text())
  const {bend,lean}=seen.all
  assert.ok(lean[1]<20&&lean[0]>-30)
  assert.ok(bend[0]>-50&&bend[1]<45)
})
test('举稿子给人看时两只手腕是直的，拖过来和放回去的路上也不折',async()=>{
  const her=await enter('desk',layout.spots.desk)
  let job={id:1,activity:'translate'}
  const gesture=()=>({name:'desk',at:0,hold:true,job})
  assert.ok(her.run(40,gesture,()=>her.state.told?.ready),'没有写起来')
  job={id:1,activity:'deliver'}
  const held=range(),moving=range()
  her.run(her.time()+25,gesture,()=>{
    const offer=her.state.told?.offer??0
    if(offer<2.3||offer>6.2)return offer>6.2
    for(const one of her.wrists())(offer>3.4&&offer<5?held:moving).add(one)
  })
  console.log('举稿子 举着时',held.text(),'路上',moving.text())
  assert.ok(Math.max(...held.all.bend.map(Math.abs))<25&&Math.max(...held.all.lean.map(Math.abs))<20)
  assert.ok(Math.max(...moving.all.bend.map(Math.abs))<62&&Math.max(...moving.all.lean.map(Math.abs))<42)
})
test('翻绘本时右手腕松松地弯着，不往小指那边折',async()=>{
  const her=await enter('bay',layout.spots.window),seen=range()
  her.run(19.7,()=>({name:'window',variant:'rain',at:0,hold:true}),t=>{if(t>17.6&&t<19.4)seen.add(her.wrists()[1])})
  console.log('翻绘本 右腕',seen.text())
  const {bend,lean}=seen.all
  assert.ok(bend[0]>0&&bend[1]<48)
  assert.ok(lean[0]>-34&&lean[1]<15)
})
