// 沿用桌边的读信、按键和划屏动作，站着捧手机和平板。房间里的人会转身，握点要先从世界坐标
// 转回站姿模型的局部空间，再由同一副骨骼求出两肘的位置。坐着、躺着看平板时，整套捧法跟着上身搬过去。
// 什么时候拿起、换着用、放下由灯塔画室的 motion/device.mjs 决定，这里只给某一刻的姿势。
import { BackSide, DoubleSide, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { motion, smooth } from '../desktop3d/motion.mjs'
import { devices } from '../desktop3d/devices.mjs'
import { phoneReaction } from '../desktop3d/conversation.mjs'
import { viewing, scroll, swipeFingers } from '../desktop3d/viewing.mjs'
import { invitation } from '../desktop3d/sharing.mjs'
import { rotate } from './actor/rig.mjs'

const phoneActions = new Set(['message', 'write', 'waitReply', 'reply'])
const offer = invitation()
const replyAt = 2.27
// 手机原件是桌边啾啾用的，站在屋里按床头那只手机的大小拿。
const handset = .655
const point = (x, y, z) => new Vector3(x, y, z)
const rotation = node => node.getWorldQuaternion(new Quaternion())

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

// 从低处取起，等掌心拢到边框再显出机身。淡入时保留深度测试，
// 屏幕和后盖照常遮挡彼此。所有材料随场景回收。
function reveal(device) {
  const materials = new Set()
  let last = 1
  device.traverse(node => {
    if (!node.isMesh) return
    node.castShadow = node.receiveShadow = true
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
      m.alphaHash = true
      // 显示仍保留双面。手机和平板都有实体外壳，和人物一样用背面投影，
      // 避免屏幕与背盖互相投下斑点，也复用房间开场已有的深度程序。
      if (m.side === DoubleSide) m.shadowSide = BackSide
      materials.add(m)
    }
  })
  return amount => {
    device.visible = amount > 0
    // 手机收回时床头重新使用同一份材质。
    const opacity = amount || 1
    if (last === opacity) return
    for (const m of materials) m.opacity = opacity
    last = opacity
  }
}

export function createSocial({ rig, phone }) {
  const { root, bones, desk } = rig
  const tablet = root.getObjectByName('Tablet')
  const pad = viewing(tablet, desk.grip)
  const holdPhone = devices(root, { phone })
  const showPad = reveal(tablet), showPhone = reveal(phone)
  const fingers = Object.keys(bones).filter(name => /0[12][LR]$/.test(name))
  const thumbs = fingers.filter(name => name.startsWith('Thumb')).map(name => {
    const side = name.at(-1)
    const local = desk.world[name].clone().invert().multiply(desk.world['Hand' + side])
    const axis = point(0, 0, side === 'L' ? 1 : -1).applyQuaternion(local)
    return { side, axis, bone: bones[name] }
  })

  function usePhone(p, amount, lift) {
    // 机身比桌边的窄，双腕各向内收半边的差值。
    phone.scale.setScalar(handset)
    holdPhone(p, desk.world, (side, wrist, pole, palm) => {
      const grip = side === 'L' ? 1 : smooth(p.compose / .78)
      if (!grip) return
      const inset = point(side === 'L' ? -.308 : .308, 0, side === 'L' ? -.046 : -.061)
      wrist.add(inset.multiplyScalar(1 - handset).applyQuaternion(phone.quaternion))
      wrist.y -= lift
      rig.hold(side, wrist, palm, amount * grip)
    })
    phone.position.y -= lift
    for (const { side, axis, bone } of thumbs) {
      const press = p['tap' + side]
      bone.rotateOnAxis(axis, side === 'L' ? -.4 + .505 * press : -.32 + .41 * press)
    }
  }

  // place 是上身此刻相对站着时的样子：绕 from 转过 turn，再落到 to。都在人物自己的坐标里。
  // reach 把手从眼下的姿势送到握点，不给就直接在关节上混合。
  function usePad(p, amount, lift, place, reach = rig.hold) {
    tablet.scale.setScalar(1)
    tablet.position.copy(desk.tablet.position)
    tablet.position.y += .101 + .012 * p.breath - lift
    tablet.quaternion.copy(desk.tablet.quaternion)
    const grip = pad(p)
    const centre = tablet.getWorldPosition(point())
    const direction = rotation(root), inverse = direction.clone().invert()
    // 桌边算出的握点是从屏幕中心起、按人物单位量的偏移。这里只旋转偏移，
    // 不再按房间的米制缩放一次。翻面时手掌反向补转，拇指仍落在薄边上。
    const turn = inverse.clone().multiply(grip.turn).multiply(direction)
    const wrists = ['L', 'R'].map(side => grip.wrist(side).sub(centre).applyQuaternion(inverse).add(tablet.position))
    if (place) {
      for (const v of [tablet.position, ...wrists]) v.sub(place.from).applyQuaternion(place.turn).add(place.to)
      tablet.quaternion.premultiply(place.turn)
      turn.premultiply(place.turn)
    }
    for (const [i, side] of ['L', 'R'].entries())
      reach(side, wrists[i], turn.clone().multiply(desk.world['Hand' + side]), amount)
    if (p.reach > .0001) scroll(p, {
      tablet, hand: desk.grip.L, bones,
      hold(side, wrist, pole, palm) {
        rig.hold(side, root.worldToLocal(wrist), inverse.clone().multiply(palm), amount)
      },
    })
    swipeFingers(p, bones, desk.world)
  }

  // full 是拿稳了几成。手先抬起来，掌心拢到边框时东西才显出来。
  function hands(action, full, place, reach) {
    const usingPhone = phoneActions.has(action.activity)
    const opacity = smooth((full - .45) / .36)
    showPhone(usingPhone ? opacity : 0)
    showPad(usingPhone ? 0 : opacity)
    if (!full) return
    const p = pose(action)
    // 坐着、躺着时平板下面就是膝盖和被子：从上面落到位，抬头时也不往下沉。
    if (place) p.cradle = .95
    const amount = smooth(full / .55)
    const lift = (place ? -.1 : .132) * (1 - full)
    const old = fingers.map(key => bones[key].quaternion.clone())
    for (const key of fingers) bones[key].quaternion.copy(desk.local[key])
    if (usingPhone) {
      usePhone(p, amount, lift)
      phone.visible = opacity > 0
    } else {
      usePad(p, amount, lift, place, reach)
    }
    fingers.forEach((key, i) => {
      const free = usingPhone && key.endsWith('R') ? smooth(p.compose / .78) : 1
      bones[key].quaternion.slerp(old[i], 1 - amount * free)
    })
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
  function rest() {
    showPhone(0)
    showPad(0)
  }
  function duration(activity) {
    if (activity === 'message') return 3.55
    if (activity === 'reply') return replyAt + 2.26
    return activity === 'share' ? offer.end : Infinity
  }
  rest()
  return { face, hands, rest, duration, pose }
}
