// 用真实动作轨迹测发尖。关闭动作的对照仍然使用相同的形态键与几何。
import {glb,T} from '../../../motion/model-test.mjs'
import assert from 'node:assert/strict'
const {act}=await import('./scene.mjs')
const {braid}=await import('./inertia.mjs')
export const parse=id=>glb(id==='actor'?'docs/blender/tripo/standing/jiujiu-h35.glb':new URL('../../../studio/models/'+id+'.glb',import.meta.url))
export const make=kind=>act(new T.Scene(),parse,kind)
export function groups(part){
  let base=0
  const result={}
  part.traverse(o=>{
    if(!o.isMesh||o.name==='fringe_Whispers')return
    const key=o.name.slice('fringe_'.length)
    const {position:p,uv}=o.geometry.attributes
    let tip=0
    for(let i=1;i<p.count;i++)if(uv.getY(i)<uv.getY(tip))tip=i
    result[key]={first:base,count:p.count,tip:tip+base,spec:braid[key],uv}
    base+=p.count
  })
  return result
}
const target=new T.Vector3(),raw=new T.Vector3()
export function tipDelta(a,idx){
  const p=a.original.attributes.position
  return a.hair.getVertexPosition(idx,target).applyMatrix4(a.hair.matrixWorld)
    .applyMatrix4(a.basis().invert()).sub(raw.fromBufferAttribute(p,idx)).multiplyScalar(200).clone()
}
export function round(n){return +n.toFixed(5)}
export const evaluate=async(kind,hz,duration)=>{
  const a=await make(kind),rows=[],tabs=groups(a.parts.fringe)
  const tips=['Forelock','PartedSilk','WestWhisper','WestVeil','EastLight']
  const dt=1/hz
  for(let i=0;i<=Math.round(duration*hz);i++){
    const t=i*dt,pose=a.advance(t,dt)
    const v=tips.map(k=>tipDelta(a,tabs[k].tip))
    const mm=v.map(p=>round(p.length()))
    rows.push({t:round(t),frame:i,phase:pose.phase,max:Math.max(...mm),dx:v.map(p=>round(p.x)),mm,points:v.map(p=>p.toArray()),weights:a.state.slice()})
    assert(Math.max(...mm)<20)
  }
  return rows
}
