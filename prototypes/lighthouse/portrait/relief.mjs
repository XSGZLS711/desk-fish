// 头发一绺一绺，哪里鼓、哪里是缝，从网格上量出来：把表面反复抹平，再和原来的比，高出来的是鼓，凹下去的是缝。模型不用改。
// 法线也按抹平前后的差别多拧一点，一绺一绺更圆，灯从哪边来都看得出来。做法照 Cignoni 等《A simple Normal Enhancement technique for Interactive Non-photorealistic Renderings》（2005）。
// https://vcg.isti.cnr.it/Publications/2005/CST05
import * as T from 'three'

// 离得多近的顶点当成一个（模型的单位，一格二十厘米）。模型上原来的眉毛抹平以后，那里挤着一堆碎片，不并起来会留下几道暗印。
const CLOSE=.024
// 一共抹几遍，头几遍只为去掉毛刺。高低差多少算满，法线多拧几倍，拧多了一绺一绺像捏出来的塑料。
const ROUNDS=7,CLEAN=2,DEEP=.016,TWIST=1.1
// 量出来的鼓和缝自己再抹几遍。每一片的边上另外顺着边抹，那里的朝向常常隔一个顶点就换，不抹会从边上拉出一块方的亮斑。
const SOFT=2,RIM=24

/** 量一块头发的网格。每个顶点多记一个 cleft：最鼓的地方是 -1，缝里是 1。 */
export function carve(geometry){
  const {position,normal,lockAt}=geometry.attributes,corners=geometry.index.array,n=position.count
  // 刘海和两鬓已经是一绺一绺分开的发片（desktop3d/tresses.mjs），本来就是圆的：正中最鼓，两边是缝，不用再量。
  if(lockAt?.getX(0)){
    geometry.setAttribute('cleft',new T.BufferAttribute(Float32Array.from({length:n},(_,i)=>1.5*lockAt.getZ(i)**2-.6),1))
    return
  }
  const cell=x=>Math.round(x/CLOSE)+4096,seen=new Map(),own=new Int32Array(n)
  for(let i=0;i<n;i++){
    const key=(cell(position.getX(i))*8192+cell(position.getY(i)))*8192+cell(position.getZ(i))
    if(!seen.has(key))seen.set(key,seen.size)
    own[i]=seen.get(key)
  }
  // 每一处六个数，位置和法线一起抹。
  const many=new Uint16Array(seen.size),pairs=[],used=new Map()
  let flat=new Float32Array(6*seen.size),clean
  for(let i=0;i<n;i++){
    const at=[position.getX(i),position.getY(i),position.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i)]
    for(let k=0;k<6;k++)flat[6*own[i]+k]+=at[k]
    many[own[i]]++
  }
  flat=flat.map((x,k)=>x/many[k/6|0])
  for(let i=0;i<corners.length;i+=3){
    const a=own[corners[i]],b=own[corners[i+1]],c=own[corners[i+2]],whole=a!==b&&b!==c&&c!==a
    for(const [from,to] of [[a,b],[b,c],[c,a]]){
      if(from===to)continue
      const edge=Math.min(from,to)*seen.size+Math.max(from,to)
      pairs.push(from,to)
      if(whole)used.set(edge,(used.get(edge)??0)+1)
    }
  }
  // 只挨着一个三角面的棱，就是这一片的边。顶点并起来以后压成一条线的三角面不算数。
  const rim=[...used].flatMap(([edge,times])=>times===1?[edge/seen.size|0,edge%seen.size]:[]),onRim=new Set(rim)
  // 每一处和连着的几处取平均。一处占 wide 个数。
  const blur=(now,wide,links=pairs)=>{
    const sum=now.slice(),count=new Uint16Array(seen.size).fill(1)
    for(let p=0;p<links.length;p+=2){
      const a=wide*links[p],b=wide*links[p+1]
      count[links[p]]++;count[links[p+1]]++
      for(let k=0;k<wide;k++){sum[a+k]+=now[b+k];sum[b+k]+=now[a+k]}
    }
    return sum.map((x,k)=>x/count[k/wide|0])
  }
  for(let round=1;round<=ROUNDS;round++){
    flat=blur(flat,6)
    if(round===CLEAN)clean=flat
  }
  // 抹平以后挪开多少：高低沿着法线量，法线照挪开的反方向多拧一点。前三个数是新的法线，第四个是缝。
  // 边上少一半邻居，朝向量不准，用抹平了的。
  const up=new T.Vector3(),off=new T.Vector3(),gone=k=>off.set(flat[k]-clean[k],flat[k+1]-clean[k+1],flat[k+2]-clean[k+2])
  let shape=new Float32Array(4*seen.size)
  for(let at=0;at<seen.size;at++){
    const edge=onRim.has(at)
    up.fromArray(edge?flat:clean,6*at+3).normalize()
    shape[4*at+3]=T.MathUtils.clamp(gone(6*at).dot(up)/DEEP,-1,1)
    if(!edge)up.addScaledVector(gone(6*at+3),-TWIST).normalize()
    up.toArray(shape,4*at)
  }
  for(let round=0;round<RIM;round++)shape=blur(shape,4,rim)
  let deep=shape.filter((_,k)=>k%4===3)
  for(let round=0;round<SOFT;round++)deep=blur(deep,1)
  const cleft=new Float32Array(n),round=normal.clone()
  for(let i=0;i<n;i++){
    cleft[i]=deep[own[i]]
    up.fromArray(shape,4*own[i]).normalize()
    round.setXYZ(i,up.x,up.y,up.z)
  }
  // 原来的眉毛抹平以后（desktop3d/unbrow.mjs）留下些碎片，自己量不准，比旁边深一块。缝和朝向照补它的那几个顶点来，那几个多半也是抹平过的，要多走几遍才和旁边接得上。
  for(let again=0;again<8;again++)for(const [i,from] of geometry.userData.filled??[]){
    const mix=get=>from.reduce((sum,[at,w])=>sum+w*get(at),0)
    up.set(mix(at=>round.getX(at)),mix(at=>round.getY(at)),mix(at=>round.getZ(at))).normalize()
    round.setXYZ(i,up.x,up.y,up.z)
    cleft[i]=mix(at=>cleft[at])
  }
  geometry.setAttribute('cleft',new T.BufferAttribute(cleft,1))
  geometry.setAttribute('normal',round)
}
