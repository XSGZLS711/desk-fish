// 坐垫、床垫照着她的身子凹下去。她身上哪几截压着，见 bearing.mjs。枕头另外算，见 studio/pillow.mjs。
// 脚本照这里的公式挪网格，衣服的着色器照同一套公式托住裙边，所以两处看到的是同一张床单。
const {max,min,sin,cos,exp,sqrt,cbrt,hypot}=Math
const smooth=(x,a,b)=>{const u=min(1,max(0,(x-a)/(b-a)));return u*u*(3-2*u)}
// far 是坑往外缓多远。床垫里高过 low 的点才动，到 high 动足，侧面跟着上沿一起矮下去。飘窗的垫子、画凳的圆垫怎么动在 plump.mjs。
export const pads={window:{far:.095},desk:{far:.022},bed:{far:.100,low:.200,high:.316}}
// 搭在床上的针织毯跟着床垫一起凹。
pads.throw=pads.bed
// 坐下去、躺下去陷多深。软的东西要陷得看得出来。
const depth={window:.056,desk:.006,bed:.055}
/** 刚坐下去、躺下去会颠两下再停住。at 是碰着垫子以后过了几秒，much 大概是头一下的一倍半。往下是正的。 */
export const bounce=(at,much)=>at>0?much*exp(-at/.30)*sin(11.5*at)*min(1,at/.12):0
/** 挪着坐，每落一下轻轻颠一颠。at 是落下去以后过了几秒，much 大概是头一下的一倍七。 */
export const settling=(at,much)=>at>0?much*exp(-at/.36)*sin(13*at)*min(1,at/.10):0
// 碰着垫子那一刻，胯比最后坐稳时高 drop + afloat。beat 是颠得多快，calm 是几下停住，afloat 是垫子里的气托着的那一点，leak 秒里慢慢跑掉。
const spring={window:{drop:.073,beat:11.9,calm:3.75,afloat:.026,leak:.9},bed:{drop:.064,beat:11.5,calm:3.05,afloat:.0235,leak:.9},desk:{drop:.044,beat:11.5,calm:3.3,afloat:.010,leak:.45}}
// 落座的一下传到头上晚这么多秒，胯每颠一米头点多少弧度。
const NOD={late:.07,much:2.8}
/** 一屁股坐下去。碰着垫子以后，胯多高由垫子说了算：像坐在弹簧上，先压到底，被弹起来，再颠两下才停。
 * at 是碰着以后过了几秒，short 是动作里离坐稳还差多高。sink 是此刻该陷多深，bob 是比慢慢坐下去多陷了多少，jolt 是头跟着点多少。 */
function plop(site,at,short){
  if(at<=0)return {sink:0,bob:0,jolt:0}
  const {drop,beat,calm,afloat,leak}=spring[site],swing=at=>-drop*exp(-calm*at)*cos(beat*at),bob=swing(at)
  return {sink:smooth(at,0,.06)*(depth[site]+short-afloat*exp(-at/leak)+bob),bob:bob*smooth(at,0,.2),jolt:NOD.much*swing(at-NOD.late)*smooth(at,NOD.late,NOD.late+.15)}
}
/** plopped 是一屁股坐下去那一下：碰着垫子过了几秒 at、离坐稳还差多高 short，起身时 out 到 1 就不算了。
 * slump 是四周一大片跟着塌几成，不给就是全塌。deep 是比平时多陷多少：坐在床沿时分量都压在一处，比躺着陷得深。 */
export function loadSeat(s,site,{recline=0,bob=0,plopped,out=0,slump,deep=0}={}){
  const {x,z}=s.p
  const load=smooth(s.sit,.72,1),still=(depth[site]+deep)*load
  const first=plopped&&plop(site,plopped.at,plopped.short+deep)
  const sink=(first?first.sink+(still-first.sink)*out:still)+bob
  if(first)bob+=first.bob*(1-out)
  s.sink=sink
  s.jolt=first?first.jolt*(1-out):0
  s.p.y-=sink
  s.support={site,x,z,sink,recline,yaw:s.yaw,load,bob,slump}
  return s
}
// 没压时高 y 的一点，被 press 里的几截身子压下去多少。每截挨着身子的地方照身子的弧度走，离开以后按 far 慢慢收回来。
// 几截挨在一起时取深的那个，接得圆。
export function dent(press,x,y,z,far){
  let all=0
  for(const c of press){
    const dx=c.bx-c.ax,dz=c.bz-c.az,k=min(1,max(0,((x-c.ax)*dx+(z-c.az)*dz)/max(1e-6,dx*dx+dz*dz)))
    const deep=y-c.ay-k*(c.by-c.ay)
    if(deep<=0)continue
    const u=x-c.ax-k*dx,v=z-c.az-k*dz,q=sqrt(u*u+v*v),edge=sqrt(far*far+2*c.round*deep)-far
    const w=q<edge?deep-q*q/(2*c.round):edge*far/c.round*exp((edge-q)/far),w2=w*w
    all+=w2*w2*w2
  }
  return cbrt(sqrt(all))
}
/** 同一堆 press 一帧要问上千个点的时候用。返回的函数和 dent 算的一样，要用的数先备好了。top 是问的点最高到哪，比它还高的几截压不着。 */
export function denting(press,far,top){
  const list=[]
  for(const c of press){
    const dx=c.bx-c.ax,dz=c.bz-c.az
    if(min(c.ay,c.by)<top)list.push(c.ax,c.ay,c.az,dx,c.by-c.ay,dz,1/max(1e-6,dx*dx+dz*dz),c.round)
  }
  const at=Float64Array.from(list),far2=far*far
  return (x,y,z)=>{
    let all=0
    for(let i=0;i<at.length;i+=8){
      const p=x-at[i],r=z-at[i+2],dx=at[i+3],dz=at[i+5],t=(p*dx+r*dz)*at[i+6],k=t<0?0:t>1?1:t,deep=y-at[i+1]-k*at[i+4]
      if(deep<=0)continue
      const u=p-k*dx,v=r-k*dz,round=at[i+7],q=sqrt(u*u+v*v),edge=sqrt(far2+2*round*deep)-far
      const w=q<edge?deep-q*q/(2*round):edge*far/round*exp((edge-q)/far),w2=w*w
      all+=w2*w2*w2
    }
    return cbrt(sqrt(all))
  }
}
// 坐垫的芯子被挤到四周，坑外面鼓起矮矮的一圈。w 是往下压了多少，load 是坐稳了几成。
const BRIM={at:.005,up:.0085}
export const brimmed=(w,load)=>{const r=w/BRIM.at*exp(1-w/BRIM.at);return w-load*BRIM.up*r*r}
/** 那一圈最多鼓起来多高。 */
export const brimful=load=>load*BRIM.up
export const brimGLSL=/* glsl */`
float brimmed(float w,float load){
 float r=w/${BRIM.at.toFixed(4)}*exp(1.-w/${BRIM.at.toFixed(4)});
 return w-load*${BRIM.up.toFixed(4)}*r*r;
}
`
// 着色器里的同一条公式。pressA、pressB 是每截的两头，第四个数是 round 和要不要算。
export const dentGLSL=count=>/* glsl */`
uniform vec4 pressA[${count}];
uniform vec3 pressB[${count}];
float dent(vec3 p,float far){
 float all=0.;
 for(int i=0;i<${count};i++){
  vec4 c=pressA[i];
  if(c.w<=0.)continue;
  vec2 d=pressB[i].xz-c.xz;
  float k=clamp(dot(p.xz-c.xz,d)/max(.000001,dot(d,d)),0.,1.);
  float deep=p.y-c.y-k*(pressB[i].y-c.y);
  if(deep<=0.)continue;
  float q=distance(p.xz,c.xz+k*d),edge=sqrt(far*far+2.*c.w*deep)-far;
  float w=q<edge?deep-q*q/(2.*c.w):edge*far/c.w*exp((edge-q)/far);
  all+=pow(w,6.);
 }
 return pow(all,1./6.);
}
`
// 一整片垫子一帧要问上万个点。先把每截算好，离得太远、压不到一根头发丝的不再细算，别的和 dent 一样。
// at 返回压下去多少，shadow 里另给出这一点该暗多少：离身子近的地方会暗下去，像真的挨着。
// 一块一块问的，先用 aim 说好往下只问这一块里的点，够不着这一块的几截就不看了，算出来的数一样。aim 返回够得着的有几截。
const DIM=.36
export function presser(press,far,top){
  const every=[]
  for(const c of press){
    const deepest=top-min(c.ay,c.by)
    if(deepest<=0)continue
    const dx=c.bx-c.ax,dz=c.bz-c.az,edge=sqrt(far*far+2*c.round*deepest)-far
    const reach=max(edge,edge+far*Math.log(edge*far/c.round/.0002)),wide=max(DIM,reach)
    every.push({ax:c.ax,ay:c.ay,az:c.az,dx,dy:c.by-c.ay,dz,inv:1/max(1e-6,dx*dx+dz*dz),round:c.round,reach2:reach*reach,under:c.under,over:c.over-c.under,
      x0:min(c.ax,c.bx)-wide,x1:max(c.ax,c.bx)+wide,z0:min(c.az,c.bz)-wide,z1:max(c.az,c.bz)+wide})
  }
  const parts=every.slice(),far2=far*far,gap=new Float64Array(every.length),along=new Float64Array(every.length)
  let n=every.length
  const sum={shadow:0,aim(x0,x1,z0,z1){
    n=0
    for(let i=0;i<every.length;i++){const c=every[i];if(c.x0<=x1&&c.x1>=x0&&c.z0<=z1&&c.z1>=z0)parts[n++]=c}
    return n
  },at(x,y,z){
    let all=0
    for(let i=0;i<n;i++){
      const c=parts[i],p=x-c.ax,r=z-c.az,t=(p*c.dx+r*c.dz)*c.inv,k=t<0?0:t>1?1:t
      const u=p-k*c.dx,v=r-k*c.dz,q2=u*u+v*v
      gap[i]=q2;along[i]=k
      if(q2>c.reach2)continue
      const deep=y-c.ay-k*c.dy
      if(deep<=0)continue
      const q=sqrt(q2),edge=sqrt(far2+2*c.round*deep)-far
      const w=q<edge?deep-q2/(2*c.round):edge*far/c.round*exp((edge-q)/far),w2=w*w
      all+=w2*w2*w2
    }
    const w=all?cbrt(sqrt(all)):0
    let open=1
    for(let i=0;i<n;i++){
      const q2=gap[i]
      if(q2>DIM*DIM)continue
      const c=parts[i],k=along[i],R=c.under+k*c.over,h=max(.6*R,c.ay+k*c.dy+R-y+w),low=1-h/(6*R)
      if(low<=0)continue
      const fade=1-q2/(DIM*DIM)
      open*=1-min(.92,R*h/(q2+h*h))*low*fade*fade
    }
    sum.shadow=1-open
    return w
  }}
  return sum
}

/** 照 presser 给的暗影把第 k 个点的颜色压暗，暗处偏冷一点。base 是原来的颜色。 */
export function dimmed(shadow,base,to,k){
  const light=1-shadow,dim=.62*(1-light*light*sqrt(sqrt(light)))
  to[k]=base[k]*(1-dim);to[k+1]=base[k+1]*(1-dim*1.03);to[k+2]=base[k+2]*(1-dim*.96)
}

// 两只靠垫斜立在窗边，她往后靠时背把朝着她的那一面压进去。at 是她坐在哪正好靠着它，wide 是偏开多少还挨得到。
const lean=(x,z,yaw,at,wide)=>({x,z,sin:sin(yaw),cos:cos(yaw),at,wide})
export const cushions={indigo:lean(1.068,2.061,.947,2.057,.256),sailor:lean(1.014,1.711,1.162,1.71,.211)}
const front=(c,x,z)=>(x+c.x)*c.sin+(z+c.z)*c.cos
const bell=(d,s)=>exp(-d*d/(s*s))
// 她挨着这只靠垫几成。
export const leaning=(kind,s)=>s.load*(bell(s.x+.65,.237)*bell(s.z+cushions[kind].at,cushions[kind].wide))
// 靠垫每一点挨满的时候往后、往下陷多少。哪一处陷得深是固定的，变的只有几成。
export function hollow(kind,x,y,z){
  const c=cushions[kind],a=(x+c.x)*c.cos-(z+c.z)*c.sin,d=bell(a-.08,.168)*bell(y-.43,.203),part=smooth(front(c,x,z),-.079,.093)
  return [part*(-.034*d+.004*bell(d-.22,.137)),.008*part*d]
}
// 毛线、绣线密得很，坑和暗影却是缓的，可以先在一张摊平的网上算。flat 把屋里的一点换成网上的两个坐标和离网多高，back 换回去。
export function spread(kind){
  const c=cushions[kind]
  return c?{flat:(x,y,z)=>[(x+c.x)*c.cos-(z+c.z)*c.sin,y,front(c,x,z)],back:(a,y,b)=>[a*c.cos+b*c.sin-c.x,y,b*c.cos-a*c.sin-c.z]}
    :{flat:(x,y,z)=>[x,z,y],back:(x,z,y)=>[x,y,z]}
}
/** 靠垫、搭毯上会动的点不看她压在哪：靠垫是朝着她的那一面，搭毯就一小块，她坐在床沿、躺在床上都够得着。 */
export const steady=kind=>kind in cushions||kind==='throw'
// 这一点会不会被 box 里的身子压到。box 是她压着的那一片，slack 是另外多留的余地，steady 的几样用不着。
export function reaches(kind,x,y,z,box,slack){
  const c=cushions[kind]
  if(c)return front(c,x,z)>-.079
  const {far,low}=pads[kind],wide=.10+5.5*far+slack
  return y>low&&(kind==='throw'||x>box.x0-wide&&x<box.x1+wide&&z>box.z0-wide&&z<box.z1+wide)
}
export function area(press){
  const box={x0:Infinity,x1:-Infinity,z0:Infinity,z1:-Infinity}
  for(const c of press){
    box.x0=min(box.x0,c.ax,c.bx);box.x1=max(box.x1,c.ax,c.bx)
    box.z0=min(box.z0,c.az,c.bz);box.z1=max(box.z1,c.az,c.bz)
  }
  return box
}
// 把垫子上的一点挪到压过以后的地方。pressing 是 presser 给的，没有就现算。
export function deformSupport(kind,q,s,pressing){
  if(!s?.press?.length)return q
  const {x,y,z}=q,c=cushions[kind]
  if(c){
    const [back,down]=hollow(kind,x,y,z),much=leaning(kind,s),push=much*back
    q.x+=c.sin*push;q.z+=c.cos*push
    q.y-=much*down
    return q
  }
  const fall=follows(kind,y)
  if(!fall)return q
  // 侧面的点跟着正上方的上沿矮下去。先连着四周塌下去一片，挨着身子的再凹进去。
  const {far,high}=pads[kind],low=slumped(s,x,z),lid=max(y,high)-low,w=pressing?pressing.at(x,lid,z):dent(s.press,x,lid,z,far)
  q.y-=fall*(low+settled(kind,x,z,w,s))
  return q
}
// 四周连着塌下去的一大片，见 springy.mjs。没有坐着就没有。
export const slumped=(s,x,z)=>s.swell?.sag(x,z)??0
// 高 y 的一点跟着面矮下去几成。
export const follows=(kind,y)=>smooth(y,pads[kind].low,pads[kind].high)
// 身子把这里压下去 w，布面实际矮多少：坐垫四周鼓起一圈，坐着时坑边扯出几道褶。
export const settled=(kind,x,z,w,s)=>w&&(kind==='window'?brimmed(w,s.load):w)+pulled(kind,x,z,w,s)
// 坐着时坑边的布被扯出一道道放射的浅褶。只往下陷，垫在上面的裙子不会被顶到。
function pulled(kind,x,z,w,s){
  if(w<.002||w>.05||s.recline>=1||!(kind==='window'||kind==='bed'))return 0
  const a=Math.atan2(z-s.z,x-s.x),fold=.5+.5*cos(13*a+2.1*sin(3*a+1))
  return .0045*s.load*(1-s.recline)*fold*fold*fold*smooth(w,.002,.011)*(1-smooth(w,.026,.05))
}
