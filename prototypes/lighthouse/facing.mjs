// 屋里十盏灯，每个像素都要挨个算漫反射、高光和影子。背着灯的面、灯照不到的地方，算出来本来就是零。
// 先看朝向和照度，是零就跳过，画面不变。太阳的影子一个像素要取二十五次贴图，省得最多。
import * as T from 'three'
const plain=T.ShaderChunk.lights_fragment_begin
const each=/(get(?:Point|Spot|Directional)LightInfo\([^;]*;)([\s\S]*?)(RE_Direct\([^;]*;)/g
const lit='if(directLight.visible&&max(dot(geometryNormal,directLight.direction),dot(geometryClearcoatNormal,directLight.direction))>0.){'
export function facing() {
  T.ShaderChunk.lights_fragment_begin=plain.replace(each,(_,info,shadow,shine)=>info+'\n'+lit+shadow+shine+'\n}')
}
