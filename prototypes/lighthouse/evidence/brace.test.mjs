// 躺下时两手绕开鬓角去拢头发，松开以后放平，起来时两手按住床把身子撑起来、推开被子、再撑着床转身坐到床沿：胳膊怎么走，照真人的样子来。
// 手和小臂不从自己的袖子、头发、脸和衣服里穿过去，也不从被子里穿过去。用真实的骨架、网格和床，一小步一小步量。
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
const body=/^(03|07|09|16|17|19|21|23|25|33|34|42|43)__|^颈部|^[左右]脸颊/,skirts=/^(02|05|06|10|12|24)__|小兜$/

/** 走一趟，从 begin 到 end 每隔 every 秒看一眼，记下两只手各在哪、碰到了什么。clothed 说这一刻这只手要不要查裙子、围裙和腿。 */
async function walk(which,[begin,end],every,clothed){
  const scene=await stage(which),seen=[],bone=name=>scene.actor.root.getObjectByName(name),at=name=>bone(name).getWorldPosition(new T.Vector3())
  const skins=pattern=>scene.skins(pattern).map(m=>surface(m,m.name.replace(/^\d+__/,''))),cloth=pattern=>scene.cloth(pattern).map(m=>surface(m,m.name))
  const arms={R:skins(/^30__/)[0],L:skins(/^31__/)[0]},[own,wear,face]=[body,skirts,/^09__/].map(skins),sheet=cloth(/^bed_FittedSheet$/),quilt=cloth(/^bed_Fold_/)
  for(const list of [Object.values(arms),own,wear,face,sheet,quilt])assert.ok(list.length&&list.every(Boolean),'有一块网格没找到')
  for(let k=0;begin+k*every<=end+1e-6;k++){
    const t=begin+k*every,now={t}
    scene.to(t);scene.look()
    for(const s of [...Object.values(arms),...own,...wear,...sheet,...quilt])s.refresh()
    now.recline=scene.state.support.recline
    for(const side of ['L','R']){
      const arm=arms[side],hand=arm.vs.filter((p,i)=>i%4===0&&palm.test(p.joint)),into=[]
      for(const s of [...own,...clothed(side,t)?wear:[]]){const h=hit(arm,s);if(h?.count&&[...h.joints].some(j=>front.test(j)))into.push(s.label)}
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
  // 从松开腿上的被子，到右手把被子拉到胸口。左手在 8.7 秒以前、12.7 秒以后都在被子里，裙子、围裙和腿看不见。
  const seen=await walk('enter',[8.4,14.8],.05,(side,t)=>side==='R'||t>8.7),before=during(seen,8.4,12.7)
  clean(seen,'R');clean(before,'L')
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
