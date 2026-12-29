// 材质一样、自己不变形的部件接成一整块再画。样子不变，一帧少画近一半。
// 接好以后找不到单独的部件，要按名字改哪一块，写在这之前。
import { SkinnedMesh } from '../spike3d/vendor/three.module.js'
import { mergeGeometries } from '../spike3d/vendor/BufferGeometryUtils.js'

export function weld(root) {
  const groups = new Map()
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh || !mesh.visible || mesh.morphTargetInfluences) return
    // 编了号的大块要描边、要算接触处的阴影，小饰物不用，两种分开接。
    const key = [mesh.parent.uuid, mesh.skeleton.uuid, mesh.material.uuid, /^\d\d__/.test(mesh.name)].join()
    groups.set(key, [...groups.get(key) ?? [], mesh])
  })
  for (const parts of groups.values()) {
    if (parts.length < 2) continue
    const [{ parent, material, skeleton, bindMatrix, frustumCulled }] = parts
    const whole = new SkinnedMesh(mergeGeometries(parts.map(part => part.geometry)), material)
    whole.name = parts.map(part => part.name).join('、')
    // 抹平过的眉毛（unbrow.mjs）记着每一点是照哪几点补的，编号跟着往后挪。
    let start = 0
    const filled = whole.geometry.userData.filled = new Map()
    for (const { geometry: { attributes, userData } } of parts) {
      for (const [i, from] of userData.filled ?? []) filled.set(start + i, from.map(([j, w]) => [start + j, w]))
      start += attributes.position.count
    }
    whole.frustumCulled = frustumCulled
    for (const part of parts) part.removeFromParent()
    parent.add(whole)
    whole.bind(skeleton, bindMatrix)
  }
}
