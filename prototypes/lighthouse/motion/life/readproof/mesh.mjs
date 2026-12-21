// 三角网格的包围盒仅用于剔除明显分离的三角面。候选对逐一做两个方向的边面求交。
// 净距另用关节分组的真实皮肤顶点对动态纸页或书封最近三角形计算，两项不互相替代。
import {T,V,region} from './rig.mjs'
const {max,min}=Math
const ray=new T.Ray(),pt=V(),tmp=V()
const axes=['x','y','z']
const box=()=>new T.Box3()
const lengths=V()
function build(tris){
 const node={b:box()}
 for(const t of tris)node.b.union(t.b)
 if(tris.length<=6){node.ts=tris;return node}
 node.b.getSize(lengths)
 const k=lengths.x>lengths.y?(lengths.x>lengths.z?'x':'z'):(lengths.y>lengths.z?'y':'z')
 tris.sort((a,b)=>a.b.min[k]+a.b.max[k]-b.b.min[k]-b.b.max[k])
 const mid=Math.floor(tris.length/2)
 node.l=build(tris.slice(0,mid));node.r=build(tris.slice(mid))
 return node
}
function refit(node) {
 if(node.ts){
  node.b.makeEmpty()
  for(const t of node.ts){
   t.b.copy(t.aBox).expandByPoint(t.a).expandByPoint(t.b0).expandByPoint(t.c)
   node.b.union(t.b)
  }
 }else{
  refit(node.l);refit(node.r)
  node.b.copy(node.l.b).union(node.r.b)
 }
}
const empty=box()
export function surface(mesh,label,staticMesh=false){
 const g=mesh.geometry,P=g.attributes.position,idx=g.index?.array??Array.from({length:P.count},(_,i)=>i)
 const vs=Array.from({length:P.count},(_,i)=>{const v=V();v.joint=region(mesh,i);return v})
 const tris=[]
 let root
 const state={label,vs,mesh,refresh,staticMesh}
 function refresh(){
   if(root&&staticMesh)return
   mesh.skeleton?.update()
   for(let i=0;i<vs.length;i++)mesh.getVertexPosition(i,vs[i]).applyMatrix4(mesh.matrixWorld)
   if(root){refit(root);return}
   for(let i=0;i<idx.length;i+=3){
     const a=vs[idx[i]],b=vs[idx[i+1]],c=vs[idx[i+2]]
     tris.push({a,b0:b,c,shape:new T.Triangle(a,b,c),b:box().setFromPoints([a,b,c]),aBox:empty})
   }
   root=state.root=build(tris)
 }
 refresh()
 return state
}
function line(a,b,tr){
 tmp.copy(b).sub(a)
 ray.set(a,tmp)
 if(!ray.intersectTriangle(tr.a,tr.b0,tr.c,false,pt))return false
 return a.distanceToSquared(pt)<=tmp.lengthSq()+1e-15
}
const contact=(s,t)=>line(s.a,s.b0,t)||line(s.b0,s.c,t)||line(s.c,s.a,t)
function lookup(A,B,hits){
 if(!A.b.intersectsBox(B.b))return
 if(A.ts&&B.ts){
  for(const a of A.ts)for(const b of B.ts){
   if(!a.b.intersectsBox(b.b))continue
   if(contact(a,b)||contact(b,a)){
    hits.count++
    hits.b.expandByPoint(pt)
    if(hits.sample)hits.sample(pt)
    hits.joints.add(a.a.joint)
    hits.to.add(b.a.joint)
   }
  }
  return
 }
 if(!A.ts&&(B.ts||(A.b.max.x-A.b.min.x+A.b.max.y-A.b.min.y+A.b.max.z-A.b.min.z>B.b.max.x-B.b.min.x+B.b.max.y-B.b.min.y+B.b.max.z-B.b.min.z))){
   lookup(A.l,B,hits);lookup(A.r,B,hits)
 }else{lookup(A,B.l,hits);lookup(A,B.r,hits)}
}
export function hit(a,b,sample=null){
 if(!a.root.b.intersectsBox(b.root.b))return
 const h={count:0,sample,b:box(),joints:new Set(),to:new Set()}
 lookup(a.root,b.root,h)
 if(h.count)return h
}
function d2(p,b){
 const x=max(0,p.x-b.max.x,b.min.x-p.x),y=max(0,p.y-b.max.y,b.min.y-p.y),z=max(0,p.z-b.max.z,b.min.z-p.z)
 return x*x+y*y+z*z
}
function near(p,node,best){
 if(d2(p,node.b)>=best.d)return
 if(node.ts){
  for(const t of node.ts){
   if(d2(p,t.b)>=best.d)continue
   const d=t.shape.closestPointToPoint(p,pt).distanceToSquared(p)
   if(d<best.d){best.d=d;best.p=p;best.q.copy(pt);best.joint=p.joint}
  }
 }else{
   const x=d2(p,node.l.b)<d2(p,node.r.b)
   near(p,x?node.l:node.r,best);near(p,x?node.r:node.l,best)
 }
}
export function distance(from,to,filter,limit=.31){
 const best={d:limit**2,q:V()}
 for(const s of from)for(const p of s.vs)if(!filter||filter(p.joint))for(const t of to)near(p,t.root,best)
 best.d=Math.sqrt(best.d)
 return best
}
