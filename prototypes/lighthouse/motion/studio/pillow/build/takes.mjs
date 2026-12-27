// 每一趟枕头怎么算：照她真实的动作记下头和肩膀压在哪，一帧一帧压进枕芯里。
import {ironed} from '../../quilt/build/squeeze.mjs'
import {at,cols,count,rows,size} from '../nodes.mjs'
import {foam} from './foam.mjs'
import {SETTLE,T,across,heights,passes,stage,turns} from './stage.mjs'
const {min,max,round,floor,hypot}=Math
const smooth=(x,a,b)=>{const u=min(1,max(0,(x-a)/(b-a)));return u*u*(3-2*u)}
export const FPS=30
/** 从第几秒算到第几秒。上床的两趟从头碰到枕头以前起，起床算到枕头鼓回来为止。 */
export const spans={enter:[9.4,46/3],view:[7.6,13.6],leave:[2.2,9.6],...Object.fromEntries(turns.map(name=>[name,[0,passes[name].long+SETTLE]]))}
// 高低图量哪一片，只看 HIGH 米以下的，枕头够不着更高的地方。
const plot={x:1.40,z:-.74,step:.01,columns:96,rows:86},HIGH=.62
// 头枕着时还会轻轻地动，窝比头大一圈。
const ROOM=.003
// 一缕头发、一条花边压不动枕头。半宽不到 SLIM 格的都不算。
const SLIM=2,disc=[]
for(let a=-SLIM;a<=SLIM;a++)for(let b=-SLIM;b<=SLIM;b++)if(a*a+b*b<=SLIM*SLIM+1)disc.push([a,b])
function broad(map){
  const {columns,rows}=plot,pick=(from,best)=>from.map((y,k)=>{const a=k%columns,b=(k-a)/columns;for(const [p,q] of disc)if(a+p>=0&&b+q>=0&&a+p<columns&&b+q<rows)y=best(y,from[k+q*columns+p]);return y})
  return pick(pick(map,max),min)
}
// 压得最扁时还剩多厚。
const LEAST=.022
// 芯子是一格一格的，各管各的体积，挤到旁边的不够看，照压下去多少另外往外鼓：FULL 立方米算压足，最多鼓 PUFF 米。
// 头落下去、抬起来的时候，鼓的地方像弹簧一样多晃一两下，一秒晃 BEAT 回，每回小一截。
const FULL=.0040,PUFF=.055,BEAT=1.9,WANE=.20
// 鼓起来的面离脸和身子这么近就不再鼓了，不会顶进去。头发是软的，让它跟着鼓起来的面走。
const REACH=.05,SKIN=.004
// 压枕头的先是硬的：脸、头皮、手臂，哪怕只有一点挨着也压得下去；再是前面的头发、发带、盘在脑后的发辫、衣服，要够宽才算。发辫先压扁 PLAIT 米才压得动。
// 鬓发、长发是软的，不压枕头，搭在枕头上面，由 life/cushion.mjs 和 portrait/hair/lying.mjs 管。
const skull=/^09__|^右脸颊|^头皮/,cap=/^(15|27|13|18)__/,plait=/^发辫/,torso=/^(33|34|25|19|21|23|05)__|^颈部/,arms=/^(30|31)__/,PLAIT=.02
const M=new T.Matrix4(),v=new T.Vector3()
async function watch(which){
  // 先量没人时的床单，再从头看起。
  const [from,to]=spans[which],scene=await stage(which),sheet=scene.cloth(/^bed_FittedSheet/),lie=()=>heights(sheet,plot,{none:.30}),bare=lie()
  scene.to(max(.02,from-.05));scene.look()
  const [bone]=scene.skins(/^09__/),{bones,boneInverses}=bone.skeleton,head=bones.findIndex(o=>o.name==='Head')
  const [face,crown,coil,body,limbs]=[skull,cap,plait,torso,arms].map(scene.skins)
  // 整个归头那节骨头管的点跟着头走就行，脖子那一截照它此刻弯成的样子。
  const rigid=new Map(face.map(mesh=>{
    const {skinIndex:of,skinWeight:w,position}=mesh.geometry.attributes,own=mesh.skeleton.bones.findIndex(o=>o.name==='Head')
    return [mesh,Uint8Array.from({length:position.count},(_,i)=>[0,1,2,3].reduce((sum,k)=>sum+(of.getComponent(i,k)===own?w.getComponent(i,k):0),0)>.999?1:0)]
  }))
  const stiff=(mesh,i)=>rigid.get(mesh)?.[i]===0?mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld):v.fromBufferAttribute(mesh.geometry.attributes.position,i).applyMatrix4(M)
  return {bare,seen:Array.from({length:round((to-from)*FPS)+1},(_,k)=>{
    scene.to(from+k/FPS);scene.look()
    M.multiplyMatrices(bones[head].matrixWorld,boneInverses[head])
    const below={below:true,thin:true,none:HIGH},[a,b,c]=[face,crown,coil].map(meshes=>heights(meshes,plot,{...below,place:stiff})),[d,e]=[body,limbs].map(meshes=>heights(meshes,plot,below))
    return {floor:lie(),low:broad(b.map((y,i)=>min(HIGH,y-ROOM,c[i]+PLAIT,d[i]))).map((y,i)=>min(y,a[i]-ROOM)),arm:e,firm:a.map((y,i)=>min(HIGH,y,b[i],d[i],e[i]))}
  })}
}
// 格子上的一片数往四周匀开 n 回。
function spreadOut(from,n){
  let now=from
  for(let r=0;r<n;r++){
    const next=now.slice()
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){const k=i*rows+j,at=(a,b)=>now[min(cols-1,max(0,a))*rows+min(rows-1,max(0,b))];next[k]=.5*now[k]+.125*(at(i-1,j)+at(i+1,j)+at(i,j-1)+at(i,j+1))}
    now=next
  }
  return now
}
const cell=size.wide*size.deep/(cols-1)/(rows-1)
/** 头压着的那一块四周，枕套绷着鼓起来：上面每一点往外鼓几成。x 是这一格的点，over(x,z) 是压在上面的东西此处最低在哪。 */
function ring(x,over){
  const hit=new Float64Array(cols*rows)
  for(let k=0;k<hit.length;k++){const y=over(x[3*k],x[3*k+2]);hit[k]=1-smooth(y-x[3*k+1],.004,.035)}
  const near=spreadOut(hit,6),around=spreadOut(hit,60)
  return hit.map((_,k)=>{const j=k%rows,i=(k-j)/rows;return smooth(min(i,cols-1-i,j,rows-1-j),0,4)*min(1,2.6*around[k])*(1-smooth(near[k],.05,.75))})
}
/** 上面每一点离脸和身子有多近，最多看 REACH 米远。firm 是它们的高低图。 */
function clear(x,firm){
  const n=Math.ceil(REACH/plot.step),out=new Float64Array(cols*rows).fill(REACH)
  for(let k=0;k<out.length;k++){
    const [X,Y,Z]=[x[3*k],x[3*k+1],x[3*k+2]],p=round((X-plot.x)/plot.step),q=round((Z-plot.z)/plot.step)
    for(let b=max(0,q-n);b<=min(plot.rows-1,q+n);b++)for(let a=max(0,p-n);a<=min(plot.columns-1,p+n);a++){
      const y=firm[b*plot.columns+a]
      if(y<HIGH)out[k]=min(out[k],hypot(plot.x+a*plot.step-X,max(0,y-Y),plot.z+b*plot.step-Z))
    }
  }
  return out
}
/** 顺着面往外鼓 up 米。 */
function puffed(x,up){
  const to=Float32Array.from(x),p=(i,j)=>3*(i*rows+j)
  for(let i=1;i<cols-1;i++)for(let j=1;j<rows-1;j++){
    const k=p(i,j),[a,b,c,d]=[p(i+1,j),p(i-1,j),p(i,j+1),p(i,j-1)],u=[0,1,2].map(e=>x[a+e]-x[b+e]),w=[0,1,2].map(e=>x[c+e]-x[d+e])
    const n=[w[1]*u[2]-w[2]*u[1],w[2]*u[0]-w[0]*u[2],w[0]*u[1]-w[1]*u[0]],l=hypot(...n)||1
    for(let e=0;e<3;e++)to[k+e]+=up[k/3]*n[e]/l*(n[1]<0?-1:1)
  }
  return to
}
// 前后几格取平均，头尾以外当成停在头尾。
function calm(list,wide){
  const last=list.length-1,far=Math.ceil(2.5*wide)
  return list.map((x,f)=>{
    const out=new Float64Array(x.length)
    let all=0
    for(let d=-far;d<=far;d++){const y=list[max(0,min(last,f+d))],w=Math.exp(-d*d/2/wide/wide);all+=w;for(let i=0;i<x.length;i++)out[i]+=w*y[i]}
    return out.map(v=>v/all)
  })
}
const grid=(x,node,below)=>{const out=new Float32Array(3*cols*rows);for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)for(let c=0;c<3;c++)out[3*(i*rows+j)+c]=x[3*node(i,j,below)+c];return out}
/** 上面的点就地压到 low 这张高低图以下。一格两厘米，坑沿陡的地方格子会抄近路切进脸里，连旁边半格一起看。 */
function flatten(x,low){
  for(let k=0;k<3*cols*rows;k+=3)for(const [a,b] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]])x[k+1]=min(x[k+1],across(low,plot,x[k]+.01*a,x[k+2]+.01*b))
  return x
}
/** 算一趟，返回每一帧的点，照 nodes.mjs 的次序排。rest 是没人枕时的样子，over 是头一帧、最后一帧压在上面的东西最低在哪。 */
export async function solve(which){
  // 头发、花边一会儿挨着一会儿不挨着，前后匀一匀，不会一下子压上去。手肘一碰就走，匀得少一点。
  const {bare,seen}=await watch(which),pillow=foam(),last=seen.length-1,[slow,quick]=[['low',2],['arm',.7]].map(([key,wide])=>calm(seen.map(f=>f[key]),wide)),solid=slow.map((x,f)=>x.map((y,k)=>min(y,quick[f][k])))
  // 芯子一格一格的，挤紧了会有一两个点单独顶出来，多熨几遍，熨完再照头和身子压平。
  const frame=over=>{
    const to=new Float32Array(3*count),top=[1,2,3].reduce(x=>ironed(x,cols,rows),grid(pillow.x,pillow.at,false))
    to.set(over?flatten(top,over):top)
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){const k=at(i,j,true);if(k>=cols*rows)for(let c=0;c<3;c++)to[3*k+c]=pillow.x[3*pillow.at(i,j,true)+c]}
    return to
  }
  for(let k=0;k<150;k++)pillow.step(1/60,{sheet:(x,z)=>across(bare,plot,x,z),drag:k<90?8:25})
  const rest=frame(),low=new Float32Array(plot.columns*plot.rows),bed=low.slice()
  // 走到第 f 帧（可以带小数）时头在哪，up 是先悬在上面多高。
  const place=(f,up=0)=>{
    const i=min(last-1,floor(f)),p=f-i,a=seen[i],b=seen[i+1]
    for(let k=0;k<low.length;k++){
      bed[k]=a.floor[k]+(b.floor[k]-a.floor[k])*p
      low[k]=max(solid[i][k]+(solid[i+1][k]-solid[i][k])*p+up,bed[k]+LEAST)
    }
  }
  const head=(x,z)=>across(low,plot,x,z)
  const sheet=(x,z)=>across(bed,plot,x,z),press=(from,to,up=()=>0)=>pillow.step(1/60,{head,sheet,ready:share=>place(from+(to-from)*share,up(share))})
  place(0)
  // 头本来就枕着的几趟，先从上面慢慢放下来压好。
  if(which!=='enter'&&which!=='view'){
    for(let k=0;k<45;k++)press(0,0,share=>.16*(1-smooth(k+share,0,40)))
    for(let k=0;k<30;k++)press(0,0)
  }
  // 压下去的有多少，换成鼓几成。
  const load=x=>{let sum=0;for(let k=0;k<cols*rows;k++)sum+=max(0,rest[3*k+1]-x[3*k+1])*cell;return min(1.15,sum/FULL)}
  const seenAt=[],keep=(much,f)=>{const x=frame(low),room=clear(x,seen[f].firm);seenAt.push({x,up:ring(x,head).map((v,k)=>min(v*max(0,much)*PUFF,max(0,room[k]-SKIN)))})}
  let s=load(frame(low)),fast=0
  keep(s,0)
  for(let k=1;k<=last;k++){
    press(k-1,k-.5);press(k-.5,k)
    const to=load(frame(low)),w=2*Math.PI*BEAT
    for(let n=0;n<8;n++){fast+=(w*w*(to-s)-2*WANE*w*fast)/FPS/8;s+=fast/FPS/8}
    keep(s,k)
  }
  const still=calm(seenAt.map(f=>f.x),1.5),up=calm(seenAt.map(f=>f.up),1.5),frames=still.map((x,f)=>puffed(x,up[f]))
  return {frames,rest,over:[0,last].map(f=>{place(f);return low.slice()})}
}
/** 几趟接起来：每一趟的头尾都和前后那种睡姿一模一样，人走开以后正好是没人枕的样子，怎么接都不跳。 */
export function join(done){
  const {rest}=done.enter,ends={back:done.enter.frames.at(-1).slice()}
  for(const name of turns)ends[passes[name].to]??=done[name].frames.at(-1).slice()
  // 同一种睡姿，每一趟躺下来头都差一点点，几趟的头都要压得下去。
  for(const name of ['enter',...turns,'leave']){
    const {from,to}=passes[name]??{from:name==='leave'&&'back',to:name==='enter'&&'back'}
    ;[from,to].forEach((pose,k)=>{if(pose)flatten(ends[pose],done[name].over[k])})
  }
  const mend=(name,head,tail,[a,b],[c,d])=>{
    const {frames}=done[name],first=frames[0].map((x,i)=>head[i]-x),final=frames.at(-1).map((x,i)=>tail[i]-x)
    frames.forEach((x,k)=>{const t=k/FPS,p=1-smooth(t,a,b),q=smooth(t,c,d);if(p||q)for(let i=0;i<x.length;i++)x[i]+=p*first[i]+q*final[i]})
  }
  for(const name of turns){const {from,to,long}=passes[name];mend(name,ends[from],ends[to],[0,1.2],[long-.6,long+SETTLE])}
  const {leave:[up,gone],enter:[land,lain]}=spans
  mend('enter',done.enter.frames[0],ends.back,[0,.1],[lain-land-.8,lain-land])
  mend('leave',ends.back,rest,[0,.6],[gone-up-1.5,gone-up])
}
