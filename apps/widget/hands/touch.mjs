// 手上会碰到东西的点。按骨头和方向从网格里挑，换了手的模型也不用改编号。
import { Vector3 } from '../spike3d/vendor/three.module.js'

// 每一节沿这些方向各取最靠外的一个点，合起来就是这一节的轮廓。
const directions = []
for (const x of [-1, -.5, 0, .5, 1]) for (const y of [-1, -.5, 0, .5, 1]) for (const z of [-1, -.5, 0, .5, 1])
  if (x || y || z) directions.push(new Vector3(x, y, z))

/**
 * 手臂网格上跟着 bones 这些骨头走的轮廓点，bones 是骨头名字的正则。
 * towards 给出骨头坐标里的一个方向时，只留朝着那一侧的点。左手 +X、右手 -X 是掌心。
 */
export function outline(mesh, bones, towards) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const parts = new Map(), p = new Vector3()
  for (let i = 0; i < position.count; i++) {
    let k = 0
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j
    const bone = skinIndex.getComponent(i, k)
    if (!bones.test(mesh.skeleton.bones[bone].name)) continue
    if (!parts.has(bone)) parts.set(bone, [])
    // 骨头自己的坐标，和当前摆着什么姿势无关。
    parts.get(bone).push([i, p.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix)
      .applyMatrix4(mesh.skeleton.boneInverses[bone]).clone()])
  }
  const picks = new Set()
  for (const points of parts.values()) for (const axis of directions) {
    if (towards && axis.dot(towards) <= 0) continue
    picks.add(points.reduce((best, next) => next[1].dot(axis) > best[1].dot(axis) ? next : best)[0])
  }
  return [...picks]
}

/** 依次给出这些点此刻在世界里的位置。骨头的世界坐标要先更新好。 */
export function touch(mesh, points, visit) {
  const p = new Vector3()
  mesh.updateWorldMatrix(true, false)
  // 蒙皮用的绑定逆矩阵只在这里刷新，漏了它量到的是上一帧。
  mesh.updateMatrixWorld(true)
  for (const i of points) visit(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld))
}
