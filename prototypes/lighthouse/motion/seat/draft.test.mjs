// 写译稿的先后、笔尖走过的路，和桌上几张纸各在哪。只推演时钟和坐标，不载入模型，不读真的译稿。
import test from 'node:test'
import assert from 'node:assert/strict'
import '../alias.mjs'
// 信头和字画在画布上。这里只量位置，画笔落空即可。
const brush=new Proxy({},{get:()=>()=>{},set:()=>true})
globalThis.document={createElement:()=>({getContext:()=>brush})}
const T=await import('three')
const {writer,tipAt,markAt,onDesk,manuscript}=await import('./draft.mjs')
const {papers,finished}=await import('../../art/workbench/papers.mjs')
const dt=1/60,idle={age:0,ink:0}
const job=(activity,id=4)=>({activity,id})

function sitting(star=idle,desk) {
  const pen=writer(desk),frames=[]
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

test('写到一半离开，那一页留在本子上。还是同一份就接着写，换了一份先翻过去，写好的一张不少',()=>{
  const desk=onDesk(),first=sitting(idle,desk)
  first.wait(9,job('translate'))
  const left=first.go(null,s=>!s.busy).page
  assert.deepEqual([desk.pages,desk.page.id,left.row],[0,4,1])
  // 起身、坐回来，是同一份。
  const again=sitting(idle,desk),sat=again.wait(dt,job('translate')).page
  assert.deepEqual([sat.row,sat.u],[left.row,left.u],'本子上还是走的时候那些字')
  again.go(job('translate'),s=>s.page.row===3)
  assert.ok(again.frames.every(s=>!s.turn&&!s.pages),'没写完的不翻页')
  again.go(null,s=>!s.busy)
  // 再坐回来，换了一份。
  const other=sitting(idle,desk),turned=other.go(job('translate',5),s=>s.turn>0)
  assert.deepEqual([turned.pages,turned.page.row,turned.ready],[0,3,false])
  const fresh=other.go(job('translate',5),s=>s.page.kind==='write')
  assert.deepEqual([fresh.pages,fresh.page.row],[1,0])
  other.go(job('deliver',5),s=>!s.busy&&s.pages===2)
  assert.equal(desk.page,null,'交出去的那页收走了，本子上是空白的一页')
  // 看原稿、想词的半路停下，下回直接换行，不倒回去重看一遍。
  const pause=onDesk(),looking=sitting(idle,pause)
  looking.go(job('translate'),s=>s.page.check>.5)
  looking.go(null,s=>!s.busy)
  assert.equal(sitting(idle,pause).go(job('translate'),s=>s.age>=2.68-1e-6).page.kind,'back')
})

test('闲着时画的星星在段末空出来的地方，上下几行字都碰不到它',()=>{
  const star=Array.from({length:121},(_,i)=>markAt(i/120))
  assert.ok(star[0].distanceTo(star.at(-1))<1e-6,'首尾接上')
  const {go,frames}=sitting()
  go(job('translate'),s=>s.turn>0,40)
  const ink=frames.filter(s=>s.page.kind==='write'&&s.mix===1)
  const near=ink.reduce((best,{tip})=>star.reduce((best,p)=>Math.min(best,Math.hypot(p.x-tip.x,p.z-tip.z)),best),1)
  assert.ok(near>.0022,'离最近的字 '+(near*1000).toFixed(1)+' 毫米，笔画有一毫米半宽')
})

// 桌面上一张纸的四个角。
const corners=({x,z,yaw,w=papers.pad.w,d=papers.pad.d})=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
  [x+u*w/2*Math.cos(yaw)+v*d/2*Math.sin(yaw),z-u*w/2*Math.sin(yaw)+v*d/2*Math.cos(yaw)])
// 两张纸离多远，重叠时是负数。顺着各自的边把两张都投下来看。
function between(a,b) {
  const [p,q]=[a,b].map(corners)
  return Math.max(...[p,q].flatMap(shape=>[0,1].map(i=>{
    const x=shape[i+1][0]-shape[i][0],z=shape[i+1][1]-shape[i][1],l=Math.hypot(x,z)
    const [m,n]=[p,q].map(s=>s.map(c=>(c[0]*x+c[1]*z)/l))
    return Math.max(Math.min(...n)-Math.max(...m),Math.min(...m)-Math.max(...n))
  })))
}
test('画、本子、原稿和写好的一摞各有各的地方，不叠在一起',()=>{
  const all={...papers,finished},names=Object.keys(all)
  for(const [i,a] of names.entries())for(const b of names.slice(i+1)) {
    assert.ok(between(all[a],all[b])>-.0005,a+' 和 '+b+' 叠了 '+(-1000*between(all[a],all[b])).toFixed(1)+' 毫米')
  }
})

test('写好的一页从本子上起，落到那一摞上。哪一张纸、哪一个字都不凭空出来，也不凭空不见',()=>{
  const desk=onDesk(),table=new T.Group(),letter=manuscript(table),{go,wait,frames}=sitting({age:2.68,ink:1},desk)
  const find=name=>{const found=[];table.traverse(o=>{if(o.name===name)found.push(o)});return found}
  const always=find('译稿和原稿')[0].children.filter(o=>o.geometry.type==='BoxGeometry')
  const leaves=find('写好的一页'),[heap]=find('写好的一摞'),[star]=find('稿纸上的星'),[text]=find('译稿上的字')
  assert.deepEqual([always.length,leaves.length],[3,2],'本子一本，原稿两张')
  const from=[papers.pad.x,.4102,papers.pad.z],flat=o=>o.position.toArray()
  const apart=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
  let before=leaves.map(()=>null),written=0,drawn=0
  const check=state=>{
    letter.update(state,Math.max(desk.star,state.ink))
    assert.ok([...always,...leaves,heap].every(o=>!o.material.transparent&&o.material.opacity===1),'纸不变淡')
    assert.ok(always.every(o=>o.visible))
    const now=leaves.map(o=>o.visible?flat(o):null),at=state.time.toFixed(2)+' 秒 '
    for(const [i,p] of now.entries()) {
      const was=before[i],other=now[1-i]
      if(p&&was)assert.ok(apart(p,was)<.02,at+'这一页跳了 '+(1000*apart(p,was)).toFixed(0)+' 毫米')
      if(p&&!was)assert.ok(apart(p,from)<.001,at+'新的一页要从本子上揭起来')
      if(!p&&was)assert.ok(other&&apart([other[0],other[2]],[was[0],was[2]])<.001&&other[1]>was[1]-1e-6,at+'只有被上面那张盖住才看不见')
    }
    // 字和星星只在那一页离开本子时一起走。
    const leaving=now.some((p,i)=>p&&!before[i]),{count}=text.geometry.drawRange,mark=star.geometry.drawRange.count
    if(!leaving)assert.ok(count>=written&&mark>=drawn,at+'字和星星不能自己没了')
    if(leaving)assert.deepEqual([count,mark],[0,0],'揭走的那一页带着字和星星')
    before=now;written=count;drawn=mark
  }
  const watch=(want,done,limit)=>{const start=frames.length;const end=go(want,done,limit);frames.slice(start).forEach(check);return end}
  watch(job('translate'),s=>s.pages===3,120)
  watch(job('deliver'),s=>!s.busy,20)
  assert.deepEqual([desk.pages,before.filter(Boolean).length,heap.visible],[4,1,true])
  assert.ok(apart([before.find(Boolean)[0],before.find(Boolean)[2]],[finished.x,finished.z])<.001)
  // 又写了几行走开。没有译稿的钟了，桌上还是这些。画面收回再打开，也照这样摆出来。
  watch(job('translate',5),s=>s.page.row===2&&s.mix===1,30)
  watch(null,s=>!s.busy,20)
  const seen=()=>[...leaves,heap].map(o=>o.visible&&[...flat(o),o.scale.y])
  const last=seen()
  letter.update(undefined,0)
  assert.deepEqual(seen(),last)
  const other=new T.Group(),same=[]
  manuscript(other,desk)
  other.traverse(o=>{if(o.isMesh)same.push(o)})
  const again=name=>same.filter(o=>o.name===name)
  assert.deepEqual(again('译稿上的字')[0].geometry.drawRange.count,written)
  assert.deepEqual([...again('写好的一页'),...again('写好的一摞')].map(o=>o.visible&&[...flat(o),o.scale.y]),last)
})
