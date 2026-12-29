/**
 * 她前面的头发：刘海、两鬓一绺一绺自己动。不动时就是铺好的发型，头一转晚一拍跟着甩，停下来就收住，
 * 怎么甩都不裂开、不戳进皮肤、不从别的头发里插出来，发梢不会一格里猛跳一下。搭在肩上的几绺不插进衣服，手和胳膊过来时让开。
 * 用本地站姿模型和手动推进的时钟，量每一绺在她头上挪了多少，单位和 portrait.mjs 一样，200 是模型里的 1。不开窗口。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { company } from '../desktop3d/attention.mjs'
import { faceShell, headShell } from '../desktop3d/crown.mjs'
import { driftMap, fringeOver } from '../desktop3d/facelight.mjs'
import { shapeHair } from '../desktop3d/hair.mjs'
import { FRINGE, TEMPLE, lining } from '../desktop3d/haircut.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { spot } from '../desktop3d/measure.mjs'
import { player } from '../desktop3d/player.mjs'
import { SETTLED, turnAt } from '../desktop3d/sway.mjs'
import { tresses } from '../desktop3d/tresses.mjs'
import { smoothBrows } from '../desktop3d/unbrow.mjs'
import { crossings } from './crossings.mjs'
import { open, seated } from './models.mjs'
import { crossed, surface } from './touching.mjs'
const { swaying } = await import('../desktop3d/dangle.mjs')

const { abs, cos, floor, hypot, max, min, sin, PI } = Math
const NAMES = [...Object.keys(FRINGE), ...['左', '右'].flatMap(side => Object.keys(TEMPLE).map(name => side + name))]
const model = await open(), pose = seated(model), still = idleMotion(0)

/** 把一个人前面的头发拿出来量。list 是每一点，ends 是会动的每一绺的发梢，now() 是一批点此刻的位置，都在建模时的坐标里。 */
function measure(root) {
  const meshes = []
  root.traverse(o => { if (o.isSkinnedMesh && /^(03|07|27)__/.test(o.name)) meshes.push(o) })
  const { skeleton } = meshes[0], head = skeleton.bones.findIndex(({ name }) => name === 'Head'), back = new Matrix4()
  const list = meshes.flatMap(mesh => {
    const { position, lockAt } = mesh.geometry.attributes
    return Array.from({ length: position.count }, (_, i) => ({
      mesh, i, lock: NAMES[lockAt.getX(i) - 1], along: lockAt.getY(i), across: lockAt.getZ(i), rest: new Vector3().fromBufferAttribute(position, i),
    }))
  })
  const moving = new Set(skeleton.bones.map(({ name }) => NAMES[/^绺(\d+)-0$/.exec(name)?.[1] - 1]))
  const ends = NAMES.filter(name => moving.has(name)).map(name => list.find(({ lock, along, across }) => lock === name && along === 1 && !across))
  const now = (some = list) => {
    root.updateMatrixWorld(true)
    skeleton.update()
    back.copy(skeleton.bones[head].matrixWorld).multiply(skeleton.boneInverses[head]).invert()
    return some.map(({ mesh, i }) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(back))
  }
  // 每个发梢比原来挪开多少：往她的左手边、往上、往前。
  const swung = () => now(ends).map((p, k) => p.sub(ends[k].rest).multiplyScalar(200))
  return { meshes, head: skeleton.bones[head], list, ends, now, swung }
}
const her = measure(model.scene)
let clock = 0
// 照 at(秒) 的样子走 length 秒，每张画完调一次 each。
function play(length, at, each, fps = 60) {
  for (let i = 1; i <= Math.round(length * fps); i++) { pose(clock += 1 / fps, at(i / fps)); each?.(i / fps, i) }
}
const smooth = u => (1 - cos(PI * min(1, max(0, u)))) / 2
const turned = much => ({ ...still, tiltY: still.tiltY + much })
// 使劲甩头：左右、点头、歪头一起来，每一样都比她平时的动作快。
const wild = t => ({ ...still, tiltY: still.tiltY + .5 * sin(7 * t), tiltX: still.tiltX + .3 * sin(9 * t + 1), tiltZ: still.tiltZ + .25 * sin(5.3 * t) })

test('铺好的每一绺从根到梢是顺的，中间没有台阶；两绺叠着，谁压着谁只有一个说法', async () => {
  const { scene } = await open()
  scene.traverse(o => { if (o.isSkinnedMesh) { smoothBrows(o); shapeHair(o) } })
  const locks = tresses(scene)
  assert.equal(locks.length, 40)
  for (const lock of locks) {
    // 深浅是从模型的表面上量的，量到盖在上面的另一绺，这里就会鼓出一截。弯得最厉害的发梢，相邻三排也只折八个单位。
    const { name, side, rows } = lock, bend = max(...[-1, 0, 1].flatMap(across => {
      const line = rows.map(row => spot(row, across))
      return line.slice(2).map((next, i) => hypot(...next.map((v, k) => v - 2 * line[i + 1][k] + line[i][k])))
    }))
    if (!lining(lock)) assert.ok(bend < 8.2, `${side < 0 ? '右' : '左'}${name}中间折了 ${bend}`)
    for (const { lock: over } of lock.under) assert.ok(!over.under.some(({ lock: other }) => other === lock), `${name}和${over.name}互相压着`)
    // 肩上的梢头露在袖子外面，得顺着往下收尖。往后勾得厉害了，一转头就折成个小爪子。
    if (name.startsWith('垂肩')) {
      const tip = rows.slice(-8).map(row => new Vector3().fromArray(row))
      const hooked = max(...tip.slice(1).map((next, i) => -next.clone().sub(tip[i]).normalize().z))
      assert.ok(hooked < .4, `${side < 0 ? '右' : '左'}${name}的梢头往后勾了 ${hooked}`)
    }
  }
})

test('刚出场时每一点都在原来的地方，站着时每一绺都看得出在漂，垫底的几片不动', () => {
  assert.equal(her.ends.length, 34)
  pose(clock, still)
  her.now().forEach((p, k) => assert.ok(p.distanceTo(her.list[k].rest) < 1e-4, `${her.list[k].lock}第 ${k} 点挪了 ${p.distanceTo(her.list[k].rest)}`))
  const low = her.ends.map(() => Infinity), high = her.ends.map(() => -Infinity)
  let quick = 0, before
  play(20, () => still, t => {
    if (t < 2) return
    const now = her.swung()
    now.forEach(({ x }, k) => { low[k] = min(low[k], x); high[k] = max(high[k], x) })
    if (before) quick = max(quick, ...now.map((p, k) => p.distanceTo(before[k]) * 60))
    before = now
  })
  her.ends.forEach(({ lock }, k) => assert.ok(high[k] - low[k] > (/贴脸|遮耳/.test(lock) ? 8 : 18) && high[k] - low[k] < 110, `${lock}左右漂了 ${high[k] - low[k]}`))
  assert.ok(quick < 220, '漂得太急 ' + quick)
  const held = her.list.filter(({ lock }) => lock.endsWith('底'))
  assert.ok(held.length > 500)
  her.now(held).forEach((p, k) => assert.ok(p.distanceTo(held[k].rest) < 1e-4))
})

test('头一转，每一绺先落在后面，再甩过头，停下来一秒多就收住', () => {
  // 两趟的时刻一样，风就一样，差出来的全是转头带起来的。
  const from = clock + 100, plain = [], swung = []
  for (const [much, rows] of [[0, plain], [.5, swung]]) {
    pose(clock = from, still)
    play(1, () => still)
    play(2.5, t => turned(much * smooth(t / .35)), () => rows.push(her.swung()))
  }
  her.ends.forEach(({ lock }, k) => {
    const gap = swung.map((row, i) => row[k].clone().sub(plain[i][k])), side = gap.map(({ x }) => x), far = gap.map(v => v.length())
    // 往她的左手边转。刘海左右甩，两鬓在头的两侧，前后甩。
    if (lock in FRINGE) assert.ok(min(...side.slice(0, 18)) < -20 && max(...side.slice(12, 60)) > 20, `${lock}落后 ${min(...side.slice(0, 18))}，甩过 ${max(...side.slice(12, 60))}`)
    assert.ok(max(...far) > 25 && max(...far) < 140, `${lock}甩了 ${max(...far)}`)
    assert.ok(max(...far.slice(90)) < 6, `${lock}停不下来 ${max(...far.slice(90))}`)
  })
})

test('每秒画二十张和一百二十张，甩出来的样子差不多', () => {
  const from = clock + 100, runs = [120, 60, 30, 20].map(fps => {
    const rows = []
    pose(clock = from, still)
    play(1, () => still, null, fps)
    play(1.5, t => turned(.5 * smooth(t / .35)), (_, i) => { if (i % (fps / 10) === 0) rows.push(her.swung()) }, fps)
    return rows
  })
  for (const rows of runs.slice(1)) {
    // 哪一刻碰到旁边那一绺会差一格，一绺两绺可以差得多，整头合起来要差不多。
    const off = rows.flatMap((row, i) => row.map((p, k) => p.distanceTo(runs[0][i][k])))
    assert.ok(off.reduce((a, b) => a + b, 0) / off.length < 9 && max(...off) < 70, `平均差了 ${off.reduce((a, b) => a + b, 0) / off.length}，最多 ${max(...off)}`)
  }
})

test('使劲甩头，头发不裂开，不戳进皮肤，也不从别的头发里插出来', () => {
  const skin = faceShell(model.scene, false), over = p => 200 * skin(p), clear = her.list.map(({ rest }) => min(0, over(rest)))
  const edges = her.meshes.flatMap(mesh => {
    const { index } = mesh.geometry, start = her.list.findIndex(one => one.mesh === mesh)
    return Array.from({ length: index.count }, (_, i) => [index.getX(i), index.getX(i % 3 === 2 ? i - 2 : i + 1)]).filter(([a, b]) => a < b).map(([a, b]) => [start + a, start + b])
  })
  // 从别的头发底下长出来的，发根本来就埋在里面。
  const bare = her.list.map(({ lock, along }) => !lock.endsWith('底') && (along > .2 || !TEMPLE[lock.slice(1)]?.root))
  const locks = NAMES.map(name => {
    const first = her.list.findIndex(({ lock }) => lock === name), { mesh, i } = her.list[first], count = her.list.filter(({ lock }) => lock === name).length
    return { first, count, geometry: new BufferGeometry().setIndex([...mesh.geometry.index.array].filter(k => k >= i && k < i + count).map(k => k - i)) }
  })
  const tangled = now => {
    for (const { geometry, first, count } of locks) geometry.setFromPoints(now.slice(first, first + count))
    return [[0, 0], [50, 5], [-50, 5]].reduce((sum, angle) => sum + crossings(locks.map(({ geometry }) => geometry), angle), 0)
  }
  pose(clock += 100, still)
  const usual = tangled(her.now()), more = []
  // 站着不动时，发根挨着的地方理得开：同一头刘海，原来的分法有一百四十几处。
  assert.ok(usual < 100, '不动时就插着 ' + usual)
  let torn = 0, deep = 0, neck = 0, far = 0
  play(4, wild, (_, i) => {
    if (i % 12) return
    const now = her.now()
    for (const [a, b] of edges) torn = max(torn, 200 * (now[a].distanceTo(now[b]) - her.list[a].rest.distanceTo(her.list[b].rest)))
    now.forEach((p, k) => {
      far = max(far, 200 * p.distanceTo(her.list[k].rest))
      if (!bare[k]) return
      // 搭在肩上的两绺荡进下巴底下，那里看不见，松一点。
      if (her.list[k].lock.includes('垂肩')) neck = max(neck, clear[k] - over(p))
      else deep = max(deep, clear[k] - over(p))
    })
    more.push(tangled(now) - usual)
  })
  assert.ok(edges.length > 10000 && usual > 0, `${edges.length} ${usual}`)
  assert.ok(far > 100 && far < 220, '最多挪了 ' + far)
  assert.ok(torn < 12, '拉长了 ' + torn)
  assert.ok(deep < 6 && neck < 16, `戳进皮肤 ${deep} ${neck}`)
  assert.ok(max(...more) < 330 && more.reduce((a, b) => a + b, 0) / more.length < 190, '插进去的地方多了 ' + more)
})

test('肩上的发梢搭在泡泡袖前头：转头看鼠标、被拎着甩，不插进衣服和脸；手和胳膊从胸前过时让开', () => {
  const { scene } = model, find = key => { let found; scene.traverse(o => { if (o.isSkinnedMesh && o.name.startsWith(key)) found ??= o }); return found }
  const tips = her.meshes.filter(({ name }) => /^0[37]/.test(name)).map(mesh => surface(mesh, i => NAMES[mesh.geometry.attributes.lockAt.getX(i) - 1].includes('垂肩')))
  const [sleeves, body, skin, arms] = [['19__', '21__'], ['06__', '23__', '33__', '34__'], ['09__'], ['30__', '31__']].map(keys => keys.map(key => surface(find(key))))
  // 四绺里有几处插进了这几块网格。
  const touch = others => {
    scene.updateMatrixWorld(true)
    for (const one of [...tips, ...others]) one.refresh()
    return tips.reduce((sum, tip) => sum + others.filter(other => crossed(tip, other)).length, 0)
  }
  // 鼠标先绕着她画圈，再把她拎起来左右甩。
  const dice = () => .5, show = player('idle', { random: dice }), mouse = company({ random: dice }), fps = 48, found = { 袖子: 0, 衣服: 0, 脸: 0 }
  let looks = 0
  clock += 100
  play(4.8, t => {
    if (t < 2.4) mouse.point({ x: 230 * sin(4.2 * t), y: -10 + 70 * sin(8.4 * t) })
    else if (t < 2.5) { mouse.point({ x: 0, y: -40 }); mouse.grab() } else mouse.carry(900 * cos(9 * t), 260 * sin(18 * t))
    show.advance(1 / fps)
    mouse.advance(1 / fps, show.free, show.lull)
    show.steady(mouse.absorbed)
    return { ...mouse.dress(show.frame(0)), marks: [] }
  }, (_, i) => {
    if (i < 12 || i % 6) return
    looks++
    found.袖子 += touch(sleeves)
    found.衣服 += touch(body)
    found.脸 += touch(skin)
  }, fps)
  // 梢头要是垂在肩窝里，这一段两只袖子会插进去将近五十次。甩得最猛的几格还会擦进去一点。
  assert.ok(looks > 30 && found.袖子 < 20 && found.衣服 < 3 && found.脸 === 0, `${looks} 格里：${JSON.stringify(found)}`)

  // 理头发时手从胸前举到鬓角，伸懒腰时两只胳膊从身前举过头顶。
  for (const [name, seed, from, to] of [['tidy', 3, .5, 1.2], ['stretch', 14, 1.2, 3]]) {
    let turn = turnAt(0, seed), hit = 0
    while (turn.hold !== '') turn = turnAt(turn.to + .01, seed)
    const start = turn.from + SETTLED
    clock += 100
    play(to + .5, t => idleMotion(start + t - .5, -Infinity, t > .5 ? { act: { name, t: t - .5 }, since: t - .5, seed } : { seed }), (t, i) => {
      if (t - .5 > from && i % 2 === 0) hit += touch(arms)
    })
    assert.equal(hit, 0, name + ' 时胳膊从肩上的发梢里穿过去')
  }
  scene.traverse(o => assert.ok(!o.isBone || o.matrixWorld.elements.every(Number.isFinite), o.name + ' 没了'))
})

test('一绺中间让皮肤、让别的头发顶出去，发梢跟着出去，不折成一个钩', () => {
  const { bones } = her.meshes[0].skeleton
  pose(clock += 100, still)
  // 每一绺最末两节，比不晃时多折了多少度。
  const last = NAMES.flatMap((_, k) => bones.filter(({ name }) => name.startsWith(`绺${k + 1}-`)).slice(-2)).map(bone => ({ bone, rest: bone.quaternion.clone() })), folds = []
  play(6, wild, (_, i) => { if (i % 3 === 0) folds.push(...last.map(({ bone, rest }) => bone.quaternion.angleTo(rest) * 180 / PI)) })
  const most = max(...folds), sharp = folds.filter(fold => fold > 60).length / folds.length
  assert.ok(most > 30 && most < 75 && sharp < .003, `最多折了 ${most} 度，折过六十度的占 ${sharp}`)
})

test('耳朵后面、脖子两边没有皮肤，量头发离头多高时也是顺的，荡过去不会忽然被顶开一截', () => {
  const over = headShell(model.scene, true)
  // 两鬓每一绺的正中，往上下、前后各挪十个单位，离头多高也差不了多少。
  const steps = her.list.filter(({ lock, across }) => !across && /^[左右]/.test(lock)).flatMap(({ rest }) => {
    const here = over(rest)
    return [[0, .05, 0], [0, -.05, 0], [0, 0, .05], [0, 0, -.05]].map(way => 200 * abs(over(new Vector3(...way).add(rest)) - here))
  })
  assert.ok(steps.length > 1000 && max(...steps) < 16, '挪十个单位差出 ' + max(...steps))
})

test('猛地看过来、画着画忽然改去接稿，发梢不会一格里跳一下', () => {
  const past = []
  // 相邻三格里，快慢一下子变了多少。
  const kick = () => {
    past.push(her.swung())
    return past.length < 3 ? 0 : max(...her.ends.map((_, k) => past.at(-1)[k].clone().addScaledVector(past.at(-2)[k], -2).add(past.at(-3)[k]).length()))
  }
  let most = 0
  clock += 100
  play(seconds('look'), t => idleMotion(1000 + t, -Infinity, { act: { name: 'look', t }, since: t, seed: 14 }), () => { most = max(most, kick()) })
  assert.ok(most < 24, '看过来时跳了 ' + most)
  const show = player('draw')
  show.advance(8.8)
  most = past.length = 0
  clock += 100
  play(3, () => (show.advance(1 / 60), show.frame()), (_, i) => {
    if (i === 60) show.request({ activity: 'receive', manual: true })
    most = max(most, kick())
  })
  assert.ok(most < 24, '改去接稿时跳了 ' + most)
})

test('时钟跳过一段，从原来的发型重新开始；退回去一点，停在原处等着', () => {
  play(1, wild)
  const before = her.swung()
  pose(clock -= .3, wild(1))
  her.swung().forEach((p, k) => assert.ok(p.distanceTo(before[k]) < 1e-4))
  pose(clock += 50, turned(.6))
  her.now().forEach((p, k) => assert.ok(p.distanceTo(her.list[k].rest) < 1e-4))
  let step = 0, last = her.swung()
  play(.5, () => turned(.6), () => { const now = her.swung(); step = max(step, ...now.map((p, k) => p.distanceTo(last[k]))); last = now })
  // 水波推起来的那一下，一张不到六个单位。从别处甩过来的话有几十。
  assert.ok(step < 8, '跳完以后一张动了 ' + step)
})

test('睡着以后头发几乎不动，隔几格画好的两张叠起来没有重影', () => {
  const show = player('sleep'), from = clock + 100
  let most = 0, count = 0
  while (show.clock < 60) {
    const { still } = show, before = show.clock > 3 && still ? her.swung() : null
    show.advance(still || 1 / 20)
    pose(clock = from + show.clock, show.frame())
    if (!before) continue
    count++
    most = max(most, ...her.swung().map((p, k) => p.distanceTo(before[k])))
  }
  // 中号挂件上一个单位不到 .2 个像素，还不到一个像素。
  assert.ok(count > 100 && most < 4.5, `${count} 次里最多挪了 ${most}`)
})

/** 另开一个人，只接上会动的头发，自己转她的头。 */
async function alone() {
  const { scene } = await open(), bones = {}
  scene.updateMatrixWorld(true)
  smoothBrows(scene)
  scene.traverse(o => { if (o.isBone) bones[o.name] = o })
  const sway = swaying(scene, bones, tresses(scene)), home = bones.Head.quaternion.clone()
  return { scene, sway, ...measure(scene), turn: (t, more) => { bones.Head.quaternion.copy(home).premultiply(more); scene.updateMatrixWorld(true); sway(t) } }
}

test('侧着躺下，刘海往低的那一侧垂，搭着不再漂', async () => {
  const { ends, swung, turn } = await alone(), tilt = new Quaternion()
  // 先往她的右手边倒，再往左手边倒。
  for (const side of [1, -1]) {
    const low = ends.map(() => Infinity), high = ends.map(() => -Infinity)
    for (let i = 0; i <= 10 * 60; i++) {
      turn(side * 100 + i / 60, tilt.setFromAxisAngle(new Vector3(0, 0, 1), side * PI / 2 * smooth(i / 60)))
      if (i > 3 * 60) swung().forEach(({ x }, k) => { low[k] = min(low[k], side * x); high[k] = max(high[k], side * x) })
    }
    ends.forEach(({ lock }, k) => {
      if (!(lock in FRINGE)) return
      assert.ok(high[k] < -5 && low[k] > -60, `${lock}垂了 ${low[k]}`)
      assert.ok(high[k] - low[k] < 6, `${lock}还漂了 ${high[k] - low[k]}`)
    })
  }
})

test('屋里的她缩到五分之一，头发照样甩，脸上的影子跟着刘海挪', async () => {
  const [big, small] = await Promise.all([alone(), alone()]), { places } = driftMap()
  const moved = big.sway.moved(places)
  // 接好以后才缩小。
  small.scene.scale.setScalar(.2)
  const drift = places.map(() => [0, 0]), k = places.findIndex(([x, y]) => abs(x) <= 10 && abs(y - 460) <= 10)
  const near = big.list.filter(({ lock, rest: p }) => lock in FRINGE && hypot(200 * p.x - places[k][0], 701 - 200 * p.y - places[k][1]) < 14), nod = new Quaternion()
  let far = 0, most = 0
  for (let i = 0; i <= 120; i++) {
    for (const { turn } of [big, small]) turn(i / 60, nod.setFromEuler(new Euler(.2 * sin(8 * i / 60), .4 * sin(5 * i / 60), 0)))
    if (i % 5) continue
    const swung = big.swung()
    far = max(far, ...swung.map(p => p.length()))
    small.swung().forEach((p, k) => assert.ok(p.distanceTo(swung[k]) < .1, `${big.ends[k].lock}差了 ${p.distanceTo(swung[k])}`))
    // 影子照头发中间那一片挪。
    moved((i, x, y) => { drift[i] = [x, y] })
    const mean = 200 * big.now(near).reduce((sum, p, j) => sum + p.x - near[j].rest.x, 0) / near.length
    most = max(most, abs(mean))
    assert.ok(abs(drift[k][0] - mean) < .3 * abs(mean) + 1.5, `影子挪了 ${drift[k][0]}，头发挪了 ${mean}`)
  }
  assert.ok(far > 40 && most > 8, `发梢甩了 ${far}，中间挪了 ${most}`)
  // 周围没有头发的地方不挪。
  assert.ok(drift.every(([x, y], i) => places[i][1] < 600 || abs(x) + abs(y) < .5))
})

test('屋里的她头比身子收小了一点，走起来头发甩得一样开', async () => {
  const [whole, less] = await Promise.all([alone(), alone()]), straight = new Quaternion()
  for (const { scene } of [whole, less]) scene.scale.setScalar(.2)
  less.scene.getObjectByName('Head').scale.setScalar(.95)
  let far = 0
  for (let i = 0; i <= 120; i++) {
    for (const { scene, turn } of [whole, less]) {
      scene.position.x = .1 * sin(7 * i / 60)
      turn(i / 60, straight)
    }
    if (i % 5) continue
    const swung = whole.swung()
    far = max(far, ...swung.map(p => p.length()))
    // 垂肩的几绺还看离胳膊有多近，头小了自然不一样。
    less.swung().forEach((p, k) => assert.ok(whole.ends[k].lock.includes('垂肩') || p.distanceTo(swung[k]) < .5, `${whole.ends[k].lock}差了 ${p.distanceTo(swung[k])}`))
  }
  assert.ok(far > 40, '发梢只甩了 ' + far)
})

test('她甩头时，额头上的影子跟着刘海走：刘海歪到一边，露出来的额头是亮的', () => {
  // 两张小图的左上角都在 (-190, 360)。盖没盖住那张一格 2 个单位，一行 190 格；挪开多少那张一格 20 个单位，一行 19 格。
  const cell = (over, x, y) => over[floor((y - 360) / 2) * 190 + floor((x + 190) / 2)]
  const { data } = pose.drift.image, resting = fringeOver(her.meshes)
  const moved = (x, y, k) => {
    const u = (x + 190) / 20 - .5, v = (y - 360) / 20 - .5, i = floor(u), j = floor(v), a = u - i, b = v - j
    const at = (i, j) => (data[2 * (19 * j + i) + k] - 128) / 2
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
  let bare = 0, left = 0, late = 0
  play(2, () => still)
  play(3, wild, (t, i) => {
    if (i % 12) return
    const spots = her.now(), now = fringeOver(her.meshes.map(mesh => ({ geometry: new BufferGeometry().setFromPoints(spots.filter((_, k) => her.list[k].mesh === mesh)).setIndex(mesh.geometry.index) })))
    for (let x = -90; x <= 90; x += 6) for (let y = 450; y <= 530; y += 6) {
      // 紧挨着头发的一圈本来就落着影子，不算。
      if ([[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].some(([across, down]) => cell(now, x + across, y + down))) continue
      bare++
      left += cell(resting, x, y)
      late += cell(resting, x - moved(x, y, 0), y - moved(x, y, 1))
    }
  })
  assert.ok(left > .25 * bare, `甩得不够，刘海只让开了 ${left} / ${bare}`)
  assert.ok(late < .08 * bare, `露着的额头上还留着 ${late} / ${bare} 处影子`)
})
