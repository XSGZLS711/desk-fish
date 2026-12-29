// 裙子底下的打底裤，和裙子一个颜色。腿的模型只做到大腿根，两半之间豁着口，她在床上抬腿转身时从正前方看得见断口。
// 左右各织一只裤腿，从腰一圈一圈织到裙边上面，两只在正中间贴着，合起来就是一条。
import * as T from 'three'
const {sin,cos,atan2,PI,max,min}=Math
const {smoothstep:smooth,lerp:mix}=T.MathUtils
// 都是模型站直时的坐标，一个单位合 20 厘米。TOP 是腰，LOW 是裤脚，两条腿在 FORK 这个高度分开，THICK 是比腿粗多少。
const TOP=-.80,LOW=-1.80,FORK=-1.50,THICK=.010
// 身后正中间那道裤缝往里收多少。弯腰时裙子在这里贴得最紧。
const SEAM=.024
// 织几圈。每一圈挨着正中那一面几针，朝外几针。
const ROUNDS=21,WALL=8,SIDE=22,RING=WALL+SIDE
const names={L:'10__左腿',R:'12__右腿'}
// 在 y 这个高度横着切一刀，切口上的点。右腿翻到左边来，两只裤腿织得一样。
function slice({index,attributes:{position:p}},sign,y){
  const out=[]
  for(let i=0;i<index.count;i+=3)for(let k=0;k<3;k++){
    const a=index.getX(i+k),b=index.getX(i+(k+1)%3),u=p.getY(a)-y,v=p.getY(b)-y
    if(u<0!==v<0)out.push([sign*mix(p.getX(a),p.getX(b),u/(u-v)),mix(p.getZ(a),p.getZ(b),u/(u-v))])
  }
  return out
}
// 切口外面绷一圈，凹进去的地方不管。从中间朝 way 看，这一圈有多远。
const ways=Array.from({length:32},(_,i)=>2*PI*i/32)
function around(points,joined){
  const range=k=>[min(...points.map(p=>p[k])),max(...points.map(p=>p[k]))],[near,wide]=range(0),[back,front]=range(1)
  const x=((joined?0:near)+wide)/2,z=(back+front)/2,all=joined?points.concat(points.map(([a,b])=>[-a,b])):points
  const reach=ways.map(w=>max(...all.map(p=>(p[0]-x)*cos(w)+(p[1]-z)*sin(w))))
  // 分叉以上到正中间为止。那一面的前后两个角在哪个方向。
  const corner=s=>ways.reduce((least,w,i)=>s*sin(w)>1e-6?min(least,(reach[i]+x*cos(w))/(s*sin(w))):least,Infinity)
  return {x,z,front:atan2(corner(1),-x),back:-atan2(corner(-1),-x),
    far:way=>ways.reduce((least,w,i)=>{const c=cos(way-w);return c>1e-6?min(least,reach[i]/c):least},joined&&cos(way)<-1e-6?-x/cos(way):Infinity)}
}
function knit(legs){
  const rounds=Array.from({length:ROUNDS},(_,k)=>{
    const y=mix(TOP,LOW,k/(ROUNDS-1)),joined=y>FORK
    return {y,joined,...around([...slice(legs.L,1,y),...slice(legs.R,-1,y)],joined)}
  })
  const fork=rounds.findLast(r=>r.joined),net=rounds.map(r=>{
    const {front,back}=r.joined?r:fork
    return Array.from({length:RING},(_,i)=>{
      const wall=i>SIDE,way=i<=SIDE?mix(back,front,i/SIDE):mix(front,back+2*PI,(i-SIDE)/WALL),far=r.far(way)+(r.joined&&wall?0:THICK)
      const x=max(0,r.x+far*cos(way)),z=r.z+far*sin(way)
      return [x,r.y,z+(r.joined&&sin(way)<0?SEAM*(1-smooth(x,0,.18)):0)]
    })
  })
  // 上下两圈匀一匀，腿上的坑洼不带过来。
  const even=net.map((ring,k)=>ring.map((p,i)=>k&&k<ROUNDS-1?p.map((c,n)=>(net[k-1][i][n]+2*c+net[k+1][i][n])/4):p))
  // 裤脚往里折一道边，贴到腿上。
  const {x,z}=rounds.at(-1)
  even.push(even.at(-1).map(p=>[mix(p[0],x,.12),p[1],mix(p[2],z,.12)]))
  return even
}
/** 给她穿上。腿的形状定了以后、裙子上身以前调用。 */
export function dressLegs(root){
  if(root.getObjectByName('打底裤_左'))return
  const skins=Object.fromEntries(Object.entries(names).map(([side,name])=>[side,root.getObjectByName(name)]))
  const net=knit({L:skins.L.geometry,R:skins.R.geometry}),cloth=root.getObjectByName('24__裙底内衬'),dye=cloth.geometry.attributes.color
  const tint=[0,1,2].map(k=>{let sum=0;for(let i=0;i<dye.count;i++)sum+=dye.getComponent(i,k);return sum/dye.count})
  for(const [side,skin] of Object.entries(skins)){
    const sign=side==='L'?1:-1,{skeleton,geometry}=skin,{position,skinIndex,skinWeight}=geometry.attributes,hips=skeleton.bones.findIndex(b=>b.name==='Hips')
    const at=net.flat().map(([x,y,z])=>[sign*x,y,z]),index=[],joints=[],weights=[]
    for(let k=0;k+1<net.length;k++)for(let i=0;i<RING;i++){
      const a=k*RING+i,b=k*RING+(i+1)%RING,c=a+RING,d=b+RING
      index.push(...sign>0?[a,b,c,b,d,c]:[a,c,b,b,c,d])
    }
    const flesh=Array.from({length:position.count},(_,i)=>[i,position.getX(i),position.getY(i),position.getZ(i)])
    let level=null,beside=[]
    for(const [x,y,z] of at){
      if(level!==y){level=y;beside=flesh.filter(p=>Math.abs(p[2]-y)<.15)}
      // 跟着最近几处的皮肤走。正中间那一面跟着胯，两条腿张开时不会裂开。
      const near=beside.map(([i,a,b,c])=>[i,(a-x)**2+(b-y)**2+(c-z)**2]).sort((a,b)=>a[1]-b[1]).slice(0,6)
      const bag=new Map(),middle=(1-smooth(Math.abs(x),.02,.22))*smooth(y,FORK-.10,FORK+.08)
      for(const [i,d] of near)for(let k=0;k<4;k++){const j=skinIndex.getComponent(i,k),w=skinWeight.getComponent(i,k)/(d+1e-4);if(w)bag.set(j,(bag.get(j)??0)+w)}
      const all=[...bag.values()].reduce((a,b)=>a+b)
      for(const [j,w] of bag)bag.set(j,w/all*(1-middle))
      bag.set(hips,(bag.get(hips)??0)+middle)
      const top=[...bag].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=top.reduce((s,[,w])=>s+w,0)
      for(let k=0;k<4;k++){joints.push(top[k]?.[0]??0);weights.push((top[k]?.[1]??0)/sum)}
    }
    const piece=new T.BufferGeometry()
    piece.setAttribute('position',new T.Float32BufferAttribute(at.flat(),3))
    piece.setAttribute('color',new T.Float32BufferAttribute(at.flatMap(()=>tint),3))
    piece.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4))
    piece.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
    piece.setIndex(index);piece.computeVertexNormals()
    const mesh=new T.SkinnedMesh(piece,cloth.material)
    mesh.name='打底裤_'+(side==='L'?'左':'右')
    mesh.userData.as=skin.name
    mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true
    mesh.position.copy(skin.position);mesh.quaternion.copy(skin.quaternion);mesh.scale.copy(skin.scale)
    skin.parent.add(mesh)
    mesh.bind(skeleton,skin.bindMatrix)
    // 裤子里头的皮肤不画了。
    const kept=[],old=geometry.index
    for(let i=0;i<old.count;i+=3)if([0,1,2].some(k=>position.getY(old.getX(i+k))<LOW+.05))for(let k=0;k<3;k++)kept.push(old.getX(i+k))
    geometry.setIndex(kept)
  }
}
