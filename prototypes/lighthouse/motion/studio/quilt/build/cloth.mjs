// 布料：一张方格布，邻点之间的距离不变，隔一点的管弯不弯，布和布之间隔着厚度。
// 解法移植自 Ten Minute Physics 第 14、15 课（Matthias Müller，MIT 许可，见同目录 LICENSE）：
// 每一帧拆成很多小步，每小步只解一遍约束（XPBD small steps）。摩擦、碰身子、碰床垫是这里加的。
const {max,min,sqrt,floor,abs,hypot}=Math
class Hash{
  constructor(spacing,count){
    this.spacing=spacing;this.size=5*count;this.count=count
    this.start=new Int32Array(this.size+1);this.entry=new Int32Array(count)
    this.first=new Int32Array(count+1);this.near=new Int32Array(24*count)
  }
  key(x,y,z){return abs((x*92837111)^(y*689287499)^(z*283923481))%this.size}
  cell(p,i){const s=this.spacing;return this.key(floor(p[3*i]/s),floor(p[3*i+1]/s),floor(p[3*i+2]/s))}
  // 记下每个点附近 reach 以内编号比它小的点，这一帧里都用这张表。skip 说明哪些不用管。
  gather(p,reach,skip){
    const {start,entry,spacing:s}=this
    start.fill(0)
    for(let i=0;i<this.count;i++)start[this.cell(p,i)]++
    let sum=0
    for(let i=0;i<this.size;i++){sum+=start[i];start[i]=sum}
    start[this.size]=sum
    for(let i=0;i<this.count;i++)entry[--start[this.cell(p,i)]]=i
    let n=0
    const far=reach*reach
    for(let i=0;i<this.count;i++){
      this.first[i]=n
      const x=p[3*i],y=p[3*i+1],z=p[3*i+2]
      for(let a=floor((x-reach)/s);a<=floor((x+reach)/s);a++)for(let b=floor((y-reach)/s);b<=floor((y+reach)/s);b++)for(let c=floor((z-reach)/s);c<=floor((z+reach)/s);c++){
        const h=this.key(a,b,c)
        for(let k=start[h];k<start[h+1];k++){
          const j=entry[k]
          if(j>=i||skip(i,j))continue
          const dx=p[3*j]-x,dy=p[3*j+1]-y,dz=p[3*j+2]-z
          if(dx*dx+dy*dy+dz*dz>far)continue
          if(n<this.near.length)this.near[n++]=j
        }
      }
    }
    this.first[this.count]=n
  }
}
/**
 * cols×rows 个点，隔 gap 米一个。place(i,j) 给出每个点开头在哪。
 * bend 越小越硬，thick 是两层布叠在一起时中面隔多远。
 */
export function cloth({cols,rows,gap,thick,bend=.02,shear=1e-4,place}){
  const count=cols*rows,at=(i,j)=>i*rows+j
  const x=new Float64Array(3*count),old=new Float64Array(3*count),v=new Float64Array(3*count),w=new Float64Array(count).fill(1)
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)x.set(place(i,j),3*at(i,j))
  const links=[]
  // 拉、斜、弯。边先纵后横交错着解，免得总往一个方向漂。
  for(const [a,b,c,d,kind] of [[0,0,0,1,0],[0,0,1,0,0],[0,0,1,1,1],[0,1,1,0,1],[0,0,0,2,2],[0,0,2,0,2]])
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const p=i+a,q=j+b,r=i+c,s=j+d
      if(p<cols&&r<cols&&q<rows&&s<rows)links.push([at(p,q),at(r,s),gap*hypot(r-p,s-q),kind])
    }
  const A=Int32Array.from(links,l=>l[0]),B=Int32Array.from(links,l=>l[1]),L=Float64Array.from(links,l=>l[2]),K=Uint8Array.from(links,l=>l[3])
  const hash=new Hash(gap,count)
  const close=(i,j)=>{const a=floor(i/rows)-floor(j/rows),b=i%rows-j%rows;return hypot(a,b)*gap<thick*1.25&&hypot(a,b)<2.3}
  const s={count,cols,rows,gap,thick,x,v,w,at,bend,shear,drag:1.2,gravity:9.8,grip:.4}
  // 把第 k 个数慢慢往 goal 挪，不带起速度。far 是一小步最多挪多少。
  s.nudge=(k,goal,share,far)=>{const d=max(-far,min(far,share*(goal-x[k])));x[k]+=d;old[k]+=d}
  // solid(p,i,old) 把点从身子和床垫里推出来，返回这一处有多涩，没碰着返回 0。
  s.step=(frame,steps,{solid,hold}={})=>{
    const dt=frame/steps,fastest=.2*thick/dt,alpha=[0,s.shear/dt/dt,s.bend/dt/dt]
    hash.gather(x,thick+min(.03,2*.2*thick*steps*.25),close)
    for(let n=0;n<steps;n++){
      const damp=Math.exp(-s.drag*dt)
      for(let i=0;i<count;i++){
        const k=3*i
        old[k]=x[k];old[k+1]=x[k+1];old[k+2]=x[k+2]
        if(!w[i])continue
        v[k+1]-=s.gravity*dt
        let f=damp
        const speed=sqrt(v[k]**2+v[k+1]**2+v[k+2]**2)
        if(speed*f>fastest)f=fastest/speed
        for(let c=0;c<3;c++){v[k+c]*=f;x[k+c]+=v[k+c]*dt}
      }
      hold?.((n+1)/steps)
      for(let l=0;l<A.length;l++){
        const a=3*A[l],b=3*B[l],wa=w[A[l]],wb=w[B[l]],sum=wa+wb
        if(!sum)continue
        const dx=x[a]-x[b],dy=x[a+1]-x[b+1],dz=x[a+2]-x[b+2],d=sqrt(dx*dx+dy*dy+dz*dz)
        if(!d)continue
        // 弯的那一种只顶着不让折，摊平了不往回拽。
        const g=-(d-L[l])/(sum+alpha[K[l]])/d
        x[a]+=g*wa*dx;x[a+1]+=g*wa*dy;x[a+2]+=g*wa*dz
        x[b]-=g*wb*dx;x[b+1]-=g*wb*dy;x[b+2]-=g*wb*dz
      }
      for(let i=0;i<count;i++)for(let k=hash.first[i];k<hash.first[i+1];k++){
        const j=hash.near[k],a=3*i,b=3*j,wa=w[i],wb=w[j],sum=wa+wb
        if(!sum)continue
        const dx=x[b]-x[a],dy=x[b+1]-x[a+1],dz=x[b+2]-x[a+2],q=dx*dx+dy*dy+dz*dz
        if(q>=thick*thick||!q)continue
        const d=sqrt(q),g=(thick-d)/d/sum
        x[a]-=g*wa*dx;x[a+1]-=g*wa*dy;x[a+2]-=g*wa*dz
        x[b]+=g*wb*dx;x[b+1]+=g*wb*dy;x[b+2]+=g*wb*dz
        // 贴着的两层互相带着走。
        for(let c=0;c<3;c++){
          const m=((x[a+c]-old[a+c])-(x[b+c]-old[b+c]))*.5*s.grip
          if(wa)x[a+c]-=m
          if(wb)x[b+c]+=m
        }
      }
      if(solid)for(let i=0;i<count;i++)if(w[i]){
        const rough=solid(x,3*i,old)
        if(rough){const k=3*i;x[k]-=rough*(x[k]-old[k]);x[k+2]-=rough*(x[k+2]-old[k+2])}
      }
      for(let k=0;k<x.length;k++)v[k]=(x[k]-old[k])/dt
    }
  }
  return s
}
