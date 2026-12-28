// 同一把水壶从草地提起，越过叶尖再俯下去。水珠从壶嘴离开后按各自的出发时间下落。
import * as T from 'three'

const smooth = T.MathUtils.smoothstep
const count = 132, gravity = 9.8
const lip = new T.Vector3(-.128, .162, 0)

export function watering(group, can, plots) {
  const rest = can.position.clone(), angle = can.rotation.y
  can.rotation.order = 'YXZ'
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', positions)
  const water = new T.PointsMaterial({ size: .042, transparent: true, opacity: .95, depthWrite: false })
  water.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      diffuseColor.a*=1.-smoothstep(.26,.5,length(gl_PointCoord-.5));
      #include <opaque_fragment>`)
  }
  const drops = new T.Points(geo, water)
  drops.name = '壶嘴下的水珠'
  drops.frustumCulled = drops.visible = false
  group.add(drops)
  const queue = []
  let flight
  function start(index) {
    const { center, bed, height } = plots[index]
    const target = new T.Vector3(.245, Math.max(.5, height() + .17), .11).applyQuaternion(bed.quaternion).add(center)
    const travel = .75 + .16 * Math.hypot(rest.x - target.x, rest.z - target.z)
    const pour = travel + .32, end = pour + .79
    const yaw = bed.rotation.y
    const origin = lip.clone().applyEuler(new T.Euler(0, yaw, 1.1, 'YXZ')).add(target)
    flight = { index, target, center, origin, yaw, travel, pour, end, duration: end + .43 + travel, age: 0 }
  }
  function lift(index) {
    if (flight) queue.push(index)
    else start(index)
  }
  function animate(dt, weather) {
    if (!flight) return
    const { target, center, origin, yaw, travel, pour, end, duration } = flight
    const t = flight.age += dt
    if (t >= pour + .3) plots[flight.index].soak()
    if (t >= duration) {
      can.position.copy(rest)
      can.rotation.set(0, angle, 0)
      drops.visible = false
      flight = null
      if (queue.length) start(queue.shift())
      return
    }
    const phase = Math.min(1, t / travel, (duration - t) / travel)
    const reach = smooth(phase, .26, 1)
    can.position.lerpVectors(rest, target, reach)
    can.position.y = T.MathUtils.lerp(rest.y, -.78, smooth(phase, 0, .53))
      + (target.y + .78) * smooth(phase, .74, 1)
    can.rotation.y = T.MathUtils.lerp(angle, yaw, reach)
    can.rotation.z = 1.1 * smooth(t, travel, pour) * (1 - smooth(t, end, end + .36))
    const x = Math.cos(yaw), z = -Math.sin(yaw)
    let n = 0
    for (let i = 0; i < count; i++) {
      const age = t - (pour + i * (end - pour) / count)
      if (age < 0) break
      const y = origin.y - (.38 + .15 * Math.sin(i)) * age - .5 * gravity * age * age
      if (y < center.y) continue
      const side = (-.29 + .31 * Math.cos(5.7 * i)) * age, depth = .34 * Math.sin(i * 2.4) * age
      positions.setXYZ(n++, origin.x + x * side - z * depth, y, origin.z + z * side + x * depth)
    }
    drops.visible = n > 0
    if (n) {
      geo.setDrawRange(0, n)
      positions.needsUpdate = true
      water.color.setHex(0xbbebff).multiplyScalar(.89 * weather.sunset + .57 * weather.rain + .31 * weather.night)
    }
  }
  return { lift, animate, get busy() { return !!flight } }
}
