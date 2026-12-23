import { Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'

/** 手臂连着手是一整块网格。测试里要单看手指时，按顶点主要跟着哪根骨头走来分。 */
export function owners(mesh) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  return Array.from({ length: position.count }, (_, i) => {
    let j = 0
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k
    return mesh.skeleton.bones[skinIndex.getComponent(i, j)].name
  })
}

/** 四指后两节上的顶点序号。 */
export const tips = mesh => owners(mesh).flatMap((name, i) => /^(Index|Middle|Ring|Little)0[23]/.test(name) ? [i] : [])

/**
 * 手腕弯了多少度。bend 朝掌心弯为正，朝手背仰为负。lean 往拇指那边歪为正，往小指那边歪为负。
 * find 按名字找骨头，骨头的世界坐标要先更新好。
 */
export function wrist(find, side) {
  const at = name => find(name + side).getWorldPosition(new Vector3())
  const { x, y, z } = at('Hand').sub(at('Forearm'))
    .applyQuaternion(find('Hand' + side).getWorldQuaternion(new Quaternion()).invert())
  const degrees = 180 / Math.PI
  return { bend: Math.atan2(side === 'L' ? -x : x, y) * degrees, lean: Math.atan2(-z, Math.hypot(x, y)) * degrees }
}
