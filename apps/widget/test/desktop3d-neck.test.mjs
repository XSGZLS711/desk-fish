/**
 * 脖子接长一截、头抬高一点点。用一根两头敞开的管子代替脸和脖子，头上、领口都不会露出缝。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from '../spike3d/vendor/three.module.js'
import { border, lengthen, RISE } from '../desktop3d/neck.mjs'

const AROUND = 24, MIDDLE = .54
// 从下巴往下到领口的一圈皮肤，下沿高高低低，全跟着头。
function neck() {
  const root = new Group(), Spine = new Bone(), Head = new Bone(), at = [], normal = [], index = []
  Spine.position.y = -.6
  Head.position.y = .31
  root.add(Spine, Head)
  root.updateMatrixWorld(true)
  for (let row = 0; row < 3; row++) for (let i = 0; i < AROUND; i++) {
    const a = 2 * Math.PI * i / AROUND, y = row ? .3 + .3 * row : .2 + .05 * Math.sin(3 * a)
    at.push(.25 * Math.sin(a), y, MIDDLE + .25 * Math.cos(a))
    normal.push(0, 1, 0)
    const j = row * AROUND + i, k = row * AROUND + (i + 1) % AROUND
    if (row < 2) index.push(j, k, j + AROUND, k, k + AROUND, j + AROUND)
  }
  const g = new BufferGeometry(), n = at.length / 3
  g.setAttribute('position', new Float32BufferAttribute(at, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new Float32BufferAttribute(Array.from({ length: 2 * n }, (_, i) => i), 2))
  g.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: 4 * n }, (_, i) => i % 4 ? 0 : 1), 4))
  g.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: 4 * n }, (_, i) => i % 4 ? 0 : 1), 4))
  g.setIndex(index)
  const face = new SkinnedMesh(g, new MeshBasicMaterial())
  root.add(face)
  face.bind(new Skeleton([Spine, Head]))
  return { root, face, bones: { Spine, Head } }
}
const where = (face, i) => face.getVertexPosition(i, new Vector3())

test('下沿往下接了一圈：头抬高，领口里那一头不动，中间没有缝，面都朝外', () => {
  const { root, face, bones } = neck(), before = face.geometry.attributes.position.count, was = Array.from({ length: before }, (_, i) => where(face, i))
  lengthen(face, bones)
  root.updateMatrixWorld(true)
  const { attributes: { position, uv }, index } = face.geometry
  assert.equal(position.count, before + AROUND)
  // 原来的都跟着头抬高，接出来的留在领口里。
  was.forEach((p, i) => assert.ok(Math.abs(where(face, i).y - p.y - RISE) < 1e-6))
  for (let i = before; i < position.count; i++) assert.ok(where(face, i).y < .04)
  // 下面只剩接出来的那一圈是边，上面照旧敞开。
  const rim = [...border(face.geometry, () => true).keys()]
  assert.ok(rim.every(i => i >= before || i >= before - AROUND))
  assert.equal(rim.length, 2 * AROUND)
  const [a, b, c] = [0, 1, 2].map(() => new Vector3())
  for (let i = 0; i < index.count; i += 3) {
    [a, b, c].forEach((p, k) => p.fromBufferAttribute(position, index.getX(i + k)))
    const out = a.clone().add(b).add(c).divideScalar(3).setY(0).sub(new Vector3(0, 0, MIDDLE))
    assert.ok(b.sub(a).cross(c.sub(a)).dot(out) > 0, '有一面朝里')
  }
  // 贴图照上面那一圈的往下拉。
  assert.equal(uv.getX(before), uv.getX([...Array(before).keys()].find(i => position.getX(i) === position.getX(before) && position.getZ(i) === position.getZ(before))))
})
