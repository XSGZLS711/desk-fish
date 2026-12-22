// 看视频时换着地方看。用真实骨架和网格捧着平板走一圈、坐飘窗、躺床上，再在半路叫走。
// 平板一直拿稳，两臂不绷直，平板和手不穿过衣服、被子。困了就地睡，睡着以后和平时上床睡觉是同一个姿势。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../../motion/model-test.mjs'
import {layout} from '../../layout.mjs'
import {floorY,planWalk} from '../../navigation.mjs'
const {createMotion}=await import('../../motion/index.mjs')
const {dressBed}=await import('../../motion/studio/linens.mjs')
const {surface,hit}=await import('../../motion/life/readproof/mesh.mjs')
const {ramble}=await import('../../activity/roam.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60
const phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
const video={site:'device',activity:'view',command:{activity:'view',id:1}}
const seat=(name,more)=>({name,at:0,hold:true,variant:'tablet',job:video,...more})

async function enter(start) {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
  const actor=createMotion({model,scene:new T.Scene(),layout:{...layout,start},planWalk,floorY,painting:false,
    social:rig=>createSocial({rig,phone:phone.clone()})})
  const bone=name=>actor.root.getObjectByName(name),at=name=>bone(name).getWorldPosition(V())
  const pad=bone('Tablet')
  let frame=0,state=null
  return {actor,at,pad,
    // input 给出这一刻的命令，visit 看画好的每一格。
    run(until,input,visit) {
      for(;frame<=until*hz;frame++) {
        const time=frame/hz
        state=actor.update({time,...input(time)})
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

// 换到新地方坐稳、躺稳以后看满一轮小动作，一轮 33 秒。飘窗另有 31.4 秒一轮的望海。
for(const [site,label] of [['window','坐在飘窗'],['bed','躺在床上']])test(label+'看视频，两臂弯着，平板和手不穿过衣服、被子',async()=>{
  const spot=layout.spots[site],her=await enter(spot),standing=await enter(layout.start)
  standing.run(2,()=>({gesture:{name:'device',at:0,hold:true,job:video}}))
  const usual=standing.grips(),clothes=her.skins(/^(02|05|06|08|24|25|26|33|34|围裙_)/),hands=her.skins(/^(30|31|35|38)/),screen=[]
  her.pad.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position.count>400)screen.push(surface(o,'平板'))})
  assert.ok(clothes.length>6&&hands.length>1&&screen.length)
  const around=site==='bed'?[...clothes,...quilt]:clothes
  let stretch=0,slip=0,ready=null,checked=0
  her.run(44,()=>({target:spot,gesture:seat(site)}),(state,time)=>{
    if(state.told?.ready) {
      ready??=time
      stretch=Math.max(stretch,her.stretch())
      her.grips().forEach((p,i)=>{slip=Math.max(slip,p.distanceTo(usual[i]))})
    }
    // 拿起的那半秒看得密一些。
    const raising=her.pad.visible&&ready===null
    if(!her.pad.visible||Math.round(time*hz)%(raising?3:100))return
    checked++
    if(site==='bed')drape({pose:state})
    for(const s of [...around,...screen,...hands])s.refresh()
    const cut=(list,name)=>{for(const a of list)for(const b of around) {
      const found=hit(a,b)
      // 上臂根部套在袖子里，本来就和衣身相接。
      if(found&&(name==='平板'||[...found.joints].some(j=>!/UpperArm|Clavicle/.test(j))))
        assert.fail(time.toFixed(2)+' 秒'+name+'穿进了 '+b.label)
    }}
    cut(screen,'平板')
    if(ready!==null)cut(hands,'手')
  })
  console.log(site,'几秒拿稳',ready.toFixed(2),'手臂最直',stretch.toFixed(2),'握点和站着时差 mm',(slip*1000).toFixed(1),'查了几格',checked)
  assert.ok(ready<9)
  assert.ok(stretch<.94,'手臂绷直了，够不着平板')
  assert.ok(slip<.002,'手没有握在边框上')
})

test('躺着看困了就地睡，睡着以后和平时上床睡觉一样',async()=>{
  const spot=layout.spots.bed,tired=await enter(spot),usual=await enter(spot)
  const sleep={...video,site:'bed',activity:'sleep'},nap=12
  const names=['Hips','Head','HandL','HandR','ForearmL','ForearmR','FootL','FootR']
  const drift=gauge(tired,names),gesture=seat('bed')
  const slept=tired.run(20,time=>{
    if(time>=nap)Object.assign(gesture,{variant:null,job:sleep})
    return {target:spot,gesture}
  },(_,time)=>{if(time>nap-.1)drift.step(time)})
  const normal=usual.run(20,()=>({target:spot,gesture:seat('bed',{variant:null,job:sleep})}))
  const gap=Math.max(...names.map(k=>tired.at(k).distanceTo(usual.at(k))))
  console.log('睡着后关节和平时差 mm',(gap*1000).toFixed(2),'放下平板、拉上被子时最快 m/s',drift.peak.speed.toFixed(2),'最大加速度 m/s²',drift.peak.force.toFixed(0),drift.peak.where)
  assert.equal(slept.phase,normal.phase)
  assert.equal(tired.pad.visible,false)
  assert.ok(gap<.001,'睡姿和平时不一样')
  for(const k of ['weight','side','breath','peel','low'])assert.ok(Math.abs((slept.cover[k]??0)-(normal.cover[k]??0))<1e-6,'被子没盖好 '+k)
  assert.ok(drift.peak.speed<2&&drift.peak.force<50)
})

// 秒数对应走到一半坐下、正拿起平板、正在看、躺下时被叫走。
for(const [site,cuts] of [['window',[3.2,5.5,5.75,9]],['bed',[5,7.8,8,12]]])test('在 '+site+' 看视频，什么时候叫都能收好平板站起来，关节不跳',async()=>{
  const spot=layout.spots[site]
  for(const cut of cuts) {
    const her=await enter(spot),gesture=seat(site),joints=gauge(her,['Hips','Head','HandL','HandR','ForearmL','ForearmR','FootL','FootR'])
    let free=null
    her.run(cut+10.5,time=>{
      if(time>=cut)gesture.until??=time
      return {target:time<cut?spot:null,gesture:time>=cut+.42?null:gesture}
    },(state,time)=>{
      if(time>cut-.1&&free===null)joints.step(time)
      if(time>cut+1&&!state.busy&&!state.moving)free??=time-cut
    })
    const {speed,force,where}=joints.peak
    console.log(site,cut,'秒叫走，几秒后站好',free?.toFixed(1),'关节最快 m/s',speed.toFixed(2),'最大加速度 m/s²',force.toFixed(0),where)
    assert.ok(free,'没有站起来')
    assert.equal(her.pad.visible,false,'平板没收好')
    assert.ok(speed<3.5&&force<60,'关节跳了一下')
  }
})
