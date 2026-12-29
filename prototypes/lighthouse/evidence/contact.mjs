// 在样屋的实际坐具和角色上核验落座、承重和回弹。图像由 Node 占位，全部接触几何用实物。
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const base=pathToFileURL((process.env.SAMPLE_ROOT??process.cwd())+'/')
const get=p=>import(new URL(p,base))
const {model,T,glb}=await get('motion/model-test.mjs')
const {createMotion}=await get('motion/index.mjs')
const {layout}=await get('layout.mjs')
const {floorY,planWalk}=await get('navigation.mjs')
const {attachStudio}=await get('art/studio/index.mjs')
const scene=new T.Scene()
const parts={bay:(await glb(new URL('studio/models/bay.glb',base))).scene}
scene.add(parts.bay)
scene.updateMatrixWorld(true)
const actor=createMotion({scene,model,parts,layout:{...layout,start:layout.spots.window},floorY,planWalk})
const art=attachStudio({parts,scene,layout,register(){}})
const before=[],all=[]
parts.bay.getObjectByName('bay_Seat').traverse(o=>{
 if(o.isMesh){
  const p=o.geometry.attributes.position
  before.push(p.array.slice());all.push(p)
 }
})
function offsets(){
 let min=0,max=0
 for(let i=0;i<all.length;i++){
  const v=all[i].array,base=before[i]
  for(let j=1;j<v.length;j+=3){const diff=v[j]-base[j];min=Math.min(min,diff);max=Math.max(max,diff)}
 }
 return [min,max].map(v=>Math.round(v*1e5)/100+0)
}
const report=[]
for(let i=0;i<=40*60;i++){
 const time=i/60,gesture=time<21.82?{name:'window',at:0,until:21.4,hold:true}:null
 const pose=actor.update({time,gesture})
 art.update({time,dt:1/60,pose});scene.updateMatrixWorld(true)
 if([2.1,3.55,6,8.5,18.5,24,28,30,32,40].includes(time)){
  const [min,max]=offsets()
  report.push({time,phase:pose.phase,min,max,mm:Math.round((pose.support?.sink??0)*1e3)})
 }
}
console.log(report)
assert.equal(report[0].min,0)
assert.ok(report[3].min < -12,'窗垫承重时，原位网格应局部压入至少 12 mm')
assert.ok(report[3].max>0,'窗垫周围有回鼓或靠垫回弹')
// 人走了先鼓回来一大半，剩下的几毫米再慢慢鼓满。
assert.ok(report[8].min>-6,'离开一秒多还瘪着')
assert.equal(report.at(-1).min,0)
