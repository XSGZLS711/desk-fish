// 被子。手、头发、网格都从这里问它此刻在哪，所以大家看到的是同一床被子。
// 它从床尾叠着拉到胸口、睡着以后跟着她翻身的每一刻，都是照她真实的身子用布料模拟算好的（quilt/build/），这里按动作的进度取出来。
import * as T from 'three'
import {cols,rows,size,every,end,takes,scale,use,data} from './quilt/shape.mjs'
const {min,max,exp,abs,sin,cos,PI,floor}=Math
const smooth=T.MathUtils.smoothstep
const count=cols*rows,modes=scale.length-1
// 后面补几份空的，凑成四的倍数，铺的时候四份一起加。
const drawn=(()=>{
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)),raw=new Int16Array(bytes.buffer),out=new Float32Array(3*count*(1+4*Math.ceil(modes/4)))
  for(let k=0;k<=modes;k++)for(let i=0;i<3*count;i++)out[k*3*count+i]=raw[k*3*count+i]/32767*scale[k]
  return out
})()
// takes 说每一趟是从第几张起、一共几张、头一张是第几秒。
const shot=(name,i)=>{const [from,n]=takes[name];return use[from+min(n-1,max(0,i))]}
const settled=shot('enter',Infinity)
/** 松手以后动作的钟停在 end，被子还要这么多秒才落稳。 */
export const AFTER=(takes.enter[1]-1)*every-(end-takes.enter[2])
/** cover.pass 里 1、2、3、4 各是哪一趟翻身，和 life/asleep.mjs 的 turns 一样。 */
export const rolls=['curl','flop','tuck','unroll']
/** 翻身的某一趟从开始翻到被子落稳一共几秒。 */
export const lasts=name=>(takes[name][1]-1)*every
// 某一趟的第 t 秒。躺下和起身照动作的钟算，翻身从翻的那一刻算。相邻几张之间走圆滑的线。
function moment(name,t){
  const [,n,start]=takes[name],x=min(n-1,max(0,(t-start)/every)),i=min(n-2,floor(x)),f=x-i,[a,b,c,d]=[-1,0,1,2].map(k=>shot(name,i+k))
  return b.map((y,k)=>y+.5*f*(c[k]-a[k]+f*(2*a[k]-5*y+4*c[k]-d[k]+f*(3*(y-c[k])+d[k]-a[k]))))
}
const blend=(a,b,w)=>w?a.map((x,k)=>x+w*(b[k]-x)):a
// 起身从盖稳的样子接过来，身子刚抬起来的那一会儿慢慢换过去。
const risen=7.70
const raised=t=>t>risen?blend(moment('leave',t),settled,smooth(t,risen,8.30)):moment('leave',t)
/**
 * cover 里 clock 是躺下动作的第几秒，from 是起身以前停在第几秒，after 是动作停下以后又过了几秒，out 是起身占几成，view 是躺着看平板，
 * back 是看平板起身时，身子和往后靠的第几秒靠得一样多。
 * pass 是睡着以后翻的哪一趟，t 是翻了几秒，没翻过时是 0。只给 weight 时按盖上几成估。
 */
function amounts({weight=0,clock=takes.enter[2]+weight*(end-takes.enter[2]),from=clock,after=0,out=0,view=0,back=0,pass=0,t:rolled=0}){
  if(pass)return moment(rolls[pass-1],rolled)
  // 看平板时只拉到腰，有自己的一趟。起身时身子坐起来多少，被子就倒回那一趟的哪一刻，被头滑到腿上再换成推被子的那一趟。
  const watch=view*(1-out*(1-smooth(clock,7.10,7.70)))
  const lain=watch?blend(moment('view',from+after),back?moment('view',back):[],back?out*(1-smooth(clock,7.90,8.32)):0):[]
  if(watch===1)return lain
  return blend(blend(moment('enter',from+after),out?raised(clock):[],out),lain,watch)
}
const shape=now=>{
  const n=3*count,x=drawn.slice(0,n)
  for(let k=0;k<modes;k+=4){
    const [p,q=0,r=0,s=0]=now.slice(k,k+4),a=(k+1)*n,b=a+n,c=b+n,d=c+n
    for(let i=0;i<n;i++)x[i]+=p*drawn[a+i]+q*drawn[b+i]+r*drawn[c+i]+s*drawn[d+i]
  }
  return x
}
// 胸口跟着呼吸起伏，越往胸口越明显。照停稳时每一点离胸口多近，翻过身以后胸口换了地方，另有一份。
const swell=(now,middle)=>{const x=shape(now);return Float32Array.from({length:count},(_,i)=>exp(-(((x[3*i]-middle)/.17)**4))*(.0028+.0060*(1-smooth(x[3*i+2],0,.21)))*(1-smooth(x[3*i+2],.23,.40)))}
const heave=[[swell(settled,1.89)],...rolls.map(name=>[shot(name,0),shot(name,Infinity)].map((now,k)=>swell(now,(name==='curl')===!!k&&name!=='tuck'?1.93:1.89)))]
/** 中面上每个点的位置，屋里的坐标。i 从被头数起，j 从靠墙那边数起，挨着排。 */
let kept=[]
export function quiltSheet(cover={}){
  const {weight=0,clock=-1,from=clock,after=0,out=0,view=0,back=0,pass=0,t=0,breath=0}=cover,key=[weight,clock,from,after,out,view,back,pass,t,breath]
  const found=kept.find(k=>k.key.every((v,i)=>v===key[i]))
  if(found)return found.x
  const x=shape(amounts(cover))
  if(breath){
    const [a,b=a]=heave[pass],k=pass?smooth(t,0,lasts(rolls[pass-1])):0
    for(let i=0;i<count;i++)x[3*i+1]+=breath*(a[i]+(b[i]-a[i])*k)
  }
  kept=[{key,x},...kept.slice(0,1)]
  return x
}
// 绗缝的针脚把被子分成一格一格，格子中间鼓，针脚处收着，四边收成一道边。band 是被头那条翻边有多宽。
export const band=.16,stitch={long:(size.long-band)/7,wide:size.wide/7}
const seam=(x,every)=>abs(x-every*Math.round(x/every))
/** 被面在这一点比中面高多少。u、v 是离被头、离靠墙那一边多少米。 */
export function loft(u,v){
  const line=u<band?band-u:min(seam(u-band,stitch.long),seam(v,stitch.wide)),rim=min(u,size.long-u,v,size.wide-v)
  return .0065+(.0025+.0085*(1-exp(-line/.020)))*(1-exp(-rim/.011))+(u<band?.0030*(1-exp(-(band-u)/.004)):0)
}
// 包边像真的滚边：从被面上压住布边，绕过边沿，再压到里子底下。每一格写着往外多少、比中面高多少。被头那条翻边厚一点，跟着高一点。
export const rim=[[-.0085,.0062],[-.0045,.0086],[.0010,.0095],[.0062,.0072],[.0086,.0012],[.0070,-.0044],[.0015,-.0072],[-.0050,-.0068],[-.0085,-.0044]]
export const rimHigh=(off,u)=>off+(u<band?max(0,.0025*(1-abs(off-.0095)/.004)):0)
// 双三次插值要用到的四个点和各自的份量，slope 是沿这个方向变多快。
function weights(x,n){
  const i=min(n-2,max(0,floor(x))),f=x-i,clamp=k=>min(n-1,max(0,k))
  return {at:[i-1,i,i+1,i+2].map(clamp),
    w:[-.5*f+f*f-.5*f**3,1-2.5*f*f+1.5*f**3,.5*f+2*f*f-1.5*f**3,-.5*f*f+.5*f**3],
    slope:[-.5+2*f-1.5*f*f,-5*f+4.5*f*f,.5+4*f-4.5*f*f,-f+1.5*f*f]}
}
/** 中面上一点的位置和朝外的方向。 */
export function quiltPoint(x,u,v,point=new T.Vector3(),normal=new T.Vector3()){
  const a=weights(min(size.long,max(0,u))/size.gap,cols),b=weights(min(size.wide,max(0,v))/size.gap,rows)
  const du=[0,0,0],dv=[0,0,0],p=[0,0,0]
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const k=3*(a.at[i]*rows+b.at[j]),w=a.w[i]*b.w[j],s=a.slope[i]*b.w[j],t=a.w[i]*b.slope[j]
    for(let c=0;c<3;c++){p[c]+=w*x[k+c];du[c]+=s*x[k+c];dv[c]+=t*x[k+c]}
  }
  normal.set(dv[1]*du[2]-dv[2]*du[1],dv[2]*du[0]-dv[0]*du[2],dv[0]*du[1]-dv[1]*du[0]).normalize()
  return {point:point.set(...p),normal,along:new T.Vector3(...du).normalize(),across:new T.Vector3(...dv).normalize()}
}
// 手和头发要问的三块表面：Top 是整个被面，Turn 是被头那条翻边，HeadHem 是被头包边，从上绕到下。
export const quiltCols={Top:62,Turn:13,HeadHem:6}
function surface(x,kind,a,v){
  if(kind==='HeadHem'){
    const {point,normal,along}=quiltPoint(x,0,v),k=min(rim.length-1.001,a*(rim.length-1)),i=floor(k),f=k-i
    const [out,off]=[0,1].map(c=>rim[i][c]*(1-f)+rim[i+1][c]*f)
    return {point:point.addScaledVector(normal,rimHigh(off,0)).addScaledVector(along,-out),normal:normal.multiplyScalar(cos(PI*a)).addScaledVector(along,-sin(PI*a))}
  }
  const u=a*(kind==='Turn'?band:size.long),{point,normal}=quiltPoint(x,u,v)
  return {point:point.addScaledVector(normal,loft(u,v)),normal}
}
/** 盖成 cover 这样时的被子。at 给出某块表面横着 a、竖着 b（都从 0 到 1）的一点和它朝外的方向。一帧里要问很多点时先取这个。 */
export function quiltFor(cover){
  const x=quiltSheet(cover)
  return {at(kind,a,b){
    if(!quiltCols[kind]||!(a>=0&&a<=1&&b>=0&&b<=1))throw RangeError('无效的被面或经纬坐标')
    return surface(x,kind,a,b*size.wide)
  }}
}
export const quiltAt=(cover,kind,a,b)=>quiltFor(cover).at(kind,a,b)
/** 同上，横着第 i 格、竖着第 j 格（共 46 格），只要位置。 */
export function quiltNodes(cover){
  const {at}=quiltFor(cover)
  return (kind,i,j)=>at(kind,i/quiltCols[kind],j/46).point
}
