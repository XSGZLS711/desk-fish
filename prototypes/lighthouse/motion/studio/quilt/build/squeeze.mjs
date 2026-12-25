// 一趟被子有几十张，每张两千个点。它们其实只在二十来个样子之间变，所以只存这些样子，和每一张各用多少。
const {sqrt,abs,max,round,hypot}=Math
// 对称矩阵的特征向量，雅可比转法。
function jacobi(a,n){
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
export function squeeze({cols,rows,size,release,end,tidy,enter,leave,view,turn}){
  // 松手以后落稳要一秒多，动作里只有半秒，这一段放快。
  const last=enter.shots.at(-1).t,real=t=>t<=release?t:release+(t-release)*(last-release)/(end-release)
  const at=(shots,t)=>{
    const k=Math.min(shots.length-1.0001,max(0,(real(t)-shots[0].t)/(shots[1].t-shots[0].t))),i=Math.floor(k),f=k-i
    return shots[i].x.map((x,n)=>x*(1-f)+shots[i+1].x[n]*f)
  }
  const begin=5.4,count=31,every=(end-begin)/(count-1),times=Array.from({length:count},(_,i)=>begin+i*every)
  const all=[...times.map(t=>at(enter.shots,t)),...times.map(t=>at(leave.shots,t)),view,turn]
  all[0]=all[count]=tidy
  all[count-1]=enter.x
  // 叠好的、盖稳的、侧过身的、看平板的，这几张要看很久，压的时候多顾着它们。
  const still=[0,count-1,count,2*count-1,2*count,2*count+1],care=all.map((x,i)=>still.includes(i)?4:1)
  all.forEach((x,i)=>{all[i]=ironed(x,cols,rows)})
  const n=all.length,m=tidy.length,mean=new Float64Array(m)
  for(const x of all)for(let i=0;i<m;i++)mean[i]+=x[i]/n
  const flat=all.map(x=>x.map((y,i)=>y-mean[i]))
  const gram=flat.map((a,p)=>flat.map((b,q)=>{let s=0;for(let i=0;i<m;i++)s+=a[i]*b[i];return s*care[p]*care[q]}))
  const {values,v}=jacobi(gram,n),order=values.map((x,i)=>i).sort((a,b)=>values[b]-values[a])
  let keep=0,worst=1,rms=1,rest=1,shapes=[],use=[]
  // 多留几个样子，直到平均差不到一毫米，停着的那几张处处差不到一毫米半。
  for(keep=12;keep<n;keep+=2){
    shapes=order.slice(0,keep).map(k=>{
      const s=sqrt(max(1e-18,values[k])),x=new Float64Array(m)
      for(let f=0;f<n;f++)for(let i=0;i<m;i++)x[i]+=v[f][k]*care[f]*flat[f][i]/s
      return x
    })
    use=flat.map(x=>shapes.map(b=>{let s=0;for(let i=0;i<m;i++)s+=x[i]*b[i];return s}))
    worst=rest=0
    let sum=0
    flat.forEach((x,f)=>{for(let i=0;i<m;i++){
      let y=0
      for(let k=0;k<keep;k++)y+=use[f][k]*shapes[k][i]
      worst=max(worst,abs(y-x[i]));sum+=(y-x[i])**2
      if(care[f]>1)rest=max(rest,abs(y-x[i]))
    }})
    rms=sqrt(sum/n/m)
    if(rms<.001&&rest<.0015)break
  }
  const pack=x=>{let top=0;for(const y of x)top=max(top,abs(y));return {top,data:Int16Array.from(x,y=>round(y/top*32767))}}
  const parts=[mean,...shapes].map(pack),bytes=Buffer.concat(parts.map(p=>Buffer.from(p.data.buffer)))
  const tidyUp=x=>+x.toFixed(6)
  const text=`// build/bake.mjs 算出来的，不要手改。被子在每一刻的样子是 ${keep} 个样子按比例加起来，见 build/squeeze.mjs。
export const cols=${cols},rows=${rows},size=${JSON.stringify(size)},begin=${begin},every=${every},end=${end},frames=${count}
export const scale=${JSON.stringify(parts.map(p=>tidyUp(p.top)))}
export const use=${JSON.stringify(use.map(r=>r.map(tidyUp)))}
export const data='${bytes.toString('base64')}'
`
  return {text,note:`${n} 张压成 ${keep} 个样子，动着的最多差 ${(worst*1000).toFixed(1)} 毫米，停着的最多差 ${(rest*1000).toFixed(1)} 毫米，平均差 ${(rms*1000).toFixed(2)} 毫米，文件 ${(text.length/1024).toFixed(0)} KB`}
}
