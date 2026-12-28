// 皮鞋原来和脚长在一起，脱不下来。这里给每只鞋单独接一根骨头，平时套在脚上，脱了就留在原地。
// 鞋面上露出来的白袜子本来是画的：照着鞋口那道棱把那一片剪掉，包上边、补上里子，鞋就有了真的开口。长袜从脚踝接着织到脚尖，见 foot.mjs。
// 脚在鞋里时，袜子的每个点都收在里子以内，出了鞋口才撑开，抽出来、伸进去都不会戳穿皮子。
// 尺寸都是模型站直时的坐标，一个单位合 20 厘米。
import * as T from 'three'
import {rotate} from '@desk/room3d/actor/rig.mjs'
import {smoothNormals} from '../motion/normals.mjs'
import {CUFF,cavity,heart,knit} from './foot.mjs'
const {min,max,hypot,floor,sin,cos,PI}=Math
const {smoothstep:smooth,lerp:mix}=T.MathUtils
const sides={L:{sign:1,shoe:'29__左皮鞋',sock:'32__左长袜',number:32},R:{sign:-1,shoe:'28__右皮鞋',sock:'20__右长袜',number:20}}
const V=(...p)=>new T.Vector3(...p)
// 脚背正中露着袜子的地方。从这里往外找，碰到鞋口那道棱就停。
const instep=[.36,-3.16,.66],CREASE=cos(16*PI/180),SOLE=-3.24
/** 鞋面上画成白袜子的那一片是哪些三角形。 */
function throat({index,attributes:{position}},sign){
  const faces=Array.from({length:index.count/3},(_,f)=>{
    const ids=[0,1,2].map(k=>index.getX(3*f+k)),[a,b,c]=ids.map(i=>V().fromBufferAttribute(position,i))
    return {ids,middle:a.clone().add(b).add(c).divideScalar(3),normal:b.clone().sub(a).cross(c.clone().sub(a)).normalize()}
  })
  const beside=new Map(),edges=({ids:[a,b,c]})=>[[a,b],[b,c],[c,a]].map(e=>min(...e)*1e6+max(...e))
  for(const f of faces)for(const e of edges(f))beside.has(e)?beside.get(e).push(f):beside.set(e,[f])
  const from=V(sign*instep[0],instep[1],instep[2])
  const patch=new Set([faces.reduce((a,b)=>b.middle.distanceTo(from)<a.middle.distanceTo(from)?b:a)])
  for(const f of patch)for(const e of edges(f))for(const g of beside.get(e))if(f.normal.dot(g.normal)>CREASE&&g.middle.y>SOLE)patch.add(g)
  return {patch,leather:faces.filter(f=>!patch.has(f))}
}
// 只挨着一个三角形的边，连成一圈一圈。
function loops(faces){
  const next=new Map(),all=new Set(faces.flatMap(({ids:[a,b,c]})=>[a+','+b,b+','+c,c+','+a]))
  for(const {ids:[a,b,c]} of faces)for(const [p,q] of [[a,b],[b,c],[c,a]])if(!all.has(q+','+p))next.set(p,q)
  const found=[]
  while(next.size){
    const loop=[]
    for(let i=next.keys().next().value;next.has(i);){loop.push(i);const to=next.get(i);next.delete(i);i=to}
    found.push(loop)
  }
  return found.sort((a,b)=>b.length-a.length)
}
// 鞋口的边是锯齿形的，每个点往两边各看 WIDE 个，抹平。照着它包一道细边，EDGE 是细边的粗细，分 LAPS 段。
const EDGE=.011,LAPS=110,WIDE=9
const even=p=>p.map((_,i)=>{
  const s=V();let all=0
  for(let k=-WIDE;k<=WIDE;k++){const w=1+cos(PI*k/(WIDE+1));s.addScaledVector(p[(i+k+p.length)%p.length],w);all+=w}
  return s.divideScalar(all)
})
// 里子比皮子往里多少：鞋口边上薄，往里厚。鞋垫是平的，足弓那里拱起来一点。
const THIN=.003,THICK=.015,ROOM=.010,insole=z=>-3.432+.047*smooth(z,.20,.34)*(1-smooth(z,.42,.60))
// 袜子收进里子时，四周跟着缓 EASE 遍，再熨 IRON 遍。最上面 TOP 圈和长袜接着，不收，往下到第 HOLD 圈才收足。FLARE 是鞋口上面敞得多开。
const EASE=8,IRON=3,TOP=3,HOLD=6,FLARE=1.4
// 鞋穿着时，脚踝以下的袜子在鞋里一动不动，只有跟着小腿走的那几圈和往外 NEAR 圈要重算。脚踝上的袜子挪不到 STILL 就不用算，那是五分之一毫米。
const NEAR=4,STILL=1e-3
const typed=(Kind,size,count,read)=>new T.BufferAttribute(Kind.from({length:size*count},(_,i)=>read(i/size|0,i%size)),size)
/** 皮子剪开以后的样子：皮子（带包边）、里子，和鞋里还剩多大地方。 */
function cobble(geometry,sign,joint){
  const {position,normal,color}=geometry.attributes,{patch,leather}=throat(geometry,sign),count=position.count
  // 外侧鞋口上多出来一小片，是原来那根带子的断头，压平到鞋口的线上。
  const spots=Array.from({length:count},(_,i)=>{const p=V().fromBufferAttribute(position,i);if(sign*p.x>.49&&p.z>.20&&p.z<.46)p.y=min(p.y,mix(-3.062,-3.098,smooth(p.z,.24,.45)));return p})
  const at=i=>spots[i].clone(),out=i=>V().fromBufferAttribute(normal,i),holes=loops(leather),straight=even(holes[0].map(at))
  holes[0].forEach((i,k)=>spots[i].copy(straight[k]))
  const rim=new T.CatmullRomCurve3(straight.filter((_,i)=>i%3===0),true).getSpacedPoints(LAPS).slice(0,LAPS),edge=holes.flat().filter((_,i)=>i%3===0).map(at)
  // 鞋口收直以后，旁边的皮子有几处还探在里侧，推回线上。
  const lap=rim.map(p=>({a:Math.atan2(p.x-sign*.36,p.z-.30),r:hypot(p.x-sign*.36,p.z-.30),y:p.y}))
  for(const p of spots){
    const dx=p.x-sign*.36,dz=p.z-.30,a=Math.atan2(dx,dz),r=hypot(dx,dz)
    if(p.y<-3.13||r>.27)continue
    const e=lap.reduce((m,q)=>cos(q.a-a)>cos(m.a-a)?q:m)
    if(r<e.r&&p.y>e.y-.03){p.x+=dx*(e.r/r-1);p.z+=dz*(e.r/r-1)}
  }
  // 挨着白袜子的皮子也沾上了白，照旁边干净的皮子补回来。
  const paint=Array.from({length:count},(_,i)=>[0,1,2].map(k=>color.getComponent(i,k)))
  const near=Array.from({length:count},()=>new Set())
  for(const {ids} of leather)for(const a of ids)for(const b of ids)if(a!==b)near[a].add(b)
  let dirty=new Set(near.flatMap((s,i)=>s.size&&paint[i][0]+paint[i][1]+paint[i][2]>.42?[i]:[]))
  while(dirty.size){
    const left=new Set(),fixed=[]
    for(const i of dirty){
      const clean=[...near[i]].filter(j=>!dirty.has(j))
      if(clean.length)fixed.push([i,[0,1,2].map(k=>clean.reduce((s,j)=>s+paint[j][k],0)/clean.length)]);else left.add(i)
    }
    if(!fixed.length)break
    for(const [i,c] of fixed)paint[i]=c
    dirty=left
  }
  const dark=[0,1,2].map(k=>holes[0].reduce((s,i)=>s+paint[i][k],0)/holes[0].length)
  // 包边接在皮子后面，是同一块网格。
  const T0=count,ROUND=6,tube=rim.map((p,i)=>{
    const along=rim[(i+1)%LAPS].clone().sub(rim[(i+LAPS-1)%LAPS]).normalize(),side=V(0,1,0).cross(along).normalize(),up=along.clone().cross(side)
    return Array.from({length:ROUND},(_,k)=>{const a=2*PI*k/ROUND,n=side.clone().multiplyScalar(cos(a)).addScaledVector(up,sin(a));return {p:p.clone().addScaledVector(n,EDGE),n}})
  }).flat()
  const index=leather.flatMap(f=>f.ids)
  for(let i=0;i<LAPS;i++)for(let k=0;k<ROUND;k++){
    const [a,b,c,d]=[[i,k],[i+1,k],[i+1,k+1],[i,k+1]].map(([m,q])=>T0+m%LAPS*ROUND+q%ROUND)
    index.push(a,c,b,a,d,c)
  }
  const total=count+tube.length,own=k=>k?0:joint,bones=n=>typed(Uint16Array,4,n,(_,k)=>own(k)),hold=n=>typed(Float32Array,4,n,(_,k)=>k?0:1)
  const skin=new T.BufferGeometry()
  skin.setIndex(index)
  skin.setAttribute('position',typed(Float32Array,3,total,(i,k)=>(i<count?at(i):tube[i-count].p).getComponent(k)))
  skin.setAttribute('normal',typed(Float32Array,3,total,(i,k)=>i<count?normal.getComponent(i,k):tube[i-count].n.getComponent(k)))
  skin.setAttribute('color',typed(Float32Array,3,total,(i,k)=>i<count?paint[i][k]:dark[k]))
  skin.setAttribute('skinIndex',bones(total));skin.setAttribute('skinWeight',hold(total))
  // 里子：皮子往里挪一层，翻个面，开口处和皮子接上。鞋垫浅一点，越往鞋尖越暗。
  const deep=spots.map(p=>{let gap=.07;if(p.y>-3.3)for(const q of edge)gap=min(gap,q.distanceTo(p));return mix(THIN,THICK,smooth(gap,0,.07))})
  const inward=(i,more=0)=>{const p=at(i).addScaledVector(out(i),-deep[i]-more);p.y=max(p.y,insole(p.z)+more);return p}
  const lined=leather.flatMap(({ids:[a,b,c]})=>[a,c,b])
  for(const loop of holes)loop.forEach((a,i)=>{const b=loop[(i+1)%loop.length];lined.push(a+count,b+count,b,a+count,b,a)})
  const lining=new T.BufferGeometry()
  lining.setIndex(lined)
  lining.setAttribute('position',typed(Float32Array,3,2*count,(i,k)=>(i<count?inward(i):at(i-count)).getComponent(k)))
  lining.setAttribute('color',typed(Float32Array,3,2*count,(i,k)=>{
    const {y,z}=at(i%count),pad=smooth(-y,3.33,3.39),shade=mix(.30,1,smooth(y,-3.40,-3.03)+.55*pad)*mix(1,.16,smooth(z,.44,.72))
    return shade*mix([.09,.11,.24][k],[.26,.29,.42][k],pad)
  }))
  lining.setAttribute('skinIndex',bones(2*count));lining.setAttribute('skinWeight',hold(2*count))
  lining.computeVertexNormals()
  // 鞋里还剩多大地方：里子再往里让出袜子的厚度，露着袜子的那一片袜面和原来画的一样高。右脚翻过来照左脚算。
  const inner=[]
  const flip=p=>inner.push(sign*p.x,p.y,p.z)
  const inset=i=>inward(i,ROOM),bare=i=>at(i).addScaledVector(out(i),-.004)
  for(const {ids} of leather)for(const i of ids)flip(inset(i))
  for(const {ids} of patch)for(const i of ids)flip(bare(i))
  // 两边差着的那一道也补上，不留缝。
  for(const loop of holes.slice(1))loop.forEach((a,i)=>{const b=loop[(i+1)%loop.length];for(const p of [inset(a),inset(b),bare(b),inset(a),bare(b),bare(a)])flip(p)})
  // 鞋口的皮子往里翻着一道唇，袜子贴着包边的里侧过去，往下几毫米才松开。
  const within=(p,i,gap)=>{const t=rim[(i+1)%LAPS].clone().sub(rim[(i+LAPS-1)%LAPS]),n=V(-t.z,0,t.x).normalize();return p.clone().addScaledVector(n,n.dot(V(sign*.36-p.x,0,.30-p.z))>0?gap:-gap)}
  const mouth=rim.map((p,i)=>within(p,i,EDGE+.012)),collar=rim.map((p,i)=>within(p,i,EDGE+.010).setY(p.y-.09))
  mouth.forEach((a,i)=>{const j=(i+1)%LAPS;for(const p of [a,mouth[j],collar[j],a,collar[j],collar[i]])flip(p)})
  return {skin,lining,fit:cavity(inner,mouth.map(p=>[sign*p.x,p.y,p.z]))}
}
// 长袜在 CUFF 以下的剪掉，横切的三角形沿那条线截齐。
function crop(geometry){
  const {index,attributes}=geometry,{position}=attributes,extra=[],cut=new Map(),kept=[]
  const point=(a,b)=>{
    const key=min(a,b)*1e6+max(a,b)
    if(!cut.has(key)){cut.set(key,position.count+extra.length);extra.push([a,b,(CUFF-position.getY(a))/(position.getY(b)-position.getY(a))])}
    return cut.get(key)
  }
  for(let i=0;i<index.count;i+=3){
    const ring=[]
    for(let k=0;k<3;k++){
      const a=index.getX(i+k),b=index.getX(i+(k+1)%3),over=position.getY(a)>=CUFF
      if(over)ring.push(a)
      if(over!==position.getY(b)>=CUFF)ring.push(point(a,b))
    }
    for(let k=2;k<ring.length;k++)kept.push(ring[0],ring[k-1],ring[k])
  }
  geometry.setIndex(kept)
  for(const [name,old] of Object.entries(attributes)){
    // 这一段只跟着小腿，骨头的编号照抄一头的就行。
    const all=new old.array.constructor(old.array.length+extra.length*old.itemSize)
    all.set(old.array)
    extra.forEach(([a,b,t],i)=>{for(let k=0;k<old.itemSize;k++)all[old.array.length+i*old.itemSize+k]=name.startsWith('skin')?old.array[a*old.itemSize+k]:mix(old.array[a*old.itemSize+k],old.array[b*old.itemSize+k],t)})
    geometry.setAttribute(name,new T.BufferAttribute(all,old.itemSize,old.normalized))
  }
}
/**
 * 在 createRig 以前调用，新骨头才会和别的骨头一起记下站直时的位置。
 * 返回的函数每一格调用一次：left.L、left.R 是脱在哪儿（位置和朝向同脚印一样写），没脱就不给。grip 是脚还有几成在鞋里。
 */
export function loosenShoes(root){
  root.updateMatrixWorld(true)
  const feet={}
  for(const [side,{sign,shoe,sock,number}] of Object.entries(sides)){
    const long=root.getObjectByName(sock),{skeleton}=long,{bones,boneInverses}=skeleton
    const own=bones.findIndex(b=>b.name==='Foot'+side),shin=bones.findIndex(b=>b.name==='Shin'+side),bone=new T.Bone()
    bone.name='Shoe'+side
    bones[own].add(bone)
    bone.updateWorldMatrix(true,false)
    const loose=bones.push(bone)-1
    boneInverses.push(boneInverses[own].clone())
    skeleton.init()
    root.traverse(mesh=>{
      if(!mesh.isSkinnedMesh||!mesh.name.startsWith('皮鞋_'))return
      const joint=mesh.geometry.attributes.skinIndex
      if(joint.getX(0)!==own)return
      for(let i=0;i<joint.array.length;i++)if(joint.array[i]===own)joint.array[i]=loose
      joint.needsUpdate=true
    })
    const add=(name,geometry,material)=>{
      const mesh=new T.SkinnedMesh(geometry,material)
      mesh.name=name
      long.parent.add(mesh)
      mesh.bind(skeleton,long.bindMatrix)
      return mesh
    }
    const leather=root.getObjectByName(shoe),{skin,lining,fit}=cobble(leather.geometry,sign,loose)
    leather.geometry=skin
    // 名字里的数字是裁片编号，袜脚和同一侧的长袜一样织。
    const inside=add(number+'·皮鞋里子',lining,long.material)
    const tone=long.geometry.attributes.color,{points,index,stitches}=knit(sign,long.geometry),count=points.length/3
    crop(long.geometry)
    // 脚踝以上跟着小腿走。
    const held=Float32Array.from({length:count},(_,i)=>smooth(-points[3*i+1],2.93,3.14))
    const cloth=new T.BufferGeometry()
    cloth.setIndex(index)
    cloth.setAttribute('position',new T.Float32BufferAttribute(points,3))
    cloth.setAttribute('color',typed(Float32Array,3,count,(_,k)=>tone.getComponent(0,k)))
    cloth.setAttribute('skinIndex',typed(Uint16Array,4,count,(_,k)=>[own,shin,0,0][k]))
    cloth.setAttribute('skinWeight',typed(Float32Array,4,count,(i,k)=>[held[i],1-held[i],0,0][k]))
    cloth.computeVertexNormals()
    // 穿着鞋时袜脚只有脚踝和脚背露在外面，别的不用画。
    const seen=new T.BufferGeometry()
    for(const [name,data] of Object.entries(cloth.attributes))seen.setAttribute(name,data)
    seen.setIndex(index.filter((_,i)=>{const t=3*(i/3|0);return [0,1,2].some(k=>points[3*index[t+k]+1]>-3.24)}))
    const whole=add(number+'·袜脚',cloth,long.material),peek=add(number+'·鞋口里的袜子',seen,long.material)
    // 穿着时脚背把鞋撑满，抽出来才变回自己的样子。
    const v=V(),middle=V(...heart),snug=Float32Array.from(points)
    for(let i=0;i<count;i++){
      const from=V(sign*points[3*i],points[3*i+1],points[3*i+2]),way=from.clone().sub(middle).normalize(),w=smooth(.31*way.y+.95*way.z,.35,.7)
      if(!w)continue
      let reach=0,wall=.6
      for(let n=0;n<20;n++){const m=(reach+wall)/2;if(fit.over(v.copy(middle).addScaledVector(way,m),0)<1)reach=m;else wall=m}
      v.copy(middle).addScaledVector(way,reach).lerp(from,1-w).toArray(snug,3*i)
      snug[3*i]*=sign
    }
    // 每一针收几成，和它上下左右四针。
    const grasp=Float32Array.from({length:count},(_,i)=>smooth(floor(i/stitches),TOP-1,HOLD))
    const near=Int32Array.from({length:4*count},(_,n)=>{const i=n>>2,row=i-i%stitches;return [i-stitches,min(count-1,i+stitches),row+(i-row+stitches-1)%stitches,row+(i-row+1)%stitches][n&3]})
    // 要算哪些点 dots、哪些面 faces。first 是能收的那些，最上面 TOP 圈和脚尖那一点不收。
    const work=some=>{
      const dots=Uint32Array.from(some).sort(),faces=index.map((i,k)=>some.has(i)?k/3|0:-1).filter(t=>t>=0)
      return {dots,first:dots.filter(i=>i>=TOP*stitches&&i<count-1),faces:Uint32Array.from(new Set(faces))}
    }
    const ankle=new Set([...held.keys()].filter(i=>held[i]<1))
    for(let n=0;n<NEAR;n++)for(const i of [...ankle])for(const k of near.subarray(4*i,4*i+4))if(k>=0)ankle.add(k)
    const bind=boneInverses[own].clone().multiply(long.bindMatrix),free=bind.clone().invert()
    feet[side]={bone,foot:bones[own],inside,whole,peek,cloth,plain:Float32Array.from(points),snug,held,fit,sign,near,grasp,far:new Float32Array(count),firm:new Float64Array(count),at:new Float32Array(3*count),last:new Float64Array(27).fill(NaN),every:work(new Set(held.keys())),some:work(ankle),on:false,bind,free,calf:boneInverses[shin].clone().multiply(long.bindMatrix),
      strap:V(sign*.367,-3.12,.60).applyMatrix4(bind),rest:bones[own].getWorldQuaternion(new T.Quaternion()),scale:bones[own].getWorldScale(V())}
  }
  const target=new T.Matrix4(),size=V(),spot=V(),turn=new T.Matrix4(),flex=new T.Matrix4(),blend=new T.Matrix4(),home=new T.Matrix4(),unit=root.scale.x
  const ankles=[[.367,-2.75,.08],[.367,-2.75,.49],[.16,-2.75,.286]],now=new Float64Array(27)
  // 每一格要算两千多个点，直接读写数组，不经过 three 的取数函数，不然光取数就要两三毫秒。
  const pick=(from,j)=>{spot.x=from[j];spot.y=from[j+1];spot.z=from[j+2];return spot}
  const put=(to,j)=>{to[j]=spot.x;to[j+1]=spot.y;to[j+2]=spot.z}
  const moved=({elements:e})=>{
    const {x,y,z}=spot
    spot.x=e[0]*x+e[4]*y+e[8]*z+e[12];spot.y=e[1]*x+e[5]*y+e[9]*z+e[13];spot.z=e[2]*x+e[6]*y+e[10]*z+e[14]
  }
  // 袜子每个点先照脚和小腿走到鞋里的位置，戳出去的收回来，再换算回脚上。on 是鞋还穿在脚上。
  const squeeze=(f,on,grip,out,wide)=>{
    const {cloth,plain,snug,held,fit,sign,near,grasp,far,firm,at,last}=f,{position,normal}=cloth.attributes,p=position.array,count=held.length
    // 小腿相对脚动了多少，看脚踝前后左右三个点。脚整个出来以后，和鞋在哪儿、脚踝怎么弯都没有关系了。
    now.fill(0)
    if(grip){now.set(turn.elements);ankles.forEach(([x,y,z],k)=>{spot.set(sign*x,y,z);moved(flex);put(now,16+3*k)})}
    now[25]=grip;now[26]=out
    if(now.every((x,k)=>Math.abs(x-last[k])<(on&&k>15&&k<25?STILL:1e-6)))return
    last.set(now)
    const {dots,first,faces}=on&&f.on?f.some:f.every
    f.on=on
    for(const i of dots)for(let k=3*i;k<3*i+3;k++)p[k]=snug[k]+(plain[k]-snug[k])*out
    if(grip){
      const flare=FLARE+wide+6*(1-grip)**2
      const placed=i=>{
        if(held[i]===1)return turn
        for(let k=0;k<16;k++)blend.elements[k]=mix(flex.elements[k],turn.elements[k],held[i])
        return blend
      }
      for(const i of dots){
        pick(p,3*i);moved(placed(i))
        spot.x*=sign
        far[i]=grasp[i]?1+grasp[i]*max(0,fit.over(spot,flare)-1):1
        put(at,3*i)
      }
      // 一处被收进去，四周也跟着缓缓地往里走，袜面上不留一道道棱。
      for(let n=0;n<EASE;n++)for(const i of first){
        const k=4*i,mean=(far[near[k]]+far[near[k+1]]+far[near[k+2]]+far[near[k+3]])/4
        if(mean>far[i])far[i]=mean
      }
      for(const i of dots)if(far[i]>1){fit.pull(pick(at,3*i),far[i]);put(at,3*i)}
      // 收过的地方再熨平，熨出去的收回来。
      for(const i of first)firm[i]=.7*smooth(far[i],1,1.05)
      for(let n=0;n<IRON;n++)for(const i of first){
        const w=firm[i]
        if(!w)continue
        const a=3*near[4*i],b=3*near[4*i+1],c=3*near[4*i+2],d=3*near[4*i+3],j=3*i
        spot.x=mix(at[j],(at[a]+at[b]+at[c]+at[d])/4,w);spot.y=mix(at[j+1],(at[a+1]+at[b+1]+at[c+1]+at[d+1])/4,w);spot.z=mix(at[j+2],(at[a+2]+at[b+2]+at[c+2]+at[d+2])/4,w)
        const over=grasp[i]*(fit.over(spot,flare)-1)
        if(over>0)fit.pull(spot,1+over)
        put(at,j)
      }
      home.copy(turn).invert()
      for(const i of dots){
        if(far[i]===1)continue
        pick(at,3*i).x*=sign
        moved(held[i]===1?home:placed(i).invert());put(p,3*i)
      }
    }
    position.needsUpdate=true
    smoothNormals(normal.array,p,cloth.index.array,faces,dots)
    normal.needsUpdate=true
  }
  return left=>{
    for(const side of ['L','R']){
      const f=feet[side],{bone,foot,rest,scale,strap}=f,at=left?.[side]
      f.whole.visible=f.inside.visible=!!at
      f.peek.visible=!at
      let away=0
      if(at){
        target.compose(at.position,rotate(at.pitch,at.yaw,at.roll??0).multiply(rest),size.copy(scale).multiplyScalar(root.scale.x/unit))
        foot.updateWorldMatrix(true,false)
        target.premultiply(foot.matrixWorld.clone().invert()).decompose(bone.position,bone.quaternion,bone.scale)
        away=spot.copy(strap).applyMatrix4(target).distanceTo(strap)*foot.getWorldScale(size).x
        turn.multiplyMatrices(f.free,target).multiply(f.bind).invert()
      }else{bone.position.set(0,0,0);bone.quaternion.identity();bone.scale.set(1,1,1);turn.identity()}
      foot.updateMatrix()
      flex.copy(foot.matrix).invert().multiply(f.calf).premultiply(f.free).premultiply(turn)
      squeeze(f,!at,at?at.grip??1:1,smooth(away,.002,.045),.7*smooth(away,.09,.125))
    }
  }
}
