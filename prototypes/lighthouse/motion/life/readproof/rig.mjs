// 本地纯几何重放。模型与骨骼来自被测目录，图像只解码占位，不替换顶点、蒙皮或坐垫变形。
import {pathToFileURL} from 'node:url'
export const base=process.env.SAMPLE_ROOT?pathToFileURL(process.env.SAMPLE_ROOT+'/'):new URL('../../../',import.meta.url)
export const read=k=>import(new URL(k,base))
export const {model,T,glb,vertices}=await read('motion/model-test.mjs')
const {layout}=await read('layout.mjs')
const {floorY,planWalk}=await read('navigation.mjs')
const {createMotion}=await read('motion/index.mjs')
const {attachStudio}=await read('art/studio/index.mjs')
export const parts={},scene=new T.Scene(),V=(...a)=>new T.Vector3(...a)
for(const n of ['neck','bay',...(process.env.PORTRAIT==='1'?['eyes','fringe']:[])]){
  parts[n]=(await glb(new URL('studio/models/'+n+'.glb',base))).scene
  scene.add(parts[n])
}
scene.updateMatrixWorld(true)
export const seats=[]
parts.bay.traverse(o=>{if(o.isMesh&&/^bay_(SeatCloth|Pillow|Stripe|SeatCover|DoubleWeave|FoldBack|SideStitch|Seam|Bolster|Herringbone|Selvedge|Check|Striped|Cushion)/.test(o.name)){
 const seat=new T.Mesh(o.geometry.clone(),o.material)
 seat.name=o.name
 seat.geometry.applyMatrix4(o.matrixWorld)
 seats.push(seat)
}})
export const actor=createMotion({scene,model,parts,layout:{...layout,start:layout.spots.window},floorY,planWalk})
export const art=attachStudio({parts,scene,layout,register(){}})
export const book=parts.bay.getObjectByName('bay_Book')
export const bone=n=>actor.root.getObjectByName(n)
export const world=n=>bone(n).getWorldPosition(V())
export const quat=n=>bone(n).getWorldQuaternion(new T.Quaternion())
export const relative=p=>book.worldToLocal(p.clone())
export const region=(mesh,i)=>{
  const {skinIndex:s,skinWeight:w}=mesh.geometry.attributes
  if(!s)return 'static'
  let k=0
  for(let j=1;j<4;j++)if(w.getComponent(i,j)>w.getComponent(i,k))k=j
  return mesh.skeleton.bones[s.getComponent(i,k)].name
}
export const go=(time,dt=1/60,cut=Infinity,hold=true,stillSeat=false)=>{
 const pose=actor.update({time,dt,gesture:time<cut+.42?{name:'window',variant:'rain',at:0,until:cut,hold}:null})
 art.update({time,pose:stillSeat?{...pose,support:null}:pose})
 scene.updateMatrixWorld(true)
 return pose
}
export const mm=a=>Number((a*1e3).toFixed(2))
export const fmt=p=>p.toArray().map(mm).join(',')
export const deg=(a,b)=>Number((a.angleTo(b)*180/Math.PI).toFixed(2))
export function wrist(side){
 const h=world('Hand'+side),e=world('Forearm'+side),a=world('UpperArm'+side),index=world('Middle01'+side)
 return {h,e,a,index,elbow:deg(h.clone().sub(e),a.clone().sub(e)),wrist:deg(index.clone().sub(h),h.clone().sub(e))}
}
