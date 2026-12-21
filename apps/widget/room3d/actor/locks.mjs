// 只在小屋加载站姿时整理一次原来的卷束。沿三角面找邻点，不把相近但分层的发片粘在一起。
import { BufferAttribute } from '../../spike3d/vendor/three.module.js'
import { phase } from './steps.mjs'

function comb(g, long) {
  const { position, normal } = g.attributes, triangles = g.index.array
  const sums = new Float32Array(position.count * 3)
  const weight = new Float32Array(position.count)
  // 各三角形绕顶点的两条边首尾相消。网格开口处余下的两端不同，保留这些接缝的位置。
  const border = new Int32Array(position.count)
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2]
    border[a] += b - c
    border[b] += c - a
    border[c] += a - b
  }
  function relax(attr, amount) {
    const p = attr.array
    sums.fill(0)
    weight.fill(0)
    for (let i = 0; i < triangles.length; i++) {
      const a = triangles[i], b = triangles[i % 3 === 2 ? i - 2 : i + 1]
      const u = 3 * a, v = 3 * b
      // 薄束背面的法线不参与正面平均，保住细卷的明暗过渡。
      const w = attr === normal ? Math.max(0, p[u] * p[v] + p[u + 1] * p[v + 1] + p[u + 2] * p[v + 2]) : 1
      weight[a] += w
      weight[b] += w
      for (let k = 0; k < 3; k++) {
        sums[u + k] += w * p[v + k]
        sums[v + k] += w * p[u + k]
      }
    }
    for (let i = 0; i < position.count; i++) {
      if (!weight[i] || (attr === position && border[i])) continue
      for (let k = i * 3; k < i * 3 + 3; k++) p[k] += (sums[k] / weight[i] - p[k]) * amount
    }
    if (attr === normal) g.normalizeNormals()
    attr.needsUpdate = true
  }
  if (long) {
    relax(position, .46)
    relax(position, .34)
    g.computeVertexNormals()
  }
  relax(normal, .65)
  relax(normal, .56)
}

function drape(mesh) {
  const g = mesh.geometry, p = g.attributes.position
  const targets = g.morphAttributes.position, seat = targets[0].array
  const drift = new Float32Array(p.count * 3), lift = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.abs(x)
    const end = phase(y, -.14, -1.74)
    const outer = phase(a, .32, 1.81)
    const depth = phase(-z, .51, 1.49)
    // 站着时撤回坐姿向两侧的摊开量。后层垂得更长，肩侧露出短些的回卷。
    // 用原来的坐姿通道抵消这个差值，落座、起身时仍以凳面为准。
    const turn = phase(a, 1.82, 2.43) * phase(y, -.91, -1.76)
    const dx = -x * (phase(y, .46, -1.41) * (.13 + .073 * outer) + .047 * turn)
    const dy = end * (-.01 + .221 * outer - .211 * depth + .032 * Math.sin(3.3 * x + 1.91 * z)) + .19 * turn
    const dz = -.064 * end * depth
    p.setXYZ(i, x + dx, y + dy, z + dz)
    const k = 3 * i
    seat[k] -= dx
    seat[k + 1] -= dy
    seat[k + 2] -= dz
    // 同一束中段先收、末端后收。外层与贴背的内层按深度连续过渡，接缝两侧共用位移场。
    const bend = phase(y, .69, -1.98)
    drift[k] = bend * (.32 + .96 * depth - .32 * outer)
    drift[k + 1] = -.23 * x * bend
    drift[k + 2] = .39 * x * bend
    lift[k] = .22 * x * bend
    lift[k + 1] = bend * (.34 + .61 * outer)
    lift[k + 2] = -bend * (.23 + .77 * depth)
  }
  const index = targets.length
  targets.push(new BufferAttribute(drift, 3), new BufferAttribute(lift, 3))
  mesh.updateMorphTargets()
  return (sway, rise) => {
    mesh.morphTargetInfluences[index] = sway
    mesh.morphTargetInfluences[index + 1] = rise
  }
}

export function shapeLocks(root) {
  const tails = []
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh || !mesh.material.name.startsWith('夜蓝')) return
    const long = /^(00|01|04)__/.test(mesh.name)
    if (long) tails.push(drape(mesh))
    comb(mesh.geometry, long)
    if (long) mesh.geometry.computeBoundingSphere()
  })
  return (sway, rise) => {
    for (const apply of tails) apply(sway, rise)
  }
}
