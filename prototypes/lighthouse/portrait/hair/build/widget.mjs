// 把挂件那头长发存成 JSON，给 bake.py 用：静止姿势，人物模型自己的坐标。
// raw 是模型里原来的位置，position 是挂件载入时梳好的位置。用法：node widget.mjs 输出.json
import {writeFileSync} from 'node:fs'
import {glb} from '../../../motion/model-test.mjs'
const {shapeHair}=await import('@desk/desktop3d/hair.mjs')
const {scene}=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
const pack=(kind,array)=>Buffer.from(new kind(array).buffer).toString('base64')
// 顶点色在模型里是 0 到 65535 的整数，换回 0 到 1。
const plain=a=>Array.from({length:a.count*a.itemSize},(_,i)=>a.getComponent(Math.floor(i/a.itemSize),i%a.itemSize))
const meshes={}
scene.traverse(o=>{
  if(!/^(00|01|04|11|14|22)__/.test(o.name))return
  const {geometry:g}=o,raw=pack(Float32Array,g.attributes.position.array)
  shapeHair(o)
  const {index,attributes:{position,normal,color}}=g
  meshes[o.name]={raw,position:pack(Float32Array,position.array),normal:pack(Float32Array,normal.array),
    color:pack(Float32Array,plain(color)),index:pack(Uint32Array,index.array)}
})
writeFileSync(process.argv[2],JSON.stringify(meshes))
