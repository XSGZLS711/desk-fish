// 整头头发当一片来算：格子上的结点一列一列竖着连成会弯会拧的细杆，横着松松地牵着，像一件披在头上的斗篷。
// 杆子的拉伸和弯扭两条约束照 InteractiveComputerGraphics/PositionBasedDynamics 里的 Cosserat 杆（MIT，许可证见 LICENSE）。
// 站着和躺稳各是一种自然的样子，中间按 g 慢慢从一种换到另一种。单位米、秒。
import {GRID,spot} from '../cage.mjs'
import {middle} from './layers.mjs'
import {fromAxes,inverse,mul,rotate,unit} from './turns.mjs'
const {hypot,max,min,sqrt,exp,atan2}=Math
export const {across:NA,down:NY}=GRID,n=NA*NY
/** 结点按列存：第 i 列第 j 行。格子里是按行存的。 */
export const id=(i,j)=>i*NY+j
/** 站着时每个结点在头上哪，模型单位。 */
export const standing=new Float64Array(3*n)
for(let i=0;i<NA;i++)for(let j=0;j<NY;j++)standing.set(spot(i,j,middle[j*NA+i]),3*id(i,j))
/** 从位置量出每一节多长、朝哪，相邻两节差多少，左右、斜着各隔多远。 */
export function measure(P){
  const Q=new Float64Array(4*n),len=new Float64Array(n),bent=new Float64Array(4*n),side=new Float64Array(n),slant=new Float64Array(2*n)
  const d=(a,b)=>[0,1,2].map(r=>P[3*b+r]-P[3*a+r])
  for(let i=0;i<NA;i++)for(let j=0;j<NY-1;j++){
    const a=id(i,j),t=d(a,a+1),l=hypot(...t)||1e-9;len[a]=l;for(let r=0;r<3;r++)t[r]/=l
    // 横轴照左右两列的走向。
    const p=id(max(0,i-1),j),q=id(min(NA-1,i+1),j),u=d(p+1,q+1);let s=d(p,q).map((v,r)=>v+u[r])
    const g=s[0]*t[0]+s[1]*t[1]+s[2]*t[2];s=s.map((v,r)=>v-g*t[r]);const m=hypot(...s)||1;s=s.map(v=>v/m)
    fromAxes(Q,4*a,s,[t[1]*s[2]-t[2]*s[1],t[2]*s[0]-t[0]*s[2],t[0]*s[1]-t[1]*s[0]],t)
  }
  for(let i=0;i<NA;i++)for(let j=0;j<NY-2;j++){const a=4*id(i,j);mul(bent,a,inverse(Q,a),0,Q,a+4)}
  for(let i=0;i<NA-1;i++)for(let j=0;j<NY;j++){const a=id(i,j);side[a]=hypot(...d(a,a+NY));if(j<NY-1){slant[2*a]=hypot(...d(a,a+NY+1));slant[2*a+1]=hypot(...d(a+1,a+NY))}}
  return {Q,len,bent,side,slant}
}
// 弯和扭各有多韧，转动比挪动轻多少，拉伸每遍改正几成。
const bend=.0015,twist=.0015,light=1200,shear=.9
/** A、B 是 measure 量出来的站着和躺稳的样子。free 说哪些结点不是连在头上的。 */
export function createCloak(A,B,free){
  const x=new Float64Array(3*n),was=new Float64Array(3*n),v=new Float64Array(3*n),q=new Float64Array(4*n),w=Float64Array.from(free,k=>k?1:0),turning=new Float64Array(n)
  for(let a=0;a<n;a++)turning[a]=a%NY===NY-1?0:w[a]&&w[a+1]?1:w[a+1]?.5:0
  const len=new Float64Array(n),bent=new Float64Array(4*n),side=new Float64Array(n),slant=new Float64Array(2*n)
  /** g 是几成躺稳的样子，narrow 按行给，横着收窄到几成。 */
  function shape(g,narrow){
    for(let a=0;a<n;a++){
      len[a]=A.len[a]+(B.len[a]-A.len[a])*g;side[a]=(A.side[a]+(B.side[a]-A.side[a])*g)*(narrow?.[a%NY]??1)
      for(let e=0;e<2;e++)slant[2*a+e]=A.slant[2*a+e]+(B.slant[2*a+e]-A.slant[2*a+e])*g
      let dot=0
      for(let r=0;r<4;r++)dot+=A.bent[4*a+r]*B.bent[4*a+r]
      for(let r=0;r<4;r++)bent[4*a+r]=A.bent[4*a+r]*(1-g)+(dot<0?-1:1)*B.bent[4*a+r]*g
      unit(bent,4*a)
    }
  }
  const h=new Float64Array(4),h2=new Float64Array(4),g4=new Float64Array(4)
  function rods(){
    for(let i=0;i<NA;i++){
      for(let k=0;k<NY-1;k++){
        const j=id(i,k),p=3*j,u=4*j,wa=w[j],wb=w[j+1],l=len[j],qj=turning[j]*light
        if(!wa&&!wb&&!qj)continue
        const a=q[u],b=q[u+1],d=q[u+2],f=q[u+3],e0=2*(a*d+f*b),e1=2*(b*d-f*a),e2=f*f-a*a-b*b+d*d
        const s=shear/((wa+wb)/l+qj*4*l+1e-9),gx=s*((x[p+3]-x[p])/l-e0),gy=s*((x[p+4]-x[p+1])/l-e1),gz=s*((x[p+5]-x[p+2])/l-e2)
        x[p]+=wa*gx;x[p+1]+=wa*gy;x[p+2]+=wa*gz;x[p+3]-=wb*gx;x[p+4]-=wb*gy;x[p+5]-=wb*gz
        if(qj){h[0]=-b;h[1]=a;h[2]=-f;h[3]=d;g4[0]=gx;g4[1]=gy;g4[2]=gz;g4[3]=0;mul(h2,0,g4,0,h,0);const m=2*qj*l;for(let r=0;r<4;r++)q[u+r]+=m*h2[r];unit(q,u)}
      }
      for(let k=0;k<NY-2;k++){
        const j=id(i,k),u=4*j,a=turning[j]*light,b=turning[j+1]*light
        if(!a&&!b)continue
        h[0]=-q[u];h[1]=-q[u+1];h[2]=-q[u+2];h[3]=q[u+3];mul(h2,0,h,0,q,u+4)
        let p=0,m=0
        for(let r=0;r<4;r++){p+=(h2[r]+bent[u+r])**2;m+=(h2[r]-bent[u+r])**2}
        const sign=m>p?1:-1,s=1/(a+b)
        for(let r=0;r<3;r++)g4[r]=(h2[r]+sign*bent[u+r])*(r<2?bend:twist)*s
        g4[3]=0
        mul(h,0,q,u+4,g4,0);mul(h2,0,q,u,g4,0)
        for(let r=0;r<4;r++){q[u+r]+=a*h[r];q[u+4+r]-=b*h2[r]}
        unit(q,u);unit(q,u+4)
      }
    }
  }
  // 两点离得太远拉回来，太近推开。
  function keep(a,b,lo,hi,k){
    const wa=w[a],wb=w[b]
    if(!wa&&!wb)return
    const i=3*a,j=3*b,dx=x[j]-x[i],dy=x[j+1]-x[i+1],dz=x[j+2]-x[i+2],l=hypot(dx,dy,dz)||1e-9,want=l<lo?lo:l>hi?hi:l
    if(want===l)return
    const s=k*(l-want)/l/(wa+wb)
    x[i]+=wa*s*dx;x[i+1]+=wa*s*dy;x[i+2]+=wa*s*dz;x[j]-=wb*s*dx;x[j+1]-=wb*s*dy;x[j+2]-=wb*s*dz
  }
  function links(){
    for(let i=0;i<NA-1;i++)for(let j=1;j<NY;j++){
      const a=id(i,j);keep(a,a+NY,.7*side[a],1.12*side[a],.12)
      if(j<NY-1){keep(a,a+NY+1,.75*slant[2*a],1.2*slant[2*a],.04);keep(a+1,a+NY,.75*slant[2*a+1],1.2*slant[2*a+1],.04)}
    }
  }
  // 每节的横轴慢慢跟上左右两列的走向，免得自己拧起来。
  const s=[0,0,0],o=[0,0,0],t=[0,0,0]
  function face(){
    for(let i=0;i<NA;i++)for(let j=0;j<NY-1;j++){
      const a=id(i,j),u=4*a
      if(!turning[a])continue
      const p=3*id(max(0,i-1),j),r=3*id(min(NA-1,i+1),j)
      for(let e=0;e<3;e++)s[e]=x[r+e]-x[p+e]+x[r+3+e]-x[p+3+e]
      rotate(q,u,1,0,0,o);rotate(q,u,0,0,1,t)
      const g=s[0]*t[0]+s[1]*t[1]+s[2]*t[2]
      for(let e=0;e<3;e++)s[e]-=g*t[e]
      const l=hypot(...s)
      if(l<1e-4)continue
      const over=(o[1]*s[2]-o[2]*s[1])*t[0]+(o[2]*s[0]-o[0]*s[2])*t[1]+(o[0]*s[1]-o[1]*s[0])*t[2],angle=.025*atan2(over/l,(o[0]*s[0]+o[1]*s[1]+o[2]*s[2])/l)
      for(let e=0;e<3;e++)h[e]=t[e]*angle
      h[3]=1;mul(h2,0,h,0,q,u);for(let r=0;r<4;r++)q[u+r]=h2[r]
      unit(q,u)
    }
  }
  /** 走一小步。force(a,x,y,z,to) 给加速度，drag 是空气阻力，collide 把陷进去的推出来，most 是每秒最快几米：被挡住又忽然松开的不会弹出去。 */
  function step(dt,{force,drag,collide,most}){
    const f=[0,0,0],k=exp(-drag*dt)
    for(let a=0;a<n;a++){
      const p=3*a;was[p]=x[p];was[p+1]=x[p+1];was[p+2]=x[p+2]
      if(!w[a])continue
      force(a,x[p],x[p+1],x[p+2],f)
      for(let r=0;r<3;r++){v[p+r]=v[p+r]*k+f[r]*dt;x[p+r]+=v[p+r]*dt}
    }
    links();rods();face();collide()
    for(let a=0;a<n;a++){
      const p=3*a
      if(!w[a]){v[p]=v[p+1]=v[p+2]=0;continue}
      const l=hypot(x[p]-was[p],x[p+1]-was[p+1],x[p+2]-was[p+2]),m=most*dt
      if(l>m)for(let r=0;r<3;r++)x[p+r]=was[p+r]+(x[p+r]-was[p+r])*m/l
      for(let r=0;r<3;r++)v[p+r]=(x[p+r]-was[p+r])/dt
    }
  }
  return {x,was,v,w,q,turning,shape,step}
}
