// 把画室里载入整理好的人物网格存成 JSON，给 bake.py 用：静止姿势，人物模型自己的坐标。
// 不带新头发载入，所以旧长发还在。用法：node old.mjs 输出.json
import {writeFileSync} from 'node:fs'
import {glb,T} from '../../../motion/model-test.mjs'
import {layout} from '../../../layout.mjs'
import {floorY,planWalk} from '../../../navigation.mjs'
const {createMotion}=await import('../../../motion/index.mjs')
const parts={}
for(const name of ['neck','eyes','fringe'])parts[name]=(await glb(new URL(`../../../studio/models/${name}.glb`,import.meta.url))).scene
const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
const actor=createMotion({model,parts,scene:new T.Scene(),layout,planWalk,floorY,fringeInertia:true})
const pack=(kind,array)=>array&&Buffer.from(new kind(array).buffer).toString('base64')
// 顶点色在模型里是 0 到 65535 的整数，换回 0 到 1。
const plain=a=>a&&Array.from({length:a.count*a.itemSize},(_,i)=>a.getComponent(Math.floor(i/a.itemSize),i%a.itemSize))
const meshes={}
actor.root.traverse(o=>{
  // 只要头发、脸和衣服。编号是人物模型里原来的。
  if(!o.isMesh||!/^(\d\d__|额发)/.test(o.name))return
  const {index,attributes:{position,normal,color}}=o.geometry
  meshes[o.name]={position:pack(Float32Array,position.array),normal:pack(Float32Array,normal.array),
    color:pack(Float32Array,plain(color)),index:pack(Uint32Array,index.array)}
})
writeFileSync(process.argv[2],JSON.stringify(meshes))
