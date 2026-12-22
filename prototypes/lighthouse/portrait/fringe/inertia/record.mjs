// 只记录 03 的额发。窗边动作每 1/60 秒推进，沿用取还书录制的原始角色、时间和离座触发。
// 25 件网格不重建。每束只输出位置、横向及前后增量，局部坐标换为 Blender 的 (x,-z,y)。
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const dir=process.argv[2]
if(!dir)throw Error('需指定 03 取还书采样的临时目录')
process.env.PORTRAIT='1'
const {actor,parts,go}=await import('../../../motion/life/readproof/rig.mjs')
const {trial,braid,keys}=await import('./inertia.mjs')
const hair=actor.root.getObjectByName('额发 · 梳理')
const standalone=hair.userData.follow?null:trial(hair,parts.fringe)
const {position:p}=hair.geometry.attributes,targets=hair.geometry.morphAttributes.position
assert.deepEqual(targets.map(t=>t.name),keys)
const frames=[],shapes=[],arrays=[]
let first=0
const xyz=(a,i)=>[a.getX(i),-a.getZ(i),a.getY(i)]
parts.fringe.traverse(o=>{
  if(!o.isMesh||o.name==='fringe_Whispers')return
  const name=o.name.slice('fringe_'.length)
  const spec=braid[name],count=o.geometry.attributes.position.count
  if(spec){
    const [j]=spec
    const data=new Float32Array(9*count)
    for(let v=0;v<count;v++){
      const i=v+first
      data.set(xyz(p,i),9*v)
      data.set(xyz(targets[j],i),9*v+3)
      data.set(xyz(targets[j+1],i),9*v+6)
      for(const key of [2-j,3-j])assert.deepEqual(xyz(targets[key],i),[0,-0,0])
    }
    shapes.push({name,count,j})
    arrays.push(Buffer.from(data.buffer))
  }
  first+=count
})
assert.equal(first,21659)
assert.equal(shapes.length,16)
for(let i=0;i<=1896;i++){
  const time=i/60
  go(time,1/60,21.4,true)
  standalone?.follow(time)
  if(i%2===0)frames.push(hair.morphTargetInfluences.slice())
}
assert.equal(frames.length,949)
assert.deepEqual(frames[0],[0,0,0,0])
assert(frames.every(row=>row.length===4&&row.every(v=>Number.isFinite(v)&&Math.abs(v)<=1)))
assert(frames.some(row=>row.some(v=>Math.abs(v)>.5)))
const header={version:1,fps:30,cut:21.4,shapes,keys,frames}
mkdirSync(dir,{recursive:true})
writeFileSync(join(dir,'fringe.bin'),Buffer.concat(arrays))
writeFileSync(join(dir,'fringe.json'),JSON.stringify(header))
console.log('额发录制完成',shapes.length,'件',frames.length,'帧',arrays.reduce((n,a)=>n+a.length,0),'字节')
standalone?.dispose()
