// 铺满整张画布跑一段着色器。后期、阴影的小格和画面的底图都用它。
import * as T from 'three'
const vertexShader=`
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`
export function sheet(renderer,fragment,uniforms,options) {
  const material=new T.ShaderMaterial({depthWrite:false,depthTest:false,vertexShader,fragmentShader:'varying vec2 coord;\n'+fragment,uniforms,...options})
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),material),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  mesh.frustumCulled=false
  return target=>{renderer.setRenderTarget(target);renderer.render(mesh,camera)}
}
