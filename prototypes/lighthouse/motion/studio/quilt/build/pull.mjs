// 一趟一趟地拉被子：手捏着被头走一条路，其余全交给布料自己。每一趟的安排在 plans.mjs。
import {cloth} from './cloth.mjs'
import {folded,solids} from './scene.mjs'
import {EVERY} from './plans.mjs'
const {min,max,round,PI,cos,hypot}=Math
export const size={long:1.0,wide:1.0,gap:.025,thick:.027,far:2.285}
export const cols=round(size.long/size.gap)+1,rows=round(size.wide/size.gap)+1
const HALF=.0145,FPS=60,STEPS=14
/** 时刻、离床头多远（z）、多高。中间照这几点圆滑地走。 */
export function track(path,t,k){
  if(t<=path[0][0])return path[0][k]
  if(t>=path.at(-1)[0])return path.at(-1)[k]
  let i=0
  while(path[i+1][0]<t)i++
  const a=path[i],b=path[i+1],h=b[0]-a[0],u=(t-a[0])/h
  const lean=q=>q&&q<path.length-1?(path[q+1][k]-path[q-1][k])/(path[q+1][0]-path[q-1][0])*h:0
  return (2*u**3-3*u*u+1)*a[k]+(u**3-2*u*u+u)*lean(i)+(3*u*u-2*u**3)*b[k]+(u**3-u*u)*lean(i+1)
}
const sheet=(place,drag=2.5)=>Object.assign(cloth({cols,rows,gap:size.gap,thick:size.thick,bend:.02,place}),{drag})
const from=x=>(i,j)=>[0,1,2].map(k=>x[3*(i*rows+j)+k])
// 她坐上来、躺着时脚伸到这儿，叠好的被子要在这后面。
const FEET=.505
/** 没人时叠在床尾。前面先拿板子挡着，不让一层层往前滑，压上两秒就服帖了。 */
export function rest(map){
  const c=sheet(folded(size),4),s=solids(map,map.frames,HALF)
  s.now.fill(0)
  const push=(p,k)=>{const hit=s.push(p,k);if(p[k+2]-HALF>=FEET)return hit;p[k+2]=FEET+HALF;return max(hit,s.rough)}
  for(let f=0;f<150;f++)c.step(1/FPS,STEPS,{solid:push})
  return c.x
}
const ease=(t,a,b)=>{const u=min(1,max(0,(t-a)/(b-a)));return u*u*(3-2*u)}
// 一小步多久。慢慢挪的时候，最快每秒挪这么多米。
const DT=1/FPS/STEPS,SLOW=.30
// 手松开、身子停下以后，被子从 from 到 to 这段时间里渐渐挂住不动，不会一直往床下滑，也不会突然定住。
// 再翻身时也是用 loose 这么多秒慢慢松开，不然一松开绷着的角会弹一下。
const calm=(c,s,t,from,to,{slick,rough,loose=0})=>{const k=max(ease(t,from,to),loose&&1-ease(t,0,loose));c.drag=2.5+40*k*k;s.slick=slick+(1-slick)*k;s.rough=rough+(1-rough)*k}
// 前后两张各匀一点过来，去掉一格里突然的一下。头尾不动。
const evened=shots=>shots.map((x,i)=>i&&i<shots.length-1?x.map((v,n)=>v/2+(shots[i-1][n]+shots[i+1][n])/4):x)
/**
 * 从 start 的样子开始，照 pulls 里一回一回地把被头拉上来，见 plans.mjs。
 * map.clocks 是每一帧身子对应动作里的第几秒，body(t) 说那一刻用哪一帧。
 * 每隔 EVERY 秒记一张。最后一回松手以后让它自己落稳，记到第 end 秒。
 */
export function pull({start,map,pulls,grips,smooth,hold,begin,end,body}){
  const c=sheet(from(start)),s=solids(map,map.frames,HALF),held=[],shots=[],tug=[]
  for(let i=0;i<16;i++)for(let j=0;j<2;j++)tug.push({k:3*c.at(i,rows-1-j),j})
  for(const g of grips){
    const J=round((size.far-g.x[0])/size.gap)
    for(const i of [0,1,2])for(const j of [J-1,J,J+1])held.push({g,i,j:j-J,k:3*c.at(i,j)})
  }
  const spans=pulls.map(p=>({...p,first:p.path[0][0],origin:null})),done=spans.at(-1).release
  for(let f=0;;f++){
    const t=begin+f/FPS
    if(shots.length*EVERY<=t-begin+1e-6)shots.push(c.x.slice())
    if(t>=end)break
    const now=spans.findLast(p=>t>=p.first)
    if(now&&!now.origin){now.origin=held.map(h=>c.x.slice(h.k,h.k+3));for(const h of held)c.w[h.k/3]=0}
    if(now&&t>=now.release)for(const h of held)c.w[h.k/3]=1
    // 松了手还没拉下一回的时候，被子搭在腿上，不往下滑。
    if(spans.length>1){
      const [a,b]=spans,k=ease(t,a.release-.1,a.release+.2)*(1-ease(t,b.first,b.first+.3))
      s.slick=.06+(hold.slick-.06)*k;c.drag=2.5+hold.drag*k
    }
    if(t>=done)calm(c,s,t,end-1,end,{slick:.45,rough:.35})
    c.step(1/FPS,STEPS,{solid:s.push,hold:u=>{
      const T=t+u/FPS
      s.set(body(T))
      for(const w of smooth){
        const spread=ease(T,w.from,w.from+.8)*(1-ease(T,w.to-.4,w.to))
        if(spread>0)for(const {k,j} of tug)c.nudge(k,min(c.x[k],w.x+j*size.gap),4*spread*DT,SLOW*DT)
      }
      if(!now)return
      // 松手不是一下子放开的，手指慢慢张开。
      const firm=t<now.release?1:.2*(1-ease(t,now.release,now.release+.4))
      if(!firm)return
      // 头半秒从原处接过来，后来捏着的这一小块往前上方翘一点。
      const e=ease(T,now.first,now.first+.5),{path,first,release,share:[a,b]=[0,1],low}=now
      held.forEach(({g,i,j,k},n)=>{
        const at=T-(g.late??0),far=a+(b-a)*min(1,max(0,(at-first)/(release-first)))
        const goal=[g.x[0]+(g.x[1]-g.x[0])*far-j*size.gap,track(path,at,2)-(low??g.low??0)+i*size.gap*.25,track(path,at,1)+(g.up??0)*far+i*size.gap*.95]
        for(let q=0;q<3;q++)c.x[k+q]+=firm*(now.origin[n][q]*(1-e)+goal[q]*e-c.x[k+q])
      })
    }})
  }
  return {shots:evened(shots),x:c.x}
}
/**
 * 睡着以后翻一趟身，被子照身子和手的动作走。body(t) 说第 t 秒用哪一帧，settled 是盖稳的样子。
 * 手捏着的一小块不是钉死的，碰到身子还会让开。held 是上一趟翻完手里还捏着的那几点。
 */
export function roll({start,held=[],map,settled,sleeve,grab,slick=.30,rough=.35,cling,holds,kick,home,body}){
  const c=sheet(from(start)),s=solids(map,map.frames,HALF,{slick,rough}),shots=[],{seconds,wrists,lean}=map,still=map.clocks.at(-1)
  const wrist=(hand,t)=>{const i=min(wrists.length-1.001,max(0,body(t))),a=Math.floor(i),w=hand==='L'?0:1;return [0,1,2].map(q=>wrists[a][w][q]*(1-i+a)+wrists[a+1][w][q]*(i-a))}
  // 身子朝上那一面横着在哪：胯挪了多少，再加上翻过去时带着走的。
  const along=t=>{const i=min(lean.length-1.001,max(0,body(t))),a=Math.floor(i),[x,spin]=[0,1].map(q=>lean[a][q]*(1-i+a)+lean[a+1][q]*(i-a));return x-grab*spin}
  const under=t=>{let i=0;while(i<sleeve.length-1&&sleeve[i+1][0]<t)i++;const a=sleeve[i],b=sleeve[i+1]??a;return b===a||t<=a[0]?a[1]:a[1]+(b[1]-a[1])*ease(t,a[0],b[0])}
  const grips=holds.map(h=>({to:99,...h,nodes:null}))
  for(let f=0;f<=round(seconds*FPS);f++){
    const t=f/FPS
    if(shots.length*EVERY<=t+1e-6)shots.push(c.x.slice())
    calm(c,s,t,...cling??[still-.1,seconds],{slick,rough,loose:.8})
    c.step(1/FPS,STEPS,{solid:s.push,hold:u=>{
      const T=t+u/FPS
      s.set(body(T),under(T));s.carry=along(T)-along(T-DT)
      for(const g of grips){
        if(T<g.from||T>g.to)continue
        const now=wrist(g.hand,T)
        if(!g.nodes){
          let grabbed=held
          if(g.from){
            // 离手最近的那一小块被头。
            let best=Infinity,J=0
            for(let j=1;j<rows-1;j++){const k=3*c.at(1,j),d=hypot(c.x[k]-now[0],c.x[k+2]-now[2]);if(d<best){best=d;J=j}}
            const [a,b]=g.wide??[1,1]
            grabbed=[]
            for(const i of [0,1,2])for(let j=max(0,J-a);j<=min(rows-1,J+b);j++)grabbed.push(3*c.at(i,j))
          }
          g.at=now;g.nodes=grabbed.map(k=>({k,from:c.x.slice(k,k+3)}))
        }
        const e=ease(T,g.from,g.from+(g.soon??g.to-g.from)),firm=.25*(g.from?ease(T,g.from,g.from+.3):1)*(1-ease(T,g.to-.3,g.to))
        for(const {k,from} of g.nodes)for(let q=0;q<3;q++)c.x[k+q]+=firm*(from[q]+now[q]-g.at[q]+g.shift[q]*e-c.x[k+q])
      }
      if(kick){
        // 靠墙那条边，脚跟前的一段往屋里拨，两头渐渐少拨一点。
        const spread=ease(T,kick.from,kick.from+.4)*(1-ease(T,kick.to-.4,kick.to)),[a,b]=kick.z
        if(spread>0)for(let i=0;i<cols;i++){
          const z=c.x[3*c.at(i,0)+2],near=ease(z,a-.08,a)*(1-ease(z,b,b+.08))
          if(near)for(let j=0;j<4;j++){const k=3*c.at(i,j);c.nudge(k,min(c.x[k],kick.x-j*size.gap),6*spread*near*DT,SLOW*DT)}
        }
      }
      if(home){const k=ease(T,...home);if(k)for(let n=0;n<c.x.length;n++)c.nudge(n,settled[n],5*k*DT,SLOW*DT)}
    }})
  }
  if(home){
    // 最后差的那一点点匀到末尾里，停下来时和盖稳的样子一模一样。
    const last=shots.at(-1),off=last.map((x,n)=>settled[n]-x)
    shots.forEach((x,i)=>{const k=ease(i*EVERY,home[1]-.6,seconds);for(let n=0;n<x.length;n++)x[n]+=k*off[n]})
  }
  return {shots:evened(shots),x:shots.at(-1),held:grips.filter(g=>g.to>=seconds).flatMap(g=>g.nodes.map(n=>n.k))}
}
