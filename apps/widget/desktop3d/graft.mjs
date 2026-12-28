// 往现成的骨架上再接几节骨头，头发和裙子才能自己动。接好以后，网格上每一点跟着哪几节、各跟几成，重新分一遍。
// 后发和裙子见 flow.mjs，刘海、两鬓和呆毛见 dangle.mjs。
import { Bone, BufferAttribute, Matrix4, Object3D, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'

/**
 * 从上到下接一串骨头，挂在 parent 底下。points 是建模姿势里每一节的起点和最后的末梢，from 是 parent 在建模姿势里摆在哪。
 * 返回第一节在骨架里排第几、这一串骨头和末梢。全部接完以后调一次 regrow。
 */
export function graft(skeleton, name, parent, points, from) {
  const first = skeleton.bones.length, local = new Matrix4()
  let above = parent, place = from
  const chain = points.slice(0, -1).map((at, k) => {
    const bone = new Bone()
    bone.name = `${name}-${k}`
    // 摆正，不跟着 parent 歪。模型里的骨头带着一点点缩放的误差，四元数要归一，不然量弯度时会多出来一截。
    local.copy(place).invert().multiply(new Matrix4().makeTranslation(at))
    bone.position.setFromMatrixPosition(local)
    bone.quaternion.setFromRotationMatrix(local).normalize()
    bone.updateMatrix()
    above.add(bone)
    place = new Matrix4().multiplyMatrices(place, bone.matrix)
    skeleton.bones.push(bone)
    skeleton.boneInverses.push(place.clone().invert())
    return above = bone
  })
  const end = new Object3D()
  end.position.subVectors(points.at(-1), points.at(-2))
  above.add(end)
  chain[0].updateWorldMatrix(true, true)
  return { first, chain, end }
}

/** 骨头多了，存骨骼矩阵的地方也要跟着变大。 */
export function regrow(skeleton) {
  skeleton.init()
  skeleton.boneTexture?.dispose()
  skeleton.boneTexture = null
}

/** 换上新的骨头编号和份量。shares 给出第 i 个点挂在哪几根骨头上，不用改的给 null。 */
export function bind(mesh, shares) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes, n = skinIndex.count
  const to = new skinIndex.array.constructor(4 * n), weight = new Float32Array(4 * n)
  for (let i = 0; i < n; i++) {
    const list = shares(i)?.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4)
    const total = list?.reduce((sum, [, w]) => sum + w, 0)
    for (let k = 0; k < 4; k++) {
      to[4 * i + k] = list ? list[k]?.[0] ?? 0 : skinIndex.getComponent(i, k)
      weight[4 * i + k] = list ? (list[k]?.[1] ?? 0) / total : skinWeight.getComponent(i, k)
    }
  }
  mesh.geometry.setAttribute('skinIndex', new BufferAttribute(to, 4))
  mesh.geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4))
}

/** 把一节骨头往原来的样子收回去，只留 loose 成弯度。 */
export function ease({ bone, _initialLocalRotation: rest }, loose) {
  bone.quaternion.slerp(rest, 1 - loose)
  bone.updateMatrix()
  bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
}

const back = new Matrix4(), from = new Vector3(), to = new Vector3(), turn = new Quaternion()
/** 把一节骨头转过去，让它的末端朝着 spot，spot 是世界里的一点。要它先绕着哪根轴转开多少，写在 axis 和 angle 里。 */
export function aim({ bone, child }, spot, axis, angle) {
  back.copy(bone.parent.matrixWorld).invert()
  if (angle) {
    bone.quaternion.premultiply(turn.setFromAxisAngle(to.copy(axis).transformDirection(back), angle))
    bone.updateMatrix()
  }
  from.copy(child.position).applyMatrix4(bone.matrix).sub(bone.position).normalize()
  to.copy(spot).applyMatrix4(back).sub(bone.position).normalize()
  bone.quaternion.premultiply(turn.setFromUnitVectors(from, to))
  bone.updateMatrix()
  bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
}
