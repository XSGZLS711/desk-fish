// 头发和裙子是软的：跟着身子晃，停下以后再荡一两下。
// 用的是 three-vrm 的弹簧骨（MIT，见 ../spike3d/vendor/LICENSE-three-vrm.txt），虚拟形象的头发衣服通用这一套，灯塔房间也用它。
// 骨头在载入时按发丝和裙褶的走向现加，站定不动时一点不弯，头发和裙子还是模型原来的样子。
import { Bone, BufferAttribute, Matrix4, Object3D, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { VRMSpringBoneCollider, VRMSpringBoneColliderShapeCapsule, VRMSpringBoneJoint, VRMSpringBoneManager } from '../spike3d/vendor/three-vrm-springbone.module.js'
import { smooth } from './motion.mjs'
import { slack } from './stand.mjs'

const { abs, atan2, cos, floor, max, min, round, sign, sin, tanh, PI } = Math
const clamp = (x, a, b) => min(b, max(a, x))
const STEP = 1 / 60

// 窗口只比她宽一点。发梢往画面左右甩出去，过了 from 就越来越推不动，最远到 to，像贴上了鱼缸的玻璃，不会被窗口边切掉。
// ACROSS 是画面往右的方向，FACING 朝着看她的人，和 stage.mjs 的镜头一致。左边那绺的发卷宽一些，留的空也多一些。
const ACROSS = new Vector3(19, 0, -6.9).normalize(), FACING = new Vector3(6.9, 0, 19).normalize()
const GLASS = { left: { from: 1.75, to: 2.2 }, right: { from: 2.05, to: 2.5 } }

// 每一束从上到下几节。stiffness 是往回弹的力气，drag 是拖在空气里的阻力，每一步是六十分之一秒。
// sway 是像在水里那样慢慢漂的幅度。bend 是一节最多弯多少弧度，头猛地一转时头发跟着甩，不会整把飞起来。
const BACK = { knots: [1, .3, -.4, -1.1], tip: -1.85, gap: .7, stiffness: [2.1, 1.75, 1.45, 1.25], drag: [.17, .155, .14, .13], sway: .009, bend: .17 }
const TEMPLE = { knots: [.8, .35], tip: -.1, gap: .45, stiffness: [2.6, 2.1], drag: [.17, .15], sway: .009, bend: .22 }
const SKIRT = { knots: [-.62, -1.2], tip: -1.95, stiffness: [1.15, 1.1], drag: [.11, .1], sway: .004, bend: .17 }
// 大腿有 THIGH 这么粗。裙子每一节的正中离它不到 CLEAR 就被顶开，迈步、抬脚时腿不会从裙褶里穿出来。
// 站直时本来就更近的那几片，等腿再靠近 SPARE 才顶，站着不动的裙子还是模型原来的样子。
const THIGH = .28, CLEAR = .25, SPARE = .03
// 后发绕着后脑勺分成七绺，角度从正后方算起，朝她左边为正。两鬓各一绺，挂在头上。
const SECTOR = 26, LOCKS = 7, NAPE = .35
// 裙子绕着身子分成八片，第零片在正前方，往她左边数。
const PANELS = 8, WAIST = .53
const panelAt = (x, z) => (atan2(x, z - WAIST) / (2 * PI) * PANELS + PANELS) % PANELS

/**
 * 给头发和裙子加上骨头。要在接成整块之前、骨架还是建模姿势的时候调用。
 * 返回的函数在每次摆好姿势以后调用：t 是时刻，weight 是跟着晃几成，0 时照原样挂着。
 * held 是左右两手各把裙边捏住几成，捏着的那几片不自己荡。
 */
export function flowing(root, bones) {
  const hair = [], cloth = []
  root.traverse(o => {
    if (!o.isSkinnedMesh) return
    if (/^(00|01|03|04|07|11|14|22)__/.test(o.name)) hair.push(o)
    if (/^(02__|05__|06__|24__|围裙_)/.test(o.name)) cloth.push(o)
  })
  if (!hair.length || !cloth.length) return () => {}
  const { skeleton } = hair[0], names = skeleton.bones.map(bone => bone.name), index = name => names.indexOf(name)
  const joints = [], locks = [], manager = new VRMSpringBoneManager()
  const tip = new Vector3(), toward = new Vector3(), around = new Quaternion(), upright = new Matrix4()
  root.updateMatrixWorld(true)

  // 从上到下接一串骨头，points 是每一节的起点和最后的末梢。返回第一节在骨架里排第几。
  function hang(name, parent, points, { stiffness, drag, sway, bend }, more, solid = []) {
    const first = skeleton.bones.length
    let above = parent, turned = parent.getWorldQuaternion(new Quaternion()).invert()
    const chain = points.slice(0, -1).map((at, k) => {
      const bone = new Bone()
      bone.name = `${name}-${k}`
      bone.position.copy(above.worldToLocal(at.clone()))
      bone.quaternion.copy(turned)
      above.add(bone)
      bone.updateWorldMatrix(true, false)
      skeleton.bones.push(bone)
      skeleton.boneInverses.push(new Matrix4().copy(bone.matrixWorld).invert())
      above = bone
      turned = new Quaternion()
      return bone
    })
    const end = new Object3D()
    end.position.copy(above.worldToLocal(points.at(-1).clone()))
    above.add(end)
    const own = chain.map((bone, k) => {
      const hitRadius = min(CLEAR, ...solid.map(({ shape, colliderMatrix }) => shape.calculateCollision(colliderMatrix, points[k + 1], SPARE, tip)))
      const joint = new VRMSpringBoneJoint(bone, chain[k + 1] ?? end, { stiffness: stiffness[k], dragForce: drag[k], hitRadius }, [{ colliders: solid }])
      manager.addJoint(joint)
      return { joint, k, bend, solid, power: sway * stiffness[k], held: () => 0, ...more }
    })
    joints.push(...own)
    if (/^发绺/.test(name)) locks.push({ chain, end, lever: points.reduce((sum, at) => sum + at.y - points.at(-1).y, 0) })
    return first
  }
  // 一束在某个高度的正中，取它附近那些点的平均。
  function middle(spots, near, y, reach = .14) {
    const some = spots.filter(at => near(at) && abs(at.y - y) < reach)
    if (!some.length) return reach < 1 ? middle(spots, near, y, reach * 1.6) : new Vector3(0, y, 0)
    return some.reduce((v, at) => v.add(new Vector3(at.x, 0, at.z)), new Vector3()).divideScalar(some.length).setY(y)
  }
  // 换上新的骨头编号和份量。shares 给出第 i 个点挂在哪几根骨头上，不用改的给 null。
  function bind(mesh, shares) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes, n = skinIndex.count
    const to = new skinIndex.array.constructor(4 * n), weight = new Float32Array(4 * n)
    for (let i = 0; i < n; i++) {
      const list = shares(i)?.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4)
      const total = list?.reduce((sum, [, w]) => sum + w, 0)
      for (let k = 0; k < 4; k++) {
        to[4 * i + k] = list ? list[k]?.[0] ?? 0 : skinIndex.getComponent(i, k)
        weight[4 * i + k] = list ? (list[k]?.[1] ?? 0) / total : skinWeight.getComponent(i, k)
      }
    }
    mesh.geometry.setAttribute('skinIndex', new BufferAttribute(to, 4))
    mesh.geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4))
  }

  // 头发。每个点归哪一绺，和它原来跟着头发走几成。
  const long = new Set(['Hair', 'HairEnd', 'CurlL', 'CurlR'].map(index)), head = index('Head')
  const strands = hair.map(mesh => {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes, temple = /^(03|07)__/.test(mesh.name)
    return Array.from({ length: position.count }, (_, i) => {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      if (temple) return { x, y, z, lock: x > 0 ? LOCKS : LOCKS + 1, loose: smooth((abs(x) - .51) / .33) * smooth((.97 - y) / .5) }
      let loose = 0
      for (let k = 0; k < 4; k++) if (long.has(skinIndex.getComponent(i, k))) loose += skinWeight.getComponent(i, k)
      return { x, y, z, lock: clamp(atan2(x, NAPE - z) * 180 / PI / SECTOR + (LOCKS - 1) / 2, 0, LOCKS - 1), loose }
    })
  })
  const roots = Array.from({ length: LOCKS + 2 }, (_, lock) => {
    const kind = lock < LOCKS ? BACK : TEMPLE, all = strands.flat()
    const near = at => at.loose > .3 && abs(at.lock - lock) < .5
    return hang('发绺' + lock, lock < LOCKS ? bones.Hair : bones.Head, [...kind.knots, kind.tip].map(y => middle(all, near, y)), kind, { phase: lock })
  })
  // 原来挂在四根大骨头上的份量，分给左右两绺、上下两节。跟着头走的那一份不动。
  hair.forEach((mesh, m) => bind(mesh, i => {
    const { y, lock, loose } = strands[m][i]
    if (loose < .004) return null
    const { knots, gap } = lock < LOCKS ? BACK : TEMPLE
    const row = clamp((knots[0] - y) / gap - .5, 0, knots.length - 1), r = min(knots.length - 2, floor(row)), v = row - r
    const c = lock < LOCKS ? min(LOCKS - 2, floor(lock)) : lock, u = lock - c
    const shares = [[head, 1 - loose]]
    for (const [strand, a] of lock < LOCKS ? [[c, 1 - u], [c + 1, u]] : [[c, 1]]) shares.push([roots[strand] + r, loose * a * (1 - v)], [roots[strand] + r + 1, loose * a * v])
    return shares
  }))

  // 裙子。内衬、荷叶边、围裙和上面的小鲸鱼都按站着时的位置算，几层一起动，不会互相穿出来。
  const folds = cloth.map(({ geometry: { attributes: { position }, morphAttributes } }) => {
    const down = morphAttributes.position?.at(-1)
    return Array.from({ length: position.count }, (_, i) => {
      const [x, y, z] = ['getX', 'getY', 'getZ'].map(get => position[get](i) + (down?.[get](i) ?? 0))
      return { x, y, z, panel: panelAt(x, z) }
    })
  })
  // 正前、正后的两片挂在左右裙骨的正中间。
  const centre = new Object3D()
  centre.position.copy(bones.SkirtL.position).lerp(bones.SkirtR.position, .5)
  centre.quaternion.copy(bones.SkirtL.quaternion).slerp(bones.SkirtR.quaternion, .5)
  bones.SkirtL.parent.add(centre)
  centre.updateWorldMatrix(true, false)
  const thighs = ['L', 'R'].map(side => {
    const thigh = new VRMSpringBoneCollider(new VRMSpringBoneColliderShapeCapsule({ radius: THIGH, tail: bones['Shin' + side].position.clone() }))
    bones['Thigh' + side].add(thigh)
    thigh.updateWorldMatrix(true, false)
    return thigh
  })
  const hem = folds.flat().filter(({ y }) => y < -.5)
  const panels = Array.from({ length: PANELS }, (_, j) => {
    const side = sin(2 * PI * j / PANELS), parent = abs(side) < .1 ? centre : side > 0 ? bones.SkirtL : bones.SkirtR
    const near = ({ panel }) => abs((panel - j + PANELS * 1.5) % PANELS - PANELS / 2) < .5
    return hang('裙片' + j, parent, [...SKIRT.knots, SKIRT.tip].map(y => middle(hem, near, y)), SKIRT,
      { phase: 3 + j, held: ({ L, R }) => side > .1 ? side * side * L : side < -.1 ? side * side * R : 0 }, thighs)
  })
  cloth.forEach((mesh, m) => {
    const hips = index('Hips')
    bind(mesh, i => {
      const { y, panel } = folds[m][i], row = slack(y)
      if (!row) return null
      const c = floor(panel) % PANELS, u = panel - floor(panel), r = min(1, floor(row)), v = row - r
      return [...r ? [] : [[hips, 1 - v]], ...[[c, 1 - u], [(c + 1) % PANELS, u]].flatMap(([j, a]) =>
        r ? [[panels[j], a * (1 - v)], [panels[j] + 1, a * v]] : [[panels[j], a * v]])]
    })
  })

  skeleton.boneMatrices = new Float32Array(skeleton.bones.length * 16)
  skeleton.boneTexture?.dispose()
  skeleton.boneTexture = null
  manager.setInitState()

  // 像在水里一样，一阵一阵慢慢漂过去，左右各束不同步。
  function drift(t) {
    for (const { joint, phase, k, power } of joints) {
      const x = sin(1.31 * t - .62 * phase - .5 * k) + .6 * sin(.83 * t + .9 * phase - .4 * k), z = cos(1.07 * t + .5 * phase - .6 * k)
      joint.settings.gravityDir.set(x, 0, .8 * z)
      joint.settings.gravityPower = power
    }
  }
  // 往原来的样子收回去，只留 loose 成弯度。
  function settle({ joint: { bone, _initialLocalRotation: rest } }, loose) {
    bone.quaternion.slerp(rest, 1 - loose)
    bone.updateMatrix()
    bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
  }
  // 腿还顶在里面，就让这一片贴着腿外面过去。
  function yields({ joint: { bone, child, settings } }, thigh, weight) {
    const end = tip.copy(child.position).applyMatrix4(bone.matrixWorld)
    const gap = thigh.shape.calculateCollision(thigh.colliderMatrix, end, settings.hitRadius, toward)
    if (gap >= 0) return
    const from = upright.copy(bone.parent.matrixWorld).invert()
    const after = toward.multiplyScalar(-gap * weight).add(end).applyMatrix4(from).sub(bone.position).normalize()
    bone.quaternion.premultiply(around.setFromUnitVectors(end.applyMatrix4(from).sub(bone.position).normalize(), after))
    bone.updateMatrix()
    bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
  }
  // 发梢过了线，就从发根起一节一节往里弯，正好把多出来的那一截收回来。
  function glass({ chain, end, lever }) {
    const x = tip.copy(end.position).applyMatrix4(chain.at(-1).matrixWorld).dot(ACROSS), { from, to } = GLASS[x < 0 ? 'left' : 'right']
    const over = abs(x) - from
    if (over <= 0) return
    const inward = -sign(x) * (over - (to - from) * tanh(over / (to - from))) / lever
    for (const bone of chain) {
      toward.copy(FACING).applyQuaternion(around.setFromRotationMatrix(upright.extractRotation(bone.parent.matrixWorld)).invert())
      bone.quaternion.premultiply(around.setFromAxisAngle(toward, inward))
      bone.updateMatrix()
      bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
    }
  }
  let last, asleep = true
  return (t, weight = 1, held = { L: 0, R: 0 }) => {
    const dt = t - last
    last = t
    centre.quaternion.copy(bones.SkirtL.quaternion).slerp(bones.SkirtR.quaternion, .5)
    centre.updateMatrixWorld(true)
    if (weight <= 0) {
      if (!asleep) for (const { joint } of joints) joint.reset()
      asleep = true
      return
    }
    // 刚站起来，或者时钟跳了一段：就地垂好，不从别处甩过来。
    if (asleep || !(dt >= 0 && dt <= .6)) {
      manager.reset()
      asleep = false
      return
    }
    if (dt < 1e-6) return
    drift(t)
    const steps = max(1, round(dt / STEP))
    for (let i = 0; i < steps; i++) manager.update(dt / steps)
    // 从上到下一节一节收：弯得越多越难再弯，捏住的、还没站稳的少弯一点。
    for (const one of joints) {
      const { joint: { bone, _initialLocalRotation: rest }, bend, held: grip } = one, angle = bone.quaternion.angleTo(rest)
      settle(one, weight * (1 - grip(held)) * (angle > .001 ? bend * tanh(angle / bend) / angle : 1))
      one.solid.forEach(thigh => yields(one, thigh, weight))
    }
    locks.forEach(glass)
  }
}
