// 头发要让开的几面：床上没人时、她躺稳时、往屋里翻过一点头时的枕头、床单和被子，飘窗的坐垫和靠垫。存成 JSON 给 bake.py 用。
// 用真实的骨架和家具把动作走一遍，取停稳的那一刻。用法：node scenes.mjs 输出.json
import {writeFileSync} from 'node:fs'
import {glb,T} from '../../../motion/model-test.mjs'
import {layout} from '../../../layout.mjs'
import {floorY,planWalk} from '../../../navigation.mjs'
const {createMotion}=await import('../../../motion/index.mjs')
const {dressBed}=await import('../../../motion/studio/linens.mjs')
const {upholstery}=await import('../../../motion/upholstery.mjs')
const {part,staticSet}=await import('../../../art/studio/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const load=async name=>{
  const {scene}=await glb(new URL(`../../../studio/models/${name}.glb`,import.meta.url))
  scene.updateMatrixWorld(true)
  return scene
}
const phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
// 从床前、窗前开始坐下去，过这么多秒取一次。
const begin=1.7
async function settle(after,gesture){
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb')
  const actor=createMotion({model,parts:{neck:await load('neck')},scene:new T.Scene(),layout:{...layout,start:layout.spots[gesture.name]},planWalk,floorY,
    social:(rig,pack)=>createSocial({rig,phone:phone.clone(),pack})})
  let state
  for(let i=0;i<=(begin+after)*60;i++)state=actor.update({time:i/60,things:{tablet:'hand',phone:'pocket'},gesture:{...gesture,at:begin,hold:true}})
  return state
}
// 这一片里的三角形，三个角的世界坐标连着排。
function triangles(root,[x0,z0,x1,z1]){
  const found={},p=[0,1,2].map(()=>new T.Vector3())
  root.traverse(o=>{
    if(!o.isMesh)return
    const {index,attributes:{position}}=o.geometry,out=found[o.name]??=[]
    o.skeleton?.update()
    for(let i=0;i<(index?.count??position.count);i+=3){
      p.forEach((v,k)=>o.getVertexPosition(index?.getX(i+k)??i+k,v).applyMatrix4(o.matrixWorld))
      if(p.some(v=>v.x>x0&&v.x<x1&&v.z>z0&&v.z<z1))for(const v of p)out.push(v.x,v.y,v.z)
    }
  })
  return Object.fromEntries(Object.entries(found).filter(([,xyz])=>xyz.length).map(([name,xyz])=>[name,Buffer.from(Float32Array.from(xyz).buffer).toString('base64')]))
}
const berth=[1.1,-1.1,2.75,.7],nook=[-1.35,-2.75,.1,-1.3]
const bed=await load('bed'),dress=dressBed({parts:{bed},layout,register(){}}),out={empty:triangles(bed,berth)}
for(const [name,after] of [['sleep',9],['turned',19]]){
  dress({pose:await settle(after,{name:'bed'})})
  bed.updateMatrixWorld(true)
  out[name]=triangles(bed,berth)
}
// 靠垫照她靠着时的样子，坐垫照没人坐时的高度，免得头发跟着她坐出来的坑陷下去。
const seat=part(await load('bay'),'bay_Seat'),rests=['Indigo','Sailor'].map(name=>staticSet(part(seat,`bay_${name}Rest`)))
upholstery('window',[['indigo',rests[0]],['sailor',rests[1]]])(await settle(8,{name:'window',variant:'read'}))
out.rests=Object.assign({},...rests.map(rest=>triangles(rest,nook)))
for(const rest of rests)rest.removeFromParent()
out.seat=triangles(seat,nook)
writeFileSync(process.argv[2],JSON.stringify(out))
