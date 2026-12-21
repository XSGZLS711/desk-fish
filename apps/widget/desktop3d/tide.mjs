// 桌边只有一处道具出入口。潮池保持在脚下的世界坐标，不随角色起身漂移。
import {
  CircleGeometry, Mesh, MeshBasicMaterial, Plane, SphereGeometry, TorusGeometry, Vector3,
} from '../spike3d/vendor/three.module.js'
import { group } from './props.mjs'
import { boatRide } from './boat.mjs'
import { smooth } from './motion.mjs'

export function pool(root) {
  const water = group(root, '星潮水面')
  const ride = boatRide(root)
  // 只有道具会潜入水里。统一裁到水面，连短绒、纸角和笔尖都各自过水线。
  const level = -2.91
  const line = new Plane(new Vector3(0, 1, 0), -level + 1)
  for (const name of ['睡觉', '翻译', '椅子', 'Tablet', '手机', '小电脑']) {
    root.getObjectByName(name)?.traverse(obj => {
      if (!obj.isMesh) return
      obj.material.clippingPlanes = [line]
      obj.material.clipShadows = true
    })
  }
  const shapes = []
  function tint(geo, color, opacity) {
    const obj = new Mesh(geo, new MeshBasicMaterial({ color, transparent: true, depthWrite: false }))
    shapes.push([obj, opacity])
    water.add(obj)
    return obj
  }
  const disk = tint(new CircleGeometry(1, 96), 0x7ebbdc, .62)
  disk.rotation.x = -Math.PI / 2
  const rings = [0xffedbf, 0xd8fbff, 0xaddcec].map((color, i) => {
    const hoop = tint(new TorusGeometry(1, .012 + .003 * i, 8, 96), color, .94)
    hoop.rotation.x = Math.PI / 2
    hoop.position.y = .016 * i
    hoop.renderOrder = i + 1
    return hoop
  })
  const drop = new SphereGeometry(1, 12, 8)
  const bubbles = Array.from({ length: 14 }, (_, i) => tint(drop, i % 3 === 0 ? 0xffe5af : 0xb2e6fa, .91))
  return (offset, travel) => {
    ride(offset, travel?.wave)
    const strength = travel?.ripple ?? 0
    line.constant = -level + 1 - smooth((strength - .68) / .32)
    water.visible = strength > .001
    if (!water.visible) return
    const swell = Math.sin(Math.PI * travel.release)
    water.position.set(.93, level, 2.58).sub(offset)
    water.rotation.y = .348
    water.scale.set(2.66 * strength, 1, (2.05 + .22 * swell) * strength)
    for (const [obj, opacity] of shapes) obj.material.opacity = opacity * strength
    rings[0].scale.setScalar(1.022 + .039 * swell)
    rings[1].scale.setScalar(.94 + .051 * swell)
    rings[2].scale.setScalar(.71 + .08 * swell)
    bubbles.forEach((bubble, i) => {
      const k = (i + .4) / bubbles.length
      const a = 2 * Math.PI * k
      const splash = Math.sin(Math.PI * (travel.release * .8 + .2 * k))
      const size = (.019 + .043 * (i % 4) / 3) * (.34 + splash)
      bubble.scale.set(size * .45, size * 1.17, size * .59)
      bubble.position.set((1.01 + .044 * splash) * Math.cos(a), .06 + splash * (.13 + .38 * (i % 5) / 4), Math.sin(a))
    })
  }
}
