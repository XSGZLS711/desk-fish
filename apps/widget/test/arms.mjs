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
