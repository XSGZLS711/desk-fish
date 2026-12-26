// 被子模拟的场子：床垫、床沿、床尾、搭毯、床上的玩偶，加上她身子的高度图。都是屋里的坐标，搭毯照 linens.mjs 挪过以后的地方。
const {max,min,floor,hypot,exp,sin,cos,PI,sqrt,abs}=Math
const smooth=(x,a,b)=>{const u=min(1,max(0,(x-a)/(b-a)));return u*u*(3-2*u)}
// 床垫近侧边沿、上沿圆角、床单多高。foot 是床尾：那儿有立柱挡着，被子伸不过去。
export const bed={edge:1.437,round:.030,top:.336,foot:.762}
// 针织毯搭在床沿的这一片，被子从它上面过。
const throwAt=(x,z)=>.024*smooth(z,.325,.362)*(1-smooth(z,.650,.688))*(1-smooth(x,1.985,2.035))
// 毯子从床沿挂下去的那一截鼓在外面，照模型量，比床垫往屋里多出来这么多，圆角也大些。床单下面还有一道床架的横档。
const hung=z=>smooth(z,.312,.336)*(1-smooth(z,.676,.702))
const side=z=>bed.edge-.095*hung(z),corner=z=>bed.round+.040*hung(z)
const rail=(y,z)=>.018*(1-hung(z))*(1-smooth(y,.225,.245))
const sheet=(x,z)=>{const a=z+.055,t=2.03-x;return bed.top+.006*sin(12*a+6*t)+.006*cos(8*a-2*t)+throwAt(x,z)}
const toys=[[2.40,.44,.262,.120],[2.41,.45,.525,.118]]
// 还没伸进被子的手臂先沉到这么深，不去顶被子。
export const SUNK=.25
/** 高度图 map 是一帧一帧量好的，at 是第几帧，可以带小数。arm 是另外量的右臂，sleeve 是它在被子底下占几成。 */
export function solids({step,x0,z0,nx,nz,arm},frames,half,{slick=.06,rough=.35}={}){
  const now=new Float32Array(nx*nz)
  // slick 是被子蹭着衣服走有多涩，rough 是蹭着床垫。拉的时候要滑，松手以后要挂得住。
  // carry 是贴着被子的那一面这一小步往墙边挪了多少，被子跟着走。
  const s={now,at:0,slick,rough,carry:0,set(at,sleeve=1){
    s.at=at
    const i=max(0,min(frames.length-1.001,at)),n0=floor(i),n1=min(frames.length-1,n0+1),k=i-n0,a=frames[n0],b=frames[n1]
    for(let n=0;n<now.length;n++)now[n]=a[n]*(1-k)+b[n]*k
    if(!arm||!sleeve)return
    const c=arm[n0],d=arm[n1],low=SUNK*(1-sleeve)
    for(let n=0;n<now.length;n++)now[n]=max(now[n],c[n]*(1-k)+d[n]*k-low)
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
      p[k]-=gx*n*d-s.slick*s.carry;p[k+1]+=n*d;p[k+2]-=gz*n*d
      hit=s.slick
    }
    for(const [a,b,c,r] of toys){
      const dx=p[k]-a,dy=p[k+1]-b,dz=p[k+2]-c,d=hypot(dx,dy,dz),R=r+half
      if(d<R&&d>0){const g=(R-d)/d;p[k]+=g*dx;p[k+1]+=g*dy;p[k+2]+=g*dz;hit=slick}
    }
    const past=p[k+2]+half-bed.foot
    if(past>0){p[k+2]-=past;hit=max(hit,s.rough)}
    // 床垫：上面、近侧的圆边、立着的侧面。
    const turn=corner(p[k+2]),top=sheet(p[k],p[k+2])-turn,out=side(p[k+2])+turn,a=out-p[k],b=p[k+1]-top,R=turn+half
    if(a<=0){if(b<R){p[k+1]=top+R;hit=max(hit,s.rough)}}
    else if(b<=0){const far=R+rail(p[k+1],p[k+2]);if(a<far){p[k]=out-far;hit=max(hit,s.rough)}}
    else{const d=hypot(a,b);if(d<R){const g=R/max(d,1e-6);p[k]=out-a*g;p[k+1]=top+b*g;hit=max(hit,s.rough)}}
    return hit
  }
  return s
}
/** 叠在床尾的样子：一层压一层来回折，从 front 到 back，被头在最上面，从 flap 起。i 从被头数起，j 从靠墙那边数起。 */
export function folded({gap,thick,flap=.525,front=.535,back=.735,far=2.285,layers=5}){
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
    const turn=corner(z),out=side(z)+turn,level=bed.top+r+.004+(layers-1)*thick+rise,R=turn+(level-bed.top),v=j*gap,flat=far-out
    if(v<flat)return [far-v,level,z]
    const a=(v-flat)/R
    if(a<PI/2)return [out-R*sin(a),bed.top-turn+R*cos(a),z]
    return [out-R,bed.top-turn-(v-flat-R*PI/2),z]
  }
}
