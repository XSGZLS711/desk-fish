// 每一趟被子有几十张，每张两千个点。它们其实只在几十个样子之间变，所以只存这些样子，和每一张各用多少。
const {sqrt,abs,max,round,hypot}=Math
/** 对称矩阵的特征向量，雅可比转法。 */
export function jacobi(a,n){
  const v=Array.from({length:n},(_,i)=>Float64Array.from({length:n},(_,j)=>+(i===j)))
  for(let sweep=0;sweep<60;sweep++){
    let off=0
    for(let p=0;p<n;p++)for(let q=p+1;q<n;q++)off+=a[p][q]**2
    if(off<1e-22)break
    for(let p=0;p<n;p++)for(let q=p+1;q<n;q++){
      if(abs(a[p][q])<1e-15)continue
      const h=(a[q][q]-a[p][p])/(2*a[p][q]),t=(h<0?-1:1)/(abs(h)+hypot(h,1)),c=1/sqrt(t*t+1),s=t*c
      for(let k=0;k<n;k++){const x=a[k][p],y=a[k][q];a[k][p]=c*x-s*y;a[k][q]=s*x+c*y}
      for(let k=0;k<n;k++){const x=a[p][k],y=a[q][k];a[p][k]=c*x-s*y;a[q][k]=s*x+c*y}
      for(let k=0;k<n;k++){const x=v[k][p],y=v[k][q];v[k][p]=c*x-s*y;v[k][q]=s*x+c*y}
    }
  }
  return {values:a.map((r,i)=>r[i]),v}
}
// 布料解出来的格子之间有一上一下的细褶，和真布不像。把一格宽的起伏抹掉，大的褶子留着（Taubin 的办法：抹一下，再撑回来）。
export function ironed(x,cols,rows){
  let now=Float64Array.from(x)
  const pass=(w,step,n,line)=>{
    const next=now.slice()
    for(let i=0;i<now.length/3;i++){
      const [row,at]=[line(i),n(i)]
      if(at===0||at===row-1)continue
      for(let c=0;c<3;c++)next[3*i+c]+=w*((now[3*(i-step)+c]+now[3*(i+step)+c])/2-now[3*i+c])
    }
    now=next
  }
  for(let r=0;r<3;r++)for(const w of [.5,-.53]){
    pass(w,rows,i=>Math.floor(i/rows),()=>cols)
    pass(w,1,i=>i%rows,()=>rows)
  }
  return now
}
/** takes 是每一趟的好多张，begins 说有的那几趟从动作的第几秒算起，still 说哪几张要看很久，压的时候多顾着它们。 */
export function squeeze({cols,rows,size,begins,end,every,takes,still}){
  const all=[],where={},care=[]
  for(const [name,shots] of Object.entries(takes)){
    where[name]=[all.length,shots.length,begins[name]??0]
    shots.forEach((x,i)=>{all.push(ironed(x,cols,rows));care.push(still(name,i,shots.length)?4:1)})
  }
  const n=all.length,m=all[0].length,mean=new Float64Array(m)
  for(const x of all)for(let i=0;i<m;i++)mean[i]+=x[i]/n
  const flat=all.map(x=>x.map((y,i)=>y-mean[i]))
  const gram=flat.map((a,p)=>flat.map((b,q)=>{let s=0;for(let i=0;i<m;i++)s+=a[i]*b[i];return s*care[p]*care[q]}))
  const {values,v}=jacobi(gram,n),order=values.map((x,i)=>i).sort((a,b)=>values[b]-values[a])
  const shapes=[],use=all.map(()=>[]),left=flat.map(x=>x.slice())
  let worst=1,rms=1,rest=1
  // 一个一个往里加样子，直到平均差不到一毫米，动着的处处差不到一厘米，停着的那几张处处差不到一毫米半。
  while(shapes.length<n&&!(shapes.length%4===0&&rms<.001&&worst<.010&&rest<.0015)){
    const k=order[shapes.length],s=sqrt(max(1e-18,values[k])),b=new Float64Array(m)
    flat.forEach((x,f)=>{for(let i=0;i<m;i++)b[i]+=v[f][k]*care[f]*x[i]/s})
    shapes.push(b)
    worst=rest=0
    let sum=0
    flat.forEach((x,f)=>{
      let share=0,off=0
      for(let i=0;i<m;i++)share+=x[i]*b[i]
      use[f].push(share)
      for(let i=0;i<m;i++){const d=left[f][i]-=share*b[i];sum+=d*d;off=max(off,abs(d))}
      worst=max(worst,off)
      if(care[f]>1)rest=max(rest,off)
    })
    rms=sqrt(sum/n/m)
  }
  const pack=x=>{let top=0;for(const y of x)top=max(top,abs(y));return {top,data:Int16Array.from(x,y=>round(y/top*32767))}}
  const parts=[mean,...shapes].map(pack),bytes=Buffer.concat(parts.map(p=>Buffer.from(p.data.buffer)))
  const tidyUp=x=>+x.toFixed(6)
  const text=`// build/bake.mjs 算出来的，不要手改。被子在每一刻的样子是 ${shapes.length} 个样子按比例加起来，见 build/squeeze.mjs。
export const cols=${cols},rows=${rows},size=${JSON.stringify(size)},every=${every},end=${end}
// 每一趟从第几张起、一共几张、头一张是第几秒。
export const takes=${JSON.stringify(where)}
export const scale=${JSON.stringify(parts.map(p=>tidyUp(p.top)))}
export const use=${JSON.stringify(use.map(r=>r.map(tidyUp)))}
export const data='${bytes.toString('base64')}'
`
  return {text,note:`${n} 张压成 ${shapes.length} 个样子，动着的最多差 ${(worst*1000).toFixed(1)} 毫米，停着的最多差 ${(rest*1000).toFixed(1)} 毫米，平均差 ${(rms*1000).toFixed(2)} 毫米，文件 ${(text.length/1024).toFixed(0)} KB`}
}
