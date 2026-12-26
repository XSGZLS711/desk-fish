// 坐在飘窗上时头发怎么让开靠垫、窗子和坐垫。搭一颗头、一圈垂下来的头发和一只贴着它的蝴蝶结来算，不读模型，没有私有素材也能跑。
// 真实的头发和靠垫在 evidence/hair.test.mjs 里查。
import test from 'node:test'
import assert from 'node:assert/strict'
import './alias.mjs'
const T=await import('three')
const {byWindow}=await import('../portrait/hair/nook.mjs')
const {hypot,sin,cos,max}=Math
const {smoothstep}=T.MathUtils
const V=(...a)=>new T.Vector3(...a)

// 坐垫是平的，靠垫立在她身后，五十二厘米高。窗子是弯的，下半截往里收。
const SEAT=.2,cushion=y=>y<.52?-.86:-9,pane=y=>2.50+.12*smoothstep(y,.27,.66)
const grid=(columns,rows,f)=>Float32Array.from(Array.from({length:columns*rows},(_,i)=>f(i%columns,(i/columns)|0)).flat())
function furniture(){
  const back={z:-2.42,y:.16,step:.012},geometry=new T.BufferGeometry()
  geometry.setAttribute('_faces',new T.BufferAttribute(grid(86,86,(i,j)=>[SEAT,cushion(back.y+j*back.step)]),2))
  return {geometry,userData:{columns:86,pad:{x:-1.28,z:-2.7,step:.016},back}}
}
// 从头顶垂到腰下的二十五缕，单位是模型里的 1，合两分米。每缕六层，和真的一样密。最外面再贴一只蝴蝶结。
const chains=25,rows=16,layers=6,around=c=>(c%2?1:-1)*.13*((c+1)>>1)
const strand=(c,k,out=0)=>V((.95+out)*sin(around(c)),1.45-3.8*k/(rows-1),.1-(.95+out)*cos(around(c)))
function enter(){
  const root=new T.Group(),Head=new T.Bone()
  root.scale.setScalar(.2);Head.position.set(0,.31,.555)
  root.add(Head);root.updateMatrixWorld(true)
  const skeleton=new T.Skeleton([Head],[Head.matrixWorld.clone().invert().multiply(root.matrixWorld)])
  const mesh=points=>{
    const g=new T.BufferGeometry().setFromPoints(points),n=points.length
    g.setAttribute('skinIndex',new T.BufferAttribute(new Uint8Array(4*n),4))
    g.setAttribute('skinWeight',new T.BufferAttribute(Float32Array.from({length:4*n},(_,i)=>i%4?0:1),4))
    const m=new T.SkinnedMesh(g,new T.MeshStandardMaterial())
    root.add(m);m.bind(skeleton,new T.Matrix4())
    return m
  }
  const each=(layers,f)=>Array.from({length:layers*chains*rows},(_,j)=>f(((j/rows)|0)%chains,j%rows,(j/rows/chains)|0))
  const hair=mesh(each(layers,(c,k,l)=>strand(c,k,-.02*l))),bow=mesh(each(1,(c,k)=>c<8&&k>1&&k<7?strand(c,k,.3):strand(0,4,.3)))
  const lean=byWindow({root,bones:{Head}},[hair,bow],furniture()),free=T.SkinnedMesh.prototype.getVertexPosition
  const all=(m,at)=>Array.from({length:m.geometry.attributes.position.count},(_,i)=>at.call(m,i,V()).applyMatrix4(m.matrixWorld))
  return {now:()=>all(hair,hair.getVertexPosition),bow:()=>all(bow,bow.getVertexPosition),free:()=>all(hair,free),
    // 站着、坐着时脚下在哪，脸朝哪，头往前低多少。
    step(dt,{x,y,z,yaw,nod=0}){
      root.position.set(x,y,z);root.rotation.y=yaw;Head.rotation.x=nod
      root.updateMatrixWorld(true)
      return lean(dt)
    }}
}
const farthest=(a,b)=>max(...a.map((p,i)=>p.distanceTo(b[i])))
// 从屋里走到飘窗跟前坐下，往后靠，仰头看海，再起来走开。
function visit(t){
  const go=smoothstep(t,0,2)*(1-smoothstep(t,10,12)),sit=smoothstep(t,2,3.5)*(1-smoothstep(t,8.5,10)),up=smoothstep(t,4.5,5.5)*(1-smoothstep(t,7,8))
  return {x:-.25-.35*go-.05*sit,y:.72-.2*sit,z:-.6-.75*go-.7*sit,yaw:1.4*sit,nod:-.35*up}
}

test('坐下、仰头、起身，头发和蝴蝶结都不陷进靠垫、窗子和坐垫，也不跳',()=>{
  const her=enter(),deep={坐垫:0,靠垫:0,窗子:0}
  let before,fast=0,moved=0
  for(let i=0;i<=13*60;i++){
    her.step(1/60,visit(i/60))
    const hair=her.now(),now=[...hair,...her.bow()]
    for(const {x,y,z} of now){
      const r=hypot(x,z)
      if(r>1.72&&z<-.95)deep.坐垫=max(deep.坐垫,SEAT-y)
      if(z<-1.5)deep.靠垫=max(deep.靠垫,cushion(y)-x)
      deep.窗子=max(deep.窗子,r-pane(y))
    }
    if(before)fast=max(fast,60*farthest(now,before))
    moved=max(moved,farthest(hair,her.free()))
    before=now
  }
  console.log('最快 m/s',fast.toFixed(2),'最多让开 mm',(moved*1000).toFixed(0),'陷进去 mm',Object.entries(deep).map(([k,d])=>k+' '+(d*1000).toFixed(1)).join('，'))
  assert.ok(moved>.1,'应当让开不少')
  assert.ok(deep.坐垫<.012&&deep.靠垫<.001&&deep.窗子<.001)
  assert.ok(fast<2.5,'头发跳了一下')
})
test('不在飘窗跟前时一点不改',()=>{
  const her=enter()
  for(const at of [{x:.3,y:.72,z:.4,yaw:0},{x:-.5,y:.72,z:-.6,yaw:2},{x:1.9,y:.5,z:-.3,yaw:-1.5}]){
    assert.equal(her.step(1/60,at),false)
    assert.equal(farthest(her.now(),her.free()),0)
  }
  assert.equal(her.step(1/60,visit(6)),true)
})
test('发梢的卷整个抬起来，不压扁；贴在外面的蝴蝶结一直在头发外面',()=>{
  const her=enter()
  for(let i=0;i<=6*60;i++)her.step(1/60,visit(i/60))
  const now=her.now(),free=her.free(),bow=her.bow(),at=(c,k)=>c*rows+k
  let bent=0
  for(let c=0;c<chains;c++)for(let k=rows-3;k<rows;k++){
    const rise=now[at(c,k)].y-now[at(c,k-1)].y-(free[at(c,k)].y-free[at(c,k-1)].y)
    bent=max(bent,rise)
  }
  console.log('发梢最多压扁 mm',(bent*1000).toFixed(1))
  assert.ok(bent<.006)
  for(let c=0;c<8;c++)for(let k=2;k<7;k++)if(free[at(c,k)].x-bow[at(c,k)].x>0)
    assert.ok(bow[at(c,k)].x<now[at(c,k)].x+1e-6,'蝴蝶结陷进头发里了')
})
