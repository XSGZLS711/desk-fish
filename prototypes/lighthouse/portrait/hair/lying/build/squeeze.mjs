// 每一刻的格子是三千多个数，七趟加起来一千多格。它们其实只在几十个样子之间变，所以只存这些样子，和每一格各用多少。
import {jacobi} from '../../../../motion/studio/quilt/build/squeeze.mjs'
import {count,read} from '../cage.mjs'
const {sqrt,abs,max,min,round,floor,hypot}=Math
// 存多少个样子。前 FINE 个用得多，存成十六位，其余的八位。
const SHAPES=128,FINE=16
// 找样子时不用每格都看：头发动得快的地方看得密，差不到 STILL 米（各结点平均）的跳过。往里、往外走一格的那六个数还要乘上离中间一层多远，只算四成。
const STILL=.006,THIN=.4
const size=9*count,weight=Float64Array.from({length:size},(_,i)=>i%9<3?1:THIN)
const dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s}
const top=x=>{let m=0;for(const y of x)m=max(m,abs(y));return m||1}
/** 只要前 want 个主方向：均匀挑几列起头，反复乘上去、理成互相垂直的，最后在这个小空间里用 jacobi 算准。整张一起转要慢二十倍。 */
export function leading(gram,want){
  const n=gram.length,m=min(n,want+32)
  let q=Array.from({length:m},(_,k)=>gram[floor(k*n/m)])
  const times=x=>gram.map(row=>dot(row,x))
  for(let turn=0;turn<10;turn++){
    q=q.map(times)
    for(let a=0;a<m;a++){
      for(let twice=0;twice<2;twice++)for(let b=0;b<a;b++){const c=dot(q[a],q[b]);for(let i=0;i<n;i++)q[a][i]-=c*q[b][i]}
      const long=sqrt(dot(q[a],q[a]))||1
      for(let i=0;i<n;i++)q[a][i]/=long
    }
  }
  const high=q.map(times),{values,v}=jacobi(q.map(x=>Float64Array.from(high,y=>dot(x,y))),m)
  return {values,v:Array.from({length:n},(_,i)=>Float64Array.from({length:m},(_,k)=>{let s=0;for(let j=0;j<m;j++)s+=q[j][i]*v[j][k];return s}))}
}
/**
 * takes 是每一趟从第几秒起（from）、一格一格的 moves（每个结点比跟着头走多挪多少）和 head（头的矩阵，去掉最后一行）。
 * middle 是每个结点那一处头发中间一层离脖子多远，points 是头发上的点，量压完差多少用。
 */
export function squeeze({fps,takes,middle,points}){
  const reels={},frames=[]
  for(const [name,take] of Object.entries(takes)){
    reels[name]=[frames.length,take.frames.length,+take.from.toFixed(5)]
    frames.push(...take.frames)
  }
  const flat=frames.map(({moves})=>Float64Array.from(moves,(x,i)=>x*weight[i])),seen=[]
  for(const x of flat){
    const last=seen.at(-1)
    let d=last?0:Infinity
    if(last)for(let i=0;i<size;i++)d+=(x[i]-last[i])**2
    if(d>count*STILL**2)seen.push(x)
  }
  const n=seen.length
  const gram=seen.map(()=>new Float64Array(n))
  for(let p=0;p<n;p++)for(let q=p;q<n;q++)gram[p][q]=gram[q][p]=dot(seen[p],seen[q])
  const {values,v}=leading(gram,SHAPES),order=[...values.keys()].sort((a,b)=>values[b]-values[a]).slice(0,SHAPES)
  const shapes=order.map(k=>{
    const b=new Float64Array(size),s=1/sqrt(values[k])
    seen.forEach((x,f)=>{const c=v[f][k]*s;for(let i=0;i<size;i++)b[i]+=c*x[i]})
    return b
  })
  const use=frames.map(({head},f)=>[...shapes.map(b=>dot(flat[f],b)),...head]),wide=SHAPES+12
  for(const b of shapes)for(let i=0;i<size;i++)b[i]/=weight[i]
  const scale=shapes.map(top),most=[...Array(wide).keys()].map(c=>top(use.map(row=>row[c]))),tidy=x=>+x.toPrecision(7)
  const packed=[Int16Array.from(use.flat(),(x,i)=>round(x/most[i%wide]*32767)),
    ...shapes.map((b,k)=>k<FINE?Int16Array.from(b,x=>round(x/scale[k]*32767)):Int8Array.from(b,x=>round(x/scale[k]*127)))]
  // 照页面里的办法还原一遍，看头发上每一点差多少。
  const [rows,...coarse]=packed,off=new Float64Array(size),d=[0,0,0]
  let worst=0,sum=0
  frames.forEach(({moves},f)=>{
    for(let i=0;i<size;i++)off[i]=-moves[i]
    coarse.forEach((b,k)=>{const c=rows[f*wide+k]/32767*most[k]*scale[k]/(k<FINE?32767:127);for(let i=0;i<size;i++)off[i]+=c*b[i]})
    for(const p of points){read(...p,middle,off,d);const e=hypot(...d);worst=max(worst,e);sum+=e*e}
  })
  const bytes=Buffer.concat(packed.map(x=>Buffer.from(x.buffer)))
  const text=`// build/bake.mjs 算出来的，不要手改。头发每一刻的格子是 ${SHAPES} 个样子按比例加起来，见 build/squeeze.mjs。
export const fps=${fps},fine=${FINE}
// 每一趟从第几格起、一共几格、头一格是第几秒。
export const reels=${JSON.stringify(reels)}
export const middle=${JSON.stringify([...middle].map(x=>+x.toFixed(5)))}
export const scale=${JSON.stringify(scale.map(tidy))}
export const most=${JSON.stringify(most.map(tidy))}
export const data='${bytes.toString('base64')}'
`
  return {text,note:`${frames.length} 格（看了 ${n} 格）压成 ${SHAPES} 个样子，头发上最多差 ${(worst*1000).toFixed(1)} 毫米，平均差 ${(1000*sqrt(sum/frames.length/points.length)).toFixed(2)} 毫米，文件 ${(text.length/1024).toFixed(0)} KB`}
}
