// 平板和手机的来去：要用先去拿，用完放回去或者带着，随手搁别处，早上收拾归位。只推演先后，不载入模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import '../motion/alias.mjs'
const {createBelongings}=await import('./belongings.mjs')
const {places,spotOf,home}=await import('./places.mjs')
const {lasts}=await import('../motion/handling.mjs')
const dt=1/30,names=['tablet','phone']
const wandering=new Set(names.flatMap(item=>Object.keys(places).filter(name=>name!==home&&spotOf(name,item))))

// 走路用替身：一秒走一米，到了才算站定。每格都查规矩：东西只在手上的动作做完那一刻换地方，手里最多一样。
function room(keep={},{day=23,hour=14}={}) {
  const clock={day,hour},belongings=createBelongings(keep,{clock:()=>new Date(2026,11,clock.day,clock.hour)})
  const {things}=belongings,her={x:0,z:.40},did=[]
  let time=0,there=null,doing=null,moving=false
  const said=({kind,item,place})=>[kind,item,place].filter(Boolean).join(' ')
  return {belongings,things,did,clock,keep,
    get there(){return there},
    // walking 是她自己正走去别处，不是为了这趟拿放。
    run(seconds,{need=null,goal=null,next=null,clear=true,free=!need&&!goal,alone=true,walking=false}={}) {
      for(let i=Math.round(seconds/dt);i--;) {
        const before={...things}
        const errand=belongings.step({time:time+=dt,need,goal,next,clear,free,alone,at:her,there,still:!moving})
        const moved=names.filter(name=>things[name]!==before[name])
        assert.ok(moved.length<=1&&(!moved.length||doing?.item===moved[0]),'没人动它，东西自己换了地方')
        assert.ok(names.filter(name=>things[name]==='hand').length<=1,'两只手一次只拿一样')
        for(const [i,name] of names.entries())
          assert.ok(!spotOf(things[name],name)?.only||things[name]!==things[names[1-i]],'那里只放得下一样')
        if(errand?.at!=null&&errand!==doing){assert.equal(errand.at,time);did.push(said(errand))}
        doing=errand?.at!=null?errand:null
        const to=errand?.target
        if(!to){there=null;moving=walking&&!errand?.halt&&!doing;continue}
        const dx=to.x-her.x,dz=to.z-her.z,left=Math.hypot(dx,dz),step=Math.min(dt,left)
        if(left>1e-9){her.x+=dx/left*step;her.z+=dz/left*step}
        there=left-step<.004?to:null
        moving=!there
      }
      return things
    },
  }
}
const tidied=new Date(2026,11,23).toDateString()

test('要看视频先走去架子那儿拿平板，来信就从小兜里掏手机，拿到手才算能用',()=>{
  const her=room({things:{tablet:home,phone:'pocket'},tidied}),{belongings}=her
  assert.deepEqual([belongings.handy('tablet'),belongings.handy('phone'),belongings.handy(null)],[false,true,true])
  her.run(1,{need:'tablet'})
  assert.deepEqual([her.did,belongings.busy,belongings.acting],[[],true,false],'还在路上')
  her.run(4,{need:'tablet'})
  assert.deepEqual([her.did,her.things.tablet,belongings.busy],[['take tablet '+home],'hand',false])
  assert.deepEqual([belongings.handy('tablet'),belongings.handy('phone')],[true,false],'手里抱着平板，要先放下才能掏手机')
  const other=room({things:{tablet:home,phone:'pocket'},tidied})
  other.run(lasts('draw')+.1,{need:'phone'})
  assert.deepEqual([other.did,other.things.phone],[['draw phone'],'hand'],'掏手机不用挪地方')
})
test('手机换平板、平板换手机，都要先把手里的放下',()=>{
  const her=room({things:{tablet:home,phone:'hand'},tidied})
  her.run(8,{need:'tablet'})
  assert.deepEqual(her.did,['stow phone','take tablet '+home])
  her.run(8,{need:'phone'})
  assert.equal(her.did.length,4)
  assert.match(her.did[2],/^put tablet /)
  assert.equal(her.did[3],'draw phone')
})
test('掏手机、揣手机都站定了做：正走着来了信，走到了再掏；拿着手机要去写译稿，先停下揣好再走',()=>{
  const her=room({things:{tablet:home,phone:'pocket'},tidied})
  her.run(1,{goal:'gaze',walking:true})
  her.run(3,{need:'phone',goal:'device',walking:true})
  assert.deepEqual([her.did,her.belongings.busy],[[],true],'边走边掏')
  her.run(lasts('draw')+.1,{need:'phone',goal:'device'})
  assert.deepEqual([her.did,her.things.phone],[['draw phone'],'hand'])
  her.run(1,{goal:'gaze',walking:true})
  assert.equal(her.things.phone,'hand','拿着手机走过去看投影')
  her.run(lasts('stow')+.1,{goal:'desk',walking:true})
  assert.deepEqual([her.did,her.things.phone],[['draw phone','stow phone'],'pocket'],'没有停下来揣')
})
test('去坐下、躺下或写译稿以前先放下手里的，抱着平板去看就一直抱着',()=>{
  for(const goal of ['desk','bed','window','plush','notice']) {
    const her=room({things:{tablet:'hand',phone:'pocket'},tidied})
    her.run(8,{goal})
    assert.match(her.did[0]??'',/^put tablet /,goal)
    if(goal==='bed')assert.notEqual(her.things.tablet,'bed','她要躺上去')
    const watching=room({things:{tablet:'hand',phone:'pocket'},tidied})
    watching.run(8,{goal,need:'tablet'})
    assert.deepEqual([watching.did,watching.things.tablet],[[],'hand'],goal)
  }
  const plan=room({things:{tablet:'hand',phone:'pocket'},tidied})
  plan.run(8,{goal:'gaze'})
  assert.deepEqual(plan.did,[],'看投影时可以抱着')
})
test('上床前先把床沿腾出来，要用的那样最后拿',()=>{
  const her=room({things:{tablet:'bed',phone:'bed'},tidied})
  her.run(20,{goal:'bed'})
  assert.ok(names.every(name=>her.things[name]!=='bed'))
  assert.equal(her.things.phone,'pocket')
  const watching=room({things:{tablet:'bed',phone:'bed'},tidied})
  watching.run(20,{goal:'bed',need:'tablet'})
  assert.deepEqual(watching.did,['take phone bed','stow phone','take tablet bed'])
  assert.deepEqual(watching.things,{tablet:'hand',phone:'pocket'})
})
test('看完先愣一会儿再收。平时会放回去，也常常随手搁在别处，每次都不一样',()=>{
  const seen={tablet:{},phone:{}},keep={things:{tablet:home,phone:home},tidied}
  for(let i=0;i<60;i++) {
    const item=names[i%2],her=room(keep)
    her.run(12,{need:item})
    assert.equal(her.things[item],'hand')
    her.run(2)
    assert.equal(her.things[item],'hand','刚看完，还拿着')
    her.run(12)
    assert.notEqual(her.things[item],'hand')
    seen[item][her.things[item]]=(seen[item][her.things[item]]??0)+1
    assert.equal(keep.uses,i+1)
  }
  for(const item of names) {
    const astray=[...wandering].reduce((n,name)=>n+(seen[item][name]??0),0)
    assert.ok(seen[item][home]>=3,item+' 有时要放回架子 '+JSON.stringify(seen))
    assert.ok(astray>=5&&astray<=18,item+' 有时忘在别处 '+JSON.stringify(seen))
    for(const name of wandering)assert.ok(seen[item][name],item+' 从没搁在过 '+name)
  }
  assert.ok(seen.phone.pocket>seen.phone[home],'手机多半揣在身上')
})
test('早上闲下来先收拾一遍，全放回架子，一天只收拾一次',()=>{
  const keep={things:{tablet:'bed',phone:'pocket'},tidied:new Date(2026,11,22).toDateString()},her=room(keep,{hour:4})
  her.run(30)
  assert.deepEqual([her.did,her.belongings.cleaning,her.belongings.untidy],[[],false,false],'天还没亮')
  her.clock.hour=8
  her.run(1)
  assert.deepEqual([her.belongings.cleaning,her.belongings.untidy],[true,true],'收拾完再去找别的消遣')
  her.run(40)
  assert.deepEqual(her.things,{tablet:home,phone:home})
  assert.deepEqual(her.did,['take tablet bed','put tablet '+home,'draw phone','put phone '+home])
  assert.deepEqual([her.belongings.cleaning,her.belongings.untidy,keep.tidied],[false,false,tidied])
  her.things.tablet='bed'
  her.run(40)
  assert.equal(her.did.length,4,'今天已经收拾过了')
  her.clock.day=24
  her.run(40)
  assert.deepEqual(her.things,{tablet:home,phone:home},'第二天早上再收拾')
})
test('打扫到一半来了事先去做，做完接着收拾。睡着、断线、关了自主生活时不打扫',()=>{
  const her=room({things:{tablet:'bed',phone:'pocket'}},{hour:8})
  her.run(6)
  assert.deepEqual(her.did,['take tablet bed'])
  her.run(8,{need:'phone'})
  assert.equal(her.things.phone,'hand')
  her.run(40)
  assert.deepEqual(her.things,{tablet:home,phone:home})
  const quiet=room({things:{tablet:'bed',phone:'pocket'}},{hour:8})
  quiet.run(40,{alone:false})
  assert.deepEqual([quiet.did,quiet.things.tablet],[[],'bed'])
})
test('你叫她去别处，路上的事先不做，已经弯下腰的那一下做完再走',()=>{
  const her=room({things:{tablet:home,phone:'pocket'},tidied})
  her.run(.5,{need:'tablet'})
  her.belongings.dismiss()
  assert.equal(her.belongings.busy,false)
  her.run(3,{goal:'gaze'})
  assert.deepEqual(her.did,[])
  while(!her.belongings.acting)her.run(dt,{need:'tablet'})
  her.belongings.dismiss()
  assert.equal(her.belongings.acting,true)
  her.run(lasts('take')+dt,{goal:'gaze'})
  assert.deepEqual([her.things.tablet,her.belongings.busy],['hand',false])
})
test('腾不开手就等着，走不到就先算了，过一阵再试',()=>{
  const her=room({things:{tablet:home,phone:'pocket'},tidied})
  her.run(5,{need:'tablet',clear:false})
  assert.deepEqual([her.did,!!her.there],[[],true],'站到跟前了，手还没空')
  her.run(dt,{need:'tablet'})
  assert.equal(her.did.length,1)
  const stuck=room({things:{tablet:home,phone:'pocket'},tidied})
  stuck.run(.5,{need:'tablet'})
  stuck.belongings.giveUp(.5)
  stuck.run(11,{need:'tablet'})
  assert.deepEqual([stuck.belongings.busy,stuck.belongings.untidy],[false,false])
  stuck.run(8,{need:'tablet'})
  assert.equal(stuck.things.tablet,'hand')
})
test('画面收回再打开，东西还在原来的地方。推开门时她正忙，要用的已经在手里',()=>{
  const keep={things:{tablet:'corner',phone:'pocket'},uses:7,tidied}
  assert.deepEqual(room(keep).things,{tablet:'corner',phone:'pocket'})
  const open=(things,activity,hour=14,done=tidied)=>{
    const her=room({things:{...things},tidied:done},{hour})
    her.belongings.settle(activity)
    assert.equal(her.belongings.busy,false)
    return her.things
  }
  assert.deepEqual(open({tablet:'bed',phone:'corner'},null),{tablet:'bed',phone:'corner'})
  assert.deepEqual(open({tablet:'bed',phone:'pocket'},'view'),{tablet:'hand',phone:'pocket'})
  assert.deepEqual(open({tablet:'hand',phone:'pocket'},'message'),{tablet:home,phone:'hand'})
  assert.deepEqual(open({tablet:'bed',phone:'hand'},'sleep'),{tablet:home,phone:'pocket'})
  const before=new Date(2026,11,22).toDateString()
  assert.deepEqual(open({tablet:'bed',phone:'corner'},null,15,before),{tablet:home,phone:home},'下午才来，早上已经收拾过了')
  assert.deepEqual(open({tablet:'bed',phone:'corner'},null,8,before),{tablet:'bed',phone:'corner'},'早上来，正好看她收拾')
})
