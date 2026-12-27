// 三维引擎按材质排队画，先画的常被后画的盖住，盖住的像素却照样算过光。屋里东西一层叠一层，大半都白算了。
// 所以先用最简单的材质把远近画一遍，再照常画颜色，每个像素只算看得见的那一层。画出来和直接画的一样。
import * as T from 'three'

const list=o=>Array.isArray(o.material)?o.material:[o.material]
// 透着光的、着色器自己会动的、不管远近的，先画的那一遍替不了它们。
const loose=o=>list(o).some(m=>m.transparent||m.isShaderMaterial||!m.depthWrite||!m.depthTest||m.blending!==T.NormalBlending)
// 两遍的着色器不同，算出的位置可能差在最后一位。先画的那一遍往后推一点点，就不会漏出窟窿。
const behind={colorWrite:false,polygonOffset:true,polygonOffsetFactor:.1,polygonOffsetUnits:8}

// 她的骨头、弹簧、让开凳子和被褥都写在顶点着色器里。要照着同一个形状另画一遍，就从她的材质借来，换掉上色的那一半。
export function borrow(m,name,options,fragment,edit) {
  const copy=Object.assign(m.clone(),options,{defines:m.defines})
  copy.onBeforeCompile=(shader,renderer)=>{
    m.onBeforeCompile(shader,renderer)
    shader.fragmentShader=fragment
    edit?.(shader)
  }
  copy.customProgramCacheKey=()=>name+'-'+m.customProgramCacheKey()
  return copy
}

// 返回一个函数，代替 renderer.render，画到当前的画布上。它身上的 compile 在头一回画以前叫一次。
export function depthFirst(renderer,scene,camera) {
  const nothing=new T.MeshBasicMaterial({visible:false}),plain=new Map(),twins=new Map(),swapped=[]
  function twin(m) {
    let r=twins.get(m)
    if(!r||r.version!==m.version)twins.set(m,r={version:m.version,copy:borrow(m,'depth',behind,'void main(){gl_FragColor=vec4(1.);}')})
    return r.copy
  }
  function solid(o) {
    const [m,...rest]=list(o)
    // 描边在她轮廓外面只露一线，用不着先画。
    if(!o.isMesh||o.userData.outline||loose(o)||m.alphaTest||!m.visible||rest.some(q=>!q.visible||q.alphaTest||q.side!==m.side))return nothing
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
  function restore() {
    for(const [o,m] of swapped)o.material=m
    swapped.length=0
  }
  // 一进屋就把着色器都备好，藏着的也算上：脱了鞋才露出来的袜脚，等露面时再备，那一下会卡。
  function compile() {
    scene.traverse(o=>{
      if(!o.isMesh)return
      const m=solid(o)
      if(m!==nothing){swapped.push([o,o.material]);o.material=m}
    })
    try{renderer.compile(scene,camera)}finally{restore()}
  }
  return Object.assign(()=>{
    const {shadowMap,autoClear}=renderer,{render,autoUpdate}=shadowMap,{background,matrixWorldAutoUpdate}=scene
    // 引擎记下这一遍要画的，才去画影子。这时材质已经可以还回去，影子照原来的材质画。
    shadowMap.render=(...args)=>{restore();render.apply(shadowMap,args)}
    try{
      swap(scene)
      renderer.render(scene,camera)
      // 颜色接着画在同一张上：不清空，影子和位置也不用再算。
      scene.background=null
      scene.matrixWorldAutoUpdate=renderer.autoClear=shadowMap.autoUpdate=false
      renderer.render(scene,camera)
    }finally{
      restore()
      Object.assign(shadowMap,{render,autoUpdate})
      Object.assign(scene,{background,matrixWorldAutoUpdate})
      renderer.autoClear=autoClear
    }
  },{compile})
}
