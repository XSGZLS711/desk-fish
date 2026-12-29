// 站着时整头头发量出来的几样：格子上每个结点那一处，头发里外几层各离脖子多远。
import {GRID,bearing,count,level} from '../cage.mjs'
import {UNIT} from '../../../head.mjs'
import {hair} from './scene.mjs'
const {atan2,hypot,exp,abs,max,min,PI}=Math
export const points=hair.attributes.position.array
const deg=180/PI,all=[]
for(let i=0;i<points.length;i+=3){const x=points[i],z=points[i+2]-GRID.axis;all.push([atan2(x,-z)*deg,points[i+1],hypot(x,z)])}
const nodes=[...Array(count).keys()].map(k=>[bearing(k%GRID.across)*deg,level(k/GRID.across|0)])
/** 中间一层。 */
export const middle=(()=>{
  const some=all.filter(([,y],i)=>i%3===0&&y<1.6)
  return Float32Array.from(nodes,([a,y])=>{
    let sum=0,all=1e-9
    for(const [p,q,r] of some){const w=exp(-(((p-a)/16)**2)-(((q-y)/.3)**2))+1e-7;all+=w;sum+=w*r}
    return sum/all
  })
})()
/** 最里和最外一层。 */
export const [inner,outer]=[.06,.95].map(share=>Float32Array.from(nodes,([a,y],k)=>{
  const near=all.filter(([p,q])=>abs(p-a)<9&&abs(q-y)<.16).map(q=>q[2]).sort((x,y)=>x-y)
  return near.length>5?near[near.length*share|0]:middle[k]+(share<.5?-.1:.1)
}))
/** 垂在脑后时，离脖子多远以内的跟着头。 */
export const lining=middle.map(r=>max(.36,r-.6))
/** 脖子后面有几绺比 lining 还靠里，最靠里的离脖子多远。 */
export const closest=Float32Array.from(nodes,([a,y],k)=>min(lining[k],...all.filter(([p,q])=>abs(p-a)<2*GRID.step&&abs(q-y)<GRID.drop).map(q=>q[2])))
/** 方位 a（弧度）、高 y 那一处，从里往外数到 share 那一层离脖子多远（米）。铺在枕头上时照这个分先后。 */
export function layer(share){
  const some=all.filter(([,y],i)=>i%4===0&&y<1.1).sort((a,b)=>a[2]-b[2]),A=25,Y=20
  const table=[...Array(A).keys()].map(i=>[...Array(Y).keys()].map(k=>{
    const near=some.map(([a,y])=>exp(-(((a+120-10*i)/deg/.4)**2)-(((y+2-.2*k)/.4)**2)))
    let left=share*near.reduce((a,b)=>a+b,0),n=0
    while(n<near.length-1&&(left-=near[n])>0)n++
    return UNIT*some[n][2]
  }))
  return (a,y)=>{
    const u=max(0,min(A-1.001,(a*deg+120)/10)),v=max(0,min(Y-1.001,(y+2)/.2)),i=u|0,k=v|0,f=u-i,g=v-k
    return (table[i][k]*(1-f)+table[i+1][k]*f)*(1-g)+(table[i][k+1]*(1-f)+table[i+1][k+1]*f)*g
  }
}
