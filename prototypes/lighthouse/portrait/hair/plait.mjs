// 脑后的两条细辫，每条三股软绳绕着走（build/braids.py）。每股是一排排围成圈的点，一圈接一圈从耳后排到扎点。
// 照刘海发片的样子（desktop3d/tresses.mjs）给每个点记上 lockAt：第几股、走了几成、横着在哪、这里多宽。发丝顺着每一股画，两股交叠的地方暗下去，就不再是光滑的管子。
import * as T from 'three'

const {abs,max,min}=Math
// 头的正中，模型的单位。
const SKULL=new T.Vector3(0,1.38,.32)

/** 给发辫的网格记上 lockAt。要在量缝、量走向以前做。 */
export function plait(geometry){
  const {index,attributes:{position}}=geometry,n=position.count,lockAt=new T.BufferAttribute(new Float32Array(4*n),4)
  // 哪几个点连着是一股，一圈有几个点：每一股头一个三角面跨着两圈，差的就是一圈。
  const spans=new Int32Array(n+1),round=new Map()
  for(let i=0;i<index.count;i+=3){
    const at=[0,1,2].map(k=>index.getX(i+k)),low=min(...at),high=max(...at)
    spans[low+1]++;spans[high+1]--
    if(!round.has(low))round.set(low,high-low)
  }
  const starts=[]
  for(let i=0,open=0;i<n;i++)if(!(open+=spans[i]))starts.push(i)
  const spot=i=>new T.Vector3().fromBufferAttribute(position,i)
  starts.forEach((start,rope)=>{
    const wide=round.get(start),rows=((starts[rope+1]??n)-start)/wide
    // 一圈的头尾是同一处，正中只算一次。
    const ring=r=>Array.from({length:wide},(_,k)=>spot(start+r*wide+k)),core=Array.from({length:rows},(_,r)=>ring(r).slice(1).reduce((sum,p)=>sum.add(p),new T.Vector3()).divideScalar(wide-1))
    for(let r=0;r<rows;r++){
      const along=core[min(rows-1,r+1)].clone().sub(core[max(0,r-1)]),side=along.cross(core[r].clone().sub(SKULL)).normalize()
      const across=ring(r).map(p=>p.sub(core[r]).dot(side)),half=max(...across.map(abs))
      across.forEach((x,k)=>lockAt.setXYZW(start+r*wide+k,rope+1,r/(rows-1),x/half,2*half))
    }
  })
  geometry.setAttribute('lockAt',lockAt)
}
