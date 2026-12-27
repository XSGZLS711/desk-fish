// 睡着以后不是一动不动。仰着、朝屋里侧着、摊开手脚，隔一阵换一种，手有时塞在被窝里，有时伸出来，偶尔还做个小梦。
// 被子照这里的动作用布料算好（studio/quilt/build/），头发也照它一刻一刻铺好（portrait/hair/lying/build/），改了睡姿或翻身的快慢，两样都要重做。
import {MathUtils,Vector3} from 'three'
import {phase} from '@desk/room3d/actor/steps.mjs'
import {aim} from '@desk/hands/rig.mjs'
const {sin,PI,min,max,floor}=Math,{lerp}=MathUtils
const V=(...p)=>new Vector3(...p)
const pulse=(t,a,b,c,d)=>phase(t,a,b)*(1-phase(t,c,d))

// —— 三种睡姿。都写屋里的坐标，仰着时的胯、脚和手另有 bed.mjs 管 ——
// p 是胯在哪，spin、chest、head 是胯、胸、头往屋里侧过多少弧度，tilt、pitch、yaw 是胸和头前后、左右的弯，prop 是枕着枕头时胸口往上抬多少、脖子再往上弯多少。
// 脚写脚踝在哪、脚尖朝哪。手写手腕在哪、指尖和掌心朝哪、肘尖朝哪。
export const lying={
 back:{spin:0,chest:.045,head:.453,tilt:-1.50,pitch:-.93,yaw:-.143,prop:[.10,.35]},
 // 朝屋里侧着，屈着膝，两只手塞在被窝里，靠近下巴。
 side:{p:[1.965,.492,.128],spin:1.45,chest:1.52,head:1.18,tilt:-1.36,pitch:-1.08,yaw:-.05,prop:[.25,.55],
  L:{at:[1.880,.435,.405],yaw:0,pitch:-.75},R:{at:[1.835,.376,.380],yaw:-.05,pitch:-.80},
  hands:{L:{wrist:[1.785,.485,.025],fingers:[-.80,-.55,.10],palm:[-.2,-.6,-.6],elbow:[.1,.2,1]},
   R:{wrist:[1.738,.380,.030],fingers:[-.97,.03,-.20],palm:[0,1,.1],elbow:[-.2,-.2,1]}}},
 // 摊开手脚，右手甩到被子外面、枕头跟前的床面上，左脚从靠墙那边的被边底下伸出来。
 sprawl:{p:[1.900,.409,.134],spin:-.06,chest:-.02,head:.52,tilt:-1.50,pitch:-.93,yaw:-.14,prop:[.10,.35],
  L:{at:[2.125,.392,.442],yaw:.50,pitch:-.95},R:{at:[1.565,.385,.395],yaw:-.55,pitch:-.95},
  hands:{L:{wrist:[2.018,.389,.100],fingers:[-.22,0,1],palm:[0,-1,0],elbow:[1,0,0]},
   R:{wrist:[1.583,.352,-.072],fingers:[-.98,-.05,-.02],palm:[-.05,1,.1],elbow:[-.1,-.3,1]}}},
}

// —— 翻身 ——
// 真人翻身时胯、胸、头各自转到几成，每 .25 秒一个数。量自卡内基梅隆大学动作捕捉库第 111 号第 21 段（睡着翻身）。
// over 是仰着翻到侧面，头先动，胸跟着，胯最后到。back 是侧着翻回仰面。
const measured={
 over:{hips:[0,0,.02,.08,.20,.31,.44,.59,.84,.97,1],chest:[0,.01,.03,.08,.26,.43,.57,.66,.82,.97,1],head:[0,.02,.14,.22,.31,.37,.46,.51,.62,.82,1]},
 back:{hips:[0,.05,.08,.09,.10,.13,.17,.25,.37,.51,.65,.76,.85,.92,.97,1],chest:[0,.05,.13,.20,.27,.31,.35,.41,.49,.59,.70,.81,.89,.95,.98,1],head:[0,.02,.07,.13,.20,.28,.34,.41,.48,.55,.64,.76,.86,.93,.98,1]},
}
const EVERY=.25
function along(list,t){
 const last=list.length-1,x=min(last,max(0,t/EVERY)),i=min(last-1,floor(x)),f=x-i,[a,b,c,d]=[-1,0,1,2].map(k=>list[min(last,max(0,i+k))])
 return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))
}
/**
 * 一趟一趟的翻身，long 是几秒。roll 说照哪一条曲线转、从第几秒开始转，没有就是身子不转。
 * feet 是两只脚各在第几秒之间挪、半路抬多高。hands 是手腕半路上经过哪里：第几秒，屋里的坐标。palm 是右手从第几秒到第几秒翻过来，掌心朝着她自己翻。
 * 右手进出被窝，都从枕头跟前、她身子和床沿之间那一块床面上过，离脸远远的。
 * chin 是被头从嘴边过的那一阵下巴往上让：从第几秒抬起、第几秒抬到、第几秒往回收、第几秒收完，抬多少弧度。
 */
export const passes={
 // 右手从肚子上往屋里摊开，落到枕头跟前的床面上，左手在里面提着被头盖过来，把它盖住，身子朝屋里翻。
 curl:{from:'back',to:'side',long:3.4,roll:['over',.45],chin:[1.4,2.0,2.6,3.3,.06],feet:{L:[.2,2.9,.05],R:[.1,2.7,.03]},
  hands:{L:[[.55,2.045,.470,.030],[1.0,1.990,.545,.010],[1.5,1.925,.585,.022],[2.1,1.855,.580,.030]],R:[[.50,1.658,.556,.012],[1.0,1.612,.500,-.042],[1.5,1.612,.392,-.064],[2.2,1.665,.374,-.034]]},palm:[.35,1.5]},
 // 翻回仰面，左手把被子往屋里推开一点，右手贴着床面滑到被子外面，左腿抬起来从被边伸到外面。
 flop:{from:'side',to:'sprawl',long:4,roll:['back',0],feet:{L:[.6,3.3,.12],R:[1.2,3.7,.05]},
  hands:{L:[[.9,1.800,.548,.024],[1.7,1.895,.604,.045],[2.6,2.062,.500,.065]],R:[[.9,1.690,.376,-.028],[1.6,1.632,.372,-.060],[2.3,1.592,.362,-.074]]}},
 // 有点凉，左手把被子往墙那边拽回来，脚缩进被窝，右手收回来搭在肚子上。
 tuck:{from:'sprawl',to:'back',long:3.2,feet:{L:[1.1,2.8,.02],R:[.1,1.7,.03]},
  hands:{L:[[.45,2.092,.470,.062],[.85,2.052,.540,.004],[1.3,2.085,.535,.000],[1.8,2.125,.455,.022],[2.3,2.085,.402,.090]],R:[[.7,1.588,.415,-.082],[1.3,1.632,.512,-.052],[2.0,1.700,.552,.018]]},palm:[.6,2.0]},
 // 从侧着直接翻回仰面。
 unroll:{from:'side',to:'back',long:3.8,roll:['back',0],chin:[.3,1.1,1.7,2.5,.125],feet:{L:[.3,3.0,.05],R:[.7,3.4,.05]},
  hands:{L:[[.9,1.800,.548,.026],[1.8,1.915,.598,.050],[2.8,2.052,.470,.090]],R:[[.8,1.665,.374,-.040],[1.4,1.612,.386,-.076],[1.95,1.600,.466,-.092],[2.55,1.645,.552,-.034],[3.0,1.688,.548,.022]]},palm:[1.5,2.9]},
}
export const turns=Object.keys(passes)
/** 身子到了以后，被子还要这么多秒才落稳。 */
export const SETTLE=1
// 走到第 t 秒，part（hips、chest、head）从前一种睡姿换到后一种换了几成。
export const turned=({roll,long},part,t)=>roll?along(measured[roll[0]][part],t-roll[1]):phase(t,0,long)

// —— 什么时候翻 ——
const dice=(seed,n)=>{const x=sin(seed*12.9898+n*78.233+4.137)*43758.5453;return x-floor(x)}
// 每种睡姿最少、最多待几秒。头一回翻得早一点，越睡越沉，翻得越来越少。
const stays={back:[14,22],side:[26,40],sprawl:[20,32]}
const deeper=[.5,.6,.7,.85,1,1.2,1.5,1.9,2.4,3]
const stay=(seed,k,at)=>{const [a,b]=stays[at];return lerp(a,b,dice(seed,2*k))*(deeper[k]??4)}
const next=(seed,k,at)=>at==='back'?'curl':at==='sprawl'?'tuck':k<2||dice(seed,2*k+1)<.7?'flop':'unroll'
// 剩下的时间不够翻过去再睡一会儿，就不翻了。
const ENOUGH=8
let mark=null
/**
 * 睡着 idle 秒的时候在做什么。seed 每一觉不一样，limit 是这一觉最多睡几秒。
 * at 是哪种睡姿，k 是第几种，since 是从待稳起过了几秒，left 是还要待几秒，came 是怎么翻过来的。正在翻时 pass 是哪一趟，t 是翻了几秒。
 */
export function slumber(idle,seed=0,limit=Infinity){
 if(!mark||mark.seed!==seed||mark.limit!==limit||mark.t>idle)mark={seed,limit,t:0,k:0,at:'back',came:null}
 for(;;){
  const {t,k,at,came}=mark,name=next(seed,k,at),{long,to}=passes[name],go=t+stay(seed,k,at)
  if(go+long+ENOUGH>limit)return {at,k,came,since:idle-t,left:Infinity}
  if(idle<go)return {at,k,came,since:idle-t,left:go-idle}
  if(idle<go+long)return {at,k,came,pass:name,t:idle-go,since:idle-t}
  mark={seed,limit,t:go+long,k:k+1,at:to,came:name}
 }
}
// 同 slumber，只是第 woken 秒叫醒以后不再开始翻下一趟。不然刚要翻身时叫她，被子会停在那一趟上不动。
function doing(idle,{seed,limit,woken=Infinity}){
 const now=slumber(min(idle,woken),seed,limit),late=max(0,idle-woken)
 return now.pass?now:{...now,since:now.since+late,left:now.left-late}
}
/** seed 这一觉里，睡着以后第几秒第一次翻 pass 这一趟。 */
export function firstTime(pass,seed=0){
 for(let idle=0;;){
  const now=slumber(idle,seed)
  if(now.pass===pass)return idle-now.t
  idle+=(now.pass?passes[now.pass].long-now.t:now.left)+1e-6
 }
}
// 从 a 走到 b，头尾各有多快，用 long 秒。
const glide=(a,b,from,to,long,t)=>{const u=min(1,t/long);return (2*u**3-3*u*u+1)*a+(u**3-2*u*u+u)*from*long+(3*u*u-2*u**3)*b+(u**3-u*u)*to*long}
// 被叫醒时翻得比平时快这么多。
const HURRY=1.5
/**
 * 叫醒时先翻回仰面，再起身。slept 是叫的时候睡了几秒，返回一共要几秒，和第 since 秒在做什么。
 * 刚开始翻就退回去，翻过去一截了就快一点翻完。被子也要等它落稳，不然接到起身那一趟时会跳一下。
 */
export function rouse(slept,seed,limit){
 const steps=[],now=slumber(slept,seed,limit),{pass,came}=now
 let {at,k}=now
 const add=(pass,from,to,start,stop,long)=>steps.push({pass,k,from,to,start,stop,long})
 const finish=(pass,from,start)=>{const to=passes[pass].long+SETTLE;add(pass,from,to,start,0,(to-from)/HURRY)}
 if(came&&now.since<SETTLE)finish(came,passes[came].long+now.since,1)
 if(pass&&now.t<.3*passes[pass].long)add(pass,now.t,0,1,0,.45+now.t)
 else if(pass){finish(pass,now.t,1);at=passes[pass].to;k++}
 if(at!=='back')finish(at==='side'?'unroll':'tuck',0,HURRY)
 return {long:steps.reduce((sum,s)=>sum+s.long,0),at(since){
  for(const {pass,k,from,to,start,stop,long} of steps){
   if(since<long)return {at:passes[pass].from,k,pass,t:max(0,glide(from,to,start,stop,long,since))}
   since-=long
  }
  return {at:'back',k,since,left:0}
 }}
}

// —— 做梦 ——
// 翻过身、待稳几秒以后做一个，梦到开心的笑一笑，梦到不开心的皱皱眉。头两个一个开心、一个不开心，往后看运气，开心的多些。
const DREAM=6.4,GAP=20
function dream({k,since,left},seed){
 const n=floor((since-2.6)/GAP),t=since-2.6-n*GAP-3*dice(seed,31*k+7*n+3)
 const lucky=k<3?n===0:dice(seed,17*k+5*n)>.55
 if(!(k>0&&n>=0&&lucky&&t>0&&t<DREAM&&left+t>DREAM+.6))return {joy:0,woe:0,age:0}
 const glad=k<3?k===1:dice(seed,13*k+11*n+1)<.65,much=pulse(t,0,2,4.6,DREAM)
 return {joy:glad?much:0,woe:glad?0:much,age:t}
}

// —— 头上飘的 zzz ——
// 待稳这么多秒以后开始一个一个冒，一翻身就散掉，翻好了再从头冒起。刚躺下时要先抽出手、盖好被子、合上眼，多等一会儿。
const SOUND=1.5,DRIFT=2.4
/** 这一串飘了几秒（t）、有多浓（much）。图案和怎么飘在 activity/snooze.mjs。 */
export function snore(idle,nap){
 const {k,since,pass,t}=doing(idle,nap)
 return {t:since-SOUND-(k?0:DRIFT),much:pass?1-phase(t,0,.6):1}
}

// 每一处在三种睡姿里各占几成。
function weights({at,pass,t},part,own){
 if(!pass)return {[at]:1}
 const {from,to}=passes[pass],k=own?phase(t,own[0],own[1]):turned(passes[pass],part,t)
 return {[from]:1-k,[to]:k}
}
const names=Object.keys(lying)
/**
 * 这一刻睡成什么样。of(part,pick) 照 part 这一处翻到几成，从三种睡姿里取出一个数。waking 是 rouse 给的，since 是叫醒几秒了。
 * joy、woe 是梦得多开心、多不开心。叫醒的头一下还是原来那个梦，由 bed.mjs 让它散掉。
 */
export function sleeper(idle,nap,waking,since){
 const {seed}=nap,asleep=doing(idle,nap),now=waking?waking.at(since):asleep,parts={hips:weights(now,'hips'),chest:weights(now,'chest'),head:weights(now,'head')}
 return {...now,...(asleep.pass?{joy:0,woe:0,age:0}:dream(asleep,seed)),parts,
  of:(part,pick)=>names.reduce((sum,n)=>parts[part][n]?sum+parts[part][n]*pick(lying[n]):sum,0)}
}
/** 胯和脚挪到这一刻该在的地方。仰着时的样子已经在 s 里。 */
export function lieDown(s,night){
 const {hips,head}=night.parts,mix=(w,x,pick)=>x+['side','sprawl'].reduce((sum,n)=>w[n]?sum+w[n]*(pick(lying[n])-x):sum,0)
 ;['x','y','z'].forEach((c,i)=>{s.p[c]=mix(hips,s.p[c],q=>q.p[i])})
 s.spin=night.of('hips',q=>q.spin)
 for(const side of ['L','R']){
  const {position}=s[side],own=night.pass&&passes[night.pass].feet[side],w=weights(night,'',own)
  ;['x','y','z'].forEach((c,i)=>{position[c]=mix(w,position[c],q=>q[side].at[i])})
  s[side].yaw=mix(w,s[side].yaw,q=>q[side].yaw+s.yaw);s[side].pitch=mix(w,s[side].pitch,q=>q[side].pitch)
  if(own)position.y+=own[2]*sin(PI*phase(night.t,own[0],own[1]))
 }
}

// 手腕照几个点圆滑地走。
function path(keys,t){
 const last=keys.length-1
 if(t<=keys[0][0])return V(...keys[0].slice(1))
 if(t>=keys[last][0])return V(...keys[last].slice(1))
 let i=0
 while(keys[i+1][0]<t)i++
 const a=keys[i],b=keys[i+1],h=b[0]-a[0],u=(t-a[0])/h,lean=(q,k)=>q&&q<last?(keys[q+1][k]-keys[q-1][k])/(keys[q+1][0]-keys[q-1][0])*h:0
 return V(...[1,2,3].map(k=>(2*u**3-3*u*u+1)*a[k]+(u**3-2*u*u+u)*lean(i,k)+(3*u*u-2*u**3)*b[k]+(u**3-u*u)*lean(i+1,k)))
}
// 掌心朝向写的是屋里的方向，换成手臂要的、跟着身子转的那一种。
const facing=(side,{fingers:[x,y,z],palm:[a,b,c]},root)=>{const n=side==='L'?1:-1;return aim(side,[n*x,y,z],[n*a,b,c]).premultiply(root.clone().invert())}
/**
 * 睡着以后手在哪。wrist、palm、elbow 进来是仰着时的样子，就地改成这一刻的。elbow 是 {to 肘尖朝哪, k 听几成}。
 * 返回手离开仰着时的位置几成。
 */
export function placeHand(night,side,wrist,palm,elbow,root){
 const {at,pass,t}=night
 if(!pass&&at==='back')return 0
 const own=n=>n==='back'?{wrist:wrist.toArray(),palm:palm.clone(),...elbow}:{wrist:lying[n].hands[side].wrist,palm:facing(side,lying[n].hands[side],root),to:V(...lying[n].hands[side].elbow),k:1}
 if(!pass){const h=own(at);wrist.set(...h.wrist);palm.copy(h.palm);Object.assign(elbow,{to:h.to,k:1});return 1}
 const {from,to,long,hands,palm:roll}=passes[pass],a=own(from),b=own(to),k=phase(t,...side==='R'&&roll||[.25*long,.75*long])
 wrist.copy(path([[0,...a.wrist],...hands[side],[long-.35,...b.wrist]],t))
 palm.copy(a.palm).slerp(b.palm,k)
 // 离开、回到仰着的样子时，肘尖先慢慢交过来、最后慢慢交回去，半路上一直听这里的，不会忽然翻到另一边。
 Object.assign(elbow,{to:a.to.clone().normalize().lerp(b.to.clone().normalize(),k),k:from==='back'?lerp(a.k,1,phase(t,0,.6)):to==='back'?lerp(1,b.k,phase(t,long-.6,long)):1})
 return from==='back'?phase(t,0,.5):to==='back'?1-phase(t,long-.5,long):1
}
