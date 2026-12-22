import * as T from '../spike3d/vendor/three.module.js'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { createRoomScene } from './scene/index.mjs'
import { createActor } from './actor/index.mjs'
import { canStand } from './navigation.mjs'

function visibleHit({ object, face }) {
  for (let node = object; node; node = node.parent) {
    if (!node.visible || node.userData.passThrough) return false
  }
  const material = Array.isArray(object.material) ? object.material[face.materialIndex] : object.material
  return material.visible && !(material.transparent && material.opacity === 0)
}

// 相同的骨骼、材质或贴图只释放一次。加载失败时，未放进小屋的角色也要回收。
function release(...roots) {
  const resources = new Set()
  const texture = t => { if (t?.isTexture) resources.add(t) }
  for (const root of roots) {
    texture(root?.background)
    texture(root?.environment)
    root?.traverse(node => {
      if (node.isLight) resources.add(node)
      if (node.geometry) resources.add(node.geometry)
      if (node.skeleton) resources.add(node.skeleton)
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!m || resources.has(m)) continue
        resources.add(m)
        Object.values(m).forEach(texture)
      }
    })
  }
  // 不同采样方式可以有各自的贴图对象，但底层位图仍然共用。
  const images = new Set()
  for (const item of resources) {
    if (item.isTexture && item.image?.close) images.add(item.image)
    item.dispose()
  }
  for (const image of images) image.close()
}

// 刚移除画布时 Chromium 可能还要合成最后一帧。场景和绘制器同步回收，
// 只给这张已显示的画布留 100 毫秒，再主动释放对应上下文，不等下一次绘制。
function releaseContext(renderer, afterPresent) {
  const gl = renderer.getContext()
  if (gl.isContextLost()) return
  if (!afterPresent) renderer.forceContextLoss()
  else setTimeout(() => { if (!gl.isContextLost()) renderer.forceContextLoss() }, 100)
}

export async function createRoomStage(canvas, { packaged, onFailure }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' })
  renderer.localClippingEnabled = true
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(42, 1, .01, 40)
  const ray = new T.Raycaster()
  const forward = new T.Vector3()
  // 落点只在试走时显示。标记不属于房间模型，不挡住下一次地板拾取。
  const destination = new T.Group()
  destination.rotation.x = -Math.PI / 2
  destination.visible = false
  for (const [inner, outer, color] of [[.094, .117, 0xffd270], [0, .033, 0xfff8d2]]) {
    destination.add(new T.Mesh(new T.RingGeometry(inner, outer, 48), new T.MeshBasicMaterial({ color })))
  }
  scene.add(destination)
  let actor, room, model, disposed = false
  let width, height, ratio
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    // 低分屏用两倍采样平滑轮廓，避开动态画纸在多重采样中触发的暗帧。大窗口仍限制在约两百万像素。
    const dpr = Math.min(2, Math.sqrt(2_100_000 / (w * h)))
    if (w === width && h === height && dpr === ratio) return
    width = w
    height = h
    ratio = dpr
    renderer.setDrawingBufferSize(width, height, ratio)
  }
  function render(seconds, shot, playback) {
    if (disposed) return
    resize()
    const state = actor.update(seconds, playback)
    const target = playback?.walk?.target
    destination.visible = !playback?.autonomous && !!target && !!state.walk?.reachable && state.walk.moving
    if (destination.visible) {
      destination.position.set(target.x, .009, target.z)
      destination.scale.setScalar(1 + .07 * Math.sin(seconds * 5))
    }
    room.frameCamera(camera, shot, width / height, seconds, actor, playback, height < 400)
    renderer.render(scene, camera)
    return state
  }
  // 按当前姿势找离镜头最近的那片啾啾。没点到她时为无穷远。
  function actorDistance() {
    let nearest = Infinity
    model.scene.traverseVisible(node => {
      if (!node.isMesh) return
      // 骨骼弯曲后，上一次点选时的包围球可能已经对不上手、头发和鳍耳。
      if (node.isSkinnedMesh) node.computeBoundingSphere()
      const hit = ray.intersectObject(node, false).find(visibleHit)
      if (hit) nearest = Math.min(nearest, hit.distance)
    })
    return nearest
  }
  function pick(clientX, clientY, walking = false) {
    if (disposed) return null
    const box = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return null
    ray.setFromCamera({ x: 2 * (clientX - box.left) / box.width - 1, y: 1 - 2 * (clientY - box.top) / box.height }, camera)
    // 相机沿镜头正前方量裁剪深度，射线沿点选方向量距离。家具和角色都按同一范围过滤。
    const cosine = ray.ray.direction.dot(camera.getWorldDirection(forward))
    if (cosine <= 0) return null
    ray.near = camera.near / cosine
    ray.far = camera.far / cosine
    const hit = ray.intersectObject(room.root, true).find(visibleHit)
    // 她挡在前面就是点到她，不穿过去开家具或选落点。
    const her = actorDistance()
    if (her < (hit?.distance ?? Infinity)) return 'her'
    for (let node = hit?.object; node; node = node.parent) {
      if (node.userData.action) return node.userData.action
      if (walking && (node.name === 'Floor' || node.name === 'Rug')) {
        return canStand(hit.point) ? { x: hit.point.x, z: hit.point.z } : null
      }
    }
    return null
  }
  function dispose({ afterPresent = false } = {}) {
    if (disposed) return
    disposed = true
    canvas.removeEventListener('webglcontextlost', onFailure)
    actor?.dispose?.()
    room?.dispose?.()
    release(scene, model?.scene)
    renderer.dispose()
    releaseContext(renderer, afterPresent)
  }
  try {
    const character = new URL(packaged ? '../desktop3d/models/standing/jiujiu-h35.glb'
      : '../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url)
    // 等两项都完成再处理错误，否则先失败的一项可能让后到的那项失去释放机会。
    const results = await Promise.allSettled([
      createRoomScene({ scene, renderer }),
      new GLTFLoader().loadAsync(character.href),
    ])
    room = results[0].value
    model = results[1].value
    for (const result of results) if (result.status === 'rejected') throw result.reason
    actor = createActor({ scene, model, anchors: room.anchors, chair: room.chair })
    room.bindActor(model.scene)
    if (renderer.getContext().isContextLost()) throw new Error('加载时图形资源不可用')
    // 同时提交含隐藏平板、手机的材质，使用本场景的灯光和投影设置。只编译，不把
    // 道具临时放进画面；首帧仍按当前动作绘制，后续画面复用同一批着色器。
    renderer.compile?.(scene, camera)
    canvas.addEventListener('webglcontextlost', onFailure, { once: true })
    return { render, pick, setLamp: on => room.setLamp(on), dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
