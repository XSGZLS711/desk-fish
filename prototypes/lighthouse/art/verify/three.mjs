// 只替换浏览器画布入口，使用项目同版 Three.js。
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
const root=process.env.DESK_SOURCE?pathToFileURL(process.env.DESK_SOURCE+'/'):new URL('../../../../',import.meta.url)
const vendor=new URL('apps/widget/spike3d/vendor/',root)
registerHooks({resolve(s,context,next){
  if(s==='three'||s.includes('BufferGeometryUtils.js'))return {url:new URL(s==='three'?'three.module.js':'BufferGeometryUtils.js',vendor).href,shortCircuit:true}
  if(s.endsWith('.jpg'))return {url:'data:text/javascript,export default "stub"',shortCircuit:true}
  return next(s,context)
}})
export const T=await import('three')
T.TextureLoader.prototype.loadAsync=async()=>new T.Texture()
