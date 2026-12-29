// 复用原件的网格和贴图。只换每个菜箱自己的颜料，湿土、种子和根部阴影都画在原有的土垄上。
import * as T from 'three'
import { CROPS, bedInfo } from '@desk/lib/garden.mjs'
import { coastalLight } from '../art/coastal-light.mjs'

// 横排、纵排、中心间距。箱子内宽约 76 厘米，土垄在前、中、后三排。
const rows = {
  daikon: [4, 3, .178, .175], carrot: [4, 3, .175, .18],
  cabbage: [3, 2, .237, .278], strawberry: [3, 2, .242, .288],
  tomato: [2, 1, .382, 0], pumpkin: [2, 1, .34, 0], corn: [1, 1, 0, 0],
}
function soilMaterial(box, weather) {
  const wet = { value: 0 }, seed = { value: 0 }, pattern = { value: new T.Vector4() }
  box.traverse(o => { if (o.isMesh) o.material = o.material.clone() })
  coastalLight(box, weather)
  box.traverse(o => {
    if (!o.isMesh) return
    const m = o.material, light = m.onBeforeCompile
    m.onBeforeCompile = shader => {
      light(shader)
      Object.assign(shader.uniforms, { soilWet: wet, seed, pattern })
      shader.vertexShader = 'varying vec3 bedPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n bedPoint=position;')
      shader.fragmentShader = 'varying vec3 bedPoint; uniform float soilWet,seed; uniform vec4 pattern;\n' +
        shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          vec2 soil=abs(bedPoint.xz);
          if(soil.x<.383 && soil.y<.255 && bedPoint.y>.16 && bedPoint.y<.252){
            diffuseColor.rgb*=mix(vec3(2.6,2.35,2.1),vec3(.62,.56,.55),soilWet);
            if(pattern.x>0.){
              vec2 stepSize=max(pattern.zw,vec2(.001)), edge=(pattern.xy-1.)*.5;
              vec2 spot=clamp(floor(bedPoint.xz/stepSize+edge+.5),vec2(0.),pattern.xy-1.)-edge;
              vec2 local=bedPoint.xz-spot*stepSize;
              float shade=1.-smoothstep(.01,.068,length(local));
              diffuseColor.rgb*=1.-.45*shade;
              if(seed>.5){
                float grain=length((local+vec2(local.y*.35,0.))*vec2(42.,69.));
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.54,.23),1.-smoothstep(.78,1.05,grain));
              }
            }
          }`)
    }
  })
  return { wet, dress(info, row) {
    seed.value = Number(info.stage === 'seed')
    pattern.value.set(...(row ?? [0, 0, 0, 0]))
  } }
}

// 没熟的果子还是青的。原件的贴图只有熟透的颜色，把红、橙的地方按原来的明暗换成青色。
export function unripe(model) {
  const green = model.clone(), copies = new Map()
  green.traverse(o => {
    if (!o.isMesh) return
    if (!copies.has(o.material)) copies.set(o.material, o.material.clone())
    o.material = copies.get(o.material)
  })
  return green
}
export function tintUnripe(model) {
  const seen = new Set()
  model.traverse(o => {
    const m = o.material
    if (!o.isMesh || seen.has(m)) return
    seen.add(m)
    const light = m.onBeforeCompile
    m.onBeforeCompile = shader => {
      light(shader)
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        float blush=smoothstep(.06,.24,diffuseColor.r-diffuseColor.g);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.72,.24)*(.18+.72*max(diffuseColor.r,diffuseColor.g)),blush);`)
    }
    m.customProgramCacheKey = () => 'garden-unripe'
  })
}

export function plot({ bed, tall }, models, weather, leave) {
  const box = models['raised-bed'].clone()
  box.scale.y = tall
  const { wet, dress } = soilMaterial(box, weather)
  const plants = new T.Group()
  bed.add(box, plants)
  bed.updateWorldMatrix(true, true)
  // 只在换作物或阶段时查根脚位置。短苗扎在垄顶，根菜露出肩膀。
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0))
  function surface(x, z) {
    ray.ray.origin.set(x, 1, z).applyMatrix4(bed.matrixWorld)
    const hit = ray.intersectObject(box, true)[0]
    if (!hit) throw Error('没有找到菜箱里的土面')
    return hit.point.y - bed.position.y
  }
  const center = bed.localToWorld(new T.Vector3(0, surface(0, 0), 0))
  let previous, info, age = 0, grow = 1
  // 点了浇水，要等水落下来土才变深。waiting 是壶还没到，soaking 是正在洇开。
  let waiting = false, soaking = false
  function show(value, at) {
    const next = bedInfo(value, at)
    const row = rows[value.crop]
    dress(next, row)
    if (!waiting && !(soaking && next.wet)) {
      wet.value = Number(next.wet)
      soaking = false
    }
    const changed = previous !== value.crop || info?.stage !== next.stage
    // 结果的植株收完还在，只把果子摘走，其余的整棵离开菜箱。
    const ripe = info?.stage === 'ripe'
    const regrow = ripe && CROPS[previous].again && previous === value.crop && next.stage !== 'ripe'
    if (regrow) leave.fruit([...plants.children], previous)
    else if (previous && !value.crop && plants.children.length) leave.take([...plants.children], ripe)
    previous = value.crop
    info = next
    if (!changed) return
    age = 0
    grow = regrow ? 1 / .61 : 1
    plants.clear()
    if (!row || info.stage === 'seed') return
    const [nx, nz, dx, dz] = row
    const small = info.stage === 'seedling'
    const root = small ? 'seedling' : value.crop
    // 半大的根菜还藏在土里，只露一点肩膀和叶子。
    const growing = info.stage === 'growing'
    const depth = { carrot: growing ? .085 : .044, daikon: growing ? .105 : .056 }[root] ?? .01
    const size = growing ? .61 : 1
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = (i - (nx - 1) / 2) * dx, z = (j - (nz - 1) / 2) * dz
      const plant = (growing && models[root + '-unripe'] || models[root]).clone()
      const k = j * nx + i
      const scale = size * (1 - ((k * 3 + 1) % 5) * .014)
      plant.name = root
      plant.position.set(x, surface(x, z) - depth * scale, z)
      plant.rotation.order = 'YXZ'
      plant.rotation.y = ((k * 7) % 5 - 2) * .053
      plant.scale.setScalar(scale)
      plant.userData.size = scale
      plants.add(plant)
    }
  }
  function animate(dt) {
    age += dt
    // 摘完果子的植株慢慢收回半大的样子，不忽然矮一截。
    const settle = T.MathUtils.lerp(grow, 1, T.MathUtils.smoothstep(age, 0, .8))
    const ripe = info?.stage === 'ripe'
    if (soaking && wet.value < 1) wet.value = Math.min(1, wet.value + dt / .7)
    const droop = !ripe && wet.value < .3
    // 轻晃两下后歇一会儿。干旱只让叶冠稍稍低垂，浇过马上直起。
    const wave = ripe ? Math.sin(Math.min(1, (age % 5) / 1.3) * Math.PI) : 0
    for (const [i, plant] of plants.children.entries()) {
      plant.rotation.z = wave * .055 * Math.sin(age * 8 + i * .54)
      plant.rotation.x = droop ? .135 : 0
      plant.scale.setScalar(plant.userData.size * settle)
      if (droop) plant.scale.y *= .83
    }
  }
  // 水壶要越过叶尖，矮的菜就低一点倒。
  const height = () => plants.children.length ? new T.Box3().setFromObject(plants).max.y - center.y : 0
  // 点下去先等着，水到了再洇开。没存上就照实际的干湿来。
  const expect = () => { waiting = wet.value < .5 }
  const soak = () => { if (waiting) { waiting = false; soaking = true } }
  const forget = () => { waiting = soaking = false; wet.value = Number(!!info?.wet) }
  return { bed, center, box, plants, show, animate, height, expect, soak, forget, get settling() { return grow !== 1 && age < .8 } }
}
