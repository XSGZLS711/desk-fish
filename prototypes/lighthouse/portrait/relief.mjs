// 头发一绺一绺，哪里鼓、哪里是缝，从网格上量出来：把表面反复抹平，再和原来的比，高出来的是鼓，凹下去的是缝。模型不用改。
// 法线也按抹平前后的差别多拧一点，一绺一绺更圆，灯从哪边来都看得出来。做法照 Cignoni 等《A simple Normal Enhancement technique for Interactive Non-photorealistic Renderings》（2005）。
// https://vcg.isti.cnr.it/Publications/2005/CST05
import * as T from 'three'

// 离得多近的顶点当成一个（模型的单位，一格二十厘米）。模型上原来的眉毛抹平以后，那里挤着一堆碎片，不并起来会留下几道暗印。
const CLOSE=.024
// 一共抹几遍，头几遍只为去掉毛刺。高低差多少算满，法线多拧几倍。
const ROUNDS=7,CLEAN=2,DEEP=.016,TWIST=1.6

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
  const many=new Uint16Array(seen.size),links=new Uint16Array(seen.size).fill(1),pairs=[]
  let flat=new Float32Array(6*seen.size),clean
  for(let i=0;i<n;i++){
    const at=[position.getX(i),position.getY(i),position.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i)]
    for(let k=0;k<6;k++)flat[6*own[i]+k]+=at[k]
    many[own[i]]++
  }
  flat=flat.map((x,k)=>x/many[k/6|0])
  for(let i=0;i<corners.length;i++){
    const a=own[corners[i]],b=own[corners[i%3<2?i+1:i-2]]
    if(a!==b){pairs.push(a,b);links[a]++;links[b]++}
  }
  for(let round=1;round<=ROUNDS;round++){
    const sum=flat.slice()
    for(let p=0;p<pairs.length;p+=2){
      const a=6*pairs[p],b=6*pairs[p+1]
      for(let k=0;k<6;k++){sum[a+k]+=flat[b+k];sum[b+k]+=flat[a+k]}
    }
    flat=sum.map((x,k)=>x/links[k/6|0])
    if(round===CLEAN)clean=flat
  }
  const cleft=new Float32Array(n),round=normal.clone(),up=new T.Vector3(),off=new T.Vector3()
  for(let i=0;i<n;i++){
    const k=6*own[i],gone=k=>off.set(flat[k]-clean[k],flat[k+1]-clean[k+1],flat[k+2]-clean[k+2])
    up.fromArray(clean,k+3).normalize()
    cleft[i]=T.MathUtils.clamp(gone(k).dot(up)/DEEP,-1,1)
    up.addScaledVector(gone(k+3),-TWIST).normalize()
    round.setXYZ(i,up.x,up.y,up.z)
  }
  geometry.setAttribute('cleft',new T.BufferAttribute(cleft,1))
  geometry.setAttribute('normal',round)
}
