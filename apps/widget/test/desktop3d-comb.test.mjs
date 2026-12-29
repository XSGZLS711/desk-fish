// 发丝量得对不对。拿一绺弯着的圆条当头发，看发丝是不是顺着它走，同一根是不是认得出是同一根。真的头发上再看有没有朝反了的。
import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, CatmullRomCurve3, DataUtils, Float32BufferAttribute, TubeGeometry, Vector3 } from '../spike3d/vendor/three.module.js'
import { comb } from '../desktop3d/comb.mjs'
import { FRINGE, TEMPLE } from '../desktop3d/haircut.mjs'
import { paintPortrait } from '../desktop3d/portrait.mjs'
import { thread } from '../desktop3d/strands.mjs'
import { weld } from '../desktop3d/weld.mjs'
import { open, seated } from './models.mjs'

// 从耳边垂下来的一绺，弯了三道。绕一圈 AROUND 个点，从上到下 RINGS 圈，每一列就是一根发丝。
const RINGS = 60, AROUND = 14
const curve = new CatmullRomCurve3([[.9, 1.9, .3], [1.3, 1.1, .3], [1.05, .3, .45], [1.4, -.5, .3]].map(p => new Vector3(...p)))
const lock = () => new TubeGeometry(curve, RINGS, .13, AROUND)
const at = (ring, column) => ring * (AROUND + 1) + column % AROUND
const apart = (list, i, j) => new Vector3().fromBufferAttribute(list, i).distanceTo(new Vector3().fromBufferAttribute(list, j))

test('一绺头发怎么弯，发丝就怎么弯，都从发根朝着发梢', () => {
  const hair = lock()
  comb(hair)
  const { strand } = hair.attributes, way = new Vector3()
  for (let ring = 4; ring <= RINGS - 4; ring++) for (let column = 0; column < AROUND; column++) {
    way.fromBufferAttribute(strand, at(ring, column))
    assert.ok(way.dot(curve.getTangentAt(ring / RINGS)) > .97, `第 ${ring} 圈第 ${column} 根走歪了`)
  }
  // 从上面数到下面走了多远，和这一段真有多长对得上。隔多远立一根桩，从桩的疏密里量。
  const { position, postEven, postOdd } = hair.attributes, long = curve.getLength() / RINGS
  const walked = (from, to) => strand.getW(at(to, 0)) - strand.getW(at(from, 0)), post = 40 * long / walked(10, 50)
  for (let ring = 10; ring < 50; ring += 8) assert.ok(Math.abs(walked(ring, ring + 8) * post / (8 * long) - 1) < .05)
  // 前后两根桩都在自己这一根上，离得不超过一段。
  for (let ring = 20; ring < 40; ring++) for (const list of [postEven, postOdd]) {
    const near = Math.min(...Array.from({ length: RINGS + 1 }, (_, k) => new Vector3().fromBufferAttribute(list, at(ring, 3)).distanceTo(new Vector3().fromBufferAttribute(position, at(k, 3)))))
    assert.ok(near < .05, '桩离这一根 ' + near)
    assert.ok(new Vector3().fromBufferAttribute(list, at(ring, 3)).distanceTo(new Vector3().fromBufferAttribute(position, at(ring, 3))) < 1.3 * post)
  }
})

test('同一根发丝上查到的是同一处，隔几根就是另一处，桩也都量得准', () => {
  const hair = lock()
  comb(hair)
  const { strand, postEven, postOdd } = hair.attributes, leg = i => Math.floor(strand.getW(i))
  let pairs = 0
  for (let ring = 6; ring < RINGS - 6; ring++) for (let column = 0; column < AROUND; column++) for (const list of [postEven, postOdd]) {
    const here = at(ring, column), next = at(ring + 1, column), beside = at(ring, column + 3)
    assert.ok(list.getW(here) > .9)
    if (leg(here) === leg(next)) { pairs++; assert.ok(apart(list, here, next) < .02) }
    if (leg(here) === leg(beside)) assert.ok(apart(list, here, beside) > .1)
  }
  assert.ok(pairs > 1000)
})

test('分好绺的发片照自己记的那几条线走：从根朝着梢，横着不变的是同一根，旁边那一绺的认得出不是一根', () => {
  // 一片往旁边弯的叶子，越往梢头越窄。place 是走了几成、横着在哪的那一点。
  const place = (lock, down, across) => new Vector3(.5 * lock + .6 * down ** 2 + .1 * (1 - .8 * down) * across, 1.5 - 1.6 * down, .3 - .1 * across ** 2)
  const spots = [], faces = [], marks = [], ROWS = 24, WIDE = 9, find = (lock, row, column) => ((lock - 1) * (ROWS + 1) + row) * WIDE + column
  for (const lock of [1, 2]) for (let row = 0; row <= ROWS; row++) for (let column = 0; column < WIDE; column++) {
    const down = row / ROWS, across = column / 4 - 1, i = find(lock, row, column)
    spots.push(...place(lock, down, across))
    marks.push(lock, down, across, .1 * (1 - .8 * down))
    if (row < ROWS && column < WIDE - 1) faces.push(i, i + WIDE, i + 1, i + 1, i + WIDE, i + WIDE + 1)
  }
  const hair = new BufferGeometry().setIndex(faces)
  hair.setAttribute('position', new Float32BufferAttribute(spots, 3))
  hair.setAttribute('lockAt', new Float32BufferAttribute(marks, 4))
  hair.computeVertexNormals()
  comb(hair)
  const { strand, postEven, postOdd } = hair.attributes, way = new Vector3()
  for (const lock of [1, 2]) for (let row = 1; row < ROWS; row++) for (let column = 0; column < WIDE; column++) {
    const i = find(lock, row, column), across = column / 4 - 1
    const down = place(lock, (row + 1) / ROWS, across).sub(place(lock, (row - 1) / ROWS, across)).normalize()
    assert.ok(way.fromBufferAttribute(strand, i).dot(down) > .98, `第 ${row} 排第 ${column} 根走歪了`)
    for (const list of [postEven, postOdd]) {
      assert.ok(list.getW(i) > .9)
      assert.ok(apart(list, i, find(lock, row - 1, column)) < 1e-6)
      if (column) assert.ok(apart(list, i, i - 1) > .01)
      assert.ok(apart(list, i, find(3 - lock, row, column)) > .5)
    }
  }
})

test('抹平过的旧眉毛自己量不准，照补它的那几处来。空的网格不用量', () => {
  const hair = lock(), { position, normal } = hair.attributes, n = position.count, near = at(34, 3), above = at(33, 3)
  // 一小片贴在头发上，朝向是乱的。
  const [x, y, z] = [position.getX(near), position.getY(near), position.getZ(near)]
  hair.setAttribute('position', new Float32BufferAttribute([...position.array, x + .05, y, z, x, y + .05, z, x, y, z + .05], 3))
  hair.setAttribute('normal', new Float32BufferAttribute([...normal.array, 0, 0, 1, 1, 0, 0, 0, -1, 0], 3))
  hair.setIndex([...hair.index.array, n, n + 1, n + 2])
  hair.userData.filled = new Map([[n, [[n + 1, .6], [near, .4]]], [n + 1, [[n + 2, .6], [above, .4]]], [n + 2, [[n, .6], [near, .4]]]])
  comb(hair)
  for (const name of ['strand', 'postEven', 'postOdd']) for (let i = n; i < n + 3; i++)
    assert.ok(apart(hair.attributes[name], i, near) < .03, name)
  const bare = new BufferGeometry()
  comb(bare)
  assert.deepEqual(Object.keys(bare.attributes), [])
})

const wired = material => { const made = { uniforms: {}, vertexShader: '#include <skinnormal_vertex>', fragmentShader: '' }; thread(made, material); return { ...made, material } }

test('画发丝用的那块噪点首尾接得上，几块头发共用一份，挂在材质上好回收', () => {
  const [front, back] = [{}, {}].map(wired)
  const { grain, pens } = front.uniforms, { width } = grain.value.image, data = Array.from(grain.value.image.data, x => DataUtils.fromHalfFloat(x))
  for (const { uniforms, material } of [front, back]) for (const [name, { value }] of Object.entries({ grain, pens })) assert.ok(uniforms[name].value === value && material[name] === value)
  assert.equal(data.length, width ** 3)
  // 三个方向上，最后一层到第一层的差别，和中间挨着的两层一样小。
  for (const step of [1, width, width * width]) {
    const gap = (from, to) => {
      let sum = 0, count = 0
      for (let i = 0; i < data.length; i++) if (Math.floor(i / step) % width === from) { sum += Math.abs(data[i] - data[i + (to - from) * step]); count++ }
      return sum / count
    }
    assert.ok(Math.abs(gap(width - 1, 0) / gap(20, 21) - 1) < .1)
  }
})

test('分好的每一绺都有自己的四笔，没有两绺勾得一样；头顶上只有分缝两边的两道勾得重', () => {
  const { data, height } = wired({}).uniforms.pens.value.image, size = data.length / height, names = [...Object.keys(FRINGE), ...Object.keys(TEMPLE), ...Object.keys(TEMPLE)]
  // 多了一绺，表里也要添一行，不然它就借第一绺的来用。
  assert.equal(height, names.length)
  // 一行里前十二个数是四笔，后面两个是左右两条边在头顶上各勾多重。
  const rows = names.map((_, i) => [...data.slice(size * i, size * i + size)]), pens = rows.map(row => row.slice(0, 12)), rims = rows.map(row => row.slice(12, 14))
  assert.equal(new Set(pens.map(String)).size, height)
  assert.ok(pens.flat().every(x => x >= 0 && x < 1))
  // 从分缝往两边弯下来，把两鬓和刘海分开的就这两道，一道两边各是一绺。别的都淡：线一多，圆的头顶看着就是一排竖条。
  assert.deepEqual(names.filter((_, i) => rims[i].some(x => x >= 1)).sort(), ['右中', '右外', '左中', '左外'])
  assert.ok(rims.flat().filter(x => x > 0 && x < .3).length === 2 * height - 4)
})

test('真的头发上每一处都量得出来，挨着的朝同一边', async () => {
  const model = await open(), { scene } = model
  seated(model)
  paintPortrait(scene)
  weld(scene)
  let turned = 0, edges = 0, sure = 0, all = 0
  scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh || !/^夜蓝/.test(mesh.material.name)) return
    comb(mesh.geometry)
    const { index, attributes: { strand, postEven, postOdd } } = mesh.geometry, a = new Vector3(), b = new Vector3()
    for (const list of [strand, postEven, postOdd]) assert.ok(list.array.every(Number.isFinite), mesh.name)
    for (let i = 0; i < strand.count; i++) {
      all++
      sure += Math.max(postEven.getW(i), postOdd.getW(i)) > .5
      assert.ok(Math.abs(a.fromBufferAttribute(strand, i).length() - 1) < .01 || mesh.geometry.userData.filled?.has(i), mesh.name + ' ' + i)
    }
    for (let i = 0; i < index.count; i++) {
      a.fromBufferAttribute(strand, index.getX(i)); b.fromBufferAttribute(strand, index.getX(i % 3 === 2 ? i - 2 : i + 1))
      edges++
      turned += a.dot(b) < 0
    }
  })
  assert.ok(all > 20000)
  assert.ok(turned / edges < .01, `朝反了 ${turned}/${edges}`)
  assert.ok(sure / all > .8, `量得准的 ${sure}/${all}`)
})
