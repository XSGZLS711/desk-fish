// 一套骨架，两段原动画提供站姿与握笔时的指节基准。
import { AnimationMixer, Euler, Float32BufferAttribute, Quaternion, Vector3 } from '../../spike3d/vendor/three.module.js'
import { flatHand, handLibrary } from '../../desktop3d/desk-hands.mjs'
import { shapeHair } from '../../desktop3d/hair.mjs'
import { smooth } from '../../desktop3d/motion.mjs'
import { paintPortrait } from '../../desktop3d/portrait.mjs'

const v = (x, y, z) => new Vector3(x, y, z)
export const rotate = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))
const pos = node => node.getWorldPosition(v())
const quat = node => node.getWorldQuaternion(new Quaternion())

// 站姿的围裙、荷叶边和内衬共用连续权重。就座时后摆落在凳面，
// 前摆随膝盖向前铺开，保持腰线上方的领结、头发与手不受影响。
function cloth(mesh) {
  const g = mesh.geometry, p = g.attributes.position
  const delta = new Float32Array(3 * p.count)
  const hair = /^(00|01|04)__/.test(mesh.name)
  const leg = /^(10|12)__/.test(mesh.name)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    if (hair) {
      // 坐下时发尾拢到坐垫后方，后颈到腰部不移。
      delta[3 * i + 2] = -.72 * smooth((-y - .18) / 1.07)
      continue
    }
    if (leg) {
      // 大腿弯起后，后侧受坐垫支撑略微压平。
      delta[3 * i + 2] = .061 * smooth((.31 - z) / .26)
      continue
    }
    const edge = smooth((-y - .5) / 1.36)
    const front = smooth((z - .28) / .82)
    const knee = front * smooth((1.34 - Math.abs(x)) / .56)
    const seat = Math.max(0, -1.479 - y)
    const lift = Math.max(0, -.69 - .176 * edge - y)
    delta[3 * i] = x * .08 * edge
    delta[3 * i + 1] = seat + (lift - seat) * knee
    delta[3 * i + 2] = .51 * knee * edge
  }
  g.morphTargetsRelative = true
  g.morphAttributes.position = [new Float32BufferAttribute(delta, 3)]
  mesh.updateMorphTargets()
}

function sample(model, bones, clip) {
  const mixer = new AnimationMixer(model.scene)
  mixer.clipAction(model.animations.find(a => a.name === clip)).play()
  mixer.setTime(0)
  const world = {}, local = {}
  for (const [name, bone] of Object.entries(bones)) {
    world[name] = quat(bone)
    local[name] = bone.quaternion.clone()
  }
  const desk = {}
  if (clip === 'Watching') {
    const tablet = model.scene.getObjectByName('Tablet')
    desk.fingers = handLibrary(bones, world)
    desk.tablet = { position: tablet.position.clone(), quaternion: tablet.quaternion.clone() }
    desk.grip = { L: tablet.worldToLocal(pos(bones.HandL)), R: tablet.worldToLocal(pos(bones.HandR)) }
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(model.scene)
  return { world, local, ...desk }
}

// 原来的招呼动作五指张开。把每节的屈曲和侧收角从手掌空间转到指骨空间，
// 小指比食指多弯一些，拇指留在食指前方。只在装载时计算一次。
function relaxedFingers(walk) {
  const angles = {
    Thumb: [[.16, -.076], [.125]], Index: [[.10, -.07], [.29, -.02]],
    Middle: [[.155, .112], [.355, .04]], Ring: [[.19, .257], [.405, .15]],
    Little: [[.215, .48], [.448, .27]],
  }
  const pose = {}
  for (const side of ['L', 'R']) {
    for (const [finger, joints] of Object.entries(angles)) {
      joints.forEach(([bend, fan = 0], i) => {
        const key = finger + '0' + (i + 1) + side
        const local = walk.world[key].clone().invert().multiply(walk.world['Hand' + side])
        const curl = rotate(fan, 0, side === 'L' ? -bend : bend)
        pose[key] = walk.local[key].clone().multiply(local.clone().multiply(curl).multiply(local.invert()))
      })
    }
  }
  return pose
}

// 短臂弯起拿笔时，袖口向肩缝收拢，避免泡袖把前臂盖住。
function sleeve(mesh, shoulder, elbow) {
  const g = mesh.geometry, p = g.attributes.position
  const axis = elbow.clone().sub(shoulder).normalize()
  const delta = new Float32Array(3 * p.count), local = v()
  for (let i = 0; i < p.count; i++) {
    local.fromBufferAttribute(p, i).sub(shoulder)
    const h = local.dot(axis)
    const edge = smooth((h - .08) / .456)
    local.addScaledVector(axis, -h).multiplyScalar(-.15 * edge)
      .addScaledVector(axis, -.156 * edge).toArray(delta, i * 3)
  }
  g.morphTargetsRelative = true
  g.morphAttributes.position = [new Float32BufferAttribute(delta, 3)]
  mesh.updateMorphTargets()
  return angle => { mesh.morphTargetInfluences[0] = smooth((1.5 - angle) / .56) }
}

export function createRig(model, scale) {
  const root = model.scene, bones = {}, rest = {}, face = [], skirt = [], hair = []
  root.updateMatrixWorld(true)
  root.traverse(node => {
    if (node.isBone) {
      bones[node.name] = node
      rest[node.name] = { p: pos(node), q: quat(node) }
    }
    if (!node.isSkinnedMesh) return
    node.castShadow = node.receiveShadow = true
    node.frustumCulled = false
    shapeHair(node)
    if (/^((00|01|02|04|05|06|10|12|24)__|围裙_)/.test(node.name)) {
      cloth(node)
      if (/^(00|01|04)__/.test(node.name)) hair.push(node)
      else skirt.push(node)
    }
    if (node.morphTargetDictionary) face.push(node)
    if (node.material.isMeshPhysicalMaterial) {
      node.material.roughness = Math.max(.78, node.material.roughness)
      node.material.clearcoat = 0
      node.material.specularIntensity = .08
      if (node.material.name.startsWith('暖瓷')) node.material.emissive.setHex(0x86635e)
    }
  })
  const walk = sample(model, bones, 'Greeting')
  const relaxed = relaxedFingers(walk)
  const desk = sample(model, bones, 'Watching')
  const cuffs = {
    L: sleeve(root.getObjectByName('19__左泡袖'), rest.UpperArmL.p, rest.ForearmL.p),
    R: sleeve(root.getObjectByName('21__右泡袖'), rest.UpperArmR.p, rest.ForearmR.p),
  }
  const fingers = Object.keys(bones).filter(name => /0[12][LR]$/.test(name))
  root.getObjectByName('Tablet').visible = false
  const paint = paintPortrait(root)
  const hip = rest.Hips.p

  function frame(p, yaw) {
    root.rotation.y = yaw
    root.scale.setScalar(scale)
    root.position.copy(p).sub(hip.clone().applyQuaternion(root.quaternion).multiplyScalar(scale))
    root.updateWorldMatrix(true, false)
  }

  // 目标旋转以角色局部竖直空间表示。把父骨骼当前姿态抵消后再交给关节。
  function turn(name, q) {
    const bone = bones[name]
    bone.quaternion.copy(quat(bone.parent).invert().multiply(root.quaternion).multiply(q))
  }
  const orient = (name, delta) => turn(name, delta.multiply(rest[name].q))
  function segment(name, next, direction, twist = 0) {
    const axis = rest[next].p.clone().sub(rest[name].p).normalize()
    const q = new Quaternion().setFromUnitVectors(axis, direction.normalize())
    if (twist) q.premultiply(new Quaternion().setFromAxisAngle(direction, twist))
    orient(name, q)
  }

  // 两段骨骼的长度保持不变。用膝/肘的偏向解出关节圆上的唯一弯折位置。
  // 落笔时把肘部的支撑高度作为额外条件，握笔的指节与笔尖位置优先。
  function solve(a, b, c, goal, pole, support) {
    const origin = root.worldToLocal(pos(bones[a]))
    const axis = goal.clone().sub(origin)
    const upper = rest[a].p.distanceTo(rest[b].p), lower = rest[b].p.distanceTo(rest[c].p)
    if (support?.free) {
      // 垂臂时按屈肘角度和臂长求腕高。直接锁死腕高会让肘在摆臂中途突然绷直。
      const reach2 = upper ** 2 + lower ** 2 + 2 * upper * lower * Math.cos(support.bend)
      const drop = Math.sqrt(Math.max(0, reach2 - axis.x ** 2 - axis.z ** 2))
      axis.y += (-drop - axis.y) * support.free
    }
    const d = Math.min(upper + lower - .00001, Math.max(Math.abs(upper - lower) + .00001, axis.length()))
    axis.normalize()
    const m = (d * d + upper * upper - lower * lower) / (2 * d)
    const radius = Math.sqrt(Math.max(0, upper * upper - m * m))
    pole.addScaledVector(axis, -pole.dot(axis)).normalize()
    if (support?.weight && radius > .001) {
      const up = v(0, 1, 0).addScaledVector(axis, -axis.y)
      const h = (support.y - origin.y - m * axis.y) / (radius * up.length())
      const side = v().crossVectors(axis, up).normalize().multiplyScalar(support.sign)
      const k = Math.max(-.99, Math.min(.99, h))
      const dir = up.normalize().multiplyScalar(k).addScaledVector(side, Math.sqrt(1 - k * k))
      pole.lerp(dir, support.weight).normalize()
    }
    const bend = axis.clone().multiplyScalar(m).addScaledVector(pole, radius)
    const fore = axis.multiplyScalar(d).sub(bend)
    // 掌心转向裙侧时，上臂和前臂分担旋转，避免腕口的蒙皮拧在一起。
    const twist = support?.free ? -support.sign * support.free : 0
    segment(a, b, bend, .35 * twist)
    segment(b, c, fore, .98 * twist)
    if (support) cuffs[a.at(-1)](bend.negate().angleTo(fore))
    return fore
  }

  function poseHand(side, wrist, palm, amount, fold, brace) {
    const sign = side === 'L' ? 1 : -1
    const arm = 'UpperArm' + side, elbow = 'Forearm' + side, hand = 'Hand' + side
    const { free, back, trail } = brace
    const support = { ...brace, sign: -sign }
    const pole = v(sign, -.54 - .38 * fold, .12 - .36 * fold)
    const fingers = walk.world[hand].clone()
    // 后摆时减小肘部后引的幅度，手腕可以越过肩下，同时让肘避开突起的腰结。
    if (free) pole.lerp(v(.53 * sign, -.21, -1 + .95 * back), free)
    const fore = solve(arm, elbow, hand, wrist, pole, support)
    if (free) {
      // 原手骨的 +Y 通向指根，+Z 朝拇指。先垂下手指、让拇指朝前，
      // 再沿当帧解出的前臂方向摆动，向前时指尖稍稍落后。
      const down = new Quaternion().setFromUnitVectors(v(0, -1, 0), fore)
      const natural = down.multiply(rotate(trail, sign * .085, Math.PI - sign * .035))
      fingers.slerp(natural, free)
    }
    turn(hand, fingers.slerp(flatHand(side, .37), fold).slerp(palm, amount))
  }
  // 从这一帧原有的臂姿接手。即使中途收回道具，腕、肘、袖口也同时回到自然位置。
  function hold(side, wrist, palm, weight) {
    if (!weight) return
    const chain = ['UpperArm', 'Forearm', 'Hand'].map(name => bones[name + side])
    const previous = chain.map(bone => bone.quaternion.clone())
    poseHand(side, wrist, palm, 1, 0, { weight: 0 })
    if (weight >= 1) return
    chain.forEach((bone, i) => bone.quaternion.slerp(previous[i], 1 - weight))
    const [arm, elbow, hand] = chain.map(pos)
    cuffs[side](arm.sub(elbow).angleTo(hand.sub(elbow)))
  }
  function poseFingers(fold, open, grasp, free) {
    if (free === 1) {
      for (const key of fingers) bones[key].quaternion.copy(relaxed[key])
      return
    }
    for (const key of fingers) bones[key].quaternion.copy(desk.local[key])
    desk.fingers({ open, rest: 1 - grasp, edges: [] }, 0, 0, 0)
    for (const key of fingers) bones[key].quaternion.slerp(walk.local[key], 1 - fold).slerp(relaxed[key], free)
  }
  function poseLeg(side, foot) {
    const target = root.worldToLocal(foot.position.clone())
    const shoe = 'Foot' + side, sign = side === 'L' ? 1 : -1
    const yaw = foot.yaw - root.rotation.y
    const knee = v(.08 * sign, 0, 1).applyQuaternion(rotate(0, .42 * yaw, 0))
    solve('Thigh' + side, 'Shin' + side, shoe, target, knee)
    orient(shoe, rotate(foot.pitch, yaw, 0))
  }

  function expression(data) {
    for (const mesh of face) {
      const shape = mesh.morphTargetDictionary, w = mesh.morphTargetInfluences
      if ('闭眼' in shape) w[shape['闭眼']] = data.close
      if ('看平板' in shape) w[shape['看平板']] = data.down * (1 - data.close)
    }
    for (const mesh of skirt) mesh.morphTargetInfluences[0] = data.sit
    for (const mesh of hair) mesh.morphTargetInfluences[0] = smooth(data.sit / .78)
    root.getObjectByName('07__右鬓角').morphTargetInfluences[0] = data.sweep
    paint({ round: 0, parted: 0, delight: 0, laugh: 0, notice: 0, ...data })
  }
  const facePoint = v(0, .795, 1.23).sub(rest.Head.p).applyQuaternion(rest.Head.q.clone().invert())
  return { root, bones, desk, frame, orient, poseLeg, poseHand, hold, poseFingers, expression,
    eyes: () => bones.Head.localToWorld(facePoint.clone()) }
}
