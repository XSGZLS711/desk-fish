/** 两块网格碰没碰上：挨得近的每一对三角都真的求交。包围盒分成一棵树，只用来跳过离得远的。 */
import { Box3, Ray, Vector3 } from '../spike3d/vendor/three.module.js'

const ray = new Ray(), spot = new Vector3(), way = new Vector3(), size = new Vector3()
const around = list => list.reduce((box, one) => box.union(one.box), new Box3())
function tree(list) {
  const box = around(list)
  if (list.length <= 6) return { box, list }
  const { x, y, z } = box.getSize(size), axis = x > y ? (x > z ? 'x' : 'z') : (y > z ? 'y' : 'z'), half = list.length >> 1
  list.sort((a, b) => a.box.min[axis] + a.box.max[axis] - b.box.min[axis] - b.box.max[axis])
  return { box, parts: [tree(list.slice(0, half)), tree(list.slice(half))] }
}
function fit(node) {
  node.parts?.forEach(fit)
  for (const one of node.list ?? []) one.box.setFromPoints(one.corners)
  node.box.copy(around(node.parts ?? node.list))
}

/** 一块网格此刻在世界里的三角。她动过以后调一次 refresh，返回值里的 root 才是新的。只量其中一部分时，part 照第一个点认要哪几个三角。 */
export function surface(mesh, part = () => true) {
  const { attributes: { position }, index } = mesh.geometry
  const spots = Array.from({ length: position.count }, () => new Vector3()), order = index ? [...index.array] : spots.map((_, i) => i)
  const place = () => {
    mesh.skeleton?.update()
    spots.forEach((at, i) => mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld))
  }
  place()
  const list = Array.from({ length: Math.floor(order.length / 3) }, (_, t) => t).filter(t => part(order[3 * t])).map(t => {
    const corners = [0, 1, 2].map(k => spots[order[3 * t + k]])
    return { corners, box: new Box3().setFromPoints(corners) }
  })
  const root = tree(list)
  return { mesh, root, refresh() { place(); fit(root) } }
}

// 一条边穿没穿过一个三角。
function through(from, to, [a, b, c]) {
  way.subVectors(to, from)
  ray.set(from, way)
  return ray.intersectTriangle(a, b, c, false, spot) && spot.distanceToSquared(from) <= way.lengthSq()
}
const cut = (a, b) => a.corners.some((corner, k) => through(corner, a.corners[(k + 1) % 3], b.corners))

/** 有几对三角互相穿过去。0 是没有碰上。 */
export function crossed(a, b) {
  const count = (m, n) => {
    if (!m.box.intersectsBox(n.box)) return 0
    if (m.parts && (n.list || m.box.getSize(size).length() > n.box.getSize(way).length())) return count(m.parts[0], n) + count(m.parts[1], n)
    if (n.parts) return count(m, n.parts[0]) + count(m, n.parts[1])
    return m.list.reduce((sum, one) => sum + n.list.filter(other => one.box.intersectsBox(other.box) && (cut(one, other) || cut(other, one))).length, 0)
  }
  return count(a.root, b.root)
}
