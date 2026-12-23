// 平板和手机此刻在哪，接下来该去拿还是该放下。东西只会在架子上、床沿、桌角、围裙的小兜里或她手里，换地方都要她亲手做。
// 她有点丢三落四，看完常常随手一搁。每天早上闲下来先收拾一遍，全都放回画桌的架子上。
// 这里只管先后和去处，不碰姿势。位置在 places.mjs，拿和放的动作在 motion/device.mjs。
import {home,places,spotOf} from './places.mjs'
import {deviceOf} from './duty.mjs'
import {lasts} from '../motion/handling.mjs'
const names=['tablet','phone']
// 要用两只手的去处，去之前先把手里的放下。看投影、听你招呼时可以一直抱着。
const occupied=new Set(['desk','plush','window','bed','notice'])
// 看完以后愣一会儿才想起来收，闲下来一阵才开始打扫。几点算早上，几点以后默认已经收拾过了。
const ponder=3.2,settled=2.4,dawn=5,noon=12
// 看完放回架子上、揣进小兜的机会各有多大，剩下的就随手搁在近处。
const tidy={tablet:.5,phone:.58,shelf:.72}
// 同一次总是同一个结果，刷新、重放都不变。
const chance=n=>{const x=Math.sin(n*78.233+11.71)*43758.5453;return x-Math.floor(x)}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)

// keep 由外面保管，画面收回再打开时东西还在原来的地方。clock 是她屋里的钟，跟着电脑走。
export function createBelongings(keep={},{clock=()=>new Date(),measure=distance}={}) {
  const things=keep.things??={tablet:home,phone:home}
  keep.uses??=0
  let trip=null,idleAt=null,cleaning=false,untidy=false,blockedUntil=-Infinity
  const held=()=>names.find(name=>things[name]==='hand')??null
  const today=()=>clock().toDateString()
  const astray=()=>names.filter(name=>things[name]!==home)
  const put=(item,where)=>({kind:'put',item,where})
  const spare=(item,avoid=[])=>Object.keys(places).filter(name=>{
    const spot=spotOf(name,item)
    return spot&&!avoid.includes(name)&&!(spot.only&&names.some(other=>other!==item&&things[other]===name))
  })
  const away=(item,avoid)=>item==='phone'?{kind:'stow',item}:put(item,spare(item,avoid))
  const fetch=item=>things[item]==='pocket'?{kind:'draw',item}:{kind:'take',item,where:[things[item]]}

  // need 是眼前这件事要用的，goal 是正要去的地方，idle 是手上没事站了多久。
  function decide({need,goal,idle,alone}) {
    const mine=held(),onBed=names.filter(name=>things[name]==='bed')
    if(mine&&mine!==need&&(need||occupied.has(goal)))return away(mine,goal==='bed'?['bed']:[])
    // 上床前先把床沿腾出来。
    if(goal==='bed'&&onBed.length){
      if(mine)return put(mine,['bed'])
      const first=onBed.find(name=>name!==need)??onBed[0]
      return fetch(first)
    }
    if(need)return things[need]==='hand'?null:fetch(need)
    if(goal||idle===null)return null
    if(cleaning||(alone&&idle>settled&&due())){
      cleaning=true
      const [next]=mine?[mine]:astray()
      if(next)return mine?put(mine,[home]):fetch(next)
      cleaning=false;keep.tidied=today()
      return null
    }
    if(!mine||idle<ponder)return null
    const luck=chance(keep.uses)
    if(mine==='phone'&&luck<tidy.phone)return {kind:'stow',item:mine,done:true}
    if(luck<(mine==='phone'?tidy.shelf:tidy.tablet))return {...put(mine,[home]),done:true}
    const where=spare(mine,[home])
    return {...put(mine,[where[Math.floor(chance(keep.uses+.37)*where.length)]]),done:true}
  }
  const due=()=>keep.tidied!==today()&&clock().getHours()>=dawn
  const same=(a,b)=>a&&b&&a.kind===b.kind&&a.item===b.item&&(!b.where||b.where.includes(a.place))
  // 离她近、又顺着下一站的地方优先。
  function choose(plan,{at,next}) {
    const {kind,item,where,done}=plan
    const cost=name=>{const {stand}=spotOf(name,item);return measure(at,stand.back)+(next?measure(stand.back,next):0)}
    const place=where&&where.reduce((a,b)=>cost(b)<cost(a)?b:a)
    return {kind,item,place,done}
  }
  function finish({kind,item,place,done}) {
    things[item]=kind==='take'||kind==='draw'?'hand':kind==='stow'?'pocket':place
    if(done)keep.uses++
  }

  return {
    things,
    get held(){return held()},
    get busy(){return !!trip},
    get acting(){return trip?.at!=null},
    get cleaning(){return cleaning},
    // 今天早上还没收拾，屋里又有没归位的。这时先不去找别的消遣。
    get untidy(){return untidy},
    // 不挪地方就能用上它：已经拿在手里，或者两手空着、手机就在小兜里。
    handy(name){return !name||things[name]==='hand'||(things[name]==='pocket'&&!held())},
    // 每帧问一次。返回这一刻在拿、在放还是在路上，没事就是 null。
    // at 是她站的位置，next 是接着要去的地方。clear 是站得稳、两手腾得开，free 是没人叫她、也没在做别的。
    // there 是她已经在 target 跟前站定，still 是没在走路。alone 是没断线、没关掉自主生活，可以自己找事做。
    step({time,need=null,goal=null,next=null,at,clear,free,there,still,alone=true}) {
      if(trip?.at!=null){
        if(time<trip.at+lasts(trip.kind))return trip
        finish(trip);trip=null
      }
      if(!free)idleAt=null
      else idleAt??=time
      untidy=time>=blockedUntil&&due()&&astray().length>0
      if(time<blockedUntil)return null
      const plan=decide({need,goal,idle:idleAt===null?null:time-idleAt,alone})
      if(!plan){trip=null;return null}
      if(!same(trip,plan))trip=choose(plan,{at,next})
      const spot=trip.place?spotOf(trip.place,trip.item):null
      trip.target=spot?.stand??null
      trip.on=spot?.on??null
      // 掏出来、揣回去都要站定，边走边伸手会从摆动的裙子里穿过去。揣之前先停步，掏不急，走到了再掏。
      trip.halt=trip.kind==='stow'
      if(clear&&(spot?there===spot.stand:still))trip.at=time
      return trip
    },
    // 你叫她去别处，手里的先带着走。已经弯下腰的那一下做完再走。
    dismiss(){if(trip?.at==null)trip=null},
    // 走不到跟前就先算了，过一阵再说。
    giveUp(time){trip=null;blockedUntil=time+12},
    // 推开门时她已经忙了一阵：要用的早就拿在手里，没在用的收好了，床也空出来了。
    // 下午才来，早上的打扫也做完了。
    settle(activity=null) {
      const now=clock(),need=deviceOf(activity)
      trip=null;idleAt=null;cleaning=false
      if(due()&&now.getHours()>=noon){for(const name of names)things[name]=home;keep.tidied=today()}
      for(const name of names)if(things[name]==='hand')things[name]=name==='phone'?'pocket':home
      if(activity)for(const name of names)if(things[name]==='bed')things[name]=home
      if(need)things[need]='hand'
    },
  }
}
