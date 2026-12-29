// 同材质的部件接成一块以后，跟着骨头走到的地方一点不变。会变形的、换了材质的和藏起来的都留在原处。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from '../spike3d/vendor/three.module.js'
import { weld } from '../desktop3d/weld.mjs'
import { paintPortrait } from '../desktop3d/portrait.mjs'
import { open, seated } from './models.mjs'

const skins = root => {
  const list = []
  root.traverse(o => { if (o.isSkinnedMesh) list.push(o) })
  return list
}
// 每个三角形在屏幕前的位置和材质，不管它在哪个部件里、排第几。
const triangles = root => skins(root).flatMap(mesh => {
  const { index } = mesh.geometry, points = []
  for (let i = 0; i < index.count; i++) {
    const at = mesh.getVertexPosition(index.getX(i), new Vector3()).applyMatrix4(mesh.matrixWorld)
    points.push(at.toArray().map(n => n.toFixed(4)).join())
  }
  return Array.from({ length: points.length / 3 }, (_, i) => [mesh.material.name, ...points.slice(3 * i, 3 * i + 3)].join(' '))
}).sort()

test('接起来以后，每一片跟着骨头走到的地方和材质都不变', () => {
  const root = new Group(), body = new Group(), hips = new Bone(), hand = new Bone()
  root.add(body)
  body.add(hips)
  hips.add(hand)
  hand.position.y = 1
  root.updateMatrixWorld(true)
  const skeleton = new Skeleton([hips, hand])
  const navy = new MeshBasicMaterial({ name: '水手蓝' }), lace = new MeshBasicMaterial({ name: '珍珠白' })
  const part = (name, material, x, bone, { morph, visible = true } = {}) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute([x, 0, 0, x + 1, 0, 0, x, 1, 0], 3))
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute([bone, 0, 0, 0, bone, 0, 0, 0, bone, 0, 0, 0], 4))
    geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    geometry.setIndex([0, 1, 2])
    if (morph) geometry.morphAttributes.position = [new Float32BufferAttribute([0, 0, .5, 0, 0, .5, 0, 0, .5], 3)]
    const mesh = Object.assign(new SkinnedMesh(geometry, material), { name, visible, frustumCulled: false })
    body.add(mesh)
    mesh.bind(skeleton)
    return mesh
  }
  part('01__左袖', navy, 0, 0)
  part('02__右袖', navy, 2, 1)
  part('03__裙子', navy, 4, 0, { morph: true })
  part('04__衣领', lace, 6, 1)
  part('腰带_·_扣子', lace, 8, 0)
  part('05__藏起来的', navy, 10, 1, { visible: false })
  // 右袖上第 1 个点是照第 0、第 2 个补的。
  root.getObjectByName('02__右袖').geometry.userData.filled = new Map([[1, [[0, .25], [2, .75]]]])
  hand.rotation.z = .7
  hips.position.x = .3
  root.updateMatrixWorld(true)
  const before = triangles(root)
  weld(root)
  root.updateMatrixWorld(true)
  assert.deepEqual(triangles(root), before)
  assert.deepEqual(skins(root).map(mesh => mesh.name).sort(),
    ['01__左袖、02__右袖', '03__裙子', '04__衣领', '05__藏起来的', '腰带_·_扣子'])
  assert.ok(skins(root).every(mesh => !mesh.frustumCulled), '跟着骨头动的部件不按静止时的范围裁掉')
  // 补过的点还认得出，补它的还是原来那两个。
  const [sleeves] = skins(root).filter(mesh => mesh.name.startsWith('01__')), [[i, from]] = sleeves.geometry.userData.filled
  const x = i => sleeves.geometry.attributes.position.getX(i)
  assert.deepEqual([x(i), from.map(([j, w]) => [x(j), w])], [3, [[2, .25], [2, .75]]])
})

test('真模型接好以后一个顶点不少，没有两块还能再接', async () => {
  const model = await open(), { scene } = model
  seated(model)
  paintPortrait(scene)
  const shown = () => skins(scene).filter(mesh => mesh.visible)
  const size = () => shown().reduce((sum, { geometry }) => sum + geometry.index.count, 0)
  const parts = shown().length, before = size()
  weld(scene)
  assert.equal(size(), before)
  assert.ok(shown().length < parts)
  const still = shown().filter(mesh => !mesh.morphTargetInfluences).map(mesh => mesh.material.uuid + /^\d\d__/.test(mesh.name))
  assert.equal(new Set(still).size, still.length)
})
