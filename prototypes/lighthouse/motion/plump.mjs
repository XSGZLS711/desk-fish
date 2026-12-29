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
  window:{deck:.133,top:.24,belly:.5,squeeze:0,out(x,z){const r=sqrt(x*x+z*z);return [-x/r,1-smooth(r,INNER+.02,INNER+.09),-z/r]}},
  desk:{deck:.174,top:.25,belly:.3,squeeze:round.squeeze,out(x,z){const a=x-stool.x,b=z-stool.z,r=max(1e-6,sqrt(a*a+b*b));return [a/r,smooth(r,.10,.165),b/r]}},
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
// 和上回铺下去的差不到这么多就不重铺：高矮是米，暗影是几成。
const SEEN=5e-5,HAZE=.001
// 网上八个点见方算一块，身子够不着的整块跳过。会动的顶点每个记九样，见下面的 form。
const PATCH=8,WORDS=9
// 顶点照 key 从小到大重排，三角形跟着改号，画出来还是原来那块。key 都小于 most。返回新的第几个原来是第几个。
function sorted(geo,key,most){
  const count=key.length,next=new Uint32Array(most+1),rank=new Uint32Array(count),order=new Uint32Array(count)
  for(let i=0;i<count;i++)next[key[i]+1]++
  for(let k=1;k<=most;k++)next[k]+=next[k-1]
  for(let i=0;i<count;i++)order[rank[i]=next[key[i]]++]=i
  for(const name in geo.attributes){
    const {array,itemSize:n,normalized}=geo.attributes[name],to=new array.constructor(array.length)
    for(let i=0;i<count;i++)for(let from=i*n,k=rank[i]*n,c=0;c<n;c++)to[k+c]=array[from+c]
    geo.setAttribute(name,new T.BufferAttribute(to,n,normalized))
  }
  const index=geo.index.array.slice()
  for(let k=0;k<index.length;k++)index[k]=rank[index[k]]
  geo.setIndex(new T.BufferAttribute(index,1))
  return order
}
// 只把改过的 from 到 to 这几个顶点送去显卡。上回改的还没画出来，就连着一起送。
function send(attribute,from,to){
  const [last]=attribute.updateRanges
  let start=3*from,end=3*to
  if(last){start=min(start,last.start);end=max(end,last.start+last.count)}
  attribute.clearUpdateRanges();attribute.addUpdateRange(start,end-start)
  attribute.needsUpdate=true
}
/** groups 是 site 那里的垫子和搭毯，已经做鼓了。返回的函数每帧调一次。 */
export function plump(site,groups){
  const {x:X,z:Z,step,columns,rows,level,rest}=plots[site],size=columns*rows,{deck,top,belly:near,squeeze,out:aside}=beds[site]
  const meshes=[],resting=springs(site),corner=new Uint8Array(size)
  for(const group of groups){
    group.userData.keep=true
    group.updateWorldMatrix(true,true)
    group.traverse(m=>{
      if(!m.isMesh)return
      m.castShadow=m.receiveShadow=true
      m.material=m.material.clone();m.material.vertexColors=true
      const geo=m.geometry,{count}=geo.attributes.position,at=new T.Vector3(),n=new T.Vector3()
      if(!geo.attributes.color)geo.setAttribute('color',new T.BufferAttribute(new Float32Array(count*3).fill(1),3))
      const {elements:e}=new T.Matrix3().setFromMatrix4(m.matrixWorld.clone().invert()),[ex,,ez,,ey,,sx,,sz]=e
      if(abs(ey-1)>1e-4||abs(ex*ex+ez*ez-1)>1e-4)throw Error('垫子得放正，不能斜着、不能缩放 '+m.name)
      // 每个顶点在屋里哪儿 room，落在网上哪一格、在格子里偏多少 share。高过木板的跟着动，排在前头 bend 个；底面和垂在外面的不动，只会变暗，排在后头。同一格的挨在一起。
      const room=new Float64Array(3*count),key=new Uint32Array(count),along=x=>min(columns-1.001,max(0,(x-X)/step)),down=z=>min(rows-1.001,max(0,(z-Z)/step))
      let bend=0
      for(let i=0;i<count;i++){
        const {x,y,z}=at.fromBufferAttribute(geo.attributes.position,i).applyMatrix4(m.matrixWorld)
        room[3*i]=x;room[3*i+1]=y;room[3*i+2]=z
        key[i]=floor(down(z))*columns+floor(along(x))+(y>deck?0:size)
        if(y>deck)bend++
      }
      const order=sorted(geo,key,2*size),{position:p,normal,color:c}=geo.attributes,share=new Float32Array(2*count),form=new Float32Array(WORDS*bend),runs=[]
      for(let i=0;i<count;i++){
        const o=order[i],x=room[3*o],y=room[3*o+1],z=room[3*o+2],u=along(x),v=down(z)
        share[2*i]=u-floor(u);share[2*i+1]=v-floor(v)
        if(!i||key[o]!==key[order[i-1]]){const cell=key[o]%size;runs.push(cell,i,i);for(const k of [cell,cell+1,cell+columns,cell+columns+1])corner[k]=1}
        runs[runs.length-1]=i+1
        if(i>=bend)continue
        // 跟着面矮下去几成，竖着压扁多少，往哪边鼓、鼓得动几成，鼓出来斜多少，原来朝哪边。都在它自己的坐标里。
        const thick=level+rest(x,z)-deck,f=min(1,(y-deck)/thick),slim=f<1?1/thick:0,[a,much,b]=aside(x,z),ox=ex*a+sx*b,oz=ez*a+sz*b
        n.fromBufferAttribute(normal,i).normalize()
        const w=WORDS*i
        form[w]=f;form[w+1]=slim;form[w+2]=ox;form[w+3]=oz;form[w+4]=much*4*f*(1-f);form[w+5]=much*4*(1-2*f)*slim
        form[w+6]=n.x*ox+n.z*oz;form[w+7]=n.y;form[w+8]=n.z*ox-n.x*oz
      }
      geo.computeBoundingSphere();geo.boundingSphere.radius+=.12
      meshes.push({p,n:normal,c,count,bend,ex,ez,sx,sz,share,form,runs:Int32Array.from(runs),local:p.array.slice(),normals:normal.array.slice(),base:c.array.slice()})
    })
  }
  // 网上每个点：矮多少、暗多少。laid、shade 是上一回铺下去的，east、south 是照它算的往两个方向的坡。fresh、tinged 是第几回铺时变过。
  const low=new Float32Array(size),dark=new Float32Array(size),laid=new Float32Array(size),shade=new Float32Array(size),east=new Float64Array(size),south=new Float64Array(size),fresh=new Uint32Array(size),tinged=new Uint32Array(size)
  // 有布的格子四角 corners，左右前后各挨着谁；算坡要用到的连着旁边一圈，一块一块分好。
  const corners=[],patches=[]
  for(let k=0;k<size;k++)if(corner[k]){const i=k%columns,j=floor(k/columns);corners.push(k,i<columns-1?k+1:k,i?k-1:k,j<rows-1?k+columns:k,j?k-columns:k)}
  const beside=Int32Array.from(corners),wanted=new Set(corners)
  for(let j=0;j<rows;j+=PATCH)for(let i=0;i<columns;i+=PATCH){
    const list=[]
    for(let b=j;b<min(rows,j+PATCH);b++)for(let a=i;a<min(columns,i+PATCH);a++)if(wanted.has(b*columns+a))list.push(b*columns+a)
    if(list.length)patches.push({list:Int32Array.from(list),x0:X+i*step,x1:X+(i+PATCH)*step,z0:Z+j*step,z1:Z+(j+PATCH)*step})
  }
  let idle=true,seen=null,turn=0,out=0
  // 垫子没动、压着的几截也没挪过这么多，就是上一回的样子。
  const same=(swell,press)=>seen&&seen.version===swell.version&&seen.press.length===press.length&&press.every((c,i)=>{for(const k in c)if(abs(c[k]-seen.press[i][k])>.0003)return false;return true})
  // 在网上走一遍，返回和上一回铺下去的差多少。
  function survey(s,{lift,crown},press){
    const pressing=presser(press,pads[site].far,top)
    let news=0
    for(const {list,x0,x1,z0,z1} of patches){
      const near=pressing.aim(x0,x1,z0,z1)
      for(let n=0;n<list.length;n++){
        const k=list[n]
        low[k]=crown[k]-lift[k];dark[k]=0
        if(near){
          const x=X+k%columns*step,z=Z+floor(k/columns)*step,w=pressing.at(x,level+lift[k],z)
          low[k]+=settled(site,x,z,w,s);dark[k]=pressing.shadow
        }
        news=max(news,abs(low[k]-laid[k]),.02*abs(dark[k]-shade[k]))
      }
    }
    return news
  }
  function lay(swell){
    const all=squeeze&&squeeze*swell.mean(),whole=abs(all-out)>SEEN
    turn++;if(whole)out=all
    for(const {list} of patches)for(let n=0;n<list.length;n++){
      const k=list[n]
      if(abs(low[k]-laid[k])>SEEN){laid[k]=low[k];fresh[k]=turn}
      if(abs(dark[k]-shade[k])>HAZE){shade[k]=dark[k];tinged[k]=turn}
    }
    for(let n=0;n<beside.length;n+=5){
      const k=beside[n],a=(laid[beside[n+1]]-laid[beside[n+2]])/(2*step),b=(laid[beside[n+3]]-laid[beside[n+4]])/(2*step)
      if(a!==east[k]||b!==south[k]){east[k]=a;south[k]=b;fresh[k]=turn}
    }
    for(const {p,n,c,bend,ex,ez,sx,sz,share,form,runs,local,base} of meshes){
      const xyz=p.array,nor=n.array,col=c.array
      let from=-1,to=0,dull=-1,end=0
      for(let r=0;r<runs.length;r+=3){
        const k=runs[r],q=k+columns,first=runs[r+1],last=runs[r+2]
        if(first<bend&&(whole||fresh[k]===turn||fresh[k+1]===turn||fresh[q]===turn||fresh[q+1]===turn)){
          if(from<0)from=first
          to=last
          // 四个角的高矮和坡，写成 a+b·u+c·v+d·uv。
          const l0=laid[k],l1=laid[k+1]-l0,l2=laid[q]-l0,l3=laid[q+1]-laid[q]-l1
          const e0=east[k],e1=east[k+1]-e0,e2=east[q]-e0,e3=east[q+1]-east[q]-e1,s0=south[k],s1=south[k+1]-s0,s2=south[q]-s0,s3=south[q+1]-south[q]-s1
          for(let i=first;i<last;i++){
            const u=share[2*i],v=share[2*i+1],uv=u*v,j=3*i,w=WORDS*i
            const deep=l0+l1*u+l2*v+l3*uv,wx=e0+e1*u+e2*v+e3*uv,wz=s0+s1*u+s2*v+s3*uv,dx=ex*wx+sx*wz,dz=ez*wx+sz*wz
            const f=form[w],ox=form[w+2],oz=form[w+3],belly=near*deep+all,push=form[w+4]*belly,ne=form[w+6],ny=form[w+7]
            xyz[j]=local[j]+ox*push;xyz[j+1]=local[j+1]-f*deep;xyz[j+2]=local[j+2]+oz*push
            // 朝向跟着形变转：g 是竖着压扁以后还剩几成，s 是鼓出来的斜度。
            const g=max(.15,1-form[w+1]*deep),s=form[w+5]*belly,along=f*(dx*ox+dz*oz),across=f*(dz*ox-dx*oz)
            const pe=g*ne+along*ny,py=ny-s*ne,pt=across*py+(g+s*along)*form[w+8],long=1/(sqrt(pe*pe+py*py+pt*pt)||1)
            nor[j]=(pe*ox-pt*oz)*long;nor[j+1]=py*long;nor[j+2]=(pe*oz+pt*ox)*long
          }
        }
        if(tinged[k]===turn||tinged[k+1]===turn||tinged[q]===turn||tinged[q+1]===turn){
          if(dull<0)dull=first
          end=last
          const d0=shade[k],d1=shade[k+1]-d0,d2=shade[q]-d0,d3=shade[q+1]-shade[q]-d1
          for(let i=first;i<last;i++){const u=share[2*i],v=share[2*i+1];dimmed(d0+d1*u+d2*v+d3*u*v,base,col,3*i)}
        }
      }
      if(to){send(p,from,to);send(n,from,to)}
      if(end)send(c,dull,end)
    }
  }
  return pose=>{
    const s=pose?.support?.site===site?pose.support:null
    if(!s){
      if(idle)return
      idle=true;seen=null;out=0
      for(const list of [laid,shade,east,south])list.fill(0)
      for(const {p,n,c,count,local,normals,base} of meshes){
        p.array.set(local);n.array.set(normals);c.array.set(base)
        for(const a of [p,n,c])send(a,0,count)
      }
      return
    }
    const {swell=resting,press=[]}=s
    if(same(swell,press))return
    seen={version:swell.version,press:press.map(c=>({...c}))}
    if(survey(s,swell,press)>.0003||idle){idle=false;lay(swell)}
  }
}
