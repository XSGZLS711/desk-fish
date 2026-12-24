// 围裙正中的小兜。缝边缝死在围裙上，小鲸鱼绣在兜面上，手机揣在里面。
// 坐下、躺好、起身时裙子要按层重新叠过，走路时裙摆会甩起来，都不能让围裙盖住小鲸鱼，也不能让兜边翘起来。用真实骨架和网格隔几格量一次。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {surface,distance}=await import('../motion/life/readproof/mesh.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60,full={tablet:'desk',phone:'pocket'},empty={tablet:'desk',phone:'desk'}
const handset=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')

async function enter(start,things=full) {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),scene=new T.Scene(),skins=[]
  const actor=createMotion({model,scene,layout:{...layout,start},floorY,planWalk,painting:false,
    social:(rig,pack)=>createSocial({rig,phone:handset.clone(),pack})})
  actor.update({time:0,things})
  actor.root.updateMatrixWorld(true)
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  const cloth=pattern=>skins.filter(o=>pattern.test(o.name)).map(o=>surface(o,o.name))
  const [apron]=cloth(/^06__/),[pouch]=cloth(/小兜$/),whale=cloth(/^围裙_·_(?!小兜)/)
  const {loft}=pouch.mesh.geometry.attributes,{index}=pouch.mesh.geometry
  const gap=p=>distance([{vs:[p]}],[apron],null,.05).d
  // 站直时贴着围裙的一圈就是缝边。
  const seam=pouch.vs.filter(p=>gap(p)<.0015).filter((_,i)=>i%4===0)
  assert.ok(seam.length>30,'小兜没有缝在围裙上')
  const side=[V(),V()],spot=V(),ray=new T.Ray()
  // 每一点朝外的方向，照布此刻的样子算。
  function outward(){
    const normals=pouch.vs.map(()=>V())
    for(let i=0;i<index.count;i+=3) {
      const [a,b,c]=[0,1,2].map(k=>index.getX(i+k)),{vs}=pouch
      side[0].subVectors(vs[b],vs[a]).cross(side[1].subVectors(vs[c],vs[a]))
      for(const k of [a,b,c])normals[k].add(side[0])
    }
    return normals.map(n=>n.normalize())
  }
  // 从 p 朝外看四厘米，这层布挡没挡在前面。
  function hides({root},p,out) {
    ray.origin.copy(p).addScaledVector(out,.0003);ray.direction.copy(out)
    const seek=node=>ray.intersectsBox(node.b)&&(node.ts?node.ts.some(t=>ray.intersectTriangle(t.a,t.b0,t.c,false,spot)&&spot.distanceTo(p)<.04):seek(node.l)||seek(node.r))
    return seek(root)
  }
  return {actor,
    // 小鲸鱼有几处被盖住，兜边离围裙最远多少米。
    look() {
      actor.root.updateMatrixWorld(true)
      for(const s of [apron,pouch,...whale])s.refresh()
      const normals=outward(),face=pouch.vs.map((v,i)=>[v,normals[i]]).filter((_,i)=>loft.getX(i)>.0069&&i%3===0)
      let covered=0,seen=0
      for(const {vs} of whale)for(let i=0;i<vs.length;i+=9) {
        const p=vs[i],[,out]=face.reduce((a,b)=>b[0].distanceToSquared(p)<a[0].distanceToSquared(p)?b:a)
        seen++
        if(hides(apron,p,out))covered++
      }
      return {covered,seen,lifted:Math.max(...seam.map(gap))}
    },
  }
}
// 隔几格量一次，把最糟的一格记下来。
function judge(her) {
  const worst={covered:0,lifted:0,checked:0}
  return {worst,add(time){
    const {covered,seen,lifted}=her.look()
    worst.checked++
    if(covered/seen>worst.covered)Object.assign(worst,{covered:covered/seen,hiddenAt:time})
    if(lifted>worst.lifted)Object.assign(worst,{lifted,liftedAt:time})
  },check(label){
    console.log(label,'小鲸鱼最多被盖住',(worst.covered*100).toFixed(1)+'%','兜边最多翘起 mm',(worst.lifted*1000).toFixed(1),'在',worst.liftedAt?.toFixed(2),'秒，量了几格',worst.checked)
    assert.equal(worst.covered,0,'小鲸鱼在 '+worst.hiddenAt?.toFixed(2)+' 秒被围裙盖住')
    assert.ok(worst.lifted<.006,'兜边在 '+worst.liftedAt?.toFixed(2)+' 秒翘起来')
  }}
}

// 小兜空着的时候兜面是瘪的，离围裙更近。
for(const [site,label,things=full] of [['window','坐在飘窗看书'],['bed','躺到床上'],['bed','手机没带在身上，躺到床上',empty],['desk','坐到画桌前']])test(label+'，从坐下到起身，小鲸鱼一直露着，兜边一直缝在围裙上',async()=>{
  const spot=layout.spots[site],her=await enter(spot,things),seen=judge(her),gesture={name:site,at:0,hold:site!=='desk',variant:'read'},leave=10
  let state=null
  for(let frame=0;frame<=(leave+11)*hz;frame++) {
    const time=frame/hz,going=time>=leave
    if(going)gesture.until??=time
    state=her.actor.update({time,things,style:'daily',target:going?{x:0,z:.2}:spot,gesture:going&&!state.busy?null:gesture})
    if(frame%15===0)seen.add(time)
  }
  assert.ok(!state.busy,'要量到站起来为止')
  seen.check(label)
})

test('快走、小跑时裙摆甩起来，小鲸鱼一直露着，兜边一直缝在围裙上',async()=>{
  const ends=[{x:-.9,z:.2},{x:.5,z:1}],her=await enter({...ends[0],yaw:1.1})
  let time=0
  for(const style of ['hurry','run'])for(const target of [ends[1],ends[0]]) {
    const seen=judge(her)
    for(let i=0;i<8*hz;i++) {
      const state=her.actor.update({time:time+=1/hz,things:full,style,target})
      if(i>20&&!state.moving)break
      if(i%7===0)seen.add(i/hz)
    }
    assert.ok(seen.worst.checked>8)
    seen.check(style)
  }
})
