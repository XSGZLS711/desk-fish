// 被子模拟的场子：床垫、床沿、搭毯、床上的玩偶，加上她身子的高度图。
const {max,min,floor,hypot,exp,sin,cos,PI,sqrt,abs}=Math
const smooth=(x,a,b)=>{const u=min(1,max(0,(x-a)/(b-a)));return u*u*(3-2*u)}
// 床垫近侧边沿、上沿圆角、床单多高。
export const bed={edge:1.437,round:.030,top:.336}
// 针织毯搭在床沿的这一片，被子从它上面过。
const throwAt=(x,z)=>.024*smooth(z,.225,.262)*(1-smooth(z,.550,.588))*(1-smooth(x,1.985,2.035))
const sheet=(x,z)=>{const a=z+.055,t=2.03-x;return bed.top+.006*sin(12*a+6*t)+.006*cos(8*a-2*t)+throwAt(x,z)}
const toys=[[2.40,.44,.262,.120],[2.41,.45,.525,.118]]
/** 高度图 map 是一帧一帧量好的，at 是第几帧，可以带小数。 */
export function solids({step,x0,z0,nx,nz},frames,half,{slick=.06,rough=.35}={}){
  const now=new Float32Array(nx*nz)
  // slick 是被子蹭着衣服走有多涩。拉的时候要滑，松手以后要挂得住。
  const s={now,at:0,slick,set(at){
    s.at=at
    const i=max(0,min(frames.length-1.001,at)),a=frames[floor(i)],b=frames[floor(i)+1]??a,k=i-floor(i)
    for(let n=0;n<now.length;n++)now[n]=a[n]*(1-k)+b[n]*k
  }}
  const height=(x,z)=>{
    const u=(x-x0)/step,v=(z-z0)/step
    if(u<0||v<0||u>=nx-1||v>=nz-1)return 0
    const i=floor(u),j=floor(v),p=u-i,q=v-j,k=j*nx+i
    return (now[k]*(1-p)+now[k+1]*p)*(1-q)+(now[k+nx]*(1-p)+now[k+nx+1]*p)*q
  }
  s.height=height
  s.push=(p,k)=>{
    let hit=0
    const x=p[k],y=p[k+1],z=p[k+2]
    // 身子：照高度图的坡往外推，一小步最多推一厘米。
    const h=height(x,z)
    if(h>0&&y<h+half){
      const e=step,gx=(height(x+e,z)-height(x-e,z))/(2*e),gz=(height(x,z+e)-height(x,z-e))/(2*e),n=1/sqrt(1+gx*gx+gz*gz)
      const d=min(.010,(h+half-y)*n)
      p[k]-=gx*n*d;p[k+1]+=n*d;p[k+2]-=gz*n*d
      hit=s.slick
    }
    for(const [a,b,c,r] of toys){
      const dx=p[k]-a,dy=p[k+1]-b,dz=p[k+2]-c,d=hypot(dx,dy,dz),R=r+half
      if(d<R&&d>0){const g=(R-d)/d;p[k]+=g*dx;p[k+1]+=g*dy;p[k+2]+=g*dz;hit=slick}
    }
    // 床垫：上面、近侧的圆边、立着的侧面。
    const top=sheet(p[k],p[k+2])-bed.round,side=bed.edge+bed.round-throwAt(1.6,p[k+2]),a=side-p[k],b=p[k+1]-top,R=bed.round+half
    if(a<=0){if(b<R){p[k+1]=top+R;hit=max(hit,rough)}}
    else if(b<=0){if(a<R){p[k]=side-R;hit=max(hit,rough)}}
    else{const d=hypot(a,b);if(d<R){const g=R/max(d,1e-6);p[k]=side-a*g;p[k+1]=top+b*g;hit=max(hit,rough)}}
    return hit
  }
  return s
}
/** 叠在床尾的样子：一层压一层来回折，被头在最上面，朝她伸出来一截。i 从被头数起，j 从靠墙那边数起。 */
export function folded({gap,thick,flap=.36,front=.490,back=.692,far=2.285,layers=5}){
  const r=thick/2,lane=back-front-2*r
  return (i,j)=>{
    let u=i*gap,z,rise
    const first=back-r-flap
    let k=0
    if(u<first){z=flap+u;rise=0}
    else{
      u-=first
      for(;;){
        const turn=PI*r,out=k%2===0
        if(u<turn){const a=u/r,c=out?back-r:front+r;z=c+(out?1:-1)*r*sin(a);rise=-k*thick-r*(1-cos(a));break}
        u-=turn;k++
        if(u<lane||k===layers-1){z=out?back-r-u:front+r+u;rise=-k*thick;break}
        u-=lane
      }
    }
    const level=bed.top+r+.004+(layers-1)*thick+rise,R=bed.round+(level-bed.top),v=j*gap,flat=far-(bed.edge+bed.round)
    if(v<flat)return [far-v,level,z]
    const a=(v-flat)/R
    if(a<PI/2)return [bed.edge+bed.round-R*sin(a),bed.top-bed.round+R*cos(a),z]
    return [bed.edge+bed.round-R,bed.top-bed.round-(v-flat-R*PI/2),z]
  }
}
