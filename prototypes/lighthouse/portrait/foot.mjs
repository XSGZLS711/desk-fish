// 穿着袜子的脚。长袜原来到脚踝就断了，这里照它的粗细接着往下织：绕过脚跟，一圈一圈收到脚尖。
// 尺寸都是模型站直时左脚的坐标，一个单位合 20 厘米，右脚左右反过来。
import * as T from 'three'
const {min,max,abs,exp,log,hypot,sqrt,sin,cos,atan2,floor,PI}=Math
const {smoothstep:smooth,lerp:mix}=T.MathUtils
/** 长袜从这个高度往下换成新织的。小腿往前倾时鞋带顶着的那一段，全在新织的这一截里。 */
export const CUFF=-2.60
// 脚踝、脚跟、脚背、脚掌四块揉在一起，小于 0 是脚里面。
const K=.04
export function inside(x,y,z){
  const ankle=hypot(x-.366,y-max(-3.16,y),z-.286)-.181
  const heel=hypot(x-.365,y+3.248,z-.252)-.184
  // 脚背是一根斜着往前往下、越来越细的柱子，横着比竖着宽。
  const t=min(1,max(0,((z-.33)*.30-(y+3.12)*.20)/(.30*.30+.20*.20)))
  const arch=hypot((x-.366)/1.16,y+3.12+.20*t,z-.33-.30*t)-mix(.170,.105,t)
  const ball=.13*(hypot((x-.372)/.205,(y+3.325)/.115,(z-.60)/.245)-1)
  return -K*log(exp(-ankle/K)+exp(-heel/K)+exp(-arch/K)+exp(-ball/K))
}
// 一圈多少针。前几圈平着绕小腿，中间绕着脚背前面的 turn 转过脚跟，后几圈立着套过脚掌。
const S=36,tuck=[.009,.003],turn={y:-2.93,z:.60},HEEL=20,TOE=9,TIP=.848
function rings(){
  const list=[CUFF+.08,CUFF+.04,CUFF,-2.64,-2.68,-2.72,-2.76,-2.80,-2.835,-2.865,-2.895].map(y=>({c:[.366,y,.286],y:0,z:1}))
  for(let k=0;k<=HEEL;k++){
    const a=PI/2*k/HEEL,dy=-sin(a),dz=-cos(a)
    let near=null,far=0
    for(let s=0;s<.75;s+=.004)if(inside(.366,turn.y+s*dy,turn.z+s*dz)<0){near??=s;far=s}
    const m=(near+far)/2
    list.push({c:[.366,turn.y+m*dy,turn.z+m*dz],y:-dy,z:-dz})
  }
  for(let k=1;k<TOE;k++){
    const z=turn.z+(TIP-turn.z)*sin(PI/2*k/TOE)
    let low=0,high=-9
    for(let y=-3.5;y<-3;y+=.004)if(inside(.368,y,z)<0){low=min(low,y);high=max(high,y)}
    list.push({c:[mix(.366,.372,k/TOE),(low+high)/2,z],y:1,z:0})
  }
  return list
}
// 长袜在这个高度横着切一刀，从中间朝一个方向看，袜面有多远。
function girth({index,attributes:{position:p}},sign,y){
  const cuts=[]
  for(let i=0;i<index.count;i+=3){
    const at=[]
    for(let k=0;k<3;k++){
      const a=index.getX(i+k),b=index.getX(i+(k+1)%3),u=p.getY(a)-y,v=p.getY(b)-y
      if(u<0===v<0)continue
      const t=u/(u-v)
      at.push([sign*mix(p.getX(a),p.getX(b),t)-.366,mix(p.getZ(a),p.getZ(b),t)-.286])
    }
    if(at.length===2)cuts.push(at)
  }
  return (dx,dz)=>{
    let far=0
    for(const [[ax,az],[bx,bz]] of cuts){
      const det=dx*(az-bz)-dz*(ax-bx)
      if(abs(det)<1e-9)continue
      const r=(ax*(az-bz)-az*(ax-bx))/det,t=(dx*az-dz*ax)/det
      if(r>far&&t>=-1e-6&&t<=1+1e-6)far=r
    }
    return far
  }
}
/** 织一只脚。返回每一针的位置、怎么连起来、第几圈。sock 是同一侧长袜的网格，接口照它的粗细。 */
export function knit(sign,sock){
  const points=[],index=[],loops=rings()
  loops.forEach(({c,y,z},row)=>{
    // 接口往下几圈和长袜一样粗，往上两圈藏在长袜里，细一点点。
    const level=c[1],share=z===1&&y===0?smooth(level,-2.97,-2.88):0,wide=share&&girth(sock,sign,level)
    for(let i=0;i<S;i++){
      const a=2*PI*i/S,dx=cos(a),dv=sin(a)
      let near=0,far=.75
      for(let n=0;n<24;n++){const m=(near+far)/2;if(inside(c[0]+m*dx,c[1]+m*dv*y,c[2]+m*dv*z)<0)near=m;else far=m}
      const r=share?mix(near,wide(dx,dv),share)-(tuck[row]??0):near
      points.push(sign*(c[0]+r*dx),c[1]+r*dv*y,c[2]+r*dv*z)
    }
    if(!row)return
    for(let i=0;i<S;i++){
      const a=(row-1)*S+i,b=(row-1)*S+(i+1)%S,c=row*S+(i+1)%S,d=row*S+i
      index.push(...sign>0?[a,b,c,a,c,d]:[a,c,b,a,d,c])
    }
  })
  const last=(loops.length-1)*S,tip=points.length/3
  points.push(sign*.372,-3.325,TIP)
  for(let i=0;i<S;i++)index.push(...sign>0?[last+i,last+(i+1)%S,tip]:[last+(i+1)%S,last+i,tip])
  return {points,index,stitches:S}
}
// 从脚心朝四面八方看，方向照立方体的六个面分格子，相邻两面在棱上共用一样的数。鞋口那一圈分 AROUND 个方位。
export const heart=[.367,-3.235,.36]
const M=30,AROUND=90,BEND=.12
const cell=(face,i,j)=>(face*(M+1)+i)*(M+1)+j
/**
 * 鞋里还剩多大地方。inner 是里子的三角形，已经往里让出袜子的厚度；rim 是鞋口那一圈。都是左脚的坐标。
 * over 说一个点超出能待的地方几倍，大于 1 就戳出去了。鞋口以下照里子算，以上是一个漏斗，贴着鞋口先往上，过了 BEND 再敞开，flare 越大敞得越开。
 * pull 把一个点收小 k 倍。鞋口以下往脚心收，以上只往当中收，不往下掉，不然袜子全挤在鞋口上。
 */
export function cavity(inner,rim){
  const near=new Float32Array(6*(M+1)**2),c=new Float64Array(9)
  for(let t=0;t<inner.length;t+=9){
    for(let k=0;k<9;k++)c[k]=inner[t+k]-heart[k%3]
    const ux=c[3]-c[0],uy=c[4]-c[1],uz=c[5]-c[2],vx=c[6]-c[0],vy=c[7]-c[1],vz=c[8]-c[2]
    const normal=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx],flat=normal[0]*c[0]+normal[1]*c[1]+normal[2]*c[2]
    // 侧着对过来的三角形算不准远近，最近不会近过它的三个角。
    const close=1/min(hypot(c[0],c[1],c[2]),hypot(c[3],c[4],c[5]),hypot(c[6],c[7],c[8]))
    for(let face=0;face<6;face++){
      const n=face>>1,s=face&1?-1:1,u=(n+1)%3,v=(n+2)%3
      if(min(s*c[n],s*c[3+n],s*c[6+n])<.02)continue
      const p=[0,3,6].map(k=>[c[k+u]/(s*c[k+n]),c[k+v]/(s*c[k+n])]),grid=q=>(q+1)/2*M
      const [i0,j0]=[0,1].map(k=>max(0,Math.ceil(grid(min(...p.map(q=>q[k])))-1e-6))),[i1,j1]=[0,1].map(k=>min(M,floor(grid(max(...p.map(q=>q[k])))+1e-6)))
      const area=(p[1][0]-p[0][0])*(p[2][1]-p[0][1])-(p[1][1]-p[0][1])*(p[2][0]-p[0][0])
      if(abs(area)<1e-12)continue
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
        const a=2*i/M-1,b=2*j/M-1,side=k=>{const [x,y]=p[k],[z,w]=p[(k+1)%3];return ((z-x)*(b-y)-(w-y)*(a-x))/area}
        if(side(0)<-1e-6||side(1)<-1e-6||side(2)<-1e-6)continue
        const across=s*normal[n]+a*normal[u]+b*normal[v]
        if(abs(across)<1e-12)continue
        const k=cell(face,i,j)
        near[k]=max(near[k],min(close,across/flat/hypot(1,a,b)))
      }
    }
  }
  // 鞋口每个方位离当中多远、多高。鞋口不是正圆，方位差不多的几点里取最窄的。
  const wide=new Float32Array(AROUND),high=new Float32Array(AROUND),turn=(x,z)=>(atan2(x,z)/(2*PI)+1)*AROUND
  for(let i=0;i<AROUND;i++){
    const a=2*PI*i/AROUND
    let gap=9
    for(const [x,y,z] of rim){
      const dx=x-heart[0],dz=z-heart[2],r=hypot(dx,dz),off=1-(dx*sin(a)+dz*cos(a))/r+max(0,r-.2)*.02
      if(off<gap){gap=off;wide[i]=r;high[i]=y-heart[1]}
    }
  }
  // 从鞋口出去的方向没有里子挡着，照鞋口算。
  const d=[0,0,0]
  for(let face=0;face<6;face++)for(let i=0;i<=M;i++)for(let j=0;j<=M;j++){
    const k=cell(face,i,j),n=face>>1
    if(near[k])continue
    d[n]=face&1?-1:1;d[(n+1)%3]=2*i/M-1;d[(n+2)%3]=2*j/M-1
    near[k]=hypot(d[0],d[2])/hypot(...d)/wide[floor(turn(d[0],d[2])+.5)%AROUND]
  }
  // 大多数点都在鞋口底下，不用算方位。
  const low=min(...high),mark={r:0,h:-1}
  const above=(x,y,z)=>{
    if(y<low){mark.h=-1;return mark}
    const u=turn(x,z),i=floor(u),t=u-i,a=i%AROUND,b=(i+1)%AROUND
    mark.h=y-(1-t)*high[a]-t*high[b];mark.r=(1-t)*wide[a]+t*wide[b]
    return mark
  }
  return {
    over(v,flare){
      const x=v.x-heart[0],y=v.y-heart[1],z=v.z-heart[2],{h,r}=above(x,y,z)
      if(h>0)return sqrt(x*x+z*z)/(r+flare*h*h/(h+BEND))
      const ax=abs(x),ay=abs(y),az=abs(z)
      let n=0,main=x,p=y,q=z
      if(ax<ay||ax<az){if(ay>=az){n=1;main=y;p=z;q=x}else{n=2;main=z;p=x;q=y}}
      const big=abs(main)
      if(big<1e-6)return 0
      const g=(p/big+1)/2*M,f=(q/big+1)/2*M,i=min(M-1,floor(g)),j=min(M-1,floor(f)),a=g-i,b=f-j,k=cell(main<0?2*n+1:2*n,i,j),l=k+M+1
      return sqrt(x*x+y*y+z*z)*((1-a)*((1-b)*near[k]+b*near[k+1])+a*((1-b)*near[l]+b*near[l+1]))
    },
    pull(v,k){
      const x=v.x-heart[0],y=v.y-heart[1],z=v.z-heart[2],{h}=above(x,y,z)
      return v.set(heart[0]+x/k,heart[1]+(h>0?y/mix(k,1,smooth(h,0,.05)):y/k),heart[2]+z/k)
    },
  }
}
