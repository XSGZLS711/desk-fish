/** 在 Node 里打开三维模型。手臂的皮肤是一张图，这里不解码图片，用一张空图代替，只量几何。 */
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'

// 弹簧骨按 three 这个名字找三维库，和两个页面里的导入表指向同一份。要先登记好才能载入 pose.mjs。
const three = new URL('../spike3d/vendor/three.module.js', import.meta.url).href
registerHooks({ resolve: (name, context, next) => next(name === 'three' ? three : name, context) })
/** 给模型摆姿势的那一份代码。 */
export const { seated } = await import('../desktop3d/pose.mjs')

globalThis.self ??= globalThis
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 })

/** name 是 docs/blender/tripo 下的路径，不写扩展名。 */
export async function open(name = 'standing/jiujiu-h35') {
  const bytes = readFileSync(new URL('../../../docs/blender/tripo/' + name + '.glb', import.meta.url))
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
}
