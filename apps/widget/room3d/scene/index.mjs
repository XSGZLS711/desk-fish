// 三维小屋的物件来自同一份 Blender 工程，米制、Y 向上。坐标由桌面、
// 坐垫和角色共用，换机位不移动家具或重置动作。
import {
  BufferGeometry, Color, DoubleSide, Line, LineDashedMaterial, LoadingManager, MathUtils, Mesh, MeshBasicMaterial,
  Shape, ShapeGeometry, Vector3,
} from '../../spike3d/vendor/three.module.js'
import { walkArea } from '../navigation.mjs'
import { lightRoom } from './lighting.mjs'
import { GLTFLoader } from '../../spike3d/vendor/GLTFLoader.js'

export function roomAnchors(chair) {
  const floorY = (x, z) => (x + .136) ** 2 + (z - .646) ** 2 <= .863 ** 2 ? .005 : 0
  return { hip: [-.8, .273, -.63], start: [.4, 0, .67], deskY: .405, chair, floorY }
}

// 拍全身时以骨盆为参照，近景从脸部切向纸面；不追随笔尖和每步的高低起伏。
export function frameCamera(camera, shot, aspect, seconds, actor, angle = 0, compact = false, autonomous = false) {
  const target = new Vector3(0, .70, .06)
  const hip = actor.hip
  // 雨一直往下落，跟拍只读角色真实进度。停在床边、起身或改活动都不另起计时。
  const { sit: seated, shift, route } = actor
  let width, height, openFront = shot === 'wide'
  if (actor.walk && shot === 'wide') {
    // 让门边最远的落点也露在工具条上方。
    target.set(0, .30, .82)
    camera.position.set(0, 6.4, 6.2)
    width = 5.4
    height = 3.96
  } else if (actor.walk) {
    // 跟随双脚中心，不把头发、髋部的摇摆或转身带到镜头里。
    const close = shot === 'close'
    // 布偶靠前墙，普通近景从她背后拍不到指尖。沿最后一段路匀缓绕到侧前方，
    // 脚步暂停或折返时镜头也跟着停下或原路返回。手动绕看仍叠在这个角度上。
    const approach = autonomous && close ? MathUtils.smoothstep(.48 * actor.walk.x + actor.walk.z, 1.44, 2.57) : 0
    const pan = angle - (close ? 2.36 * (1 - approach) : 0)
    openFront = autonomous && Math.cos(pan) > .95
    const radius = close ? 1.74 : 2.43
    target.set(actor.walk.x, close ? .882 : .675, actor.walk.z)
    camera.position.set(target.x + radius * Math.sin(pan), target.y + (close ? .105 : .36),
      target.z + radius * Math.cos(pan))
    height = (close ? 1.53 : 2.12) * (compact ? 1.16 : 1)
    width = close ? 1.26 : 1.91
  } else if (shot === 'side') {
    // 机位始终落在窗户前面，镜头与座面、手、脚同时构成侧视参考。
    target.set(hip.x, .572 - .094 * seated, hip.z - .152 * seated)
    const orbit = MathUtils.smoothstep(route, .15, 3.5)
    camera.position.set(-.654 + 1.329 * orbit, .975 - .112 * seated, -1.145)
    height = 2.016 - .274 * seated
    width = 2.15 - .22 * seated
  } else if (shot === 'close') {
    const turn = MathUtils.smoothstep(route, .3, 6.35)
    const pan = 1.32 - 1.73 * turn
    const eye = actor.face
    target.set(hip.x, .959 - .196 * seated, hip.z)
    target.lerp(eye, .39)
    target.lerp(new Vector3(-.78, .666, -.834), shift)
    camera.position.set(target.x - 1.14 * Math.sin(pan), target.y + .16,
      target.z - 1.14 * Math.cos(pan))
    camera.position.lerp(new Vector3(-.095, 1.015, -1.701), shift)
    height = 1.185 + .011 * shift
    width = 1.39 - .064 * shift
  } else {
    target.set(0, .498, -.054)
    camera.position.set(-1.82, 3.86, 5.65)
    width = 4.62
    height = 2.97
  }
  const depth = camera.position.distanceTo(target)
  // 侧拍时镜头在床柱与书桌之间；滤掉镜头下方的床头花盆。
  camera.near = shot === 'side' ? .445 : .07
  // 侧面略放低镜头，裁掉挡鞋尖的门板下沿，留出发梢摆动的空间。小窗只放宽取景。
  // 正向跟拍撤去前墙整组，避免固定深度剖开柜体。软墩和布偶完整留在屋里。
  if (actor.walk && shot !== 'wide') camera.near = openFront ? .08 : depth - (shot === 'side' ? .57 : .60)
  camera.far = 24
  camera.aspect = aspect
  camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.max(height, width / aspect) / (2 * depth)))
  camera.lookAt(target)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return openFront
}

export async function createRoomScene({ scene, renderer }) {
  // 此版加载器只在解码成功时回收内嵌图片地址，失败时会带着空贴图继续组装。
  // 每次载入只处理这份小屋的失败地址，角色与其他窗口的管理器保持独立。
  const manager = new LoadingManager()
  let missingTexture = false
  manager.onError = url => {
    if (!url.startsWith('blob:')) return
    missingTexture = true
    const urls = self.URL || self.webkitURL
    urls.revokeObjectURL(url)
  }
  const model = await new GLTFLoader(manager).loadAsync(new URL('./room.glb', import.meta.url).href)
  const root = model.scene
  // 先交给舞台，再报告错误。这样部分成功的贴图、几何与并发载入的角色也能统一释放。
  scene.add(root)
  if (missingTexture) throw new Error('小屋贴图未能加载')
  const sky = new MeshBasicMaterial({ vertexColors: true })
  root.traverse(obj => {
    if (!obj.isMesh) return
    if (obj.userData.unlit) obj.material = sky
    if (obj.userData.twoSided) {
      obj.material = obj.material.clone()
      obj.material.side = DoubleSide
    }
    // 窗光从窗外进入，前后墙和布景留给摄影机调度，不往室内投一块黑影。
    obj.castShadow = !['Back','Front','West','East','Floor','Rug'].includes(obj.parent.name)
    obj.receiveShadow = !obj.userData.unlit
  })
  scene.background = new Color(0x1b2851)
  // 只在全景点选时短暂提示边界。轮廓和落点不属于可拾取的家具。
  const outline = new Shape()
  for (const [i, [x, z]] of walkArea.entries()) {
    if (i === 0) outline.moveTo(x, -z)
    else outline.lineTo(x, -z)
  }
  outline.closePath()
  const guide = new Mesh(new ShapeGeometry(outline), new MeshBasicMaterial({
    color: 0xffdfa4, transparent: true, opacity: .10, depthWrite: false,
  }))
  const border = new Line(new BufferGeometry().setFromPoints(outline.getPoints()),
    new LineDashedMaterial({ color: 0xffefc5, dashSize: .05, gapSize: .03 }))
  border.computeLineDistances()
  guide.add(border)
  guide.rotation.x = -Math.PI / 2
  guide.position.y = .008
  guide.visible = false
  scene.add(guide)
  const chair = root.getObjectByName('Chair')
  const { setLamp, bindActor, update } = lightRoom(scene, renderer, root)
  // 应用统一释放场景树上的模型、材质、光和投影。
  // 在屋内拍摄时把身后的墙合上。切到窗外反打则收起机位前的墙，拾取也随墙体停用。
  const front = root.getObjectByName('Front'), back = root.getObjectByName('Back')
  const rain = root.getObjectByName('Rain')
  function frame(camera, shot, aspect, seconds, actor, playback, compact) {
    const openFront = frameCamera(camera, shot, aspect, seconds, actor, playback?.orbit, compact, playback?.autonomous)
    guide.visible = shot === 'wide' && !!playback?.guide
    update()
    rain.position.y = -(seconds * .718 % 1.325)
    const away = shot === 'close' && !actor.walk
    if (back.visible === away) {
      back.visible = !away
      back.traverse(node => { node.userData.passThrough = away })
    }
    if (front.visible === openFront) {
      front.visible = !openFront
      front.traverse(node => { node.userData.passThrough = !front.visible })
    }
  }
  return { root, chair, anchors: roomAnchors(chair), setLamp, bindActor, frameCamera: frame }
}
