// 她前面的头发：刘海和两鬓，一绺一绺分开的发片。
// 模型上这几块各是连成一整张的面，怎么晃都是一块板。载入时照着它重新铺一遍：每一绺的左右两条边记在 haircut.mjs 里，
// 深浅从模型的表面上量（measure.mjs），底下的给上面的让一点空（layer.mjs），铺成前后两层、边上合拢的一片长叶子。
// 站着不动时和原来的发型一样，动起来各走各的，见 dangle.mjs。桌面挂件和灯塔画室共用这一份，模型文件不用改。
import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { surfaces } from './crown.mjs'
import { FRINGE, TEMPLE, lining } from './haircut.mjs'
import { layer } from './layer.mjs'
import { swell } from './likeness.mjs'
import { smooth } from './motion.mjs'
import { depths, facing, measure, model, spot } from './measure.mjs'

const { abs, floor, hypot, max, min, round } = Math
// 一排横着分几格。整绺挪开时，一截最多转过多少弧度。
const ACROSS = 8, MOST = 1.2

// 原来的网格上，离 (x, y, z) 最近的几点匀一匀，那里是什么颜色，写进 to 里从第 from 格起的四格。
const CELL = 14
function around({ geometry: { attributes: { position: p, color: dye } } }) {
  const cells = new Map(), at = new Float64Array(3 * p.count), key = (x, y, z) => (floor(x / CELL) + 500) * 1e6 + (floor(y / CELL) + 500) * 1e3 + floor(z / CELL) + 500
  for (let i = 0; i < p.count; i++) {
    const cell = key(at[3 * i] = 200 * p.getX(i), at[3 * i + 1] = 701 - 200 * p.getY(i), at[3 * i + 2] = 200 * p.getZ(i)), list = cells.get(cell)
    list ? list.push(i) : cells.set(cell, [i])
  }
  return ([x, y, z], to, from) => {
    let total = 0
    for (let k = 0; k < 4; k++) to[from + k] = 0
    for (let far = CELL; !total; far *= 2) for (let i = -far; i <= far; i += CELL) for (let j = -far; j <= far; j += CELL) for (let k = -far; k <= far; k += CELL) {
      const list = cells.get(key(x + i, y + j, z + k))
      if (list) for (const n of list) {
        const w = 1 / (4 + (at[3 * n] - x) ** 2 + (at[3 * n + 1] - y) ** 2 + (at[3 * n + 2] - z) ** 2) ** 2
        to[from] += w * dye.getX(n); to[from + 1] += w * dye.getY(n); to[from + 2] += w * dye.getZ(n); to[from + 3] += w * dye.getW(n)
        total += w
      }
    }
    for (let k = 0; k < 4; k++) to[from + k] /= total
  }
}

// 叶子上第 i 排第 j 格朝哪边，写进 to 里从第 from 格起的三格。grid 是一排一排的点，三个数一组。
// 到了边上慢慢转向两旁，前后两层接得圆，一绺才像有厚度。发梢缩成一点，照上一排。
function upright(grid, i, j, across, back, to, from) {
  const row = 3 * (ACROSS + 1), r = min(i, grid.length / row - 2), a = max(0, r - 1) * row + 3 * j, b = (r + 1) * row + 3 * j, c = r * row + 3 * max(0, j - 1), d = r * row + 3 * min(ACROSS, j + 1)
  const px = grid[b] - grid[a], py = grid[b + 1] - grid[a + 1], pz = grid[b + 2] - grid[a + 2], qx = grid[d] - grid[c], qy = grid[d + 1] - grid[c + 1], qz = grid[d + 2] - grid[c + 2]
  const ux = py * qz - pz * qy, uy = pz * qx - px * qz, uz = px * qy - py * qx
  const rim = across ** 4, face = (back ? 1 : -1) * (1 - rim) / (hypot(ux, uy, uz) || 1), side = (across > 0 ? rim : -rim) / (hypot(qx, qy, qz) || 1)
  const x = face * ux + side * qx, y = face * uy + side * qy, z = face * uz + side * qz, l = hypot(x, y, z) || 1
  to[from] = x / l; to[from + 1] = -y / l; to[from + 2] = z / l
}

/**
 * 整绺挪到别处去，像鬓角拨到耳后。to 说正中的某一处挪开多少，收和给都是模型里的 Vector3。
 * 一排一排地挪，发片跟着头发的走向转，长短不变：逐点去挪，梢上那几排会皱成一团。从别的头发底下长出来的，发根跟着那一绺走，垫底的不挪。
 * 返回网格上每个点挪开多少，接在形变里用。count 是网格一共有几个点。
 * 挪过去以后叠着的几绺也要分得开，apart 给出照挪到几成时的样子让，和 layer.mjs 要的那两层皮肤。不给就不让。
 */
export function carry(locks, count, to, apart) {
  const moved = new Float32Array(3 * count), v = new Vector3(), done = new Map()
  // 这一排带着的一点，挪过去以后在哪。
  const taken = ({ from, there, turns }, i, at) => at.clone().sub(from[i]).applyQuaternion(turns[i]).add(there[i])
  for (const lock of locks.filter(lock => !lining(lock)).sort((a, b) => !!a.stem - !!b.stem)) {
    const { rows, stem, first, count, mesh: { geometry: { attributes: { position, lockAt } } } } = lock
    const from = rows.map(row => model(row)), n = rows.length - 1
    let gone = from.map(at => to(at))
    if (stem) {
      const off = taken(done.get(stem.lock), stem.row, from[0]).sub(from[0]).sub(gone[0])
      gone = gone.map((d, i) => d.addScaledVector(off, 1 - smooth(i / n)))
    }
    for (let again = 0; again < 6; again++) gone = gone.map((d, i) => d.clone().multiplyScalar(.5).addScaledVector(gone[max(0, i - 1)], .25).addScaledVector(gone[min(n, i + 1)], .25))
    // 每一截转过去多少。挪得快慢差得多的地方会折回来，所以转角封了顶，再顺着抹匀，照原来的弯度一截一截接下去。
    const part = i => v.copy(from[i]).sub(from[i - 1]).normalize()
    let turns = from.map((_, i) => {
      const k = max(1, i), a = part(k).clone(), turn = new Quaternion().setFromUnitVectors(a, v.copy(from[k]).add(gone[k]).sub(from[k - 1]).sub(gone[k - 1]).normalize()), angle = turn.angleTo(new Quaternion())
      return angle > MOST ? turn.slerp(new Quaternion(), 1 - MOST / angle) : turn
    })
    for (let again = 0; again < 10; again++) turns = turns.map((turn, i) => turn.clone().slerp(turns[max(0, i - 1)].clone().slerp(turns[min(n, i + 1)], .5), .5))
    const there = [from[0].clone().add(gone[0])]
    for (let i = 1; i <= n; i++) there.push(v.copy(from[i]).sub(from[i - 1]).applyQuaternion(turns[i]).add(there[i - 1]).clone())
    done.set(lock, { from, there, turns })
    for (let k = first; k < first + count; k++) {
      v.fromBufferAttribute(position, k)
      taken(done.get(lock), round(lockAt.getY(k) * n), v).sub(v).toArray(moved, 3 * k)
    }
  }
  if (apart) clear(locks, done, moved, ...apart)
  return moved
}
// 把挪到 share 成时的每一排摆出来，照 layer.mjs 让一遍，让开多少也记进 moved 里。
function clear(locks, done, moved, share, ...skins) {
  const v = new Vector3(), flat = ({ x, y, z }) => [200 * x, 701 - 200 * y, 200 * z]
  const now = locks.map(lock => {
    const gone = done.get(lock)
    return { ...lock, rows: lock.rows.map((row, i) => {
      if (!gone) return [...row]
      const turned = [3, 6, 9].flatMap(k => { const { x, y, z } = v.set(row[k], -row[k + 1], row[k + 2]).applyQuaternion(gone.turns[i]); return [x, -y, z] })
      return [...flat(gone.there[i]), ...turned].map((to, k) => row[k] + share * (to - row[k]))
    }) }
  }), was = now.map(({ rows }) => rows.map(row => [...row]))
  layer(now, ...skins)
  locks.forEach(({ rows, first, count, mesh: { geometry: { attributes: { lockAt } } } }, n) => {
    for (let i = first; i < first + count; i++) {
      const r = round(lockAt.getY(i) * (rows.length - 1)), across = lockAt.getZ(i), a = now[n].rows[r], b = was[n][r]
      for (const k of [0, 1, 2]) moved[3 * i + k] += (k === 1 ? -1 : 1) * (a[k] - b[k] + across * (a[3 + k] - b[3 + k])) / 200 / share
    }
  })
}
// 拨到耳后，照挪到几成时的样子让开。画画、看窗外、躺下各用几成不一样，取中间。
const APART = .7
/** 往耳后拨的那个形变叫什么。画室躺下时用的另一个，名字也以它开头。这时头发掖着、压着，不自己动，见 dangle.mjs。 */
export const SWEPT = '拨到耳后'
// 右边的鬓角拨到耳后，举起右手、躺下时用。眼角以下整束一起往后走，贴在脸颊上的尖走得更快，一动就收到脸颊后面去，不在皮肤上露一截。
function behind({ x, y }) {
  const outer = smooth((abs(x) - .56) / .225), whole = smooth((1.33 - y) / .49) * max(outer, smooth((.95 - y) / .2))
  return new Vector3(-.127 * whole, 0, -whole * (.675 + (1 - outer) * smooth((y - .38) / .1)))
}

// 几绺并成一块网格。每个顶点的 lockAt 记着它是哪一绺（从 1 数）、离发根多远（0 到 1）、横着在哪（-1 到 1）、这里有多宽（模型里的长度）。
function weave(locks, source, head) {
  const count = locks.reduce((sum, { rows }) => sum + 2 * rows.length * (ACROSS + 1), 0)
  const position = new Float32Array(3 * count), normal = new Float32Array(3 * count), color = new Uint16Array(4 * count), lockAt = new Float32Array(4 * count)
  const faces = [], near = around(source)
  let next = 0
  for (const lock of locks) {
    const { rows, number } = lock, n = rows.length - 1, w = ACROSS + 1, grid = new Float64Array(3 * w * (n + 1)), paint = new Float64Array(4 * 5 * (n + 1))
    // 颜色每排取五处，中间的匀过去，背面和正面一样。
    rows.forEach((row, i) => { for (let k = 0; k < 5; k++) near(spot(row, k / 2 - 1), paint, 4 * (5 * i + k)) })
    lock.first = next
    for (const back of [0, 1]) {
      rows.forEach((row, i) => { for (let j = 0; j < w; j++) spot(row, 2 * j / ACROSS - 1, back, grid, 3 * (i * w + j)) })
      for (let i = 0, at = 0; i <= n; i++) for (let j = 0; j < w; j++, at += 3, next++) {
        const across = 2 * j / ACROSS - 1, q = min(3, floor(j / 2)), f = j / 2 - q, dab = 4 * (5 * i + q)
        position[3 * next] = grid[at] / 200; position[3 * next + 1] = (701 - grid[at + 1]) / 200; position[3 * next + 2] = grid[at + 2] / 200
        upright(grid, i, j, across, back, normal, 3 * next)
        for (let k = 0; k < 4; k++) color[4 * next + k] = round(65535 * (paint[dab + k] + f * (paint[dab + 4 + k] - paint[dab + k])))
        lockAt[4 * next] = number; lockAt[4 * next + 1] = i / n; lockAt[4 * next + 2] = across; lockAt[4 * next + 3] = hypot(rows[i][3], rows[i][4], rows[i][5]) / 100
        if (i === n || j === ACROSS) continue
        const a = next, b = next + 1, c = next + w, d = next + w + 1
        if (back) faces.push(a, b, c, b, d, c)
        else faces.push(a, c, b, b, c, d)
      }
    }
    lock.count = next - lock.first
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3))
  geometry.setAttribute('color', new BufferAttribute(color, 4, true))
  geometry.setAttribute('lockAt', new BufferAttribute(lockAt, 4))
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * count).map((_, i) => i % 4 ? 0 : head), 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(4 * count).map((_, i) => i % 4 ? 0 : 1), 4))
  geometry.setIndex(faces)
  geometry.computeBoundingSphere()
  return geometry
}

// 从这个角度要量的只是画面上的一块，返回它的左、上、右、下，两侧都算进去。两条边连成顺滑的曲线，会比记下的几处再往外一点。
function framed(from) {
  const rows = [FRINGE, TEMPLE].flatMap(cuts => Object.values(cuts).flatMap(({ rows }) => rows)).filter(row => row[0] === from)
  const side = max(...rows.flatMap(([, a, , b]) => [abs(a), abs(b)])) + 20, down = rows.flatMap(([, , a, , b]) => [a, b])
  return [-side, min(...down) - 20, side, max(...down) + 20]
}

/**
 * 把模型上的刘海和两鬓换成一绺一绺的发片。要在头发梳好、旧眉毛抹平以后，接成整块之前调用。
 * 部件的名字、材质和骨架都不变，只换网格。返回每一绺：叫什么、在哪一侧（左 1，右 -1，刘海 0）、骨架、在哪块网格上从第几个点起有几个点。
 * 从别的头发底下长出来的还有 stem：是哪一绺，挨着它的第几排。
 */
export function tresses(root) {
  const parts = {}
  root.traverse(o => { if (o.isSkinnedMesh && /^(03|07|27)__/.test(o.name)) parts[o.name.slice(0, 2)] = o })
  if (!parts['03'] || !parts['07'] || !parts['27']) return []
  const seen = new Map()
  // 左右两鬓在头顶正中交界，那里两块一起量。
  const deepest = names => (from, turn, lift) => {
    const some = from === 'T' && names === 'temple' ? ['03', '07'] : [names === 'temple' ? turn < 0 ? '07' : '03' : names], key = some + turn + ',' + lift
    if (!seen.has(key)) seen.set(key, depths(some.map(name => parts[name]), facing([turn, lift]), framed(from)))
    return seen.get(key)
  }
  const locks = [
    ...Object.entries(FRINGE).map(([name, cut]) => ({ name, side: 0, on: cut.on ?? '03', rows: measure(cut, false, deepest(cut.on ?? '03')) })),
    ...[1, -1].flatMap(side => Object.entries(TEMPLE).map(([name, cut]) => ({ name, side, on: side > 0 ? '03' : '07', rows: measure(cut, side < 0, deepest('temple')) }))),
  ]
  const { face } = surfaces(root), skins = [face(true), face(false, 5)]
  // 深浅是照模型原来的头发量的。腮鼓起来多少，挨着它的头发也跟着往外让多少。垂在肩上的几绺挨不着脸，不用让。
  for (const { name, rows } of locks) if (!TEMPLE[name]?.give) for (const row of rows) {
    const [l, r] = [-1, 1].map(a => swell([0, 1, 2].map(k => row[k] + a * row[3 + k])))
    for (const k of [0, 1, 2]) { row[k] = (l[k] + r[k]) / 2; row[3 + k] = (r[k] - l[k]) / 2 }
  }
  layer(locks, ...skins)
  locks.forEach((lock, i) => {
    lock.number = i + 1
    lock.mesh = parts[lock.on]
    const above = lock.side && locks.find(({ name, side }) => side === lock.side && name === TEMPLE[lock.name].root)
    if (above) {
      const far = above.rows.map(row => hypot(...[0, 1, 2].map(k => row[k] - lock.rows[0][k])))
      lock.stem = { lock: above, row: far.indexOf(min(...far)) }
    }
  })
  for (const [name, mesh] of Object.entries(parts)) {
    const own = locks.filter(({ on }) => on === name), { geometry: old, skeleton } = mesh
    const whole = mesh.geometry = weave(own, mesh, skeleton.bones.findIndex(bone => bone.name === 'Head'))
    // 右边这一块带着往耳后拨的形变，换成一绺一绺照着走的。画室另外加过几个，头发自己不会动的时候用来晃它，留着位置，不再起作用。
    const { morphAttributes: { position: bends } } = old, { count } = whole.attributes.position
    if (bends) {
      whole.morphTargetsRelative = true
      whole.morphAttributes.position = bends.map((_, k) => new BufferAttribute(name === '07' && !k ? carry(own, count, behind, [APART, ...skins]) : new Float32Array(3 * count), 3))
      if (name === '07') whole.morphAttributes.position[0].name = SWEPT
    }
    mesh.updateMorphTargets()
    old.dispose()
  }
  // 后面的长发和呆毛是同一种颜料，要和刘海接成一整块画（见 weld.mjs），每个顶点上记的东西得一样。
  root.traverse(({ isSkinnedMesh, name, geometry }) => {
    if (!isSkinnedMesh || !/^(00|01|04|11|14|15|22)__/.test(name)) return
    const { position: { count }, skinIndex } = geometry.attributes
    geometry.setAttribute('lockAt', new BufferAttribute(new Float32Array(4 * count), 4))
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(skinIndex.array), 4))
  })
  return locks
}
