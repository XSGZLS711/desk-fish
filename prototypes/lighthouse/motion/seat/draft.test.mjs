// 写译稿的先后和笔尖走过的路。只推演时钟和坐标，不载入模型，不读真的译稿。
import test from 'node:test'
import assert from 'node:assert/strict'
import '../alias.mjs'
const {writer,tipAt}=await import('./draft.mjs')
const dt=1/60,idle={age:0,ink:0}
const job=(activity,id=4)=>({activity,id})

function sitting(star=idle) {
  const pen=writer(),frames=[]
  let time=0
  const go=(want,done,limit=70)=>{
    for(let i=0;i<limit*60;i++) {
      time+=dt
      const state=pen.step(dt,want,star)
      frames.push({time,...state,tip:tipAt(state.page)})
      if(done(state,frames.length))return frames.at(-1)
    }
    assert.fail('等了 '+limit+' 秒也没有等到')
  }
  const wait=(seconds,want)=>{const end=time+seconds;return go(want,()=>time>=end-1e-9,seconds+1)}
  return {go,wait,frames}
}

test('接稿到纸前才算接好，写完头一行才算在写，一页写满换页接着写',()=>{
  const {go,wait,frames}=sitting()
  const seated=go(job('receive'),s=>s.complete)
  assert.ok(seated.time>2&&seated.time<3.5&&!seated.ready)
  assert.equal(seated.page.row,0)
  const first=go(job('translate'),s=>s.ready)
  assert.ok(first.page.u>=.999,'先把第一行写到头')
  wait(56,job('translate'))
  assert.equal(frames.at(-1).pages,2)
  const kinds=[]
  for(const {page,pages} of frames)if(kinds.at(-1)!==page.kind+page.row+'/'+pages)kinds.push(page.kind+page.row+'/'+pages)
  assert.deepEqual(kinds.slice(0,15),['write0/0','back0/0','write1/0','check1/0','back1/0','write2/0','think2/0','back2/0',
    'write3/0','check3/0','back3/0','write4/0','back4/0','write5/0','turn5/0'])
  assert.equal(kinds[15],'write0/1')
  assert.ok(frames.every(s=>!s.offer&&!s.hold.left&&!s.hold.right),'还没译完，手不去举稿子')
})

test('笔尖不穿过纸面，抬笔和回行都是连着走的，写字时贴着纸',()=>{
  const {go,wait,frames}=sitting()
  go(job('receive'),s=>s.complete)
  wait(30,job('translate'))
  const pen=frames.filter(s=>s.age>=2.68-1e-6)
  assert.ok(pen.length>1700)
  const paper=.4098
  for(const [i,{tip,page,time}] of pen.entries()) {
    assert.ok(tip.y>paper,'笔尖不能扎进纸里')
    if(page.kind==='write')assert.ok(tip.y<paper+.0025,'写字时笔尖离纸不到两毫米半')
    if(!i)continue
    // 一行约十五厘米，半秒回到行首，每帧最多走几毫米。跳一下就会超过。
    assert.ok(tip.distanceTo(pen[i-1].tip)<.0075,time.toFixed(2)+' 秒跳了一下')
    if(i>1)assert.ok(tip.clone().addScaledVector(pen[i-1].tip,-2).add(pen[i-2].tip).length()<.0035,time.toFixed(2)+' 秒突然变向')
  }
  const raised=pen.filter(s=>s.page.check===1||s.page.think===1)
  assert.ok(raised.length&&raised.every(s=>s.tip.y>paper+.008),'抬头看原稿和想词时笔是提着的')
})

test('译好时先写完这一行，再把稿子转过来举给你看，放下以后才收工，不再演第二遍',()=>{
  const {go,wait,frames}=sitting()
  wait(8,job('translate'))
  const {row,u}=frames.at(-1).page
  assert.ok(u<.9)
  const shown=go(job('deliver'),s=>s.complete)
  const start=frames.findIndex(s=>s.offer>0)
  assert.equal(frames[start-1].page.row,row)
  assert.ok(frames[start-1].page.u>=.93,'手上这一行写到头')
  assert.ok(shown.offer>=5&&shown.offer<5.1)
  assert.ok(frames.slice(start).some(s=>s.hold.up===1&&s.hold.left===1&&s.hold.right===1),'双手举着')
  for(const key of ['left','right','up','held'])for(let i=start+1;i<frames.length;i++) {
    assert.ok(Math.abs(frames[i].hold[key]-frames[i-1].hold[key])<.12,key+' 不能一下子变')
  }
  const rest=go(job('deliver'),s=>!s.busy)
  assert.ok(!rest.complete&&rest.age===0)
  assert.equal(rest.pages,1)
  wait(20,job('deliver'))
  assert.ok(frames.slice(-1100).every(s=>!s.busy&&!s.complete),'同一份稿子只递一次')
  assert.equal(frames.filter((s,i)=>s.complete&&!frames[i-1].complete).length,1)
})

test('取消时停在这个词的末尾放下笔，不举稿子，也不算递过',()=>{
  const {go,wait,frames}=sitting()
  wait(8,job('translate'))
  const {u}=frames.at(-1).page
  const rest=go(null,s=>!s.busy)
  assert.ok(rest.page.u>=u&&rest.page.u<=u+.22)
  assert.ok(frames.every(s=>!s.complete&&!s.offer))
  // 还没拿起笔就取消，原路放回去。
  const early=sitting()
  early.wait(1.4,job('translate'))
  const age=early.frames.at(-1).age
  early.go(null,s=>!s.busy)
  assert.ok(early.frames.every(s=>s.age<=age+dt))
  assert.ok(early.frames.every(s=>!s.ready))
})

test('写到一半换了新稿，换一页重新写，旧稿写过的不算新稿的',()=>{
  const {go,wait,frames}=sitting()
  wait(12,job('translate'))
  const turned=go(job('receive',5),s=>s.turn>0)
  assert.ok(!turned.ready&&!turned.complete)
  const fresh=go(job('receive',5),s=>s.complete)
  assert.deepEqual([fresh.pages,fresh.page.row,fresh.ready],[1,0,false])
  const first=go(job('translate',5),s=>s.ready)
  assert.equal(first.page.row,0)
  assert.ok(frames.every(s=>!s.offer))
})

test('正举着上一份时来了新稿，先把这份放好，再接下一份',()=>{
  const {go,wait,frames}=sitting()
  wait(8,job('translate'))
  go(job('deliver'),s=>s.offer>3)
  const start=frames.length
  const next=go(job('receive',5),s=>s.complete)
  const after=frames.slice(start)
  assert.ok(after.every(s=>s.busy||s.age===0))
  assert.ok(after.some(s=>s.offer>7.2),'举着的那份没有半路扔下')
  assert.equal(next.pages,1)
  assert.equal(next.page.row,0)
})

test('画星星时来了译稿，从笔停下的地方接过去，不回笔座重取',()=>{
  const drawing=sitting({age:4,ink:.5})
  const first=drawing.wait(dt,job('translate'))
  assert.ok(first.age>=2.6)
  assert.equal(first.ink,.5,'画到一半的星星留在原处')
  assert.ok(first.mix<.01)
  const down=drawing.go(job('translate'),s=>s.mix===1)
  assert.ok(down.time<1)
  for(let i=1;i<drawing.frames.length;i++)assert.ok(drawing.frames[i].mix-drawing.frames[i-1].mix<.04)
})
