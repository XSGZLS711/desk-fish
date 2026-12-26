// 只替换浏览器画布入口，使用项目同版 Three.js，模块别名和别的测试同一份。
import '../../motion/alias.mjs'
export const T=await import('three')
T.TextureLoader.prototype.loadAsync=async()=>new T.Texture()
