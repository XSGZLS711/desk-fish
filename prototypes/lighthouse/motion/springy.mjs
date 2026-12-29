// 坐垫、床垫自己的弹性。她一坐，连着四周一大片一起往下塌、跟着颠两下；她挪开，先弹回一大半，再慢慢鼓满。
// 解法移植自 Ten Minute Physics 第 20 课的高度场水面（Matthias Müller，MIT 许可，见 studio/quilt/build/LICENSE）：
// 面上铺一张网，每个点是一根小柱子，和四邻牵着，碰到身子就被推下去。水会一直荡，垫子不会，所以每根柱子底下另有一根弹簧，和一层慢慢才回来的泡棉。
// 她的身子照动作走，不被垫子推。紧挨着身子的那一圈另有 support.mjs 的公式，这里管的是外面看得见的一大片。
import {layout} from '../layout.mjs'
const {max,min,sqrt,ceil,floor,exp,hypot,atan2,abs}=Math
const smooth=(x,a,b)=>{const u=min(1,max(0,(x-a)/(b-a)));return u*u*(3-2*u)}
// 飘窗的八块垫子，每块跨多少弧度，朝屋里的边、靠窗的边离塔心多远。
const PAD=.1653,INNER=1.62,OUTER=2.655,pad=(x,z)=>atan2(-x,-z)/PAD
/** 没人坐时飘窗的垫子比模型里原来鼓多高。中间高，四边低。 */
export const PUFF=.037
export function plumped(x,z){
  const r=sqrt(x*x+z*z),turn=pad(x,z),t=2*(turn-floor(turn))-1
  return PUFF*smooth(r,INNER-.03,INNER+.20)*(1-smooth(r,OUTER-.22,OUTER))*(1-.42*t*t*t*t)
}
/** 画凳上鼓鼓的圆垫，没人坐时的样子：侧面最鼓的那一圈离凳心 r、离地 waist 高，中间最高到 top，底边收在 foot 上。
 * 圆垫小，中间压下去的棉花没处去，整圈侧面往外挤：平均矮了多少，挤出来 squeeze 成。 */
export const round={r:.178,waist:.197,top:.248,foot:{r:.163,y:.1755},squeeze:.6}
const {stool}=layout,away=(x,z)=>hypot(x-stool.x,z-stool.z)
/** 圆垫朝上的那一面，离凳心 r 的地方多高。 */
export const domed=r=>round.waist+(round.top-round.waist)*(1-min(1,r/round.r)**2.6)**.59
// step 是网眼多大，level 是面原来多高，rest 是没人时比 level 高多少。
// sway 是颠得多快（弧度每秒），calm 是几下停住，wide 是塌下去往外牵多远，push 是身子压得多实，keep 是坑里慢慢才回来的占几成、回来要几秒。
// loose 是两点之间牵得多紧，垫子和垫子之间只有布边挨着；firm 是底下的弹簧多硬，朝屋里的边底下空着，软一些。
// fill 是压下去的棉花没处去、把没压着的地方顶起来几成。飘窗上她没坐到的几块鼓起来三四毫米。床垫不是棉花的，不用算。
export const plots={
  window:{x:-1.74,z:-2.74,step:.02,columns:101,rows:75,level:.20,rest:plumped,sway:19,calm:.20,wide:.24,push:6,keep:[.55,1.4],fill:.7,
    loose:(x,z,u,v)=>floor(pad(x,z))===floor(pad(u,v))?1:.8,firm:(x,z)=>.4+.6*smooth(hypot(x,z),INNER,INNER+.2)},
  bed:{x:1.38,z:-.92,step:.02,columns:63,rows:87,level:.325,rest:()=>0,sway:17,calm:.20,wide:.34,push:16,keep:[.45,.5],
    loose:()=>1,firm:x=>.35+.65*smooth(x,1.46,1.72)},
  desk:{x:stool.x-.2125,z:stool.z-.2125,step:.0125,columns:35,rows:35,level:round.waist,rest:(x,z)=>domed(away(x,z))-round.waist,sway:19,calm:.20,wide:.05,push:6,keep:[.55,1.4],
    loose:()=>1,firm:()=>1,fill:.7},
}
// 没有东西压着的地方，底下那一面当成这么高。
const FAR=9
// 压着的几截挪动不到这么多，垫子也不动了，就不用再算。
const STILL=.0002
/** 一张垫子。lift 是网上每个点此刻比 level 高多少，sunk 是比没人时矮了多少，version 每动一次加一。 */
export function springs(site){
  const {x:x0,z:z0,step,columns,rows,level,rest,sway,calm,wide,push,keep:[share,slow],loose,firm,fill=0}=plots[site]
  const size=columns*rows,crown=new Float32Array(size),lift=new Float32Array(size),sunk=new Float32Array(size),drop=new Float32Array(size),speed=new Float32Array(size),foam=new Float32Array(size)
  const under=new Float32Array(size).fill(FAR),felt=under.slice(),along=new Float32Array(size),across=new Float32Array(size),stiff=new Float32Array(size)
  // 一步走多久：波一步走不过大半格，不然会炸开。
  const pace=max(120,1.7*sway*wide/step),tight=(sway*wide/step)**2
  for(let j=0,k=0;j<rows;j++)for(let i=0;i<columns;i++,k++){
    const x=x0+i*step,z=z0+j*step
    lift[k]=crown[k]=rest(x,z)
    along[k]=i<columns-1?tight*loose(x,z,x+step,z):0
    across[k]=j<rows-1?tight*loose(x,z,x,z+step):0
    stiff[k]=sway*sway*firm(x,z)
  }
  // 有垫子的地方平均多少。
  function average(list){
    let all=0,n=0
    for(let k=0;k<size;k++)if(crown[k]>0){all+=list[k];n++}
    return all/n
  }
  // 压着的几截底下那一面有多高。返回和上回算的时候比挪了多少。
  function print(press){
    under.fill(FAR)
    const top=level+.055
    for(const c of press){
      const low=min(c.ay,c.by)
      if(low>=top)continue
      const reach=sqrt(2*c.round*(top-low)),dx=c.bx-c.ax,dz=c.bz-c.az,inv=1/max(1e-6,dx*dx+dz*dz)
      const i0=max(0,ceil((min(c.ax,c.bx)-reach-x0)/step)),i1=min(columns-1,floor((max(c.ax,c.bx)+reach-x0)/step))
      const j0=max(0,ceil((min(c.az,c.bz)-reach-z0)/step)),j1=min(rows-1,floor((max(c.az,c.bz)+reach-z0)/step))
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const p=x0+i*step-c.ax,q=z0+j*step-c.az,t=min(1,max(0,(p*dx+q*dz)*inv)),u=p-t*dx,v=q-t*dz,k=j*columns+i
        under[k]=min(under[k],c.ay+t*(c.by-c.ay)+(u*u+v*v)/(2*c.round))
      }
    }
    let moved=0
    for(let k=0;k<size;k++)moved=max(moved,abs(min(top,under[k])-min(top,felt[k])))
    return moved
  }
  // much 是塌下去的算几成。返回动得最快的那个点，每秒多少米。
  function advance(dt,drag,much){
    const n=max(1,ceil(dt*pace-1e-6)),h=dt/n,hard=push*sway*sway,fade=exp(-2*drag*sway*h),ease=1-exp(-dt/slow)
    for(let s=0;s<n;s++){
      const swell=fill&&fill*average(drop)
      for(let j=0,k=0;j<rows;j++)for(let i=0;i<columns;i++,k++){
        const w=drop[k]
        let force=stiff[k]*(share*foam[k]-w-swell)+hard*max(0,level+crown[k]-w-under[k])
        if(i<columns-1)force+=along[k]*(drop[k+1]-w)
        if(i)force+=along[k-1]*(drop[k-1]-w)
        if(j<rows-1)force+=across[k]*(drop[k+columns]-w)
        if(j)force+=across[k-columns]*(drop[k-columns]-w)
        speed[k]=(speed[k]+h*force)*fade
      }
      for(let k=0;k<size;k++)drop[k]+=h*speed[k]
    }
    let most=0
    for(let k=0;k<size;k++){
      const late=drop[k]-foam[k]
      foam[k]+=late*ease
      sunk[k]=much*drop[k];lift[k]=crown[k]-sunk[k]
      most=max(most,abs(speed[k]),abs(late)/slow)
    }
    felt.set(under);shown=much;field.version++
    return most
  }
  // 照网上四个角插值。
  function read(list,x,z){
    const u=(x-x0)/step,v=(z-z0)/step
    if(u<0||v<0||u>=columns-1||v>=rows-1)return 0
    const i=floor(u),j=floor(v),p=u-i,q=v-j,k=j*columns+i
    return (list[k]*(1-p)+list[k+1]*p)*(1-q)+(list[k+columns]*(1-p)+list[k+columns+1]*p)*q
  }
  let shown=1
  const field={site,lift,crown,sunk,still:true,version:0,
    /** 走 dt 秒。press 是压着的几截，没人时是空的。much 是这一大片塌几成，不给就是全塌，是 0 就不用算了。 */
    step(dt,press,much=1){
      if(!much&&!shown)return field
      const moved=print(press)
      if(field.still&&moved<STILL&&much===shown)return field
      field.still=advance(dt,calm,much)<.0006&&moved<STILL
      if(field.still&&under.every(y=>y===FAR))field.reset()
      return field
    },
    /** 直接到压稳了的样子。画面收回很久再打开、跳着看的时候用。 */
    settle(press,much=1){
      print(press);speed.fill(0)
      for(let n=0;n<60;n++)advance(1/20,1,much)
      field.still=false
      return field
    },
    reset(){
      for(const list of [drop,speed,foam,sunk])list.fill(0)
      for(const list of [under,felt])list.fill(FAR)
      lift.set(crown);field.still=true;field.version++
    },
    /** 屋里 (x,z) 处比 level 高多少。 */
    at:(x,z)=>read(lift,x,z),
    /** 屋里 (x,z) 处比没人时矮了多少。 */
    sag:(x,z)=>read(sunk,x,z),
    /** 整张垫子平均矮了多少。 */
    mean:()=>average(sunk),
    /** 搁在 (x,z) 的东西底下矮了多少、往哪边斜：往东、往南每走一米再矮多少。wide 是东西半边多宽。 */
    lean(x,z,wide){
      const [w,e,n,s]=[[-wide,0],[wide,0],[0,-wide],[0,wide]].map(([a,b])=>read(sunk,x+a,z+b))
      return {sag:(w+e+n+s)/4,east:(e-w)/(2*wide),south:(s-n)/(2*wide)}
    },
  }
  return field
}
/** 着色器里的同一张图。seatGrid 是图从屋里哪一点起、网眼多大。 */
export const liftGLSL=/* glsl */`
uniform sampler2D seatLift;
uniform vec3 seatGrid;
float liftAt(vec2 p){
 ivec2 most=textureSize(seatLift,0)-2;
 vec2 q=(p-seatGrid.xy)/seatGrid.z,i=floor(q),f=q-i;
 ivec2 k=ivec2(i);
 if(k.x<0||k.y<0||k.x>most.x||k.y>most.y)return 0.;
 vec2 a=vec2(texelFetch(seatLift,k,0).r,texelFetch(seatLift,k+ivec2(1,0),0).r),b=vec2(texelFetch(seatLift,k+ivec2(0,1),0).r,texelFetch(seatLift,k+ivec2(1,1),0).r);
 vec2 c=mix(a,b,f.y);
 return mix(c.x,c.y,f.x);
}
`
