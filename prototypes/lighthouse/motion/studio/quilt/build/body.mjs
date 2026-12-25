// 把盖被子这一路上她身子的上表面量成高度图，给布料模拟当障碍。要先还原私有素材，见 docs/ASSETS.md。
import {glb,T} from '../../../model-test.mjs'
const {layout}=await import('../../../../layout.mjs')
const {floorY,planWalk}=await import('../../../../navigation.mjs')
const {createMotion}=await import('../../../index.mjs')
const {createSocial}=await import('../../../../../../apps/widget/room3d/social.mjs')
const RATE=30,step=.01,x0=1.30,z0=-.42,nx=134,nz=124
// 在被子底下的：身子、腿、袜脚、左臂、衣裙。头发、头和右臂在外面。躺着看平板时两只手都在外面。
const under=/^(02|05|06|08|10|12|19|20|24|25|26|31|32|33|34)__|^围裙_|袜脚|^腰带_/,left=/^(19|31)__/
async function actor(tablet){
  const phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
  const {scene:bed}=await glb(new URL('../../../../studio/models/bed.glb',import.meta.url))
  bed.updateMatrixWorld(true)
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),spot=layout.spots.bed
  const she=createMotion({model,scene:new T.Scene(),layout:{...layout,start:spot},floorY,planWalk,parts:{bed},painting:false,
    social:(rig,pack)=>createSocial({rig,phone:phone.clone(),pack})})
  const things={tablet:tablet?'hand':'desk',phone:'pocket'},job={site:'device',activity:'view',command:{activity:'view',id:1}}
  const gesture={name:'bed',at:0,hold:true,...(tablet?{variant:'tablet',job}:{variant:'read'})}
  let time=0,state=she.update({time,things})
  she.root.updateMatrixWorld(true)
  const skins=[]
  she.root.traverse(o=>{if(o.isSkinnedMesh&&under.test(o.name)&&!(tablet&&left.test(o.name)))skins.push(o)})
  return {skins,get time(){return time},get cover(){return state.cover},
    to(t,leave=Infinity){
      while(time<t-1e-6){
        time+=1/60
        const going=time>=leave
        if(going)gesture.until??=time
        state=she.update({time,things,style:'daily',target:going?{x:0,z:.2}:spot,gesture:going&&!state.busy?null:gesture})
      }
      she.root.updateMatrixWorld(true)
    }}
}
const v=new T.Vector3()
function survey(skins){
  const map=new Float32Array(nx*nz)
  for(const mesh of skins){
    mesh.skeleton.update()
    const {index,attributes:{position:{count}}}=mesh.geometry,q=new Float32Array(3*count)
    for(let i=0;i<count;i++)mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).toArray(q,3*i)
    for(let t=0;t<(index?.count??count);t+=3){
      const [a,b,c]=[0,1,2].map(k=>3*(index?index.getX(t+k):t+k)),ax=q[a],az=q[a+2]
      const bx=q[b]-ax,bz=q[b+2]-az,cx=q[c]-ax,cz=q[c+2]-az,area=bx*cz-cx*bz
      if(Math.abs(area)<1e-11)continue
      const range=(o,from,n)=>{const g=[q[a+o],q[b+o],q[c+o]];return [Math.max(0,Math.ceil((Math.min(...g)-from)/step)),Math.min(n-1,Math.floor((Math.max(...g)-from)/step))]}
      const [i0,i1]=range(0,x0,nx),[j0,j1]=range(2,z0,nz)
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=x0+i*step-ax,z=z0+j*step-az,s=(x*cz-cx*z)/area,w=(bx*z-x*bz)/area
        if(s<-.001||w<-.001||s+w>1.001)continue
        const y=q[a+1]+s*(q[b+1]-q[a+1])+w*(q[c+1]-q[a+1]),k=j*nx+i
        if(y>map[k])map[k]=y
      }
    }
  }
  // 先往四周撑开一格再抹平，坡度才算得稳，脚尖这样的小尖也不会被抹掉。身子外面都算在床垫以下。
  // 脚尖那里多留八毫米：存的时候会压掉一点细节，尖的地方先露馅。
  let smooth=map.map((y,k)=>{
    const i=k%nx,j=(k-i)/nx
    return (z0+j*step>.28&&y>.38?.008:0)+Math.max(.30,y,i?map[k-1]:0,i<nx-1?map[k+1]:0,j?map[k-nx]:0,j<nz-1?map[k+nx]:0)
  })
  for(let r=0;r<2;r++){
    const old=smooth.slice()
    for(let j=1;j<nz-1;j++)for(let i=1;i<nx-1;i++){
      const k=j*nx+i
      smooth[k]=(4*old[k]+2*(old[k-1]+old[k+1]+old[k-nx]+old[k+nx])+old[k-nx-1]+old[k-nx+1]+old[k+nx-1]+old[k+nx+1])/16
    }
  }
  return smooth
}
/**
 * which：enter 躺下盖被子，leave 起身，turn 睡着以后侧过身，view 躺着看平板。
 * clocks 是每一帧对应躺下动作里的第几秒，从小到大。
 */
export async function survey30(which){
  const she=await actor(which==='view'),frames=[],clocks=[]
  const take=()=>{frames.push(survey(she.skins));clocks.push(she.cover.clock);return she.cover}
  // 连脱鞋的那一段，动作里的第 4.6 秒大约在上床以后的第 6.6 秒。
  she.to(6.5)
  if(which==='enter'||which==='view'){do she.to(she.time+1/RATE);while(take().clock<8.33-1e-6)}
  if(which==='leave'){
    const go=11.2
    she.to(go+1.4,go)
    do she.to(she.time+1/RATE,go);while(take().clock>4.7)
    frames.reverse();clocks.reverse()
  }
  if(which==='turn'){she.to(13.9);while(she.cover.side<.98){she.to(she.time+1/RATE);take()}}
  return {step,x0,z0,nx,nz,frames,clocks}
}
