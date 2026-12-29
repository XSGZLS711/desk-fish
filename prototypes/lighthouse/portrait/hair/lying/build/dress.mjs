// 头发被什么挡住、往哪拉，和怎么存成一格。takes.mjs 里每一趟用它一刻一刻往前或者往回算。
import {SMALL,UNIT} from '../../../head.mjs'
import {bearing,count,level,spot} from '../cage.mjs'
import {held,roll} from './bundle.mjs'
import {NA,NY,createCloak,measure,n,standing} from './cloak.mjs'
import {closest,inner,lining,middle,outer} from './layers.mjs'
import {hinge} from './scene.mjs'
import {rooted,spread} from './spread.mjs'
import {apply,inverse,lerp,mul,rotate,smooth,turnOf,undo} from './turns.mjs'
const {parts,scale}=await import('../../obstacles.mjs')
const {hypot,max,min,sin,cos,sqrt}=Math
// 头当两个球，位置照头的坐标，半径是米。
const SKULL=[[0,1.32,.2,.236*SMALL],[0,.78,.3,.19*SMALL]]
// 床垫朝屋子的那一面在哪，床头板在哪。
const SIDE=1.44,BOARD=-.86
// 一秒算六十步，每步再分十六小步。
export const RATE=60
const SUB=16
// 离叠着的被子这么多米就停下。伸进去了往外退，一秒最多退几米。
const SPARE=.015,RETREAT=.4
const A=measure(standing.map(v=>v*UNIT)),each=[...Array(n).keys()].map(a=>{const i=a/NY|0,j=a%NY;return {i,j,k:j*NA+i,turn:bearing(i),y:level(j)}})
// 站着时中间一层离床面、离身子至少多远，免得里层陷进去。
const clear=each.map(({k})=>max(.022,.45*UNIT*(middle[k]-inner[k])))
// 从中间一层往外到最外面有几格。
const wide=each.map(({k})=>outer[k]-middle[k])
// 站着时本来就挨着身子的，不往外推。
const room=parts.map(([,a,b=a,r])=>each.map((_,q)=>{
  const [x,y,z]=hinge.map((h,i)=>h+SMALL*(standing[3*q+i]-h)),e=(b??a).map((v,i)=>v-a[i]),d=[x-a[0],y-a[1],z-a[2]],long=e[0]**2+e[1]**2+e[2]**2,t=long?max(0,min(1,(d[0]*e[0]+d[1]*e[1]+d[2]*e[2])/long)):0
  return min(r*scale+clear[q],scale*hypot(...d.map((v,i)=>v-t*e[i])))
}))
/** scene 是 scene.mjs 记下来的一趟，照它第 lain 秒的头和床面铺成躺稳的样子。 */
export function dress(scene,lain){
  const M1=scene.head(lain),bed1=scene.bed(lain),lay=spread(M1,bed1),home=new Float64Array(3*n)
  // 躺稳时每个结点在哪，那一处的头发压成多厚。
  const B=new Float64Array(3*n),thick=new Float64Array(n),free=new Uint8Array(n)
  each.forEach(({i,j,k,turn,y},a)=>{
    const r=middle[k],at=lay(...spot(i,j,r)),u=lay(...spot(i,j,r+.2)),d=lay(...spot(i,j,r-.2))
    B.set(at,3*a);home.set(undo(M1,...at),3*a);free[a]=y<rooted(turn)-.02?1:0;thick[a]=hypot(...u.map((v,e)=>v-d[e]))/.4
  })
  const laid=measure(B),cloak=createCloak(A,laid,free),{x,was,q,w,turning}=cloak
  // 连着头的几节朝哪，照头的坐标记，躺稳时的一份。
  const T1=turnOf(M1),rootQ=new Float64Array(4*n)
  for(let a=0;a<n;a++){
    mul(rootQ,4*a,inverse(T1),0,laid.Q,4*a)
    let d=0;for(let e=0;e<4;e++)d+=rootQ[4*a+e]*A.Q[4*a+e]
    if(d<0)for(let e=0;e<4;e++)rootQ[4*a+e]*=-1
  }
  // 躺稳时离床面多高，和贴着头的陷进球里多深。
  const above=each.map((_,a)=>B[3*a+1]-bed1(B[3*a],B[3*a+2])),deep=SKULL.map(([p,q,r,R])=>{const c=apply(M1,p,q,r);return each.map((_,a)=>max(0,R-hypot(B[3*a]-c[0],B[3*a+1]-c[1],B[3*a+2]-c[2])))})
  // 往外一格朝哪、多长，照那一节杆子自己的坐标记。站着时正好是从脖子往外，头顶才不会变形；躺稳时照铺好的厚薄。
  const outs=each.map(({j,turn},a)=>[a,a-1].map((g,e)=>{const o=[0,0,0];if(e?j>0:j<NY-1)rotate(inverse(A.Q,4*g),0,UNIT*sin(turn),0,-UNIT*cos(turn),o);return e?j>0&&o:j<NY-1&&o}))
  /** M 是头的矩阵，g 是几成躺稳的样子，bed 是床面多高，fold 是叠在床尾的被子，limbs 是身子（两头 a、b，多粗，推几成），mu 是床面多涩。 */
  const s={x,M:M1,g:1,bed:bed1,fold:null,limbs:[],mu:.35}
  // 从一个结点的中间一层往外走一格，朝哪、多长，写进 o。
  const side=[0,0,0]
  function beyond(a,o){
    const {g}=s
    o.fill(0)
    outs[a].forEach((v,e)=>{if(!v)return;rotate(q,4*(a-e),v[0]*(1-g),v[1]*(1-g)-thick[a]*g,v[2]*(1-g),side);for(let r=0;r<3;r++)o[r]+=side[r]})
    const l=(UNIT+(thick[a]-UNIT)*g)/(hypot(...o)||1)
    for(let r=0;r<3;r++)o[r]*=l
    return o
  }
  function outward(){
    const O=new Float64Array(3*n),o=[0,0,0]
    for(let a=0;a<n;a++)O.set(beyond(a,o),3*a)
    return O
  }
  // 顺着 (nx,ny,nz) 推出去 d 米，贴着面滑的那一份照 mu 刹住。
  function push(p,nx,ny,nz,d,mu){
    x[p]+=nx*d;x[p+1]+=ny*d;x[p+2]+=nz*d
    const a=x[p]-was[p],b=x[p+1]-was[p+1],c=x[p+2]-was[p+2],k=a*nx+b*ny+c*nz,u=a-k*nx,v=b-k*ny,z=c-k*nz,l=hypot(u,v,z)
    if(l>1e-9){const s=min(1,mu*d/l);x[p]-=u*s;x[p+1]-=v*s;x[p+2]-=z*s}
  }
  const far=[0,0,0]
  function collide(){
    const {M,g,bed,fold,limbs,mu}=s,skull=SKULL.map(([p,q,r])=>apply(M,p,q,r))
    for(let a=0;a<n;a++){
      if(!w[a])continue
      const p=3*a
      skull.forEach((c,k)=>{const R=SKULL[k][3]+.012-(deep[k][a]+.012)*g,u=x[p]-c[0],v=x[p+1]-c[1],z=x[p+2]-c[2],l=hypot(u,v,z);if(l<R)push(p,u/l,v/l,z/l,(R-l)*.5,.1)})
      for(const {a:from,b:to,r,k} of limbs)if(k>.01){
        const e=[to[0]-from[0],to[1]-from[1],to[2]-from[2]],d=[x[p]-from[0],x[p+1]-from[1],x[p+2]-from[2]],t=max(0,min(1,(d[0]*e[0]+d[1]*e[1]+d[2]*e[2])/(e[0]**2+e[1]**2+e[2]**2||1)))
        const u=d[0]-t*e[0],v=d[1]-t*e[1],z=d[2]-t*e[2],l=hypot(u,v,z)||1e-9,R=r[a]??r
        if(l<R)push(p,u/l,v/l,z/l,(R-l)*k,.1)
      }
      const gap=clear[a]+(above[a]-clear[a])*g,out=x[p]-SIDE+gap
      if(out>0&&x[p+2]>-.9){
        const up=bed(max(x[p],SIDE+.03),x[p+2])+gap-x[p+1]
        // 挂在床沿外面的往屋里推，别的往上托。
        if(up>out)push(p,-1,0,0,out,mu)
        else if(up>0){const h=.01,gx=(bed(x[p]+h,x[p+2])-bed(x[p]-h,x[p+2]))/(2*h),gz=(bed(x[p],x[p+2]+h)-bed(x[p],x[p+2]-h))/(2*h),steep=x[p]>SIDE+.03?gx:0,l=hypot(steep,1,gz);push(p,-steep/l,1/l,-gz/l,up/l,mu)}
      }
      if(fold){
        // 叠着的被子朝着她的那一面是齐的。最外面一层伸进去了，就慢慢往前退出来，不去顶它。
        const o=beyond(a,far),[X,Y,Z]=o.map((v,r)=>x[p+r]+wide[a]*v),back=Z-fold.front+SPARE
        if(back>0&&fold.top(X,Z+SPARE)>Y)push(p,0,0,-1,min(back,RETREAT/RATE/SUB),mu)
      }
      if(x[p+2]<BOARD)push(p,0,0,1,BOARD-x[p+2],.2)
    }
  }
  // 连着头的那几排直接跟头走，站着和躺稳时差一点，按 g 换过去。
  function pin(){
    const {M,g}=s,T=turnOf(M),h=[0,0,0,0]
    for(let a=0;a<n;a++){
      const p=3*a
      if(!free[a])x.set(apply(M,...[0,1,2].map(r=>standing[p+r]+(home[p+r]-standing[p+r])*g)),p)
      if(turning[a])continue
      let l=0
      for(let e=0;e<4;e++){h[e]=A.Q[4*a+e]+(rootQ[4*a+e]-A.Q[4*a+e])*g;l+=h[e]**2}
      l=1/(sqrt(l)||1)
      for(let e=0;e<4;e++)h[e]*=l
      mul(q,4*a,T,0,h,0)
    }
  }
  /**
   * 走一步，头从刚才那里挪到 M。target 是此刻往哪一格的样子拉、拉几成，pull 是拉得多紧。那个样子从 before 挪到 target，头发直接跟着挪 along 成。
   * more(a,x,y,z,f) 另外加力，narrow 按行给，横着收窄到几成，drag 是空气阻力，most 是最快每秒几米。
   */
  function advance(M,{target,before,along=0,toward=0,pull=60,more,narrow,drag,most=1.5}){
    const from=s.M,dt=1/RATE/SUB
    cloak.shape(s.g,narrow)
    const force=(a,X,Y,Z,f)=>{
      f[0]=f[2]=0;f[1]=-9.8*(1-toward)
      if(toward){const t=9*each[a].k,k=pull*toward;f[0]+=k*(target[t]-X);f[1]+=k*(target[t+1]-Y);f[2]+=k*(target[t+2]-Z)}
      more?.(a,X,Y,Z,f)
    }
    for(let k=1;k<=SUB;k++){
      s.M=lerp(from,M,k/SUB);pin()
      if(along)for(let a=0;a<n;a++)if(w[a])for(let e=0,t=9*each[a].k;e<3;e++)x[3*a+e]+=along/SUB*(target[t+e]-before[t+e])
      cloak.step(dt,{force,drag,collide,most})
    }
  }
  /** 照铺好的样子放着，先让它自己落稳。 */
  function rest(t){for(let k=0;k<.6*RATE;k++)advance(scene.head(t),{drag:9})}
  /** 从一格的样子开始，停着不动。 */
  function start(cage,M){
    s.M=M;s.g=0
    each.forEach(({k},a)=>x.set(cage.subarray(9*k,9*k+3),3*a))
    was.set(x);cloak.v.fill(0);q.set(measure(x).Q)
    pin()
  }
  /**
   * 此刻的样子存成一格：每个结点在哪，往里、往外走一格往哪去。grip 是两手拢着几成。old 是坐着时的那一格，掺 join 成。
   * snug 是几成照最靠里的那几绺跟着头。躺着时中间一层搭到枕头外面去了，还照 lining 算，更靠里的几绺就弯过头，从脖子后面穿到下巴前面。
   */
  function record({grip=0,old,join=0,snug=1}={}){
    const {M,g,bed}=s,[at,out]=grip?roll(x,outward(),grip,bed):[x,outward()],f=new Float32Array(9*count)
    each.forEach(({i,j,k,y},a)=>{
      const p=[at[3*a],at[3*a+1],at[3*a+2]],o=[out[3*a],out[3*a+1],out[3*a+2]],r=middle[k]
      if(join)for(let e=0;e<3;e++){p[e]+=(old[9*k+e]-p[e])*join;o[e]+=(old[9*k+6+e]-o[e])*join}
      // 坐着时的样子不管枕头，混完了再托到枕头和床面上面。
      if(join>0&&join<1&&p[0]>1.5){const low=bed(p[0],p[2])+clear[a]*.8;if(p[1]<low)p[1]+=(low-p[1])*(1-smooth(join,.7,1))}
      // 脖子那一段，里层一直跟着头。
      const deep=lining[k]+(closest[k]-lining[k])*snug,q0=apply(M,...(grip?held(i,j,deep,grip):spot(i,j,deep))),low=bed(q0[0],q0[2])+.012
      if(q0[1]<low&&y<1.1)q0[1]+=(low-q0[1])*g*smooth(y,1.1,.8)
      const inn=[0,1,2].map(e=>(p[e]-q0[e])/(r-deep)),h=smooth(y,-.15,.35)
      // 碰着床、枕头的那一面压扁，不陷进去。
      const space=p[1]-bed(p[0],p[2])-.003,l=hypot(...o)||1,up=o[1]/l,squash=(side,thick)=>side*up<-.12&&y<1?min(1,max(.12,space/(-side*up)/max(.01,thick*l))):1
      const kin=squash(-1,r-inner[k]),kout=squash(1,outer[k]-r)
      for(let e=0;e<3;e++){
        const own=o[e]*kin+(inn[e]-o[e]*kin)*h
        f[9*k+e]=p[e];f[9*k+3+e]=join?own+(old[9*k+3+e]-own)*join:own;f[9*k+6+e]=o[e]*kout
      }
    })
    return {cage:f,head:M}
  }
  // 从铺好的样子开始。
  x.set(B);was.set(B);q.set(laid.Q)
  return Object.assign(s,{advance,record,rest,start})
}
// 胳膊和手把压在上面的头发连里层一起推开。
const through=r=>each.map(({k})=>r+.9*UNIT*(middle[k]-inner[k])),sleeve=parts.map(([,,,r])=>through(scale*r)),palm=through(.04),fingers=through(.03)
/** 第 t 秒身子、胳膊和手在哪，各推几成，头另外算。clear 是胳膊和手连里层推开几成：站着、刚坐下时头发本来就挨着胳膊，不推。 */
export const limbs=(scene,t,trunk,arms,clear)=>[
  ...scene.body(t).slice(2).map(([a,b],i)=>i<2?{a,b,r:room[i+2],k:.5*trunk}:{a,b,r:room[i+2].map((r,n)=>r+(sleeve[i+2][n]-r)*clear),k:arms}),
  ...scene.hands(t).flatMap(([,wrist,knuckle,tip])=>[{a:wrist,b:knuckle,r:palm,k:arms*clear},{a:knuckle,b:tip,r:fingers,k:arms*clear}])]
/** 小臂多粗，到手腕为止。 */
export const forearm=sleeve.at(-1)
