// 盖着被子时衣服是压低的，不然会从被子里顶出来。被头推到哪，露出来的就要恢复原样，不能还压着，让腿和衣身从围裙里冒出来。
// 被子从腿和鞋上滑过去，不从里面穿过。裙边摊在床单上，不陷进床单。用真实的骨架、衣服和床，隔几格量一次。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {dressBed}=await import('../motion/studio/linens.mjs')
const {surface}=await import('../motion/life/readproof/mesh.mjs')
const {reach}=await import('./probe.mjs')
const {bedView,bedVisit}=await import('../motion/life/bed.mjs')
const {whole}=await import('../motion/life/rest.mjs')
const {SETTLE,firstTime,passes,turns}=await import('../motion/life/asleep.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60,up=V(0,1,0),down=V(0,-1,0)
// 从屋里斜着往下看床，站着的人就是这么看的。
const viewer=V(-.55,.8,.2).normalize()

async function enter(gesture,things){
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),{scene:bed}=await glb(new URL('../studio/models/bed.glb',import.meta.url))
  bed.updateMatrixWorld(true)
  const dress=dressBed({parts:{bed},layout,register(){}}),skins=[]
  const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start:layout.spots.bed},floorY,planWalk,painting:false})
  let state=actor.update({time:0,things})
  actor.root.updateMatrixWorld(true)
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  const pick=pattern=>skins.filter(o=>pattern.test(o.name)).map(o=>surface(o,o.name))
  const apron=pick(/^06__|小兜$/),skirt=pick(/^(02|05|24)__/),legs=pick(/^1[02]__/),feet=pick(/^(2[089]|32)__/),sleeve=pick(/^21__/),front=pick(/^25__/),bow=pick(/^23__/),body=[...apron,...skirt,...legs,...feet,...sleeve,...front,...bow]
  const quilt=['Turn','Top'].map(k=>surface(bed.getObjectByName('bed_Fold_'+k),k)),sheet=surface(bed.getObjectByName('bed_FittedSheet'),'床单'),at=name=>actor.root.getObjectByName(name).getWorldPosition(V())
  // 站着时从正面看得见的那些点，躺下以后也该看得见。
  const facing=V(Math.sin(layout.spots.bed.yaw),.2,Math.cos(layout.spots.bed.yaw)).normalize()
  const shown=(cloth,over)=>cloth.map(s=>s.vs.map((_,i)=>i).filter(i=>i%6===0&&s.mesh.geometry.attributes.position.getZ(i)>.3&&reach(over,s.vs[i],facing,.07)===Infinity))
  const faces=shown(apron,[...legs,...front]),ribbon=shown(bow,front)
  // 露在被子外面的点里，从 view 这边看，有几成陷进 over 里三毫米以上。over 外面还有 wrap 裹着的不算：
  // 膝盖拱起来、往前弯着的时候，腰带本来就在大腿后面，腿上盖着裙子和围裙，看不见。
  function buried(cloth,points,over,view,wrap=[]){
    let seen=0,bad=0
    cloth.forEach((s,k)=>{for(const i of points[k]){
      if(reach(quilt,s.vs[i],viewer,.6)<Infinity)continue
      seen++
      const deep=reach(over,s.vs[i],view,.07)
      if(deep>.003&&deep<Infinity&&reach(wrap,s.vs[i].clone().addScaledVector(view,deep),view,.3)===Infinity)bad++
    }})
    return seen>40?bad/seen:0
  }
  return {
    step(time,order){return state=actor.update({time,things,gesture,...order})},
    // 翻身时右胳膊从被窝里抽出来、又收回去，袖子要从被头底下转到上面，那时候不算它（arm 是 false）。
    look(arm=true){
      dress({pose:state})
      bed.updateMatrixWorld(true)
      actor.root.updateMatrixWorld(true)
      for(const s of [...body,...quilt,sheet])s.refresh()
      // 被子穿过去：这一点上面没有被子，紧挨着下面却有。
      let through=0
      if(state.cover.weight>.2)for(const s of [...apron,...skirt,...legs,...feet,...(arm?sleeve:[])])for(let i=0;i<s.vs.length;i+=5){
        const under=reach(quilt,s.vs[i],down,.12)
        if(under<Infinity&&under>through&&reach(quilt,s.vs[i],up,.3)===Infinity)through=under
      }
      let sunk=0,laid=0
      if(state.support?.recline>.98)for(const s of skirt)for(let i=0;i<s.vs.length;i+=5){
        const over=reach([sheet],s.vs[i],up,.03)
        if(over<Infinity||reach([sheet],s.vs[i],down,.012)<Infinity){laid++;if(over>.001&&over<Infinity)sunk++}
      }
      // 被头没过胸口以前，领结本来就压在被子下面。
      const chest=at('ThighL').sub(at('ThighR')).cross(at('Nape').sub(at('Hips'))).normalize()
      return {bare:buried(apron,faces,legs,viewer,[...apron,...skirt]),torn:state.cover.weight<.9?buried(bow,ribbon,front,chest):0,through,sunk:laid?sunk/laid:0}
    },
  }
}

const video={site:'device',activity:'view',command:{activity:'view',id:1}}
for(const [label,extra,things] of [
  ['睡着了',{},{tablet:'desk',phone:'pocket'}],
  ['躺着看平板',{variant:'tablet',job:video},{tablet:'hand',phone:'desk'}],
])test(label+'，躺下拉上被子、起身掀开被子，衣服都是整片的，被子不从腿里穿过，裙边不陷进床单',async()=>{
  const gesture={name:'bed',at:0,hold:true,...extra},her=await enter(gesture,things),leave=whole(extra.variant?bedView:bedVisit)+5,worst={bare:0,torn:0,through:0,sunk:0,checked:0}
  let state=null,before=null
  for(let frame=1;frame<=(leave+7)*hz;frame++){
    const time=frame/hz,going=time>=leave
    if(going)gesture.until??=time
    state=her.step(time,{target:going?{x:0,z:.3}:layout.spots.bed,...(going&&!state?.busy?{gesture:null}:{})})
    // 只有呼吸在动，就当被子没动。
    const cover=state.cover,still=!!cover&&Object.keys(cover).every(k=>k==='breath'||cover[k]===before?.[k])
    before=cover&&{...cover}
    // 被子在动的时候隔六格量一次，不动的时候隔一秒。
    if(!state.cover||frame%(still?hz:6))continue
    const seen=her.look()
    worst.checked++
    for(const key of ['bare','torn','through','sunk'])if(seen[key]>worst[key])Object.assign(worst,{[key]:seen[key],[key+'At']:time})
  }
  const at=key=>worst[key]?'在 '+worst[key+'At'].toFixed(2)+' 秒':''
  console.log(label,'围裙被腿盖住 %',(100*worst.bare).toFixed(1),at('bare'),'领结陷进衬衫 %',(100*worst.torn).toFixed(1),at('torn'),'衣服和鞋高出被子 mm',(1000*worst.through).toFixed(1),at('through'),'裙边陷进床单 %',(100*worst.sunk).toFixed(1),at('sunk'),'量了几格',worst.checked)
  assert.ok(worst.checked>40,'只量到 '+worst.checked+' 格')
  assert.ok(worst.bare<.02,at('bare')+'腿从围裙里露出来')
  assert.ok(worst.torn<.03,at('torn')+'领结陷进衬衫里')
  assert.ok(worst.through<.006,at('through')+'被子从她身上穿过去')
  assert.ok(worst.sunk<.03,at('sunk')+'裙边陷进床单')
})

test('睡着以后翻身，从仰着翻到侧着、摊开、再收回来，衣服都是整片的，被子不从身上穿过，裙边不陷进床单',async()=>{
  const things={tablet:'desk',phone:'pocket'},gesture={name:'bed',at:0,hold:true},her=await enter(gesture,things),asleep=whole(bedVisit),worst={},most=(k,x,at)=>{if(!(worst[k]?.x>=x))worst[k]={x,at}}
  let time=0,checked=0
  const walk=to=>{while(time<to)her.step(time+=1/hz,{target:layout.spots.bed})}
  walk(asleep+1)
  for(const pass of turns){
    const go=asleep+firstTime(pass),{long}=passes[pass]
    // 两次翻身中间的几十秒直接跳过去。
    time=go-1.5
    walk(go)
    for(let t=0;t<=long+SETTLE+.05;t+=.1){
      walk(go+t)
      const seen=her.look(false)
      checked++
      for(const k of ['bare','through','sunk'])most(k,seen[k],pass+' 第 '+t.toFixed(1)+' 秒')
    }
  }
  const {bare,through,sunk}=worst
  console.log('翻身时围裙被腿盖住 %',(100*bare.x).toFixed(1),bare.at,'衣服和脚高出被子 mm',(1000*through.x).toFixed(1),through.at,'裙边陷进床单 %',(100*sunk.x).toFixed(1),sunk.at,'量了几格',checked)
  assert.ok(bare.x<.02,bare.at+'腿从围裙里露出来')
  assert.ok(through.x<.006,through.at+'被子从她身上穿过去')
  assert.ok(sunk.x<.03,sunk.at+'裙边陷进床单')
})
