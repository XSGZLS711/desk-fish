// 沿用桌边的读信、按键和划屏动作，站着捧手机和平板。平板和手机一直是屋里的东西，这里只给拿着看的样子：
// 东西在她身前哪儿、朝哪，两手握在它身上的什么地方，都在人物自己的坐标里。
// 去哪儿拿、什么时候放下由灯塔画室的 motion/device.mjs 决定。
import { BackSide, DoubleSide, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { motion, smooth } from '../desktop3d/motion.mjs'
import { devices } from '../desktop3d/devices.mjs'
import { phoneReaction } from '../desktop3d/conversation.mjs'
import { viewing, scroll, gripTablet } from '../desktop3d/viewing.mjs'
import { invitation } from '../desktop3d/sharing.mjs'
import { Hand } from '../hands/rig.mjs'

const phoneActions = new Set(['message', 'write', 'waitReply', 'reply'])
const offer = invitation()
const replyAt = 2.27
// 手机原件是桌边啾啾用的，屋里的小一号。
const handset = .655

function sample(activity, t) {
  const typing = phoneActions.has(activity) && activity !== 'message'
  const pose = motion(t, -Infinity, typing ? 'reply' : activity)
  if (pose.phone) phoneReaction(pose, t, typing, activity === 'reply' ? t - replyAt : -Infinity,
    activity === 'waitReply' ? 1 : 0)
  if (activity === 'share') offer.pose(pose, t)
  return pose
}

// 收到新信后可能直接查资料，或者先写回复再等记录。只在换设备时才松手。
function pose({ activity, t, previous, mix }) {
  const next = sample(activity, t)
  if (!previous) return next
  for (const key of Object.keys(next)) {
    if (typeof next[key] !== 'number') continue
    next[key] += ((previous[key] ?? 0) - next[key]) * (1 - mix)
  }
  return next
}

// 屏幕和后盖照常遮挡彼此。有实体外壳的双面材质用背面投影，避免屏幕与背盖互相投下斑点，
// 也复用房间开场已有的深度程序。影子只由大的外壳投，镜头、按键和扬声孔太小，看不出来。
function solid(device, casts) {
  device.traverse(node => {
    if (!node.isMesh) return
    node.frustumCulled = true
    node.castShadow = casts(node)
    node.receiveShadow = true
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) if (m.side === DoubleSide) m.shadowSide = BackSide
  })
}

// pack 把不动的小零件并到一起，留下 keep 点名的几件。画室一直摆着平板，零件不能一件件画。
export function createSocial({ rig, phone, pack }) {
  const { root, bones } = rig
  const tablet = root.getObjectByName('Tablet')
  tablet.scale.setScalar(1)
  pack?.(tablet, name => name.startsWith('纸船_·_') || name === '播放进度_·_高亮' || name === '当前时刻')
  const pad = viewing(tablet)
  const holdPhone = devices(root, { phone }, 'handset')
  phone.scale.setScalar(handset)
  solid(tablet, node => /^(平板 · (银色切边|雾蓝铝)|液晶屏)/.test(node.material.name))
  solid(phone, node => /_[13]$/.test(node.name))
  // 没人看的时候屏幕是黑的，画面收起来。
  const picture = [], glass = []
  tablet.traverse(node => {
    const name = node.material?.name ?? ''
    if (name.startsWith('屏幕 · ')) picture.push(node)
    if (name.startsWith('液晶屏')) glass.push({ material: node.material, color: node.material.color.clone(), emissive: node.material.emissive.clone() })
  })
  let lit = null
  function light(on) {
    if (lit === on) return
    lit = on
    for (const node of picture) node.visible = on > .5
    for (const { material, color, emissive } of glass) {
      material.color.setHex(0x10142a).lerp(color, on)
      material.emissive.setHex(0x05070f).lerp(emissive, on)
    }
  }

  // 拿稳时的手势。手从空着到拿稳，中间的样子由 hands 调和。
  const grasp = { L: new Hand(), R: new Hand() }
  // 握点换到东西自己的坐标里。东西挪到哪，手跟到哪。
  function grip(device, wrist, palm, weight = 1) {
    const back = device.quaternion.clone().invert()
    return { at: wrist.sub(device.position).applyQuaternion(back), turn: back.multiply(palm), weight }
  }
  const lay = (device, hands, p) => ({ at: device.position.clone(), turn: device.quaternion.clone(), hands, p })

  function usePhone(p) {
    const hands = {}
    phone.position.set(0, 0, 0)
    phone.quaternion.identity()
    holdPhone(p, grasp, (side, wrist, pole, palm) => { hands[side] = { wrist, palm } })
    // 只读信时右手空着，打字才过来扶手机。
    for (const side of ['L', 'R']) hands[side] = grip(phone, hands[side].wrist, hands[side].palm, side === 'L' ? 1 : smooth(p.compose / .78))
    return lay(phone, hands, p)
  }
  function usePad(p) {
    tablet.position.copy(rig.tablet.position)
    tablet.position.y += .101 + .012 * p.breath
    tablet.quaternion.copy(rig.tablet.quaternion)
    root.updateWorldMatrix(true, false)
    const held = pad(p), centre = tablet.position.clone()
    // 桌边算出的握点是从屏幕中心起、按人物单位量的世界偏移。这里只旋转偏移，不再按房间的米制缩放一次。
    const middle = tablet.getWorldPosition(new Vector3()), inverse = root.getWorldQuaternion(new Quaternion()).invert()
    const hands = {}
    for (const side of ['L', 'R']) hands[side] = grip(tablet, held.wrist(side).sub(middle).applyQuaternion(inverse).add(centre),
      inverse.clone().multiply(held.palm(side)))
    gripTablet(p, grasp)
    return lay(tablet, hands, p)
  }
  // 这一刻拿着看的样子。seated 是坐着、躺着看的程度：平板下面就是膝盖和被子，抬头时也不往下沉。
  function hold(action, seated = 0) {
    const p = pose(action)
    if (phoneActions.has(action.activity)) return usePhone(p)
    p.cradle += (.95 - p.cradle) * seated
    return usePad(p)
  }
  // 平板摆好以后，左手伸到屏幕上划一下。
  function swipe(p, amount) {
    if (!(p.reach > .0001)) return
    const inverse = root.getWorldQuaternion(new Quaternion()).invert()
    scroll(p, { tablet, bones, hold: (side, wrist, pole, palm) => rig.hold(side, root.worldToLocal(wrist), inverse.clone().multiply(palm), amount) })
  }

  // 先低头看屏幕，再跟着读到的位置转头。等回复真正写入记录才抬眼笑。
  // 眼珠的总偏移由头的转角和 eyes 相加，这里先扣掉头转过的那一份。
  // lean 是坐着、躺着时头原本仰着多少，低头看屏幕从那里算起。
  function face(a, action, full, lean = 0) {
    const p = pose(action)
    const yaw = p.tiltY + .24 * p.look + .007 * p.gaze
    const next = { ...p, yaw, pitch: lean + .225 * p.down + .027 * p.reach + .008 * p.breath + p.tiltX, roll: p.tiltZ, eyes: p.gaze - 7 * yaw }
    for (const key of ['pitch', 'yaw', 'roll', 'eyes', 'down', 'smile', 'notice', 'close', 'intent', 'round', 'parted', 'laugh', 'delight']) {
      a[key] = (a[key] ?? 0) + ((next[key] ?? 0) - (a[key] ?? 0)) * full
    }
  }
  function duration(activity) {
    if (activity === 'message') return 3.55
    if (activity === 'reply') return replyAt + 2.26
    return activity === 'share' ? offer.end : Infinity
  }
  light(0)
  return { items: { tablet, phone }, grasp, hold, swipe, face, light, duration, pose }
}
