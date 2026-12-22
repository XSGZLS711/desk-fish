/**
 * 用局部三角面代替整套模型，以射线检查刘海下方有没有漏出后发。
 * 用指定秒数检查发尾跟随自动抬头和点按的节奏，不开窗口，不连接活动桥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Float32BufferAttribute, Mesh, Raycaster, Vector3 } from '../spike3d/vendor/three.module.js'
import { shapeHair } from '../desktop3d/hair.mjs'
import { motion } from '../desktop3d/motion.mjs'

function piece(name, points) {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(points.flat().map(v => v / 200), 3))
  g.setIndex([0, 1, 2])
  const mesh = new Mesh(g)
  mesh.name = name
  return mesh
}

test('中分和细刘海保留原始轮廓，鳍耳与眼睛保持原位', () => {
  const points = [[-19, 179, 265], [44, 202, 286], [-148, 201, 235], [0, 456, 240]]
  for (const name of ['03__中分与左鬓角', '07__右鬓角', '27__额前细刘海',
    '16__右鳍耳', '17__左鳍耳', '36__左眼', '37__右眼']) {
    const other = piece(name, points)
    const original = other.geometry.attributes.position.array.slice()
    shapeHair(other)
    assert.deepEqual(other.geometry.attributes.position.array, original)
  }
})

test('调整贴脸的鬓发时不牵动同一网格的刘海尖端', () => {
  const lock = piece('03__中分与左鬓角', [[11, 186, 273], [140, 120, 196], [147, 205, 207]])
  const p = lock.geometry.attributes.position
  const before = p.array.slice()
  shapeHair(lock)
  assert.deepEqual(p.array.slice(0, 3), before.slice(0, 3))
  assert.ok(p.getX(1) > before[3])
  assert.deepEqual(p.array.slice(6), before.slice(6))
})

test('肩旁内外发束错开，坐下后长发末端仍随裙摆上抬、后收', () => {
  for (const [inside, outside, side] of [['00', '11', -1], ['01', '14', 1]]) {
    const hair = piece(inside + '__长发', [[309 * side, 0, -30], [220 * side, -418, -85], [70, 318, -100]])
    const lock = piece(outside + '__侧发', [[322 * side, 0, 0], [354 * side, -71, -77], [238 * side, 303, 23]])
    const inner = hair.geometry.attributes.position, outer = lock.geometry.attributes.position
    const distance = () => side * (outer.getX(0) - inner.getX(0))
    const gap = distance(), height = inner.getY(1), depth = inner.getZ(1)
    const roots = outer.array.slice(6)
    shapeHair(hair)
    shapeHair(lock)
    assert.ok(distance() > gap)
    assert.ok(inner.getY(1) > height && inner.getZ(1) < depth)
    assert.deepEqual(outer.array.slice(6), roots)
  }
})

test('掀起刘海后能看见完整额头，沿用原顶点且不连到缺角的模型上', () => {
  const points = [[-55, 160, 254], [-25, 171, 259], [-28, 193, 263], [6, 195, 267], [3, 170, 265]]
  const face = piece('09__脸和颈部', points)
  const p = face.geometry.attributes.position.array.slice()
  const ray = new Raycaster(new Vector3(-.055, .91, 2), new Vector3(0, 0, -1))
  assert.equal(ray.intersectObject(face).length, 0)
  shapeHair(face)
  assert.ok(ray.intersectObject(face).length > 0)
  assert.deepEqual(face.geometry.attributes.position.array, p)
  const incomplete = piece('09__脸和颈部', points.slice(0, 4))
  shapeHair(incomplete)
  assert.equal(ray.intersectObject(incomplete).length, 0)
})

test('主动与点按抬头时发尾稍晚跟上，重新低头后不干扰下一次招呼', () => {
  for (const [start, tap] of [[5.3, -Infinity], [21.7, -Infinity], [10, 10]]) {
    const at = t => motion(start + t, tap)
    assert.ok(at(.24).look > at(.24).hairTurn)
    assert.equal(at(.9).hairTurn, 1)
    assert.ok(at(1.92).look < at(1.92).hairTurn)
    assert.equal(at(2.34).hairTurn, 0)
    assert.equal(motion(start + 2.34, start + 2.34).hairTurn, 0)
  }
})
