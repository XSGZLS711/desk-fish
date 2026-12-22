// 沿用桌边的读信、按键和划屏动作。房间里的人会转身，握点要先从世界坐标
// 转回站姿模型的局部空间，再由同一副骨骼求出两肘的位置。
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

export function createSocial({ scene, rig }) {
  const { root, bones, desk } = rig
  const tablet = root.getObjectByName('Tablet')
  const pad = viewing(tablet, desk.grip)
  const bedside = scene.getObjectByName('PhoneSet')
  const original = bedside.getObjectByName('Phone')
  const phone = original.clone()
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
    // 机身和床头的手机共用几何。宽度以床头原物为准，双腕各向内收半边的差值。
    const scale = original.scale.x / root.scale.x
    phone.scale.setScalar(scale)
    holdPhone(p, desk.world, (side, wrist, pole, palm) => {
      const grip = side === 'L' ? 1 : smooth(p.compose / .78)
      if (!grip) return
      const inset = point(side === 'L' ? -.308 : .308, 0, side === 'L' ? -.046 : -.061)
      wrist.add(inset.multiplyScalar(1 - scale).applyQuaternion(phone.quaternion))
      wrist.y -= lift
      rig.hold(side, wrist, palm, amount * grip)
    })
    phone.position.y -= lift
    for (const { side, axis, bone } of thumbs) {
      const press = p['tap' + side]
      bone.rotateOnAxis(axis, side === 'L' ? -.4 + .505 * press : -.32 + .41 * press)
    }
  }

  function usePad(p, amount, lift) {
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
    for (const side of ['L', 'R']) {
      const wrist = grip.wrist(side).sub(centre).applyQuaternion(inverse).add(tablet.position)
      rig.hold(side, wrist, turn.clone().multiply(desk.world['Hand' + side]), amount)
    }
    if (p.reach > .0001) scroll(p, {
      tablet, hand: desk.grip.L, bones,
      hold(side, wrist, pole, palm) {
        rig.hold(side, root.worldToLocal(wrist), inverse.clone().multiply(palm), amount)
      },
    })
    swipeFingers(p, bones, desk.world)
  }

  function update(action, full, react = {}) {
    const usingPhone = phoneActions.has(action?.activity)
    const opacity = action ? smooth((full - .45) / .36) : 0
    showPhone(usingPhone ? opacity : 0)
    showPad(usingPhone ? 0 : opacity)
    bedside.visible = !usingPhone || !opacity
    if (!action || !full) return
    const p = pose(action)
    const amount = smooth(full / .55)
    const lift = .132 * (1 - full)
    const old = fingers.map(key => bones[key].quaternion.clone())
    for (const key of fingers) bones[key].quaternion.copy(desk.local[key])
    if (usingPhone) {
      usePhone(p, amount, lift)
      phone.visible = opacity > 0
    } else {
      usePad(p, amount, lift)
    }
    fingers.forEach((key, i) => {
      const free = usingPhone && key.endsWith('R') ? smooth(p.compose / .78) : 1
      bones[key].quaternion.slerp(old[i], 1 - amount * free)
    })
    // 先低头看屏幕，再跟着读到的位置转头。等回复真正写入记录才抬眼笑。
    const before = bones.Head.quaternion.clone()
    const down = .225 * p.down + .027 * p.reach + .008 * p.breath
    rig.orient('Head', rotate(down + p.tiltX + (react.pitch ?? 0),
      p.tiltY + .24 * p.look + .007 * p.gaze, p.tiltZ + (react.roll ?? 0)))
    bones.Head.quaternion.slerp(before, 1 - full)
    rig.expression({ ...p, close: Math.max(p.close ?? 0, react.close ?? 0),
      smile: Math.min(1, (p.smile ?? 0) + (react.smile ?? 0)), sit: 0, sweep: 0, down: p.down * full, gaze: p.gaze * full })
  }
  function duration(activity) {
    if (activity === 'message') return 3.55
    if (activity === 'reply') return replyAt + 2.26
    return activity === 'share' ? offer.end : Infinity
  }
  return { update, duration, pose }
}
