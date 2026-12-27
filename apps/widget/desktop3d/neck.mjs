// 她的脖子。模型里下巴几乎搁在领口上，头抬高一点点，脖子才露得出来。桌面上和灯塔画室里抬得一样多。
import { BufferAttribute } from '../spike3d/vendor/three.module.js'

// 头抬高多少。1 个单位是画室里的 20 厘米。
export const RISE = .08
// 脖子往下接到这么高，在领口底下。脖子的正中离原点这么远。
const FOOT = .03, MIDDLE = .54

// 网的边：两个面共用的棱一来一回正好抵掉，剩下的就是边，从起点记到终点。只看 near 挑出来的点。
export function border({ index, attributes }, near) {
  const n = attributes.position.count, edges = new Set()
  for (let f = 0; f < index.count; f += 3) for (let k = 0; k < 3; k++) {
    const a = index.getX(f + k), b = index.getX(f + (k + 1) % 3)
    if (near(a) && near(b) && !edges.delete(b * n + a)) edges.add(a * n + b)
  }
  return new Map([...edges].map(edge => [Math.floor(edge / n), edge % n]))
}

// 脖子只到领口，下沿参差不齐，头一抬就露出来。沿着下沿往下接一圈，插进衣服里。接出来的跟着胸口，头怎么转都接得上。
export function lengthen(face, bones) {
  const g = face.geometry, n = g.attributes.position.count
  const next = border(g, i => g.attributes.position.getY(i) < .33), rim = [...next.keys()]
  const below = new Map(rim.map((i, k) => [i, n + k]))
  for (const [name, { array, itemSize, normalized }] of Object.entries(g.attributes)) {
    const longer = new array.constructor((n + rim.length) * itemSize)
    longer.set(array)
    for (const [i, k] of below) longer.copyWithin(k * itemSize, i * itemSize, (i + 1) * itemSize)
    g.setAttribute(name, new BufferAttribute(longer, itemSize, normalized))
  }
  const { position, normal, skinIndex, skinWeight } = g.attributes, chest = face.skeleton.bones.indexOf(bones.Spine)
  for (const [i, k] of below) {
    // 接缝上下都朝正外，看不出一道道竖纹。
    const x = position.getX(i), z = position.getZ(i) - MIDDLE, r = Math.hypot(x, z)
    for (const v of [i, k]) normal.setXYZ(v, x / r, 0, z / r)
    position.setY(k, FOOT)
    skinIndex.setXYZW(k, chest, 0, 0, 0)
    skinWeight.setXYZW(k, 1, 0, 0, 0)
  }
  g.setIndex([...g.index.array, ...[...next].flatMap(([a, b]) => [b, a, below.get(a), b, below.get(a), below.get(b)])])
  bones.Head.position.y += RISE
}
