// 围裙正中的小兜，手机横着揣在里面。原模型没有兜，这里照着围裙的曲面缝一只贴布兜，小鲸鱼跟着挪到兜面上。
// 尺寸都是模型站直时的坐标，一个单位合 20 厘米。across 往她左手边，down 顺着围裙的坡往下，out 朝外。
import * as T from 'three'
const {abs,max,min,exp}=Math
const smooth=T.MathUtils.smoothstep
const slope=.482
const across=new T.Vector3(1,0,0),down=new T.Vector3(0,-Math.cos(slope),Math.sin(slope)),out=new T.Vector3(0,Math.sin(slope),Math.cos(slope))
// 兜口正中贴着围裙的那一点。l 往左，d 往下，o 往外，都从这一点量。
const brim=new T.Vector3(0,-.775,1.066)
export const inPouch=(l,d,o)=>brim.clone().addScaledVector(across,l).addScaledVector(down,d).addScaledVector(out,o)
/** 手机横着揣时的朝向：长边水平，机头朝她右手，屏幕贴着肚子。 */
export const sideways=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(down.clone().negate(),across.clone().negate(),out))
// 兜口半宽、兜深、底下两角有多方。手机比兜口低一点，四边都留着缝份。
const half=.43,deep=.52,corner=5
const phone={half:.36,top:.045,bottom:.45}
// 离缝边多远，缝边上是 1，正中是 0。
const inset=(l,d)=>(abs(l/half)**corner+max(0,d/deep)**corner)**(1/corner)
// 小兜的针脚和软影，接在 satin.mjs 的布料画法里。那里的坐标是毫米，裁片 40 是兜面，41 是翻进去的里子，6 是围裙。
const mm=x=>(x*200).toFixed(1)
export const pouchSeams=/* glsl */`
 vec2 pouchP=vec2(xw,dot(weaveP-vec3(0.,${mm(brim.y)},${mm(brim.z)}),vec3(0.,${down.y.toFixed(4)},${down.z.toFixed(4)})));
 float rim=(1.-pow(pow(pouchP.x/${mm(half)},${corner}.)+pow(max(0.,pouchP.y)/${mm(deep)},${corner}.),${1/corner}))*${mm((half+deep)/2)};
 // 四周一圈珠针脚，和围裙下沿的一样密。兜口多压一道边。
 float around=.785*(pouchP.y-pouchP.x),level=.785*xw;
 float beads=.52+.48*sin(around)*(1.-smoothstep(1.7,3.4,fwidth(around)));
 float lip=.52+.48*sin(level)*(1.-smoothstep(1.7,3.4,fwidth(level)));
 float pouch=float(piece==40.);
 stitching+=pouch*exp(-.16*(rim-6.5)*(rim-6.5))*beads*smoothstep(12.,15.,pouchP.y);
 stitching+=pouch*exp(-.16*(pouchP.y-10.)*(pouchP.y-10.))*lip*smoothstep(4.,7.,rim);
 // 缝边和翻边底下落一圈软影。从兜口往里看得见的一截暗下去，再往下盖在兜面底下，照原样。
 canvasShadow+=pouch*(.20*exp(-.05*(rim-1.)*(rim-1.))+.11*exp(-.09*(pouchP.y-13.5)*(pouchP.y-13.5)))+.62*float(piece==41.);
 canvasShadow+=float(piece==6.)*smoothstep(-6.,1.,pouchP.y)*(.24*exp(-.05*rim*rim)+.75*smoothstep(3.,8.,rim)*(1.-smoothstep(40.,70.,pouchP.y)));
`
// 围裙正面每一处有多高，量一次存成小格子。围裙有里外两层，取外面那层。
function relief(apron){
  const step=.02,nx=61,ny=45,x0=-.60,y0=-.16,map=new Float32Array(nx*ny).fill(-9)
  const p=apron.geometry.attributes.position,index=apron.geometry.index,v=[0,1,2].map(()=>new T.Vector3())
  for(let i=0;i<index.count;i+=3){
    const [a,b,c]=v.map((q,k)=>{q.fromBufferAttribute(p,index.getX(i+k)).sub(brim);return [q.dot(across),q.dot(down),q.dot(out)]})
    const area=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
    if(abs(area)<1e-9)continue
    const from=(k,o)=>max(0,Math.ceil((min(a[k],b[k],c[k])-o)/step)),to=(k,o,n)=>min(n-1,Math.floor((max(a[k],b[k],c[k])-o)/step))
    for(let iy=from(1,y0);iy<=to(1,y0,ny);iy++)for(let ix=from(0,x0);ix<=to(0,x0,nx);ix++){
      const l=x0+ix*step,d=y0+iy*step
      const s=((b[1]-c[1])*(l-c[0])+(c[0]-b[0])*(d-c[1]))/area,t=((c[1]-a[1])*(l-c[0])+(a[0]-c[0])*(d-c[1]))/area
      if(s<-1e-6||t<-1e-6||s+t>1+1e-6)continue
      const h=s*a[2]+t*b[2]+(1-s-t)*c[2]
      if(h>map[iy*nx+ix])map[iy*nx+ix]=h
    }
  }
  return (l,d)=>{
    const x=min(nx-1.001,max(0,(l-x0)/step)),y=min(ny-1.001,max(0,(d-y0)/step)),i=Math.floor(x),j=Math.floor(y),s=x-i,t=y-j,k=j*nx+i
    return (map[k]*(1-s)+map[k+1]*s)*(1-t)+(map[k+nx]*(1-s)+map[k+nx+1]*s)*t
  }
}
// 兜面离围裙多高。缝边压在围裙上，往里鼓起一点，兜口收着一道边。
function cloth(l,d){
  const r=inset(l,d),edge=1-smooth(r,.955,1),quilt=1-smooth(r,.80,.955)
  return -.004+.018*edge+.012*quilt+.006*(1-smooth(d,.050,.066))*edge
}
// 手机揣在里面时，兜面看得出一块平平的方形。
const boxed=(l,d,soft)=>(1-smooth(abs(l),phone.half-soft*.5,phone.half+soft))*smooth(d,phone.top-soft,phone.top+soft*.5)*(1-smooth(d,phone.bottom-soft*.5,phone.bottom+soft))
/**
 * 把小兜缝到她身上。shape(full,open) 随时改兜形：full 是手机在里面，open 是手伸进来撑开。
 * front() 给出兜面上几点此刻在屋里的位置，抱着的东西照它让开。
 * stitch 在上色以后调用一次，把兜面和里子的裁片编号盖上去。
 */
export function sewPouch(root){
  const apron=root.getObjectByName('06__围裙与白腰带')
  const height=relief(apron)
  // 横向越靠缝边越密，两角才圆。竖向从兜口翻边的里层开始，先往上绕过兜口，再一路往下到兜底。
  const cols=48,rows=30,lining=[.13,.09,.05,.018],spots=[]
  for(let j=0;j<=lining.length+rows;j++)for(let i=0;i<=cols;i++){
    const x=2*i/cols-1,u=Math.sign(x)*(1-(1-abs(x))**1.5),t=(j-lining.length)/rows
    if(t<0){spots.push({l:u*half*.985,d:lining[j],inner:true});continue}
    const v=1-(1-t)**1.25,m=max(abs(u),v),k=m?m/(abs(u)**corner+v**corner)**(1/corner):1
    spots.push({l:u*k*half,d:v*k*deep,lip:t===0})
  }
  const index=[]
  for(let j=0;j<lining.length+rows;j++)for(let i=0;i<cols;i++){
    const a=j*(cols+1)+i,b=a+1,c=a+cols+1,e=c+1
    index.push(a,c,b,b,c,e)
  }
  // 颜色照围裙在兜口那一点的，跟着髋走，和小鲸鱼一样。
  const {position:grain,color}=apron.geometry.attributes,v=new T.Vector3()
  let near=0
  for(let i=1,far=Infinity;i<grain.count;i++){const m=v.fromBufferAttribute(grain,i).distanceToSquared(brim);if(m<far){far=m;near=i}}
  const hips=apron.skeleton.bones.findIndex(b=>b.name==='Hips')
  const all=(Kind,values)=>new T.BufferAttribute(Kind.from({length:values.length*spots.length},(_,i)=>values[i%values.length]),values.length)
  const position=all(Float32Array,[0,0,0]),geometry=new T.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position',position)
  geometry.setAttribute('color',all(Float32Array,[color.getX(near),color.getY(near),color.getZ(near)]))
  geometry.setAttribute('skinIndex',all(Uint16Array,[hips,0,0,0]))
  geometry.setAttribute('skinWeight',all(Float32Array,[1,0,0,0]))
  // 坐下、躺下时裙子按层重新叠过（motion/life/cushion.mjs），loft 是每一点要比围裙高多少米。缝边缝死在围裙上，往里才松开。
  geometry.setAttribute('loft',new T.BufferAttribute(Float32Array.from(spots,s=>(.0015+.0055*(1-smooth(inset(s.l,s.d),.80,1)))*(s.inner?.5:1)),1))
  const mesh=new T.SkinnedMesh(geometry,apron.material)
  mesh.name='围裙_·_小兜'
  apron.parent.add(mesh)
  mesh.bind(apron.skeleton,apron.bindMatrix)
  // 小鲸鱼的几片贴花原来绣在围裙上，记下它们在兜面的哪一点、离围裙多高。
  const patches=[]
  root.traverse(o=>{
    if(o===mesh||!o.isSkinnedMesh||!o.name.startsWith('围裙_'))return
    const p=o.geometry.attributes.position
    o.geometry.setAttribute('loft',new T.BufferAttribute(new Float32Array(p.count).fill(.009),1))
    patches.push({p,rest:p.array.slice(),on:Array.from({length:p.count},(_,i)=>{v.fromBufferAttribute(p,i).sub(brim);return [v.dot(across),v.dot(down)]})})
  })
  // 兜面比围裙高出多少。空着时贴着围裙，手机在里面时鼓出一块，手伸进来时整面让到手机外面，她左手那头再给手指让出一截。
  function rise(l,d,full,open){
    const r=inset(l,d),shut=full*.030*boxed(l,d,.05)
    const room=(1-smooth(r,.93,1))*max(.098-height(l,d),0)
    const fingers=(1-smooth(r,.86,.995))*.115*exp(-(((l-.17)/.27)**4))*(1-smooth(d,.10,.34))
    return cloth(l,d)+shut+(room+fingers-shut)*open
  }
  let now=[]
  function shape(full,open){
    if(now[0]===full&&now[1]===open)return
    now=[full,open]
    spots.forEach(({l,d,inner,lip},i)=>{
      const top=rise(l,d,full,open)
      inPouch(l,lip?-.007:d,height(l,d)+(inner?max(.002,top-.017):lip?max(.002,top-.006):top)).toArray(position.array,3*i)
    })
    position.needsUpdate=true
    geometry.computeVertexNormals()
    for(const {p,rest,on} of patches){
      on.forEach(([l,d],i)=>{const h=rise(l,d,full,open);for(let k=0;k<3;k++)p.array[3*i+k]=rest[3*i+k]+out.getComponent(k)*h})
      p.needsUpdate=true
    }
  }
  shape(0,0)
  // 兜面上半截隔开取几点。走路时兜面跟着裙子一摆一摆，要看此刻真正在哪。
  const felt=spots.flatMap((s,i)=>!s.inner&&!s.lip&&s.d<.34&&i%6===0?[i]:[])
  function front(){
    mesh.updateWorldMatrix(true,false)
    return felt.map(i=>mesh.localToWorld(mesh.getVertexPosition(i,new T.Vector3())))
  }
  const stitch=()=>geometry.setAttribute('tailoringPiece',new T.BufferAttribute(Float32Array.from(spots,s=>s.inner?41:40),1))
  return {shape,front,stitch}
}
