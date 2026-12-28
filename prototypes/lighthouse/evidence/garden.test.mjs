// 真岛岸和十三件菜地原件。沿用模型测试的贴图解码替身，只量几何、材质参数和逐帧运动，不启动画布。
import test from 'node:test'
import assert from 'node:assert/strict'
import { glb, T, vertices } from '../motion/model-test.mjs'
import { CROPS, HOUR, normalizeGarden } from '../../../apps/widget/lib/garden.mjs'

const { staticSet } = await import('../art/studio/index.mjs')
const { loadGarden } = await import('../garden/scene.mjs')
const model = id => 'prototypes/lighthouse/studio/models/' + id + '.glb'
const coast = (await glb(model('coast'))).scene
const island = coast.getObjectByName('coast_Island')
const tower = coast.getObjectByName('coast_Exterior')
staticSet(island, { glass: true, shade: false })
coast.updateMatrixWorld(true)
const rock = island.getObjectByName('coast_IslandRock')
const original = new Map()
island.traverse(o => { if (o.isMesh) original.set(o, o.geometry.index?.array.slice()) })
const garden = await loadGarden({
  assets: model, loader: { parseAsync: glb }, island, signal: new AbortController().signal,
})
const { plots, group } = garden
group.updateMatrixWorld(true)
const v = (...args) => new T.Vector3(...args)
const sky = { sunset: 1, night: 0, rain: 0 }
const ray = new T.Raycaster(v(), v(0, -1, 0))
const bedSpace = ({ bed }) => bed.matrixWorld.clone().invert()
function triangles(o, indices, check) {
  const p = o.geometry.attributes.position, triangle = new T.Triangle()
  for (let i = 0; i < (indices?.length ?? p.count); i += 3) {
    triangle.a.fromBufferAttribute(p, indices?.[i] ?? i).applyMatrix4(o.matrixWorld)
    triangle.b.fromBufferAttribute(p, indices?.[i + 1] ?? i + 1).applyMatrix4(o.matrixWorld)
    triangle.c.fromBufferAttribute(p, indices?.[i + 2] ?? i + 2).applyMatrix4(o.matrixWorld)
    check(triangle, i)
  }
}

test('三箱朝外，沿整圈和四角取岛面，木底埋入而箱中土垄露出，三个中心都能点中', () => {
  assert.equal(plots.length, 3)
  for (const [i, { bed, center, box }] of plots.entries()) {
    assert.ok(bed.getWorldDirection(v()).dot(v(center.x, 0, center.z).normalize()) > .999)
    for (let j = -9; j <= 9; j++) for (let k = -8; k <= 8; k++) {
      const x = j * .05, z = k * .0425
      ray.ray.origin.set(x, 2, z).applyMatrix4(bed.matrixWorld)
      const ground = ray.intersectObject(rock)[0].point.y
      assert.ok(bed.position.y + .01 < ground, '木底没入至少一厘米 ' + [i, x, z])
      if (Math.abs(x) <= .375 && Math.abs(z) <= .255) {
        const soil = ray.intersectObject(box)[0].point.y
        assert.ok(soil > ground + .01, '土面没有被坡盖住 ' + [i, x, z])
      }
    }
    ray.ray.origin.copy(center).add(v(0, 2, 0))
    assert.equal(garden.pick(ray), i)
  }
})

test('连同最高作物的外包围盒避开塔身、台基、楼梯和栈桥，碰到箱子的灌木整块拿掉，别的不动', () => {
  const crop = new T.Box3(v(-.45, 0, -.34), v(.45, 1.2, .34))
  const boxes = plots.map(bedSpace)
  const inBed = (t, volume) => boxes.some(m => volume.intersectsTriangle(new T.Triangle(
    t.a.clone().applyMatrix4(m), t.b.clone().applyMatrix4(m), t.c.clone().applyMatrix4(m))))
  const bush = new T.Box3(v(-.45, 0, -.34), v(.45, 1, .34))
  let pruned = 0, stairs = 0, exterior = 0
  for (const [o, old] of original) {
    const name = o.material.name
    if (['coast_Moss', 'coast_Sage', 'coast_Bay'].includes(name)) {
      // 剩下的保持原来的顺序，没有一面伸进箱子，也没有哪一块只切掉一半。
      const kept = [...o.geometry.index.array], p = o.geometry.attributes.position
      const spot = i => [p.getX(i), p.getY(i), p.getZ(i)].map(n => n.toFixed(4)).join()
      const left = new Set(kept.map(spot))
      triangles(o, kept, t => assert.ok(!inBed(t, bush), name + ' 还伸在箱子里'))
      let at = 0
      for (let i = 0; i < old.length; i += 3) {
        if (old[i] === kept[at] && old[i + 1] === kept[at + 1] && old[i + 2] === kept[at + 2]) at += 3
        else {
          pruned++
          for (const j of [0, 1, 2]) assert.ok(!left.has(spot(old[i + j])), name + ' 剩下半块')
        }
      }
      assert.equal(at, kept.length, name)
    } else {
      assert.deepEqual(o.geometry.index?.array, old, name)
      if (o === rock || name === 'coast_Hay') continue
      triangles(o, old, t => {
        if (name === 'coast_Oak') stairs++
        assert.ok(!inBed(t, crop), '岛岸相撞 ' + name)
      })
    }
  }
  tower.traverse(o => {
    if (o.isMesh) triangles(o, o.geometry.index?.array, t => {
      exterior++
      assert.ok(!inBed(t, crop), '塔身相撞 ' + o.name)
    })
  })
  assert.ok(stairs > 0 && exterior > 0 && pruned > 0)
})

function hull(plant, space) {
  const bounds = new T.Box3()
  plant.traverse(o => { if (o.isMesh) vertices(o, p => bounds.expandByPoint(p.applyMatrix4(space))) })
  return bounds
}

test('四件农具和摆件的脚都接地，不伸入菜箱和楼梯，壶底与篮底沿边缘贴坡', () => {
  const boxes = plots.map(bedSpace)
  const volume = new T.Box3(v(-.45, 0, -.34), v(.45, 1.2, .34))
  for (const key of ['watering-can', 'harvest-basket', 'scarecrow', 'hoe']) {
    const prop = group.getObjectByName('garden-' + key)
    const local = prop.matrixWorld.clone().invert(), base = []
    prop.traverse(o => {
      if (!o.isMesh) return
      vertices(o, p => {
        for (const inv of boxes) assert.ok(!volume.containsPoint(p.clone().applyMatrix4(inv)), key + ' 伸进菜箱')
        const angle = (Math.atan2(p.x, p.z) * 180 / Math.PI + 360) % 360
        assert.ok(angle < 283, key + ' 碰到楼梯')
        if (p.clone().applyMatrix4(local).y < .01) base.push(p.clone())
      })
    })
    const gaps = []
    for (let i = 0; i < base.length; i += Math.max(1, Math.floor(base.length / 40))) {
      ray.ray.origin.copy(base[i]).add(v(0, 1, 0))
      gaps.push(base[i].y - ray.intersectObject(rock)[0].point.y)
    }
    assert.ok(Math.min(...gaps) < 0, key + ' 接地')
    if (key === 'watering-can' || key === 'harvest-basket') {
      assert.ok(Math.max(...gaps) < .02 && Math.min(...gaps) > -.03, key + ' 底部贴坡')
    }
  }
})

test('七种作物四阶段，根脚落在土面，晃动时叶片仍在箱内、相邻植株之间留有空隙', () => {
  const counts = { daikon: 12, carrot: 12, cabbage: 6, strawberry: 6, corn: 1, pumpkin: 2, tomato: 2 }
  for (const [crop, { hours }] of Object.entries(CROPS)) {
    for (const [progress, wet] of [[0, false], [.2, false], [.6, false], [.6, true], [1, true]]) {
      const state = normalizeGarden({ beds: plots.map(() => ({ crop, grown: progress * hours * HOUR, wetUntil: wet ? HOUR : 0 })) })
      garden.show(state)
      for (const dt of progress === 1 ? [0, .2, .4, .4, .4] : [0]) {
        garden.frame(dt, sky)
        group.updateMatrixWorld(true)
        for (const slot of plots) {
          const { plants, bed, box } = slot
          assert.equal(plants.children.length, progress ? counts[crop] : 0)
          const previous = []
          for (const plant of plants.children) {
            assert.equal(plant.name, progress === .2 ? 'seedling' : crop)
            assert.equal(plant.scale.y < plant.scale.x, !wet)
            if (progress >= .6) assert.equal(plant.scale.x > .9, progress === 1)
            const bounds = hull(plant, bedSpace(slot))
            const label = [bed.name, crop, progress, dt].join(' ')
            assert.ok(bounds.min.x > -.39 && bounds.max.x < .39, '左右越界 ' + label)
            assert.ok(bounds.min.z > -.26 && bounds.max.z < .26, '前后越界 ' + label)
            ray.ray.origin.copy(plant.position).applyMatrix4(bed.matrixWorld).add(v(0, 1, 0))
            const soil = ray.intersectObject(box)[0].point.y - bed.position.y
            assert.ok(bounds.min.y <= soil && bounds.max.y > soil, '悬空或全埋 ' + label)
            for (const other of previous) assert.ok(!other.intersectsBox(bounds), '叶片相碰 ' + label)
            previous.push(bounds)
          }
        }
      }
    }
  }
})

test('三块土各有干湿、种子和行距，菜箱和作物使用同一份夕照、月夜和雨天参数', () => {
  const state = normalizeGarden({ beds: [{ crop: 'carrot' }, { crop: 'tomato', grown: 15 * HOUR, wetUntil: HOUR }] })
  garden.show(state)
  function uniforms(root) {
    const material = root.getObjectByProperty('isMesh', true).material
    const shader = { ...T.ShaderLib.standard, uniforms: {} }
    material.onBeforeCompile(shader)
    assert.match(shader.fragmentShader, /shorePoint/)
    return shader.uniforms
  }
  const soil = plots.map(p => uniforms(p.box))
  const leaf = uniforms(plots[1].plants)
  assert.deepEqual(soil.map(m => m.soilWet.value), [0, 1, 0])
  assert.deepEqual(soil.map(m => m.seed.value), [1, 0, 0])
  assert.deepEqual(soil.map(m => m.pattern.value.x), [4, 2, 0])
  for (const [sunset, night, rain] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    garden.frame(0, { sunset, night, rain })
    for (const m of [...soil, leaf]) assert.deepEqual(m.season.value.toArray(), [sunset, night, rain])
  }
})

test('三次连续浇水都从原处提同一把壶，出水从壶嘴到土面，收壶后回到原点', () => {
  const can = group.getObjectByName('garden-watering-can')
  const drops = group.getObjectByName('壶嘴下的水珠')
  const start = can.position.clone(), angle = can.quaternion.clone()
  let rim = Infinity
  can.traverse(o => {
    if (!o.isMesh) return
    vertices(o, p => { rim = Math.min(rim, can.worldToLocal(p).distanceTo(v(-.128, .162, 0))) })
  })
  assert.ok(rim < .003, '出水点在原件的壶嘴上')
  let count = 0, last = start.clone(), pouring = false
  let landed = false
  for (const i of [0, 1, 2]) garden.pour.lift(i)
  for (let i = 0; i < 1200 && garden.pour.busy; i++) {
    garden.frame(1 / 60, sky)
    assert.ok(can.visible && can.position.distanceTo(last) < .11, '飞行中没有跳位')
    last.copy(can.position)
    if (drops.visible) {
      const { position } = drops.geometry.attributes
      if (!pouring) {
        count++
        landed = false
        assert.ok(can.rotation.z > 1)
        const lip = can.localToWorld(v(-.128, .162, 0))
        assert.ok(lip.distanceTo(v().fromBufferAttribute(position, 0)) < .018)
      }
      const { center } = plots[count - 1]
      for (let j = 0; j < drops.geometry.drawRange.count; j++) {
        const p = v().fromBufferAttribute(position, j)
        assert.ok(p.y >= center.y && p.y < can.position.y + .1)
        assert.ok(Math.hypot(p.x - center.x, p.z - center.z) < .33)
        if (p.y - center.y < .01) landed = true
      }
    } else if (pouring) assert.ok(landed, '壶扶正后最后的水珠也落到土面')
    pouring = drops.visible
  }
  assert.equal(count, 3)
  assert.equal(garden.pour.busy, false)
  assert.ok(!drops.visible && can.position.equals(start) && can.quaternion.angleTo(angle) < 1e-6)
})

test('点了浇水，水落下来土才变深。没存上就照旧是干的', () => {
  const crop = wetUntil => normalizeGarden({ beds: [{ crop: 'carrot', grown: 5 * HOUR, wetUntil }] })
  const shader = { ...T.ShaderLib.standard, uniforms: {} }
  plots[0].box.getObjectByProperty('isMesh', true).material.onBeforeCompile(shader)
  const wet = shader.uniforms.soilWet
  garden.show(crop(0))
  plots[0].expect()
  garden.show(crop(HOUR))
  garden.frame(.1, sky)
  assert.equal(wet.value, 0)
  garden.pour.lift(0)
  let last = 0
  while (garden.pour.busy) {
    garden.frame(1 / 60, sky)
    if (wet.value > 0) assert.ok(group.getObjectByName('壶嘴下的水珠').visible || last > 0)
    assert.ok(wet.value >= last)
    last = wet.value
  }
  assert.equal(wet.value, 1)
  garden.show(crop(0))
  plots[0].expect()
  plots[0].forget()
  assert.equal(wet.value, 0)
})

test('收下的菜从箱里一路飞进篮子，铲掉的沉进土里，都不跳位。篮里只留最近一次收的', () => {
  const basket = group.getObjectByName('garden-harvest-basket')
  const settle = () => { for (let i = 0; i < 300 && garden.busy; i++) garden.frame(1 / 60, sky) }
  garden.show(normalizeGarden({}))
  settle()
  const before = new Set(group.children)
  for (const [crop, { hours, again }] of Object.entries(CROPS)) for (const progress of [1, .7]) {
    if (progress < 1 && again) continue
    garden.show(normalizeGarden({ beds: plots.map(() => ({ crop, grown: progress * hours * HOUR })) }))
    garden.frame(0, sky)
    garden.show(normalizeGarden({ beds: progress === 1 && again ? plots.map(() => ({ crop, grown: (hours - again) * HOUR })) : [] }))
    const loose = group.children.filter(o => !before.has(o) && o.parent === group)
    const last = new Map(loose.map(o => [o, o.position.clone()]))
    for (let i = 0; i < 300 && garden.busy; i++) {
      garden.frame(1 / 60, sky)
      for (const [o, p] of last) {
        assert.ok(o.position.distanceTo(p) < .14, crop + ' 跳位')
        p.copy(o.position)
      }
    }
    assert.equal(garden.busy, false)
    const kept = group.children.filter(o => !before.has(o))
    assert.ok(kept.length > 0 && kept.length <= 9, crop + ' 篮里 ' + kept.length)
    for (const o of kept) assert.ok(o.position.distanceTo(basket.position) < .2, crop + ' 在篮里')
  }
})

test('漏看了收完的空箱，直接见到重新种下的同一种菜，画面照常更新', () => {
  for (const [crop, { hours }] of Object.entries(CROPS)) {
    garden.show(normalizeGarden({ beds: [{ crop, grown: hours * HOUR }] }))
    garden.show(normalizeGarden({ beds: [{ crop, grown: 0 }] }))
    garden.frame(1 / 60, sky)
    assert.equal(plots[0].plants.children.length, 0, crop)
    group.traverse(o => { if (o.isMesh) assert.ok(o.material, crop) })
  }
})
