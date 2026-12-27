// 把盖被子、起身、翻身这一路上她身子的上表面量成高度图，给布料模拟当障碍。要先还原私有素材，见 docs/ASSETS.md。
import {glb,T} from '../../../model-test.mjs'
import {SUNK,bed} from './scene.mjs'
const {layout}=await import('../../../../layout.mjs')
const {floorY,planWalk}=await import('../../../../navigation.mjs')
const {createMotion}=await import('../../../index.mjs')
const {createSocial}=await import('../../../../../../apps/widget/room3d/social.mjs')
const {passes,firstTime,SETTLE}=await import('../../../life/asleep.mjs')
const {bedVisit,bedView}=await import('../../../life/bed.mjs')
const {whole}=await import('../../../life/rest.mjs')
const RATE=30,step=.01,x0=1.30,z0=-.24,nx=134,nz=124
// 在被子底下的：身子、腿、袜脚、左臂、衣裙。头发、头和右臂在外面。躺着看平板时两只手都在外面。
const under=/^(02|05|06|08|10|12|19|20|24|25|26|31|32|33|34)__|^围裙_|袜脚|^腰带_/,left=/^(19|31)__/,right=/^(21|30)__/
async function actor({tablet=false,at=0}={}){
  const phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
  const {scene:suite}=await glb(new URL('../../../../studio/models/bed.glb',import.meta.url))
  suite.updateMatrixWorld(true)
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),spot=layout.spots.bed
  const she=createMotion({model,scene:new T.Scene(),layout:{...layout,start:spot},floorY,planWalk,parts:{bed:suite},painting:false,
    social:(rig,pack)=>createSocial({rig,phone:phone.clone(),pack})})
  const things={tablet:tablet?'hand':'desk',phone:'pocket'},job={site:'device',activity:'view',command:{activity:'view',id:1}}
  const gesture={name:'bed',at,hold:true,...(tablet?{variant:'tablet',job}:{variant:'read'})}
  let time=0,state=she.update({time,things})
  she.root.updateMatrixWorld(true)
  const skins=[],arms={L:[],R:[]}
  she.root.traverse(o=>{
    if(!o.isSkinnedMesh)return
    if(left.test(o.name)){if(!tablet)arms.L.push(o)}
    else if(under.test(o.name))skins.push(o)
    if(right.test(o.name))arms.R.push(o)
  })
  const [hips,...wrists]=['Hips','HandL','HandR'].map(name=>she.root.getObjectByName(name)),place=b=>b.getWorldPosition(new T.Vector3()).toArray()
  return {skins,arms,get time(){return time},get cover(){return state.cover},
    // 两只手腕各在哪，胯横着在哪、往屋里侧过去多少弧度。
    get wrists(){return wrists.map(place)},
    get lean(){const {x,y}=new T.Vector3(1,0,0).applyQuaternion(she.root.quaternion);return [place(hips)[0],Math.atan2(y,x)]},
    to(t,leave=Infinity){
      // 睡着以后很久才翻身，中间不用一帧一帧等。
      if(t-time>30)time=t-3
      while(time<t-1e-6){
        time+=1/60
        const going=time>=leave
        if(going)gesture.until??=time
        state=she.update({time,things,style:'daily',target:going?{x:0,z:.2}:spot,gesture:time<at||going&&!state.busy?null:gesture})
      }
      she.root.updateMatrixWorld(true)
    }}
}
const v=new T.Vector3()
function heights(skins){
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
  return map
}
// 胳膊肘尖得很，翻身时又一直在动，要多撑开一格，布才搭得住。
function elbows(skins){
  const map=heights(skins),wide=map.slice()
  for(let j=1;j<nz-1;j++)for(let i=1;i<nx-1;i++){
    const k=j*nx+i
    wide[k]=Math.max(map[k],map[k-1],map[k+1],map[k-nx],map[k+nx])
  }
  return smoothed(wide,0)
}
// 身子连左臂。右臂时常在外面，另外量。inside 是左手伸进被子底下几成。
function survey({skins,arms},inside=1){
  const map=smoothed(heights(skins)),arm=elbows(arms.L)
  return map.map((y,k)=>Math.max(y,arm[k]-SUNK*(1-inside)))
}
function smoothed(map,floor=.30){
  // 先往四周撑开一格再抹平，坡度才算得稳，脚尖这样的小尖也不会被抹掉。
  // 身子外面都算在床垫以下。床沿外面没有床垫，算到地上，不然垂在床边的被子会被当成压在身子里，一开始就给顶上来。
  // 脚尖那里多留八毫米：存的时候会压掉一点细节，尖的地方先露馅。
  let smooth=map.map((y,k)=>{
    const i=k%nx,j=(k-i)/nx
    return (z0+j*step>.46&&y>.38?.008:0)+Math.max(x0+i*step<bed.edge?0:floor,y,i?map[k-1]:0,i<nx-1?map[k+1]:0,j?map[k-nx]:0,j<nz-1?map[k+nx]:0)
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
// 从哪一刻上床，最早会翻这一趟。
function soonest(which){
  let best=0
  for(let at=0;at<4;at+=1/60)if(at+firstTime(which,at)<best+firstTime(which,best))best=at
  return best
}
/**
 * which：enter 躺下盖被子，leave 起身，view 躺着看平板，其余是 asleep.mjs 里的四趟翻身。
 * clocks 是每一帧对应躺下动作里的第几秒，翻身时是翻了几秒，从小到大。翻身还另外量了右臂、手腕和身子侧过去多少。
 */
export async function survey30(which){
  const roll=passes[which],at=roll?soonest(which):0,she=await actor({tablet:which==='view',at}),frames=[],clocks=[],extra={arm:[],wrists:[],lean:[]}
  // 躺好以后动作的钟就停了，手还在动，接着往下数。
  const visit=which==='view'?bedView:bedVisit
  // 左手刚去捏被头的时候，叠着的那一摞还没掀开，手不去顶它。
  const lifted=clock=>T.MathUtils.smoothstep(clock,5.9,6.3)
  const take=()=>{const {clock,t}=she.cover;frames.push(survey(she,roll?1:lifted(clock)));clocks.push(roll?t:clock+Math.max(0,she.time-whole(visit)));return clocks.at(-1)}
  if(roll){
    const start=at+whole(bedVisit)+firstTime(which,at)
    she.to(at+whole(bedVisit)+1)
    she.to(start+1/60)
    do{
      take()
      extra.arm.push(elbows(she.arms.R));extra.wrists.push(she.wrists);extra.lean.push(she.lean)
      she.to(she.time+1/RATE)
    }while(clocks.at(-1)<roll.long+.2)
    return {step,x0,z0,nx,nz,frames,clocks,...extra,seconds:roll.long+SETTLE}
  }
  // 连脱鞋的那一段，动作里的第 4.6 秒大约在上床以后的第 6.6 秒。
  she.to(6.5)
  if(which==='enter'||which==='view'){do she.to(she.time+1/RATE);while(take()<visit.enter+(which==='view'?1.2:4.3))}
  if(which==='leave'){
    // 推被子比躺下时早一点。
    const go=whole(bedVisit)+.93
    she.to(go+bedVisit.leave,go)
    do{she.to(she.time+1/RATE,go);const {clock}=she.cover;frames.push(survey(she,lifted(clock-.48)));clocks.push(clock)}while(clocks.at(-1)>4.7)
    frames.reverse();clocks.reverse()
  }
  return {step,x0,z0,nx,nz,frames,clocks}
}
