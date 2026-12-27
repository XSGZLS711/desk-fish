// 头发一绺一绺，哪里鼓、哪里是缝，从网格上量出来：把表面反复抹平，再和原来的比，高出来的是鼓，凹下去的是缝。模型不用改。
// 法线也按抹平前后的差别多拧一点，一绺一绺更圆，灯从哪边来都看得出来。做法照 Cignoni 等《A simple Normal Enhancement technique for Interactive Non-photorealistic Renderings》（2005）。
// https://vcg.isti.cnr.it/Publications/2005/CST05
import * as T from 'three'

// 离得多近的顶点当成一个（模型的单位，一格二十厘米）。模型上原来的眉毛抹平以后，那里挤着一堆碎片，不并起来会留下几道暗印。
const CLOSE=.024
// 一共抹几遍，头几遍只为去掉毛刺。高低差多少算满，法线多拧几倍，拧多了一绺一绺像捏出来的塑料。
const ROUNDS=7,CLEAN=2,DEEP=.016,TWIST=1.1
// 量出来的鼓和缝自己再抹几遍。每一片的边上另外顺着边抹，那里的朝向常常隔一个顶点就换，不抹会从边上拉出一块方的亮斑。
const SOFT=2,RIM=12

/** 量一块头发的网格。每个顶点多记一个 cleft：最鼓的地方是 -1，缝里是 1。 */
export function carve(geometry){
  const {position,normal}=geometry.attributes,corners=geometry.index.array,n=position.count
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
  for(let i=0;i<corners.length;i++){
    const a=own[corners[i]],b=own[corners[i%3<2?i+1:i-2]]
    if(a===b)continue
    const edge=Math.min(a,b)*seen.size+Math.max(a,b)
    pairs.push(a,b)
    used.set(edge,(used.get(edge)??0)+1)
  }
  // 只挨着一个三角面的棱，就是这一片的边。
  const rim=[...used].flatMap(([edge,times])=>times===1?[edge/seen.size|0,edge%seen.size]:[])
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
  const up=new T.Vector3(),off=new T.Vector3(),gone=k=>off.set(flat[k]-clean[k],flat[k+1]-clean[k+1],flat[k+2]-clean[k+2])
  let shape=new Float32Array(4*seen.size)
  for(let at=0;at<seen.size;at++){
    up.fromArray(clean,6*at+3).normalize()
    shape[4*at+3]=T.MathUtils.clamp(gone(6*at).dot(up)/DEEP,-1,1)
    up.addScaledVector(gone(6*at+3),-TWIST).normalize().toArray(shape,4*at)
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
  geometry.setAttribute('cleft',new T.BufferAttribute(cleft,1))
  geometry.setAttribute('normal',round)
}
