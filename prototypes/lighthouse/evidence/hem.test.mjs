// 坐下和起身时的裙摆。人往下坐，裙边只会跟着往下，不会自己掀起来，从前面平视一直盖着大腿。
// 腿抬上垫子以后裙子另有铺法，这里只管两只脚都还踩在地上的时候。用真实骨架和网格隔几格量一次。
import test from 'node:test'
import assert from 'node:assert/strict'
import {glb,T} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import {floorY,planWalk} from '../navigation.mjs'
const {createMotion}=await import('../motion/index.mjs')
const {surface}=await import('../motion/life/readproof/mesh.mjs')
const V=(...a)=>new T.Vector3(...a),hz=60,things={tablet:'desk',phone:'pocket'}

async function enter(start) {
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),scene=new T.Scene(),skins=[]
  const actor=createMotion({model,scene,layout:{...layout,start},floorY,planWalk,painting:false})
  actor.update({time:0,things})
  actor.root.updateMatrixWorld(true)
  actor.root.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)})
  const pick=pattern=>skins.filter(o=>pattern.test(o.name)).map(o=>surface(o,o.name))
  const cloth=pick(/^(02|05|06|24)__|小兜$/),legs=pick(/^1[02]__/),at=name=>actor.root.getObjectByName(name).getWorldPosition(V())
  // 蓝裙前片最下面一圈，正中和左右各取一小段。
  const [skirt]=pick(/^02__/),p=skirt.mesh.geometry.attributes.position
  const hem=[0,.45,-.45].map(x=>{
    const near=Array.from({length:p.count},(_,i)=>i).filter(i=>p.getZ(i)>.3&&Math.abs(p.getX(i)-x)<.12),low=Math.min(...near.map(i=>p.getY(i)))
    return near.filter(i=>p.getY(i)<low+.06)
  })
  const edge=()=>hem.map(ids=>ids.reduce((sum,i)=>sum+skirt.vs[i].y,0)/ids.length)
  // 大腿根藏在裙腰里，外面总有一层衣服挡着。
  const dress=[...cloth,...pick(/^(23|25|33|34)__/)],roots=legs.flatMap(({mesh,vs})=>vs.filter((_,i)=>mesh.geometry.attributes.position.getY(i)>-1))
  const ray=new T.Ray(),spot=V()
  function hidden(point,view,over=cloth) {
    ray.origin.copy(point).addScaledVector(view,.0005);ray.direction.copy(view)
    const seek=node=>ray.intersectsBox(node.b)&&(node.ts?node.ts.some(t=>ray.intersectTriangle(t.a,t.b0,t.c,false,spot)):seek(node.l)||seek(node.r))
    return over.some(s=>seek(s.root))
  }
  return {actor,at,
    look() {
      actor.root.updateMatrixWorld(true)
      for(const s of [...dress,skirt,...legs])s.refresh()
      const hips=at('Hips'),front=at('ShinL').add(at('ShinR')).multiplyScalar(.5).sub(hips).setY(0).normalize()
      const view=front.multiplyScalar(Math.cos(.45)).setY(Math.sin(.45))
      let bare=0,seen=0
      legs.forEach((leg,k)=>{
        const hip=at('Thigh'+'LR'[k]),axis=at('Shin'+'LR'[k]).sub(hip),length=axis.lengthSq()
        for(let i=0;i<leg.vs.length;i+=5) {
          const along=V().subVectors(leg.vs[i],hip).dot(axis)/length
          if(along<0||along>.8)continue
          seen++
          if(!hidden(leg.vs[i],view))bare++
        }
      })
      return {edge:edge(),bare:bare/seen,root:roots.filter(p=>!hidden(p,view,dress)).length}
    },
  }
}

for(const [site,label] of [['window','飘窗'],['bed','床边']])test('在'+label+'坐下、起身，裙边不往上掀，大腿一直盖着',async()=>{
  const spot=layout.spots[site],her=await enter(spot),gesture={name:site,at:0,hold:true,variant:'read'},leave=6.5
  const upright=her.at('Hips').y,standing=Math.max(...her.look().edge),worst={up:-1,bare:0,root:0,dip:0,checked:0}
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
    const {edge:[middle,...sides],bare,root}=her.look()
    worst.checked++
    keep('up',Math.max(middle,...sides)-standing,time)
    keep('bare',bare,time)
    keep('root',root,time)
    // 床高，坐在床沿大腿一直斜着。这时裙边要差不多齐平，不能只有正中一片垂到两腿之间。
    if(hips-knee>.08)keep('dip',Math.min(...sides)-middle,time)
  }
  assert.ok(!state.busy,'要量到站起来为止')
  assert.ok(worst.checked>24,'只量到 '+worst.checked+' 格')
  console.log(label,'裙边最多比站着时高 cm',(100*worst.up).toFixed(1),'在',worst.upAt.toFixed(2),'秒，大腿最多露出',(100*worst.bare).toFixed(1)+'%','在',worst.bareAt?.toFixed(2),'秒，正中最多比两侧低 cm',(100*worst.dip).toFixed(1),'在',worst.dipAt?.toFixed(2),'秒，量了几格',worst.checked)
  assert.ok(worst.up<.03,'裙边在 '+worst.upAt.toFixed(2)+' 秒往上掀')
  assert.ok(worst.bare<.08,'大腿在 '+worst.bareAt?.toFixed(2)+' 秒露出来')
  assert.equal(worst.root,0,'大腿根在 '+worst.rootAt?.toFixed(2)+' 秒从衣服里冒出来 '+worst.root+' 点')
  assert.ok(worst.dip<.045,'裙边在 '+worst.dipAt?.toFixed(2)+' 秒只有正中垂下去')
})
