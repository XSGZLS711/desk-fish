// 复用原件的网格和贴图。只换每个菜箱自己的颜料，湿土、种子和根部阴影都画在原有的土垄上。
import * as T from 'three'
import { bedInfo } from '@desk/lib/garden.mjs'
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
            diffuseColor.rgb*=mix(vec3(1.32,1.18,1.07),vec3(.36,.32,.31),soilWet);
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
  return (info, row) => {
    wet.value = Number(info.wet)
    seed.value = Number(info.stage === 'seed')
    pattern.value.set(...(row ?? [0, 0, 0, 0]))
  }
}

export function plot({ bed, tall }, models, weather) {
  const box = models['raised-bed'].clone()
  box.scale.y = tall
  const soil = soilMaterial(box, weather)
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
  let previous, info, age = 0
  function show(value, at) {
    const next = bedInfo(value, at)
    const row = rows[value.crop]
    soil(next, row)
    const changed = previous !== value.crop || info?.stage !== next.stage
    previous = value.crop
    info = next
    if (!changed) return
    age = 0
    plants.clear()
    if (!row || info.stage === 'seed') return
    const [nx, nz, dx, dz] = row
    const small = info.stage === 'seedling'
    const root = small ? 'seedling' : value.crop
    const depth = { carrot: .044, daikon: .056 }[root] ?? .01
    const size = info.stage === 'growing' ? .61 : 1
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = (i - (nx - 1) / 2) * dx, z = (j - (nz - 1) / 2) * dz
      const plant = models[root].clone()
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
    const ripe = info?.stage === 'ripe'
    const droop = !ripe && !info?.wet
    // 轻晃两下后歇一会儿。干旱只让叶冠稍稍低垂，浇过马上直起。
    const wave = ripe ? Math.sin(Math.min(1, (age % 5) / 1.3) * Math.PI) : 0
    for (const [i, plant] of plants.children.entries()) {
      plant.rotation.z = wave * .055 * Math.sin(age * 8 + i * .54)
      plant.rotation.x = droop ? .135 : 0
      plant.scale.y = plant.userData.size * (droop ? .83 : 1)
    }
  }
  return { bed, center, box, plants, show, animate }
}
