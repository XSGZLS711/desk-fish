// 四元数和矩阵的几样小算法，数都挨着排在一个大数组里，按下标取。四元数按 x y z w 排，矩阵按列排。
const {hypot,sqrt}=Math
/** a 的第 i 个和 b 的第 j 个相乘，写进 o 的第 k 个。 */
export function mul(o,k,a,i,b,j){
  const ax=a[i],ay=a[i+1],az=a[i+2],aw=a[i+3],bx=b[j],by=b[j+1],bz=b[j+2],bw=b[j+3]
  o[k]=aw*bx+ax*bw+ay*bz-az*by;o[k+1]=aw*by-ax*bz+ay*bw+az*bx;o[k+2]=aw*bz+ax*by-ay*bx+az*bw;o[k+3]=aw*bw-ax*bx-ay*by-az*bz
}
export function unit(q,i){const l=1/(sqrt(q[i]**2+q[i+1]**2+q[i+2]**2+q[i+3]**2)||1);q[i]*=l;q[i+1]*=l;q[i+2]*=l;q[i+3]*=l}
/** 倒着转。 */
export const inverse=(q,i=0)=>[-q[i],-q[i+1],-q[i+2],q[i+3]]
/** 三根互相垂直的轴到四元数。 */
export function fromAxes(o,i,a,b,c){
  const m=[a[0],b[0],c[0],a[1],b[1],c[1],a[2],b[2],c[2]],t=m[0]+m[4]+m[8]
  let x,y,z,w
  if(t>0){const s=.5/sqrt(t+1);w=.25/s;x=(m[7]-m[5])*s;y=(m[2]-m[6])*s;z=(m[3]-m[1])*s}
  else if(m[0]>m[4]&&m[0]>m[8]){const s=2*sqrt(1+m[0]-m[4]-m[8]);w=(m[7]-m[5])/s;x=.25*s;y=(m[1]+m[3])/s;z=(m[2]+m[6])/s}
  else if(m[4]>m[8]){const s=2*sqrt(1+m[4]-m[0]-m[8]);w=(m[2]-m[6])/s;x=(m[1]+m[3])/s;y=.25*s;z=(m[5]+m[7])/s}
  else{const s=2*sqrt(1+m[8]-m[0]-m[4]);w=(m[3]-m[1])/s;x=(m[2]+m[6])/s;y=(m[5]+m[7])/s;z=.25*s}
  o[i]=x;o[i+1]=y;o[i+2]=z;o[i+3]=w;unit(o,i)
}
/** 第 i 个四元数把 (x,y,z) 转到哪，写进 o。 */
export function rotate(q,i,x,y,z,o){
  const a=q[i],b=q[i+1],c=q[i+2],w=q[i+3],tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x)
  o[0]=x+w*tx+b*tz-c*ty;o[1]=y+w*ty+c*tx-a*tz;o[2]=z+w*tz+a*ty-b*tx
}
/** 头的矩阵里的转动，带着人物模型的比例。 */
export function turnOf(m){const s=hypot(m[0],m[1],m[2]),q=[0,0,0,0];fromAxes(q,0,[m[0]/s,m[1]/s,m[2]/s],[m[4]/s,m[5]/s,m[6]/s],[m[8]/s,m[9]/s,m[10]/s]);return q}
/** 矩阵把一点带到哪，把一个方向转到哪，和把屋里的一点换回去。 */
export const apply=(M,x,y,z)=>[0,1,2].map(r=>M[r]*x+M[4+r]*y+M[8+r]*z+M[12+r])
export const swing=(M,x,y,z)=>[0,1,2].map(r=>M[r]*x+M[4+r]*y+M[8+r]*z)
export const undo=(M,x,y,z)=>{const s=M[0]**2+M[1]**2+M[2]**2,a=x-M[12],b=y-M[13],c=z-M[14];return [0,1,2].map(k=>(M[4*k]*a+M[4*k+1]*b+M[4*k+2]*c)/s)}
export const lerp=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f)
export const smooth=(x,a,b)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
