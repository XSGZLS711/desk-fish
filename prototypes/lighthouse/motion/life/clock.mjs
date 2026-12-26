// 一段动作的钟点：演到第几秒对应真人那一段的第几秒，半路叫停时又从哪儿接着收手。看明信片、拉灯绳、按灯都用它。
import {phase} from '@desk/room3d/actor/steps.mjs'
const {min,max}=Math

// 定好几个点，中间快慢顺着变，不会倒着走。
export function pace(knots){
  const last=knots.length-1,rate=knots.slice(1).map(([t,s],i)=>(s-knots[i][1])/(t-knots[i][0]))
  const speed=knots.map((_,i)=>i===0?rate[0]:i===last?rate[last-1]:rate[i-1]*rate[i]&&2*rate[i-1]*rate[i]/(rate[i-1]+rate[i]))
  return t=>{
    t=max(knots[0][0],min(knots[last][0],t))
    const i=min(last-1,knots.findLastIndex(([at])=>at<=t)),[a,p]=knots[i],[b,q]=knots[i+1],h=b-a,u=(t-a)/h,v=1-u
    return p*v*v*(1+2*u)+q*u*u*(3-2*u)+h*u*v*(speed[i]*v-speed[i+1]*u)
  }
}

// 叫停以后：turning 慢下来、换到收手那一段要多少秒；ease 手离开家具以后再用多少秒把胳膊放下；
// swish 身子站直了头发还要甩一会儿，再过多少秒让开的手才收回来。
const turning=.5,ease=.6,swish=.35
/**
 * knots 左边是屋里的第几秒，右边是真人那一段的第几秒。别的时刻都按真人那一段算：
 * grab 手上用了力，或者拿起了东西。free 手又空了。clear 手离开了家具，往下放不会蹭着。
 * undo 是伸到一半叫停时从哪儿接着收：伸手时的这一秒，对着收手时的哪一秒，要让换到一半时前后两段的手正好在同一个地方，手才不会抄近路穿过家具。
 * back 是手里拿着东西时从哪一秒接着演，先把它放回去，haste 是这时候比平时快几倍。
 */
export function clock({knots,grab,free,clear,undo,back,haste=1}){
  const tempo=pace(knots),seconds=knots.at(-1)[0]
  const when=s=>{let a=0,b=seconds;for(let i=0;i<30;i++){const m=(a+b)/2;tempo(m)<s?a=m:b=m}return a}
  const taken=when(grab),freed=when(free),cleared=when(clear)
  // 真人那一段收尾时站得和她平时不全一样，最后半秒慢慢找回来。给头发让开的那只手开头伸出去，快演完时收回来。
  const settled=t=>1-phase(t,seconds-.5,seconds),aside=t=>phase(t/seconds,.02,.14)*(1-phase(t/seconds,.9,1))
  // 胳膊已经在往下放了，叫停也不用改，照样演完就是。
  const ending=t=>t>=freed&&seconds-t<ease+swish
  // 在第 t 秒叫停：改从第 from 秒接着演，手上还要忙 busy 秒。手还没抬起来的不用接，站直就行。
  function turn(t){
    const s=tempo(t)
    if(t>=taken){
      const from=s<back?when(back):t
      return {from,busy:max(0,freed-from)/haste}
    }
    const i=undo.findLastIndex(([a])=>a<=s)
    if(i<0)return {from:null,busy:0}
    const [a,p]=undo[i],[b,q]=undo[i+1]??[a+1,p]
    return {from:when(p+(q-p)*(s-a)/(b-a)),busy:0}
  }
  /** 演到第 t 秒时叫停，还要多久手里才空、胳膊才放下。 */
  function leaving(t){
    if(ending(t))return seconds-t
    const {from,busy}=turn(t)
    return busy+(from===null?0:max(0,cleared-(busy?freed:from)))+ease+swish
  }
  return {
    seconds,leaving,when,
    /** 半路叫停的那一次，手上那一下还做不做完。 */
    fired:({at,until=Infinity})=>until-at>=taken,
    /** 手松开的那一刻，屋里的时间。 */
    freedAt:({at})=>at+freed,
    /**
     * 此刻在演真人那一段的第几秒。叫停以后前后两段叠着换，moments 里后一个数是各占几成。
     * up 是身子还剩几成，手一空就开始站直；left 是胳膊还剩几成。way 是给头发让开的那只手伸到几成，hasty 见 makeWay。
     */
    course({at,until=Infinity},time){
      if(ending(until-at))until=Infinity
      const t=min(time,until)-at,gone=time-until,now=settled(t),way=aside(t)
      if(!(gone>0))return {moments:[[tempo(t),1]],up:now,left:now,way,hasty:0}
      const total=leaving(t),done=total-swish,{from,busy}=turn(t),away=1-phase(gone,done,total)
      const rest={up:now*(1-phase(gone,busy,done)),left:now*(1-phase(gone,done-ease,done)),way:way*away,hasty:phase(gone-busy,0,.25)*away}
      if(from===null)return {moments:[[tempo(t),1]],...rest}
      const next=tempo(gone<busy?from+gone*haste:(busy?freed:from)+gone-busy),w=from===t?1:phase(gone,0,turning)
      if(w>.9999)return {moments:[[next,1]],...rest}
      // 原来那一段不是一下子定住，先慢下来。手还没碰到东西的，也别再往前碰到它。
      const slowing=tempo(min(t+gone*(1-.5*gone/turning),t<taken?taken-.001:seconds))
      return {moments:[[slowing,1-w],[next,w]],...rest}
    },
  }
}
// 前后两段叠着演时，两边的数各按几成加起来。
export function mixed(moments,of){
  const sum={}
  for(const [s,w] of moments)for(const [name,v] of Object.entries(of(s)))sum[name]=(sum[name]??0)+w*v
  return sum
}
