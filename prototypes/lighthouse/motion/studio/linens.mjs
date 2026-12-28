// 床单、枕头和被子的材质来自床舱母工程。床单照她的身子凹下去，枕头和被子照离线算好的样子铺，见 pillow.mjs、quilt.mjs。
import * as T from 'three'
import {upholstery} from '../upholstery.mjs'
import {nudge} from '../nudge.mjs'
import {ride} from '../plump.mjs'
import {slumped} from '../support.mjs'
import {band,loft,quiltSheet,rim,rimHigh} from './quilt.mjs'
import {cols,rows,size} from './quilt/shape.mjs'
import {sewn} from './pillow.mjs'
import {batch,shade,sprite} from '../../art/kit.mjs'
import {point} from '../../art/details.mjs'
import {hangCord} from './cord.mjs'
const {ceil,exp,floor,max,min,sqrt}=Math
const bell=(x,s)=>exp(-x*x/(s*s))
// 一条线上 n 个点，每两个中间补一个，照左右各两个点走圆滑的线，变成 2n-1 个。共 lines 条线，
// step、next 是读的那一份里点和点、线和线隔多远，step2、next2 是写的那一份。
function finely(from,to,n,lines,step,next,step2,next2){
  for(let l=0;l<lines;l++)for(let i=0;i<n;i++){
    const a=l*next+i*step,o=l*next2+2*i*step2
    to[o]=from[a];to[o+1]=from[a+1];to[o+2]=from[a+2]
    if(i===n-1)continue
    const b=a+step,c=i?a-step:a,d=i<n-2?b+step:b,m=o+step2
    for(let k=0;k<3;k++)to[m+k]=.5625*(from[a+k]+from[b+k])-.0625*(from[c+k]+from[d+k])
  }
}
// 一张 wide 乘 tall 的格子，每个点朝哪边。每格沿对角线分成两个三角形，各按面积出一份，和 cut 里排的三角形一致。
// side 是 -1 时朝另一面。
function facing(xyz,out,wide,tall,side){
  const row=3*tall
  out.fill(0)
  for(let i=0;i<wide-1;i++)for(let j=0,a=i*row;j<tall-1;j++,a+=3){
    const b=a+row,c=b+3,d=a+3,x=xyz[a],y=xyz[a+1],z=xyz[a+2]
    const bx=xyz[b]-x,by=xyz[b+1]-y,bz=xyz[b+2]-z,cx=xyz[c]-x,cy=xyz[c+1]-y,cz=xyz[c+2]-z,dx=xyz[d]-x,dy=xyz[d+1]-y,dz=xyz[d+2]-z
    const px=cy*bz-cz*by,py=cz*bx-cx*bz,pz=cx*by-cy*bx,qx=dy*cz-dz*cy,qy=dz*cx-dx*cz,qz=dx*cy-dy*cx
    out[a]+=px+qx;out[a+1]+=py+qy;out[a+2]+=pz+qz
    out[b]+=px;out[b+1]+=py;out[b+2]+=pz
    out[c]+=px+qx;out[c+1]+=py+qy;out[c+2]+=pz+qz
    out[d]+=qx;out[d+1]+=qy;out[d+2]+=qz
  }
  for(let k=0;k<out.length;k+=3){
    const x=out[k],y=out[k+1],z=out[k+2],n=side/(sqrt(x*x+y*y+z*z)||1)
    out[k]=x*n;out[k+1]=y*n;out[k+2]=z*n
  }
}
// 被子的七块裁片照 quilt.mjs 算出来的中面重新铺：被面鼓、里子平，四边包着一圈圆边，被头多压一条翻边。
// 中面先细分，一格布分成两格。拉被子时每一帧都要重铺两万个点，所以全用数组直接读写。
const FINE=2
function folded(quilt,{bed}){
  const across=(cols-1)*FINE+1,down=(rows-1)*FINE+1,step=size.gap/FINE,at=(i,j)=>i*down+j
  const half=new Float32Array(3*cols*down),mid=new Float32Array(3*across*down),up=new Float32Array(3*across*down)
  // 中面顺着一条格线变多快：看前后哪几个点，各算几成。和 quilt.mjs 里查手放哪用的是同一条曲线，褶子里两边也对得上。
  const slopes=(n,next)=>Int32Array.from({length:4*n},(_,q)=>{const i=q>>2,k=i+(i%FINE?[1,-1,3,-3]:[2,-2,0,0])[q%4];return next*(Math.min(n-1,Math.max(0,k))-i)})
  const ahead=slopes(across,3*down),beside=slopes(down,3),NEAR=[.5,1.375],FAR=.125
  function spread(x){
    finely(x,half,rows,cols,3,3*rows,3,3*down)
    finely(half,mid,cols,down,3*down,3,3*down,3)
    // 中面每个点朝外的方向。
    for(let i=0,k=0;i<across;i++){
      const m=NEAR[i%FINE],p=ahead[4*i],q=ahead[4*i+1],r=ahead[4*i+2],s=ahead[4*i+3]
      for(let j=0;j<down;j++,k+=3){
        const a=k+p,b=k+q,c=k+r,d=k+s,ux=m*(mid[a]-mid[b])-FAR*(mid[c]-mid[d]),uy=m*(mid[a+1]-mid[b+1])-FAR*(mid[c+1]-mid[d+1]),uz=m*(mid[a+2]-mid[b+2])-FAR*(mid[c+2]-mid[d+2])
        const n=NEAR[j%FINE],e=k+beside[4*j],f=k+beside[4*j+1],g=k+beside[4*j+2],h=k+beside[4*j+3],vx=n*(mid[e]-mid[f])-FAR*(mid[g]-mid[h]),vy=n*(mid[e+1]-mid[f+1])-FAR*(mid[g+1]-mid[h+1]),vz=n*(mid[e+2]-mid[f+2])-FAR*(mid[g+2]-mid[h+2])
        const x=vy*uz-vz*uy,y=vz*ux-vx*uz,z=vx*uy-vy*ux,l=1/(sqrt(x*x+y*y+z*z)||1)
        up[k]=x*l;up[k+1]=y*l;up[k+2]=z*l
      }
    }
  }
  // 每块裁片是一串点：贴着中面的哪一点、沿朝外的方向挪多少、往边外挪多少。
  const cuts=[]
  function cut(kind,wide,tall,node,flip){
    const piece=quilt.children.find(o=>o.isMesh&&o.name==='bed_Fold_'+kind)
    if(!piece)throw Error('缺少床尾裁片 '+kind)
    const spots=[]
    for(let i=0;i<wide;i++)for(let j=0;j<tall;j++)spots.push(node(i,j))
    const index=[]
    for(let i=0;i<wide-1;i++)for(let j=0;j<tall-1;j++){
      const a=i*tall+j,b=a+tall,c=b+1,d=a+1
      index.push(...flip?[a,b,c,a,c,d]:[a,c,b,a,d,c])
    }
    const geo=new T.BufferGeometry(),n=spots.length
    geo.setIndex(index)
    for(const name of ['position','normal','color'])geo.setAttribute(name,new T.BufferAttribute(new Float32Array(3*n),3))
    // 一张花纹铺多大：格子布一米一张，素色的几块要密得多，不然织纹看着像波浪。
    const tight={Top:1,Liner:3}[kind]??8
    geo.setAttribute('uv',new T.BufferAttribute(Float32Array.from(spots.flatMap(s=>[tight*s.u,1-tight*s.v])),2))
    // 针脚的沟里暗一点，格子才看得出是鼓的。
    spots.forEach((s,i)=>geo.attributes.color.setXYZ(i,s.dim,s.dim*.995,s.dim*1.01))
    // 被子拉到哪都在这个球里，用鼠标点它时照着找，不用每一帧重算。
    geo.boundingSphere=new T.Sphere(new T.Vector3(.45,.36,.05),.95)
    piece.geometry.dispose()
    piece.geometry=geo
    piece.material=piece.material.clone()
    piece.material.vertexColors=true
    // 被面的点会挪到两米外再回来，一直画着，不按最初的位置裁掉。
    piece.frustumCulled=false
    const hem=spots[0].in===undefined?null:{inner:Int32Array.from(spots,s=>s.in),out:Float32Array.from(spots,s=>s.out)}
    cuts.push({geo,wide,tall,side:flip?-1:1,at:Int32Array.from(spots,s=>s.k),off:Float32Array.from(spots,s=>s.off),hem})
  }
  const flat=(from,side)=>(i,j)=>{
    const u=(i+from)*step,v=j*step,high=loft(u,v)
    return {k:3*at(i+from,j),off:side>0?high:-.72*high,u,v,dim:side>0?1-.42*exp(-(high-.0065)/.0032)*(u<band?.25:1):.9}
  }
  const strip=Math.round(band/step)
  cut('Top',across-strip,down,flat(strip,1),false)
  cut('Turn',strip+1,down,flat(0,1),false)
  cut('Liner',across,down,flat(0,-1),true)
  const round=(edge,head)=>(i,j)=>{
    const [p,q]=edge(i),[out,off]=rim[j],a=j*.004
    return {k:3*at(p,q),in:3*at(...edge(i,1)),off:rimHigh(off,p*step),out,u:p*step+(head?a:0),v:q*step+(head?0:a),dim:.95}
  }
  cut('HeadHem',down,rim.length,round((n,b=0)=>[b,n],1),false)
  cut('FootHem',down,rim.length,round((n,b=0)=>[across-1-b,n],1),true)
  cut('FarHem',across,rim.length,round((n,b=0)=>[n,b],0),true)
  cut('NearHem',across,rim.length,round((n,b=0)=>[n,down-1-b],0),false)
  quilt.userData.keep=true
  let before=null,felt
  // s 是她怎么坐在床上。床沿塌下去，叠在床尾的被子跟着沉，垂在外面的跟着床沿沉。
  return (cover,s)=>{
    const x=quiltSheet(cover),version=s?.swell?.version,low=s?.slump===0?null:s
    if(x===before&&version===felt)return
    if(x!==before)spread(x)
    before=x;felt=version
    for(const {geo,wide,tall,side,at,off,hem} of cuts){
      const p=geo.attributes.position,n=geo.attributes.normal,xyz=p.array
      for(let i=0,j=0;i<at.length;i++,j+=3){
        const k=at[i],high=off[i]
        let x=mid[k]+high*up[k],y=mid[k+1]+high*up[k+1],z=mid[k+2]+high*up[k+2]
        if(hem){
          const q=hem.inner[i],dx=mid[k]-mid[q],dy=mid[k+1]-mid[q+1],dz=mid[k+2]-mid[q+2],f=hem.out[i]/(sqrt(dx*dx+dy*dy+dz*dz)||1)
          x+=f*dx;y+=f*dy;z+=f*dz
        }
        if(low)y-=slumped(low,max(x,BRINK),z)
        xyz[j]=z-bed.z;xyz[j+1]=y;xyz[j+2]=bed.x-x
      }
      facing(xyz,n.array,wide,tall,side)
      p.needsUpdate=n.needsUpdate=true
    }
  }
}
// 床单里面的羽绒垫是一整块平板，中间没有点，压不出坑，她一坐就从床单里顶出来。外面看不见它，压薄了沉到坑底以下。
function sunk(pad){
  pad.updateWorldMatrix(true,true)
  const {position}=pad.geometry.attributes,back=pad.matrixWorld.clone().invert(),p=new T.Vector3()
  const points=Array.from({length:position.count},(_,i)=>new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(pad.matrixWorld)),low=min(...points.map(p=>p.y))
  points.forEach((at,i)=>position.setXYZ(i,...p.copy(at).setY(low+(at.y-low)*.15).applyMatrix4(back)))
}
// 床单原来两厘米半一格，压出来的坑会有棱角。她坐得到、躺得到的地方每个面分成四个，新点按两头的法线补圆。
// 靠墙那一条和床尾最多跟着矮几毫米，不用分。reach 是分到离屋子多远、离床头多远为止，屋里的坐标。
function finer(sheet,reach={x:2.22,z:.54}){
  sheet.updateWorldMatrix(true,true)
  const {geometry}=sheet,{index}=geometry,first=geometry.attributes.position.count,made=new Map(),faces=[],pairs=[]
  const world=geometry.attributes.position.clone().applyMatrix4(sheet.matrixWorld)
  const between=(a,b)=>{
    if((world.getX(a)+world.getX(b))/2>reach.x||(world.getZ(a)+world.getZ(b))/2>reach.z)return -1
    const key=a<b?a*first+b:b*first+a
    if(!made.has(key)){made.set(key,first+pairs.length);pairs.push([a,b])}
    return made.get(key)
  }
  for(let i=0;i<index.count;i+=3){
    const [a,b,c]=[index.getX(i),index.getX(i+1),index.getX(i+2)],mid=[between(a,b),between(b,c),between(c,a)],[d,e,f]=mid
    if(min(d,e,f)>=0){faces.push(a,d,f,d,b,e,f,e,c,d,e,f);continue}
    // 交界处只有一两条边分开：从分开的那一点朝其余各点连过去，不留缝。
    const from=max(0,mid.findIndex(k=>k>=0)),round=[0,1,2].flatMap(k=>[mid[(from+k)%3],[b,c,a][(from+k)%3]]).filter(k=>k>=0)
    for(let k=1;k<round.length-1;k++)faces.push(round[0],round[k],round[k+1])
  }
  const {position,normal}=geometry.attributes,p=new T.Vector3(),q=new T.Vector3(),n=new T.Vector3(),o=new T.Vector3()
  for(const [name,old] of Object.entries(geometry.attributes)){
    const size=old.itemSize,next=new Float32Array((first+pairs.length)*size)
    for(let i=0;i<first;i++)for(let k=0;k<size;k++)next[i*size+k]=old.getComponent(i,k)
    pairs.forEach(([a,b],i)=>{
      for(let k=0;k<size;k++)next[(first+i)*size+k]=(old.getComponent(a,k)+old.getComponent(b,k))/2
      if(old!==position)return
      p.fromBufferAttribute(position,a);q.fromBufferAttribute(position,b).sub(p)
      n.fromBufferAttribute(normal,a);o.fromBufferAttribute(normal,b)
      n.multiplyScalar(q.dot(n)).addScaledVector(o,-q.dot(o))
      for(let k=0;k<3;k++)next[(first+i)*3+k]-=n.getComponent(k)/8
    })
    geometry.setAttribute(name,new T.BufferAttribute(next,size))
  }
  geometry.setIndex(faces)
  geometry.normalizeNormals()
}
// 从上往下看一块网格，屋里 x、z 处多高。先记在一厘米一格的图上，格子中间照四角取。
const CELL=.01
function heights(mesh){
  const {index,attributes:{position}}=mesh.geometry,at=position.clone().applyMatrix4(mesh.matrixWorld)
  const {min:from,max:to}=new T.Box3().setFromBufferAttribute(at),deep=ceil((to.z-from.z)/CELL)+2
  const high=new Float32Array(deep*(ceil((to.x-from.x)/CELL)+2)),[a,b,c]=[0,1,2].map(()=>new T.Vector3())
  for(let t=0;t<index.count;t+=3){
    ;[a,b,c].forEach((p,k)=>{p.fromBufferAttribute(at,index.getX(t+k));p.x=(p.x-from.x)/CELL;p.z=(p.z-from.z)/CELL})
    const all=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z)
    for(let i=ceil(min(a.x,b.x,c.x));i<=max(a.x,b.x,c.x);i++)for(let j=ceil(min(a.z,b.z,c.z));j<=max(a.z,b.z,c.z);j++){
      const p=((b.z-c.z)*(i-c.x)+(c.x-b.x)*(j-c.z))/all,q=((c.z-a.z)*(i-c.x)+(a.x-c.x)*(j-c.z))/all,k=i*deep+j
      if(p>=0&&q>=0&&p+q<=1)high[k]=max(high[k],p*a.y+q*b.y+(1-p-q)*c.y)
    }
  }
  return (x,z)=>{
    const u=(x-from.x)/CELL,v=(z-from.z)/CELL,i=floor(u),j=floor(v),p=u-i,q=v-j,k=i*deep+j
    return (high[k]*(1-q)+high[k+1]*q)*(1-p)+(high[k+deep]*(1-q)+high[k+deep+1]*q)*p
  }
}
// 搭毯在模型里照它底下的床单铺好了，挪开以后床单的鼓包会从毯子里顶出来。
// 每个点照新旧两处床单差多少抬起来或者放下去，垂在床边的那一截跟着床沿走。
const BRINK=1.475
function relaid(throwOver,sheet,by){
  throwOver.updateWorldMatrix(true,true);sheet.updateWorldMatrix(true,false)
  const high=heights(sheet),rise=(x,z)=>high(max(x,BRINK),z)-high(max(x,BRINK),z-by),p=new T.Vector3(),n=new T.Vector3()
  throwOver.traverse(o=>{
    if(!o.isMesh)return
    const {position,normal}=o.geometry.attributes,back=o.matrixWorld.clone().invert()
    for(let i=0;i<position.count;i++){
      const {x,y,z}=p.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld)
      n.fromBufferAttribute(normal,i).transformDirection(o.matrixWorld)
      n.x-=n.y*(rise(x+CELL,z)-rise(x-CELL,z))/(2*CELL);n.z-=n.y*(rise(x,z+CELL)-rise(x,z-CELL))/(2*CELL)
      position.setXYZ(i,...p.setY(y+rise(x,z)).applyMatrix4(back));normal.setXYZ(i,...n.transformDirection(back))
    }
  })
}
// 枕头比模型里往床尾挪这么多米：原来几乎顶着床头板，头发没处搭。她跟着枕头挪，activity/coordinates.mjs 说的那几处也要跟着改。
// 搭毯让她一点，还露出原来那么宽。床尾有立柱挡着，被子和两只玩偶留在原处。
const ROOM={HeadRest:.18,KnittedThrow:.10}
export function dressBed({parts,layout,register,m}){
  const node=k=>parts.bed.getObjectByName('bed_'+k)
  for(const [k,by] of Object.entries(ROOM))node(k).position.x+=by
  relaid(node('KnittedThrow'),node('FittedSheet'),ROOM.KnittedThrow)
  const suite=node('Suite'),light=node('Light'),rug=node('Carpet')
  finer(node('FittedSheet'))
  const port=node('SeaWindow'),glass=node('Bulb').material
  // 多层塔墙一同开孔时直接看见外景，不在孔内铺面。封闭展示件才带独立的玻璃面。
  if(port){
    // 玻璃局部 +X 向床尾，+Y 向上。用真实窗框法线的水平角和同一个海天着色器。
    const heading=Math.PI/2-.273
    const {uv,position}=port.geometry.attributes
    for(let i=0;i<uv.count;i++){
      const a=heading+Math.atan(position.getX(i)/.49)
      const h=(position.getY(i)+.018)/.88
      uv.setXY(i,.5+.565*a,.427+1.75*h)
    }
    uv.needsUpdate=true
    port.castShadow=port.receiveShadow=false;port.userData.keep=true
  }
  // 可读旧分区预览，防止老款夜景遮片在室内反射采样前遮住新海面。
  const chart=node('NightChart')
  if(chart){chart.userData.keep=true;chart.visible=false}
  // 把压影烘在单独的床单顶点上，贴着软枕和小鲸鱼轮廓，不增加悬空贴片。
  const sheet=node('FittedSheet')
  const pts=sheet.geometry.attributes.position
  const occlusion=new T.BufferAttribute(new Float32Array(pts.count*3),3)
  for(let i=0;i<pts.count;i++){
    const x=pts.getX(i),z=pts.getZ(i)
    let c=1
    for(const [a,b,w,h,strength] of [[-.334,.104,.221,.297,.67],[-.521,-.382,.151,.138,.73],
      [.365,-.381,.126,.055,.80],[.577,-.382,.116,.095,.85],[.703,.128,.163,.481,.44]]){
      c*=1-strength*bell(x-a,w)*bell(z-b,h)
    }
    occlusion.setXYZ(i,c,c**1.058,c**1.147)
  }
  sheet.geometry.setAttribute('color',occlusion)
  sheet.material=sheet.material.clone()
  sheet.material.vertexColors=true
  sunk(node('Feather'))
  // 搭毯跟着床垫一起凹，两只玩偶跟着颠，先各自合成一块。
  for(const k of ['KnittedThrow','Polaris','Dreamer'])batch(node(k))
  const press=upholstery('bed',[['bed',node('FeatherBed')],['throw',node('KnittedThrow')]])
  const pillow=sewn(node('HeadRest')),propped=ride(node('HeadRest'))
  const toys=['Polaris','Dreamer'].map(k=>nudge(node(k),[1,0,0]))
  const cover=folded(node('Quilt'),layout)
  glass.name='bedGlass';glass.emissive.setHex(0xffe1ad);glass.emissiveIntensity=1.68
  glass.color.setHex(0xffecd6)
  for(const name of ['Bulb','Diffuser'])node(name).castShadow=false
  // 舷窗着色器由海面建立，晚于床组装配。保留挂点，第一帧取实际海面和天气。
  if(m?.oak){
    const family={bed_Cherry:m.oak,bed_Rosewood:m.walnut,bed_Maple:m.honey,bed_StainedBlue:m.ink}
    suite.traverse(o=>{
      const finish=family[o.material?.name]
      if(finish)o.material=finish
    })
  }
  if(m?.glow)sprite(light,m.glow,0,-.129,.061,.61,.51,0xffaa42,.62)
  point(light,.115,-.178,.14,0xffb564,.58,1.47).name='readingLamp'
  if(m?.shadow){
    shade(suite,m.shadow,0,.002,.529,2.301,.769)
    shade(suite,m.shadow,-.11,.0021,.561,1.946,.411)
  }
  rug.traverse(o=>{if(o.isMesh)o.castShadow=false})
  const fibers=node('Loops').material
  fibers.bumpMap=fibers.map;fibers.bumpScale=.007
  if(fibers.map)fibers.map.anisotropy=4
  const cord=hangCord(parts.bed,suite)
  register(batch(light),'bedLight')
  register(cord,'bedLight')
  register(batch(suite),'bed')
  register(batch(rug),'floor')
  const move=({pose})=>{
    if(port&&m?.porthole&&port.material!==m.porthole){
      port.material=m.porthole
    }
    const s=pose?.support?.site==='bed'?pose.support:null
    press(pose);cover(pose?.cover,s)
    pillow(pose?.pillow,s?.press??null);propped(s?.swell)
    for(const rock of toys)rock(s)
  }
  move({})
  return move
}
