// 只在命令行测试中注册本地模块别名。载入原骨架和小鲸网格，不联网也不启动挂件。
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const source = process.env.DESK_ROOT || process.env.DESK_SOURCE
const project = source ? pathToFileURL(source + '/') : new URL('../../../', import.meta.url)
const actor = 'docs/blender/tripo/standing/jiujiu-h35.glb'
const widget = new URL('apps/widget/', project)
registerHooks({ resolve(key, context, next) {
  if (key === 'three') key = '@desk/spike3d/vendor/three.module.js'
  if (key==='three/addons/utils/BufferGeometryUtils.js') key='@desk/spike3d/vendor/BufferGeometryUtils.js'
  if (key.startsWith('@desk/')) key = new URL(key.slice(6), widget).href
  return next(key, context)
} })
export const T = await import('three')
const { GLTFLoader } = await import('@desk/spike3d/vendor/GLTFLoader.js')
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({width:128,height:128})
export async function glb(path) {
  const input = new URL(path, project)
  const override = path === actor ? process.env.DESK_ACTOR :
    input.pathname.endsWith('/studio/models/eyes.glb') ? process.env.STUDIO_EYES : undefined
  const bytes = readFileSync(override || input)
  const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  if ([...gltf.buffers, ...gltf.images ?? []].some(x=>x.uri)) throw Error('只读内嵌模型')
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
}
export const model = await glb(actor)
export async function oldScene() {
  const {placeCompanion}=await import('@desk/room3d/actor/companion.mjs')
  const {scene} = await glb('apps/widget/room3d/scene/room.glb')
  placeCompanion(scene)
  scene.getObjectByName('鲸鱼软墩').position.set(.3,0,2.13)
  scene.updateMatrixWorld(true)
  return scene
}
export function vertices(obj,visit){
  obj.updateWorldMatrix(true,false)
  obj.skeleton?.update()
  const p = new T.Vector3(), {position,skinWeight:w,skinIndex:i}=obj.geometry.attributes
  for(let j=0;j<position.count;j++){
    let k=0
    if(w)for(let l=1;l<4;l++)if(w.getComponent(j,l)>w.getComponent(j,k))k=l
    visit(obj.getVertexPosition(j,p).applyMatrix4(obj.matrixWorld),w&&obj.skeleton.bones[i.getComponent(j,k)].name,j)
  }
}
