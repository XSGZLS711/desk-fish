// 把弹簧骨摆出来的整头头发反过来量成一张格子：每个结点中间一层在哪，往外一格往哪走。照头的坐标，模型单位。
import {GRID,bearing,between,count,spot} from '../cage.mjs'
import {middle,points} from './layers.mjs'
const {sqrt,sin,cos}=Math,{across,down}=GRID
const size=2*count,n=points.length/3
// 每一点夹在哪十六个结点中间、各占几成。中间一层和往外一格两份，一共三十二个数。
const at=new Int32Array(32*n),part=new Float64Array(32*n)
{
  const near=new Int32Array(16),share=new Float64Array(16)
  for(let i=0;i<n;i++){
    const r=between(points[3*i],points[3*i+1],points[3*i+2],near,share),m=share.reduce((sum,w,q)=>sum+w*middle[near[q]],0)
    for(let q=0;q<16;q++){at[32*i+q]=near[q];part[32*i+q]=share[q];at[32*i+16+q]=count+near[q];part[32*i+16+q]=share[q]*(r-m)}
  }
}
// 最小二乘：头发上每一点都要对上，相邻结点之间轻轻压平，头发够不着的结点跟着头走。
const K=Array.from({length:size},()=>new Float64Array(size))
for(let i=32*(n-1);i>=0;i-=32)for(let p=i;p<i+32;p++)for(let q=i;q<i+32;q++)K[at[p]][at[q]]+=part[p]*part[q]
for(let j=0;j<down;j++)for(let i=0;i<across;i++)for(const [a,b] of [[1,0],[0,1]]){
  if(i+2*a>=across||j+2*b>=down)continue
  const k=[0,1,2].map(e=>i+e*a+across*(j+e*b))
  for(let p=0;p<3;p++)for(let q=0;q<3;q++){const w=3*[1,-2,1][p]*[1,-2,1][q];K[k[p]][k[q]]+=w;K[count+k[p]][count+k[q]]+=.3*w}
}
for(let k=0;k<size;k++)K[k][k]+=k<count?.3:.6
// 分解一次，每一刻都用它。
for(let i=0;i<size;i++)for(let j=0;j<=i;j++){
  let s=K[i][j]
  for(let k=0;k<j;k++)s-=K[i][k]*K[j][k]
  K[i][j]=i===j?sqrt(s):s/K[j][j]
}
/** mesh 是每一点在屋里哪，M 是头的矩阵。返回每个结点在哪，接着是往外一格往哪走。只量比「整个跟着头走」多挪了多少：头顶比格子高出一截，照位置量会把头顶顶歪。 */
export function fit(mesh,M){
  const s=M[0]**2+M[1]**2+M[2]**2,out=new Float32Array(3*size),b=new Float64Array(size)
  for(let e=0;e<3;e++){
    b.fill(0)
    for(let i=0;i<n;i++){
      // 换回头的坐标再比。
      const x=mesh[3*i]-M[12],y=mesh[3*i+1]-M[13],z=mesh[3*i+2]-M[14],off=(M[4*e]*x+M[4*e+1]*y+M[4*e+2]*z)/s-points[3*i+e]
      for(let q=32*i;q<32*i+32;q++)b[at[q]]+=part[q]*off
    }
    for(let i=0;i<size;i++){let x=b[i];for(let k=0;k<i;k++)x-=K[i][k]*b[k];b[i]=x/K[i][i]}
    for(let i=size-1;i>=0;i--){let x=b[i];for(let k=i+1;k<size;k++)x-=K[k][i]*b[k];b[i]=x/K[i][i]}
    for(let k=0;k<size;k++)out[3*k+e]=b[k]
  }
  for(let k=0;k<count;k++){
    const i=k%across,a=bearing(i),home=spot(i,(k-i)/across,middle[k])
    for(let e=0;e<3;e++)out[3*k+e]+=home[e]
    out[3*(count+k)]+=sin(a);out[3*(count+k)+2]-=cos(a)
  }
  return out
}
