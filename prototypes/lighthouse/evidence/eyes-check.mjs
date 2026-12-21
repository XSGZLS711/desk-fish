// 原生面部与网页蒙皮桥接检查。按拓扑找到眼缘，确认与脸颊同点；不依赖渲染分辨率。
import assert from 'node:assert/strict'
process.env.PORTRAIT='1'
const {go,actor,T,V}=await import('../motion/life/readproof/rig.mjs')
const meshes={}
actor.root.traverseVisible(o=>{if(o.userData.portrait)meshes[o.userData.portrait]=o})
const rows=[]
const p=meshes.Cheek.geometry.attributes.position
const key=(v,i)=>[v.getX(i),v.getY(i),v.getZ(i)].map(t=>t.toFixed(6)).join('/')
const face=new Map()
for(let i=0;i<p.count;i++)face.set(key(p,i),i)
const edges={}
for(const side of ['Left','Right']){
 const m=meshes[side],g=m.geometry
 const lines=new Map(),index=g.index.array
 for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
   const a=index[i+j],b=index[i+(j+1)%3],k=Math.min(a,b)*10000+Math.max(a,b)
   lines.set(k,(lines.get(k)||0)+1)
 }
 const boundary=new Set()
 for(const [k,count] of lines)if(count===1){boundary.add(Math.floor(k/10000));boundary.add(k%10000)}
 assert.equal(boundary.size,164)
 edges[side]=[...boundary].map(i=>[i,face.get(key(g.attributes.position,i))])
 assert.ok(edges[side].every(([,j])=>j!=null))
}
function check(t,name,areas=false){
 const head=meshes.Cheek
 const row={t,name,closure:head.morphTargetInfluences[0]+head.morphTargetInfluences[4]}
 const v=V(),u=V()
 for(const side of ['Left','Right']){
  const eye=meshes[side]
  const err=Math.max(...edges[side].map(([a,b])=>eye.getVertexPosition(a,v).applyMatrix4(eye.matrixWorld).distanceTo(head.getVertexPosition(b,u).applyMatrix4(head.matrixWorld))*1000))
  assert.ok(err<.0001,'眼缘存在缝隙 '+err)
  row[side]=err
  if(areas){
   const g=eye.geometry,id=g.index.array
   const pt=Array.from({length:g.attributes.position.count},(_,i)=>eye.getVertexPosition(i,V()).applyMatrix4(eye.matrixWorld))
   let area=0
   for(let i=0;i<id.length;i+=3)
     area+=v.subVectors(pt[id[i+1]],pt[id[i]]).cross(u.subVectors(pt[id[i+2]],pt[id[i]])).length()*.5e6
   row[side+'MM2']=area
   if(row.closure>.99999)assert.ok(area<.006,'闭合时虹膜未收拢 '+area)
   if(!row.closure)assert.ok(area>2100,'睁眼时眼白被压扁')
  }
 }
 rows.push(row)
}
for(let k=0;k<=1896;k++){
 const state=go(k/60,1/60,21.4)
 if(k%2===0)check(k/60,state.phase)
}
for(let i=-1;i<=4;i++){
 for(const m of Object.values(meshes)){m.morphTargetInfluences.fill(0);if(i>=0)m.morphTargetInfluences[i]=1}
 check(null,['原形','闭合','微笑','张大','读书','笑眯'][i+1],true)
}
console.log(JSON.stringify({frames:949,eyes:2,perEyeBoundary:164,maxMM:Math.max(...rows.map(v=>Math.max(v.Left,v.Right))),keys:rows.slice(-6)},null,2))
