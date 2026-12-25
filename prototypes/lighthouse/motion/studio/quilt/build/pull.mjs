// 一趟一趟地拉被子：手捏着被头走一条路，其余全交给布料自己。
import {cloth} from './cloth.mjs'
import {folded,solids} from './scene.mjs'
const {min,max,round,PI,cos}=Math
export const size={long:1.2,wide:1.0,gap:.025,thick:.027,far:2.285}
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
/** 没人时叠在床尾，压上两秒就服帖了。 */
export function rest(map){
  const c=sheet(folded(size),4),s=solids(map,map.frames,HALF)
  s.now.fill(0)
  for(let f=0;f<150;f++)c.step(1/FPS,STEPS,{solid:s.push})
  return c.x
}
/**
 * 从 start 的样子开始，照 path 把被头拉上来。map.clocks 是每一帧身子对应动作里的第几秒，body(t) 说那一刻用哪一帧。
 * 每隔 every 秒记一张。松手以后再等 settle 秒，让它自己落稳。
 */
export function pull({start,map,path,grips,smooth,begin,release,end,settle=1.2,every=.1,body}){
  const c=sheet(from(start)),s=solids(map,map.frames,HALF),held=[],shots=[],tug=[]
  for(let i=0;i<16;i++)for(let j=0;j<2;j++)tug.push({k:3*c.at(i,rows-1-j),j})
  for(const g of grips){
    const J=round((size.far-g.x[0])/size.gap)
    for(const i of [0,1,2])for(const j of [J-1,J,J+1])held.push({g,i,j:j-J,k:3*c.at(i,j)})
  }
  const first=path[0][0],last=end+settle
  let origin=null
  for(let f=0;;f++){
    const t=begin+f/FPS
    if(shots.length*every<=t-begin+1e-6)shots.push({t:begin+shots.length*every,x:c.x.slice()})
    if(t>=last)break
    if(!origin&&t>=first){origin=held.map(h=>c.x.slice(h.k,h.k+3));for(const h of held)c.w[h.k/3]=0}
    if(origin&&t>=release){for(const h of held)c.w[h.k/3]=1;s.slick=.45}
    c.step(1/FPS,STEPS,{solid:s.push,hold:u=>{
      const T=t+u/FPS
      s.set(body(min(T,end)))
      // 近侧这一边她用小臂往床沿抹平，不然会窝在身子底下。
      const spread=min(1,max(0,(T-smooth.from)/.3))*(1-min(1,max(0,(T-smooth.to)/.2)))
      if(spread>0)for(const {k,j} of tug)c.x[k]+=.02*spread*min(0,smooth.x+j*size.gap-c.x[k])
      if(!origin||t>=release)return
      // 头四分之一秒从原处接过来，后来捏着的这一小块往前上方翘一点。
      const e=.5-.5*cos(PI*min(1,max(0,(T-first)/.25)))
      held.forEach(({g,i,j,k},n)=>{
        const at=T-(g.late??0),share=min(1,max(0,(at-first)/(release-first)))
        const goal=[g.x[0]+(g.x[1]-g.x[0])*share-j*size.gap,track(path,at,2)-(g.low??0)+i*size.gap*.25,track(path,at,1)+(g.up??0)*share+i*size.gap*.95]
        for(let q=0;q<3;q++)c.x[k+q]=origin[n][q]*(1-e)+goal[q]*e
      })
    }})
  }
  return {shots,x:c.x}
}
/** 盖好以后身子自己动，被子跟着落。body(t) 说过了 t 秒用哪一帧。 */
export function follow({start,map,seconds,body,settle=.8}){
  const c=sheet(from(start)),s=solids(map,map.frames,HALF,{slick:.45})
  for(let f=0;f<(seconds+settle)*FPS;f++)c.step(1/FPS,STEPS,{solid:s.push,hold:u=>s.set(body(min(seconds,(f+u)/FPS)))})
  return c.x
}
