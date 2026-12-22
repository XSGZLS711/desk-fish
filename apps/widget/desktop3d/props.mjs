// 桌边道具和啾啾用同一套光照。大块的布料、桌面也参与手指与道具之间的接触阴影。
import {
  CatmullRomCurve3, Group, Mesh, MeshStandardMaterial, SphereGeometry, TubeGeometry, Vector3,
} from '../spike3d/vendor/three.module.js'

export function group(parent, name) {
  const obj = new Group()
  obj.name = name
  parent.add(obj)
  return obj
}

export function solid(parent, geometry, color, xyz, cloth = false) {
  const material = new MeshStandardMaterial({
    color, roughness: 1, name: cloth ? '蕾丝 · 软布' : '桌边小物',
    vertexColors: !!geometry.attributes.color,
  })
  const obj = new Mesh(geometry, material)
  obj.position.set(...xyz)
  obj.layers.enable(1)
  parent.add(obj)
  return obj
}

export function oval(parent, color, xyz, radii, tilt = 0, cloth = false) {
  const obj = solid(parent, new SphereGeometry(1, 32, 20), color, xyz, cloth)
  obj.scale.set(...radii)
  obj.rotation.z = tilt
  return obj
}

export function seam(parent, color, points, radius, closed = false) {
  const path = new CatmullRomCurve3(points.map(v => new Vector3(...v)), closed)
  const line = new TubeGeometry(path, Math.max(12, points.length * 2), radius, 8, closed)
  return solid(parent, line, color, [0, 0, 0], true)
}
