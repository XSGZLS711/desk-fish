// 铺头发要照着的几个时刻：她躺稳了头在哪，枕头、床单、被子、靠垫这时各是什么形状。存成 JSON 给 bake.py 用。
// 用真实的骨架和家具把动作走一遍，取停稳的那一刻。用法：node scenes.mjs 输出.json
import {writeFileSync} from 'node:fs'
import {glb,T} from '../../../motion/model-test.mjs'
import {layout} from '../../../layout.mjs'
import {floorY,planWalk} from '../../../navigation.mjs'
const {createMotion}=await import('../../../motion/index.mjs')
const {dressBed}=await import('../../../motion/studio/linens.mjs')
const {upholstery}=await import('../../../motion/upholstery.mjs')
const {SLIP}=await import('../../../motion/life/shoes.mjs')
const {bedVisit}=await import('../../../motion/life/bed.mjs')
const {SETTLE,firstTime,passes}=await import('../../../motion/life/asleep.mjs')
const {part,staticSet}=await import('../../../art/studio/index.mjs')
const {createSocial}=await import('@desk/room3d/social.mjs')
const load=async name=>{
  const {scene}=await glb(new URL(`../../../studio/models/${name}.glb`,import.meta.url))
  scene.updateMatrixWorld(true)
  return scene
}
const phone=(await glb('docs/blender/tripo/props/phone.glb')).scene.getObjectByName('Phone')
const video={site:'device',activity:'view',command:{activity:'view',id:1}}
// 从床前、窗前开始坐下去，脱鞋不算，过这么多秒取一次，都是停稳的时候：平躺着睡，翻到朝屋里侧着，仰着看平板，靠着看书。
const begin=1.7,aside=bedVisit.enter+firstTime('curl',begin)+passes.curl.long+SETTLE+.5,moments={
  sleep:{after:9,gesture:{name:'bed'}},
  turned:{after:aside,gesture:{name:'bed'}},
  tablet:{after:12.55,gesture:{name:'bed',variant:'tablet',job:video}},
  window:{after:8,gesture:{name:'window',variant:'read'}},
}
async function settle({after,gesture}){
  const model=await glb('docs/blender/tripo/standing/jiujiu-h35.glb'),parts={}
  for(const name of ['neck','eyes','fringe'])parts[name]=await load(name)
  const actor=createMotion({model,parts,scene:new T.Scene(),layout:{...layout,start:layout.spots[gesture.name]},planWalk,floorY,fringeInertia:true,
    social:(rig,pack)=>createSocial({rig,phone:phone.clone(),pack})})
  let state
  // 只有看平板时平板在手里。睡着时左臂在被子底下，手里要是还搂着平板，搭过肩膀的头发会铺在手背上，悬在被子上空。
  const things={tablet:gesture.variant==='tablet'?'hand':'desk',phone:'pocket'}
  for(let i=0;i<=(begin+SLIP+after)*60;i++)state=actor.update({time:i/60,things,gesture:{...gesture,at:begin,hold:true}})
  actor.root.updateMatrixWorld(true)
  const {bones,boneInverses}=actor.root.getObjectByName('03__中分与左鬓角').skeleton,i=bones.findIndex(b=>b.name==='Head')
  return {state,root:actor.root,head:bones[i].matrixWorld.clone().multiply(boneInverses[i]).toArray()}
}
// 这一片里的三角形，三个角的世界坐标连着排。
function triangles(root,[x0,z0,x1,z1],wanted=()=>true){
  const found={},p=[0,1,2].map(()=>new T.Vector3())
  root.traverse(o=>{
    if(!o.isMesh||!wanted(o))return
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
const bed=await load('bed'),out={}
const dress=dressBed({parts:{bed},layout,register(){}}),linen=()=>triangles(bed,berth,o=>o.name.startsWith('bed_'))
out.empty={things:linen()}
for(const name of ['sleep','turned','tablet']){
  const {state,root,head}=await settle(moments[name])
  dress({pose:state})
  bed.updateMatrixWorld(true)
  // 换下的旧长发不算。
  out[name]={head,cover:state.cover,things:linen(),body:triangles(root,berth,o=>o.isSkinnedMesh&&!/^(00|01|04|11|14|22)__/.test(o.name))}
}
// 靠垫照她靠着时的样子，坐垫照没人坐时的高度，免得头发跟着她坐出来的坑陷下去。
const seat=part(await load('bay'),'bay_Seat'),rests=['Indigo','Sailor'].map(name=>staticSet(part(seat,`bay_${name}Rest`)))
upholstery('window',[['indigo',rests[0]],['sailor',rests[1]]])((await settle(moments.window)).state)
out.window={rests:Object.assign({},...rests.map(rest=>triangles(rest,nook)))}
for(const rest of rests)rest.removeFromParent()
out.window.seat=triangles(seat,nook)
writeFileSync(process.argv[2],JSON.stringify(out))
