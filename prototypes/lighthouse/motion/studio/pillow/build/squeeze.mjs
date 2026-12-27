// 枕头每一刻是一千多个点。它们其实只在几十个样子之间变，所以只存这些样子，和每一格各用多少。
import {leading} from '../../../../portrait/hair/lying/build/squeeze.mjs'
import {count} from '../nodes.mjs'
const {sqrt,abs,max,round,floor}=Math
// 存多少个样子。前 FINE 个用得多，存成十六位，其余的八位。
const SHAPES=48,FINE=12
// 找样子时差不到 STILL 米（各点平均）的格子跳过，不然停着的那些占了大头。
const STILL=.0006
const size=3*count
const dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s},top=x=>{let m=0;for(const y of x)m=max(m,abs(y));return m||1}
/** takes 是每一趟从第几秒起（from）和一格一格的点（frames），rest 是没人枕时的样子。 */
export function squeeze({fps,takes,rest}){
  const reels={},all=[],seen=[]
  for(const [name,{from,frames}] of Object.entries(takes)){reels[name]=[all.length,frames.length,from];all.push(...frames.map(x=>Float64Array.from(x,(y,i)=>y-rest[i])))}
  for(const x of all){
    const last=seen.at(-1)
    let d=last?0:Infinity
    if(last)for(let i=0;i<size;i++)d+=(x[i]-last[i])**2
    if(d>count*STILL**2)seen.push(x)
  }
  const n=seen.length,gram=seen.map(()=>new Float64Array(n))
  for(let p=0;p<n;p++)for(let q=p;q<n;q++)gram[p][q]=gram[q][p]=dot(seen[p],seen[q])
  const {values,v}=leading(gram,SHAPES),order=[...values.keys()].sort((a,b)=>values[b]-values[a]).slice(0,SHAPES)
  const shapes=order.map(k=>{const b=new Float64Array(size),s=1/sqrt(values[k]);seen.forEach((x,f)=>{const c=v[f][k]*s;for(let i=0;i<size;i++)b[i]+=c*x[i]});return b})
  const use=all.map(x=>shapes.map(b=>dot(x,b))),scale=shapes.map(top),most=shapes.map((_,k)=>top(use.map(row=>row[k]))),high=top(rest),tidy=x=>+x.toPrecision(7)
  const packed=[Int16Array.from(use.flat(),(x,i)=>round(x/most[i%SHAPES]*32767)),Int16Array.from(rest,x=>round(x/high*32767)),
    ...shapes.map((b,k)=>k<FINE?Int16Array.from(b,x=>round(x/scale[k]*32767)):Int8Array.from(b,x=>round(x/scale[k]*127)))]
  // 照页面里的办法还原一遍，看每一点差多少。
  const [rows,,...coarse]=packed
  let worst=0,sum=0,where=''
  all.forEach((x,f)=>{
    const off=Float64Array.from(x,y=>-y)
    coarse.forEach((b,k)=>{const c=rows[f*SHAPES+k]/32767*most[k]*scale[k]/(k<FINE?32767:127);for(let i=0;i<size;i++)off[i]+=c*b[i]})
    off.forEach((y,i)=>{sum+=y*y;if(abs(y)>worst){worst=abs(y);const [name,[from,,start]]=Object.entries(reels).findLast(([,r])=>r[0]<=f);where=`${name} 第 ${(start+(f-from)/fps).toFixed(2)} 秒第 ${floor(i/3)} 点`}})
  })
  const bytes=Buffer.concat(packed.map(x=>Buffer.from(x.buffer)))
  const text=`// build/bake.mjs 算出来的，不要手改。枕头每一刻的样子是没人枕时的样子加上 ${SHAPES} 个样子各几成，见 build/squeeze.mjs。
export const fps=${fps},fine=${FINE},high=${tidy(high)}
// 每一趟从第几格起、一共几格、头一格是第几秒。
export const reels=${JSON.stringify(reels)}
export const scale=${JSON.stringify(scale.map(tidy))}
export const most=${JSON.stringify(most.map(tidy))}
export const data='${bytes.toString('base64')}'
`
  return {text,note:`${all.length} 格（看了 ${n} 格）压成 ${SHAPES} 个样子，最多差 ${(worst*1000).toFixed(1)} 毫米（${where}），平均差 ${(1000*sqrt(sum/all.length/size)).toFixed(2)} 毫米，文件 ${(text.length/1024).toFixed(0)} KB`}
}
