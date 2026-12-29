// 躺下时两手绕开鬓角去拢头发，松开以后放平，起来时两手按住床把身子撑起来、推开被子、再撑着床转身坐到床沿：胳膊怎么走，照真人的样子来。
// 手和小臂不从自己的袖子、头发、脸和衣服里穿过去，也不从被子里穿过去。捧着平板躺下、上床上到一半就叫她起来，也一样。用真实的骨架、网格和床，一小步一小步量。
import test from 'node:test'
import assert from 'node:assert/strict'
import {T,stage} from '../motion/studio/pillow/build/stage.mjs'
const {hit,surface}=await import('../motion/life/readproof/mesh.mjs')
const {above,apart,reach}=await import('./probe.mjs')
const {STOPS}=await import('../motion/life/brace.mjs')
const {wrist}=await import('@desk/test/arms.mjs')
const {max,min,abs}=Math,mm=x=>(1000*x).toFixed(0)+' 毫米',names={L:'左手',R:'右手'},up=new T.Vector3(0,1,0)
// 手和小臂前半截。后半截本来就从袖口里伸出来。
const front=/^(Hand|Index|Middle|Ring|Little|Thumb|ForearmTwist02)/,palm=/^(Hand|Index|Middle|Ring|Little|Thumb)/
// 她自己身上的：泡袖、鬓角、鳍耳和耳根的蝴蝶结、脸、衣身、领结。裙子、围裙和腿盖在被子底下时看不见，另外算。
const body=/^(03|07|09|16|17|19|21|23|25|33|34|42|43)__|^颈部|^[左右]脸颊/,skirts=/^(02|05|06|10|12|24)__|^打底裤|小兜$/

/**
 * 走一趟，从 begin 到 end 每隔 every 秒看一眼，记下两只手各在哪、碰到了什么。clothed 说这一刻这只手要不要查裙子、围裙和腿。
 * called 是上床第几秒叫她起来，给了就从叫的那一刻算起。蹭到不满 least 对三角面的不算。
 */
async function walk(which,[begin,end],every,clothed=()=>true,{called=0,least=1}={}){
  const scene=await stage(which),seen=[],bone=name=>scene.actor.root.getObjectByName(name),at=name=>bone(name).getWorldPosition(new T.Vector3())
  const skins=pattern=>scene.skins(pattern).map(m=>surface(m,m.name.replace(/^\d+__/,''))),cloth=pattern=>scene.cloth(pattern).map(m=>surface(m,m.name))
  const arms={R:skins(/^30__/)[0],L:skins(/^31__/)[0]},[own,wear,face]=[body,skirts,/^09__/].map(skins),sheet=cloth(/^bed_FittedSheet$/),quilt=cloth(/^bed_Fold_/)
  // 平板跟着左手走，和手一起算。
  const slab=[];scene.actor.root.traverse(o=>{if(which==='view'&&o.name==='Tablet_平板 · 银色切边')slab.push(surface(o,'平板'))})
  for(const list of [Object.values(arms),own,wear,face,sheet,quilt,...which==='view'?[slab]:[]])assert.ok(list.length&&list.every(Boolean),'有一块网格没找到')
  if(called){scene.to(called);scene.leave()}
  for(let k=0;begin+k*every<=end+1e-6;k++){
    const t=begin+k*every,now={t}
    scene.to(called+t);scene.look()
    for(const s of [...Object.values(arms),...own,...wear,...sheet,...quilt,...slab])s.refresh()
    now.recline=scene.state.support.recline
    for(const side of ['L','R']){
      const arm=arms[side],hand=arm.vs.filter((p,i)=>i%4===0&&palm.test(p.joint)),into=[]
      for(const s of [...own,...clothed(side,t)?wear:[]]){const h=hit(arm,s);if(h?.count>=least&&[...h.joints].some(j=>front.test(j)))into.push(s.label)}
      if(side==='L')for(const plate of slab)for(const s of [...own,...wear])if(hit(plate,s)?.count>=least)into.push(s.label+'（手里的平板）')
      now[side]={into,at:at('Hand'+side),shoulder:at('UpperArm'+side),...wrist(bone,side),
        low:min(...hand.map(p=>above(sheet,p))),face:hand.reduce((k,p)=>min(k,abs(apart(face[0],p,k))),.25),
        covered:arm.vs.filter((p,i)=>i%4===0&&front.test(p.joint)&&reach(quilt,p,up,.25)<.25).length}
    }
    seen.push(now)
  }
  return seen
}
const during=(seen,from,to)=>{const some=seen.filter(s=>s.t>=from-1e-6&&s.t<=to+1e-6);assert.ok(some.length>1,`${from} 到 ${to} 秒没有量到`);return some}
function clean(seen,side){for(const s of seen)assert.deepEqual(s[side].into,[],`${names[side]}在第 ${s.t.toFixed(2)} 秒穿进了${s[side].into.join('、')}`)}

test('躺下时两手绕开鬓角去拢头发，松开以后从旁边抽出来、放平，手和小臂不穿进自己身上，手腕不折',async()=>{
  // 从转过身去够被子，到右手把被子拉到胸口、左手托着被头伸进被子底下。左手再往后就在被子里了，看不见。
  const seen=await walk('enter',[6.6,14.8],.05)
  clean(seen,'R');clean(during(seen,6.6,14.2),'L')
  for(const s of during(seen,8.4,13))for(const side of ['L','R']){
    assert.ok(abs(s[side].bend)<48&&abs(s[side].lean)<42,`${names[side]}在第 ${s.t.toFixed(2)} 秒弯 ${s[side].bend.toFixed(0)}°、歪 ${s[side].lean.toFixed(0)}°`)
  }
})

test('起来时两手按住床，把身子撑起来，再撑着转到床沿。手不举到嘴边，不扬到床外，也不从被子里穿过去',async()=>{
  // 右手松开被子以前一直看得见。左手从被子里露出来，到伸进被头底下去推为止。
  const seen=await walk('leave',[1,6.3],.05,(side,t)=>side==='R'?t<5.6:t>1.6&&t<3.3)
  clean(during(seen,1,6.3),'R');clean(during(seen,1,6.3),'L')
  for(const side of ['L','R'])STOPS[side].forEach(({come,go},n)=>{
    const held=during(seen,come[1],go[0]),[{[side]:{at:first}}]=held
    for(const s of held){
      const {low,at}=s[side],when=`${names[side]}第 ${n+1} 次按床，第 ${s.t.toFixed(2)} 秒`
      assert.ok(low>-.006&&low<.022,`${when}离床单 ${mm(low)}`)
      assert.ok(at.distanceTo(first)<.004,`${when}在床上滑了 ${mm(at.distanceTo(first))}`)
    }
  })
  // 身子抬起来的头一半，两只手都按着。
  const rising=seen.filter(s=>s.recline<.97&&s.recline>.55)
  assert.ok(rising.length>6)
  for(const s of rising)for(const side of ['L','R'])assert.ok(s[side].low<.022,`身子抬起来时${names[side]}没有按着床，第 ${s.t.toFixed(2)} 秒离床单 ${mm(s[side].low)}`)
  for(const s of during(seen,1.1,6.3))for(const side of ['L','R']){
    const {at,shoulder,face,low,bend,lean}=s[side],when=`${names[side]}在第 ${s.t.toFixed(2)} 秒`
    assert.ok(bend<62&&bend>-80&&abs(lean)<42,`${when}手腕弯 ${bend.toFixed(0)}°、歪 ${lean.toFixed(0)}°`)
    assert.ok(face>.085,`${when}离脸只有 ${mm(face)}`)
    assert.ok(low<1,`${when}扬到床外面去了`)
    // 坐起来的时候手一直在肩膀底下。后面探身去推被子，肩膀自己低下去，不算。
    if(s.t>1.7&&s.t<3.4)assert.ok(at.y<shoulder.y+.02,`${when}比肩膀还高 ${mm(at.y-shoulder.y)}`)
  }
  // 右手本来搁在被子上面，绕过被边落到床单上，坐起来以前被子都在它旁边。
  const most=max(...during(seen,1,3.2).map(s=>s.R.covered))
  assert.ok(most<20,`右手从被子里穿了下去，有 ${most} 个点在被子底下`)
})

test('捧着平板躺下、躺着看的时候叫她起来，手和平板不从鬓角、脸和衣服里穿过去',async()=>{
  const seen=await walk('view',[5.6,10.6],.1)
  for(const side of ['L','R'])clean(seen,side)
  const back=await walk('view',[0,6.8],.1,undefined,{called:12.5})
  for(const side of ['L','R'])clean(back,side)
})

// 秒数对应伸手去拉被子、正托着头发、已经躺下、第二回拉被子，和捧着平板正往后靠。轻轻擦到裙边一两层布的不算。
for(const [which,called] of [['enter',7.4],['enter',9.4],['enter',12.4],['enter',13.5],['view',8.6]])test(`${which==='view'?'捧着平板上床':'上床'}第 ${called} 秒就叫她起来，先推开被子、手让开了再转身，两只手不从头发、脸和衣服里穿过去`,async()=>{
  const seen=await walk(which,[0,4.6],.1,undefined,{called,least:140})
  for(const side of ['L','R'])clean(seen,side)
})

// 坐在床沿弯腰站起来的那一下头低得急，刘海往前荡出去，这时候平板还捧在脸前头。秒数是叫了以后多久弯腰。
for(const [called,bows] of [[6.8,1.9],[7.9,3.45]])test(`捧着平板上床第 ${called} 秒就叫她起来，弯腰站起来时刘海荡过来也扫不到平板`,async()=>{
  clean(await walk('view',[bows,bows+.3],1/60,()=>false,{called}),'L')
})
