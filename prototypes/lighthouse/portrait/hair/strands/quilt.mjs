// 被子和头发。搭在被子上的几缕跟着被子起伏，换姿势的半路上也不沉到被子底下。
import * as T from 'three'
import {lasts,quiltNodes,rolls} from '../../../motion/studio/quilt.mjs'
const {hypot,max,min,abs,ceil,floor}=Math
const smooth=T.MathUtils.smoothstep
// 靠枕头那一片被子，格子从哪起，每格多大，几列几行。
const HEM={x:1.84,z:-.38,step:.016,columns:38,rows:28}
// 从被头往下取这几排格点铺成面，每排隔一个取一个。
const strips=[['HeadHem',6],['HeadHem',3],...[0,2,4,6,8,10,13].map(i=>['Turn',i]),...[10,12,14,16,18,20,22,24,26].map(i=>['Top',i])],across=17
// 头发搭过被边时垫的坡最多这么陡。
const steep=2.5
// 被子的几样数变了这么多才重新量高低：盖到几成、呼吸、拉到第几秒、松手几秒了、起身占几成、是不是看平板、翻的哪一趟、翻了几秒。
// 睡着不动时只有呼吸在变，差这一点不到半毫米。
const STALE={weight:.002,breath:.05,clock:.01,after:.01,out:.02,view:.02,pass:.5,t:.01},telling=Object.keys(STALE)

// 一个三角形盖住的格子，记下最高的一面。
function tile(to,a,b,c){
  const {x:X,z:Z,step,columns,rows}=HEM,d=(b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z)
  if(abs(d)<1e-9)return
  const i0=max(0,ceil((min(a.x,b.x,c.x)-X)/step)),i1=min(columns-1,floor((max(a.x,b.x,c.x)-X)/step))
  const j0=max(0,ceil((min(a.z,b.z,c.z)-Z)/step)),j1=min(rows-1,floor((max(a.z,b.z,c.z)-Z)/step))
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
    const x=X+i*step-a.x,z=Z+j*step-a.z,u=(x*(c.z-a.z)-(c.x-a.x)*z)/d,v=((b.x-a.x)*z-x*(b.z-a.z))/d
    if(u>=-.01&&v>=-.01&&u+v<=1.01)to[j*columns+i]=max(to[j*columns+i],a.y+u*(b.y-a.y)+v*(c.y-a.y))
  }
}
// 高的地方往四周垫一圈坡，和 build/relief.py 里的 banked 一样。
function banked(high){
  const {step,columns,rows}=HEM,y=high.slice(),straight=steep*step,skew=straight*Math.SQRT2
  const from=(k,i,j,drop)=>{if(i>=0&&i<columns&&j>=0&&j<rows)y[k]=max(y[k],y[j*columns+i]-drop)}
  for(const way of [1,-1])for(let n=0;n<y.length;n++){
    const k=way>0?n:y.length-1-n,i=k%columns,j=(k-i)/columns
    from(k,i-way,j,straight);from(k,i,j-way,straight);from(k,i-way,j-way,skew);from(k,i+way,j-way,skew)
  }
  return y
}
// 被子盖成 cover 这样时有多高。sheer 是原样，soft 把被边垫成坡，there 是这一格有没有被子。
function hem(cover){
  const sheer=new Float32Array(HEM.columns*HEM.rows).fill(-1),node=quiltNodes(cover)
  let last
  for(const [kind,i] of strips){
    const line=Array.from({length:across},(_,j)=>node(kind,i,2*j))
    if(last)for(let j=0;j<across-1;j++){tile(sheer,last[j],line[j],last[j+1]);tile(sheer,line[j+1],line[j],last[j+1])}
    last=line
  }
  return {sheer,soft:banked(sheer),there:sheer.map(y=>y>0?1:0)}
}
function look(map,x,z){
  const {x:X,z:Z,step,columns,rows}=HEM,u=(x-X)/step,v=(z-Z)/step
  if(!(u>=0&&v>=0&&u<columns-1&&v<rows-1))return -1
  const i=u|0,j=v|0,a=u-i,b=v-j,k=j*columns+i
  return (map[k]*(1-a)+map[k+1]*a)*(1-b)+(map[k+columns]*(1-a)+map[k+columns+1]*a)*b
}

// ways 里 quilt 是睡着时压着被子的几缕，covers 是铺的时候被子各盖成什么样，laid 是三种躺姿里每点的位置（四个数一点）。
// share 是每一缕三种躺姿各占多少，每帧由外面改。
export function overQuilt({chains,rows,ways,covers,laid,share}){
  // 会碰到被子的点，和它在三种躺姿里比垫的坡低多少，这么多是允许的。搭过肩膀、贴着被边铺的几缕也算，翻身时被边会拱到它们底下。
  const near=[]
  for(let c=0;c<chains;c++)if(ways[c].quilt||ways[c].over)for(let k=2;k<rows;k++)near.push({c,j:c*rows+k,under:[0,0,0]})
  // 搭在被子上的点，和它底下是被子的哪个格点。看平板时被子只盖到腰，没有搭着的，半路上照平躺时的被子让。
  const carried=[]
  laid.forEach((at,q)=>{
    const cover=covers[q<2?q:0],{sheer,soft}=hem(cover),node=quiltNodes(cover),nodes=[]
    if(q<2)for(const [kind,a] of strips)for(let b=0;b<=2*across;b++)nodes.push({kind,a,b,from:node(kind,a,b)})
    for(const {j,c,under} of near){
      const x=at[4*j],y=at[4*j+1],z=at[4*j+2],h=look(sheer,x,z)
      under[q]=min(0,y-look(soft,x,z))
      const rides=q<2&&h>0?smooth(y-h,-.03,-.01)*(1-smooth(y-h,.05,.09)):0
      if(!rides)continue
      let best=1,on
      for(const n of nodes){const d=hypot(n.from.x-x,n.from.y-y,n.from.z-z);if(d<best){best=d;on=n}}
      carried.push({...on,q,c,i:3*j,rides})
    }
  })
  let map,made
  // 被子现在的样子。P 是铺好的位置，搭在被子上的几点跟着被子挪。
  function ride(cover,P){
    if(!cover||cover.weight<.3){map=null;return}
    if(!map||telling.some(k=>abs((cover[k]??0)-(made[k]??0))>STALE[k])){made={...cover};map=hem(cover)}
    const on=smooth(cover.weight,.9,1)
    if(!on)return
    const node=quiltNodes(cover)
    for(const {kind,a,b,from,q,c,i,rides} of carried){
      const s=on*rides*share[3*c+q]
      if(!s)continue
      const now=node(kind,a,b)
      P[i]+=s*(now.x-from.x);P[i+1]+=s*(now.y-from.y);P[i+2]+=s*(now.z-from.z)
    }
  }
  // 沉到被子底下的抬上来。两点之间的那一段也查，免得斜着切过被边。W 是每点躺稳了几成，躺稳时照铺好的，低一点不算。
  const spot=[0,0,0]
  function clear(P,W){
    if(!map)return
    const {soft,there}=map
    for(const {j,c,under} of near){
      const i=3*j,h=look(soft,P[i],P[i+2])
      if(!(h>0))continue
      const less=share[3*c]*under[0]+share[3*c+1]*under[1]+share[3*c+2]*under[2]
      P[i+1]+=max(0,h+W[j]*less*(1-smooth(look(there,P[i],P[i+2]),.05,.5))-P[i+1])
    }
    for(let pass=0;pass<2;pass++)for(const {j} of near){
      if(j%rows===rows-1)continue
      const b=3*j,a=b-3,d=b+3,e=j%rows<rows-2?d+3:d
      for(const t of [.25,.5,.75]){
        for(let r=0;r<3;r++)spot[r]=P[b+r]+.5*t*(P[d+r]-P[a+r]+t*(2*P[a+r]-5*P[b+r]+4*P[d+r]-P[e+r]+t*(3*(P[b+r]-P[d+r])+P[e+r]-P[a+r])))
        const short=(look(soft,spot[0],spot[2])-spot[1])*smooth(look(there,spot[0],spot[2]),.3,.6)
        if(short>0){const s=short/(t*t+(1-t)*(1-t));P[b+1]+=(1-t)*s;P[d+1]+=t*s}
      }
    }
  }
  // 换姿势时被边会从发束底下顶上来。半路上每一点最多要抬多高，先算好，到时候照一道弧线抬起、放下，不等碰到了才跳上去。
  // 依次是平躺和侧躺之间、平躺和看平板之间、侧躺和看平板之间的，被子各走到哪一步。
  const [flat,turned]=covers,arcs=[[0,1,t=>({...turned,t:t*lasts('curl')})],[0,2,()=>flat],[1,2,t=>({...turned,pass:1+rolls.indexOf('unroll'),t:t*lasts('unroll')})]].map(([from,to,cover])=>{
    const n=chains*rows,arc=new Float32Array(n),P=new Float32Array(3*n),was=new Float32Array(n),W=new Float32Array(n).fill(1)
    for(const t of [.15,.3,.45,.6,.75,.9]){
      share.fill(0)
      for(let c=0;c<chains;c++){share[3*c+from]=1-t;share[3*c+to]=t}
      for(let j=0;j<n;j++)for(let r=0;r<3;r++)P[3*j+r]=laid[from][4*j+r]+(laid[to][4*j+r]-laid[from][4*j+r])*t
      ride(cover(t),P)
      for(let j=0;j<n;j++)was[j]=P[3*j+1]
      clear(P,W)
      for(let j=0;j<n;j++)arc[j]=max(arc[j],(P[3*j+1]-was[j])/(4*t*(1-t)))
    }
    // 相邻几点匀开，不拱出尖角。
    for(let pass=0;pass<3;pass++)for(const {j} of near)if(j%rows<rows-1)arc[j]=max(arc[j],(arc[j-1]+arc[j+1])/2)
    return arc
  })
  return {ride,clear,
    arch(P){for(const {j,c} of near){const a=share[3*c],b=share[3*c+1],v=share[3*c+2];P[3*j+1]+=4*(a*b*arcs[0][j]+a*v*arcs[1][j]+b*v*arcs[2][j])}}}
}
