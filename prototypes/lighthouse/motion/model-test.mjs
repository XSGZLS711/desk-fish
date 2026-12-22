// 只在命令行测试中载入原骨架和小鲸网格，不联网也不启动挂件。
import { readFileSync } from 'node:fs'
import { project } from './alias.mjs'
const actor = 'docs/blender/tripo/standing/jiujiu-h35.glb'
export const T = await import('three')
const { GLTFLoader } = await import('@desk/spike3d/vendor/GLTFLoader.js')
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({width:128,height:128})
// 译稿的信头和字画在画布上。这里只量几何，画笔落空即可。
const brush = new Proxy({}, { get: () => () => {}, set: () => true })
globalThis.document = { createElement: () => ({ getContext: () => brush }) }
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
