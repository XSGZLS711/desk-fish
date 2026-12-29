// 三维引擎按材质排队画，先画的常被后画的盖住，盖住的像素却照样算过光。她的头发、衣服一层叠一层，屋里的东西也是，大半都白算了。
// 所以先用最简单的材质把远近画一遍，再照常画颜色，每个像素只算看得见的那一层。画出来和直接画的一样。
// 不能直接画到开着抗锯齿的画布上，在 Mac 上会一闪一闪地透出后面。画室画完再磨边，桌面画在自己开的底子上，见 steady-edges.mjs。
import { MeshBasicMaterial, MeshDepthMaterial, NormalBlending } from '../spike3d/vendor/three.module.js'

const list = o => Array.isArray(o.material) ? o.material : [o.material]
// 透着光的、着色器自己会动的、不管远近的、裁掉一截的，先画的那一遍替不了它们。
const loose = o => list(o).some(m => m.transparent || m.isShaderMaterial || !m.depthWrite || !m.depthTest || m.blending !== NormalBlending || m.clippingPlanes?.length)
// 两遍的着色器不同，算出的位置可能差在最后一位。先画的那一遍往后推一点点，就不会漏出窟窿。
const behind = { colorWrite: false, polygonOffset: true, polygonOffsetFactor: .1, polygonOffsetUnits: 8 }

// 返回一个函数，代替 renderer.render，画到当前的画布上。它身上的 compile 在头一回画以前叫一次。
// worth 说哪些值得先画一遍，不说就全都算。描边这种本来就不费事的，多画一遍反而亏。
export function depthFirst(renderer, scene, camera, worth = () => true) {
  const nothing = new MeshBasicMaterial({ visible: false }), plain = new Map(), twins = new Map(), swapped = []
  // 骨骼带着走的还在顶点着色器里眨眼、让开凳子和被褥，借用原来的顶点着色器，只去掉上色那一半。
  function twin(m) {
    let r = twins.get(m)
    if (!r || r.version !== m.version) {
      const copy = Object.assign(m.clone(), behind, { defines: m.defines })
      copy.onBeforeCompile = (shader, renderer) => {
        m.onBeforeCompile(shader, renderer)
        shader.fragmentShader = 'void main(){gl_FragColor=vec4(1.);}'
      }
      copy.customProgramCacheKey = () => m.customProgramCacheKey() + '-depth'
      twins.set(m, r = { copy, version: m.version })
    }
    return r.copy
  }
  function solid(o) {
    const [m, ...rest] = list(o)
    if (!o.isMesh || loose(o) || m.alphaTest || !m.visible || rest.some(q => !q.visible || q.alphaTest || q.side !== m.side) || !worth(o)) return nothing
    if (o.isSkinnedMesh) return rest.length ? nothing : twin(m)
    if (o.customDepthMaterial) return nothing
    const key = [m.side, !!o.isInstancedMesh, !!o.instanceColor, !!o.geometry.morphAttributes.position].join()
    if (!plain.has(key)) plain.set(key, new MeshDepthMaterial({ side: m.side, ...behind }))
    return plain.get(key)
  }
  function swap(o) {
    if (!o.visible) return
    if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o.layers.test(camera.layers)) {
      swapped.push([o, o.material])
      o.material = solid(o)
    }
    for (const child of o.children) swap(child)
  }
  function restore() {
    for (const [o, m] of swapped) o.material = m
    swapped.length = 0
  }
  // 一进屋就把着色器都备好，藏着的也算上：脱了鞋才露出来的袜脚，等露面时再备，那一下会卡。
  function compile() {
    scene.traverse(o => {
      if (!o.isMesh) return
      const m = solid(o)
      if (m !== nothing) { swapped.push([o, o.material]); o.material = m }
    })
    try { renderer.compile(scene, camera) } finally { restore() }
  }
  return Object.assign(() => {
    const { shadowMap, autoClear } = renderer, { render, autoUpdate } = shadowMap, { background, matrixWorldAutoUpdate } = scene
    // 引擎记下这一遍要画的，才去画影子。这时材质已经可以还回去，影子照原来的材质画。
    shadowMap.render = (...args) => { restore(); render.apply(shadowMap, args) }
    try {
      swap(scene)
      renderer.render(scene, camera)
      // 颜色接着画在同一张上：不清空，影子和位置也不用再算。
      scene.background = null
      scene.matrixWorldAutoUpdate = renderer.autoClear = shadowMap.autoUpdate = false
      renderer.render(scene, camera)
    } finally {
      restore()
      Object.assign(shadowMap, { render, autoUpdate })
      Object.assign(scene, { background, matrixWorldAutoUpdate })
      renderer.autoClear = autoClear
    }
  }, { compile })
}
