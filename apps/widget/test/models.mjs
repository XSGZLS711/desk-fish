/** 在 Node 里打开三维模型。手臂的皮肤是一张图，这里不解码图片，用一张空图代替，只量几何。 */
import { readFileSync } from 'node:fs'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'

globalThis.self ??= globalThis
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 })

/** name 是 docs/blender/tripo 下的路径，不写扩展名。 */
export async function open(name = 'standing/jiujiu-h35') {
  const bytes = readFileSync(new URL('../../../docs/blender/tripo/' + name + '.glb', import.meta.url))
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
}
