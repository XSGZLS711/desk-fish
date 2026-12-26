// 床上几份检查共用的量法。surfaces 是 motion/life/readproof/mesh.mjs 的 surface 做好的，布动过以后要先 refresh。
import {T} from '../motion/model-test.mjs'
const ray=new T.Ray(),spot=new T.Vector3(),normal=new T.Vector3(),down=new T.Vector3(0,-1,0)
/** 从 p 往 d 看，far 米以内最先碰到的布离多远。没碰到是 Infinity。 */
export function reach(surfaces,p,d,far=Infinity){
  ray.origin.copy(p);ray.direction.copy(d)
  let best=Infinity
  const seek=node=>{
    if(!ray.intersectsBox(node.b))return
    if(!node.ts){seek(node.l);seek(node.r);return}
    for(const t of node.ts)if(ray.intersectTriangle(t.a,t.b0,t.c,false,spot)){
      const k=spot.distanceTo(p)
      if(k>.0005&&k<far&&k<best)best=k
    }
  }
  for(const s of surfaces)seek(s.root)
  return best
}
const around=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],[.577,.577,.577]].map(d=>new T.Vector3(...d))
/** p 离这块网格的面最近多远，far 米以外都算 far。陷在里面时是负数：朝七个方向看，多半先碰到面的背面。 */
export function apart({root},p,far){
  let best=far
  const near=node=>{
    if(node.b.distanceToPoint(p)>=best)return
    if(!node.ts){
      const [a,b]=[node.l,node.r].sort((m,n)=>m.b.distanceToPoint(p)-n.b.distanceToPoint(p))
      near(a);near(b);return
    }
    for(const {shape} of node.ts)best=Math.min(best,shape.closestPointToPoint(p,spot).distanceTo(p))
  }
  near(root)
  if(best===far&&!root.b.containsPoint(p))return far
  const behind=around.filter(d=>{
    let first=Infinity,back=false
    ray.origin.copy(p);ray.direction.copy(d)
    const seek=node=>{
      if(!ray.intersectsBox(node.b))return
      if(!node.ts){seek(node.l);seek(node.r);return}
      for(const t of node.ts)if(ray.intersectTriangle(t.a,t.b0,t.c,false,spot)){
        const k=spot.distanceTo(p)
        if(k<first){first=k;back=t.shape.getNormal(normal).dot(d)>0}
      }
    }
    seek(root)
    return back
  })
  return behind.length>=5?-best:best
}
/** p 比它正下方最上面那层布高多少，陷进去是负数。 */
export const above=(surfaces,p)=>p.y-1.2+reach(surfaces,new T.Vector3(p.x,1.2,p.z),down)
/** meshes 上离 middle 横着不到 near 米的地方，每一小块朝下最低的那一点比底下的布高多少，从小到大排好。 */
export function gaps(meshes,middle,near,surfaces){
  const cells=new Map(),p=new T.Vector3()
  for(const mesh of meshes){
    mesh.skeleton.update()
    for(let j=0;j<mesh.geometry.attributes.position.count;j++){
      mesh.getVertexPosition(j,p).applyMatrix4(mesh.matrixWorld)
      if(Math.hypot(p.x-middle.x,p.z-middle.z)>near)continue
      const key=Math.round(p.x/.015)+','+Math.round(p.z/.015)
      if(!(cells.get(key)?.y<p.y))cells.set(key,p.clone())
    }
  }
  return [...cells.values()].map(q=>above(surfaces,q)).filter(Number.isFinite).sort((a,b)=>a-b)
}
