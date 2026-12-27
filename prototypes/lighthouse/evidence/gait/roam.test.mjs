// 看视频时换着地方看。用真实骨架和网格捧着平板走一圈、坐飘窗、躺床上，再在半路叫走。
// 平板一直在她手里，两臂不绷直，平板和手不穿过衣服、被子。困了两手搂着平板就地睡，要起身就抱着它站起来。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../../motion/model-test.mjs'
import {layout} from '../../layout.mjs'
import {floorY,planWalk} from '../../navigation.mjs'
const {createMotion}=await import('../../motion/index.mjs')
const {dressBed}=await import('../../motion/studio/linens.mjs')
const {quiltSheet}=await import('../../motion/studio/quilt.mjs')
const {surface,hit}=await import('../../motion/life/readproof/mesh.mjs')
const {ramble}=await import('../../activity/roam.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60
const phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
const video={site:'device',activity:'view',command:{activity:'view',id:1}}
const seat=(name,more)=>({name,at:0,hold:true,variant:'tablet',job:video,...more})
// 平板已经从架子上拿到手里，手机揣在小兜里。
const things={tablet:'hand',phone:'pocket'}

async function enter(start) {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
  const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start},planWalk,floorY,painting:false,
    social:(rig,pack)=>createSocial({rig,phone:phone.clone(),pack})})
  const bone=name=>actor.root.getObjectByName(name),at=name=>bone(name).getWorldPosition(V())
  const pad=bone('Tablet')
  let frame=0,state=null
  return {actor,at,pad,
    // input 给出这一刻的命令，visit 看画好的每一格。
    run(until,input,visit) {
      for(;frame<=until*hz;frame++) {
        const time=frame/hz
        state=actor.update({time,things,...input(time)})
        actor.root.updateMatrixWorld(true)
        visit?.(state,time)
      }
      return state
    },
    // 两腕在平板自己的坐标里的位置，单位米。
    grips:()=>['HandL','HandR'].map(k=>pad.worldToLocal(at(k)).multiply(pad.getWorldScale(V()))),
    // 肩到腕的距离占臂长几成，1 就是绷直了。
    stretch:()=>Math.max(...['L','R'].map(k=>{
      const [upper,fore,hand]=['UpperArm','Forearm','Hand'].map(n=>at(n+k))
      return upper.distanceTo(hand)/(upper.distanceTo(fore)+fore.distanceTo(hand))
    })),
    skins(pattern) {
      const found=[]
      actor.root.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))found.push(surface(o,o.name))})
      return found
    },
  }
}
// 关节的速度和加速度，逐格更新。
function gauge(her,names) {
  let before=null,speed=null
  const peak={speed:0,force:0,where:''}
  return {peak,step(time){
    const now=names.map(her.at)
    if(before) {
      const v=now.map((p,i)=>p.clone().sub(before[i]).multiplyScalar(hz))
      peak.speed=Math.max(peak.speed,...v.map(x=>x.length()))
      if(speed)v.forEach((x,i)=>{
        const force=x.distanceTo(speed[i])*hz
        if(force>peak.force)Object.assign(peak,{force,where:names[i]+' '+time.toFixed(2)+' 秒'})
      })
      speed=v
    }
    before=now
  }}
}
const spread=list=>Math.max(...list.map(p=>p.distanceTo(list[0])))

test('捧着平板绕屋子走一圈，平板不离手也不晃，走完能接着走下一圈',async()=>{
  const her=await enter(layout.start),watch={name:'device',at:0,hold:true,job:video}
  her.run(1.5,()=>({gesture:watch}))
  const body=gauge(her,['Hips','Head']),pad=gauge(her,['Tablet']),grips=[[],[]]
  let walked=0,last=null
  for(const end of [17,33]) {
    const lap={x:0,z:0,trail:ramble},from=walked
    const state=her.run(end,()=>({gesture:watch,style:'amble',target:lap}),(s,time)=>{
      assert.ok(s.told?.ready,'走到一半平板没拿稳')
      body.step(time);pad.step(time)
      her.grips().forEach((p,i)=>grips[i].push(p))
      const now=her.at('Hips').setY(0)
      if(last)walked+=now.distanceTo(last)
      last=now
    })
    assert.ok(!state.moving,'一圈走完要停下来')
    assert.ok(walked-from>4.5,'一圈太短')
  }
  console.log('走了 m',walked.toFixed(1),'身子最大加速度 m/s²',body.peak.force.toFixed(1),'平板',pad.peak.force.toFixed(1),
    '两腕在平板上挪动 mm',grips.map(g=>(spread(g)*1000).toFixed(1)).join('/'))
  assert.ok(body.peak.force<6,'身子一顿一顿')
  assert.ok(pad.peak.force<6,'画面一颠一颠')
  assert.ok(Math.max(...grips.map(spread))<.0015,'手在平板上滑')
})

const bed=(await glb(new URL('../../studio/models/bed.glb',import.meta.url))).scene
bed.updateMatrixWorld(true)
const drape=dressBed({parts:{bed},layout,register(){}})
const quilt=[]
bed.traverse(o=>{if(o.isMesh&&/_Fold_/.test(o.name))quilt.push(surface(o,o.name))})
assert.equal(quilt.length,7)

// 抱着平板坐下、躺好，再看满一轮小动作，一轮 33 秒。飘窗另有 31.4 秒一轮的望海。
for(const [site,label] of [['window','坐在飘窗'],['bed','躺在床上']])test(label+'看视频，两臂弯着，平板和手不穿过衣服、被子',async()=>{
  const spot=layout.spots[site],her=await enter(spot),standing=await enter(layout.start)
  standing.run(2,()=>({gesture:{name:'device',at:0,hold:true,job:video}}))
  const usual=standing.grips(),clothes=her.skins(/^(02|05|06|08|24|25|26|33|34|围裙_)/),hands=her.skins(/^(30|31)/),screen=[]
  her.pad.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position.count>400)screen.push(surface(o,'平板'))})
  assert.ok(clothes.length>6&&hands.length>1&&screen.length)
  const around=site==='bed'?[...clothes,...quilt]:clothes
  let stretch=0,ready=null,checked=0
  const slip=[[],[]]
  her.run(44,()=>({target:spot,gesture:seat(site)}),(state,time)=>{
    assert.ok(her.pad.visible)
    if(state.told?.ready) {
      ready??=time
      stretch=Math.max(stretch,her.stretch())
      her.grips().forEach((p,i)=>slip[i].push(p))
    }
    // 坐下、躺好、举起来的那几秒看得密一些。
    if(Math.round(time*hz)%(ready===null?6:100))return
    checked++
    if(site==='bed')drape({pose:state})
    for(const s of [...around,...screen,...hands])s.refresh()
    const cut=(list,name)=>{for(const a of list)for(const b of around) {
      const found=hit(a,b)
      // 上臂根部套在袖子里，本来就和衣身相接。
      if(found&&(name==='平板'||[...found.joints].some(j=>!/UpperArm|Clavicle/.test(j))))
        console.log(time.toFixed(2)+' 秒'+name+'穿进了 '+b.label)
    }}
    cut(screen,'平板')
    if(ready!==null)cut(hands,'手')
  })
  const off=slip.map((g,i)=>g[0].distanceTo(usual[i]))
  console.log(site,'几秒拿稳',ready.toFixed(2),'手臂最直',stretch.toFixed(2),'握点挪动 mm',slip.map(g=>(spread(g)*1000).toFixed(1)).join('/'),'比站着时低 mm',off.map(x=>(x*1000).toFixed(0)).join('/'),'查了几格',checked)
  // 上床、上飘窗都要先脱鞋。
  assert.ok(ready<11)
  assert.ok(stretch<.94,'手臂绷直了，够不着平板')
  assert.ok(Math.max(...slip.map(spread))<.002,'手没有握在边框上')
})

test('躺着看困了，两手搂着平板就地睡着，被子还盖在腰上，叫醒了抱着它起来',async()=>{
  const spot=layout.spots.bed,her=await enter(spot),nap=14,wake=22
  const sleep={...video,site:'bed',activity:'sleep'}
  const names=['Hips','Head','HandL','HandR','ForearmL','ForearmR','FootL','FootR'],drift=gauge(her,names),pad=gauge(her,['Tablet'])
  const gesture=seat('bed'),held=[[],[]],phases=new Set()
  let blanket=null
  her.run(wake+12,time=>{
    if(time>=nap&&gesture.variant)Object.assign(gesture,{variant:null,job:sleep})
    if(time>=wake)gesture.until??=time
    return {target:time<wake?spot:null,gesture:time>=wake+.42?null:gesture}
  },(state,time)=>{
    assert.ok(her.pad.visible)
    if(time>nap-.1){drift.step(time);pad.step(time)}
    if(time>nap-.1&&time<nap)blanket=quiltSheet({...state.cover,breath:0})
    if(time>nap+3&&time<wake) {
      phases.add(state.phase)
      her.grips().forEach((p,i)=>held[i].push(p))
      // 除了跟着呼吸起伏，被子上的每一点都在原处。
      assert.ok(quiltSheet({...state.cover,breath:0}).every((v,i)=>Math.abs(v-blanket[i])<1e-6),'睡着以后被子不该动')
    }
  })
  console.log('睡着到起身 关节最快 m/s',drift.peak.speed.toFixed(2),'最大加速度 m/s²',drift.peak.force.toFixed(0),drift.peak.where,
    '平板',pad.peak.speed.toFixed(2)+'/'+pad.peak.force.toFixed(0),pad.peak.where,'两手在平板上挪动 mm',held.map(g=>(spread(g)*1000).toFixed(1)).join('/'))
  assert.deepEqual([...phases],['sleep'])
  // 两手都在平板背面，左上右下，不叠在一起。
  const [left,right]=held.map(g=>g[0])
  assert.ok(Math.abs(left.x)<.125&&Math.abs(right.x)<.125&&left.z>0&&right.z>0&&left.y-right.y>.04)
  assert.ok(Math.max(...held.map(spread))<.0015,'睡着以后手在平板上滑')
  assert.ok(drift.peak.speed<2.5&&drift.peak.force<50,'关节跳了一下')
  assert.ok(pad.peak.speed<1.5&&pad.peak.force<50,'平板跳了一下')
})

// 秒数对应走到一半坐下、正举起平板、正在看、躺下时被叫走。
for(const [site,cuts] of [['window',[3.2,4.6,5.5,7.7,11]],['bed',[4.6,7,8.6,9.9,14]]])test('在 '+site+' 看视频，什么时候叫都能抱着平板站起来，关节和平板不跳',async()=>{
  const spot=layout.spots[site]
  for(const cut of cuts) {
    const her=await enter(spot),gesture=seat(site),pad=gauge(her,['Tablet'])
    const joints=gauge(her,['Hips','Head','HandL','HandR','ForearmL','ForearmR','FootL','FootR'])
    let free=null
    her.run(cut+12.5,time=>{
      if(time>=cut)gesture.until??=time
      return {target:time<cut?spot:null,gesture:time>=cut+.42?null:gesture}
    },(state,time)=>{
      if(time>cut-.1&&free===null){joints.step(time);pad.step(time)}
      if(time>cut+1&&!state.busy&&!state.moving)free??=time-cut
    })
    const {speed,force,where}=joints.peak
    console.log(site,cut,'秒叫走，几秒后站好',free?.toFixed(1),'关节最快 m/s',speed.toFixed(2),'最大加速度 m/s²',force.toFixed(0),where,'平板',pad.peak.speed.toFixed(2)+'/'+pad.peak.force.toFixed(0),pad.peak.where)
    assert.ok(free,'没有站起来')
    assert.ok(her.pad.visible,'平板要一直抱着，等她去放')
    // 站好以后左手搂着平板背面，右手松开了。
    const [left,right]=her.grips()
    assert.ok(Math.abs(left.x)<.125&&left.z>0,'左手没有搂住平板')
    assert.ok(right.length()>.2,'右手还没放下来')
    assert.ok(speed<3.5&&force<60,'关节跳了一下')
    assert.ok(pad.peak.speed<2&&pad.peak.force<60,'平板跳了一下')
  }
})
