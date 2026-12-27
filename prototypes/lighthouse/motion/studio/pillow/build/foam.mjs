// 枕芯：一格一格的软填充，每格拆成五个四面体，压扁了就往四周鼓，松开慢慢鼓回来。外面的枕套就是它的皮。
// 解法移植自 Ten Minute Physics 第 10 课（Matthias Müller，MIT 许可，见 ../../quilt/build/LICENSE）：边长管形状，四面体的体积管鼓不鼓，每一帧拆成很多小步，每小步只解一遍。
// 头和床怎么挡、摩擦是这里加的。
import {centre,cols,rows,size} from '../nodes.mjs'
import {across} from './stage.mjs'
const {max,min,sqrt,hypot,exp,abs}=Math
// 上下分几层。缝在离底下几成高的地方。
const LAYERS=4,SEAM=.34
// 边长多软，体积多软，枕套比里面硬几倍；往下坠多快，动起来多大阻力。
const SOFT=2e-5,GAS=1e-13,CASE=4,FALL=3,DRAG=7
const STEPS=12
// 底下正中这么大一块压住了不动，再往外的能在床单上滑，头一压，四边就往外撑开。
const HELD=.3,SLIP=.12
/** bed 是床面平时多高。 */
export function foam({bed=.325}={}){
  const id=[],spots=[],at=(i,j,k)=>id[(i*rows+j)*(LAYERS+1)+k]
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    const u=2*i/(cols-1)-1,w=2*j/(rows-1)-1,seam=!i||!j||i===cols-1||j===rows-1
    // 四边往里收一点，四个角就尖出来，像真的枕头。
    const x=centre[0]+u*size.wide/2*(1-.05*(1-w*w)),z=centre[1]+w*size.deep/2*(1-.05*(1-u*u)),thick=size.thick*sqrt((1-abs(u)**2.6)*(1-abs(w)**2.6))
    for(let k=0;k<=LAYERS;k++){
      if(seam&&k){id.push(at(i,j,0));continue}
      id.push(spots.length/3);spots.push(x,bed+size.thick*SEAM+thick*(seam?0:k/LAYERS-SEAM),z)
    }
  }
  const x=Float64Array.from(spots),count=x.length/3,old=new Float64Array(3*count),v=new Float64Array(3*count)
  // 边：先是上下两面的枕套，再是里面每一格的八个角两两连着。
  const seen=new Set(),A=[],B=[],L=[],K=[]
  const link=(a,b,kind)=>{const key=min(a,b)*count+max(a,b);if(a===b||seen.has(key))return;seen.add(key);A.push(3*a);B.push(3*b);L.push(hypot(x[3*a]-x[3*b],x[3*a+1]-x[3*b+1],x[3*a+2]-x[3*b+2]));K.push(kind)}
  for(const k of [LAYERS,0])for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    if(i+1<cols)link(at(i,j,k),at(i+1,j,k),1)
    if(j+1<rows)link(at(i,j,k),at(i,j+1,k),1)
    if(i+1<cols&&j+1<rows){link(at(i,j,k),at(i+1,j+1,k),2);link(at(i+1,j,k),at(i,j+1,k),2)}
  }
  const tets=[],full=[]
  const volume=(a,b,c,d)=>{const [p,q,r]=[b,c,d].map(n=>[0,1,2].map(o=>x[3*n+o]-x[3*a+o]));return (p[0]*(q[1]*r[2]-q[2]*r[1])+p[1]*(q[2]*r[0]-q[0]*r[2])+p[2]*(q[0]*r[1]-q[1]*r[0]))/6}
  for(let i=0;i<cols-1;i++)for(let j=0;j<rows-1;j++)for(let k=0;k<LAYERS;k++){
    const c=[0,1].flatMap(d=>[at(i,j,k+d),at(i+1,j,k+d),at(i,j+1,k+d),at(i+1,j+1,k+d)])
    for(let a=0;a<8;a++)for(let b=a+1;b<8;b++)link(c[a],c[b],0)
    // 相邻两格的切法左右翻过来，斜边才对得上。
    for(const five of (i+j+k)%2?[[0,1,2,4],[3,1,7,2],[5,1,4,7],[6,2,7,4],[1,2,4,7]]:[[1,0,5,3],[2,0,3,6],[4,0,6,5],[7,3,5,6],[0,3,6,5]]){
      let t=five.map(n=>c[n]),V=volume(...t)
      if(V<0){t=[t[0],t[2],t[1],t[3]];V=-V}
      if(V>1e-9){tets.push(...t.map(n=>3*n));full.push(6*V)}
    }
  }
  const [a_,b_,k_,t_]=[A,B,K,tets].map(x=>Int32Array.from(x)),l_=Float64Array.from(L),v_=Float64Array.from(full)
  // 挨着床单时有多涩。
  const grip=new Float64Array(count).fill(.5)
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)grip[at(i,j,0)]=hypot(2*i/(cols-1)-1,2*j/(rows-1)-1)<HELD?1:SLIP
  /** 走一帧。head(x,z) 是压在上面的东西此处最低在哪；sheet(x,z) 是床面多高。一小步一小步地问，share 是这一帧走了几成。 */
  function step(frame,{head,sheet=()=>bed,ready,drag=DRAG}={}){
    const dt=frame/STEPS,alpha=[SOFT,SOFT/CASE,SOFT/CASE*2].map(c=>c/dt/dt),gas=36*GAS/dt/dt,damp=exp(-drag*dt)
    for(let n=0;n<STEPS;n++){
      ready?.((n+1)/STEPS)
      for(let i=0;i<3*count;i+=3){
        old[i]=x[i];old[i+1]=x[i+1];old[i+2]=x[i+2]
        v[i+1]-=FALL*dt
        const fast=hypot(v[i],v[i+1],v[i+2])*dt,f=fast>.004?.004/fast:damp
        for(let c=0;c<3;c++){v[i+c]*=f;x[i+c]+=v[i+c]*dt}
      }
      for(let l=0;l<a_.length;l++){
        const a=a_[l],b=b_[l],dx=x[a]-x[b],dy=x[a+1]-x[b+1],dz=x[a+2]-x[b+2],d=sqrt(dx*dx+dy*dy+dz*dz)
        if(!d)continue
        const g=(l_[l]-d)/(2+alpha[k_[l]])/d
        x[a]+=g*dx;x[a+1]+=g*dy;x[a+2]+=g*dz
        x[b]-=g*dx;x[b+1]-=g*dy;x[b+2]-=g*dz
      }
      for(let t=0;t<v_.length;t++){
        const a=t_[4*t],b=t_[4*t+1],c=t_[4*t+2],d=t_[4*t+3]
        const bx=x[b]-x[a],by=x[b+1]-x[a+1],bz=x[b+2]-x[a+2],cx=x[c]-x[a],cy=x[c+1]-x[a+1],cz=x[c+2]-x[a+2],dx=x[d]-x[a],dy=x[d+1]-x[a+1],dz=x[d+2]-x[a+2]
        const px=cy*dz-cz*dy,py=cz*dx-cx*dz,pz=cx*dy-cy*dx,qx=dy*bz-dz*by,qy=dz*bx-dx*bz,qz=dx*by-dy*bx,rx=by*cz-bz*cy,ry=bz*cx-bx*cz,rz=bx*cy-by*cx
        const ox=-px-qx-rx,oy=-py-qy-ry,oz=-pz-qz-rz
        const g=(v_[t]-bx*px-by*py-bz*pz)/(ox*ox+oy*oy+oz*oz+px*px+py*py+pz*pz+qx*qx+qy*qy+qz*qz+rx*rx+ry*ry+rz*rz+gas)
        x[a]+=g*ox;x[a+1]+=g*oy;x[a+2]+=g*oz
        x[b]+=g*px;x[b+1]+=g*py;x[b+2]+=g*pz
        x[c]+=g*qx;x[c+1]+=g*qy;x[c+2]+=g*qz
        x[d]+=g*rx;x[d+1]+=g*ry;x[d+2]+=g*rz
      }
      for(let i=0;i<count;i++){
        const k=3*i,X=x[k],Z=x[k+2]
        let rough=0
        const low=head?.(X,Z)??Infinity
        if(x[k+1]>low-.004){
          // 顺着头的弧面往外推，一小步最多推六毫米。蹭着头发走得慢。
          const e=.012,gx=(head(X+e,Z)-head(X-e,Z))/(2*e),gz=(head(X,Z+e)-head(X,Z-e))/(2*e),one=1/sqrt(1+gx*gx+gz*gz),d=min(.006,(x[k+1]-low+.004)*one)
          x[k]+=gx*one*d;x[k+1]-=one*d;x[k+2]+=gz*one*d;rough=.9
        }
        const floor=sheet(X,Z)+.003
        if(x[k+1]<floor){x[k+1]=floor;rough=max(rough,grip[i])}
        if(rough){x[k]-=rough*(x[k]-old[k]);x[k+2]-=rough*(x[k+2]-old[k+2])}
      }
      for(let k=0;k<3*count;k++)v[k]=(x[k]-old[k])/dt
    }
  }
  return {x,step,at:(i,j,below)=>at(i,j,below?0:LAYERS)}
}
