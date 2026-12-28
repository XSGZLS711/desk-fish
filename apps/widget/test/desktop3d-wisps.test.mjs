// 头发外面那层薄发束长得对不对：顺着头发、两头收尖、盖得满，不穿出发带，叠着的两绺各走各的，压在里面的记得深，头发怎么动它就怎么动。
// 拿弯着的圆条和两片叶子当头发，不读模型。最后一条在真的头发上甩着头查，要用本地站姿模型。不开窗口。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Bone, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry,
  Quaternion, Scene, Skeleton, SkinnedMesh, TubeGeometry, Vector3,
} from '../spike3d/vendor/three.module.js'
import { comb } from '../desktop3d/comb.mjs'
import { sprout } from '../desktop3d/wisps.mjs'

const { abs, ceil, floor, max, min, sin } = Math
const RINGS = 60, THICK = .13
const falling = [[.9, 1.9, 0], [1.3, 1.1, 0], [1.05, .3, .15], [1.4, -.5, 0]], swept = [[-.9, 1.6, .1], [-1.5, 1.2, -.3], [-1.5, .4, -.5], [-1.1, -.4, -.2]]
const along = points => new CatmullRomCurve3(points.map(p => new Vector3(...p)))

// 一块头发接在两根骨头上：上半截跟着头，下半截跟着垂下来的那一根，中间慢慢过渡。
function wear(geometry, name = '长发') {
  const { position } = geometry.attributes, n = position.count, index = new Uint16Array(4 * n), weight = new Float32Array(4 * n)
  for (let i = 0; i < n; i++) {
    const low = min(1, max(0, .9 - position.getY(i)))
    index.set([0, 1, 0, 0], 4 * i); weight.set([1 - low, low, 0, 0], 4 * i)
  }
  geometry.setAttribute('skinIndex', new BufferAttribute(index, 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4))
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial()), head = new Bone(), hang = new Bone(), root = new Group()
  hang.position.set(1.1, .9, 0)
  head.add(hang)
  root.add(head, mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new Skeleton([head, hang]))
  mesh.name = name
  return { root, mesh, head, hang }
}
const tube = points => { const geometry = new TubeGeometry(along(points), RINGS, THICK, 14); comb(geometry); return geometry }
const spot = (mesh, i) => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)
// 一堆点离另一堆点最近的有多远。另一堆先按格子放好，找起来快。
function gaps(points, cloud) {
  const CELL = .1, cells = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, cell = x => floor(x / CELL)
  for (const p of cloud) { const k = key(cell(p.x), cell(p.y), cell(p.z)); cells.get(k)?.push(p) ?? cells.set(k, [p]) }
  return points.map(p => {
    let least = Infinity
    for (let reach = 1; least > (reach - 1) * CELL && reach < 9; reach++) for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
      if (max(abs(i), abs(j), abs(k)) < reach && reach > 1) continue
      for (const q of cells.get(key(cell(p.x) + i, cell(p.y) + j, cell(p.z) + k)) ?? []) least = min(least, p.distanceTo(q))
    }
    return least
  })
}
const now = (mesh, each = 1) => Array.from({ length: ceil(mesh.geometry.attributes.position.count / each) }, (_, i) => mesh.getVertexPosition(i * each, new Vector3()).applyMatrix4(mesh.matrixWorld))
// 一片一片拆开：连着的顶点是一片，照走了几成排好，每一排是左右两个点。
function blades(mesh) {
  const { index, attributes: { wisp } } = mesh.geometry, own = Int32Array.from({ length: wisp.count }, (_, i) => i), top = i => { while (own[i] !== i) i = own[i] = own[own[i]]; return i }
  for (let c = 0; c < index.count; c += 3) for (const k of [1, 2]) own[top(index.getX(c + k))] = top(index.getX(c))
  const all = new Map()
  for (let i = 0; i < wisp.count; i++) all.set(top(i), [...all.get(top(i)) ?? [], i])
  return [...all.values()].map(list => {
    const rows = new Map()
    for (const i of list) rows.set(wisp.getX(i), [...rows.get(wisp.getX(i)) ?? [], i])
    return [...rows].sort(([a], [b]) => a - b).map(([walked, pair]) => ({ walked: walked - 1, pair, middle: pair.reduce((sum, i) => sum.add(spot(mesh, i)), new Vector3()).divideScalar(pair.length), wide: spot(mesh, pair[0]).distanceTo(spot(mesh, pair.at(-1))) }))
  })
}

test('薄发束贴着头发从发根走到发梢，两头收成尖的，把头发盖满，飘起来的几根也弯得顺。换个发型自己重新长', () => {
  for (const points of [falling, swept]) {
    const { root, mesh } = wear(tube(points)), was = mesh.geometry.attributes.position.clone(), [grown, ...more] = sprout(root)
    assert.equal(more.length, 0)
    // 底下那一块往外蓬过了，照蓬过以后的正中来量。
    const { position, wisp } = mesh.geometry.attributes, path = Array.from({ length: RINGS + 1 }, (_, ring) => Array.from({ length: 14 }, (_, k) => spot(mesh, 15 * ring + k)).reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(14))
    const nearest = p => { let at = 0, off = Infinity; for (let i = 0; i < RINGS; i++) { const way = path[i + 1].clone().sub(path[i]), t = min(1, max(0, p.clone().sub(path[i]).dot(way) / way.lengthSq())), far = p.distanceTo(path[i].clone().addScaledVector(way, t)); if (far < off) { off = far; at = (i + t) / RINGS } } return [at, off] }
    const all = blades(grown), middles = [], floating = []
    assert.ok(all.length > 40, '只长了 ' + all.length)
    for (const blade of all) {
      assert.ok(blade[0].wide < .012 && blade.at(-1).wide < .002, `两头宽 ${blade[0].wide} ${blade.at(-1).wide}`)
      assert.ok(max(...blade.map(({ wide }) => wide)) < .05)
      assert.ok(blade[0].walked === 0 && blade.at(-1).walked === 1)
      let before = -1, high = 0
      for (const { middle } of blade) {
        const [at, off] = nearest(middle)
        // 梢头可以飘出去一截，沿着头发走的那一段要一直往下。
        if (at > .97) break
        assert.ok(at > before - .02, '往回走了')
        assert.ok(off > THICK - .03 && off < THICK + .32, `离头发正中 ${off}`)
        before = at
        high = max(high, off - THICK)
        middles.push(middle)
      }
      if (high > .06) floating.push(blade)
    }
    // 飘起来的只有几根，从面上起头，拐弯都是慢慢的。
    assert.ok(floating.length > 1 && floating.length < .2 * all.length, `飘着 ${floating.length} 根，一共 ${all.length} 根`)
    for (const blade of floating) {
      assert.ok(nearest(blade[0].middle)[1] < THICK + .02, '从半空里冒出来')
      const ways = blade.slice(1).map(({ middle }, i) => middle.clone().sub(blade[i].middle).normalize())
      ways.slice(1).forEach((way, i) => assert.ok(way.angleTo(ways[i]) < .6, '折了一个角 ' + way.angleTo(ways[i])))
    }
    // 中间那一段上，随便挑一处，旁边都有。
    for (let i = 15 * 15; i < 40 * 15; i++) {
      const p = spot(mesh, i)
      assert.ok(middles.some(q => q.distanceTo(p) < .12), '露着一块 ' + i)
    }
    // 底下那一块记着自己被盖住了。齐肩往上的都往外蓬了一点，垂到下面的一点不动。
    for (let i = 0; i < position.count; i++) {
      const from = new Vector3().fromBufferAttribute(was, i), moved = spot(mesh, i).sub(from)
      assert.equal(wisp.getX(i), -1)
      if (from.y < .2) assert.equal(moved.length(), 0)
      else if (from.y > 1) assert.ok(moved.length() > .03 && moved.length() < .12 && moved.x * from.x > 0, '往外蓬了 ' + moved.length())
    }
    // 每次长出来的都一样。
    assert.deepEqual(sprout(wear(tube(points)).root)[0].geometry.attributes.position.array, grown.geometry.attributes.position.array)
  }
})

test('贴着脖子的那一绺不往外蓬，低头、躺下时不会从脖子前面戳出来', () => {
  const { root, mesh } = wear(tube([[.1, 1.1, .15], [.12, .6, .12], [.1, 0, .12]])), was = mesh.geometry.attributes.position.array.slice()
  sprout(root)
  assert.deepEqual(mesh.geometry.attributes.position.array, was)
})

test('头发甩起来、被枕头挤开，薄发束都还贴在原来那一处上', () => {
  const geometry = tube(falling), { position } = geometry.attributes
  // 让开枕头的形变：越往下挪得越多。
  geometry.morphTargetsRelative = true
  geometry.morphAttributes.position = [new Float32BufferAttribute(Array.from({ length: position.count }, (_, i) => [0, 0, .3 * max(0, 1 - position.getY(i))]).flat(), 3)]
  const { root, mesh, head, hang } = wear(geometry), [grown] = sprout(root), hair = now(mesh), was = gaps(now(grown), hair)
  head.rotation.set(.2, .5, -.1)
  hang.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), .7))
  mesh.morphTargetInfluences[0] = 1
  root.updateMatrixWorld(true)
  mesh.skeleton.update()
  const there = now(mesh)
  assert.ok(max(...there.map((p, i) => p.distanceTo(hair[i]))) > .5)
  const off = gaps(now(grown), there).map((far, i) => far - was[i]).sort((a, b) => a - b)
  // 梢头飘在外面的那几点，离得最近的换了一处，松一点。
  assert.ok(off[floor(.98 * off.length)] < .01 && off.at(-1) < .08, `离开了 ${off[floor(.98 * off.length)]}，最多 ${off.at(-1)}`)
})

test('发带压着的地方，头发不往外蓬，薄发束伏下去从底下过，不穿出来', () => {
  const curve = along(falling), middle = curve.getPointAt(.5), way = curve.getTangentAt(.5), RADIUS = THICK + .02, HIGH = .16
  const strap = new CylinderGeometry(RADIUS, RADIUS, HIGH, 40, 6, true).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way)).translate(...middle.toArray())
  // 发带正中那一圈底下，底下那一块和薄发束各自离头发正中最远有多远。桌面上几块布并成一块，发带的名字跟在别的后面。
  const highest = name => {
    const { root, mesh } = wear(tube(falling))
    if (name) root.add(Object.assign(new Mesh(strap), { name }))
    return [mesh, ...sprout(root)].map(({ geometry: { attributes: { position } } }) => {
      let far = 0
      for (let i = 0; i < position.count; i++) {
        const p = new Vector3().fromBufferAttribute(position, i).sub(middle), down = p.dot(way)
        if (abs(down) < .3 * HIGH && p.length() < .4) far = max(far, p.addScaledVector(way, -down).length())
      }
      return far
    })
  }
  for (const far of highest()) assert.ok(far > RADIUS, '没蓬起来 ' + far)
  for (const name of ['13__白色发带', '08__腰结、13__白色发带']) for (const far of highest(name)) assert.ok(far < RADIUS, '穿出来了 ' + far)
})

// 一片叶子，正中从 from 到 to，半边宽 .2，深浅是 z，从 top 垂到 low。lockAt 照 tresses.mjs 记：第几绺，走了几成，横着在哪，多宽。
function leaf(lock, from, to, z, top = 1.6, low = -.4) {
  const sheet = new PlaneGeometry(1, 1, 8, 40), { position } = sheet.attributes, lockAt = new Float32Array(4 * position.count), paint = new Float32Array(3 * position.count)
  for (let i = 0; i < position.count; i++) {
    const across = 2 * position.getX(i), down = .5 - position.getY(i), half = .2 * min(1, 3 * (1 - down))
    lockAt.set([lock, down, across, half], 4 * i)
    paint.set([lock, 0, 0], 3 * i)
    position.setXYZ(i, from + (to - from) * down + half * across, top - (top - low) * down, z + .01 * sin(3 * across))
  }
  sheet.setAttribute('lockAt', new BufferAttribute(lockAt, 4))
  sheet.setAttribute('color', new BufferAttribute(paint, 3))
  return sheet
}
// 两片叶子并成一块头发，量好走向，长出薄发束。
function pair(...leaves) {
  const both = new BufferGeometry()
  for (const name of ['position', 'normal', 'lockAt', 'color']) {
    const [a, b] = leaves.map(sheet => sheet.attributes[name])
    both.setAttribute(name, new BufferAttribute(new Float32Array([...a.array, ...b.array]), a.itemSize))
  }
  both.setIndex([...leaves[0].index.array, ...Array.from(leaves[1].index.array, i => i + leaves[0].attributes.position.count)])
  comb(both)
  const { root, mesh } = wear(both), [grown] = sprout(root)
  return { mesh, grown }
}

test('两绺交叉着叠在一起，薄发束各走各的，底下那一绺的不冒到上面来', () => {
  const UP = .03, { grown } = pair(leaf(1, -.35, .35, 0), leaf(2, .35, -.35, UP)), { color } = grown.geometry.attributes, count = [0, 0]
  for (const blade of blades(grown)) {
    const lock = color.getX(blade[0].pair[0])
    count[lock - 1]++
    for (const { pair, middle: { x, y, z } } of blade) {
      const down = (1.6 - y) / 2, off = x - (lock === 1 ? 1 : -1) * (.7 * down - .35)
      for (const i of pair) assert.equal(color.getX(i), lock, '一片里混着两绺')
      // 半边宽 .2，整片还会往外蓬 .1。梢头伸出去的那一截可以飘开一点。
      if (down < .95) assert.ok(abs(off) < .33, `第 ${lock} 绺的偏出去 ${off}`)
      if (lock === 1 && abs(x) < .1 && abs(down - .5) < .08) assert.ok(z < UP, '冒到上面来了 ' + z)
    }
  }
  assert.ok(min(...count) > 5, count.join())
})

test('压在里面的头发记得比外面的深，被别的一绺压着的地方也深', () => {
  const mean = list => { assert.ok(list.length > 5); return list.reduce((sum, x) => sum + x, 0) / list.length }
  // 第 lock 绺上，中间一条、高低在 .2 和 1.2 之间的那几点，平均藏得多深。
  const deep = ({ geometry: { attributes: { wisp, color, position } } }, lock) => mean(Array.from({ length: wisp.count }, (_, i) => i).filter(i => color.getX(i) === lock && abs(position.getX(i)) < .1 && position.getY(i) > .2 && position.getY(i) < 1.2).map(i => wisp.getW(i)))
  // 一片在里、一片在外，隔着五厘米。里面那一片外头看不见，不长薄发束。
  const { mesh, grown } = pair(leaf(1, 0, 0, .3), leaf(2, 0, 0, .55))
  assert.ok(deep(mesh, 1) > .4)
  for (const layer of [mesh, grown]) assert.ok(deep(layer, 2) < .1)
  // 两片贴着交叉，正中在 y 是 .6 的地方。第 1 片的每一根走到那里时有多深，前后两排之间的照远近匀。
  const crossing = ({ grown }) => {
    const { wisp, color } = grown.geometry.attributes
    return mean(blades(grown).filter(([{ pair }]) => color.getX(pair[0]) === 1).flatMap(blade => blade.slice(1).flatMap((after, k) => {
      const before = blade[k], t = (before.middle.y - .6) / (before.middle.y - after.middle.y)
      return t >= 0 && t < 1 ? (1 - t) * wisp.getW(before.pair[0]) + t * wisp.getW(after.pair[0]) : []
    })))
  }
  // 压在底下的那一片在交叉的地方深。同一片放到上面，同一处就浅。
  const [under, over] = [.5, .55].map(z => crossing(pair(leaf(1, -.35, .35, z), leaf(2, .35, -.35, 1.05 - z))))
  assert.ok(under > over + .3, `压在底下 ${under}，在上面 ${over}`)
})

test('刘海的梢收窄，尖由薄发束一根根散开；鬓角的梢盖着脸的边，不收', () => {
  // 每一片走到 t 成那一排，左右两边隔多远。
  const wide = (mesh, lock, t) => { const { lockAt } = mesh.geometry.attributes, row = Array.from({ length: lockAt.count }, (_, i) => i).filter(i => lockAt.getX(i) === lock && abs(lockAt.getY(i) - t) < .001); return spot(mesh, row[0]).distanceTo(spot(mesh, row.at(-1))) }
  const leaves = () => [leaf(1, -.4, -.4, .8, 2, 1.2), leaf(2, .4, .4, .8, 2, .4)], before = leaves().map(sheet => ({ geometry: sheet })), { mesh } = pair(...leaves())
  const [fringe, temple] = [1, 2].map(lock => [.4, .9].map(t => wide(mesh, lock, t) / wide(before[lock - 1], lock, t)))
  assert.ok(fringe[0] > .95 && fringe[1] < .5, '刘海 ' + fringe)
  assert.ok(temple.every(x => x > .95 && x < 1.1), '鬓角 ' + temple)
})

test('发辫、没带骨头的、空的都不长', () => {
  const braid = wear(tube(falling), '发辫'), still = new Group(), bare = new Group(), empty = new BufferGeometry()
  still.add(new Mesh(tube(falling)))
  comb(empty)
  bare.add(new SkinnedMesh(empty))
  for (const root of [braid.root, still, bare]) assert.deepEqual(sprout(root), [])
  assert.ok(braid.mesh.geometry.attributes.wisp.array.every(x => x === 0))
})

test('真的头发上，使劲甩着头，薄发束也一直贴着头发', async () => {
  const { open, seated } = await import('./models.mjs'), { idleMotion } = await import('../desktop3d/idle.mjs'), { lightDesk } = await import('../desktop3d/lighting.mjs')
  const model = await open(), pose = seated(model), scene = new Scene(), still = idleMotion(0)
  scene.add(model.scene)
  lightDesk({ shadowMap: {}, setOpaqueSort() {} }, scene, model.scene)
  const grown = [], hair = []
  model.scene.traverse(mesh => {
    if (mesh.name === '薄发束') grown.push(mesh)
    else if (mesh.isSkinnedMesh && mesh.geometry.attributes.wisp && mesh.geometry.attributes.wisp.getX(0) < 0) hair.push(mesh)
  })
  assert.ok(grown.length && hair.length)
  const place = (meshes, each) => { model.scene.updateMatrixWorld(true); return meshes.flatMap(mesh => { mesh.skeleton.update(); return now(mesh, each) }) }
  const was = gaps(place(grown, 97), place(hair, 1)), size = model.scene.scale.x, most = was.map(() => 0)
  let clock = 0
  for (let k = 0; k < 60; k++) {
    const t = k / 30
    pose(clock += 1 / 30, { ...still, tiltY: still.tiltY + .5 * sin(7 * t), tiltX: still.tiltX + .3 * sin(9 * t + 1), tiltZ: still.tiltZ + .25 * sin(5.3 * t) })
    if (k % 12 === 11) gaps(place(grown, 97), place(hair, 1)).forEach((far, i) => { most[i] = max(most[i], (far - was[i]) / size) })
  }
  most.sort((a, b) => a - b)
  // 飘在外面的几根，离得最近的可能是旁边那一绺，松一点。
  assert.ok(most.length > 500 && most[floor(.98 * most.length)] < .02 && most.at(-1) < .1, `${most.length} 点里离开 ${most[floor(.98 * most.length)]}，最多 ${most.at(-1)}`)
})
