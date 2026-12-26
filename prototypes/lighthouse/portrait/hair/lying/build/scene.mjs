// 把她上床、躺下、翻身、起来的动作走一遍，记下算头发要用的：头、脖子、手在哪，身子和床挡在哪，平时那套弹簧骨把头发摆成什么样。
// 要先还原私有素材，见 docs/ASSETS.md。
import {T,glb} from '../../../../motion/model-test.mjs'
import {fps,reels} from '../reels.mjs'
import {layout} from '../../../../layout.mjs'
import {floorY,planWalk} from '../../../../navigation.mjs'
const {createMotion}=await import('../../../../motion/index.mjs')
const {parts:body}=await import('../../obstacles.mjs')
const {dressBed}=await import('../../../../motion/studio/linens.mjs')
const {bedVisit}=await import('../../../../motion/life/bed.mjs')
const {whole}=await import('../../../../motion/life/rest.mjs')
const {SETTLE,firstTime,passes,turns}=await import('../../../../motion/life/asleep.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {max,min,abs,ceil,floor}=Math
// 从几秒开始叫她上床。
const AT=.5,RATE=60
const load=async name=>(await glb(new URL(`../../../../studio/models/${name}.glb`,import.meta.url))).scene
/** 整头长发的网格，站着时的样子。 */
export const hair=(await load('hair')).getObjectByName('长发').geometry
// 床面高低图：第一格的中心在 (x,z)，往后每格 step 米，没有布的地方是 -2。
const plot={x:1.30,z:-1.00,step:.01,columns:146,rows:181},cells=plot.columns*plot.rows
const v=new T.Vector3()
function heights(meshes){
  const {x:x0,z:z0,step,columns,rows}=plot,high=new Float32Array(cells).fill(-2)
  for(const mesh of meshes){
    const {index,attributes:{position:{count}}}=mesh.geometry,q=new Float32Array(3*count)
    for(let i=0;i<count;i++)mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).toArray(q,3*i)
    for(let t=0;t<(index?.count??count);t+=3){
      const [a,b,c]=[0,1,2].map(k=>3*(index?index.getX(t+k):t+k)),ax=q[a],az=q[a+2],bx=q[b]-ax,bz=q[b+2]-az,cx=q[c]-ax,cz=q[c+2]-az,area=bx*cz-cx*bz
      if(abs(area)<1e-11)continue
      const range=(o,from,n)=>[max(0,ceil((min(q[a+o],q[b+o],q[c+o])-from)/step)),min(n-1,floor((max(q[a+o],q[b+o],q[c+o])-from)/step))]
      const [i0,i1]=range(0,x0,columns),[j0,j1]=range(2,z0,rows)
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=x0+i*step-ax,z=z0+j*step-az,u=(x*cz-cx*z)/area,w=(bx*z-x*bz)/area
        if(u<-.001||w<-.001||u+w>1.001)continue
        const y=q[a+1]+u*(q[b+1]-q[a+1])+w*(q[c+1]-q[a+1]),k=j*columns+i
        if(y>high[k])high[k]=y
      }
    }
  }
  return high
}
const lerp=(a,b,f)=>a.map((x,i)=>Array.isArray(x)?lerp(x,b[i],f):x+(b[i]-x)*f)
/**
 * which 是哪一趟，from、to 是从第几秒记到第几秒：上床的两趟（enter、view）从走过来算起，leave 从醒神算起，翻身的从开始翻算起。
 * loose 是从第几秒到第几秒连弹簧骨把整头头发摆成什么样也记下来，用 fit 量成一格一格的样子。
 * 返回的每个函数都是问第几秒在哪：head 是头的矩阵，nape 是脖子，hands 是两只手上的几处，body 是身子各段的两头，bed 是床面（连枕头）有多高，
 * fold 是没人盖的时候叠在床尾的被子：front 是朝着她的那一面在哪，top 是有多高。
 */
export async function record(which,from,to,loose,fit){
  const parts={neck:await load('neck'),hair:await load('hair')},bed=await load('bed'),phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
  bed.updateMatrixWorld(true)
  const dress=dressBed({parts:{bed},layout,register(){}}),tablet=which==='view'
  const actor=createMotion({model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts,scene:new T.Scene(),layout:{...layout,start:layout.spots.bed},planWalk,floorY,
    social:(rig,pack)=>createSocial({rig,phone:phone.clone(),pack})})
  const things={tablet:tablet?'hand':'desk',phone:'pocket'},call={name:'bed',at:AT,hold:true,...(tablet?{variant:'tablet',job:{site:'device',activity:'view',command:{activity:'view',id:1}}}:{})}
  const node=name=>actor.root.getObjectByName(name),long=node('长发'),{bones,boneInverses}=long.skeleton
  const flesh=node('03__中分与左鬓角').skeleton,limbs=body.map(([name,a,b])=>{
    const bone=node(name),inverse=flesh.boneInverses[flesh.bones.indexOf(bone)],local=p=>new T.Vector3(...p).applyMatrix4(inverse)
    return {bone,ends:[a,b??a].map(local)}
  })
  const cloth=pattern=>{const all=[];bed.traverse(o=>{if(o.isMesh&&pattern.test(o.name))all.push(o)});return all}
  dress({pose:null});bed.updateMatrixWorld(true)
  const linens=cloth(/^bed_(FittedSheet|Pillow|Case|StripedCase)/),folded=heights(cloth(/^bed_Fold/)),front=folded.findIndex(y=>y>-1)
  let time=0,state,until=Infinity
  const step=()=>{
    time+=1/RATE
    const gesture=time<AT||time>until&&!state.busy?null:{...call,...(time>=until?{until}:{})}
    state=actor.update({time,things,target:layout.spots.bed,gesture})
  }
  const lain=AT+whole(bedVisit),go=turns.includes(which)?lain+firstTime(which,AT):null
  // 上床从坐下起、起床从头到尾，头发都由算好的格子摆着，弹簧骨不用躲床。这里只要它知道这件事，格子是什么样不管。
  const since=which==='leave'?0:loose?.[0]
  if(loose)reels[which]=[0,ceil((to-since)*fps),since]
  if(go!==null)while(time<lain+1)step()
  if(go-1.2>time)time=go-1.2
  if(which==='leave')until=lain+2
  const zero=which==='leave'?until:go??AT
  while(time<zero+from-2/RATE)step()
  let opened
  const place=b=>b.getWorldPosition(new T.Vector3()).toArray(),M=new T.Matrix4(),frames=[],maps=[],shapes=[],n=long.geometry.attributes.position.count,mesh=new Float32Array(3*n)
  while(time<zero+to){
    step()
    dress({pose:state});bed.updateMatrixWorld(true);actor.root.updateMatrixWorld(true)
    const head=M.multiplyMatrices(bones[0].matrixWorld,boneInverses[0]).toArray(),t=time-zero
    frames.push({t,head,nape:place(node('Nape')),
      hands:['L','R'].map(s=>['Forearm','Hand','Middle01','Middle03'].map(k=>place(node(k+s)))),
      body:limbs.map(({bone,ends})=>ends.map(p=>p.clone().applyMatrix4(bone.matrixWorld).toArray()))})
    if(frames.length%2)maps.push(heights(linens))
    if(!loose||frames.length%2===0||t<loose[0]-.1||t>loose[1]+.1)continue
    opened??=t
    long.skeleton.update()
    for(let i=0;i<n;i++)T.SkinnedMesh.prototype.getVertexPosition.call(long,i,v).applyMatrix4(long.matrixWorld).toArray(mesh,3*i)
    shapes.push(fit(mesh,head))
  }
  const first=frames[0].t,at=t=>{const x=max(0,min(frames.length-1.001,(t-first)*RATE)),i=floor(x);return [i,x-i]}
  const between=key=>t=>{const [i,f]=at(t);return lerp(frames[i][key],frames[i+1][key],f)}
  const over=high=>(x,z)=>{
    const {x:x0,z:z0,step,columns,rows}=plot,u=max(0,min(columns-1.001,(x-x0)/step)),w=max(0,min(rows-1.001,(z-z0)/step)),p=u|0,q=w|0,c=u-p,e=w-q,k=q*columns+p
    return (high[k]*(1-c)+high[k+1]*c)*(1-e)+(high[k+columns]*(1-c)+high[k+columns+1]*c)*e
  }
  return {head:between('head'),nape:between('nape'),hands:between('hands'),body:between('body'),
    /** 弹簧骨摆成的样子，照头的坐标：每个结点在哪，接着是往外一格往哪走。 */
    loose(t){const x=max(0,min(shapes.length-1.001,(t-opened)*RATE/2)),i=floor(x);return shapes[i].map((v,k)=>v+(shapes[i+1][k]-v)*(x-i))},
    bed(t){const [i,f]=at(t);return over(maps[min(maps.length-1,floor((i+f)/2))])},
    fold:{front:plot.z+floor(front/plot.columns)*plot.step,top:over(folded)}}
}
export {SETTLE,passes,turns}
