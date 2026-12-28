// 把她上床、躺下、翻身、起来的动作从头走一遍，要看哪一刻就停在哪一刻。算枕头、算头发都从这里看她和床。
// 要先还原私有素材，见 docs/ASSETS.md。
import {T,glb} from '../../../model-test.mjs'
import {layout} from '../../../../layout.mjs'
import {floorY,planWalk} from '../../../../navigation.mjs'
const {createMotion}=await import('../../../index.mjs')
const {dressBed}=await import('../../linens.mjs')
const {bedVisit}=await import('../../../life/bed.mjs')
const {whole}=await import('../../../life/rest.mjs')
const {SETTLE,firstTime,passes,turns}=await import('../../../life/asleep.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const {max,min,abs,ceil,floor,round}=Math
// 从几秒开始叫她上床。
const AT=.5,RATE=60
export const load=async name=>(await glb(new URL(`../../../../studio/models/${name}.glb`,import.meta.url))).scene
/**
 * which 是哪一趟：上床的两趟（enter、view）从走过来算起，leave 从醒神算起，翻身的从开始翻算起。
 * to 走到第几秒，一步是六十分之一秒；look 把床也照这一刻铺好；leave 是这一刻就叫她起来。
 */
export async function stage(which){
  const parts={neck:await load('neck'),hair:await load('hair')},bed=await load('bed'),phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
  bed.updateMatrixWorld(true)
  const dress=dressBed({parts:{bed},layout,register(){}}),tablet=which==='view'
  const actor=createMotion({model:await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts,scene:new T.Scene(),layout:{...layout,start:layout.spots.bed},planWalk,floorY,
    social:(rig,pack)=>createSocial({rig,phone:phone.clone(),pack})})
  const things={tablet:tablet?'hand':'desk',phone:'pocket'},call={name:'bed',at:AT,hold:true,...(tablet?{variant:'tablet',job:{site:'device',activity:'view',command:{activity:'view',id:1}}}:{})}
  dress({pose:null});bed.updateMatrixWorld(true)
  let time=0,state,until=Infinity
  const step=()=>{
    time+=1/RATE
    const gesture=time<AT||time>until&&!state.busy?null:{...call,...(time>=until?{until}:{})}
    state=actor.update({time,things,target:layout.spots.bed,gesture})
  }
  const lain=AT+whole(bedVisit),go=turns.includes(which)?lain+firstTime(which,AT):null
  if(go!==null)while(time<lain+1)step()
  if(go-1.2>time)time=go-1.2
  if(which==='leave')until=lain+2
  const zero=which==='leave'?until:go??AT
  return {actor,bed,step,get time(){return time-zero},get state(){return state},
    to(t){while(time<zero+t-1e-6)step()},
    leave(){until=time},
    look(){dress({pose:state});bed.updateMatrixWorld(true);actor.root.updateMatrixWorld(true)},
    // 床上名字对得上的几块布，和她身上的几块。
    cloth(pattern){const all=[];bed.traverse(o=>{if(o.isMesh&&pattern.test(o.name))all.push(o)});return all},
    skins(pattern){const all=[];actor.root.traverse(o=>{if(o.isSkinnedMesh&&pattern.test(o.name))all.push(o)});return all}}
}
const v=new T.Vector3()
const here=(mesh,i)=>mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
/**
 * 从上往下看几块网格，每一格最上面在哪；below 时从下往上看，每一格最下面在哪。没有东西的地方是 none。
 * 第一格的中心在 (x,z)，往后每格 step 米。place 给出每个点在屋里哪儿，不给就是它此刻的样子。keep 说哪些点要算，三个角都要算的面才算。
 * 薄薄竖着的一片（花边、发梢）从上往下看可能一格都占不到，thin 时连三个角落在哪一格也记上。
 */
export function heights(meshes,{x:x0,z:z0,step,columns,rows},{below=false,none=below?9:-2,place=here,keep,thin}={}){
  const out=new Float32Array(columns*rows).fill(none),mark=(k,y)=>{if(below?y<out[k]:y>out[k])out[k]=y}
  for(const mesh of meshes){
    const {index,attributes:{position}}=mesh.geometry,q=new Float32Array(3*position.count)
    mesh.skeleton?.update()
    for(let i=0;i<position.count;i++)place(mesh,i).toArray(q,3*i)
    for(let t=0;t<(index?.count??position.count);t+=3){
      const corner=[0,1,2].map(k=>index?index.getX(t+k):t+k)
      if(keep&&!corner.every(i=>keep(position,i)))continue
      if(thin)for(const i of corner){const a=round((q[3*i]-x0)/step),b=round((q[3*i+2]-z0)/step);if(a>=0&&b>=0&&a<columns&&b<rows)mark(b*columns+a,q[3*i+1])}
      const [a,b,c]=corner.map(i=>3*i),ax=q[a],az=q[a+2],bx=q[b]-ax,bz=q[b+2]-az,cx=q[c]-ax,cz=q[c+2]-az,area=bx*cz-cx*bz
      if(abs(area)<1e-11)continue
      const range=(o,from,n)=>[max(0,ceil((min(q[a+o],q[b+o],q[c+o])-from)/step)),min(n-1,floor((max(q[a+o],q[b+o],q[c+o])-from)/step))]
      const [i0,i1]=range(0,x0,columns),[j0,j1]=range(2,z0,rows)
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=x0+i*step-ax,z=z0+j*step-az,u=(x*cz-cx*z)/area,w=(bx*z-x*bz)/area
        if(u<-.001||w<-.001||u+w>1.001)continue
        mark(j*columns+i,q[a+1]+u*(q[b+1]-q[a+1])+w*(q[c+1]-q[a+1]))
      }
    }
  }
  return out
}
/** 一张高低图在 (x,z) 处多高，格子中间照四角取。 */
export function across(map,{x:x0,z:z0,step,columns,rows},x,z){
  const u=max(0,min(columns-1.001,(x-x0)/step)),w=max(0,min(rows-1.001,(z-z0)/step)),p=u|0,q=w|0,c=u-p,e=w-q,k=q*columns+p
  return (map[k]*(1-c)+map[k+1]*c)*(1-e)+(map[k+columns]*(1-c)+map[k+columns+1]*c)*e
}
export {SETTLE,T,passes,turns}
