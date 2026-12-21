// 坐标以米计，局部 +Z 朝室内，角度从海窗中轴逆时针量起。
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export const PI=Math.PI, TAU=PI*2, deg=PI/180, sin=Math.sin, cos=Math.cos
export const V=(x,y,z)=>new T.Vector3(x,y,z)
let seed=7
export const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
export function begin(start=731){seed=start}
export function draw(w,h,paint){
  const c=document.createElement('canvas'); c.width=w;c.height=h
  paint(c.getContext('2d'),w,h)
  const m=new T.CanvasTexture(c)
  m.colorSpace=T.SRGBColorSpace; m.anisotropy=4
  return m
}
export function mapUV(tex,u=1,v=1){
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.repeat.set(u,v);tex.anisotropy=4
  return tex
}
export const mat=(color,opts={})=>new T.MeshStandardMaterial({color,roughness:.76,...opts})
export const flat=(color,opts={})=>new T.MeshBasicMaterial({color,toneMapped:false,...opts})
export function place(g,o,x=0,y=0,z=0){
  o.position.set(x,y,z);g.add(o);return o
}
export const group=(g,...pos)=>place(g,new T.Group(),...pos)
export function face(g,a,r,y=0){
  const o=group(g,-sin(a)*r,y,-cos(a)*r)
  o.rotation.y=a
  return o
}
export function mesh(g,geo,m,...p){
  const o=place(g,new T.Mesh(geo,m),...p)
  o.receiveShadow=!m.isMeshBasicMaterial
  o.castShadow=o.receiveShadow&&!m.transparent
  return o
}
// 细分外沿后将顶点压在倒圆角曲面上，保持平面完整且纹理不拉伸。
export function rounded(w,h,d,r=0,n=2,along=1){
  r=Math.min(w/2,h/2,d/2,r)
  const k=r?n*2+1:1
  const geo=new T.BoxGeometry(1,1,1,k+along-1,k,k)
  geo.clearGroups()
  const {position:p,normal:norm,uv}=geo.attributes
  if(!r)return geo.scale(w,h,d)
  const half=[w/2,h/2,d/2],sizes=[w,h,d],u=V(),v=V()
  for(let i=0;i<p.count;i++){
    u.fromBufferAttribute(p,i);v.fromBufferAttribute(norm,i)
    const flatAxis=v.x?0:v.y?1:2
    for(let j=0;j<3;j++){
      const count=j===0?k+along-1:k
      const t=Math.round((u.getComponent(j)+.5)*count)
      const f=t<n ? -half[j]+t*r/n : t>count-n ? half[j]-(count-t)*r/n : (t-n)/(count-2*n)*(sizes[j]-2*r)-half[j]+r
      u.setComponent(j,f)
      v.setComponent(j,T.MathUtils.clamp(f,r-half[j],half[j]-r))
    }
    u.sub(v).normalize()
    v.addScaledVector(u,r)
    norm.setXYZ(i,...u);p.setXYZ(i,...v)
    const a=flatAxis===0?2:0,b=flatAxis===1?2:1
    uv.setXY(i,v.getComponent(a)/sizes[a]+.5,(flatAxis===1?-1:1)*v.getComponent(b)/sizes[b]+.5)
  }
  return geo
}
export function box(g,m,x,y,z,w,h,d,r=0,n=2){
  return mesh(g,rounded(w,h,d,r,n),m,x,y,z)
}
export function bend(geo,r){
  const {position:p,normal:n}=geo.attributes
  for(let i=0;i<p.count;i++){
    const a=p.getX(i)/r, c=cos(a),s=sin(a),R=r-p.getZ(i)
    p.setXYZ(i,R*s,p.getY(i),r-R*c)
    const nx=n.getX(i),nz=n.getZ(i)
    n.setXYZ(i,nx*c-nz*s,n.getY(i),nx*s+nz*c)
  }
  return geo
}
export function arc(g,m,a,b,r,y,h,d,f=0,edgeSteps=2){
  const w=(b-a)*r, c=(a+b)/2
  const geo=bend(rounded(w,h,d,f,edgeSteps,Math.max(2,Math.ceil(w*10))),r)
  const o=mesh(g,geo,m,-r*sin(c),y,-r*cos(c))
  o.rotation.y=c
  return o
}
export function plane(g,m,x,y,z,w,h){
  return mesh(g,new T.PlaneGeometry(w,h),m,x,y,z)
}
export function cyl(g,m,x,y,z,r,h,bot=r,n=24){
  return mesh(g,new T.CylinderGeometry(r,bot,h,n),m,x,y,z)
}
export function ball(g,m,x,y,z,w,h=w,d=w,n=14){
  const o=mesh(g,new T.SphereGeometry(1,n,Math.ceil(n*.66)),m,x,y,z)
  o.scale.set(w,h,d);return o
}
export function ring(g,m,x,y,z,r,t,n=44){
  return mesh(g,new T.TorusGeometry(r,t,8,n),m,x,y,z)
}
export function line(g,m,a,b,r,end=r,n=8){
  const A=V(...a),B=V(...b),p=A.clone().lerp(B,.5)
  const o=cyl(g,m,...p,end,A.distanceTo(B),r,n)
  o.quaternion.setFromUnitVectors(V(0,1,0),B.sub(A).normalize())
  return o
}
export function tube(g,m,pts,r,segments=20,n=6){
  const curve=new T.CatmullRomCurve3(pts.map(a=>V(...a)))
  return mesh(g,new T.TubeGeometry(curve,segments,r,n,false),m)
}
export function grid(g,m,nu,nv,fn,scaleU=1,scaleV=1){
  const points=[],uv=[],idx=[]
  for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){
    const k=i*(nv+1)+j
    points.push(...fn(i/nu,j/nv));uv.push(i/nu*scaleU,j/nv*scaleV)
    if(i<nu&&j<nv)idx.push(k,k+nv+1,k+1,k+1,k+nv+1,k+nv+2)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(idx);geo.computeVertexNormals()
  return mesh(g,geo,m)
}
export function twinkle(g,m,x,y,z,r,ratio=.58,points=5,deep=.025){
  const s=new T.Shape()
  for(let i=0;i<points*2;i++){
    const a=i*PI/points,R=r*(i%2?ratio:1)
    s[i?'lineTo':'moveTo'](sin(a)*R,cos(a)*R)
  }
  s.closePath()
  const geo=new T.ExtrudeGeometry(s,{depth:deep,bevelSegments:3,bevelThickness:deep*.74,bevelSize:r*.085})
  geo.translate(0,0,-deep/2)
  return mesh(g,geo,m,x,y,z)
}
export function sprite(g,map,x,y,z,w,h,color,alpha=.75,add=true){
  const o=place(g,new T.Sprite(new T.SpriteMaterial({map,color,transparent:true,opacity:alpha,toneMapped:false,depthWrite:false,blending:add?T.AdditiveBlending:T.NormalBlending})),x,y,z)
  o.scale.set(w,h,1);o.userData.passThrough=true
  return o
}
export function shade(g,m,x,y,z,w,d){
  const s=plane(g,m,x,y,z,w,d)
  s.rotation.x=-PI/2;s.userData.passThrough=true;return s
}
export function pass(o){o.userData.passThrough=true;o.castShadow=false;return o}
// 按部件与材质批合静态细节。保留可交互物件、独立发光层和动态件。
export function batch(root){
  const sets=new Map(),inv=new T.Matrix4()
  root.updateWorldMatrix(true,true)
  inv.copy(root.matrixWorld).invert()
  function collect(o){
    if(o!==root&&(o.userData.keep||o.userData.passThrough||o.isSprite))return
    if(o.isMesh&&!o.material.transparent){
      const k=o.material.uuid+(o.castShadow?'c':'')+(o.receiveShadow?'r':'')
      if(!sets.has(k))sets.set(k,[])
      sets.get(k).push(o)
    }
    for(const c of o.children)collect(c)
  }
  collect(root)
  for(const arr of sets.values()){
    if(arr.length<2)continue
    const list=arr.map(o=>{
      const geo=o.geometry
      if(!geo.index)geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i))
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld))
      o.removeFromParent()
      return geo
    })
    const o=mesh(root,mergeGeometries(list),arr[0].material)
    o.castShadow=arr[0].castShadow;o.receiveShadow=arr[0].receiveShadow
    for(const g of list)g.dispose()
  }
  root.userData.keep=true
  return root
}
