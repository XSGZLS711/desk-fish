// 坐下和起身时的裙摆。人往下坐，裙边只会跟着往下，不会自己掀起来，从前面平视一直盖着大腿。
// 腿抬上垫子以后裙子另有铺法，前半只管两只脚都还踩在地上的时候，躺下以后的在最后一条。用真实骨架和网格隔几格量一次。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {surface}=await import('../motion/life/readproof/mesh.mjs')
const {dressBed}=await import('../motion/studio/linens.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60,things={tablet:'desk',phone:'pocket'}

async function enter(start) {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),scene=new T.Scene(),skins=[]
  const actor=createMotion({model,scene,layout:{...layout,start},floorY,planWalk,painting:false})
  actor.update({time:0,things})
  actor.root.updateMatrixWorld(true)
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  const pick=pattern=>skins.filter(o=>pattern.test(o.name)).map(o=>surface(o,o.name))
  const cloth=pick(/^(02|05|06|24)__|小兜$/),bodice=pick(/^(25|33|34)__/),legs=pick(/^1[02]__/),at=name=>actor.root.getObjectByName(name).getWorldPosition(V())
  // 蓝裙前片最下面一圈，正中和左右各取一小段。
  const [skirt]=pick(/^02__/),p=skirt.mesh.geometry.attributes.position
  const hem=[0,.45,-.45].map(x=>{
    const near=Array.from({length:p.count},(_,i)=>i).filter(i=>p.getZ(i)>.3&&Math.abs(p.getX(i)-x)<.12),low=Math.min(...near.map(i=>p.getY(i)))
    return near.filter(i=>p.getY(i)<low+.06)
  })
  const edge=()=>hem.map(ids=>ids.reduce((sum,i)=>sum+skirt.vs[i].y,0)/ids.length)
  const ray=new T.Ray(),spot=V()
  // 从 point 沿 view 看过去，有没有被 things 里的哪一块挡住。
  function hidden(point,view,things=cloth) {
    ray.origin.copy(point).addScaledVector(view,.0005);ray.direction.copy(view)
    const seek=node=>ray.intersectsBox(node.b)&&(node.ts?node.ts.some(t=>ray.intersectTriangle(t.a,t.b0,t.c,false,spot)):seek(node.l)||seek(node.r))
    return things.some(s=>seek(s.root))
  }
  // 大腿从胯到膝盖这一段，有几成没有被 things 挡住。
  function thighs(view,things) {
    let bare=0,seen=0
    legs.forEach((leg,k)=>{
      const hip=at('Thigh'+'LR'[k]),axis=at('Shin'+'LR'[k]).sub(hip),length=axis.lengthSq()
      for(let i=0;i<leg.vs.length;i+=5) {
        const along=V().subVectors(leg.vs[i],hip).dot(axis)/length
        if(along<0||along>.8)continue
        seen++
        if(!hidden(leg.vs[i],view,things))bare++
      }
    })
    return bare/seen
  }
  return {actor,at,
    look() {
      actor.root.updateMatrixWorld(true)
      for(const s of [...cloth,skirt,...legs])s.refresh()
      const hips=at('Hips'),front=at('ShinL').add(at('ShinR')).multiplyScalar(.5).sub(hips).setY(0).normalize()
      return {edge:edge(),bare:thighs(front.multiplyScalar(Math.cos(.45)).setY(Math.sin(.45)))}
    },
    // 躺着时从正上方看：大腿有几成既没有衣服也没有被子盖着，衣服有几个点顶出了被面。
    lying(quilt) {
      actor.root.updateMatrixWorld(true)
      const covers=[...cloth,...bodice,...quilt],down=V(0,-1,0)
      for(const s of [...covers,...legs])s.refresh()
      let out=0
      for(const s of cloth)for(let i=0;i<s.vs.length;i+=3)if(hidden(s.vs[i],down,quilt))out++
      return {bare:thighs(V(0,1,0),covers),out}
    },
  }
}

for(const [site,label] of [['window','飘窗'],['bed','床边']])test('在'+label+'坐下、起身，裙边不往上掀，大腿一直盖着',async()=>{
  const spot=layout.spots[site],her=await enter(spot),gesture={name:site,at:0,hold:true,variant:'read'},leave=6.5
  const upright=her.at('Hips').y,standing=Math.max(...her.look().edge),worst={up:-1,bare:0,dip:0,checked:0}
  let state=null
  const keep=(key,value,time)=>{if(value>worst[key])Object.assign(worst,{[key]:value,[key+'At']:time})}
  for(let frame=0;frame<=(leave+6)*hz;frame++) {
    const time=frame/hz,going=time>=leave
    if(going)gesture.until??=time
    state=her.actor.update({time,things,style:'daily',target:going?{x:0,z:.2}:spot,gesture:going&&!state.busy?null:gesture})
    if(frame%4)continue
    her.actor.root.updateMatrixWorld(true)
    const hips=her.at('Hips').y,knee=Math.max(her.at('ShinL').y,her.at('ShinR').y)
    if(hips>upright-.03||Math.max(her.at('FootL').y,her.at('FootR').y)>.12)continue
    const {edge:[middle,...sides],bare}=her.look()
    worst.checked++
    keep('up',Math.max(middle,...sides)-standing,time)
    keep('bare',bare,time)
    // 床高，坐在床沿大腿一直斜着。这时裙边要差不多齐平，不能只有正中一片垂到两腿之间。
    if(hips-knee>.08)keep('dip',Math.min(...sides)-middle,time)
  }
  assert.ok(!state.busy,'要量到站起来为止')
  assert.ok(worst.checked>24,'只量到 '+worst.checked+' 格')
  console.log(label,'裙边最多比站着时高 cm',(100*worst.up).toFixed(1),'在',worst.upAt.toFixed(2),'秒，大腿最多露出',(100*worst.bare).toFixed(1)+'%','在',worst.bareAt?.toFixed(2),'秒，正中最多比两侧低 cm',(100*worst.dip).toFixed(1),'在',worst.dipAt?.toFixed(2),'秒，量了几格',worst.checked)
  assert.ok(worst.up<.03,'裙边在 '+worst.upAt.toFixed(2)+' 秒往上掀')
  assert.ok(worst.bare<.08,'大腿在 '+worst.bareAt?.toFixed(2)+' 秒露出来')
  assert.ok(worst.dip<.045,'裙边在 '+worst.dipAt?.toFixed(2)+' 秒只有正中垂下去')
})

for(const variant of [undefined,'tablet'])test((variant?'躺着看平板':'睡着')+'以后起来，被头从膝盖上越过去，衣服不顶出被面，腿不从围裙里露出来',async()=>{
  const spot=layout.spots.bed,her=await enter(spot),{scene:bed}=await glb(new URL('../studio/models/bed.glb',import.meta.url))
  bed.updateMatrixWorld(true)
  const dress=dressBed({parts:{bed},layout,register(){}}),quilt=['Top','Turn'].map(kind=>surface(bed.getObjectByName('bed_Fold_'+kind),kind))
  const gesture={name:'bed',at:0,hold:true,variant},wake=9,worst={bare:0,out:0,checked:0}
  let passed=false
  for(let frame=0;frame<=(wake+4)*hz;frame++) {
    const time=frame/hz
    if(time>=wake)gesture.until??=time
    const pose=her.actor.update({time,things,style:'daily',target:spot,gesture})
    dress({pose})
    // 身子靠下去一多半才算躺着，坐起来以后裙子另有铺法。
    if(frame%6||!(pose.support?.recline>.6))continue
    bed.updateMatrixWorld(true)
    const {bare,out}=her.lying(quilt)
    worst.checked++
    if(bare>worst.bare)Object.assign(worst,{bare,bareAt:time})
    if(out>worst.out)Object.assign(worst,{out,outAt:time})
    passed||=time>wake&&pose.cover.weight<.5
  }
  assert.ok(passed&&worst.checked>40,'要量到被子掀过膝盖为止')
  console.log(variant??'睡觉','大腿最多露出',(100*worst.bare).toFixed(1)+'%','在',worst.bareAt?.toFixed(2),'秒，衣服最多有',worst.out,'个点顶出被面，在',worst.outAt?.toFixed(2),'秒')
  assert.ok(worst.bare<.07,'大腿在 '+worst.bareAt?.toFixed(2)+' 秒露出来')
  assert.ok(worst.out<6,'衣服在 '+worst.outAt?.toFixed(2)+' 秒顶出被面')
})
