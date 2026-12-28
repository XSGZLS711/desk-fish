// 收下的菜一棵接一棵飞进收菜篮，铲掉的沉回土里。菜不会在原地忽然消失。
import * as T from 'three'
import { coastalLight } from '../art/coastal-light.mjs'

const smooth = T.MathUtils.smoothstep
const kept = 3

export function leaving(group, basket, weather) {
  const moving = []
  // 番茄和草莓的果子长在同一张网格上，摘的时候另用小红果飞出去。
  const berry = new T.Mesh(new T.IcosahedronGeometry(1, 2))
  const ink = { tomato: 0xc8201a, strawberry: 0xc4152a }, sizes = { tomato: .024, strawberry: .014 }
  const skins = Object.fromEntries(Object.entries(ink).map(([crop, color]) => {
    berry.material = new T.MeshStandardMaterial({ color, roughness: .38 })
    coastalLight(berry, weather)
    return [crop, berry.material]
  }))
  let stored = [], old = []
  function take(plants, pick) {
    if (pick) {
      // 上一次收的等新菜落进来再换下去。
      old.push(...stored)
      stored = []
    }
    for (const [i, plant] of plants.entries()) {
      group.attach(plant)
      moving.push({ plant, pick, age: -i * .055, from: plant.position.clone(), size: plant.scale.clone(),
        // 篮子里留三棵露着头，其余落进篮底。
        slot: pick && i < kept ? i : -1 })
    }
  }
  function fruit(plants, crop) {
    const picked = plants.flatMap((plant, k) => Array.from({ length: Math.ceil(8 / plants.length) }, (_, i) => {
      const one = berry.clone(), turn = i * 2.4 + k
      one.name = '摘下的' + crop
      one.material = skins[crop]
      one.position.set(Math.sin(turn) * .07, crop === 'tomato' ? .12 + i * .1 : .06, .05 + Math.cos(turn) * .05)
      plant.localToWorld(one.position)
      one.scale.setScalar(sizes[crop])
      group.add(one)
      return one
    }))
    take(picked, true)
  }
  // 篮口、篮底都写成篮子自己的坐标，篮子怎么斜放都落得进去。
  const inside = slot => basket.localToWorld(slot < 0 ? new T.Vector3(0, .03, 0) :
    new T.Vector3(Math.sin(slot * 2.1) * .055, .06, Math.cos(slot * 2.1) * .055))
  function animate(dt) {
    for (let i = moving.length - 1; i >= 0; i--) {
      const m = moving[i], { plant, from, size } = m
      m.age += dt
      if (m.age <= 0) continue
      if (!m.pick) {
        const t = Math.min(1, m.age / .45)
        plant.position.y = from.y - .3 * t * t
        plant.scale.copy(size).multiplyScalar(1 - .6 * t)
        if (t < 1) continue
        plant.removeFromParent()
      } else {
        const t = Math.min(1, m.age / .85), to = inside(m.slot)
        // 离篮子越远抬得越高，从旁边箱子的叶尖上面过去。
        m.lift ??= .35 + .36 * from.distanceTo(to)
        // 篮子里露着的菜都缩到差不多大，南瓜和玉米也装得下。小红果照原样。
        m.small ??= m.slot < 0 ? .12 : Math.min(1, .15 / new T.Box3().setFromObject(plant).getSize(new T.Vector3()).length() * 1.7)
        plant.position.lerpVectors(from, to, smooth(t, 0, 1))
        plant.position.y += Math.sin(Math.PI * t) * m.lift
        plant.scale.copy(size).multiplyScalar(T.MathUtils.lerp(1, m.small, smooth(t, .35, 1)))
        if (t < 1) continue
        for (const last of old) last.removeFromParent()
        old = []
        if (m.slot < 0) plant.removeFromParent()
        else stored.push(plant)
      }
      moving.splice(i, 1)
    }
  }
  return { take, fruit, animate, dispose() { berry.geometry.dispose(); for (const skin of Object.values(skins)) skin.dispose() }, get busy() { return moving.length > 0 } }
}
