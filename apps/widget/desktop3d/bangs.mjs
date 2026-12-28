// 刘海是软的：一绺一绺搭在额头前面，头一动，发梢慢半拍跟过来，停下以后再晃一两下，平时像在水里一样轻轻漂着。
// 桌面挂件和灯塔画室共用这一份。弹簧骨还是 three-vrm 那一套（见 flow.mjs），骨头在载入时现加，
// 不晃的时候一点不弯，刘海就是模型原来的样子。
// 单位和 portrait.mjs 一样：x 从鼻梁起，往她的左手边，y 从头顶往下，z 往她正前方，200 个单位是模型里的 1。
import { Matrix4, Vector3 } from '../spike3d/vendor/three.module.js'
import { VRMSpringBoneJoint, VRMSpringBoneManager } from '../spike3d/vendor/three-vrm-springbone.module.js'
import { aim, bind, ease, graft, regrow } from './graft.mjs'
import { smooth } from './motion.mjs'

const { abs, exp, hypot, max, min, round, sin, sqrt, tanh } = Math
const STEP = 1 / 60

// 每一绺挂三节骨头，at 是三节的起点和发梢。
// tips 是跟着它走的几个尖，最后一个数是从尖上往回多长一段完全跟着它，再往上就越来越跟着头。
const LOCKS = [
  { name: '右缕', at: [[-80, 300], [-92, 385], [-114, 448], [-151, 499]], tips: [[-151, 499, 240, 30]] },
  { name: '中右', at: [[-46, 300], [-60, 385], [-50, 455], [-14, 512]], tips: [[-14, 512, 290, 18], [-35, 499, 271, 6]] },
  { name: '正中', at: [[14, 295], [14, 385], [12, 455], [10, 520]], tips: [[-20, 521, 270, 34], [40, 522, 270, 34], [29, 514, 290, 34], [49, 499, 272, 20]] },
  { name: '小弯', at: [[90, 305], [114, 350], [115, 388], [97, 422]], tips: [[97, 422, 330, 28]] },
  { name: '左缕', at: [[96, 325], [106, 395], [116, 445], [111, 491]], tips: [[111, 491, 260, 26]] },
]

// 从上到下三节来回摆有多快，弧度每秒。越往下越软，发梢比发根慢。CALM 是阻尼比，停下以后荡过头一两下就静了。
const QUICK = [20, 15.5, 12.5], CALM = .33
// 头动得再急，甩刘海的劲也只到这么大，模型单位每秒每秒。轻轻一转就看得见，猛地一转也不会整片掀起来。
const TUG = 7
// 一绺三节合起来最多弯多少弧度。三节一起收，弯的样子不变。
const BEND = .3
// 低头、歪头、躺下时，刘海往地上垂过去几成。站直时重力已经在模型捏好的样子里了，不另外算。
const HANG = .15
// 额头是一颗圆球，中心在这里，半径是 1。刘海往里最多贴到皮肤上。
const BROW = new Vector3(0, 1.355, .39)

// 发根、发际线和贴着脸侧的地方不动。脸侧从多远起算，随高度变：[y, x]。
const RIM = [[215, 40], [240, 80], [262, 108], [282, 128], [301, 141], [320, 151], [344, 161], [364, 167], [390, 172], [440, 173], [460, 170], [485, 166], [500, 158], [530, 150]]
function rim(y) {
  const i = RIM.findIndex(([at]) => y <= at)
  if (i < 1) return RIM.at(i)[1]
  const [[a, b], [c, d]] = [RIM[i - 1], RIM[i]]
  return b + (d - b) * (y - a) / (c - a)
}
// 额头的皮肤在这一点有多靠前，照脸上的网格量的，差不过三四个单位。
const skin = (x, y) => 276 - .082 * (y - 450) - .0017 * (y - 450) ** 2 - .0026 * x * x
const fixed = ([x, y, z]) => y < 262 || abs(x) > rim(y) || y > 488 && abs(x) > 138 && z < 216 || y > 366 && abs(x) > 125 && z < skin(x, y)
// 右边那片和中间那片是两块网格，挨在一起，没有接上。这一段里相距不到 SEAM 的两点当成连着的，晃起来不会裂开一道白缝。
const SEAM = 5, seam = ([x, y]) => y > 235 && y < 376 && x > -90 && x < -10

// 像在水里一样慢慢漂，隔几秒有一小阵。x 往她的左手边，z 往前，按弹力的几成算。躺下、睡着以后刘海搭在脸上，只漂 LULL 那么多。
const LULL = .1
function breeze(t) {
  const gust = max(0, sin(.71 * t) * sin(.43 * t + 1.2)) ** 2
  return { x: .02 * sin(1.7 * t) + .012 * sin(2.63 * t + 1) + .06 * gust * sin(3.1 * t), z: .014 * sin(1.31 * t + 2) + .035 * gust }
}

// 从正前方看隔多远。载入时要比几百万次，hypot 太慢。
const across = (a, b) => sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)
const apart = (a, b) => sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
function nearest(list, far, within = Infinity) {
  let best, least = within
  for (const one of list) {
    const d = far(one)
    if (d < least) { least = d; best = one }
  }
  return best
}

/**
 * 每个点跟着哪几绺、各跟几成。不动的地方是零，发梢是一，中间沿着网格匀匀地过渡，所以整片头发弯而不裂，
 * 分了叉的两绺又能各走各的。返回合并过的点，和每块网格的每个顶点是其中哪一个。
 */
function share(meshes) {
  const spots = [], found = new Map()
  const of = meshes.map(({ name, geometry: { attributes: { position: p } } }) => Int32Array.from({ length: p.count }, (_, i) => {
    const at = [200 * p.getX(i), 701 - 200 * p.getY(i), 200 * p.getZ(i)], key = at.map(v => round(20 * v)).join()
    if (!found.has(key)) {
      found.set(key, spots.length)
      spots.push({ at, mesh: name.slice(0, 2), near: new Set(), held: fixed(at), pull: new Float32Array(LOCKS.length) })
    }
    return found.get(key)
  }))
  const join = (a, b) => { a.near.add(b); b.near.add(a) }
  meshes.forEach(({ geometry: { index } }, m) => {
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => spots[of[m][index.getX(t + k)]])
      if (a !== b) join(a, b)
      if (b !== c) join(b, c)
      if (c !== a) join(c, a)
    }
  })
  const edge = spots.filter(({ at }) => seam(at))
  for (const a of edge) {
    const b = nearest(edge, b => b.mesh === a.mesh ? Infinity : apart(a.at, b.at), SEAM)
    if (b) join(a, b)
  }
  LOCKS.forEach(({ tips }, lock) => tips.forEach(([x, y, z, loose]) => {
    const start = nearest(spots, ({ at, near }) => near.size ? hypot(at[0] - x, at[1] - y, .3 * (at[2] - z)) : Infinity)
    const gone = new Map([[start, 0]])
    for (const [from] of gone) for (const to of from.near) {
      const far = gone.get(from) + across(from.at, to.at)
      if (far >= loose || far >= (gone.get(to) ?? Infinity)) continue
      gone.delete(to)
      gone.set(to, far)
    }
    for (const spot of gone.keys()) {
      spot.held = true
      spot.pull.fill(0)
      spot.pull[lock] = 1
    }
  }))
  // 其余的点取四周的平均，一遍一遍算到不再变。每次多走一截（逐次超松弛），几十遍就够。
  const reached = new Set(spots.filter(({ held }) => held))
  for (const spot of reached) for (const next of spot.near) reached.add(next)
  const free = [...reached].filter(({ held }) => !held), beside = free.map(({ near }) => Array.from(near, ({ pull }) => pull))
  for (let n = 0, change = 1; change > 1e-3 && n < 400; n++) {
    change = 0
    free.forEach(({ pull }, i) => {
      const all = beside[i]
      for (let j = 0; j < pull.length; j++) {
        let sum = 0
        for (let k = 0; k < all.length; k++) sum += all[k][j]
        const more = 1.9 * (sum / all.length - pull[j])
        pull[j] += more
        change = max(change, abs(more))
      }
    })
  }
  // 旧眉毛抹平以后留下来的点，跟着补出它的那几点走，见 unbrow.mjs。
  meshes.forEach(({ geometry: { userData: { filled } } }, m) => filled?.forEach((from, i) => {
    const spot = spots[of[m][i]]
    if (!spot.held) spot.pull.forEach((_, j) => { spot.pull[j] = from.reduce((sum, [k, w]) => sum + w * spots[of[m][k]].pull[j], 0) })
  }))
  // 零散的小碎片跟着挨得最近的头发走。
  for (const spot of spots) {
    if (reached.has(spot) || !spot.near.size) continue
    const next = nearest(free, ({ at }) => apart(at, spot.at), 12)
    if (next) spot.pull.set(next.pull)
  }
  // 她右边那片伸过来一根细绺，搭在中间的头发上面。底下的头发有一道和它配着的褶，两样错开了像长出两根，所以照抄底下的。
  for (const { at, mesh, pull } of free.filter(({ at: [x, y], mesh }) => mesh === '27' && x > -58 + .25 * max(0, 330 - y))) {
    const under = free.filter(other => other.mesh !== mesh && across(other.at, at) < 8), top = max(...under.map(other => other.at[2]))
    const layer = under.filter(other => other.at[2] > top - 8), part = layer.map(other => 1 - (across(other.at, at) / 8) ** 2)
    const total = part.reduce((a, b) => a + b, 0)
    if (total) pull.forEach((_, j) => { pull[j] = layer.reduce((sum, other, k) => sum + part[k] * other.pull[j], 0) / total })
  }
  return { spots, of }
}

/**
 * 让刘海动起来。要在两道旧眉毛抹平以后、接成整块之前调用。
 * 返回的函数在每次摆好姿势以后调用，t 是时刻，asleep 是她睡着了。
 */
export function swaying(root, { Head }) {
  const meshes = []
  root.traverse(o => { if (o.isSkinnedMesh && /^(03|27)__/.test(o.name)) meshes.push(o) })
  if (meshes.length < 2) return Object.assign(() => {}, { moved: () => () => {} })
  const { skeleton } = meshes[0], head = skeleton.bones.indexOf(Head), rest = skeleton.boneInverses[head].clone().invert()
  const { spots, of } = share(meshes)
  const model = ([x, y, z]) => new Vector3(x / 200, (701 - y) / 200, z / 200)

  root.updateMatrixWorld(true)
  const brow = BROW.clone().applyMatrix4(skeleton.boneInverses[head])
  const manager = new VRMSpringBoneManager()
  const locks = LOCKS.map(({ name, at }, lock) => {
    // 骨头埋在头发里，前后的位置取旁边那些点的平均，属于这一绺的算得重。
    const points = at.map(([x, y]) => {
      let sum = 0, total = 0
      for (const { at, pull } of spots) if (hypot(at[0] - x, at[1] - y) < 20) { sum += (pull[lock] + .01) * at[2]; total += pull[lock] + .01 }
      return model([x, y, sum / total])
    })
    const { first, chain, end } = graft(skeleton, '刘海' + name, Head, points, rest)
    const joints = chain.map((bone, k) => {
      // 弹簧在头的坐标里算，头匀速带着它走时一点不弯，快慢一变才甩起来。
      const joint = new VRMSpringBoneJoint(bone, chain[k + 1] ?? end), tail = points[k + 1]
      joint.center = Head
      manager.addJoint(joint)
      // 这一节的末端离额头中心多远，旁边的头发背面离皮肤还有多少空。
      const near = spots.filter(({ at: spot, pull }) => pull[lock] > .5 && across(spot, at[k + 1]) < 40)
      return {
        joint, far: tail.distanceTo(BROW), gap: max(1, min(20, ...near.map(({ at: [x, y, z] }) => z - skin(x, y)))) / 200,
        stiff: QUICK[k] ** 2 * tail.distanceTo(points[k]), tail: tail.clone().applyMatrix4(skeleton.boneInverses[head]),
        was: new Vector3(), speed: new Vector3(), tug: new Vector3(),
      }
    })
    return { first, joints, knees: at.map(([, y]) => y), side: at[2][0] / 170 }
  })
  // 一绺从上到下分给三节，交接的地方匀匀地过渡。
  const along = ({ first, knees: [a, b, c, d] }, y) => {
    const low = smooth((y - b) / min(44, b - a, c - b) + .5), last = smooth((y - c) / min(44, c - b, d - c) + .5)
    return [[first, 1 - low], [first + 1, low * (1 - last)], [first + 2, low * last]]
  }
  meshes.forEach((mesh, m) => bind(mesh, i => {
    const { at, pull } = spots[of[m][i]], whole = pull.reduce((a, b) => a + b, 0)
    if (whole < .004) return null
    return [[head, 1 - whole], ...locks.flatMap((lock, j) => along(lock, at[1]).map(([bone, part]) => [bone, part * pull[j]]))]
  }))
  regrow(skeleton)
  manager.setInitState()

  const force = new Vector3(), tilt = new Vector3(), aside = new Vector3(), ahead = new Vector3(), spot = new Vector3()
  let scale = 1, last = STEP, frame = STEP, adrift = 1
  // 头现在朝哪边、多大。屋里的她到摆第一个姿势时才缩小，所以每次现量。
  function look(asleep) {
    const { elements: e } = Head.matrixWorld
    scale = hypot(e[0], e[1], e[2])
    aside.set(e[0], e[1], e[2]).divideScalar(scale)
    ahead.set(e[8], e[9], e[10]).divideScalar(scale)
    // 头歪过去以后，往地上垂的方向和站直时差多少。
    tilt.set(e[4], e[5], e[6]).divideScalar(scale)
    adrift = asleep ? LULL : LULL + (1 - LULL) * smooth((tilt.y - .55) / .3)
    tilt.y -= 1
  }
  // 头带着每一节走，快慢一变，这一节就觉得自己被往反方向拽了一把。dt 是离上一张多久，不给就当头一直停在这里。
  function feel(dt) {
    for (const one of locks.flatMap(({ joints }) => joints)) {
      const { was, speed, tug } = one
      tug.copy(speed)
      speed.copy(spot.copy(one.tail).applyMatrix4(Head.matrixWorld)).sub(was).multiplyScalar(dt ? 1 / dt / scale : 0)
      was.copy(spot)
      tug.sub(speed).multiplyScalar(dt ? 2 / (dt + frame) : 0)
      tug.multiplyScalar(TUG * tanh(tug.length() / TUG) / (tug.length() || 1))
    }
    frame = dt || STEP
  }
  // 走 dt 秒。力按时间的平方缩放，速度按前后两步的长短换算，帧率变了刘海也一样软。
  function advance(t, dt) {
    for (const { joints, side } of locks) joints.forEach(({ joint: { settings }, stiff, tug }, k) => {
      const { x, z } = breeze(t - .28 * side - .16 * k)
      const power = force.copy(tilt).multiplyScalar(HANG).addScaledVector(aside, adrift * x).addScaledVector(ahead, adrift * z).multiplyScalar(stiff).add(tug).length()
      settings.gravityDir.copy(force).divideScalar(power || 1)
      settings.gravityPower = scale * power * dt
      settings.stiffness = scale * stiff * dt
      settings.dragForce = 1 - exp(-2 * CALM * QUICK[k] * dt) * dt / last
    })
    manager.update(dt)
    last = dt
  }
  // 弯得越多越难再弯。荡进额头里的，贴着皮肤停住。
  function limit() {
    const middle = force.copy(brow).applyMatrix4(Head.matrixWorld)
    for (const { joints } of locks) {
      const angle = hypot(...joints.map(({ joint: { bone, _initialLocalRotation: rest } }) => bone.quaternion.angleTo(rest)))
      const loose = angle > .001 ? BEND * tanh(angle / BEND) / angle : 1
      for (const { joint, far, gap } of joints) {
        ease(joint, loose)
        const end = spot.copy(joint.child.position).applyMatrix4(joint.bone.matrixWorld).sub(middle), now = end.length() / scale
        if (now < far) aim(joint, end.multiplyScalar((far - gap * tanh((far - now) / gap)) / now).add(middle))
      }
    }
  }
  let clock
  const follow = (t, asleep) => {
    const dt = t - clock
    clock = t
    if (abs(dt) < 1e-6) return
    look(asleep)
    if (!(dt > 0 && dt <= .6)) {
      feel(0)
      // 睡着时会先画好后面几格，醒来时钟退回去一点，刘海停在原处等它。
      // 刚出场，或者时钟跳了一段，就从原来的发型重新开始，不从别处甩过来。
      if (!(dt < 0 && dt > -.6)) manager.reset()
      return
    }
    feel(dt)
    const steps = max(1, round(dt / STEP))
    for (let i = 1; i <= steps; i++) advance(t - dt + i * dt / steps, dt / steps)
    limit()
  }
  // 从正前方看，places 里每一处 [x, y] 的头发比原来挪开了多少。返回的函数把左右、上下各多少交给 put，脸上的影子照它挪。
  follow.moved = places => {
    const near = spots.filter(({ at: [, y] }) => y > 340 && y < 560)
    const list = places.flatMap(([x, y], i) => {
      // 离得近的头发算得重，周围没有头发的地方慢慢归零。
      const pull = new Float32Array(LOCKS.length)
      let total = .3, deep = 0
      for (const spot of near) {
        const w = exp(-((across(spot.at, [x, y]) / 14) ** 2))
        total += w
        deep += w * spot.at[2]
        spot.pull.forEach((v, j) => { pull[j] += w * v })
      }
      const parts = locks.flatMap((lock, j) => along(lock, y).map(([bone, part]) => [bone, part * pull[j] / total])).filter(([, w]) => w > .01)
      return parts.length ? [{ i, at: model([x, y, deep / total]), parts }] : []
    })
    const bones = locks.flatMap(({ first }) => [first, first + 1, first + 2]), turned = new Map(bones.map(bone => [bone, new Matrix4()]))
    const back = new Matrix4()
    return put => {
      back.copy(Head.matrixWorld).invert().premultiply(rest)
      for (const [bone, turn] of turned) turn.multiplyMatrices(back, skeleton.bones[bone].matrixWorld).multiply(skeleton.boneInverses[bone])
      for (const { i, at, parts } of list) {
        let x = 0, y = 0
        for (const [bone, w] of parts) {
          spot.copy(at).applyMatrix4(turned.get(bone))
          x += w * (spot.x - at.x)
          y += w * (spot.y - at.y)
        }
        put(i, 200 * x, -200 * y)
      }
    }
  }
  return follow
}
