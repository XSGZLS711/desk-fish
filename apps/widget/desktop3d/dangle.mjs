// 前面的头发是软的：刘海、两鬓的每一绺各挂一串弹簧骨。头一动，发根先走，发梢慢半拍甩过来，停下以后荡几下才静。
// 平时像在水里一样漂着，水波从一边走到另一边，一绺接着一绺。桌面挂件和灯塔画室共用这一份。
// 弹簧骨还是 three-vrm 那一套（见 flow.mjs），骨头在载入时现加。不晃的时候一点不弯，就是 tresses.mjs 铺好的发型。
// 单位和 portrait.mjs 一样：x 从鼻梁起，往她的左手边，y 从头顶往下，z 往她正前方，200 个单位是模型里的 1。
import { Matrix4, Vector3 } from '../spike3d/vendor/three.module.js'
import { VRMSpringBoneJoint, VRMSpringBoneManager } from '../spike3d/vendor/three-vrm-springbone.module.js'
import { aim, bind, ease, graft, regrow } from './graft.mjs'
import { smooth } from './motion.mjs'

const { abs, acos, atan2, ceil, exp, floor, hypot, max, min, round, sin, sqrt, tanh, PI } = Math
const STEP = 1 / 60

// 五种头发各挂几节、多软。嫌动得多、动得少，先改这里。
// from 是从哪儿起能动，0 是发根，1 是发梢。quick 是从上到下每一节来回摆有多快，弧度每秒，越小越软越慢，有几个数就有几节。
// calm 是阻尼比，越小荡得越久。swing 是头动起来时甩多开，bend 是整绺最多弯多少弧度。
// drift 是平时自己漂，一阵里最大的那一下发梢离开原处多远，hang 是头歪过去、躺下时往地上垂几成。
const KINDS = {
  刘海: { from: .3, quick: [13.5, 11.5, 10], calm: .28, swing: .4, bend: .75, drift: 32, hang: .1 },
  贴脸: { from: .45, quick: [16, 14, 12, 11], calm: .3, swing: .22, bend: .4, drift: 20, hang: .06 },
  鬓发: { from: .4, quick: [14, 12, 10.5, 9.5, 8.5], calm: .27, swing: .32, bend: .85, drift: 42, hang: .1 },
  耳下: { from: .16, quick: [12, 10, 8.5], calm: .25, swing: .6, bend: .85, drift: 40, hang: .1 },
  垂肩: { from: .3, quick: [11, 9, 8], calm: .23, swing: .65, bend: .9, drift: 46, hang: .1 },
}
const kindOf = ({ side, name }) => side ? KINDS[name.slice(0, 2)] ?? KINDS.鬓发 : KINDS.刘海
// 垫在最里面的不动。
const STILL = ['鬓底', '耳底']
// 头动得再急，甩头发的劲也只到这么大，模型单位每秒每秒。
const TUG = 22
// 挨着的几绺互相带着走，离这么远以内的算挨着，单位和发型一样。往两边只带这几成，各走各的。
// 往里往外几乎一起动，不然谁压着谁会乱，一绺从另一绺中间穿出来。
const NEAR = 58, ASIDE = .3, DEPTH = .9
// 往前走、被拎着跑时，头发往后飘。每走一个单位每秒，相当于多大的劲。
const AIR = .55
// 躺下、睡着以后头发搭在脸上，只漂这么多。
const LULL = .1

// 像在水里一样慢慢漂，隔几秒有一阵大一点的，最大到一。at 是这一绺在头上的位置，水波照着它一绺一绺地走过去，own 是它自己的拍子，low 是第几节。
// x 往她的左手边，z 往前。
function current(t, [x, , z], own, low) {
  const a = t - .004 * x - .0016 * z - .2 * low, gust = max(0, sin(.62 * a) * sin(.37 * a + 1.2)) ** 1.5
  return {
    x: .22 * sin(1.45 * a) + .2 * sin((1.9 + .3 * sin(own)) * a + own) + .58 * gust * sin(2.7 * a + .6 * sin(own)),
    z: .16 * sin(1.13 * a + 2) + .14 * sin((1.6 + .3 * sin(own + 2)) * a + 2 * own) + .4 * gust,
  }
}

const inside = new Vector3(0, 1.05, -.32), flat = new Vector3()
const AROUND = 96, DOWN = 64
/**
 * 脸的表面在哪。从头里面一点往四面八方量，皮肤、眼珠、睫毛里最靠外的那一层有多远，没有脸的方向是 0。
 * 返回的函数给出 v 比脸高出多少，v 是模型里的位置。
 */
function skinned(root) {
  const far = new Float32Array(AROUND * DOWN)
  const cell = ({ x, y, z }, l) => [(atan2(x, z) / PI + 1) / 2 * AROUND, acos(max(-1, min(1, y / l))) / PI * DOWN]
  root.traverse(({ isSkinnedMesh, name, geometry }) => {
    if (!isSkinnedMesh || !/^09__|^3[67]__|^睫|^眼|^外眼角|^[上下]眼睑/.test(name)) return
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const l = flat.fromBufferAttribute(p, i).sub(inside).length(), [a, d] = cell(flat, l), k = min(DOWN - 1, floor(d)) * AROUND + floor(a) % AROUND
      far[k] = max(far[k], l)
    }
  })
  // 网格稀的地方有几格量不到，照四周补上。
  const at = (a, d) => far[max(0, min(DOWN - 1, d)) * AROUND + (a + AROUND) % AROUND]
  for (let again = 0; again < 2; again++) {
    const near = far.map((l, k) => {
      const a = k % AROUND, d = floor(k / AROUND), four = [at(a - 1, d), at(a + 1, d), at(a, d - 1), at(a, d + 1)].filter(Boolean)
      return l || four.length < 3 ? l : four.reduce((sum, l) => sum + l) / four.length
    })
    far.set(near)
  }
  return v => {
    const l = flat.copy(v).sub(inside).length(), [a, d] = cell(flat, l), i = floor(a - .5), j = floor(d - .5), u = a - .5 - i, w = d - .5 - j
    let sum = 0, total = 0
    for (const [m, n, part] of [[0, 0, (1 - u) * (1 - w)], [1, 0, u * (1 - w)], [0, 1, (1 - u) * w], [1, 1, u * w]]) {
      const there = at(i + m, j + n)
      if (there) { sum += part * there; total += part }
    }
    return total > .3 ? l - sum / total : Infinity
  }
}

const model = ([x, y, z], to = new Vector3()) => to.set(x / 200, (701 - y) / 200, z / 200)

/**
 * 让前面的头发动起来。locks 是 tresses.mjs 铺好的那些绺。要在接成整块之前、骨架还是建模姿势的时候调用。
 * 返回的函数在每次摆好姿势以后调用，t 是时刻，asleep 是她睡着了。
 */
export function swaying(root, { Head }, locks) {
  if (!locks.length) return Object.assign(() => {}, { moved: () => () => {} })
  root.updateMatrixWorld(true)
  const { skeleton } = locks[0].mesh, head = skeleton.bones.indexOf(Head), into = skeleton.boneInverses[head], rest = into.clone().invert()
  const above = skinned(root), manager = new VRMSpringBoneManager(), spot = new Vector3()

  // 这一排的正中，和离脸最近的一点离脸有多远。
  const middle = ({ rows }, s, to = new Vector3()) => {
    const q = s * (rows.length - 1), i = min(rows.length - 2, floor(q)), f = q - i
    return model([0, 1, 2].map(k => rows[i][k] + f * (rows[i + 1][k] - rows[i][k])), to)
  }
  const closest = ({ mesh, first, count, rows }, s) => {
    const { position: p, lockAt } = mesh.geometry.attributes, spot = new Vector3()
    let least = Infinity
    for (let i = first; i < first + count; i++) if (abs(lockAt.getY(i) - s) < 1.5 / (rows.length - 1)) least = min(least, above(spot.fromBufferAttribute(p, i)))
    return least
  }
  const chains = locks.filter(({ name }) => !STILL.includes(name)).map((lock, n) => {
    const kind = kindOf(lock), { from, quick } = kind, knees = Array.from({ length: quick.length + 1 }, (_, k) => from + (1 - from) * k / quick.length)
    const points = knees.map(s => middle(lock, s))
    const { first, chain, end } = graft(skeleton, `绺${lock.number}`, Head, points, rest)
    // 每一绺的快慢差一点，停下来时不会一齐停。lever 是每一节都弯一点点时，发梢挪得有多远。
    const own = 1 + .09 * sin(2.4 * n + 1), lever = points.slice(0, -1).reduce((sum, p) => sum + p.distanceTo(points.at(-1)), 0)
    const joints = chain.map((bone, k) => {
      const joint = new VRMSpringBoneJoint(bone, chain[k + 1] ?? end), tail = points[k + 1], high = above(tail)
      // 弹簧在头的坐标里算，头匀速带着它走时一点不弯，快慢一变才甩起来。
      joint.center = Head
      manager.addJoint(joint)
      return {
        joint, quick: own * quick[k], stiff: (own * quick[k]) ** 2 * tail.distanceTo(points[k]), tail: tail.clone().applyMatrix4(into),
        // 不晃时末端在哪，从头里面往外是哪个方向。脖子以下的往四周算，不往下。
        home: tail, out: tail.clone().sub(inside).multiply(spot.set(1, tail.y > inside.y ? 1 : .3, 1)).normalize(), gone: new Vector3(), go: new Vector3(),
        // 往里最多还能贴近脸多少。已经挨着脸的只能往外、往两边走。
        high, room: max(.01, min(.16, closest(lock, knees[k + 1]) - .015)),
        was: new Vector3(), speed: new Vector3(), tug: new Vector3(),
      }
    })
    return { lock, kind, first, knees, joints, own: 2.4 * n, sway: kind.drift / 200 / lever, at: lock.rows[round((lock.rows.length - 1) * from)] }
  })
  // 每一节和附近的几节各带多少，连自己在内加起来是一。
  const all = chains.flatMap(({ joints }) => joints)
  for (const a of all) {
    const near = all.map(b => [b, exp(-((200 * a.home.distanceTo(b.home) / NEAR) ** 2))]).filter(([, w]) => w > .05), total = near.reduce((sum, [, w]) => sum + w, 0)
    a.near = near.map(([b, w]) => [b, w / total])
  }
  // 从上到下分给每一节，交接的地方匀匀地过渡。返回 [骨头, 份量]。
  const along = ({ first, knees }, s) => {
    let left = 1
    const shares = [[head, 0]]
    for (let k = 0; k < knees.length - 1; k++) {
      const wide = knees[1] - knees[0], past = smooth((s - knees[k]) / wide + .5)
      shares.at(-1)[1] = left * (1 - past)
      left *= past
      shares.push([first + k, 0])
    }
    shares.at(-1)[1] = left
    return shares
  }
  for (const mesh of new Set(locks.map(({ mesh }) => mesh))) {
    const { lockAt } = mesh.geometry.attributes, of = new Map(chains.map(chain => [chain.lock.number, chain]))
    bind(mesh, i => of.has(lockAt.getX(i)) ? along(of.get(lockAt.getX(i)), lockAt.getY(i)) : null)
  }
  regrow(skeleton)
  manager.setInitState()

  const force = new Vector3(), tilt = new Vector3(), aside = new Vector3(), ahead = new Vector3(), wind = new Vector3(), here = new Vector3()
  const back = new Matrix4(), toModel = new Matrix4(), toWorld = new Matrix4()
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
    for (const { joints } of chains) for (const { tail, was, speed, tug } of joints) {
      tug.copy(speed)
      speed.copy(spot.copy(tail).applyMatrix4(Head.matrixWorld)).sub(was).multiplyScalar(dt ? 1 / dt / scale : 0)
      was.copy(spot)
      tug.sub(speed).multiplyScalar(dt ? 2 / (dt + frame) : 0)
    }
    // 迎面的风。
    const { speed } = chains[0].joints[0]
    if (dt) wind.lerp(force.copy(speed).multiplyScalar(-AIR), 1 - exp(-6 * dt))
    else wind.set(0, 0, 0)
    for (const { joints } of chains) for (const { tug } of joints) {
      tug.add(wind)
      tug.multiplyScalar(TUG * tanh(tug.length() / TUG) / (tug.length() || 1))
    }
    frame = dt || STEP
  }
  // 走 dt 秒。力按时间的平方缩放，速度按前后两步的长短换算，帧率变了头发也一样软。
  function advance(t, dt) {
    for (const { kind, joints, at, own, sway } of chains) joints.forEach(({ joint: { settings }, quick, stiff, tug }, k) => {
      const { x, z } = current(t, at, own, k), loose = adrift * sway
      const power = force.copy(tilt).multiplyScalar(kind.hang).addScaledVector(aside, loose * x).addScaledVector(ahead, loose * z).multiplyScalar(stiff).addScaledVector(tug, kind.swing).length()
      settings.gravityDir.copy(force).divideScalar(power || 1)
      settings.gravityPower = scale * power * dt
      settings.stiffness = scale * stiff * dt
      settings.dragForce = 1 - exp(-2 * kind.calm * quick * dt) * dt / last
    })
    manager.update(dt)
    last = dt
  }
  // 往脸上荡过去的，贴着皮肤和睫毛停住，横着扫过眼睛时让到外面。soft 是慢慢停，不然只管最后不越过。
  function clear(p, { high, room }, soft) {
    const now = above(p)
    if (now >= high || high === Infinity) return p
    const far = here.copy(p).sub(inside).length(), deep = soft ? room * tanh((high - now) / room) : min(room, high - now)
    return p.copy(here).multiplyScalar((far + high - deep - now) / far).add(inside)
  }
  // 弯得越多越难再弯，挨着的几绺互相带着走，都不进皮肤。
  function limit() {
    toModel.copy(Head.matrixWorld).invert().premultiply(rest)
    toWorld.copy(into).premultiply(Head.matrixWorld)
    for (const { kind: { bend }, joints } of chains) {
      const angle = hypot(...joints.map(({ joint: { bone, _initialLocalRotation: rest } }) => bone.quaternion.angleTo(rest)))
      const loose = angle > .001 ? bend * tanh(angle / bend) / angle : 1
      for (const a of joints) {
        ease(a.joint, loose)
        a.gone.copy(a.joint.child.position).applyMatrix4(a.joint.bone.matrixWorld).applyMatrix4(toModel)
        clear(a.gone, a, true).sub(a.home)
      }
    }
    for (const a of all) {
      spot.set(0, 0, 0)
      for (const [b, w] of a.near) spot.addScaledVector(b.gone, w)
      const own = a.gone.dot(a.out), mean = spot.dot(a.out)
      a.go.copy(a.gone).lerp(spot, ASIDE).addScaledVector(a.out, (DEPTH - ASIDE) * (mean - own))
    }
    for (const a of all) aim(a.joint, clear(a.go.add(a.home), a).applyMatrix4(toWorld))
  }
  let clock
  const follow = (t, asleep) => {
    const dt = t - clock
    clock = t
    if (abs(dt) < 1e-6) return
    look(asleep)
    if (!(dt > 0 && dt <= .6)) {
      feel(0)
      // 睡着时会先画好后面几格，醒来时钟退回去一点，头发停在原处等它。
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
    const near = chains.flatMap(chain => {
      const { mesh, first, count } = chain.lock, { position: p, lockAt } = mesh.geometry.attributes
      return Array.from({ length: count / 2 }, (_, k) => first + k).flatMap(i => {
        const at = [200 * p.getX(i), 701 - 200 * p.getY(i), 200 * p.getZ(i)]
        return at[1] > 340 && at[1] < 560 && at[2] > 90 ? [{ at, shares: along(chain, lockAt.getY(i)) }] : []
      })
    })
    const list = places.flatMap(([x, y], i) => {
      // 离得近的头发算得重，周围没有头发的地方慢慢归零。
      const pull = new Map()
      let total = .3, deep = 0
      for (const { at, shares } of near) {
        const w = exp(-(((at[0] - x) ** 2 + (at[1] - y) ** 2) / 196))
        if (w < 1e-3) continue
        total += w
        deep += w * at[2]
        for (const [bone, part] of shares) if (bone !== head) pull.set(bone, (pull.get(bone) ?? 0) + w * part)
      }
      const parts = [...pull].map(([bone, w]) => [bone, w / total]).filter(([, w]) => w > .01)
      return parts.length ? [{ i, at: model([x, y, deep / total]), parts }] : []
    })
    const turned = new Map(list.flatMap(({ parts }) => parts.map(([bone]) => [bone, new Matrix4()])))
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
