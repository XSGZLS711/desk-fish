// 只在坐姿预览载入时梳开发束。沿用模型绘图比例，每单位 200 格，纵向朝上，前方为正。
import { BufferAttribute, Float32BufferAttribute } from '../spike3d/vendor/three.module.js'
import { smooth } from './motion.mjs'

// 原网格沿左侧刘海尖端缺一小片额头。借周围已有的四个点补面，和额头共用肤色与骨骼。
function coverFringeGap(g) {
  if (!g.index) return
  const p = g.attributes.position
  const corners = [[-26, 170, 259], [5, 170, 264], [5, 195, 266], [-26, 195, 265]]
  // 按位置查找，避免依赖导出时的顶点顺序。若附近六格内没有对应顶点，跳过补面。
  const points = corners.map(([x, y, z]) => {
    let best = 6 ** 2, index = -1
    for (let i = 0; i < p.count; i++) {
      const d = (200 * p.getX(i) - x) ** 2 + (200 * p.getY(i) - y) ** 2 + (200 * p.getZ(i) - z) ** 2
      if (d < best) { index = i; best = d }
    }
    return index
  })
  if (points.includes(-1)) return
  const [a, b, c, d] = points
  const faces = g.index.array
  const patched = new faces.constructor(faces.length + 6)
  patched.set(faces)
  patched.set([a, b, c, a, c, d], faces.length)
  g.setIndex(new BufferAttribute(patched, 1))
}

export function shapeHair(mesh) {
  if (mesh.name.startsWith('09__')) return coverFringeGap(mesh.geometry)
  const temple = /^(03|07)__/.test(mesh.name)
  const wave = /^(00|01|04)__/.test(mesh.name)
  const wisp = /^(11|14)__/.test(mesh.name)
  const loop = mesh.name.startsWith('15__')
  if (!temple && !wave && !wisp && !loop) return
  const g = mesh.geometry, p = g.attributes.position
  const swept = mesh.name.startsWith('07__') && new Float32Array(3 * p.count)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 200, y = p.getY(i) * 200, z = p.getZ(i) * 200
    const a = Math.abs(x), side = Math.sign(x)
    let dx = 0, dy = 0, dz = 0
    if (temple) {
      // 肩下的卷尖往后收。举起右臂时整束鬓发由肘部带向耳后，刘海和眉毛保持原位。
      const strand = smooth((a - 95) / 42)
      dz -= 66 * strand * smooth((78 - y) / 84)
      if (swept) {
        const lift = smooth((a - 112) / 45) * smooth((266 - y) / 98)
        swept[3 * i] = -.127 * lift
        swept[3 * i + 2] = -.675 * lift
      }
      // 中分和鬓角共用网格。保留额前原始轮廓，只让眼角下方的鬓发沿脸颊展开。
      if (a <= 100 || y >= 194) continue
      const cheek = smooth((a - 100) / 43) * smooth((194 - y) / 45) * smooth((y + 19) / 96)
      dx = side * 6 * cheek
      dy = 4 * cheek
    } else if (wisp) {
      // 耳下的外层细束在肩旁向外绕，再和长发汇合。
      const mid = smooth((148 - y) / 185) * smooth((y + 151) / 87)
      const path = 246 + 130 * smooth((125 - y) / 201)
      dx = side * mid * (18 + 12 * side + .45 * (path - a))
      dz = mid * (-6 - 4 * side - .5 * (z - .84 * y - 1))
    } else if (wave) {
      // 内层贴肩，给外层留空。发梢的两个回卷错开。
      const waist = smooth((168 - y) / 172) * smooth((y + 201) / 170)
      const end = smooth((-y - 107) / 95) * smooth((y + 405) / 117)
      const gap = smooth((a - 315) / 57)
      const tuck = 24 + 7 * side + 13 * smooth((a - 283) / 52)
      dx = side * smooth((a - 122) / 145) * ((32 * gap - 22) * end - tuck * waist)
      dy = end * (gap - .5) * 10
      // 坐下时长发下端随裙摆摊开并向后收。
      const edge = smooth((-(y + dy) / 200 - .55) / 1.38)
      dx += (x + dx) * .092 * edge
      dy += 60 * edge
      dz -= 18 * edge
    } else {
      // 呆毛保留原来的弧线，只把较粗的根部渐渐收尖。
      const radius = Math.hypot(x - 17, y - 592)
      const scale = .24 * (101 / Math.max(1, radius) - 1) * smooth((y - 488) / 66)
      dx = (x - 17) * scale
      dy = (y - 592) * scale
    }
    p.setXYZ(i, (x + dx) / 200, (y + dy) / 200, (z + dz) / 200)
  }
  p.needsUpdate = true
  if (swept) {
    g.morphTargetsRelative = true
    g.morphAttributes.position = [new Float32BufferAttribute(swept, 3)]
    mesh.updateMorphTargets()
  }
  // 长发末端随坐姿大幅变形。其余部位保留模型原本跨接缝的平滑法线。
  if (wave) g.computeVertexNormals()
  g.computeBoundingSphere()
}
