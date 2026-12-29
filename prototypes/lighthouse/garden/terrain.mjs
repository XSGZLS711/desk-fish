// 岛是斜的，箱口要平。用真岛岩面定底，向下多埋一点木料，土面仍高过箱里最高的石头。
import * as T from 'three'
import { layout } from '../layout.mjs'

const radians = T.MathUtils.degToRad
const up = new T.Vector3(0, 1, 0)
const bushes = new Set(['coast_Moss', 'coast_Sage', 'coast_Bay'])

export function terrain(island) {
  island.updateWorldMatrix(true, true)
  const rock = island.getObjectByName('coast_IslandRock')
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0))
  function height(x, z) {
    ray.ray.origin.set(x, 0, z)
    const hit = ray.intersectObject(rock, false)[0]
    if (!hit) throw Error('菜地下面没有岛面')
    return hit.point.y
  }
  function place(object, degrees, radius, depth = .01) {
    const yaw = radians(degrees)
    const x = radius * Math.sin(yaw), z = radius * Math.cos(yaw)
    object.rotation.y = yaw
    object.position.set(x, height(x, z) - depth, z)
    return object
  }
  function box(index) {
    // 方位、半径、木箱竖向比例。后两个箱子下面岩面高差接近三十厘米。
    const [degrees, radius, tall] = layout.garden[index]
    const bed = place(new T.Group(), degrees, radius)
    bed.name = '菜箱' + (index + 1)
    bed.userData.bed = index
    for (const u of [-.45, 0, .45]) for (const v of [-.34, 0, .34]) {
      const p = new T.Vector3(u, 0, v).applyAxisAngle(up, bed.rotation.y).add(bed.position)
      bed.position.y = Math.min(bed.position.y, height(p.x, p.z) - .028)
    }
    return { bed, tall }
  }
  return { place, box }
}

// 一丛灌木由几块互不相连的石头样叶团拼成。碰到箱子的整块拿掉，只切一半会露出空心的断面。
// 按原顺序保留其余索引，不改顶点、岛岩或磁盘上的模型。
export function weed(island, beds) {
  const box = new T.Box3(new T.Vector3(-.45, 0, -.34), new T.Vector3(.45, 1, .34))
  const inverse = beds.map(bed => {
    bed.updateWorldMatrix(true, false)
    return bed.matrixWorld.clone().invert()
  })
  const tri = new T.Triangle()
  const cuts = []
  island.traverse(o => {
    if (!o.isMesh || !bushes.has(o.material.name)) return
    const g = o.geometry, p = g.attributes.position
    const local = inverse.map(m => m.clone().multiply(o.matrixWorld))
    const count = g.index?.count ?? p.count
    const vertex = i => g.index ? g.index.getX(i) : i
    // 位置相同的顶点算同一点，连在一起的三角面归成一块。
    const parent = Int32Array.from({ length: p.count }, (_, i) => i), same = new Map()
    const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map(n => Math.round(n * 1e4)).join()
      if (same.has(key)) parent[find(i)] = find(same.get(key))
      else same.set(key, i)
    }
    for (let i = 0; i < count; i += 3) {
      parent[find(vertex(i + 1))] = find(vertex(i))
      parent[find(vertex(i + 2))] = find(vertex(i))
    }
    const hit = new Set()
    for (let i = 0; i < count; i += 3) {
      const a = vertex(i), root = find(a)
      if (hit.has(root)) continue
      if (local.some(matrix => {
        tri.a.fromBufferAttribute(p, a).applyMatrix4(matrix)
        tri.b.fromBufferAttribute(p, vertex(i + 1)).applyMatrix4(matrix)
        tri.c.fromBufferAttribute(p, vertex(i + 2)).applyMatrix4(matrix)
        return box.intersectsTriangle(tri)
      })) hit.add(root)
    }
    if (!hit.size) return
    const keep = []
    for (let i = 0; i < count; i += 3) if (!hit.has(find(vertex(i)))) keep.push(vertex(i), vertex(i + 1), vertex(i + 2))
    cuts.push({ g, keep })
  })
  for (const { g, keep } of cuts) {
    // 这块岸坡在进屋时已画过，先归还旧的显存缓冲。
    g.dispose()
    g.setIndex(keep)
  }
}
