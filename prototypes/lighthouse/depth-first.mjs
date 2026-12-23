// 三维引擎按材质排队画，先画的常被后画的盖住，盖住的像素却照样算过光。屋里东西一层叠一层，大半都白算了。
// 所以先用最简单的材质把远近画一遍，再照常画颜色，每个像素只算看得见的那一层。画出来和直接画的一样。
import * as T from 'three'

const list=o=>Array.isArray(o.material)?o.material:[o.material]
// 透着光的、着色器自己会动的、不管远近的，先画的那一遍替不了它们。
export const loose=o=>list(o).some(m=>m.transparent||m.isShaderMaterial||!m.depthWrite||!m.depthTest||m.blending!==T.NormalBlending)
// 两遍的着色器不同，算出的位置可能差在最后一位。先画的那一遍往后推一点点，就不会漏出窟窿。
const behind={colorWrite:false,polygonOffset:true,polygonOffsetFactor:.1,polygonOffsetUnits:8}

// 返回 paint(target)，画相机看得到的图层。影子要先画好，关掉自动更新：先画的那一遍材质都换掉了，不能拿去画影子。
export function depthFirst(renderer,scene,camera) {
  const nothing=new T.MeshBasicMaterial({visible:false}),plain=new Map(),twins=new Map(),swapped=[]
  // 骨骼带着走的还在顶点着色器里让开凳子和被褥，借用原来的顶点着色器，只去掉上色那一半。
  function twin(m) {
    let r=twins.get(m)
    if(!r||r.version!==m.version){
      const copy=Object.assign(m.clone(),behind,{defines:m.defines})
      copy.onBeforeCompile=(shader,renderer)=>{
        m.onBeforeCompile(shader,renderer)
        shader.fragmentShader='void main(){gl_FragColor=vec4(1.);}'
      }
      copy.customProgramCacheKey=()=>m.customProgramCacheKey()+'-depth'
      twins.set(m,r={copy,version:m.version})
    }
    return r.copy
  }
  function solid(o) {
    const [m,...rest]=list(o)
    if(!o.isMesh||loose(o)||m.alphaTest||!m.visible||rest.some(q=>!q.visible||q.alphaTest||q.side!==m.side))return nothing
    if(o.isSkinnedMesh)return rest.length?nothing:twin(m)
    if(o.customDepthMaterial)return nothing
    const key=[m.side,!!o.isInstancedMesh,!!o.instanceColor,!!o.geometry.morphAttributes.position].join()
    if(!plain.has(key))plain.set(key,new T.MeshDepthMaterial({side:m.side,...behind}))
    return plain.get(key)
  }
  function swap(o) {
    if(!o.visible)return
    if((o.isMesh||o.isLine||o.isPoints||o.isSprite)&&o.layers.test(camera.layers)){
      swapped.push([o,o.material])
      o.material=solid(o)
    }
    for(const child of o.children)swap(child)
  }
  return target=>{
    const {background}=scene,{autoClear}=renderer
    renderer.setRenderTarget(target)
    try{
      swap(scene)
      renderer.render(scene,camera)
    }finally{
      for(const [o,m] of swapped)o.material=m
      swapped.length=0
    }
    scene.background=null;renderer.autoClear=false
    try{renderer.render(scene,camera)}
    finally{scene.background=background;renderer.autoClear=autoClear}
  }
}
