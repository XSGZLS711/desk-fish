// 读取三组由真实房间计算的静态间接反射，天气切换时在 GPU 按同一日夜权重混合。
// 投影光、角色和当前机位的剖切不存进环境反射。
import * as T from 'three'
import table from './reflection-data.mjs'
async function inflate(base64) {
  const raw=atob(base64), bytes=new Uint8Array(raw.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i)
  const zip=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const data=await new Response(zip).arrayBuffer()
  const {width,height}=table
  if(data.byteLength!==width*height*8)throw Error('反射数据不完整')
  const texture=new T.DataTexture(new Uint16Array(data),width,height,T.RGBAFormat,T.HalfFloatType)
  texture.needsUpdate=true
  return texture
}
export async function reflect(scene,renderer) {
  if(!renderer.extensions.has('EXT_color_buffer_float')||!globalThis.DecompressionStream)return ()=>{}
  const [sunset,night,rain]=await Promise.all(['sunset','night','rain'].map(key=>inflate(table.season[key])))
  const frame=new T.WebGLRenderTarget(table.width,table.height,{type:T.HalfFloatType,depthBuffer:false})
  frame.texture.mapping=T.CubeUVReflectionMapping
  scene.environment=frame.texture
  const weight=new T.Vector3(-1,-1,-1)
  const material=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{sunset:{value:sunset},night:{value:night},rain:{value:rain},weight:{value:weight}},
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D sunset,night,rain;
      uniform vec3 weight;
      void main(){
        gl_FragColor=texture2D(sunset,st)*weight.x+texture2D(night,st)*weight.y+texture2D(rain,st)*weight.z;
      }`,
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material)
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  quad.frustumCulled=false
  renderer.domElement.addEventListener('webglcontextrestored',()=>weight.set(-1,-1,-1))
  return ({sunset:s,night:n,rain:r})=>{
    if(Math.abs(s-weight.x)+Math.abs(n-weight.y)+Math.abs(r-weight.z)<.002)return
    weight.set(s,n,r)
    renderer.setRenderTarget(frame)
    renderer.render(quad,camera)
    renderer.setRenderTarget(null)
  }
}
