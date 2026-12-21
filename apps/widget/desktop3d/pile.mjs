// 沿绒面布的三角面按面积撒短绒。根部、颜色和软垫回弹量都用同一组重心坐标，
// 一次生成后跟着物件走，避免移动时轮廓上的绒毛闪动。每件只加一次绘制。
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector3,
} from '../spike3d/vendor/three.module.js'

export function nap(surface, density, length) {
  surface.material.name = '短绒'
  const { attributes, index, morphAttributes } = surface.geometry
  const { position, normal, color } = attributes
  const colorVector = new Vector3().fromArray(surface.material.color.toArray())
  const rebound = morphAttributes.position?.[0]
  const positions = [], colors = [], shifts = []
  let seed = 728
  function random() {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0
    return seed / 4294967296
  }
  const point = new Vector3(), shade = new Vector3(), n = new Vector3()
  const side = new Vector3(), rise = new Vector3(), temp = new Vector3()
  const tint = new Color()
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    point.fromBufferAttribute(position, a)
    const ab = side.fromBufferAttribute(position, b).sub(point)
    const ac = temp.fromBufferAttribute(position, c).sub(point)
    const area = ab.cross(ac).length() / 2
    const count = Math.floor(density * area + random())
    for (let j = 0; j < count; j++) {
      const u = Math.sqrt(random()), v = random() * u
      const sample = (out, attr) => out.fromBufferAttribute(attr, a).multiplyScalar(1 - u)
        .addScaledVector(temp.fromBufferAttribute(attr, b), u - v)
        .addScaledVector(temp.fromBufferAttribute(attr, c), v)
      sample(point, position)
      sample(n, normal).normalize()
      if (color) sample(shade, color)
      else shade.copy(colorVector)
      // 大部分短毛顺着表面倒向一侧，零星几根较长，打散光滑的外轮廓。
      const h = length * (.36 + .78 * random() ** 2)
      side.set(random() - .5, random() - .5, random() - .5).cross(n).normalize()
      const width = length * (.074 + .168 * random())
      const value = (.74 + .57 * random()) * (.88 + .24 * n.y)
      tint.setRGB(shade.x, shade.y, shade.z).multiplyScalar(value)
      positions.push(...temp.copy(point).addScaledVector(side, width).toArray(),
        ...temp.copy(point).addScaledVector(side, -width).toArray(),
        ...temp.copy(point).addScaledVector(n, h).addScaledVector(side, .46 * h).toArray())
      colors.push(...tint.toArray(), ...tint.toArray(), ...tint.lerp(white, .19).toArray())
      if (rebound) {
        sample(rise, rebound)
        for (let k = 0; k < 3; k++) shifts.push(rise.x, rise.y, rise.z)
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  if (rebound) {
    geo.morphTargetsRelative = true
    geo.morphAttributes.position = [new Float32BufferAttribute(shifts, 3)]
  }
  const fibers = new Mesh(geo, new MeshBasicMaterial({
    side: DoubleSide, vertexColors: true, transparent: true, opacity: .67, depthWrite: false,
  }))
  fibers.material.forceSinglePass = true
  fibers.name = '绒毛'
  if (rebound) fibers.morphTargetInfluences = surface.morphTargetInfluences
  surface.add(fibers)
}
const white = new Color(0xfff9f5)
