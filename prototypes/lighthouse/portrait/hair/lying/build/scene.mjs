// 把她上床、躺下、翻身、起来的动作走一遍，记下算头发要用的：头、脖子、手在哪，身子和床挡在哪，平时那套弹簧骨把头发摆成什么样。
// 要先还原私有素材，见 docs/ASSETS.md。
import {fps,reels} from '../reels.mjs'
import {SETTLE,T,across,heights,load,passes,stage,turns} from '../../../../motion/studio/pillow/build/stage.mjs'
const {parts:body}=await import('../../obstacles.mjs')
const {tuck}=await import('@desk/desktop3d/ears.mjs')
const {max,min,ceil,floor}=Math
const RATE=60
const grown=(await load('hair')).getObjectByName('长发')
/** 整头长发的网格，站着时的样子。耳朵旁边的收到耳朵后面去，和屋里的一样，不然格子会把收过的那几绺再往后挪一遍。 */
export const hair=grown.geometry
/** 头这根骨头在哪，屋里的头绕着它缩小。 */
export const hinge=new T.Vector3().setFromMatrixPosition(grown.skeleton.boneInverses[0].clone().invert()).toArray()
tuck(hair)
// 床面高低图量哪一片。
const plot={x:1.30,z:-1.00,step:.01,columns:146,rows:181}
const v=new T.Vector3()
const lerp=(a,b,f)=>a.map((x,i)=>Array.isArray(x)?lerp(x,b[i],f):x+(b[i]-x)*f)
/**
 * which 是哪一趟，from、to 是从第几秒记到第几秒：上床的两趟（enter、view）从走过来算起，leave 从醒神算起，翻身的从开始翻算起。
 * loose 是从第几秒到第几秒连弹簧骨把整头头发摆成什么样也记下来，用 fit 量成一格一格的样子。
 * 返回的每个函数都是问第几秒在哪：head 是头的矩阵，nape 是脖子，hands 是两只手上的几处，body 是身子各段的两头，bed 是床面（连枕头）有多高，
 * fold 是没人盖的时候叠在床尾的被子：front 是朝着她的那一面在哪，top 是有多高。
 */
export async function record(which,from,to,loose,fit){
  const scene=await stage(which),{actor}=scene
  const node=name=>actor.root.getObjectByName(name),long=node('长发'),{bones,boneInverses}=long.skeleton
  const flesh=node('03__中分与左鬓角').skeleton,limbs=body.map(([name,a,b])=>{
    const bone=node(name),inverse=flesh.boneInverses[flesh.bones.indexOf(bone)],local=p=>new T.Vector3(...p).applyMatrix4(inverse)
    return {bone,ends:[a,b??a].map(local)}
  })
  const linens=scene.cloth(/^bed_(FittedSheet|Pillow|Case|StripedCase)/),folded=heights(scene.cloth(/^bed_Fold/),plot),front=folded.findIndex(y=>y>-1)
  // 上床从坐下起、起床从头到尾，头发都由算好的格子摆着，弹簧骨不用躲床。这里只要它知道这件事，格子是什么样不管。
  const since=which==='leave'?0:loose?.[0]
  if(loose)reels[which]=[0,ceil((to-since)*fps),since]
  scene.to(from-2/RATE)
  let opened
  const place=b=>b.getWorldPosition(new T.Vector3()).toArray(),M=new T.Matrix4(),frames=[],maps=[],shapes=[],n=long.geometry.attributes.position.count,mesh=new Float32Array(3*n)
  while(scene.time<to){
    scene.step();scene.look()
    const head=M.multiplyMatrices(bones[0].matrixWorld,boneInverses[0]).toArray(),t=scene.time
    frames.push({t,head,nape:place(node('Nape')),
      hands:['L','R'].map(s=>['Forearm','Hand','Middle01','Middle03'].map(k=>place(node(k+s)))),
      body:limbs.map(({bone,ends})=>ends.map(p=>p.clone().applyMatrix4(bone.matrixWorld).toArray()))})
    if(frames.length%2)maps.push(heights(linens,plot))
    if(!loose||frames.length%2===0||t<loose[0]-.1||t>loose[1]+.1)continue
    opened??=t
    long.skeleton.update()
    for(let i=0;i<n;i++)T.SkinnedMesh.prototype.getVertexPosition.call(long,i,v).applyMatrix4(long.matrixWorld).toArray(mesh,3*i)
    shapes.push(fit(mesh,head))
  }
  const first=frames[0].t,at=t=>{const x=max(0,min(frames.length-1.001,(t-first)*RATE)),i=floor(x);return [i,x-i]}
  const between=key=>t=>{const [i,f]=at(t);return lerp(frames[i][key],frames[i+1][key],f)}
  const over=high=>(x,z)=>across(high,plot,x,z)
  return {head:between('head'),nape:between('nape'),hands:between('hands'),body:between('body'),
    /** 弹簧骨摆成的样子，照头的坐标：每个结点在哪，接着是往外一格往哪走。 */
    loose(t){const x=max(0,min(shapes.length-1.001,(t-opened)*RATE/2)),i=floor(x);return shapes[i].map((v,k)=>v+(shapes[i+1][k]-v)*(x-i))},
    bed(t){const [i,f]=at(t);return over(maps[min(maps.length-1,floor((i+f)/2))])},
    fold:{front:plot.z+floor(front/plot.columns)*plot.step,top:over(folded)}}
}
export {SETTLE,passes,turns}
