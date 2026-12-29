// 头发是软的：刘海、两鬓的每一绺，还有头顶的呆毛，各挂一串弹簧骨。头一动，发根先走，发梢慢半拍甩过来，停下以后荡几下才静。
// 平时像在水里一样漂着，水波从一边走到另一边，一绺接着一绺。桌面挂件和灯塔画室共用这一份，背后的长发另见 flow.mjs。
// 弹簧骨还是 three-vrm 那一套，骨头在载入时现加。不晃的时候一点不弯，就是 tresses.mjs 铺好的发型。
// 单位和 portrait.mjs 一样：x 从鼻梁起，往她的左手边，y 从头顶往下，z 往她正前方，200 个单位是模型里的 1。
import { Matrix4, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { VRMSpringBoneJoint, VRMSpringBoneManager } from '../spike3d/vendor/three-vrm-springbone.module.js'
import { AHOGE } from './ahoge.mjs'
import { WHOLE, bearing, lift, plot, shell, surfaces } from './crown.mjs'
import { aim, bind, ease, graft, regrow } from './graft.mjs'
import { TEMPLE, lining } from './haircut.mjs'
import { smooth } from './motion.mjs'
import { model, spot as leaf } from './measure.mjs'
import { SWEPT } from './tresses.mjs'

const { abs, atan2, exp, floor, hypot, max, min, round, sin, tanh, PI } = Math
const STEP = 1 / 60

// 每种头发各挂几节、多软。嫌动得多、动得少，先改这里。
// from 是从哪儿起能动，0 是发根，1 是发梢。quick 是从上到下每一节来回摆有多快，弧度每秒，越小越软越慢，有几个数就有几节。
// calm 是阻尼比，越小荡得越久。swing 是头动起来时甩多开，bend 是整绺最多弯多少弧度。
// drift 是平时自己漂，一阵里最大的那一下发梢离开原处多远，hang 是头歪过去、躺下时往地上垂几成。
// 遮耳垂在耳朵前面，荡大了会让耳朵从里头戳出来，收着一点。
const KINDS = {
  刘海: { from: .3, quick: [13, 11, 9.5], calm: .23, swing: .75, bend: .85, drift: 64, hang: .1 },
  贴脸: { from: .45, quick: [16, 14, 12, 11], calm: .28, swing: .3, bend: .45, drift: 26, hang: .06 },
  鬓发: { from: .4, quick: [13.5, 11.5, 10, 9, 8], calm: .24, swing: .3, bend: .9, drift: 80, hang: .1 },
  遮耳: { from: .4, quick: [15, 14, 13, 12, 11], calm: .26, swing: .2, bend: .5, drift: 40, hang: .05 },
  耳下: { from: .1, quick: [11.5, 9.5, 8], calm: .23, swing: .52, bend: .9, drift: 80, hang: .1 },
  垂肩: { from: .15, quick: [10.5, 8.5, 7.5], calm: .22, swing: .6, bend: .95, drift: 80, hang: .1 },
  呆毛: { from: .1, quick: [18, 15, 13], calm: .15, swing: .35, bend: .5, drift: 30, hang: .03 },
}
// 头动得再急，甩头发的劲也只到这么大，模型单位每秒每秒。
const TUG = 22
// 挨着的几绺互相带着走，离这么远以内的算挨着，单位和发型一样。往两边只带这几成，各走各的。
// 往里往外几乎一起动，不然谁压着谁会乱，一绺从另一绺中间穿出来。压在底下的往外荡，不会比站着不动时
// 更贴近上面那一绺，两绺错开以后至少隔着 APART，模型单位。
const NEAR = 58, ASIDE = .3, DEPTH = .9, APART = .018
// 往前走、被拎着跑时，头发往后飘。每走一个单位每秒，相当于多大的劲。
const AIR = .55
// 躺下、睡着以后头发搭在脸上，只漂这么多。
const LULL = .06
// 荡到哪儿都离皮肤这么远，模型单位。站着不动时本来就贴着脸的，荡开以后也慢慢让到这么远。贴脸的那一绺多让一点，笑起来脸颊会鼓。
// 往里荡的，还差 SLOW 就慢下来。
const BARE = .015, CHEEK = .03, SLOW = .16
// 右边的鬓角拨到耳后时让手挡着，动得少一些，躺下时让枕头压着，一点不动，掖在它底下的也一样。拨开一成，少动 TUCK 这么多成。
// 手伸到鬓角后面拢头发时也扶着它，只剩一点晃，手指才不会从晃过来的发梢里穿过去。
// 说收就收，放开时慢慢来，不然胳膊刚放下又抬起来，头发正好甩在胳膊上。GRIP 和 EASE 是这两样有多快，每秒。
const TUCK = .61, HOLD = .85, GRIP = 30, EASE = 2
// 大臂抬到肩膀那么高时，搭在肩上的头发挨着胳膊，也不晃，它们从哪一绺底下长出来的，那一绺也不晃：动作是照着站好时的头发摆的，
// 没给荡开的留地方。ARM 是胳膊有多粗，离它 SHY 起慢慢收，模型单位。
const ARM = .15, SHY = .2
// 垂肩的两绺平时搭在泡泡袖前头。大臂抬起来、小臂从胸前过、人躺下去，那块地方要让给胳膊和枕头，梢头就收回肩窝里，
// 收到哪里见 haircut.mjs 的 give。小臂和手离梢头两倍 NIGH 起开始收，近到 NIGH 就全收回去，模型单位。
// SLIDE 是收回去、放出来有多快，每秒，起步和停下都是缓的。
const NIGH = .3, SLIDE = 18

// 像在水里一样慢慢漂，隔几秒有一阵大一点的，最大到一。at 是这一绺在头上的位置，水波照着它一绺一绺地走过去，own 是它自己的拍子，low 是第几节。
// x 往她的左手边，z 往前。
function current(t, [x, , z], own, low) {
  const a = t - .004 * x - .0016 * z - .2 * low, gust = max(0, sin(.62 * a) * sin(.37 * a + 1.2)) ** 1.5
  return {
    x: .22 * sin(1.45 * a) + .2 * sin((1.9 + .3 * sin(own)) * a + own) + .58 * gust * sin(2.7 * a + .6 * sin(own)),
    z: .16 * sin(1.13 * a + 2) + .14 * sin((1.6 + .3 * sin(own + 2)) * a + 2 * own) + .4 * gust,
  }
}

/**
 * 让头发动起来。locks 是 tresses.mjs 铺好的那些绺。要在接成整块之前、骨架还是建模姿势的时候调用。
 * 返回的函数在每次摆好姿势以后调用，t 是时刻，asleep 是她睡着了，held 是两只手扶住鬓角几成。
 */
export function swaying(root, bones, locks) {
  if (!locks.length) return Object.assign(() => {}, { moved: () => () => {} })
  root.updateMatrixWorld(true)
  const { Head } = bones, { skeleton } = locks[0].mesh, head = skeleton.bones.indexOf(Head), into = skeleton.boneInverses[head], rest = into.clone().invert()
  const manager = new VRMSpringBoneManager(), spot = new Vector3()
  // 一处离脸有多高，连眼睛睫毛一起算；不算眼睛的另有一份。
  const { face, head: around } = surfaces(root), above = around(true), skin = around(false), bald = face()
  // 头发铺成的那一层，抹平了用。每一绺挪到哪儿都顺着它的弧度走。
  const crown = shell(plot(new Set(locks.map(({ mesh }) => mesh))), { ...WHOLE, soft: 6 })

  // 分好绺的：正中照骨架，closest 是离脸最近的一点离脸有多远。
  const lone = lock => {
    const { rows, mesh, first, count, side, name, number } = lock, { position, lockAt } = mesh.geometry.attributes, n = rows.length - 1
    return {
      lock, name: '绺' + number, parent: Head, kind: side ? KINDS[name.slice(0, 2)] ?? KINDS.鬓发 : KINDS.刘海,
      middle(s) {
        const i = min(n - 1, floor(s * n)), f = s * n - i
        return model([0, 1, 2].map(k => rows[i][k] + f * (rows[i + 1][k] - rows[i][k])))
      },
      closest(s) {
        let least = Infinity
        for (let i = first; i < first + count; i++) if (abs(lockAt.getY(i) - s) < 1.5 / n) least = min(least, above(spot.fromBufferAttribute(position, i)))
        return least
      },
      // 贴着皮肤那一面上的几点：from 到 to 这一节的中间和末尾，两边和正中各一点。part 是在这一节的几成处，high 是不晃时离脸多远。
      // 本来就压在睫毛底下的，只管别陷进皮肤。本来就藏在皮肤里、藏在发际后面的边不用管，不然一荡开就当它陷了进去，整节被顶得老高。
      feelers: (from, to) => [.4, .7, 1].flatMap(part => [-1, 0, 1].map(a => {
        const at = model(leaf(rows[round((from + part * (to - from)) * n)], a, true)), over = above(at) < -.02 ? skin : above
        return { at, part, over, high: over(at) }
      })).filter(({ at, high }) => high < .3 && (high > 0 || high > -.04 && bald(at) < Infinity)),
      // 拨到耳后时，正中的这一处挪开多少。左边和刘海不用拨。
      carried(s) {
        const bend = mesh.geometry.morphAttributes.position?.find(({ name }) => name === SWEPT), sum = new Vector3()
        if (!bend) return null
        let total = 0
        for (let i = first; i < first + count; i++) if (abs(lockAt.getY(i) - s) < .6 / n) { sum.add(spot.fromBufferAttribute(bend, i)); total++ }
        return sum.divideScalar(total)
      },
    }
  }
  // 呆毛整块就是一条，已经弯成月牙了：每个顶点在从根到梢的哪里现算，正中取附近那些点的平均。
  const curl = mesh => {
    const { position: p } = mesh.geometry.attributes, spots = Array.from({ length: p.count }, (_, i) => [200 * p.getX(i), 701 - 200 * p.getY(i), 200 * p.getZ(i)])
    const down = spots.map(([x, y]) => max(0, min(1, ((atan2(x - AHOGE.x, y - AHOGE.y) + 2 * PI) % (2 * PI) - AHOGE.from) / (AHOGE.to - AHOGE.from))))
    return {
      mesh, down, name: '呆毛', parent: bones.Ahoge, kind: KINDS.呆毛, closest: () => Infinity, feelers: () => [], carried: () => null,
      middle(s) {
        const sum = [0, 0, 0]
        let total = 0
        spots.forEach((at, i) => { const w = exp(-(((down[i] - s) / .03) ** 2)); total += w; for (const k of [0, 1, 2]) sum[k] += w * at[k] })
        return model(sum.map(v => v / total))
      },
    }
  }
  const whole = []
  root.traverse(o => { if (o.isSkinnedMesh && o.name.startsWith(AHOGE.part)) whole.push(curl(o)) })
  // 从上到下分给每一节，交接的地方匀匀地过渡。返回 [骨头, 份量]。
  const along = ({ base, first, knees }, s) => {
    let left = 1
    const shares = [[base, 0]]
    for (let k = 0; k < knees.length - 1; k++) {
      const wide = knees[1] - knees[0], past = smooth((s - knees[k]) / wide + .5)
      shares.at(-1)[1] = left * (1 - past)
      left *= past
      shares.push([first + k, 0])
    }
    shares.at(-1)[1] = left
    return shares
  }
  // 从别的头发底下长出来的，挂在那一绺挨着它的那节骨头上，那一绺荡到哪儿，它就从哪儿荡起。
  const moving = locks.filter(lock => !lining(lock)), of = new Map(), chains = []
  for (const strand of [...moving.filter(({ stem }) => !stem).map(lone), ...whole, ...moving.filter(({ stem }) => stem).map(lone)]) {
    const { kind, lock } = strand, n = chains.length, { from, quick } = kind, knees = Array.from({ length: quick.length + 1 }, (_, k) => from + (1 - from) * k / quick.length)
    // 梢头往回收的时候，每一节的末端各收多少，越往下收得越多。头上三成多藏在弯梢底下，不收。
    const give = TEMPLE[lock?.name]?.give, back = s => give && new Vector3(lock.side * give[0], -give[1], give[2]).multiplyScalar(max(0, min(1, (s - .36) / .58)) / 200)
    const host = of.get(lock?.stem?.lock.number), hung = host ? along(host, lock.stem.row / (lock.stem.lock.rows.length - 1)).reduce((a, b) => b[1] > a[1] ? b : a)[0] : skeleton.bones.indexOf(strand.parent)
    const points = knees.map(strand.middle), { first, chain, end } = graft(skeleton, strand.name, skeleton.bones[hung], points, skeleton.boneInverses[hung].clone().invert())
    // 每一绺的快慢差一点，停下来时不会一齐停。lever 是每一节都弯一点点时，发梢挪得有多远。
    const bare = kind === KINDS.贴脸 ? CHEEK : BARE, own = 1 + .09 * sin(2.4 * n + 1), lever = points.slice(0, -1).reduce((sum, p) => sum + p.distanceTo(points.at(-1)), 0)
    const joints = chain.map((bone, k) => {
      const joint = new VRMSpringBoneJoint(bone, chain[k + 1] ?? end), tail = points[k + 1], high = above(tail)
      // 弹簧在头的坐标里算，头匀速带着它走时一点不弯，快慢一变才甩起来。往下每一节、挂在别的头发上的，都在上一节的坐标里算，各晃各的：
      // 上一节晃一下再去带下一节，一节一节越传越大，到梢上会整个翻过去。
      joint.center = k || host ? bone.parent : Head
      manager.addJoint(joint)
      return {
        joint, quick: own * quick[k], stiff: (own * quick[k]) ** 2 * tail.distanceTo(points[k]), tail: tail.clone().applyMatrix4(into),
        // 不晃时末端在哪，比头发那一层高出多少。gone 是荡开多少，up 是往外多少，pushed 是其中让皮肤推出去的，go 是最后摆到哪。
        // rise 是最后往外多少，wish 是还没让皮肤和别的头发推开时，now 是还没挪到那里时，least 是最少要多少才不进皮肤。free 是能动几成，拨到耳后、压在枕头上时小。
        home: tail, over: crown(tail), gone: new Vector3(), up: 0, pushed: 0, go: new Vector3(), rise: 0, wish: 0, now: 0, least: 0, free: 1,
        // 绕着头挪开多少弧度，发片跟着转过去多少。
        swung: 0, turned: 0,
        // 往里最多还能贴近脸多少。已经挨着脸的只能往外、往两边走。
        high, bare, room: max(.01, strand.closest(knees[k + 1]) - bare), long: tail.distanceTo(points[k]), down: tail.clone().sub(points[k]).normalize(), feelers: strand.feelers(knees[k], knees[k + 1]), unbend: skeleton.boneInverses[first + k],
        was: new Vector3(), speed: new Vector3(), tug: new Vector3(),
        // 这一节的根在哪，接在上一节的哪里。拨到耳后时，根和末端各挪开多少。turn 是没挪以前一共转了多少，placed 是挪过去以后的。
        back: back(knees[k + 1]), root: points[k], foot: bone.position.clone(), carried: strand.carried(knees[k]), slid: strand.carried(knees[k + 1]), turn: new Quaternion(), placed: new Quaternion(),
      }
    })
    const top = points[0]
    chains.push({ ...strand, base: hung, first, knees, joints, host, stem: host?.joints[hung - host.first], free: 1, tucked: 0, gives: !!give, want: 0, gave: 0, rush: 0, own: 2.4 * n, sway: kind.drift / 200 / lever, at: [200 * top.x, 0, 200 * top.z] })
    if (lock) of.set(lock.number, chains.at(-1))
  }
  // 每一节和附近的几节各带多少，连自己在内加起来是一。
  const all = chains.flatMap(({ joints }) => joints)
  for (const a of all) {
    const near = all.map(b => ({ b, w: exp(-((200 * a.home.distanceTo(b.home) / NEAR) ** 2)) })).filter(({ w }) => w > .05), total = near.reduce((sum, { w }) => sum + w, 0)
    a.near = near.map(({ b, w }) => ({ b, w: w / total }))
  }
  // 一绺上 s 那里往外多少，由哪几节各占几成。根上不动的地方是空的，从别的头发底下长出来的跟着那一绺。
  const rising = (chain, s) => {
    if (!chain) return []
    const { knees, joints, lock } = chain, i = max(0, min(joints.length - 1, floor((s - knees[0]) / (knees[1] - knees[0])))), f = max(0, (s - knees[i]) / (knees[1] - knees[0]))
    const before = i ? [{ a: joints[i - 1], w: 1 }] : lock?.stem ? rising(of.get(lock.stem.lock.number), lock.stem.row / (lock.stem.lock.rows.length - 1)) : []
    return [...before.map(({ a, w }) => ({ a, w: (1 - f) * w })), { a: joints[i], w: f }].filter(({ w }) => w > .01)
  }
  // 发片横着往哪边、往那边一格高多少：压在底下的一边高一边低，横着滑过去，凑到上面那一绺底下的就换成高的那边了。
  const leaning = ({ rows }, i) => {
    const [a, b] = [-.6, .6].map(across => model(leaf(rows[i], across))), wide = a.distanceTo(b)
    return wide > .01 ? { way: new Vector3().subVectors(b, a).divideScalar(wide), slope: (crown(b) - crown(a)) / wide } : { way: new Vector3(), slope: 0 }
  }
  // 谁贴着谁：low 压在 high 底下，gap 是不晃时隔着多远，roof 是压在上面的那一绺。两边都在发根上、几乎不动的不算。
  const piles = locks.flatMap(lock => lock.under.map(({ lock: over, row, by, gap }) => ({
    roof: of.get(over.number),
    low: rising(of.get(lock.number), row / (lock.rows.length - 1)), high: rising(of.get(over.number), by / (over.rows.length - 1)),
    own: leaning(lock, round(row)), above: leaning(over, round(by)), gap: gap / 200,
  }))).filter(({ low, high }) => hypot(...[...low, ...high].map(({ w }) => w)) > .3)
  for (const mesh of new Set(locks.map(({ mesh }) => mesh))) {
    const { lockAt } = mesh.geometry.attributes
    let lock, down, shares
    // 一排十几个点跟着同样的几节走，算一次就够。
    bind(mesh, i => {
      if (lockAt.getX(i) === lock && lockAt.getY(i) === down) return shares
      lock = lockAt.getX(i)
      down = lockAt.getY(i)
      return shares = of.has(lock) ? along(of.get(lock), down) : null
    })
  }
  // 发根本来跟着谁还跟着谁。
  for (const chain of chains) if (chain.mesh) bind(chain.mesh, i => {
    const shares = along(chain, chain.down[i])
    return shares[0][1] > .999 ? null : shares
  })
  regrow(skeleton)
  manager.setInitState()

  const arms = [['L', 1], ['R', -1]].map(([which, side]) => ({ side, shoulder: bones['UpperArm' + which], elbow: bones['Forearm' + which], wrist: bones['Hand' + which], at: new Vector3(), along: new Vector3(), bend: new Vector3(), fore: new Vector3(), raised: 0 }))
  const force = new Vector3(), tilt = new Vector3(), aside = new Vector3(), ahead = new Vector3(), upward = new Vector3(), wind = new Vector3()
  const back = new Matrix4(), toModel = new Matrix4(), toWorld = new Matrix4()
  const shift = new Vector3(), tip = new Vector3(), about = new Quaternion(), spin = new Quaternion()
  let scale = 1, last = STEP, frame = STEP, adrift = 1, upright = 1
  // 头现在朝哪边、多大。屋里的她到摆第一个姿势时才缩小，所以每次现量。
  function look(asleep) {
    const { elements: e } = Head.matrixWorld
    scale = hypot(e[0], e[1], e[2])
    aside.set(e[0], e[1], e[2]).divideScalar(scale)
    ahead.set(e[8], e[9], e[10]).divideScalar(scale)
    // 头歪过去以后，往地上垂的方向和站直时差多少。
    tilt.copy(upward.set(e[4], e[5], e[6]).divideScalar(scale))
    upright = smooth((tilt.y - .55) / .3)
    adrift = asleep ? LULL : LULL + (1 - LULL) * upright
    tilt.y -= 1
  }
  // 头带着每一节走，快慢一变，这一节就觉得自己被往反方向拽了一把。dt 是离上一张多久，不给就当头一直停在这里。
  // 走得多快照身子的大小算：屋里的头比身子收小了一点，头发不因为这个甩得更开。
  function feel(dt) {
    for (const { joints } of chains) for (const { tail, was, speed, tug } of joints) {
      tug.copy(speed)
      speed.copy(spot.copy(tail).applyMatrix4(Head.matrixWorld)).sub(was).multiplyScalar(dt ? Head.scale.x / dt / scale : 0)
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
  // 往脸上荡过去的，离得近了慢慢停，贴着皮肤和睫毛，横着扫过眼睛时让到外面。返回往外让了多少。
  function clear(p, { high, room }) {
    const near = min(room, SLOW), deep = high - above(p) - room + near
    if (!(deep > 0)) return 0
    const out = deep - near * tanh(deep / near)
    lift(p, out)
    return out
  }
  // 一处离胳膊的一截有多远。
  const apart = (p, at, along) => spot.subVectors(p, at).addScaledVector(along, -max(0, min(1, spot.dot(along) / along.lengthSq()))).length()
  // 不晃时的这一处，挨着抬起来的大臂几成。
  const beside = (p, { at, along, raised }) => raised && raised * smooth(1 - (apart(p, at, along) - ARM) / SHY)
  // 头现在摆在哪，每一绺挨着抬起来的大臂几成，拨到耳后几成，梢头要往回收几成。
  function brace() {
    toModel.copy(Head.matrixWorld).invert().premultiply(rest)
    toWorld.copy(into).premultiply(Head.matrixWorld)
    for (const arm of arms) {
      arm.at.setFromMatrixPosition(arm.shoulder.matrixWorld).applyMatrix4(toModel)
      arm.along.setFromMatrixPosition(arm.elbow.matrixWorld).applyMatrix4(toModel).sub(arm.at)
      arm.raised = smooth((arm.along.y + .2) / .2)
      // 小臂往前多量一截，把手掌也算上。
      arm.bend.addVectors(arm.at, arm.along)
      arm.fore.setFromMatrixPosition(arm.wrist.matrixWorld).applyMatrix4(toModel).sub(arm.bend).multiplyScalar(1.4)
    }
    // 挨着抬起来的大臂的收回原样，它们从哪一绺底下长出来的也跟着收。垂肩的快挨上时就算挨上了，不然只差一点，睡着时梢头会一直抖。
    for (const chain of chains) chain.calm = 0
    for (let n = chains.length; n--;) {
      const chain = chains[n], { joints, lock, host } = chain, arm = arms.find(({ side }) => side === lock?.side)
      if (arm) for (const { home, back } of joints) chain.calm = max(chain.calm, back ? min(1, 1.15 * beside(tip.addVectors(home, back), arm)) : beside(home, arm))
      if (host) host.calm = max(host.calm, chain.calm)
      if (chain.gives) chain.want = max(1 - upright, chain.calm, ...joints.map(({ home }) => smooth(2 - apart(home, arm.bend, arm.fore) / NIGH)))
      const { mesh } = lock ?? {}
      chain.swept = 0
      mesh?.geometry.morphAttributes.position?.forEach(({ name }, k) => {
        if (name.startsWith(SWEPT)) chain.swept += mesh.morphTargetInfluences[k]
        if (name === SWEPT) chain.tucked = mesh.morphTargetInfluences[k]
      })
    }
  }
  // 搭在泡泡袖前头的梢头收回肩窝里。dt 是 0 就一下子摆到该在的地方。
  function yielding(chain, dt) {
    const { want } = chain, gap = chain.gave - want, push = chain.rush + SLIDE * gap, left = dt ? exp(-SLIDE * dt) : 0
    chain.gave = want + (gap + push * dt) * left
    chain.rush = (chain.rush - SLIDE * push * dt) * left
    if (chain.gave < .001) return
    for (const a of chain.joints) {
      a.go.addScaledVector(a.back, chain.gave)
      aim(a.joint, toward(a))
    }
  }
  // 弯得越多越难再弯，挨着的几绺互相带着走，都不进皮肤。
  function limit(held, dt) {
    brace()
    for (const chain of chains) {
      const free = max(0, 1 - TUCK * chain.swept - (chain.lock?.side ? HOLD * held : 0)) * (1 - chain.calm)
      chain.free += (free - chain.free) * (1 - exp(-(free < chain.free ? GRIP : EASE) * dt))
      for (const a of chain.joints) a.free = chain.free
    }
    for (const { low, roof } of piles) if (roof?.free < 1) for (const { a, w } of low) a.free = min(a.free, 1 - w * (1 - roof.free))
    for (const { kind: { bend }, joints } of chains) {
      const angle = joints.reduce((sum, { joint: { bone, _initialLocalRotation: rest } }) => sum + bone.quaternion.angleTo(rest), 0)
      const loose = angle > .001 ? bend * tanh(angle / bend) / angle : 1
      for (const a of joints) {
        ease(a.joint, loose * a.free)
        a.gone.copy(a.joint.child.position).applyMatrix4(a.joint.bone.matrixWorld).applyMatrix4(toModel)
        a.pushed = clear(a.gone, a)
        a.up = crown(a.gone) - a.over
        a.gone.sub(a.home)
      }
    }
    for (const a of all) {
      let up = 0
      spot.set(0, 0, 0)
      for (const { b, w } of a.near) { spot.addScaledVector(b.gone, w); up += w * b.up }
      a.go.copy(a.gone).lerp(spot, ASIDE * a.free).add(a.home)
      a.rise = a.up + DEPTH * a.free * (up - a.up)
      // 再往里就碰到皮肤了。
      const now = crown(a.go) - a.over
      a.least = a.free ? now + a.high - a.room - above(a.go) : -Infinity
      a.now = now
      a.wish = a.rise - a.free * a.pushed
      a.rise = max(a.rise, a.least)
    }
    // 挨着的两绺现在还能凑近多少。
    for (const pile of piles) {
      force.set(0, 0, 0)
      spot.set(0, 0, 0)
      pile.total = 0
      for (const { a, w } of pile.low) { spot.addScaledVector(a.go, w).addScaledVector(a.home, -w); pile.total += a.free * w * w }
      for (const { a, w } of pile.high) { force.addScaledVector(a.go, w).addScaledVector(a.home, -w); pile.total += a.free * w * w }
      const near = pile.gap + max(-.05, min(0, pile.own.slope * spot.dot(pile.own.way) - pile.above.slope * force.dot(pile.above.way)))
      pile.slack = near - max(pile.gap, APART * min(1, spot.distanceTo(force) / .08))
    }
    settle()
    // 绕着头挪开多少，发片就跟着转过去多少，一直是正面朝外。
    for (const { lock, joints, stem } of chains) {
      let before = stem
      for (const a of joints) {
        a.swung = lock ? bearing(a.go) - bearing(a.home) : 0
        a.turned = ((before?.swung ?? 0) + a.swung) / 2
        touch(a, a.turned - (before?.turned ?? 0))
        before = a
      }
    }
    // 让皮肤顶出来的，压在它上面的也要跟着让，再摆一遍。
    settle()
    for (const { joints } of chains) for (const a of joints) touch(a)
    for (const chain of chains) {
      if (chain.gives) yielding(chain, dt)
      if (chain.tucked) hinge(chain)
    }
  }
  // 拨到耳后的头发绕着头挪到了后面。在脸旁边荡开多少，到了那里还荡开多少，方向跟着绕过去，每一节绕着挪过去以后的根转。
  // 不然弯一点点就甩出去一大截，往两边荡变成往外翘，从挨着的那一绺里穿出来。
  function hinge({ joints, stem, tucked }) {
    joints.forEach(({ joint: { bone, _initialLocalRotation: rest }, foot, root, home, go, carried, slid, turn, placed }, k) => {
      const above = k ? joints[k - 1] : stem, from = shift.copy(carried).multiplyScalar(tucked), end = tip.copy(home).addScaledVector(slid, tucked)
      turn.copy(rest).invert().multiply(bone.quaternion)
      if (above) turn.premultiply(above.turn)
      about.setFromAxisAngle(spot.set(0, 1, 0), bearing(end) - bearing(home))
      placed.copy(about).multiply(turn).multiply(spin.copy(about).invert())
      // 末端要去的地方，和照现在这样转会朝哪边。
      const now = spot.copy(end).sub(root).sub(from).applyQuaternion(placed).normalize()
      end.add(force.subVectors(go, home).applyQuaternion(about)).sub(force.copy(from).applyQuaternion(rest).add(foot).applyMatrix4(bone.parent.matrixWorld).applyMatrix4(toModel)).normalize()
      placed.premultiply(spin.setFromUnitVectors(now, end))
      bone.quaternion.copy(placed)
      bone.quaternion.premultiply(above ? spin.copy(above.placed).invert() : rest)
      bone.position.copy(from).applyQuaternion(rest).add(foot).sub(from.applyQuaternion(bone.quaternion))
      seat(bone)
    })
  }
  function seat(bone) {
    bone.updateMatrix()
    bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
  }
  // 谁压着谁不能乱。底下的荡过头了，两边各让一半，底下的贴着皮肤让不动，就由上面的让。
  function settle() {
    // 让了这一对，旁边的又挤上了，来回让几遍。八遍以后剩下的只有一两个单位，再多也看不出来。
    for (let again = 0, most = 1; again < 8 && most > .002; again++) {
      most = 0
      trail()
      for (const { low, high, slack, total } of piles) {
        let over = -slack
        for (const { a, w } of low) over += w * a.rise
        for (const { a, w } of high) over -= w * a.rise
        if (over <= 0 || !total) continue
        most = max(most, over)
        for (const { a, w } of low) a.rise = max(a.least, a.rise - over * a.free * w / total)
        for (const { a, w } of high) a.rise += over * a.free * w / total
      }
    }
    for (const a of all) {
      lift(a.go, a.rise - a.now)
      a.now = a.rise
    }
  }
  // 一节让皮肤、让别的头发推出去了，底下几节也跟着它出去。不然只剩发梢留在原处，折成一个钩。
  function trail() {
    for (const { joints } of chains) {
      let led = 0
      for (const a of joints) {
        const own = a.rise - a.wish, to = a.free * led
        // 自己正让人往里压的，少跟一点，压得一样多就不跟。
        if (own < to) a.rise += max(0, min(1, 1 + own / led)) * (to - own)
        led = max(0, a.rise - a.wish)
      }
    }
  }
  // 把这一节摆过去。摆好以后，贴着皮肤的那一面有没有陷进去，陷了多深就把末端再往外抬多少。
  function touch(a, twist) {
    aim(a.joint, toward(a), upward, twist)
    back.multiplyMatrices(toModel, a.joint.bone.matrixWorld).multiply(a.unbend)
    let deep = 0
    for (const { at, part, over, high } of a.feelers) {
      const now = over(spot.copy(at).applyMatrix4(back)), least = high < a.bare ? high + (a.bare - high) * min(1, spot.distanceTo(at) / .1) : a.bare
      deep = max(deep, (least - now) / part)
    }
    if (deep <= 0 || !a.free) return
    lift(a.go, a.free * deep)
    a.now = a.rise = a.least = a.rise + a.free * deep
    aim(a.joint, toward(a))
  }
  // 往哪儿转。骨头不能伸缩，要去的地方离这一节的根太近，方向就会乱甩，缺的那一截顺着原来的走向补上。
  function toward({ joint: { bone }, go, long, down }) {
    const short = long - force.copy(bone.position).applyMatrix4(bone.parent.matrixWorld).applyMatrix4(toModel).distanceTo(go)
    return spot.copy(go).addScaledVector(down, max(0, short)).applyMatrix4(toWorld)
  }
  // 弹簧照没拨开时的地方算，算之前把挪开的根放回去。
  function loosen() {
    for (const { joints, tucked } of chains) if (tucked) for (const { joint: { bone }, foot } of joints) {
      bone.position.copy(foot)
      seat(bone)
    }
  }
  let clock
  const follow = (t, asleep, held = 0) => {
    const dt = t - clock
    clock = t
    if (abs(dt) < 1e-6) return
    look(asleep)
    if (!(dt > 0 && dt <= .6)) {
      feel(0)
      // 睡着时会先画好后面几格，醒来时钟退回去一点，头发停在原处等它。
      // 刚出场，或者时钟跳了一段，就从原来的发型重新开始，不从别处甩过来。
      if (dt < 0 && dt > -.6) return
      loosen()
      manager.reset()
      brace()
      for (const chain of chains) if (chain.gives) {
        for (const a of chain.joints) a.go.copy(a.home)
        yielding(chain, 0)
        if (chain.tucked) hinge(chain)
      }
      return
    }
    feel(dt)
    loosen()
    const steps = max(1, round(dt / STEP))
    for (let i = 1; i <= steps; i++) advance(t - dt + i * dt / steps, dt / steps)
    limit(held, dt)
  }
  // 从正前方看，places 里每一处 [x, y] 的头发比原来挪开了多少。返回的函数把左右、上下各多少交给 put，脸上的影子照它挪。
  follow.moved = places => {
    const near = chains.filter(({ lock }) => lock).flatMap(chain => {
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
        const away = (at[0] - x) ** 2 + (at[1] - y) ** 2
        // 分量不到千分之一的不算，先看远近，载入时少算几十万次 exp。
        if (away > 1353) continue
        const w = exp(-away / 196)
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
