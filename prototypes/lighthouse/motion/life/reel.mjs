// 她在床上时头发、枕头的样子都是离线算好、一趟一趟存下来的。这里管此刻放哪一趟的第几秒，相邻两格之间怎么走，换一趟时怎么接。
import {turns} from './asleep.mjs'
const {max,min,floor}=Math
/** 此刻放哪一趟的第几秒，没上床时没有。叫醒以后放 leave，睡着了翻身放那一趟，其余是 enter，看平板时是 view。 */
export function playing({cover,support,rising,moment}={}){
  if(!cover||support?.site!=='bed')return
  return rising>=0?['leave',rising]:cover.pass?[turns[cover.pass-1],cover.t]:[cover.view?'view':'enter',moment]
}
/** use 是一格挨一格排着的数，每格 wide 个。这一趟从第 first 格起，一共 n 格，头一格是第 from 秒。取第 t 秒的写进 to，相邻几格之间走圆滑的线。 */
export function between(use,wide,[first,n,from],fps,t,to){
  const x=max(0,min(n-1,(t-from)*fps)),i=min(n-2,floor(x)),f=x-i,[a,b,c,d]=[-1,0,1,2].map(k=>wide*(first+max(0,min(n-1,i+k))))
  for(let k=0;k<wide;k++){
    const p=use[a+k],q=use[b+k],r=use[c+k],s=use[d+k]
    to[k]=q+.5*f*(r-p+f*(2*p-5*q+4*r-s+f*(3*(q-r)+s-p)))
  }
}
// 换一趟时用 SWAP 秒从刚才的样子接过来。
const SWAP=.5
/**
 * 换趟时接得上。返回的函数每帧调一次，now 是这一趟此刻的一格，就地改成该画的样子：刚才的样子顺着原来的劲再走一点，慢慢停住，同时换成新的一趟。
 * 头一回、时间倒着走，或者刚才没在放（name 不给），当场就换。
 */
export function splice(wide){
  // shown、pace 是上一帧的样子和它变得多快，kept、drift 是换到这一趟时的。
  const [shown,pace,kept,drift]=Array.from({length:4},()=>new Float32Array(wide))
  let last={},since=-Infinity
  return (time,name,now)=>{
    const passed=name&&last.name&&time>=last.time?time-last.time:Infinity
    if(passed===Infinity)since=-Infinity
    else if(name!==last.name){since=last.time;kept.set(shown);drift.set(pace)}
    last={time,name}
    if(!name)return
    const u=min(1,(time-since)/SWAP),swap=u*u*(3-2*u),glide=SWAP*u*(1-u+u*u/3)
    if(u<1)for(let k=0;k<wide;k++){const x=kept[k]+drift[k]*glide;now[k]=x+(now[k]-x)*swap}
    if(passed)for(let k=0;k<wide;k++)pace[k]=(now[k]-shown[k])/passed
    shown.set(now)
  }
}
