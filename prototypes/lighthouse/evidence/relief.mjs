// 实物的高低图。把几块网格朝一个方向压平，隔四毫米记下最外面和最里面各在哪，用来量头发有没有切进枕头、被子、靠垫。
import {T} from '../motion/model-test.mjs'
const {min,max,floor,ceil,abs}=Math
const STEP=.004,NONE=-9
// view 把世界坐标改成图上的横、竖，和朝外多远。区域外的三角形不要。返回一点陷进去多深，不大于零就是在外面。
// hollow 为真时，比最里面还靠里的不算，那是从底下过去了。
export function relief(meshes,view,[u0,v0,u1,v1],{hollow=false}={}){
  const columns=ceil((u1-u0)/STEP)+1,rows=ceil((v1-v0)/STEP)+1,top=new Float32Array(columns*rows).fill(NONE),low=new Float32Array(columns*rows).fill(-NONE)
  const [a,b,c]=[0,1,2].map(()=>new T.Vector3())
  for(const mesh of meshes){
    const {index,attributes:{position}}=mesh.geometry,at=new Float32Array(3*position.count)
    mesh.updateWorldMatrix(true,false)
    for(let i=0;i<position.count;i++)view(mesh.getVertexPosition(i,a).applyMatrix4(mesh.matrixWorld)).toArray(at,3*i)
    for(let t=0;t<(index?.count??position.count);t+=3){
      [a,b,c].forEach((p,k)=>p.fromArray(at,3*(index?.getX(t+k)??t+k)))
      const d=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y)
      if(abs(d)<1e-12)continue
      const i0=max(0,ceil((min(a.x,b.x,c.x)-u0)/STEP)),i1=min(columns-1,floor((max(a.x,b.x,c.x)-u0)/STEP))
      const j0=max(0,ceil((min(a.y,b.y,c.y)-v0)/STEP)),j1=min(rows-1,floor((max(a.y,b.y,c.y)-v0)/STEP))
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=u0+i*STEP-a.x,y=v0+j*STEP-a.y,s=(x*(c.y-a.y)-(c.x-a.x)*y)/d,r=((b.x-a.x)*y-x*(b.y-a.y))/d
        if(s<-.001||r<-.001||s+r>1.001)continue
        const w=a.z+s*(b.z-a.z)+r*(c.z-a.z),k=j*columns+i
        top[k]=max(top[k],w);low[k]=min(low[k],w)
      }
    }
  }
  // 四角都盖着才算，边上差不到一格。
  return p=>{
    const {x,y,z}=view(p),i=floor((x-u0)/STEP),j=floor((y-v0)/STEP)
    if(i<0||j<0||i>=columns-1||j>=rows-1)return 0
    const k=j*columns+i,four=[k,k+1,k+columns,k+columns+1],deep=min(...four.map(k=>top[k]))-z
    return deep>0&&hollow&&z<max(...four.map(k=>low[k]))?0:deep
  }
}
