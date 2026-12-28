// 从一个方向看过去，几件东西谁在外面。每件东西一张深度图，三毫米一格，和画面上看到的先后一样。
// 用来找穿模：该在里面的东西跑到了外面，外面那层就贴在它后头不远。
import {T} from '../motion/model-test.mjs'
const {ceil,floor,max,min,abs}=Math
const STEP=.003,SIZE=230,v=new T.Vector3()
/** 一件东西的所有网格此刻在屋里的位置。骨骼网格照蒙皮以后的样子，家具照压过以后的样子。 */
export function solid(meshes){
  const parts=meshes.map(mesh=>{
    const {position}=mesh.geometry.attributes,index=mesh.geometry.index?.array??Uint32Array.from({length:position.count},(_,i)=>i)
    return {mesh,index,at:new Float32Array(3*position.count)}
  })
  return {parts,refresh(){
    for(const {mesh,at} of parts){
      const {position}=mesh.geometry.attributes
      mesh.skeleton?.update()
      for(let i=0;i<position.count;i++)(mesh.isSkinnedMesh?mesh.getVertexPosition(i,v):v.fromBufferAttribute(position,i)).applyMatrix4(mesh.matrixWorld).toArray(at,3*i)
    }
    return this
  }}
}
/** toward 是从东西指向眼睛的方向，middle 是画面正中。返回的 shot 给一件东西拍一张深度图，越近的数越大。 */
export function camera(toward,middle){
  const d=toward.clone().normalize(),a=(abs(d.y)>.99?new T.Vector3(1,0,0):new T.Vector3(0,1,0).cross(d)).normalize(),b=d.clone().cross(a)
  const left=middle.dot(a)-SIZE*STEP/2,low=middle.dot(b)-SIZE*STEP/2
  return {
    shot(thing){
      const map=new Float32Array(SIZE*SIZE).fill(-Infinity)
      for(const {index,at} of thing.parts){
        const n=at.length/3,x=new Float32Array(n),y=new Float32Array(n),z=new Float32Array(n)
        for(let i=0;i<n;i++){
          const p=at[3*i],q=at[3*i+1],r=at[3*i+2]
          x[i]=(p*a.x+q*a.y+r*a.z-left)/STEP;y[i]=(p*b.x+q*b.y+r*b.z-low)/STEP;z[i]=p*d.x+q*d.y+r*d.z
        }
        for(let t=0;t<index.length;t+=3){
          const i=index[t],j=index[t+1],k=index[t+2],x0=max(0,ceil(min(x[i],x[j],x[k]))),x1=min(SIZE-1,floor(max(x[i],x[j],x[k]))),y0=max(0,ceil(min(y[i],y[j],y[k]))),y1=min(SIZE-1,floor(max(y[i],y[j],y[k])))
          if(x0>x1||y0>y1)continue
          const whole=(y[j]-y[k])*(x[i]-x[k])+(x[k]-x[j])*(y[i]-y[k])
          if(abs(whole)<1e-9)continue
          for(let q=y0;q<=y1;q++)for(let p=x0;p<=x1;p++){
            const e=((y[j]-y[k])*(p-x[k])+(x[k]-x[j])*(q-y[k]))/whole,f=((y[k]-y[i])*(p-x[k])+(x[i]-x[k])*(q-y[k]))/whole
            if(e<-1e-5||f<-1e-5||e+f>1.00001)continue
            const deep=e*z[i]+f*z[j]+(1-e-f)*z[k]
            if(deep>map[q*SIZE+p])map[q*SIZE+p]=deep
          }
        }
      }
      return map
    },
    // 图上一格在屋里哪儿。
    spot:(k,deep)=>a.clone().multiplyScalar(left+k%SIZE*STEP).addScaledVector(b,low+floor(k/SIZE)*STEP).addScaledVector(d,deep),
  }
}
/** inner 该在 outer 里面。它跑到外面、两层相隔 least 到 most 米的地方一共多少平方厘米，最多高出多少，在哪一格。 */
export function peek(inner,outer,least=.0015,most=.025){
  let n=0,high=0,cell=-1,all=0
  for(let k=0;k<inner.length;k++){
    if(outer[k]===-Infinity)continue
    all++
    const up=inner[k]-outer[k]
    if(up<least||up>most)continue
    n++
    if(up>high){high=up;cell=k}
  }
  return {area:n*STEP*STEP*1e4,high,cell,share:n/max(1,all)}
}
/** 几张图叠起来，每一格留最近的。 */
export const front=(...maps)=>maps.reduce((all,map)=>{for(let k=0;k<all.length;k++)if(map[k]>all[k])all[k]=map[k];return all},new Float32Array(SIZE*SIZE).fill(-Infinity))
