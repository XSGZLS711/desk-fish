// 命令行测试用的模块别名，和 build.mjs、房间页的导入表指向同一批文件。不读模型，没有私有素材也能用。
import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
const source = process.env.DESK_ROOT || process.env.DESK_SOURCE
export const project = source ? pathToFileURL(source + '/') : new URL('../../../', import.meta.url)
const widget = new URL('apps/widget/', project)
registerHooks({ resolve(key, context, next) {
  if (key === 'three') key = '@desk/spike3d/vendor/three.module.js'
  if (key==='three/addons/utils/BufferGeometryUtils.js') key='@desk/spike3d/vendor/BufferGeometryUtils.js'
  if (key.startsWith('@desk/')) key = new URL(key.slice(6), widget).href
  return next(key, context)
} })
