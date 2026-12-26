// 她原来的模型把眉毛雕在额头上，后来抹平过一回，还剩两道断断续续的细痕、眉梢两处小坑，眼皮上方也留着一道矮棱。
// 载入时照额头上没被雕过的地方量出一块光滑的弧面，把眉毛这一带整个换成它，靠近边上再慢慢接回原来的脸。
// 单位和 desktop3d/portrait.mjs 一样：x 从鼻梁起，y 从头顶往下，200 个单位是模型里的 1。
import * as T from 'three'
import {arch} from '@desk/desktop3d/unbrow.mjs'

const smooth=T.MathUtils.smoothstep
// 眉梢底下的小坑比中间那一段低，两边接回原来的脸也要晚几个单位。
const tail=x=>smooth(Math.abs(x),108,124)
// 弧面左右对称：x 只取偶次。两个方向各取五项。
const TERMS=5,across=x=>(x/150)**2,along=y=>(y-446)/46

// 离原来眉毛的中线多远。
function clear(x,y) {
 let best=Infinity
 for(let i=1;i<arch.length;i++){
  const [ax,ay]=arch[i-1],[bx,by]=arch[i],dx=bx-ax,dy=by-ay
  const k=T.MathUtils.clamp(((Math.abs(x)-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy),0,1)
  best=Math.min(best,Math.hypot(Math.abs(x)-ax-k*dx,y-ay-k*dy))
 }
 return best
}

// 最小二乘：解 A·c=b，主元大的先消。
function solve(A,b) {
 const n=b.length
 for(let k=0;k<n;k++){
  let p=k
  for(let i=k+1;i<n;i++)if(Math.abs(A[i][k])>Math.abs(A[p][k]))p=i
  ;[A[k],A[p]]=[A[p],A[k]];[b[k],b[p]]=[b[p],b[k]]
  for(let i=k+1;i<n;i++){
   const f=A[i][k]/A[k][k]
   for(let j=k;j<n;j++)A[i][j]-=f*A[k][j]
   b[i]-=f*b[k]
  }
 }
 for(let k=n-1;k>=0;k--){
  for(let j=k+1;j<n;j++)b[k]-=A[k][j]*b[j]
  b[k]/=A[k][k]
 }
 return b
}

// points 是 [x,y,z]。返回的函数给出弧面在 (x,y) 有多高、往 x 和 y 各斜多少。
export function curve(points) {
 const n=TERMS*TERMS,A=Array.from({length:n},()=>new Float64Array(n)),b=new Float64Array(n),row=new Float64Array(n)
 for(const [x,y,z] of points){
  const u=across(x),v=along(y)
  for(let i=0;i<TERMS;i++)for(let j=0;j<TERMS;j++)row[i*TERMS+j]=u**i*v**j
  for(let i=0;i<n;i++){b[i]+=row[i]*z;for(let j=0;j<n;j++)A[i][j]+=row[i]*row[j]}
 }
 const c=solve(A,b)
 return (x,y)=>{
  const u=across(x),v=along(y)
  let z=0,du=0,dv=0
  for(let i=TERMS;i-->0;){
   let r=0,s=0
   for(let j=TERMS;j-->0;){s=s*v+r;r=r*v+c[i*TERMS+j]}
   du=du*u+z;z=z*u+r;dv=dv*u+s
  }
  return [z,du*2*x/150**2,dv/46]
 }
}

// 改的是传进来的脸皮。返回那块弧面，画眉毛时贴着它。
export function smoothForehead(g) {
 const P=g.attributes.position,N=g.attributes.normal,n=P.count,{position:moves=[],normal:turns=[]}=g.morphAttributes
 const good=[]
 for(let i=0;i<n;i++){
  const x=P.getX(i)*200,y=701-P.getY(i)*200,z=P.getZ(i)*200
  if(Math.abs(x)>150||y<394||z<120)continue
  const edge=y-5*tail(x)
  if(y<480?clear(x,y)>8:edge>489.6&&edge<492.4)good.push([x,y,z])
 }
 const face=curve(good)
 // 眼皮合上、睁大时，皮肤是顺着原来的脸滑下去、滑上来的，滑到哪儿都要按那儿的弧面抹。所以睁着的和每个形态键的样子各抹一遍，再算回差多少。
 const press=(p,k)=>{
  const x=p[0]*200,y=701-p[1]*200,z=p[2]*200
  const w=z<120?0:smooth(y,396,408)*(1-smooth(y-5*tail(x),485,491))*(1-smooth(Math.abs(x),138,150))
  if(!w)return false
  const [h,sx,sy]=face(x,y),l=Math.hypot(sx,sy,1)
  p[2]=(z+(h-z)*w)/200
  ;[-sx/l,sy/l,1/l].forEach((v,j)=>{k[j]+=(v-k[j])*w})
  const r=Math.hypot(...k)
  for(let j=0;j<3;j++)k[j]/=r
  return true
 }
 const flat=new Uint8Array(n),read=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)]
 for(let i=0;i<n;i++){
  // 形态键最多把这一带挪上去四个单位，再远的不用看。
  if(Math.abs(P.getX(i))>.75||P.getZ(i)<.6||Math.abs(P.getY(i)-1.25)>.28)continue
  const p=read(P,i),k=read(N,i),states=moves.map((m,j)=>[read(m,i).map((v,c)=>v+p[c]),read(turns[j],i).map((v,c)=>v+k[c])])
  flat[i]=press(p,k)
  const slid=states.map(([q,l])=>press(q,l))
  if(!flat[i]&&!slid.some(Boolean))continue
  P.setXYZ(i,...p);N.setXYZ(i,...k)
  states.forEach(([q,l],j)=>{moves[j].setXYZ(i,...q.map((v,c)=>v-p[c]));turns[j].setXYZ(i,...l.map((v,c)=>v-k[c]))})
 }
 // 凸棱的侧壁压平以后折到了背面，留着会露出黑点。它底下还有一层朝前的，去掉也不会破。
 const index=Array.from(g.index.array),keep=[]
 for(let i=0;i<index.length;i+=3){
  const [a,b,c]=index.slice(i,i+3)
  const front=(P.getX(c)-P.getX(a))*(P.getY(a)-P.getY(b))-(P.getX(b)-P.getX(a))*(P.getY(a)-P.getY(c))
  if(!(flat[a]&&flat[b]&&flat[c])||front>0)keep.push(a,b,c)
 }
 g.setIndex(new T.BufferAttribute(new g.index.array.constructor(keep),1))
 for(const a of [P,N,...moves,...turns])a.needsUpdate=true
 return face
}

// 贴在额头上的两条硬眉毛片和眼线上的反光在同一片网格里，只去掉眉毛。
export function dropBrows(g) {
 const P=g.attributes.position,index=Array.from(g.index.array),brow=i=>701-P.getY(i)*200<496
 const keep=index.filter((_,i)=>!index.slice(i-i%3,i-i%3+3).every(brow))
 g.setIndex(new T.BufferAttribute(new g.index.array.constructor(keep),1))
}
