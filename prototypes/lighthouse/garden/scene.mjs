// 第一次去菜地才取模型。原件和植株共享贴图，开关画室或载入失败时统一回收。
import * as T from 'three'
import { BED_COUNT, GARDEN_MODELS } from '@desk/lib/garden.mjs'
import { release } from '@desk/room3d/release.mjs'
import { coastalLight } from '../art/coastal-light.mjs'
import { terrain, weed } from './terrain.mjs'
import { plot, tintUnripe, unripe } from './crops.mjs'
import { leaving } from './leaving.mjs'
import { watering } from './watering.mjs'

export async function loadGarden({ assets, loader, island, signal }) {
  const group = new T.Group(), models = {}
  group.name = '灯塔菜地'
  group.visible = false
  let leave
  function dispose() {
    group.removeFromParent()
    leave?.dispose()
    release(group, ...Object.values(models))
  }
  try {
    const jobs = await Promise.allSettled(GARDEN_MODELS.map(async id => {
      const bytes = await assets('garden-' + id)
      if (!bytes) throw Error('缺少菜地模型 ' + id)
      if (signal.aborted) return
      const { scene } = await loader.parseAsync(bytes, '')
      models[id] = scene
      scene.name = 'garden-' + id
      let meshes = 0
      scene.traverse(o => {
        if (!o.isMesh) return
        meshes++
        if (!o.material.map) throw Error('没有读到菜地贴图 ' + id)
        o.material.map.anisotropy = 4
      })
      if (!meshes) throw Error('没有读到菜地网格 ' + id)
    }))
    const broken = jobs.find(job => job.status === 'rejected')
    if (broken) throw broken.reason
    if (signal.aborted) { dispose(); return null }

    const fruit = ['tomato', 'strawberry', 'pumpkin'].map(id => models[id + '-unripe'] = unripe(models[id]))
    const land = terrain(island)
    const weather = { value: new T.Vector3() }
    for (const model of Object.values(models)) coastalLight(model, weather)
    fruit.forEach(tintUnripe)
    leave = leaving(group, models['harvest-basket'], weather)
    const plots = Array.from({ length: BED_COUNT }, (_, i) => {
      const slot = land.box(i)
      group.add(slot.bed)
      return plot(slot, models, weather, leave)
    })
    const can = land.place(models['watering-can'], 231.6, 4.22, .019)
    const hoe = land.place(models.hoe, 266, 3.53, .042)
    hoe.rotateZ(-.15)
    hoe.rotateX(.12)
    // 篮底顺着左边那一小块坡，给栈桥台阶留空。
    const basket = land.place(models['harvest-basket'], 239.4, 4.49, .018)
    basket.rotateX(.45)
    basket.rotateZ(-.089)
    const scarecrow = land.place(models.scarecrow, 235.7, 3.42, .042)
    group.add(can, hoe, basket, scarecrow)
    const pour = watering(group, can, plots)
    weed(island, plots.map(p => p.bed))

    function show(state) {
      plots.forEach((p, i) => p.show(state.beds[i], state.at))
    }
    function frame(dt, sky) {
      weather.value.set(sky.sunset, sky.night, sky.rain)
      for (const p of plots) p.animate(dt)
      pour.animate(dt, sky)
      leave.animate(dt)
    }
    function pick(ray) {
      for (const hit of ray.intersectObjects(plots.map(p => p.bed), true)) {
        for (let o = hit.object; o; o = o.parent) if (o.userData.bed != null) return o.userData.bed
      }
      return null
    }
    return { group, plots, show, frame, pick, pour, dispose, get busy() { return pour.busy || leave.busy || plots.some(p => p.settling) } }
  } catch (error) {
    dispose()
    throw error
  }
}
