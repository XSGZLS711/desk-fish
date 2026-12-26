// 看明信片、拉床头灯、按星星灯什么时候做到哪一步，半路叫停时灯变不变、手怎么收回来。只算钟点和胳膊的位置，不读模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import '../alias.mjs'
const {mixed}=await import('./clock.mjs')
const {armOf,enact}=await import('./act.mjs')
const {acted,contact,landed,lasting,leaving,release}=await import('./spans.mjs')
const artwork=await import('./postcard.mjs'),bedLight=await import('./pull.mjs'),starLight=await import('./press.mjs')
const acts={artwork,bedLight,starLight},lamps=['bedLight','starLight'],hz=60
const call=(variant,until)=>({name:'notice',variant,at:10,...(until!==undefined&&{until:10+until})})
const near=(a,b,gap,said)=>assert.ok(Math.abs(a-b)<gap,said+' '+a.toFixed(3)+' '+b.toFixed(3))

test('照真人那一段从头走到尾，不倒退，快慢顺着变，最后慢慢站回平时的样子',()=>{
  for(const [name,{course,seconds}] of Object.entries(acts)){
    let last,speed
    for(let i=0;i<=seconds*hz;i++){
      const t=i/hz,{moments,up,left,way,hasty}=course(call(name),10+t),[[s,weight]]=moments
      assert.deepEqual([moments.length,weight,hasty],[1,1,0])
      assert.equal(up,left)
      if(t<seconds-.5)assert.equal(up,1,name+' '+t.toFixed(2)+' 秒，还没演完就松下来了')
      if(t>seconds*.2&&t<seconds*.85)assert.equal(way,1,name+' '+t.toFixed(2)+' 秒，让头发的那只手收早了')
      if(last!==undefined){
        const now=(s-last)*hz
        assert.ok(now>=-1e-9,name+' 倒着走了')
        if(speed!==undefined)near(now,speed,.12,name+' 忽快忽慢')
        speed=now
      }
      last=s
    }
    // 刚开始、刚演完都和平时站着一样，才接得上。
    for(const t of [0,seconds]){const {up,way}=course(call(name),10+t);near(t?up:0,0,1e-6,name+' 演完了还没放下');near(way,0,1e-6,name+' 让头发的手没收好')}
  }
})
test('灯等手真的拉到底、按到底才变，不是一伸手就变',()=>{
  for(const name of lamps){
    const {fires,seconds}=acts[name]
    assert.equal(contact(name),fires)
    assert.ok(fires>1.5&&fires<seconds-1.5,name+' 灯变的时刻 '+fires)
    // 用上力和灯变之间隔着手指往下走的那一小段。
    let grab=0
    while(!landed(call(name,grab)))grab+=.005
    assert.ok(fires-grab>.05&&fires-grab<.5,name+' 用上力以后 '+(fires-grab).toFixed(2)+' 秒灯才变')
    assert.ok(!landed(call(name,.4))&&!landed(call(name,grab-.02)),name+' 还没用力就叫走，灯不能变')
    assert.ok(landed(call(name,grab+.01))&&landed(call(name))&&landed(call(name,seconds)),name+' 已经用上力，灯照样变')
  }
})
test('随便哪一刻叫停都收得回来：两段叠着换，胳膊不会一下子跳过去',()=>{
  for(const [name,{course,seconds,leaving:rest}] of Object.entries(acts)){
    const side=name==='bedLight'?'L':'R',arm=g=>t=>{
      const {moments,left}=course(g,t)
      near(moments.reduce((sum,[,w])=>sum+w,0),1,1e-9,name+' 两段加起来不是一整份')
      return armOf(mixed(moments,s=>enact(name==='bedLight'?'cord':'card',s,{flip:name==='bedLight'})),side).at.multiplyScalar(left)
    }
    let fastest=0
    for(let i=1;i<seconds*hz;i++){const g=call(name),at=arm(g);fastest=Math.max(fastest,at(10+i/hz).distanceTo(at(10+(i-1)/hz)))}
    for(let until=.05;until<seconds;until+=.15){
      const g=call(name,until),over=rest(until),at=arm(g)
      near(leaving(g),over,1e-6,name+' 两处算的不一样')
      let worst=0
      for(let t=g.until-1/hz;t<g.until+over;t+=1/hz)worst=Math.max(worst,at(t+1/hz).distanceTo(at(t)))
      assert.ok(worst<Math.max(.13,2.2*fastest),name+' '+until.toFixed(2)+' 秒叫停，一格挪了 '+worst.toFixed(3)+'，平时最快 '+fastest.toFixed(3))
      const {up,left,way}=course(g,g.until+over)
      assert.deepEqual([up,left,way].map(v=>+v.toFixed(6)),[0,0,0],name+' '+until.toFixed(2)+' 秒叫停，没有放下来')
    }
  }
})
test('叫停以后不磨蹭；手里拿着明信片的，先放回匣子再走',()=>{
  for(const name of lamps)for(let until=.05;until<acts[name].seconds;until+=.05)assert.ok(acts[name].leaving(until)<2.1,name+' '+until.toFixed(2)+' 秒叫停，要等 '+acts[name].leaving(until).toFixed(2)+' 秒')
  const {course,seconds}=artwork,holding=s=>s>=2.5&&s<10.42
  for(let until=.05;until<seconds;until+=.1){
    const g=call('artwork',until),over=artwork.leaving(until),had=course(g,g.until).moments.some(([s])=>holding(s))
    assert.ok(over<(had?4.8:2.1),until.toFixed(2)+' 秒叫停，要等 '+over.toFixed(2)+' 秒')
    if(!had)continue
    // 胳膊开始放下时，手已经是空的。
    for(let t=0;t<over;t+=.02){const {moments,left}=course(g,g.until+t);if(left<1)assert.ok(!moments.some(([s])=>holding(s)),until.toFixed(2)+' 秒叫停，手里还有东西就放下了')}
  }
})
test('别的动作还是原来那么长',()=>{
  assert.equal(acted({name:'notice',variant:'orb'}),false)
  assert.equal(lasting({name:'notice',variant:'orb'},4.4),4.4)
  assert.equal(leaving({name:'plush',until:3,at:0}),release)
  assert.equal(landed({name:'notice',variant:'orb',at:0,until:.4}),false)
  assert.equal(contact('orb'),1.175)
})
