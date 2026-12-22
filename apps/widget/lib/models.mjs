/**
 * 三维啾啾和立体小屋运行时要用的私有模型（见 docs/ASSETS.md）。打包脚本和主进程共用这一份清单。
 * source 相对仓库根目录，packaged 相对包里的 app 目录。
 */
import fs from 'node:fs'
import path from 'node:path'

export const MODELS = Object.freeze([
  ...['standing/jiujiu-h35.glb', 'props/phone.glb', 'props/laptop.glb'].map((file) => ({
    source: `docs/blender/tripo/${file}`, packaged: `desktop3d/models/${file}`,
  })),
  { source: 'apps/widget/room3d/scene/room.glb', packaged: 'room3d/scene/room.glb' },
])

/** root 下缺了哪些模型。空文件也算缺。 */
export function missingModels(root, key) {
  return MODELS.map((model) => model[key]).filter((file) => !fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.size)
}
