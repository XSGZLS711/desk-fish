// 每个姿势从桌边演出取一帧。镜头只影响预览，缩略图里的道具和表情不写进骨架。
import * as T from '../../../../apps/widget/spike3d/vendor/three.module.js'
import { GLTFLoader } from '../../../../apps/widget/spike3d/vendor/GLTFLoader.js'
import { motion } from '../../../../apps/widget/desktop3d/motion.mjs'
import { seated } from '../../../../apps/widget/desktop3d/pose.mjs'
import { paintPortrait } from '../../../../apps/widget/desktop3d/portrait.mjs'
import { lightDesk } from '../../../../apps/widget/desktop3d/lighting.mjs'

// 名称、桌边状态、秒数、分类、取景宽度、取景中心高度、单独指形的侧别。
const frames = [
  ['01 · 轻点裙边', 'idle', 9.38, '互动', 3.5, .12],
  ['02A · 轻揉左眼', 'drowse', 2.2, '起居', 3.2, .30],
  ['02B · 掩嘴哈欠', 'drowse', 4.1, '起居', 3.2, .30],
  ['03 · 抱紧鲸鱼', 'sleep', 9.45, '起居', 3.7, -.05],
  ['04A · 双臂伸展', 'wake', 4.48, '起居', 5.4, .62],
  ['04B · 拢鬓发', 'wake', 6.38, '起居', 3.6, .28],
  ['05A · 揭开原稿', 'receive', .83, '书桌', 3.7, .05],
  ['05B · 翻稿细看', 'receive', 1.72, '书桌', 3.7, .05],
  ['06A · 执笔翻译', 'translate', 2.1, '书桌', 3.35, -.09],
  ['06B · 提笔思考', 'translate', 7.86, '书桌', 3.5, .05],
  ['07 · 递出译稿', 'deliver', 3.14, '书桌', 3.5, .05],
  ['08 · 单手划屏', 'browse', 1.44, '平板', 3.3, .12],
  ['09 · 双手捧近', 'subtitles', 2.22, '平板', 3.1, .28],
  ['10A · 轻翻平板', 'share', 1.48, '平板', 3.45, .23],
  ['10B · 朝外分享', 'share', 2.39, '平板', 3.4, .26],
  ['11 · 停手抬头', 'respond', 2.15, '平板', 3.5, .22],
  ['12 · 举起手机', 'message', 2.36, '设备', 3.4, .13],
  ['13 · 双手回信', 'reply', 1.46, '设备', 3.25, .14],
  ['14 · 敲击键盘', 'research', .50, '设备', 3.7, -.03],
  ['15 · 记录心情', 'diary', 4.55, '书桌', 3.5, -.05],
  ['16 · 展示画作', 'draw', 9.93, '书桌', 3.4, .05],
  ['17A · 左手托腮', 'confirm', 1.54, '互动', 3.5, .20],
  ['17B · 右掌邀请', 'confirm', 2.92, '互动', 3.5, .20],
  ['18A · 预备欢呼', 'celebrate', .53, '互动', 3.5, .25],
  ['18B · 举手欢呼', 'celebrate', 1.55, '互动', 5.6, .98],
  ['05C · 两侧夹稳', 'receive', 2.15, '书桌', 2.95, -.04],
  ['07B · 笔座松手', 'deliver', .927, '书桌', 3.95, -.17],
  ['07C · 理齐纸角', 'deliver', 1.68, '书桌', 3.6, -.19],
  ['15B · 落笔压纸', 'diary', 1.85, '书桌', 3.67, -.2],
  ['16B · 描鲸鱼轮廓', 'draw', 2.56, '书桌', 3.65, -.22],
  ['指形 · 轻握双手', 'subtitles', 2.22, '指形', 1.14, 0, 'LR'],
  ['指形 · 左手揉眼', 'drowse', 2.2, '指形', 1.14, 0, 'L'],
  ['指形 · 左手掩嘴', 'drowse', 4.1, '指形', 1.14, 0, 'L'],
  ['指形 · 右手摊掌', 'confirm', 2.92, '指形', 1.14, 0, 'R'],
  ['指形 · 双手舒展', 'wake', 4.48, '指形', 1.14, 0, 'LR'],
  ['指形 · 三指握笔', 'diary', 1.85, '指形', 1.10, 0, 'R'],
  ['指形 · 右手松笔', 'deliver', .927, '指形', 1.32, 0, 'R'],
  ['指形 · 左手压纸', 'diary', 1.85, '指形', 1.05, 0, 'L'],
  ['指形 · 双手夹画', 'draw', 9.93, '指形', 1.22, 0, 'LR'],
  ['指形 · 食指上滑', 'browse', 1.44, '指形', 1.22, 0, 'L'],
]

async function capture() {
  const loader = new GLTFLoader()
  const model = await loader.loadAsync(new URL('../standing/jiujiu-h35.glb', import.meta.url).href)
  const root = model.scene, bones = new Map()
  // 加载器会删掉名字里的点。直接读原节点名，保留 Thumb.01.L 这样的左右标识。
  root.traverse(bone => {
    if (!bone.isBone) return
    const index = model.parser.associations.get(bone).nodes
    const name = model.parser.json.nodes[index].name
    if (/^(Spine$|Head$|Clavicle\.|UpperArm\.|Forearm\.|Hand\.|Thumb\.|Index\.|Middle\.|Ring\.|Little\.)/.test(name)) {
      bones.set(name, { bone, neutral: bone.quaternion.clone().invert() })
    }
  })
  if (bones.size !== 30) throw new Error('母版上身骨骼名称发生变化')
  const phone = await loader.loadAsync(new URL('../props/phone.glb', import.meta.url).href)
  const laptop = await loader.loadAsync(new URL('../props/laptop.glb', import.meta.url).href)
  const pose = seated(model, { phone: phone.scene, laptop: laptop.scene }), tint = paintPortrait(root)
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setSize(512, 512)
  renderer.setClearColor(0xfaf6ef)
  renderer.localClippingEnabled = true
  const scene = new T.Scene()
  scene.add(root)
  const lighting = lightDesk(renderer, scene, root)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  // 索引和库内缩略图来自同一次绘制。末两行只列能直接叠在其他腕姿上的指形。
  const index = document.createElement('canvas')
  index.width = 5 * 212 + 12
  index.height = Math.ceil(frames.length / 5) * 242 + 12
  const grid = index.getContext('2d')
  grid.fillStyle = '#fcfaf6'
  grid.fillRect(0, 0, index.width, index.height)
  grid.font = '600 17px "PingFang SC", sans-serif'
  grid.textAlign = 'center'
  const samples = []
  for (const [name, activity, time, category, width, height, sides] of frames) {
    const state = motion(time, -Infinity, activity)
    tint(state)
    pose(time, state)
    const x = category === '书桌' ? -.18 : name.startsWith('17B') ? -.32 : 0
    const center = new T.Vector3(x, height, 0)
    if (sides) bones.get('Middle.01.' + sides[0]).bone.getWorldPosition(center)
    const half = width / 2
    const camera = new T.OrthographicCamera(-half, half, half, -half, .1, 50)
    if (state.laptop) {
      // 桌面视角下屏幕会挡手，单独用侧上方的镜头看键盘。
      center.set(0, -.42, 1)
      camera.position.set(15, 13, 4)
    } else if (sides && activity === 'browse') camera.position.set(18, 5, -7)
    else if (sides && activity === 'diary') camera.position.set(sides === 'R' ? -11 : 8, 14, 13)
    else camera.position.set(6.9, 2.2, 19)
    camera.position.add(center)
    camera.lookAt(center)
    lighting(camera)
    renderer.render(scene, camera)
    ctx.drawImage(renderer.domElement, 0, 0, 256, 256)
    const left = 12 + (samples.length % 5) * 212, top = 12 + Math.floor(samples.length / 5) * 242
    grid.drawImage(canvas, left, top, 200, 200)
    grid.fillStyle = sides ? '#236888' : '#263759'
    grid.fillText(name, left + 100, top + 224)
    const joints = {}
    for (const [key, { bone, neutral }] of bones) {
      if (sides && !(key.includes('.0') && sides.includes(key.at(-1)))) continue
      // 子骨骼以母版的本地轴旋转。另存头点和两个独立的世界轴用于回读校验翻腕与弯指方向。
      const q = neutral.clone().multiply(bone.quaternion).normalize()
      const world = bone.getWorldQuaternion(new T.Quaternion())
      joints[key] = {
        rotation: [q.w, q.x, q.y, q.z],
        head: bone.getWorldPosition(new T.Vector3()).sub(root.position).toArray(),
        along: new T.Vector3(0, 1, 0).applyQuaternion(world).toArray(),
        across: new T.Vector3(1, 0, 0).applyQuaternion(world).toArray(),
      }
    }
    samples.push({ name, activity, time, category, sides, joints, png: canvas.toDataURL().split(',')[1] })
  }
  renderer.dispose()
  return { samples, index: index.toDataURL('image/webp', .89).split(',')[1] }
}

window.samples = capture()
