// 拿起、放下、掏出来、揣回去的时间表。只看先后和快慢，不载入模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const {lasts,beatAt}=await import('./handling.mjs')
const kinds=['take','put','draw','stow'],hz=60
const film=kind=>Array.from({length:Math.ceil(lasts(kind)*hz)+1},(_,i)=>beatAt(kind,Math.min(i/hz,lasts(kind))))

test('每段首尾都接得上：没弯腰、没低头，手要么空着垂在身侧，要么已经拿稳',()=>{
  for(const kind of kinds) {
    const all=film(kind),first=all[0],last=all.at(-1),taking=kind==='take'||kind==='draw'
    for(const [beat,held] of [[first,!taking],[last,taking]]) {
      assert.deepEqual([beat.bow,beat.look],[0,0],kind+' 首尾要站直抬头')
      assert.equal(beat.reach,held?1:0,kind+' 手在不在身侧')
    }
    assert.equal((taking?last:first).grip,1,kind+' 拿在手里时手指是合上的')
  }
  assert.deepEqual([beatAt('take',0).there,film('take').at(-1).there],[1,0])
  assert.deepEqual([beatAt('put',0).there,film('put').at(-1).there],[0,1])
  // 掏完和揣之前手机都在眼前，握法是平时那样。
  for(const beat of [film('draw').at(-1),beatAt('stow',0)])assert.deepEqual([beat.deep,beat.mouth,beat.turn],[0,0,0])
})
test('手指捏住了东西才离开原处，东西放稳了手指才松开',()=>{
  for(const beat of [...film('take'),...film('put')])if(beat.there<1)assert.equal(beat.grip,1)
  for(const beat of [...film('take'),...film('put')])if(beat.grip>0&&beat.grip<1)assert.ok(beat.reach>.95,'手到了才合拢')
  for(const beat of [...film('draw'),...film('stow')]) {
    if(beat.deep<.99)assert.equal(beat.grip,1,'手机露出小兜时要捏着')
    if(beat.deep>.2)assert.ok(beat.mouth>.95,'手还没到兜口，手机不能先进去 '+beat.mouth.toFixed(2))
    if(beat.deep>.2)assert.ok(beat.turn>.95,'贴平了才滑得进去 '+beat.turn.toFixed(2))
  }
  // 兜口先撑开，手指才伸得进去，全退出来了才合上。
  for(const beat of [...film('draw'),...film('stow')]) {
    if(beat.dip>0&&beat.dip<1)assert.ok(beat.reach>.8,'手到了兜口才往里伸 '+beat.reach.toFixed(2))
    if(beat.dip>.3&&beat.deep>.2)assert.ok(beat.open>.8,'兜口还没撑开 '+beat.open.toFixed(2))
  }
})
test('每一拍都是连着的，没有哪一格突然跳过去',()=>{
  for(const kind of kinds) {
    const all=film(kind)
    for(const [i,beat] of all.entries())if(i)for(const k in beat)
      assert.ok(Math.abs(beat[k]-all[i-1][k])<.22,kind+' '+k+' 第 '+i+' 格变得太急')
    for(const beat of all)for(const k in beat)assert.ok(beat[k]>=0&&beat[k]<=1,kind+' '+k)
  }
})
