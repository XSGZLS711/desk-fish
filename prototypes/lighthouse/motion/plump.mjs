// 飘窗的垫子和搭毯，画凳上的圆垫。平时鼓着，她一坐，照 springy.mjs 的网塌下去，紧挨着身子的一圈再照 support.mjs 的公式凹进去。
// 十几万个顶点不一个一个问身子在哪：先在网上算好每处矮多少、坡朝哪边、暗多少，每个顶点照四个角插值，布的朝向也从坡度直接转过来。
import * as T from 'three'
import {dimmed,pads,presser,settled} from './support.mjs'
import {layout} from '../layout.mjs'
import {PUFF,plots,round,springs} from './springy.mjs'
const {PI,max,min,abs,floor,hypot,sqrt,sin,cos}=Math
const smooth=(x,a,b)=>{const u=min(1,max(0,(x-a)/(b-a)));return u*u*(3-2*u)}
const INNER=1.62,{stool}=layout
// deck 是垫子底下的木板多高，top 是没人时最高到哪。压下去以后侧面往外鼓：这一处矮了多少鼓出来 belly 成，整张平均矮了多少再鼓出来 squeeze 成。
// out 是往哪边鼓，中间那个数是鼓得动几成。
const beds={
  window:{deck:.133,top:.24,belly:.5,squeeze:0,out(x,z){const r=hypot(x,z);return [-x/r,1-smooth(r,INNER+.02,INNER+.09),-z/r]}},
  desk:{deck:.174,top:.25,belly:.3,squeeze:round.squeeze,out(x,z){const a=x-stool.x,b=z-stool.z,r=max(1e-6,hypot(a,b));return [a/r,smooth(r,.10,.165),b/r]}},
}
// 飘窗的布面原来从多高起、到多高止往上鼓，照原来的起伏放大几成：高的地方更高，扣眼和缝显得更深。
const LOW=.158,HIGH=.2015,MORE=PUFF/(HIGH-LOW)
const raised=y=>y+MORE*min(HIGH-LOW,max(0,y-LOW))
/** 把飘窗上没人坐时的垫子做鼓。不会动的几块也要。 */
export function puff(root){
  const p=new T.Vector3(),n=new T.Vector3()
  root.updateWorldMatrix(true,true)
  root.traverse(o=>{
    if(!o.isMesh)return
    const {position,normal}=o.geometry.attributes,back=o.matrixWorld.clone().invert()
    for(let i=0;i<position.count;i++){
      const {x,y,z}=p.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld)
      if(y<=LOW)continue
      position.setXYZ(i,...p.setY(raised(y)).applyMatrix4(back))
      if(y>=HIGH)continue
      n.fromBufferAttribute(normal,i).transformDirection(o.matrixWorld);n.y/=1+MORE
      normal.setXYZ(i,...n.normalize().transformDirection(back))
    }
  })
  return root
}
/** 画凳原来的垫子是薄薄一片，撑成鼓鼓的圆垫。cushion 是一圈一圈车出来的面，从底边到正中；trims 是缝在侧面的线和滚边，跟着挪到新的侧面上。 */
export function stuff(cushion,trims){
  const {r:R,waist,top,foot}=round,{position:p,uv}=cushion.geometry.attributes,AROUND=64,rings=floor(p.count/AROUND)
  // 从正中走到腰，再收到底边，一路多长。原来的每一圈照走过的路分匀。
  const path=[[0,top,0]]
  for(let i=1;i<=400;i++){
    const a=PI/2*(1-i/340),[r,y]=a>0?[R*cos(a)**(1/1.3),waist+(top-waist)*sin(a)**1.18]:[foot.r+(R-foot.r)*cos(PI/2*(i-340)/60),waist-(waist-foot.y)*sin(PI/2*(i-340)/60)]
    const [r0,y0,far]=path[i-1];path.push([r,y,far+hypot(r-r0,y-y0)])
  }
  const long=path[400][2]
  for(let k=0,i=0;k<rings;k++){
    const want=long*(1-k/rings),n=path.findIndex(([,,far])=>far>=want-1e-9),[r1,y1,far1]=path[n],[r0,y0,far0]=path[n-1],f=(want-far0)/(far1-far0),r=r0+(r1-r0)*f,y=y0+(y1-y0)*f
    for(let j=0;j<AROUND;j++,i++){
      const x=p.getX(i),z=p.getZ(i),size=hypot(x,z)
      p.setXYZ(i,x/size*r,y,z/size*r)
      // 布纹照走过的路铺，侧面上才不会拉长。
      uv.setXY(i,.5+3.73*want*x/size,.5+3.73*want*z/size)
    }
  }
  p.setXYZ(p.count-1,0,top,0);uv.setXY(p.count-1,.5,.5)
  cushion.geometry.computeVertexNormals()
  for(const o of trims){
    const q=o.geometry.attributes.position,v=new T.Vector3(),back=new T.Matrix4().copy(cushion.matrixWorld).invert().multiply(o.matrixWorld),there=back.clone().invert()
    for(let i=0;i<q.count;i++){
      const {x,y,z}=v.fromBufferAttribute(q,i).applyMatrix4(back),r=hypot(x,z),side=foot.r+(R-foot.r)*sqrt(max(0,1-((waist-min(waist,y))/(waist-foot.y))**2))
      const k=(r+side-FLAT)/r
      q.setXYZ(i,...v.set(x*k,y,z*k).applyMatrix4(there))
    }
  }
}
// 原来的侧面离凳心多远。
const FLAT=.168
// 靠垫自己也有分量，在软垫子里窝进去这么深。
const HEFT=.026
/** 原来底在 y 高的东西，垫子做鼓以后要抬多少。 */
export const buoyed=y=>raised(y)-y-HEFT
const UP=new T.Vector3(0,1,0)
/** 搁在垫子上的东西，垫子塌下去、颠起来，它跟着沉多少 sag、跟着歪多少 turn，都在它父级的坐标里。hinge 是底下挨着垫子的那一处，much 是跟着歪几成，free 是此刻有几成没被人靠住。 */
export function footing(o,much=1){
  o.updateWorldMatrix(true,true)
  // 立着的只有底下一条边挨着垫子。
  const {min:{y}}=new T.Box3().setFromObject(o),foot=new T.Box3(),p=new T.Vector3()
  o.traverse(m=>{
    if(!m.isMesh)return
    const {position}=m.geometry.attributes
    for(let i=0;i<position.count;i++)if(p.fromBufferAttribute(position,i).applyMatrix4(m.matrixWorld).y<y+.02)foot.expandByPoint(p)
  })
  const at=foot.getCenter(new T.Vector3()).setY(y),span=foot.getSize(new T.Vector3()),wide=max(.06,min(span.x,span.z)/2)
  const back=o.parent.matrixWorld.clone().invert(),up=UP.clone().transformDirection(back),lean=new T.Vector3(),turn=new T.Quaternion()
  return {hinge:at.clone().applyMatrix4(back),up,
    under(swell,free=1){
      const {sag,east,south}=swell?.lean(at.x,at.z,wide)??{sag:0,east:0,south:0}
      return {sag,turn:turn.setFromUnitVectors(up,lean.set(free*much*east,1,free*much*south).normalize().transformDirection(back))}
    }}
}
/** 让 o 跟着垫子沉、跟着歪。返回的函数每帧拿这时的垫子来调，没人坐时不给。free 是有几成没被人靠住，靠住了就扶正。 */
export function ride(o,much){
  const {hinge,up,under}=footing(o,much),from=o.position.clone().sub(hinge),attitude=o.quaternion.clone()
  return (swell,free)=>{
    const {sag,turn}=under(swell,free)
    o.quaternion.copy(turn).multiply(attitude)
    o.position.copy(from).applyQuaternion(turn).add(hinge).addScaledVector(up,-sag)
  }
}
/** groups 是 site 那里的垫子和搭毯，已经做鼓了。返回的函数每帧调一次。 */
export function plump(site,groups){
  const {x:X,z:Z,step,columns,rows,level,rest}=plots[site],size=columns*rows,{deck,top,belly:near,squeeze,out:aside}=beds[site]
  const meshes=[],resting=springs(site)
  for(const group of groups){
    group.userData.keep=true
    group.updateWorldMatrix(true,true)
    group.traverse(m=>{
      if(!m.isMesh)return
      m.castShadow=m.receiveShadow=true
      const geo=m.geometry,p=geo.attributes.position,n=geo.attributes.normal,count=p.count
      const c=geo.attributes.color??new T.BufferAttribute(new Float32Array(count*3).fill(1),3)
      if(!geo.attributes.color)geo.setAttribute('color',c)
      m.material=m.material.clone();m.material.vertexColors=true
      const turn=new T.Matrix3().setFromMatrix4(m.matrixWorld.clone().invert()).elements.slice()
      // 每个顶点：在哪一格、四个角各占几成，跟着面矮下去几成，朝外鼓多少、往哪边鼓。
      const cell=new Int32Array(count),share=new Float32Array(2*count),fall=new Float32Array(count),slim=new Float32Array(count),out=new Float32Array(3*count),facing=new Float32Array(3*count)
      const at=new T.Vector3(),box=new T.Box3()
      for(let i=0;i<count;i++){
        const {x,y,z}=at.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld)
        box.expandByPoint(at)
        const u=min(columns-1.001,max(0,(x-X)/step)),v=min(rows-1.001,max(0,(z-Z)/step))
        cell[i]=floor(v)*columns+floor(u);share[2*i]=u-floor(u);share[2*i+1]=v-floor(v)
        const thick=level+rest(x,z)-deck,f=(y-deck)/thick
        fall[i]=min(1,max(0,f));slim[i]=f>0&&f<1?1/thick:0
        out.set(aside(x,z),3*i)
        at.fromBufferAttribute(n,i).transformDirection(m.matrixWorld).toArray(facing,3*i)
      }
      geo.computeBoundingSphere();geo.boundingSphere.radius+=.12
      meshes.push({p,n,c,count,turn,cell,share,fall,slim,out,facing,box,local:p.array.slice(),normals:n.array.slice(),base:c.array.slice(),moved:false})
    })
  }
  // 网上每个点：矮多少、往两个方向的坡、暗多少。laid 是上一回铺下去的。
  const low=new Float32Array(size),east=new Float32Array(size),south=new Float32Array(size),dark=new Float32Array(size),laid=new Float32Array(2*size)
  let idle=true,seen=null
  // 垫子没动、压着的几截也没挪过这么多，就是上一回的样子。
  const same=(swell,press)=>seen&&seen.version===swell.version&&seen.press.length===press.length&&press.every((c,i)=>{for(const k in c)if(abs(c[k]-seen.press[i][k])>.0003)return false;return true})
  // 在网上走一遍，返回和上一回铺下去的差多少。
  function survey(s,{lift,crown},press){
    const pressing=presser(press,pads[site].far,top)
    let news=0
    for(let j=0,k=0;j<rows;j++)for(let i=0;i<columns;i++,k++){
      const x=X+i*step,z=Z+j*step,w=pressing.at(x,level+lift[k],z),{shadow}=pressing
      low[k]=crown[k]-lift[k]+settled(site,x,z,w,s);dark[k]=shadow
      news=max(news,abs(low[k]-laid[k]),.02*abs(shadow-laid[size+k]))
    }
    return news
  }
  function lay(swell){
    const all=squeeze&&squeeze*swell.mean()
    laid.set(low);laid.set(dark,size)
    for(let j=0,k=0;j<rows;j++)for(let i=0;i<columns;i++,k++){
      east[k]=(low[i<columns-1?k+1:k]-low[i?k-1:k])/(2*step)
      south[k]=(low[j<rows-1?k+columns:k]-low[j?k-columns:k])/(2*step)
    }
    for(const mesh of meshes){
      const {p,n,c,count,turn:e,cell,share,fall,slim,out,facing,local,base}=mesh,xyz=p.array,nor=n.array,col=c.array
      for(let i=0,j=0;i<count;i++,j+=3){
        const k=cell[i],a=share[2*i],b=share[2*i+1],w00=(1-a)*(1-b),w10=a*(1-b),w01=(1-a)*b,w11=a*b,q=k+columns
        const deep=w00*low[k]+w10*low[k+1]+w01*low[q]+w11*low[q+1]
        const dx=w00*east[k]+w10*east[k+1]+w01*east[q]+w11*east[q+1],dz=w00*south[k]+w10*south[k+1]+w01*south[q]+w11*south[q+1]
        const f=fall[i],belly=out[j+1]*(near*deep+all),ox=out[j],oz=out[j+2],push=belly*4*f*(1-f)
        const mx=ox*push,my=-f*deep,mz=oz*push
        xyz[j]=local[j]+e[0]*mx+e[3]*my+e[6]*mz
        xyz[j+1]=local[j+1]+e[1]*mx+e[4]*my+e[7]*mz
        xyz[j+2]=local[j+2]+e[2]*mx+e[5]*my+e[8]*mz
        // 朝向跟着形变转：g 是竖着压扁以后还剩几成，s 是鼓出来的斜度。
        const nx=facing[j],ny=facing[j+1],nz=facing[j+2],g=max(.15,1-slim[i]*deep),s=belly*4*(1-2*f)*slim[i]
        const ne=nx*ox+nz*oz,nt=nz*ox-nx*oz,ge=-f*(dx*ox+dz*oz),gt=-f*(dz*ox-dx*oz)
        const pe=g*ne-ge*ny,py=ny-s*ne,pt=s*gt*ne-gt*ny+(g-s*ge)*nt,wx=pe*ox-pt*oz,wz=pe*oz+pt*ox
        const tx=e[0]*wx+e[3]*py+e[6]*wz,ty=e[1]*wx+e[4]*py+e[7]*wz,tz=e[2]*wx+e[5]*py+e[8]*wz,long=1/(sqrt(tx*tx+ty*ty+tz*tz)||1)
        nor[j]=tx*long;nor[j+1]=ty*long;nor[j+2]=tz*long
        dimmed(w00*dark[k]+w10*dark[k+1]+w01*dark[q]+w11*dark[q+1],base,col,j)
      }
      p.needsUpdate=n.needsUpdate=c.needsUpdate=true
    }
  }
  return pose=>{
    const s=pose?.support?.site===site?pose.support:null
    if(!s){
      if(idle)return
      idle=true;seen=null;laid.fill(0)
      for(const {p,n,c,local,normals,base} of meshes){
        p.array.set(local);n.array.set(normals);c.array.set(base)
        p.needsUpdate=n.needsUpdate=c.needsUpdate=true
      }
      return
    }
    const {swell=resting,press=[]}=s
    if(same(swell,press))return
    seen={version:swell.version,press:press.map(c=>({...c}))}
    if(survey(s,swell,press)>.0003||idle){idle=false;lay(swell)}
  }
}
