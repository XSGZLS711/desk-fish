// 坐下和起身时的裙摆。人往下坐，裙边只会跟着往下，不会自己掀起来，从前面平视一直盖着大腿。
// 腿抬上垫子以后裙子另有铺法，这里只管两只脚都还踩在地上的时候。用真实骨架和网格隔几格量一次。
// 弯腰脱鞋、穿鞋时膝盖抬得比胯高，腿根不能从围裙里冒出来，缝在里面的白花边也不能跑到蓝裙上面，这两条从坐下一直量到站起来。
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
  const cloth=pick(/^(02|05|06|24)__|小兜$/),legs=pick(/^1[02]__/),tops=[...cloth,...pick(/^(25|33|34)__/)],at=name=>actor.root.getObjectByName(name).getWorldPosition(V())
  // 蓝裙前片最下面一圈，正中和左右各取一小段。
  const [skirt]=pick(/^02__/),[lace]=pick(/^05__/),p=skirt.mesh.geometry.attributes.position
  const hem=[0,.45,-.45].map(x=>{
    const near=Array.from({length:p.count},(_,i)=>i).filter(i=>p.getZ(i)>.3&&Math.abs(p.getX(i)-x)<.12),low=Math.min(...near.map(i=>p.getY(i)))
    return near.filter(i=>p.getY(i)<low+.06)
  })
  const edge=()=>hem.map(ids=>ids.reduce((sum,i)=>sum+skirt.vs[i].y,0)/ids.length)
  // 大腿根藏在裙腰里，外面总有一层衣服挡着。
  const dress=[...cloth,...pick(/^(23|25|33|34)__/)],roots=legs.flatMap(({mesh,vs})=>vs.filter((_,i)=>mesh.geometry.attributes.position.getY(i)>-1))
  const ray=new T.Ray(),spot=V()
  // 前面有布，或者有腿自己挡着，就看不见。坐垫是软的，膝盖比胯高，大腿朝下那一面在哪儿都看不见，不该算露出来。
  function hidden(point,view,over=[...cloth,...legs]) {
    ray.origin.copy(point).addScaledVector(view,.0005);ray.direction.copy(view)
    const seek=node=>ray.intersectsBox(node.b)&&(node.ts?node.ts.some(t=>ray.intersectTriangle(t.a,t.b0,t.c,false,spot)):seek(node.l)||seek(node.r))
    return over.some(s=>seek(s.root))
  }
  // 往上或者往下多远碰到这几件衣服。
  function reach(point,up,far,clothes=tops) {
    ray.origin.copy(point);ray.direction.set(0,up?1:-1,0)
    let near=far
    const seek=node=>{
      if(!ray.intersectsBox(node.b))return
      if(!node.ts){seek(node.l);seek(node.r);return}
      for(const t of node.ts)if(ray.intersectTriangle(t.a,t.b0,t.c,false,spot))near=Math.min(near,Math.max(2e-4,spot.distanceTo(point)))
    }
    for(const s of clothes)seek(s.root)
    return near
  }
  return {actor,at,
    // 白花边缝在蓝裙里面。膝盖上和身后各有几成跑到蓝裙上面去了：头上没有蓝裙，蓝裙反而在它下面。
    // 布会对折，花边搭在下一折蓝裙上、上一折蓝裙隔着三四厘米盖在头上，那还是在里面，所以往上要看到底。
    laced() {
      const hips=at('Hips'),front=at('ShinL').add(at('ShinR')).multiplyScalar(.5).sub(hips).setY(0).normalize(),share=[0,0]
      skirt.refresh();lace.refresh()
      for(const point of lace.vs)if(reach(point,true,.3,[skirt])===.3&&reach(point,false,.03,[skirt])<.03)share[V().subVectors(point,hips).dot(front)>.08?0:1]+=1/lace.vs.length
      return share
    },
    // 腿根靠着腰的这一截，头上没有布、布倒在下面的，冒出来多高。
    through() {
      const hips=at('Hips'),front=at('ShinL').add(at('ShinR')).multiplyScalar(.5).sub(hips).setY(0).normalize()
      let high=0
      for(const s of [...tops,...legs])s.refresh()
      for(const leg of legs)for(let i=0;i<leg.vs.length;i+=3) {
        const point=leg.vs[i],along=V().subVectors(point,hips).dot(front)
        if(along<-.02||along>.19||point.y<hips.y||reach(point,true,.3)<.3)continue
        const over=reach(point,false,.12)
        if(over<.12)high=Math.max(high,over)
      }
      return high
    },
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
  const upright=her.at('Hips').y,standing=Math.max(...her.look().edge),worst={up:-1,bare:0,root:0,dip:0,through:0,lap:0,back:0,checked:0}
  let state=null
  const keep=(key,value,time)=>{if(value>worst[key])Object.assign(worst,{[key]:value,[key+'At']:time})}
  for(let frame=0;frame<=(leave+6)*hz;frame++) {
    const time=frame/hz,going=time>=leave
    if(going)gesture.until??=time
    state=her.actor.update({time,things,style:'daily',target:going?{x:0,z:.2}:spot,gesture:going&&!state.busy?null:gesture})
    if(frame%4)continue
    her.actor.root.updateMatrixWorld(true)
    const hips=her.at('Hips').y,knee=Math.max(her.at('ShinL').y,her.at('ShinR').y)
    if(hips>upright-.03)continue
    // 坐直了、大腿差不多放平的时候，腿根头上就该有布，花边也该在蓝裙底下。
    if(her.at('Head').y-hips>.25&&hips-knee<.08) {
      if(knee-hips<.15)keep('through',her.through(),time)
      if(frame%12===0){const [lap,back]=her.laced();keep('lap',lap,time);keep('back',back,time)}
    }
    if(Math.max(her.at('FootL').y,her.at('FootR').y)>.12)continue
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
  console.log(label,'裙边最多比站着时高 cm',(100*worst.up).toFixed(1),'在',worst.upAt.toFixed(2),'秒，大腿最多露出',(100*worst.bare).toFixed(1)+'%','在',worst.bareAt?.toFixed(2),'秒，正中最多比两侧低 cm',(100*worst.dip).toFixed(1),'在',worst.dipAt?.toFixed(2),'秒，腿根冒出围裙 mm',(1000*worst.through).toFixed(1),'，花边冒在蓝裙上面最多',(100*worst.lap).toFixed(2)+'%','在',worst.lapAt?.toFixed(2),'秒，身后',(100*worst.back).toFixed(2)+'%','在',worst.backAt?.toFixed(2),'秒，量了几格',worst.checked)
  assert.ok(worst.up<.03,'裙边在 '+worst.upAt.toFixed(2)+' 秒往上掀')
  assert.ok(worst.bare<.01,'大腿在 '+worst.bareAt?.toFixed(2)+' 秒露出来')
  assert.equal(worst.root,0,'大腿根在 '+worst.rootAt?.toFixed(2)+' 秒从衣服里冒出来 '+worst.root+' 点')
  assert.ok(worst.dip<.045,'裙边在 '+worst.dipAt?.toFixed(2)+' 秒只有正中垂下去')
  assert.ok(worst.lap<.01,'膝盖上的花边在 '+worst.lapAt?.toFixed(2)+' 秒从蓝裙上冒出来 '+(100*worst.lap).toFixed(1)+'%')
  assert.ok(worst.back<.015,'身后的花边在 '+worst.backAt?.toFixed(2)+' 秒从蓝裙上冒出来 '+(100*worst.back).toFixed(1)+'%')
  assert.ok(worst.through<.002,'腿根在 '+worst.throughAt?.toFixed(2)+' 秒从围裙里冒出来 '+(1000*worst.through).toFixed(1)+' 毫米')
})
