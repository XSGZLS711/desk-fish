// 每一趟头发怎么算。上床：坐下以后往前算，头发垂在床上；往后躺的那一段从铺好的样子倒着算，她倒着坐起来，头发从枕头上一点点带起来，放的时候再倒过来。
// 起床从铺好的样子往前算。翻身每一刻都照那一刻的头和枕头重新铺，搭在床上的那一大截不动，靠头的一截跟着头转。
import {GRID,bearing,count,level,spot} from '../cage.mjs'
import {grasp} from './bundle.mjs'
import {NY} from './cloak.mjs'
import {RATE,dress,forearm,limbs} from './dress.mjs'
import {fit} from './fit.mjs'
import {middle} from './layers.mjs'
import {SETTLE,passes,record,turns} from './scene.mjs'
import {spread} from './spread.mjs'
import {apply,smooth} from './turns.mjs'
const {sin,cos,max,min,round,exp,ceil}=Math
const {scale}=await import('../../obstacles.mjs')
export const FPS=RATE/2
const size=9*count,nodes=Array.from({length:count},(_,k)=>{const i=k%GRID.across,j=(k-i)/GRID.across;return {i,j,y:level(j),home:spot(i,j,middle[k]),out:[sin(bearing(i)),0,-cos(bearing(i))]}})
const swing=(M,[x,y,z])=>[0,1,2].map(r=>M[r]*x+M[4+r]*y+M[8+r]*z)
// 整个跟着头走时那一格什么样。
const rigid=M=>{const f=new Float32Array(size);nodes.forEach(({home,out},k)=>{const w=swing(M,out);f.set(apply(M,...home),9*k);f.set(w,9*k+3);f.set(w,9*k+6)});return f}
// 弹簧骨摆的样子，换成屋里的坐标。
const loosely=(scene,t)=>{const M=scene.head(t),s=scene.loose(t),f=new Float32Array(size);for(let k=0;k<count;k++){const w=swing(M,s.subarray(3*(count+k),3*(count+k)+3));f.set(apply(M,...s.subarray(3*k,3*k+3)),9*k);f.set(w,9*k+3);f.set(w,9*k+6)}return f}

// —— 上床 ——
// 从走过来算起。FROM 是背过身去以前，头发还没碰到床；lain 是躺稳。
export const FROM=.9
const beds={
  // back 是哪几秒从站着的样子换到躺稳的样子，hold 是哪几秒慢慢不再往坐着的样子拉，join 是哪几秒从坐着的一格换到倒着算的一格，near 是哪几秒身子不再推。
  // slide：倒着算时梢头轻轻往她这边带（顺着放就是从枕头靠身子这边往里送），到 rest 为止。
  enter:{lain:46/3,back:[10.54,12.24],hold:[8.29,9.44],join:[8.39,9.64],near:[11.44,11.94],slide:[10.24,11.54],pull:6,rest:-.30,
    // 两手从什么时候开始拢，拢好；什么时候松开，松完；什么时候从头发底下抽出来，离开头发。
    take:[8.49,9.29],give:[10.80,11.15],gone:[11.5,12.0]},
  // 看平板那一趟手里有东西，不拢，只让头发慢慢从背后滑上枕头。
  view:{lain:13.6,back:[8.59,10.49],hold:[8.29,9.34],join:[8.36,9.14],near:[9.69,10.19]},
}
async function bed(which){
  const {lain,back,hold,join,near,slide,pull,rest,take,give,gone}=beds[which]
  const scene=await record(which,FROM-.1,lain+.1,[FROM,join[1]],fit),s=dress(scene,lain),grip=t=>take?smooth(t,...take)*(1-smooth(t,...give)):0
  const out=[],step=1/RATE
  // 躺下去：从最后一刻往回。
  const lying=[],first=round(join[0]*RATE)
  const from=round(lain*RATE)
  const old=await sit(which,scene,round(join[1]*RATE))
  s.rest(lain)
  for(let k=from;;k--){
    const t=k*step
    if(k%2===0)lying.push({k,...s.record({grip:grip(t),old:old[k]?.cage,join:old[k]?1-smooth(t,...join):0})})
    if(k<=first)break
    const u=t-step,held=grip(u),off=1-smooth(u,...near),hands=scene.hands(u),drawn=slide?smooth(u,slide[0]-.3,slide[0])*(1-smooth(u,slide[1],slide[1]+.3)):0
    s.g=smooth(u,...back);s.bed=scene.bed(u);s.mu=.35-.33*drawn
    s.limbs=[{a:[1.893,.345,.134],b:scene.nape(u),r:.12,k:.5*off}]
    if(take)for(const [elbow,wrist,knuckle,tip] of hands)for(const [a,b,r] of [[elbow,wrist,forearm.map(r=>.04+(r-.04)*(1-held))],[wrist,knuckle,.04],[knuckle,tip,.03]])s.limbs.push({a,b,r,k:.4*(1-smooth(u,...gone))})
    s.advance(scene.head(u),{target:old[k-1]?.cage,toward:old[k-1]?1-smooth(u,...hold):0,drag:9,
      narrow:held?Array.from({length:NY},(_,j)=>1-held*.25*smooth(level(j),1.3,.5)*(1-.3*smooth(level(j),-.4,-2))):null,
      more(a,x,y,z,f){
        const {at,k:hold}=grasp[a],w=held*hold
        if(w){const e=apply(s.M,...at);f[0]+=160*w*(e[0]-x);f[1]+=160*w*(e[1]-y)+9.8*w;f[2]+=160*w*(e[2]-z)}
        if(drawn&&level(a%NY)<-.3)f[2]+=drawn*pull*smooth(-z,-rest-.05,-rest+.15)
      }})
  }
  for(let k=round(FROM*RATE);k<first;k++)if(k%2===0)out.push(old[k])
  return {from:round(FROM*FPS)/FPS,frames:calm([...out,...lying.reverse()]),back:lay(scene,lain)}
}
// 上床时到第几秒才去捏叠着的被子。起床时推回去，从第几秒起又叠好了。
const GRAB=7.3,TIDY=5.1
// 坐着、站起来时照弹簧骨的样子拉多紧，动起来多大阻力，一秒最多拉多快。
const HOLD={toward:1,pull:120,drag:10,most:3}
/** 从转身到坐着：照弹簧骨的样子拉，整片一起算，挨着床的搭在床上。转身、往后退那一段走得快，头发跟着一起走，坐下时才慢慢落下来。 */
async function sit(which,scene,last){
  const s=dress(scene,beds[which].lain),old={},first=round(FROM*RATE)
  let target=loosely(scene,first/RATE)
  s.start(target,scene.head(first/RATE));s.bed=scene.bed(first/RATE)
  old[first]=s.record()
  for(let k=first+1;k<=last;k++){
    const t=k/RATE,before=target
    target=loosely(scene,t)
    s.bed=scene.bed(t);s.fold=t<GRAB?scene.fold:null;s.limbs=limbs(scene,t,1,1-smooth(t,8.3,8.7),smooth(t,2.6,3.4))
    s.advance(scene.head(t),{target,before,along:1-smooth(t,2.1,2.7),...HOLD})
    old[k]=s.record()
  }
  return old
}

// —— 起床 ——
// 从醒神算起。STOOD 是站起来了，头发离了床。
export const STOOD=9.9
async function leave(){
  const scene=await record('leave',0,STOOD+.1,[2.8,STOOD],fit),s=dress(scene,0)
  s.rest(0)
  const frames=[s.record()]
  for(let k=1;k<=STOOD*RATE+1e-6;k++){
    const t=k/RATE,near=smooth(t,2.3,2.9),up=smooth(t,3.1,4.0)
    s.g=1-smooth(t,2.1,3.5);s.bed=scene.bed(t);s.fold=t>TIDY?scene.fold:null
    s.limbs=[...(near>.01&&up<.99?[{a:[1.893,.345,.134],b:scene.nape(t),r:.12,k:.5*near*(1-up)}]:[]),...limbs(scene,t,up,up,up*(1-smooth(t,8.9,9.55)))]
    const pull=60+(HOLD.pull-60)*up
    s.advance(scene.head(t),{target:up?loosely(scene,t):null,toward:up*HOLD.toward,pull,drag:5+(HOLD.drag-5)*up,most:1.5+(HOLD.most-1.5)*up})
    // 头一离开枕头，里层就松开，还多松一点，把后脑勺靠下盖住，不然露出头皮。
    if(k%2===0)frames.push(s.record({snug:1-1.2*smooth(t,2.2,2.5)}))
  }
  return {from:0,frames:calm(frames)}
}

// —— 翻身 ——
const lay=(scene,t)=>{
  const M=scene.head(t),F=spread(M,scene.bed(t)),f=new Float32Array(size)
  nodes.forEach(({i,j,y},k)=>{
    // 脖子那一段里层一直连着头，往里照里层量；往外照外面一层量。
    const r=middle[k],l=max(0,min(1,(y+.3)/.4)),deep=.35+l*(max(.36,r-.6)-.35),p=F(...spot(i,j,r)),a=F(...spot(i,j,r+.35)),b=F(...spot(i,j,r-deep))
    for(let e=0;e<3;e++){f[9*k+e]=p[e];f[9*k+3+e]=(p[e]-b[e])/deep;f[9*k+6+e]=(a[e]-p[e])/.35}
  })
  return {cage:f,head:M}
}
/** 一趟翻身，一刻一刻照那一刻的头和枕头铺，还没和别的几趟接上。 */
async function turn(which){
  const long=passes[which].long+SETTLE,scene=await record(which,0,long+.05)
  return {from:0,frames:Array.from({length:round(long*FPS)+1},(_,i)=>lay(scene,i/FPS))}
}
// 搭在床上的那一大截几乎不动：离开头顶轮廓 .12 米起慢慢不跟，.36 米以外只跟两成。
const still=nodes.map(({y})=>.8*smooth(max(0,(.1-y)*scale),.12,.36))
/** 四趟翻身接起来：每一趟的头尾都和前后那种睡姿一模一样，怎么接都不跳。back 是仰着躺稳的一格。 */
export function join(done,back){
  for(const name of turns)for(const {cage} of done[name].frames)for(let i=0;i<size;i++)cage[i]+=still[i/9|0]*(back.cage[i]-cage[i])
  const ends={back:adrift(back)}
  for(const name of turns)ends[passes[name].to]??=adrift(done[name].frames.at(-1))
  for(const name of turns){
    const {from,to,long}=passes[name],{frames}=done[name],head=adrift(frames[0]),tail=adrift(frames.at(-1))
    frames.forEach(({cage},f)=>{
      const t=f/FPS,p=1-smooth(t,0,1.2),q=smooth(t,long-.6,long+SETTLE)
      for(let i=0;i<size;i++)cage[i]+=p*(ends[from][i]-head[i])+q*(ends[to][i]-tail[i])
    })
  }
}
// 跟着头走的那一份去掉以后剩下的。离头越远越不跟，和 lying.mjs 里一样。
const along=nodes.map(({y})=>smooth(y,-.6,1))
function adrift({cage,head}){
  const r=rigid(head)
  return cage.map((x,i)=>x-along[i/9|0]*r[i])
}
// 前后几格取平均，头带着走的那一份不动，头尾两格也不动。
const WIDE=2.5
function calm(frames){
  const parts=frames.map(adrift),last=frames.length-1
  return frames.map(({cage,head},f)=>{
    const s=min(WIDE,min(f,last-f)/2.5)
    if(s<.3)return {cage,head}
    const reach=ceil(2.5*s),sum=new Float64Array(size)
    let all=0
    for(let d=-reach;d<=reach;d++){
      const part=parts[f+d]
      if(!part)continue
      const w=exp(-d*d/(2*s*s));all+=w
      for(let i=0;i<size;i++)sum[i]+=w*part[i]
    }
    return {cage:cage.map((x,i)=>x+sum[i]/all-parts[f][i]),head}
  })
}
/** 每一格换成 reels.mjs 里存的样子：比整个跟着头走多挪多少，和头的矩阵去掉最后一行。 */
export const pack=({cage,head})=>{const r=rigid(head);return {moves:cage.map((x,i)=>x-r[i]),head:[0,1,2,4,5,6,8,9,10,12,13,14].map(i=>head[i])}}
/** 算一趟。上床那一趟顺便带上仰着躺稳时的一格。 */
export async function solve(which){return which==='leave'?leave():turns.includes(which)?turn(which):bed(which)}
