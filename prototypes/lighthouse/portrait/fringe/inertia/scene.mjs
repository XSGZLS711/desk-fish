// 单独的蒙皮试验台。由同一个实例提供原版和形变态，临时清空四个权重即可同帧复核。
import * as T from 'three'
import {trial} from './inertia.mjs'
import {createMotion} from '../../../motion/index.mjs'
import {layout} from '../../../layout.mjs'
import {planWalk,floorY} from '../../../navigation.mjs'

export async function act(scene,parse,kind){
  const parts={}
  for(const name of ['fringe','eyes','neck'])parts[name]=(await parse(name)).scene
  const model=await parse('actor')
  const track=kind==='track',read=track||kind==='read'
  const gesture=read?{name:'window',variant:'rain',at:0,hold:true,until:track?21.4:Infinity}
    :kind==='nod'?{name:'notice',at:0,until:.78}:{name:'wave',cameraYaw:.84,at:0}
  const map=read?{...layout,start:layout.spots.window}:layout
  const actor=createMotion({model,scene,parts,layout:map,planWalk,floorY,painting:false})
  const {root}=actor
  const hair=root.getObjectByName('额发 · 梳理')
  const original=hair.geometry
  const motion=trial(hair,parts.fringe)
  const state=hair.morphTargetInfluences
  const sk=hair.skeleton,h=sk.bones.findIndex(o=>o.name==='Head')
  const basis=()=>sk.bones[h].matrixWorld.clone().multiply(sk.boneInverses[h])
  const advance=(time,dt)=>{
    const at=kind==='stop'?Math.min(time,.3):time
    const lookAt=kind==="nod"?new T.Vector3(.342,.02,.575):null
    const pose=actor.update({time:at,dt,gesture:track&&at>=21.4+.42?null:gesture,lookAt})
    hair.userData.follow(time)
    return pose
  }
  const variants=fn=>{
    const values=state.slice()
    try{
      state.fill(0)
      const still=fn()
      state.splice(0,4,...values)
      return [still,fn()]
    }finally{state.splice(0,4,...values)}
  }
  return {root,parts,hair,motion,original,state,basis,advance,variants}
}
