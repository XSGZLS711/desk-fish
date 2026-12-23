/**
 * 三维啾啾和灯塔房间运行时要用的私有素材（见 docs/ASSETS.md）。打包脚本和主进程共用这一份清单。
 * source 相对仓库根目录，packaged 相对包里的 app 目录。
 */
import fs from 'node:fs'
import path from 'node:path'

const room = ['bay', 'tower', 'coast', 'desk', 'plush', 'bed', 'neck', 'eyes', 'fringe', 'hair'].map((name) => `studio/models/${name}.glb`)
export const MODELS = Object.freeze([
  ...['standing/jiujiu-h35.glb', 'props/phone.glb', 'props/laptop.glb'].map((file) => ({
    source: `docs/blender/tripo/${file}`, packaged: `desktop3d/models/${file}`,
  })),
  ...[...room, 'art/oak.jpg', 'art/rug.jpg', 'reflection-data.mjs'].map((file) => ({
    source: `prototypes/lighthouse/${file}`, packaged: `lighthouse/${file}`,
  })),
])

/** root 下缺了哪些素材。空文件也算缺。 */
export function missingModels(root, key) {
  return MODELS.map((model) => model[key]).filter((file) => !fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.size)
}
