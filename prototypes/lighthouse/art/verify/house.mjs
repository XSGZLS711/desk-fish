// 测试里照主程序那样把整间屋子装起来：读十个实际 GLB，挂上点得到的东西，给出每一格怎么更新。
// Node 里没有画布和纹理解码，画笔都落空，只看几何。不启动应用，不改动源文件。
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {T} from './three.mjs'
import {project} from '../../motion/alias.mjs'
// 它也替换了画布，要先载入，下面那支什么都能画的画笔才算数。
import {glb} from '../../motion/model-test.mjs'
import {layout} from '../../layout.mjs'
const vendor=new URL('apps/widget/spike3d/vendor/GLTFLoader.js',project)
registerHooks({resolve(spec,ctx,next){
  if(spec==='three/addons/loaders/GLTFLoader.js')return {url:vendor.href,shortCircuit:true}
  return next(spec,ctx)
}})
const dummy=new Proxy({getImageData:()=>({data:[]})},{get:(o,k)=>o[k]||(()=>dummy)})
global.self=global
global.document={createElement:()=>({getContext:()=>dummy})}
global.Path2D=class{constructor(){return dummy}}
global.createImageBitmap=async()=>({width:32,height:32})
const {room}=await import('../../studio/load.mjs')
const {livingObjects}=await import('../../activity/objects.mjs')
export {T,glb,layout}
export const scene=new T.Scene(),camera=new T.PerspectiveCamera(47,1,.025,160)
const records=[]
function assets(k){
  const input=k==='eyes'&&process.env.STUDIO_EYES
    ? process.env.STUDIO_EYES
    : process.env.STUDIO_VERIFY?process.env.STUDIO_VERIFY+'/'+k+'.glb':new URL('../../studio/models/'+k+'.glb',import.meta.url)
  const buf=readFileSync(input)
  return buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)
}
export const art=await room({scene,assets,layout,register:(object,key,opt)=>records.push({object,key,opt})})
export const objects=livingObjects(scene,records)
/** 点哪个名字会点到的那几样东西。 */
export const by=name=>records.filter(e=>e.key===name).map(e=>e.object)
export const find=name=>{const o=scene.getObjectByName(name);assert(o,'找不到 '+name);return o}
export function update(time,pose={},{weather={sunset:0,night:0,rain:1},windowRain=false,gesture,dt=.5}={}){
  const frame={time,pose,weather,windowRain,stars:2,camera,gesture,dt}
  art.update(frame);objects.update(frame)
  scene.updateMatrixWorld(true)
}
