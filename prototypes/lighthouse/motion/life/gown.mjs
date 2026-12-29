// 坐下、坐着、起身时，整条裙子当一块真的布来算：腰上缝住，自己往下垂，碰到腿、垫子、手就让开。
// 裙子绕身一圈织成一张网，蓝裙、内衬、花边、围裙和小兜都记着自己在网上哪一格、离网多高。
// 网怎么弯它们就一起怎么弯，前后次序不会乱，几层之间不会互相戳穿。
// 解法移植自 Ten Minute Physics 第 14 课的布（Matthias Müller，MIT 许可，见 ../studio/quilt/build/LICENSE）：
// 每一帧拆成几小步，每小步只解一遍边长（XPBD small steps）。碰身子、碰垫子、照着站姿往回拉是这里加的。
import * as T from 'three'
const {sin,cos,hypot,max,min,exp,sqrt,floor,ceil,atan2,PI}=Math
const smooth=T.MathUtils.smoothstep
const V=(...p)=>new T.Vector3(...p)
// 绕身几格，从腰到花边几格。TOP、LOW 是模型站直时网的上沿和下沿，MID 是裙子中轴在身前多远，单位米。
export const COLUMNS=48,ROWS=14
const TOP=-.118,LOW=-.414,MID=.104,size=COLUMNS*ROWS
// 腰上这么多行照身子走，不参与算。
const PINNED=1
const UNIT=.2
// 小兜占网上正中这么几列、到第几行。
const POUCH={half:6,low:6}
// 从这一行起算裙边，两腿之间垂得下去。
const HANG=8
// 布往里、往外各还剩多少地方，超过这么多就不用管了，单位米。
const FREE=.06
// 坐稳以后腿和胯一格挪不到 STIR，就算不动了。不动过了 CALM 秒，布该摊在哪不再改，慢慢落定；过了 REST 秒就不算了，
// 等腿挪开 STIR 的五倍，或者手碰得着裙子又挪了一毫米，再接着算。不这样裙边搭在垫子边上会一直轻轻地抖，也白白费电。单位米、秒。
const STIR=1e-4,CALM=.4,REST=2
// 褶子压扁以后几层布叠起来，往里、往外各有多厚；地方再窄，褶子也留两毫米。单位米。
const DEEP=[.011,.0086],LEAST=.002
// 裙子自己垂还不到这么多成的时候，可以直接从照着身子走的样子接着算。
const START=.2
// 布在边沿里头还是外头，要过了线 SWAY 才改主意，不来回变。单位米。
const SWAY=.012
const level=j=>TOP+(LOW-TOP)*j/(ROWS-1)
// 三次 B 样条。四个格点的份量，和它们的变化率。
const basis=(f,w,d)=>{
  const g=1-f
  w[0]=g*g*g/6;w[1]=(4-6*f*f+3*f*f*f)/6;w[2]=(1+3*f+3*f*f-3*f*f*f)/6;w[3]=f*f*f/6
  d[0]=-g*g/2;d[1]=(3*f*f-4*f)/2;d[2]=(1+2*f-3*f*f)/2;d[3]=f*f/2
}
const wu=[0,0,0,0],wv=[0,0,0,0],du=[0,0,0,0],dv=[0,0,0,0]
/** 网上 (u,v) 处的位置 at，绕身方向 left、往下方向 down，和褶子留几成 keep。net 每格四个数。 */
export function weave(net,u,v,at){
  const i=floor(u),j=min(ROWS-1,max(0,floor(v)))
  basis(u-i,wu,du);basis(v-j,wv,dv)
  at.x=at.y=at.z=at.keep=at.lx=at.ly=at.lz=at.dx=at.dy=at.dz=0
  for(let b=0;b<4;b++){
    const row=min(ROWS-1,max(0,j+b-1))*COLUMNS
    for(let a=0;a<4;a++){
      const k=4*(row+((i+a-1)%COLUMNS+COLUMNS)%COLUMNS),w=wu[a]*wv[b],l=du[a]*wv[b],d=wu[a]*dv[b]
      const x=net[k],y=net[k+1],z=net[k+2]
      at.x+=w*x;at.y+=w*y;at.z+=w*z;at.keep+=w*net[k+3]
      at.lx+=l*x;at.ly+=l*y;at.lz+=l*z
      at.dx+=d*x;at.dy+=d*y;at.dz+=d*z
    }
  }
  // 朝外的方向。left 朝她左边，down 往下，叉出来朝外。
  const nx=at.dy*at.lz-at.dz*at.ly,ny=at.dz*at.lx-at.dx*at.lz,nz=at.dx*at.ly-at.dy*at.lx,n=1/max(1e-12,hypot(nx,ny,nz))
  at.nx=nx*n;at.ny=ny*n;at.nz=nz*n
  return at
}
const spot={}
// 离网 off 高的一点最后多高。褶子先留 keep 成，再看那一面还剩多少地方（within 往里，beyond 往外），收在里面。
// 每一层都从自己压扁时的高度 ply 算起，几层收得一样多，所以怎么收次序都不变，也不会挤到同一处。连几层都放不下时，一起变薄。
const tucked=(off,ply,keep,within,beyond)=>{
  const fold=(off-ply)*keep,thin=(room,k)=>min(1,room*UNIT/(DEEP[k]+LEAST))
  const side=fold<0?0:1,room=side?beyond:within,limit=max(LEAST*thin(room,side),room*UNIT-DEEP[side])/UNIT
  return ply*(ply<0?thin(within,0):thin(beyond,1))+fold/sqrt(sqrt(1+(fold/limit)**4))
}
/**
 * 着色器里的同一条公式。gownAt 是每个点在网上哪一格、离网多高、照网弯几成。
 * gownTilt 是法线在网面上的三个分量，第四个数是褶子压扁以后它在哪一层，见 plies。
 */
export const gownGLSL=/* glsl */`
uniform sampler2D gown;
uniform float gownOn;
attribute vec4 gownAt;
attribute vec4 gownTilt;
vec4 gownBasis(float f){float g=1.-f;return vec4(g*g*g,4.-6.*f*f+3.*f*f*f,1.+3.*f+3.*f*f-3.*f*f*f,f*f*f)/6.;}
vec4 gownSlope(float f){float g=1.-f;return vec4(-g*g,3.*f*f-4.*f,1.+2.*f-3.*f*f,f*f)*.5;}
// 图的下半张记着每一格往里、往外各还剩多少地方。
vec2 gownRoom(ivec2 k){return texelFetch(gown,ivec2(k.x%${COLUMNS},min(k.y,${ROWS-1})+${ROWS}),0).rg;}
vec3 gownWear(out vec3 tilt){
 ivec2 k=ivec2(floor(gownAt.xy)),r=ivec2(1,0);
 vec2 f=gownAt.xy-vec2(k);
 vec4 wu=gownBasis(f.x),wv=gownBasis(f.y),du=gownSlope(f.x),dv=gownSlope(f.y);
 vec4 at=vec4(0.);vec3 left=vec3(0.),down=vec3(0.);
 for(int b=0;b<4;b++){
  int row=clamp(k.y+b-1,0,${ROWS-1});
  vec4 sum=vec4(0.);vec3 turn=vec3(0.);
  for(int a=0;a<4;a++){
   vec4 p=texelFetch(gown,ivec2((k.x+a-1+${COLUMNS})%${COLUMNS},row),0);
   sum+=wu[a]*p;turn+=du[a]*p.xyz;
  }
  at+=wv[b]*sum;left+=wv[b]*turn;down+=dv[b]*sum.xyz;
 }
 vec3 off=normalize(cross(down,left));
 left=normalize(left);
 down=cross(left,off);
 tilt=normalize(gownTilt.x*at.w*left+gownTilt.y*at.w*down+gownTilt.z*off);
 vec2 room=mix(mix(gownRoom(k),gownRoom(k+r),f.x),mix(gownRoom(k+r.yx),gownRoom(k+r.xx),f.x),f.y);
 const vec2 deep=vec2(${DEEP.map(d=>(d/UNIT).toFixed(4))}),least=vec2(${(LEAST/UNIT).toFixed(4)});
 vec2 thin=min(vec2(1.),room/(deep+least)),limit=max(least*thin,room-deep);
 float ply=gownTilt.w,fold=(gownAt.z-ply)*at.w,tight=fold/(fold<0.?limit.x:limit.y);
 tight*=tight;
 return at.xyz+off*(ply*(ply<0.?thin.x:thin.y)+fold/sqrt(sqrt(1.+tight*tight)));
}
`
// 解一小组联立方程，网的形状用它配。
function solve(A,b){
  const n=b.length
  for(let c=0;c<n;c++){
    let p=c
    for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r
    ;[A[c],A[p]]=[A[p],A[c]];[b[c],b[p]]=[b[p],b[c]]
    for(let r=c+1;r<n;r++){const f=A[r][c]/A[c][c];for(let k=c;k<n;k++)A[r][k]-=f*A[c][k];b[r]-=f*b[c]}
  }
  for(let c=n-1;c>=0;c--){for(let k=c+1;k<n;k++)b[c]-=A[c][k]*b[k];b[c]/=A[c][c]}
  return b
}
/** 模型站直时的网：每一行一圈，走在蓝裙和内衬两层的正中。褶子抹平了，它们记成离网多高。 */
function loom(points){
  const shape=(a,t)=>[0,1,2,3,4].flatMap(k=>[1,t,t*t,t*t*t].map(p=>p*cos(k*a))),n=20
  const A=Array.from({length:n},()=>new Float64Array(n)),b=new Float64Array(n)
  for(const [x,y,z] of points){
    const f=shape(atan2(x,z-MID),(TOP-y)/(TOP-LOW)),r=hypot(x,z-MID)
    for(let i=0;i<n;i++){b[i]+=f[i]*r;for(let k=0;k<n;k++)A[i][k]+=f[i]*f[k]}
  }
  const c=solve(A,b),net=new Float32Array(4*size)
  for(let j=0;j<ROWS;j++)for(let i=0;i<COLUMNS;i++){
    const a=2*PI*i/COLUMNS,r=shape(a,j/(ROWS-1)).reduce((sum,f,k)=>sum+f*c[k],0)
    net.set([r*sin(a),level(j),MID+r*cos(a),1],4*(j*COLUMNS+i))
  }
  return net
}
const skirts=/^(02|05|06|24)__|^围裙_/
// 褶子压扁以后几层布从里到外怎么叠，单位米：朝里的一面、朝外的一面各离网多高。小兜、小鲸鱼再比围裙高一个 loft。
const plies={24:[-.011,-.010],'05':[-.0075,-.005],'02':[-.004,.0015],'06':[.004,.007]}
// 布碰到垫子：从上面压下来托住，从旁边过来挡在外面，边是圆的。
// 床面和站着时的裙摆差不多高，往后坐时该坐到床上去的裙摆要顺着床沿滑上去，不能夹在床和腿中间：
// ramp 是在床沿外面多远就开始往上托，低于床面 lip 以内的才托，inside 是这一格该不该上去。d、b 是从旁边、从上面各陷进去多少。
// 毯子搭在床沿外面的两道边又窄又斜，照直往上、往外推会推过头，布就一格高一格低地跳。lean 从 k 起四个数记着垫面和边沿在这里朝哪边斜，照斜的推。
const RIM=.022
function press(seat,x,a,d,b,inside,lean,k){
 if(inside&&seat.ramp&&d>-seat.ramp&&b<seat.lip){
   const up=b-seat.lip*max(0,-d/seat.ramp)
   if(up<=0)return false
   x[a+1]+=min(up,.006)
   return true
 }
 if(d<=0||b<=0)return false
 const u=1/sqrt(1+lean[k]*lean[k]+lean[k+1]*lean[k+1]),l=1/max(1e-6,hypot(lean[k+2],lean[k+3]))
 const nx=-lean[k]*u,nz=-lean[k+1]*u,ox=-lean[k+2]*l,oz=-lean[k+3]*l,high=b*u,deep=d*l
 if(deep<RIM&&high<RIM){
   const p=RIM-deep,q=RIM-high,h=hypot(p,q),g=RIM/h-1
   if(g<0||!h)return false
   x[a]+=(ox*p+nx*q)*g;x[a+1]+=u*q*g;x[a+2]+=(oz*p+nz*q)*g
 }else if(high<deep){x[a]+=nx*high;x[a+1]+=u*high;x[a+2]+=nz*high}
 else{x[a]+=ox*deep;x[a+2]+=oz*deep}
 return true
}
/**
 * 把裙子各层绑到一张网上。返回：
 * bind 给一块网格记下每个点在网上的位置；step 每一帧走一步；uniforms 给着色器用；wear 是脚本里的同一套弯法。
 */
export function gown(rig){
  const cloth=[],legs={}
  rig.root.traverse(m=>{
    if(!m.isSkinnedMesh)return
    if(skirts.test(m.name))cloth.push(m)
    const leg={10:'L',32:'L',12:'R',20:'R'}[m.name.slice(0,2)]
    if(leg&&m.name.startsWith('__',2))(legs[leg]??=[]).push(m)
  })
  const {skeleton}=cloth[0],{bones,boneInverses}=skeleton
  const shell=cloth.filter(m=>/^(02|05|24)__/.test(m.name))
  const read=(m,i,p)=>p.fromBufferAttribute(m.geometry.attributes.position,i).multiplyScalar(UNIT)
  const p=V(),q=V(),points=shell.flatMap(m=>Array.from({length:m.geometry.attributes.position.count},(_,i)=>read(m,i,p).toArray()))
  const plain=loom(points)
  // 离得最近的网面：从同一个方向、同一个高度起，挪几次就贴上了。
  function near(q){
    let u=atan2(q.x,q.z-MID)/(2*PI)*COLUMNS,v=min(ROWS-1,max(0,(TOP-q.y)/(TOP-LOW)*(ROWS-1)))
    for(let n=0;n<8;n++){
      const s=weave(plain,u,v,spot),x=q.x-s.x,y=q.y-s.y,z=q.z-s.z
      const ll=s.lx**2+s.ly**2+s.lz**2,dd=s.dx**2+s.dy**2+s.dz**2,ld=s.lx*s.dx+s.ly*s.dy+s.lz*s.dz
      const l=x*s.lx+y*s.ly+z*s.lz,d=x*s.dx+y*s.dy+z*s.dz,k=1/(ll*dd-ld*ld)
      u+=(l*dd-d*ld)*k;v=min(ROWS-1,max(0,v+(d*ll-l*ld)*k))
    }
    const s=weave(plain,u,v,spot)
    return {u:(u%COLUMNS+COLUMNS)%COLUMNS,v,off:(q.x-s.x)*s.nx+(q.y-s.y)*s.ny+(q.z-s.z)*s.nz,s}
  }
  function bind(mesh){
    const [inner,outer]=plies[mesh.name.slice(0,2)]??[plies['06'][1],plies['06'][1]],lace=mesh.name.startsWith('05')
    const g=mesh.geometry,{position:at,normal,loft}=g.attributes,where=new Float32Array(4*at.count),tilt=new Float32Array(4*at.count),outward=new Float32Array(3*at.count)
    for(let i=0;i<at.count;i++){
      read(mesh,i,p)
      const {u,v,off,s}=near(p),n=V().fromBufferAttribute(normal,i),l=V(s.lx,s.ly,s.lz).normalize(),o=V(s.nx,s.ny,s.nz),d=l.clone().cross(o)
      // 裙边薄，蓝裙收到网面上，花边在它里面，自己有里外两面。
      const hem=loft?0:smooth(v,8.5,10.5),face=smooth(n.dot(o),-.5,.5)
      const ply=(1-hem)*(inner+(outer-inner)*face)-hem*(lace?.006-.004*face:inner<-.009?.0065:0)
      // 腰带往上照旧跟着身子，往下三厘米里慢慢交给网。
      where.set([u,v,off/UNIT,smooth(-p.y,.126,.156)],4*i)
      tilt.set([n.dot(l),n.dot(d),n.dot(o),(ply+(loft?.getX(i)??0))/UNIT],4*i)
      o.toArray(outward,3*i)
    }
    g.setAttribute('gownAt',new T.BufferAttribute(where,4))
    g.setAttribute('gownTilt',new T.BufferAttribute(tilt,4))
    if(loft)pouches.push({at,version:at.version,rest:at.array.slice(),outward,where:g.attributes.gownAt,plain:where.slice()})
  }
  // 花边缝在蓝裙里面。模型里两层正好贴着，有几个褶子尖还伸到了外面。凡是同一处有蓝裙的，都收到它里面去，连着的一片跟着走。
  function tuck(lace,skirt){
    const at=lace.geometry.attributes.gownAt,to=skirt.geometry.attributes.gownAt,face=skirt.geometry.index.array,bins=Array.from({length:size},()=>[])
    for(let t=0;t<face.length;t+=3){
      const a=[0,1,2].flatMap(k=>[to.getX(face[t+k]),to.getY(face[t+k]),to.getZ(face[t+k])])
      if(max(a[1],a[4],a[7])<7)continue
      for(const k of [3,6])a[k]-=COLUMNS*Math.round((a[k]-a[0])/COLUMNS)
      for(let j=max(0,floor(min(a[1],a[4],a[7])));j<=min(ROWS-1,floor(max(a[1],a[4],a[7])));j++)
        for(let i=floor(min(a[0],a[3],a[6]));i<=floor(max(a[0],a[3],a[6]));i++)bins[j*COLUMNS+(i%COLUMNS+COLUMNS)%COLUMNS].push(a)
    }
    const down=new Float32Array(at.count)
    for(let i=0;i<at.count;i++){
      const u=at.getX(i),v=at.getY(i),z=at.getZ(i)
      for(const [a,b,c,d,e,f,g,h,k] of bins[min(ROWS-1,floor(v))*COLUMNS+floor(u)%COLUMNS]){
        const p=u+COLUMNS*Math.round((a-u)/COLUMNS),q=(e-h)*(a-g)+(g-d)*(b-h),s=((e-h)*(p-g)+(g-d)*(v-h))/q,t=((h-b)*(p-g)+(a-g)*(v-h))/q
        if(s<0||t<0||s+t>1)continue
        down[i]=min(down[i],s*c+t*f+(1-s-t)*k-.0008/UNIT-z)
      }
    }
    const same=new Map(),spots=Array.from({length:at.count},(_,i)=>{const k=[0,1,2].map(n=>lace.geometry.attributes.position.getComponent(i,n).toFixed(5)).join();return same.get(k)??(same.set(k,i),i)})
    const ties=Array.from({length:at.count},()=>new Set()),ix=lace.geometry.index.array
    for(let t=0;t<ix.length;t+=3)for(let k=0;k<3;k++){const a=spots[ix[t+k]],b=spots[ix[t+(k+1)%3]];ties[a].add(b);ties[b].add(a)}
    spots.forEach((s,i)=>{down[s]=min(down[s],down[i])})
    const need=down.slice()
    for(let n=0;n<4;n++){
      const last=down.slice()
      ties.forEach((near,i)=>{if(near.size){let sum=0;for(const k of near)sum+=last[k];down[i]=min(need[i],sum/near.size)}})
    }
    spots.forEach((s,i)=>at.setZ(i,at.getZ(i)+down[s]))
  }
  // 小兜随时会鼓起来、撑开，鼓多高跟着改。
  const pouches=[]
  function swell(){
    for(const o of pouches){
      if(o.version===o.at.version)continue
      o.version=o.at.version
      for(let i=0;i<o.at.count;i++){
        let more=0
        for(let k=0;k<3;k++)more+=(o.at.array[3*i+k]-o.rest[3*i+k])*o.outward[3*i+k]
        o.where.array[4*i+2]=o.plain[4*i+2]+more
      }
      o.where.needsUpdate=true
    }
  }
  // 网上每一格跟着哪几根骨头，照贴着它的蓝裙和内衬来。
  const held=Array.from({length:size},()=>new Map())
  for(const m of shell){
    const {skinIndex:joint,skinWeight:weight,position:at}=m.geometry.attributes
    for(let i=0;i<at.count;i++){
      read(m,i,p)
      const u=atan2(p.x,p.z-MID)/(2*PI)*COLUMNS,v=(TOP-p.y)/(TOP-LOW)*(ROWS-1)
      for(let j=max(0,ceil(v-4));j<=min(ROWS-1,floor(v+4));j++)for(let c=ceil(u-4);c<=floor(u+4);c++){
        const share=exp(-1.5*((u-c)**2+(v-j)**2)),bag=held[j*COLUMNS+(c%COLUMNS+COLUMNS)%COLUMNS]
        for(let k=0;k<4;k++){const w=weight.getComponent(i,k);if(w)bag.set(joint.getComponent(i,k),(bag.get(joint.getComponent(i,k))??0)+w*share)}
      }
    }
  }
  const pose=bones.map(()=>new T.Matrix4())
  const follow=(list)=>{
    const top=[...list].sort((a,b)=>b[1]-a[1]).slice(0,4),all=top.reduce((sum,[,w])=>sum+w,0)
    return top.map(([b,w])=>[b,w/all])
  }
  // 照骨架把站直时的一点挪到屋里。
  const place=(at,list,to)=>{
    let x=0,y=0,z=0
    for(const [b,w] of list){
      const e=pose[b].elements,{x:a,y:c,z:d}=at
      x+=w*(e[0]*a+e[4]*c+e[8]*d+e[12]);y+=w*(e[1]*a+e[5]*c+e[9]*d+e[13]);z+=w*(e[2]*a+e[6]*c+e[10]*d+e[14])
    }
    return to.set(x,y,z)
  }
  const nodes=held.map((bag,k)=>({at:V(plain[4*k],plain[4*k+1],plain[4*k+2]).divideScalar(UNIT),list:follow(bag)}))
  // 腿和胯：从腰到脚踝一圈一圈取皮肤，每圈当一个球，相邻的球之间连成一截两头不一样粗的柱子。
  // 腰胯那几圈左右两半是连着的，横着再连一截。
  const heights=[-.155,-.185,-.215,-.245,-.275,-.305,-.335,-.365,-.395,-.42,-.445,-.47,-.50,-.53,-.56,-.59]
  const rings=['L','R'].flatMap(side=>heights.map(y=>{
    const skin=[]
    for(const m of legs[side])for(let i=0;i<m.geometry.attributes.position.count;i++)if(Math.abs(read(m,i,p).y-y)<.009)skin.push({m,i,x:p.x,z:p.z})
    // 半边胯是一段弧，圆心照弧来配。
    const A=[0,0,0].map(()=>[0,0,0]),b=[0,0,0]
    for(const s of skin){const f=[s.x,s.z,1],r=s.x*s.x+s.z*s.z;for(let i=0;i<3;i++){b[i]+=f[i]*r;for(let k=0;k<3;k++)A[i][k]+=f[i]*f[k]}}
    const [cx,cz]=solve(A,b).map(c=>c/2),slots=Array(12).fill(null)
    for(const s of skin){const k=floor((atan2(s.x-cx,s.z-cz)/(2*PI)+.5)*12)%12,d=Math.abs(read(s.m,s.i,p).y-y);if(!(slots[k]?.d<=d))slots[k]={...s,d}}
    const bag=new Map(),list=slots.filter(Boolean).map(({m,i})=>{
      const {skinIndex:joint,skinWeight:weight,position}=m.geometry.attributes,own=new Map()
      for(let k=0;k<4;k++){const w=weight.getComponent(i,k);if(w){own.set(joint.getComponent(i,k),(own.get(joint.getComponent(i,k))??0)+w);bag.set(joint.getComponent(i,k),(bag.get(joint.getComponent(i,k))??0)+w)}}
      return {at:V().fromBufferAttribute(position,i),list:follow(own)}
    })
    const far=list.map(o=>hypot(o.at.x*UNIT-cx,o.at.z*UNIT-cz))
    return {side,y,at:V(cx,y,cz).divideScalar(UNIT),list:follow(bag),skin:list,thick:.5*(max(...far)+far.reduce((a,b)=>a+b)/far.length),more:0}
  }))
  // 圆柱是正圆的，小腿肚、膝盖不是。站直时皮肤最多比圆柱多出来多少，那一截就加粗多少，留两毫米不管。
  for(const side of ['L','R']){
    const tube=rings.filter(o=>o.side===side).slice(3)
    for(const m of legs[side])for(let i=0;i<m.geometry.attributes.position.count;i++){
      if(read(m,i,p).y>tube[0].y||p.y<tube.at(-1).y)continue
      let least=1,which=null
      for(let k=1;k<tube.length;k++){
        const [a,b]=[tube[k-1],tube[k]],from=a.at.clone().multiplyScalar(UNIT),along=b.at.clone().multiplyScalar(UNIT).sub(from),t=max(0,min(1,V().subVectors(p,from).dot(along)/along.lengthSq()))
        const d=from.addScaledVector(along,t).distanceTo(p)-a.thick-(b.thick-a.thick)*t
        if(d<least){least=d;which=[a,b]}
      }
      for(const o of which)o.more=max(o.more,least-.002)
    }
  }
  // 手掌、手指当几截圆柱，每截记两头的骨头和粗细。手撑着垫子时裙边给它让开。拇指尖比最后那个关节还长一截，补上。
  const grips=['L','R'].flatMap(side=>[['Hand','Middle01',.022],['Middle01','Middle03',.018],['Index01','Index03',.013],['Ring01','Ring03',.013],['Thumb01','Thumb03',.012,.012]]
    .map(([a,b,r,tip=0])=>[...[a,b].map(name=>bones.findIndex(o=>o.name===name+side)),r,tip]))
  const limbs=rings.length,count=limbs+2*grips.length,row=heights.length
  const ball=new Float64Array(4*count),before=new Float64Array(4*count),now=new Float64Array(4*count)
  const spans=[]
  for(let s=0;s<2;s++)for(let k=0;k<row-1;k++)spans.push([s*row+k,s*row+k+1,1])
  for(let k=0;k<5;k++)spans.push([k,row+k,1])
  const padded=spans.length
  // 坐着时两条大腿中间的布兜得住，只往下凹一点，不会整片掉进腿缝里。裙边那几行不兜，垂下去把腿缝挡住。
  for(let k=5;k<10;k++)spans.push([k,row+k,.55])
  const arms=spans.length
  grips.forEach((_,k)=>spans.push([limbs+2*k,limbs+2*k+1,1]))
  const wide=new Float64Array(limbs)
  const x=new Float64Array(3*size),old=new Float64Array(3*size),v=new Float64Array(3*size)
  const aim=new Float64Array(3*size),was=new Float64Array(3*size),keep=new Float64Array(size).fill(1),touch=new Float64Array(size),floorAt=new Float64Array(size),inside=new Uint8Array(size),above=new Uint8Array(size),under=new Float64Array(size),sunk=new Float64Array(size),slow=new Float64Array(size),lie=new Float64Array(size),goal=new Float64Array(3*size),out=new Float64Array(2*COLUMNS),lain=new Uint8Array(COLUMNS),onto=new Int8Array(COLUMNS).fill(-1)
  // 每一格这一小步被谁推开了，腿和垫子各记四个数：朝哪边推，那东西自己朝那边走了多少。
  const push=new Float64Array(8*size),calmer=new Float64Array(3*size)
  // 边：竖着的不许拉长，绕身的褶子能松开，斜着的管歪，隔一格的管弯。绕身隔一格的只管不往里折，拉开时不管。
  // 同一类的挨着放，kinds 记每一类从第几条到第几条。
  const A=[],B=[],L=[],kinds=[]
  const at=(i,j)=>j*COLUMNS+(i+COLUMNS)%COLUMNS
  // 每一格左右、上下挨着谁，和从它起朝八个方向各走八格经过谁：fold 里从 folds[k] 到 folds[k+1]，头一行不算。
  const cells=Array.from({length:size},(_,n)=>[n%COLUMNS,floor(n/COLUMNS)]),beside4=(p,q)=>Int32Array.from(cells,([i,j])=>at(i+p,min(ROWS-1,max(0,j+q))))
  const west=beside4(-1,0),east=beside4(1,0),north=beside4(0,-1),south=beside4(0,1),fold=[],folds=[0]
  for(const [i,j] of cells.slice(COLUMNS)){
    for(const [p,q] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]])for(let k=1;k<=8;k++){
      const h=j+k*q
      if(h>=0&&h<ROWS)fold.push(3*at(i+k*p+COLUMNS,h))
    }
    folds.push(fold.length)
  }
  const link=(a,b,kind)=>{
    A.push(3*a);B.push(3*b)
    L.push(hypot(plain[4*a]-plain[4*b],plain[4*a+1]-plain[4*b+1],plain[4*a+2]-plain[4*b+2]))
    ;(kinds[kind]??=[L.length-1,0])[1]=L.length
  }
  for(let j=1;j<ROWS;j++)for(let i=0;i<COLUMNS;i++)link(at(i,j-1),at(i,j),0)
  for(let j=PINNED;j<ROWS;j++)for(let i=0;i<COLUMNS;i++)link(at(i,j),at(i+1,j),1)
  for(let j=1;j<ROWS;j++)for(let i=0;i<COLUMNS;i++){link(at(i,j-1),at(i+1,j),2);link(at(i+1,j-1),at(i,j),2)}
  for(let j=2;j<ROWS;j++)for(let i=0;i<COLUMNS;i++)link(at(i,j-2),at(i,j),3)
  for(let j=PINNED;j<ROWS;j++)for(let i=0;i<COLUMNS;i++)link(at(i,j),at(i+2,j),4)
  // 小兜底边那几行不许急折，不然兜边会从围裙上翘起来。
  for(let j=POUCH.low+1;j<POUCH.low+4;j++)for(let i=-POUCH.half;i<=POUCH.half;i++)link(at(i,j-2),at(i,j),5)
  const rest=Float64Array.from(L),heads=Int32Array.from(A),tails=Int32Array.from(B)
  // 裙边那几行，竖着、横着每三个一排的格子。竖着折得太死，花边会翻上来，见 tuning.stiff；横着松一点，两膝之间才垂得下去，见 tuning.round。
  const turns=[]
  for(let n=HANG*COLUMNS;n<size-COLUMNS;n++)turns.push(3*north[n],3*n,3*south[n])
  const upright=turns.length
  for(let n=HANG*COLUMNS;n<size;n++)turns.push(3*west[n],3*n,3*east[n])
  const tuning={gravity:9.8,slide:1.2,drag:5,stretch:1.02,widen:2,compress:2e-4,ring:3e-3,shear:2e-3,bend:3e-4,curl:1.5e-3,stiff:.1,round:.18,margin:.014,lace:.004,palm:.008,brim:.025,thin:.004,shove:.4,calm:30,even:300,grip:.12,hold:.9,steps:6,flat:.35,level:.2,frill:.35,pull:.6,lay:10,crisp:.93}
  const middle=bones.findIndex(b=>b.name==='Hips')
  // 腿和胯不动有几秒了，最近一次算布的时候腿、手、腰各在哪。
  let still=0
  const rested=new Float64Array(4*count+3*COLUMNS)
  const gather=(drape,seat,free)=>{
    for(let i=0;i<bones.length;i++)pose[i].multiplyMatrices(bones[i].matrixWorld,boneInverses[i])
    // 裙子每一列站直时朝哪边张开，跟着胯转。
    const turn=pose[middle].elements
    for(let i=0;i<COLUMNS;i++){
      const a=2*PI*i/COLUMNS,x=sin(a)*turn[0]+cos(a)*turn[8],z=sin(a)*turn[2]+cos(a)*turn[10],l=1/max(1e-6,hypot(x,z))
      out[2*i]=x*l;out[2*i+1]=z*l
    }
    nodes.forEach(({at,list},k)=>{
      place(at,list,p);drape?.(p,-at.y*UNIT)
      above[k]=seat&&free&&seat.deep(p.x,p.z)>(above[k]?-SWAY:0)?1:0
      aim[3*k]=p.x;aim[3*k+1]=p.y;aim[3*k+2]=p.z
    })
    rings.forEach(({at,list,skin,more},k)=>{
      const c=place(at,list,V());let far=0,sum=0
      for(const s of skin){const d=place(s.at,s.list,p).distanceTo(c);far=max(far,d);sum+=d}
      now[4*k]=c.x;now[4*k+1]=c.y;now[4*k+2]=c.z;now[4*k+3]=.5*(far+sum/skin.length)+more;wide[k]=max(0,far-now[4*k+3])
    })
    grips.forEach(([a,b,r,tip],k)=>{
      const from=4*(limbs+2*k),to=from+4,e=bones[a].matrixWorld.elements,f=bones[b].matrixWorld.elements
      const g=1+tip/max(1e-6,hypot(f[12]-e[12],f[13]-e[13],f[14]-e[14]))
      now[from+3]=now[to+3]=r
      for(let i=0;i<3;i++){now[from+i]=e[12+i];now[to+i]=e[12+i]+(f[12+i]-e[12+i])*g}
    })
  }
  // 褶子留几成。贴着腿的压扁一些，摊在垫子上的压得更扁。fringe 是这一格算几成裙边。
  const fringe=Float64Array.from({length:size},(_,n)=>smooth(floor(n/COLUMNS),8,11))
  const pleats=n=>n<PINNED*COLUMNS?1:min(1-.88*under[n],touch[n]===2?tuning.level+tuning.frill*fringe[n]:touch[n]?tuning.flat:1)
  // 小兜里装着手机，那一片是硬的，不往腿缝里、肚子前面折进去。
  // 每一列都是直的，上头系在腰上，像门一样绕着腰往上翻，翻到搭在大腿上为止。左右腿抬得不一样高时跟着斜一点。
  const flap=[],hang=atan2(plain[4*at(0,POUCH.low)+2]-plain[2],plain[1]-plain[4*at(0,POUCH.low)+1])
  for(let i=-POUCH.half;i<=POUCH.half;i++)for(let j=1,long=0;j<=POUCH.low;j++){
    const a=4*at(i,j),w=4*at(i,0),up=4*at(i,j-1),aside=plain[a]-plain[w]
    long+=hypot(plain[a]-plain[up],plain[a+1]-plain[up+1],plain[a+2]-plain[up+2])
    flap.push({a:3*at(i,j),w:3*at(i,0),column:i+POUCH.half,aside,reach:sqrt(long*long-aside*aside),firm:Math.abs(i)===POUCH.half?.6:1})
  }
  const longest=max(...flap.map(o=>o.reach)),share=Float64Array.from({length:2*POUCH.half+1},(_,i)=>smooth(i-POUCH.half,-4,4))
  // 左右两边各翻起来多少弧度，0 是贴着身子垂下去；high 是离开腰多高。膝盖抬到胸前时腰陷在大腿根里，得离开一点才搁得上去。
  const lap=[hang,hang],lapWas=[hang,hang],high=[0,0],highWas=[0,0],axes=new Float64Array(9)
  // 翻到这个角度，要离腰多高才不碰腿。thigh 是一串球，每个记着在腰前面多远、下面多远、多粗。
  // 兜底边够不着的不管。从上沿外面跨过去的要管，不然它会垂到大腿底下去。
  const over=(thigh,angle)=>{
    const c=cos(angle),s=sin(angle)
    let out=0
    for(const [ahead,below,r] of thigh){
      const along=below*c+ahead*s,past=max(0,along-longest)
      if(past<r)out=max(out,ahead*c-below*s+sqrt(r*r-past*past))
    }
    return out
  }
  function turn(dt){
    const m=pose[middle].elements
    for(let k=0;k<3;k++){const l=hypot(m[4*k],m[4*k+1],m[4*k+2]);for(let n=0;n<3;n++)axes[3*k+n]=m[4*k+n]/l}
    for(let side=0;side<2;side++){
      const w=3*at(side?-3:3,0),thigh=[]
      for(let k=3;k<11;k++){
        const c=4*(side*row+k),vx=now[c]-aim[w],vy=now[c+1]-aim[w+1],vz=now[c+2]-aim[w+2]
        thigh.push([vx*axes[6]+vy*axes[7]+vz*axes[8],-vx*axes[3]-vy*axes[4]-vz*axes[5],now[c+3]+tuning.margin])
      }
      // 至少翻到和大腿差不多平，不然会落到腿前面去。离腰越近越好，一样近就翻得越少越好。先粗找，再细找。
      const [hip,,,,,,knee]=thigh,flat=max(hang,atan2(knee[0]-hip[0],knee[1]-hip[1])-.5)
      let best=flat,least=Infinity
      for(const [from,to,step] of [[()=>flat,()=>max(2.8,flat),.12],[()=>max(flat,best-.12),()=>best+.12,.02]])
        for(let angle=from(),end=to();angle<=end;angle+=step){
          const cost=over(thigh,angle)+.005*(angle-hang)
          if(cost<least){least=cost;best=angle}
        }
      lapWas[side]=lap[side];highWas[side]=high[side]
      lap[side]+=(best-lap[side])*(dt?1-exp(-dt*18):1)
      high[side]=over(thigh,lap[side])
    }
  }
  function lay(k,firmly){
    for(const {a,w,column,aside,reach,firm} of flap){
      const left=share[column],mix=(was,to)=>(was[0]+(to[0]-was[0])*k)*left+(was[1]+(to[1]-was[1])*k)*(1-left)
      // 往外的方向是身前转过去这么多，往下的方向跟着转。
      const angle=mix(lapWas,lap),up=mix(highWas,high),c=cos(angle),s=sin(angle),rise=up*s-reach*c,ahead=up*c+reach*s,g=firmly*firm
      x[a]+=(x[w]+axes[0]*aside+axes[3]*rise+axes[6]*ahead-x[a])*g
      x[a+1]+=(x[w+1]+axes[1]*aside+axes[4]*rise+axes[7]*ahead-x[a+1])*g
      x[a+2]+=(x[w+2]+axes[2]*aside+axes[5]*rise+axes[8]*ahead-x[a+2])*g
    }
  }
  // 每一截可能碰上哪几格，close 里从 ends[e] 到 ends[e+1]。
  let close=new Int32Array(1<<13)
  const ends=new Int32Array(spans.length+1)
  const first=3*PINNED*COLUMNS
  // 一类边解一遍。不到原长 short 倍的，拉到原长的 to 倍，soft 是让几分；超过 long 倍的，拉回 long 倍，不让；中间的不管。
  function tie([from,end],short,long,to,soft){
    for(let e=from;e<end;e++){
      const a=heads[e],b=tails[e],l=rest[e],dx=x[a]-x[b],dy=x[a+1]-x[b+1],dz=x[a+2]-x[b+2],far=dx*dx+dy*dy+dz*dz,over=far>long*long*l*l
      if(!over&&far>short*short*l*l||!far)continue
      // 腰上那一行不动。它只会是 heads 那一头，tails 都在它下面。
      const d=sqrt(far),share=a<first?1:2,g=((over?long:to)*l-d)/((over?share:share+soft)*d)
      if(share>1){x[a]+=g*dx;x[a+1]+=g*dy;x[a+2]+=g*dz}
      x[b]-=g*dx;x[b+1]-=g*dy;x[b+2]-=g*dz
    }
  }
  // 一小步里先后要做的几样，各写成一个小函数。引擎是一个函数一个函数编译的，头一回碰到没见过的情形就整个作废重来：
  // 写成一整个的话，每次打开画室头一回坐下，那半秒里每格要慢十倍。
  // 布自己落下去。悬着的轻轻往站姿上靠，落到垫子上的朝外摊开。
  function fall(k,dt,free){
    const t=tuning,glide=exp(-(t.drag+t.calm*smooth(still,CALM,CALM+.6))*dt)*dt,pull=1-exp(-(t.pull+15*(1/free-1))*dt),spread=1-exp(-t.lay*free*dt)
    for(let a=first,n=PINNED*COLUMNS;n<size;n++,a+=3){
      v[a+1]-=t.gravity*dt
      const g=pull*(1-lie[n]),h=spread*lie[n],px=x[a]+v[a]*glide,py=x[a+1]+v[a+1]*glide,pz=x[a+2]+v[a+2]*glide
      x[a]=px+(was[a]+(aim[a]-was[a])*k-px)*g+(goal[a]-px)*h
      x[a+1]=py+(was[a+1]+(aim[a+1]-was[a+1])*k-py)*g
      x[a+2]=pz+(was[a+2]+(aim[a+2]-was[a+2])*k-pz)*g+(goal[a+2]-pz)*h
    }
  }
  // 裙边不许折得太死。
  function bend(){
    const {stiff,round}=tuning
    for(let e=0;e<turns.length;e+=3){
      const a=turns[e],b=turns[e+1],c=turns[e+2],hx=x[b]-.5*(x[a]+x[c]),hy=x[b+1]-.5*(x[a+1]+x[c+1]),hz=x[b+2]-.5*(x[a+2]+x[c+2]),h=sqrt(hx*hx+hy*hy+hz*hz)
      const dx=x[a]-x[c],dy=x[a+1]-x[c+1],dz=x[a+2]-x[c+2],over=h-(e<upright?stiff:round)*sqrt(dx*dx+dy*dy+dz*dz)
      if(over<=0)continue
      const g=over/(1.5*h),f=.5*g
      x[b]-=g*hx;x[b+1]-=g*hy;x[b+2]-=g*hz
      x[a]+=f*hx;x[a+1]+=f*hy;x[a+2]+=f*hz
      x[c]+=f*hx;x[c+1]+=f*hy;x[c+2]+=f*hz
    }
  }
  // 腿和胯把布顶开。firm 是坐稳以后搭在大腿上的布多贴住几成。
  function clearLegs(dt,firm){
    const {margin,grip}=tuning,step=dt/frame
    for(let e=0;e<arms;e++)for(let c=ends[e],P=4*spans[e][0],Q=4*spans[e][1],slim=spans[e][2],px=ball[P],py=ball[P+1],pz=ball[P+2],bx=ball[Q]-px,by=ball[Q+1]-py,bz=ball[Q+2]-pz,inv=1/max(1e-9,bx*bx+by*by+bz*bz);c<ends[e+1];c++){
      const n=close[c],a=3*n,s=max(0,min(1,((x[a]-px)*bx+(x[a+1]-py)*by+(x[a+2]-pz)*bz)*inv)),ox=x[a]-px-s*bx,oy=x[a+1]-py-s*by,oz=x[a+2]-pz-s*bz
      const d=sqrt(ox*ox+oy*oy+oz*oz),r=(ball[P+3]+(ball[Q+3]-ball[P+3])*s)*slim+margin
      if(d>=r||!d)continue
      const g=r/d-1
      x[a]+=g*ox;x[a+1]+=g*oy;x[a+2]+=g*oz
      // 贴着腿的布跟着腿走一点，不打滑。
      const cx=((now[P]-before[P])*(1-s)+(now[Q]-before[Q])*s)*step,cy=((now[P+1]-before[P+1])*(1-s)+(now[Q+1]-before[Q+1])*s)*step,cz=((now[P+2]-before[P+2])*(1-s)+(now[Q+2]-before[Q+2])*s)*step
      // 坐稳以后搭在大腿上的布不往下滑，抬腿时跟着腿一起走。
      const stick=grip+firm*max(0,min(1,(oy/d-.05)*2)),m=8*n
      x[a]-=stick*(x[a]-old[a]-cx);x[a+1]-=stick*(x[a+1]-old[a+1]-cy);x[a+2]-=stick*(x[a+2]-old[a+2]-cz)
      touch[n]=1
      push[m]=ox/d;push[m+1]=oy/d;push[m+2]=oz/d;push[m+3]=max(0,(cx*ox+cy*oy+cz*oz)/d)
    }
  }
  // 手按着垫子：手底下的布压平在垫面上，手就按在布上。按实了，手边一圈也跟着平。
  // 手抬着就哪边近往哪边让，慢慢挪，不一下子弹开。
  function clearHands(dt,seat){
    const {palm,brim,shove}=tuning
    for(let e=arms;e<spans.length;e++)for(let c=ends[e],P=4*spans[e][0],Q=4*spans[e][1],px=ball[P],py=ball[P+1],pz=ball[P+2],bx=ball[Q]-px,by=ball[Q+1]-py,bz=ball[Q+2]-pz,inv=1/max(1e-9,bx*bx+by*by+bz*bz),r=ball[P+3]+palm;c<ends[e+1];c++){
      const n=close[c],a=3*n,s=max(0,min(1,((x[a]-px)*bx+(x[a+1]-py)*by+(x[a+2]-pz)*bz)*inv)),ox=x[a]-px-s*bx,oy=x[a+1]-py-s*by,oz=x[a+2]-pz-s*bz,far=ox*ox+oy*oy+oz*oz
      const high=seat?py+s*by-floorAt[n]:1
      if(high<.09&&oy<r+.03){
        const flat=(1-smooth(high,.05,.09))*(1-smooth(sqrt(ox*ox+oz*oz),r,r+brim*(2-smooth(high,.03,.05))))*(1-smooth(oy,r+.005,r+.03))
        if(flat){under[n]=max(under[n],flat);continue}
      }
      if(far>=r*r)continue
      const g=r/max(1e-6,sqrt(far))-1,k=min(1,shove*dt/max(1e-9,g*r))
      x[a]+=k*g*ox;x[a+1]+=k*g*oy;x[a+2]+=k*g*oz
      touch[n]=2
    }
  }
  // 垫子托住落上来的布。这一帧里布又挪了一点，垫面高低照斜度跟着改。
  function bear(seat){
    const {margin,lace,thin,grip}=tuning
    for(let n=PINNED*COLUMNS;n<size;n++){
      const a=3*n,thick=(margin+lace*fringe[n])*(1-under[n])+thin*under[n]
      const face=floorAt[n]+max(-SLOPE,min(SLOPE,lean[4*n]*(x[a]-asked[2*n])+lean[4*n+1]*(x[a+2]-asked[2*n+1])))+thick
      if(under[n])x[a+1]-=max(0,x[a+1]-face)*under[n]*.3
      const px=x[a],py=x[a+1],pz=x[a+2]
      if(face>py&&press(seat,x,a,seat.deep(px,pz)+thick,face-py,inside[n],lean,4*n)){
        const ox=x[a]-px,oy=x[a+1]-py,oz=x[a+2]-pz,d=1/max(1e-12,sqrt(ox*ox+oy*oy+oz*oz))
        push[8*n+4]=ox*d;push[8*n+5]=oy*d;push[8*n+6]=oz*d
        touch[n]=2
        x[a]-=grip*(x[a]-old[a]);x[a+2]-=grip*(x[a+2]-old[a+2])
      }
    }
  }
  // 这一小步走了多快。压在身子底下的那一片挣出来以后滑不快，不会一闪就到了身后。
  function pace(dt){
    const {slide,even}=tuning
    for(let a=0;a<first;a++)v[a]=calmer[a]=(x[a]-old[a])/dt
    for(let n=PINNED*COLUMNS;n<size;n++){
      const a=3*n,dx=x[a]-old[a],dy=x[a+1]-old[a+1],dz=x[a+2]-old[a+2],stuck=slow[n]*lie[n],g=stuck?min(1,slide*dt/max(1e-9,stuck*sqrt(dx*dx+dy*dy+dz*dz))):1
      if(g<1){x[a]=old[a]+g*dx;x[a+1]=old[a+1]+g*dy;x[a+2]=old[a+2]+g*dz}
      v[a]=g*dx/dt;v[a+1]=g*dy/dt;v[a+2]=g*dz/dt
      // 被推出来的布不带着那一下的速度弹开，推它的东西走多快，它最多走多快。不这样裙边搭在垫子边上会一直抖。
      for(let m=8*n;m<8*n+8;m+=4){
        const more=v[a]*push[m]+v[a+1]*push[m+1]+v[a+2]*push[m+2]-push[m+3]/dt
        if(more>0){v[a]-=more*push[m];v[a+1]-=more*push[m+1];v[a+2]-=more*push[m+2]}
      }
    }
    // 挨着的布互相带着走，一小块自己抖不起来，整片该怎么荡还怎么荡。
    const share=1-exp(-even*dt)
    for(let n=PINNED*COLUMNS;n<size;n++){
      const a=3*n,l=3*west[n],r=3*east[n],u=3*north[n],d=3*south[n],vx=v[a],vy=v[a+1],vz=v[a+2]
      calmer[a]=vx+((v[l]+v[r]+v[u]+v[d])/4-vx)*share;calmer[a+1]=vy+((v[l+1]+v[r+1]+v[u+1]+v[d+1])/4-vy)*share;calmer[a+2]=vz+((v[l+2]+v[r+2]+v[u+2]+v[d+2])/4-vz)*share
    }
    v.set(calmer)
  }
  // 一小步。k 是这一帧走到几成，dt 是这一小步几秒，free 是裙子自己垂几成，0 就是照着身子走。
  function little(k,dt,free,seat,settled){
    const t=tuning,held=free>0?first:3*size,soft=c=>c/dt/dt
    for(let i=0;i<4*count;i++)ball[i]=before[i]+(now[i]-before[i])*k
    old.set(x)
    for(let a=0;a<held;a++)x[a]=was[a]+(aim[a]-was[a])*k
    if(free<=0)return
    fall(k,dt,free)
    tie(kinds[0],1,t.stretch,1,soft(t.compress))
    tie(kinds[1],t.widen,t.widen,1,soft(t.ring))
    tie(kinds[2],Infinity,Infinity,1,soft(t.shear))
    tie(kinds[3],Infinity,Infinity,1,soft(t.bend))
    tie(kinds[4],1,Infinity,1,soft(t.curl))
    tie(kinds[5],t.crisp,Infinity,t.crisp,0)
    bend()
    under.set(sunk);push.fill(0)
    clearLegs(dt,(t.hold-t.grip)*settled*free)
    clearHands(dt,seat)
    lay(k,free)
    if(seat)bear(seat)
    pace(dt)
  }
  // 一列布从最先碰到垫子的那一格起，往下的每一格该摊在哪：顺着垫面朝外铺，铺出边沿就垂下去。不这样它会在腿边折成一团。
  // 躺着坐起来时后裙片压在大腿底下，裙边在里头，就让它平平地压着，不往身后拽。lain 是哪几列躺下以后还没挣出来。
  function unroll(seat,ease){
    const {margin}=tuning
    if(!seat)lain.fill(0)
    for(let i=0;i<COLUMNS;i++){
      const hem=3*(size-COLUMNS+i)
      let down=false,over=false,sat=false,px=0,py=0,pz=0,first=-1
      for(let j=PINNED;j<ROWS;j++){
        const n=j*COLUMNS+i,a=3*n,on=down&&!sat
        if(!down){
          // 上一刻从这一格起碰着的，离开得远一点才算离开。
          const held=onto[i]===j
          inside[n]=above[n]
          if(seat&&x[a+1]<floorAt[n]+(held?3:1.5)*margin&&seat.deep(x[a],x[a+2])>-margin*(held?2.5:1)){
            down=true;first=j;px=x[a];py=x[a+1];pz=x[a+2]
            sat=lain[i]>0&&(x[hem]-px)*out[2*i]+(x[hem+2]-pz)*out[2*i+1]<0&&seat.deep(x[hem],x[hem+2])>0
            if(!sat)lain[i]=0
          }
        }else if(sat)inside[n]=seat.deep(x[a],x[a+2])>(inside[n]?-SWAY:0)?1:0
        else{
          const l=rest[n-COLUMNS]
          if(over)py-=l
          else{
            px+=l*out[2*i];pz+=l*out[2*i+1]
            const deep=seat.deep(px,pz)
            over=deep<=(inside[n]?-SWAY:.004)
            if(over){
              // 出了边沿就贴着外面往下垂。
              const more=max(0,deep+margin+.006)
              px+=more*seat.away(px,pz,0);pz+=more*seat.away(px,pz,1);py-=.4*l
            }else py=seat.top(px,pz)+margin
          }
          // 差一点点的慢慢改，差得多的马上改：前面那种多半是来回晃，后面那种是真的挪了地方。
          const g=lie[n]>.02?ease+(1-ease)*smooth(hypot(px-goal[a],py-goal[a+1],pz-goal[a+2]),.01,.03):1
          goal[a]+=(px-goal[a])*g;goal[a+1]+=(py-goal[a+1])*g;goal[a+2]+=(pz-goal[a+2])*g
          inside[n]=over?0:1
        }
        lie[n]+=(on-lie[n])*ease
        sunk[n]+=(sat-sunk[n])*ease
        // 挣出来以后还要慢一秒半。
        slow[n]=max(sunk[n],slow[n]-.07*ease)
      }
      onto[i]=first
    }
  }
  // 每一格底下的垫面多高，挨得近的再问问朝哪边斜。asked 是在哪里问的。
  const lean=new Float64Array(4*size),asked=new Float64Array(2*size),HAIR=.002,SLOPE=.015
  function probe(seat){
    for(let k=PINNED*COLUMNS;k<size;k++){
      const px=asked[2*k]=x[3*k],pz=asked[2*k+1]=x[3*k+2],top=floorAt[k]=seat.top(px,pz),deep=seat.deep(px,pz),close=deep>-.1&&x[3*k+1]<top+.06
      lean[4*k]=close?(seat.top(px+HAIR,pz)-top)/HAIR:0;lean[4*k+1]=close?(seat.top(px,pz+HAIR)-top)/HAIR:0
      lean[4*k+2]=(seat.deep(px+HAIR,pz)-deep)/HAIR;lean[4*k+3]=(seat.deep(px,pz+HAIR)-deep)/HAIR
    }
  }
  let frame=1/60
  // 这一帧里每一截可能碰上哪几格，先挑出来。
  function scan(reach){
    let pairs=0
    for(let e=0;e<spans.length;e++){
      const P=4*spans[e][0],Q=4*spans[e][1],ax=now[P],ay=now[P+1],az=now[P+2],slim=spans[e][2],ra=now[P+3]*slim+tuning.margin+reach+(e>=arms?.10:0),dr=(now[Q+3]-now[P+3])*slim
      const bx=now[Q]-ax,by=now[Q+1]-ay,bz=now[Q+2]-az,l=bx*bx+by*by+bz*bz,inv=1/max(1e-9,l)
      const mx=ax+bx/2,my=ay+by/2,mz=az+bz/2,far=(sqrt(l)/2+max(ra,ra+dr))**2
      for(let n=PINNED*COLUMNS,end=e>=padded&&e<arms?HANG*COLUMNS:size;n<end;n++){
        const a=3*n,px=x[a]-mx,py=x[a+1]-my,pz=x[a+2]-mz
        if(px*px+py*py+pz*pz>far)continue
        const qx=x[a]-ax,qy=x[a+1]-ay,qz=x[a+2]-az,s=max(0,min(1,(qx*bx+qy*by+qz*bz)*inv)),ox=qx-s*bx,oy=qy-s*by,oz=qz-s*bz,r=ra+dr*s
        if(ox*ox+oy*oy+oz*oz>=r*r)continue
        if(pairs===close.length){const more=new Int32Array(2*pairs);more.set(close);close=more}
        close[pairs++]=n
      }
      ends[e+1]=pairs
    }
  }
  // 每一格往里（前一个数）、往外（后一个数）各还剩多少地方。
  // 布自己折起来时，朝着折痕最多走到两边正中间：离 m 那一格的中垂面有多远。
  const room=new Float64Array(2*size),row1=new Float64Array(3*size),face=new Float64Array(3*size),shift=new Float64Array(3*size),facing=new Float64Array(3*size)
  // 铺在垫子上、搭在边沿外面的，挨着垫子那一面只到垫子为止。布面离垫子多远，朝哪边最近。布面圆，折过边沿时会切进去一点，往外挪开。
  function beside(seat,n,nx,ny,nz){
    const a=3*n,px=face[a],py=face[a+1],pz=face[a+2],deep=seat.deep(px,pz),high=py-seat.top(px,pz)
    if(high>FREE||deep<-FREE)return
    let up=1,out=0,d=high
    if(deep<=0){if(high<=0){up=0;out=1;d=-deep}else{d=hypot(deep,high);up=high/d;out=-deep/d}}
    else if(high<-deep){up=0;out=1;d=-deep}
    const ox=out*seat.away(px,pz,0),oz=out*seat.away(px,pz,1),c=ox*nx+up*ny+oz*nz,side=2*n+(c>0?0:1),thick=.008-.006*under[n],need=max(0,thick-d)*1.5
    shift[a]=ox*need;shift[a+1]=up*need;shift[a+2]=oz*need
    if(Math.abs(c)>.2)room[side]=min(room[side],max(d,thick)/Math.abs(c)-.002)
  }
  function spare(seat){
    room.fill(FREE);shift.fill(0)
    // 网上的格子是样条的控制点，布面比它们圆，弯的地方要收进去几毫米。
    for(let n=0;n<size;n++)for(let c=0;c<3;c++)row1[3*n+c]=(x[3*west[n]+c]+4*x[3*n+c]+x[3*east[n]+c])/6
    for(let n=0;n<size;n++)for(let c=0;c<3;c++)face[3*n+c]=(row1[3*north[n]+c]+4*row1[3*n+c]+row1[3*south[n]+c])/6
    const x0=face
    for(let n=COLUMNS;n<size;n++){
      const a=3*n,l=3*west[n],r=3*east[n],u=3*north[n],d=3*south[n],px=x0[a],py=x0[a+1],pz=x0[a+2]
      const lx=x0[r]-x0[l],ly=x0[r+1]-x0[l+1],lz=x0[r+2]-x0[l+2],dx=x0[d]-x0[u],dy=x0[d+1]-x0[u+1],dz=x0[d+2]-x0[u+2]
      let nx=dy*lz-dz*ly,ny=dz*lx-dx*lz,nz=dx*ly-dy*lx
      const long=1/max(1e-12,sqrt(nx*nx+ny*ny+nz*nz))
      nx*=long;ny*=long;nz*=long
      let inner=FREE,outer=FREE
      for(let q=folds[n-COLUMNS],to=folds[n-COLUMNS+1];q<to;q++){
        const m=fold[q],ox=x0[m]-px,oy=x0[m+1]-py,oz=x0[m+2]-pz,t=2*(ox*nx+oy*ny+oz*nz),far=ox*ox+oy*oy+oz*oz
        if(t>0){if(far<outer*t)outer=far/t}else if(far<-inner*t)inner=-far/t
      }
      room[2*n]=inner;room[2*n+1]=outer
      facing[a]=nx;facing[a+1]=ny;facing[a+2]=nz
      if(seat)beside(seat,n,nx,ny,nz)
    }
    for(let e=0;e<spans.length;e++){
      if(e>=padded&&e<arms)continue
      const [m,n]=spans[e],P=4*m,Q=4*n,px=now[P],py=now[P+1],pz=now[P+2],bx=now[Q]-px,by=now[Q+1]-py,bz=now[Q+2]-pz,inv=1/max(1e-9,bx*bx+by*by+bz*bz)
      for(let c=ends[e];c<ends[e+1];c++){
        const h=close[c],a=3*h,ox=face[a]-px,oy=face[a+1]-py,oz=face[a+2]-pz,s=max(0,min(1,(ox*bx+oy*by+oz*bz)*inv)),dx=ox-s*bx,dy=oy-s*by,dz=oz-s*bz,d=sqrt(dx*dx+dy*dy+dz*dz)
        if(e>=arms){
          // 手在布的哪一面，那一面的褶子就只能鼓到手为止。
          const k=2*h+(dx*facing[a]+dy*facing[a+1]+dz*facing[a+2]<0?1:0)
          room[k]=min(room[k],d-now[P+3]-.002)
        }else room[2*h]=min(room[2*h],d-(now[P+3]+wide[m])*(1-s)-(now[Q+3]+wide[n])*s-.005)
      }
    }
    for(let k=0;k<2*size;k++)room[k]=max(.0015,room[k])
  }
  const picture=new T.DataTexture(new Float32Array(8*size),COLUMNS,2*ROWS,T.RGBAFormat,T.FloatType)
  const uniforms={gown:{value:picture},gownOn:{value:0}}
  const net=picture.image.data,inverse=new T.Matrix4()
  // 两个样子掺到一半，布会落到腿里头去，照 much 成推回腿外面。
  function clear(p,much){
    for(let e=0;e<padded;e++){
      const [m,n,slim]=spans[e],P=4*m,Q=4*n,px=now[P],py=now[P+1],pz=now[P+2],bx=now[Q]-px,by=now[Q+1]-py,bz=now[Q+2]-pz
      const s=max(0,min(1,((p.x-px)*bx+(p.y-py)*by+(p.z-pz)*bz)/max(1e-9,bx*bx+by*by+bz*bz))),ox=p.x-px-s*bx,oy=p.y-py-s*by,oz=p.z-pz-s*bz
      const d=sqrt(ox*ox+oy*oy+oz*oz),r=(now[P+3]+(now[Q+3]-now[P+3])*s)*slim+tuning.margin
      if(d>=r||!d)continue
      const g=(r/d-1)*much
      p.x+=g*ox;p.y+=g*oy;p.z+=g*oz
    }
    return p
  }
  let last=-Infinity,awake=false
  // 从 from 到 to 这几个数，比最近一次算布的时候最多挪了多少。
  const moved=(from,to)=>{let far=0;for(let i=from;i<to;i++)far=max(far,Math.abs((i<4*count?now[i]:aim[i-4*count])-rested[i]));return far}
  // 哪只手离裙子不到两厘米。
  function handled(){
    for(let e=arms;e<spans.length;e++){
      const P=4*spans[e][0],Q=4*spans[e][1],px=now[P],py=now[P+1],pz=now[P+2],bx=now[Q]-px,by=now[Q+1]-py,bz=now[Q+2]-pz,inv=1/max(1e-9,bx*bx+by*by+bz*bz),r=now[P+3]+tuning.palm+.02
      for(let a=3*PINNED*COLUMNS;a<3*size;a+=3){
        const ox=x[a]-px,oy=x[a+1]-py,oz=x[a+2]-pz,s=max(0,min(1,(ox*bx+oy*by+oz*bz)*inv))
        if((ox-s*bx)**2+(oy-s*by)**2+(oz-s*bz)**2<r*r)return true
      }
    }
    return false
  }
  // 坐稳了，这一格不用算。
  function idle(dt,settled,free){
    let stir=0
    for(let i=0;i<4*limbs;i++)stir=max(stir,Math.abs(now[i]-before[i]))
    for(let i=0;i<3*COLUMNS;i++)stir=max(stir,Math.abs(aim[i]-was[i]))
    still=awake&&settled===1&&free===1&&stir<STIR?still+dt:0
    if(still<REST)return false
    if(max(moved(0,4*limbs),moved(4*count,rested.length))<5*STIR&&(moved(4*limbs,4*count)<.001||!handled())){v.fill(0);return true}
    still=REST-.5
    return false
  }
  /**
   * 走到 time，返回布是不是落定了、这一格没有算。on 是照网弯几成，free 是裙子自己垂几成，settled 是坐稳了几成，seat 是坐着的那张垫子。
   * 躺下时 press 是褶子整片压扁几成，drape 把网上照骨架走的一格挪到躺着的样子上。
   */
  function step(time,{on,free,seat,settled=0,press=0,drape=null}){
    uniforms.gownOn.value=on
    if(!on){awake=false;last=time;return false}
    swell()
    const dt=time-last
    if(dt===0&&awake)return still>=REST
    last=time
    before.set(now);was.set(aim)
    gather(drape,seat,free)
    if(idle(dt,settled,free))return true
    rested.set(now);rested.set(aim.subarray(0,3*COLUMNS),4*count)
    turn(awake&&dt>0&&dt<.25?dt:0)
    if(!awake||!(dt>0&&dt<.25)){
      before.set(now);was.set(aim)
      x.set(aim);v.fill(0);keep.fill(1)
      lie.fill(0);sunk.fill(0);slow.fill(0);onto.fill(-1);touch.fill(0)
      // 刚要坐下时裙子还照着身子走，从这里接着算就行。一上来就已经坐着，才要从站直的样子铺一遍，那一遍要算两百多小步。
      if(free>START)unfold(free,seat,settled);else scan(.05)
    }else{
      frame=dt
      const n=max(2,ceil(dt*60*tuning.steps-1e-6))
      if(seat&&free<.5)lain.fill(1)
      if(free>0){
        if(seat)probe(seat)
        if(still<CALM)unroll(seat,1-exp(-dt*10))
        scan(.02+1.5*dt)
      }
      touch.fill(0)
      for(let i=0;i<n;i++)little((i+1)/n,dt/n,free,seat,settled)
      const ease=1-exp(-dt*12)
      for(let k=0;k<size;k++)keep[k]+=(min(pleats(k),1-(1-tuning.flat)*press)-keep[k])*ease
    }
    awake=true
    spare(seat)
    // 快要全照骨架走的时候，把算出来的和骨架上的慢慢混在一起，交接时才不跳。
    inverse.copy(rig.root.matrixWorld).invert()
    const own=smooth(free,0,.8),much=own<1?smooth(free,0,.25):0
    for(let k=0;k<size;k++){
      p.fromArray(aim,3*k).lerp(q.set(x[3*k]+shift[3*k],x[3*k+1]+shift[3*k+1],x[3*k+2]+shift[3*k+2]),own)
      if(much&&k>=PINNED*COLUMNS)clear(p,much)
      p.applyMatrix4(inverse)
      net[4*k]=p.x;net[4*k+1]=p.y;net[4*k+2]=p.z;net[4*k+3]=keep[k]
      net[4*(size+k)]=(FREE+(room[2*k]-FREE)*own)/UNIT
      net[4*(size+k)+1]=(FREE+(room[2*k+1]-FREE)*own)/UNIT
    }
    picture.needsUpdate=true
    return false
  }
  // 没有上一刻可接：腿先摆成站直的样子，一点一点弯到现在这样，裙子跟着铺上去。
  function unfold(free,seat,settled){
    const end=now.slice()
    before.set(now)
    rings.forEach(({at},k)=>{place(at,[[middle,1]],p);before[4*k]=p.x;before[4*k+1]=p.y;before[4*k+2]=p.z})
    const begin=before.slice(),dt=1/240
    frame=dt
    for(let n=0;n<260;n++){
      const a=min(1,n/160),b=min(1,(n+1)/160)
      for(let i=0;i<4*count;i++){before[i]=begin[i]+(end[i]-begin[i])*a;now[i]=begin[i]+(end[i]-begin[i])*b}
      if(n%6===0){if(seat)probe(seat);unroll(seat,.3);scan(.05)}
      touch.fill(0)
      little(1,dt,free,seat,b>=1?settled:0)
    }
    now.set(end)
    for(let k=0;k<size;k++)keep[k]=pleats(k)
    v.fill(0)
  }
  /** 网格上第 i 个点照网弯过以后在哪，写进 to，和着色器里是同一条公式。返回照网弯几成。 */
  function wear(g,i,to){
    const a=g.attributes.gownAt,u=a.getX(i),v=a.getY(i),s=weave(net,u,v,spot),c=floor(u),j=floor(v),f=u-c,h=v-j
    const [within,beyond]=[0,1].map(side=>[0,1].reduce((sum,b)=>sum+[0,1].reduce((sum,a)=>sum+net[4*(size+at(c+a,min(ROWS-1,j+b)))+side]*(a?f:1-f),0)*(b?h:1-h),0))
    const off=tucked(a.getZ(i),g.attributes.gownTilt.getW(i),s.keep,within,beyond)
    to.set(s.x+s.nx*off,s.y+s.ny*off,s.z+s.nz*off)
    return a.getW(i)*uniforms.gownOn.value
  }
  return {bind,tuck,step,wear,near,uniforms,plain,net}
}
