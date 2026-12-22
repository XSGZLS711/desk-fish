// 只把图片解码换为占位，借原生 GLB 绒腹实物网格向下探测弧形软墩的接触区。
import {T,glb} from '../motion/model-test.mjs'
import {layout} from '../layout.mjs'
import assert from 'node:assert/strict'
const {attachStudio}=await import('../motion/studio/index.mjs')
const plush=(await glb(new URL('../studio/models/plush.glb',import.meta.url))).scene
const find=n=>plush.getObjectByName('plush_'+n)
const pad=find('TuftedTop'),belly=find('Breast')
plush.updateMatrixWorld(true)
const {update}=attachStudio({parts:{plush},layout,register(){}})
const yAxis=new T.Vector3(0,-1,0),probe=new T.Raycaster()
function gap(mesh){
 const p=mesh.geometry.attributes.position
 const v=new T.Vector3(),probePoint=new T.Vector3()
 let min=Infinity,count=0,a=Infinity,b=-Infinity,c=Infinity,d=-Infinity
 for(let i=0;i<p.count;i+=mesh===belly?13:3){
   v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld)
   if(v.y>.402)continue
   probe.set(probePoint.set(v.x,.47,v.z),yAxis)
   const anchor=probe.intersectObject(pad,false)[0]?.point
   if(!anchor)continue
   const delta=v.y-anchor.y;min=Math.min(min,delta)
   if(delta>.0015)continue
   count++
   a=Math.min(a,v.x);b=Math.max(b,v.x);c=Math.min(c,v.z);d=Math.max(d,v.z)
 }
 return {gapMM:+(min*1000).toFixed(3),contact:count,x:count?Math.round((b-a)*1000):0,z:count?Math.round((d-c)*1000):0}
}
const reports=[]
for(const [time,touch] of [[0,0],[.15,1],[1.1,0]]){
 update({time,pose:{touch}});plush.updateMatrixWorld(true)
 const row=[belly,find('LeftMitten'),find('RightMitten')].map(gap)
 console.log({time,touch,belly:row[0],fins:row.slice(1)})
 reports.push(row)
}
assert.deepEqual(reports[0],reports.at(-1))
for(const [base,...fins] of reports){
 assert.ok(base.gapMM>=-2&&base.gapMM<1&&base.x>75&&base.z>70)
 assert.ok(fins.every(f=>f.gapMM>=-2))
 if(base===reports[0][0])assert.ok(fins[1].gapMM<2)
}
