// 两边脸颊靠下，鬓角贴着脸的那一条，模型底下没有做皮肤，从腮边往耳朵豁开一道，站着时头发正好挡住。太阳穴的皮肤也只做到发梢底下，边是碎的。
// 头发一甩开、一躺下，豁口和碎边就露出来，看穿到后面去了。这里照着旁边的脸，顺着补上缺的这一块。桌面挂件和灯塔画室用同一份。
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, SkinnedMesh, Vector3 } from '../spike3d/vendor/three.module.js'

const { PI, asin, atan2, ceil, cos, floor, max, min, sin } = Math
const lerp = (a, b, t) => a + (b - a) * t
// 从头里面这一点往外量，每个方向上皮肤离它多远。单位是模型里的 1。
const MIDDLE = new Vector3(0, 1, .4)
// 方向分成格子，一格一度半。横着从她的耳朵往脸前面数，竖着从下往上数。
const STEP = PI / 120, COLUMNS = 32, ROWS = 36, FIRST = 7, LOWEST = -22
// 发际从耳朵前面斜着往上到太阳穴，往脸前面走 1 升高 slope。再往上是头发底下，画室的 living-light.mjs 照这条线涂深，到了太阳穴再陡着往上折，折线是 z 的 steep 倍加 from。
export const hairline = { base: .369, slope: .72, steep: 2.04, from: -.291 }
// 豁口在哪几格。往上过了发际再多补一点，参差的边藏在涂深的那一截里；往前到眼眶，眼眶本来就是空的。
function gap(turn, lift) {
  const y = MIDDLE.y + .9 * sin(lift * STEP), z = MIDDLE.z + .9 * cos(lift * STEP) * sin(turn * STEP)
  return turn > 9 && turn + lift < 20 && y < hairline.base + hairline.slope * z + .06 || temple(turn, lift)
}
// 太阳穴上，从皮肤的碎边再往头发底下接九度。
const temple = (turn, lift) => lift >= 0 && lift < 13 && turn > 18 + .6 * lift && turn < 38
// 眼尾外面那一小块，豁口和眼眶在这里连成一片，剩下的皮肤碎成几条，中间望得穿。整块重铺，伸进眼皮底下去。
const corner = (turn, lift) => turn > 20.5 && turn < 28.5 && lift > -8.5 && lift < -1.5
// 两层皮肤叠着的地方，底下那层比上面低多少。
const UNDER = .006

/** 给脸补上一边的脸颊，返回补的那一片。head 是头那根骨头在骨架里排第几，name 是她的哪一边，左或者右。 */
export function fillCheek(face, head, name) {
  const side = name === '右' ? -1 : 1
  const { index, attributes: { position, color } } = face.geometry, cells = COLUMNS * ROWS
  const reach = new Float32Array(cells), tint = new Float32Array(4 * cells).fill(1)
  // 脸上每个点在哪一格的方向上，离多远。另外半边脸不管。
  const points = Array.from({ length: position.count }, (_, i) => {
    const p = new Vector3().fromBufferAttribute(position, i).sub(MIDDLE), far = p.length()
    return p.x * side > 0 && { i, p, far, x: atan2(p.z, p.x * side) / STEP - FIRST, y: asin(p.y / far) / STEP - LOWEST }
  })
  // 把脸上朝外的每一小片摊到格子上，记下最外面的一层离多远、是什么颜色。朝里卷的不算。
  const u = new Vector3(), v = new Vector3()
  for (let t = 0; t < index.count; t += 3) {
    const a = points[index.getX(t)], b = points[index.getX(t + 1)], c = points[index.getX(t + 2)]
    if (!a || !b || !c) continue
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
    if (!area || u.subVectors(b.p, a.p).cross(v.subVectors(c.p, a.p)).normalize().dot(a.p) < .35 * a.far) continue
    const left = max(0, ceil(min(a.x, b.x, c.x))), right = min(COLUMNS - 1, floor(max(a.x, b.x, c.x)))
    const low = max(0, ceil(min(a.y, b.y, c.y))), high = min(ROWS - 1, floor(max(a.y, b.y, c.y)))
    for (let j = low; j <= high; j++) for (let i = left; i <= right; i++) {
      const s = ((i - a.x) * (c.y - a.y) - (c.x - a.x) * (j - a.y)) / area, w = ((b.x - a.x) * (j - a.y) - (i - a.x) * (b.y - a.y)) / area
      const mix = f => f(a) + s * (f(b) - f(a)) + w * (f(c) - f(a)), k = j * COLUMNS + i, far = mix(q => q.far)
      if (s < 0 || w < 0 || s + w > 1 || far <= reach[k]) continue
      reach[k] = far
      for (let n = 0; n < 3; n++) tint[4 * k + n] = mix(q => color.getComponent(q.i, n))
    }
  }
  // 4 是豁口，3 和 2 是挨着豁口的两圈，那里的皮肤翻着一道棱，和豁口一起重新抹平；1 是再外面一圈，压到原来的皮肤底下。
  const part = new Uint8Array(cells)
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLUMNS; i++) if (corner(i + FIRST, j + LOWEST) || !reach[j * COLUMNS + i] && gap(i + FIRST, j + LOWEST)) part[j * COLUMNS + i] = 4
  const beside = [1, -1, COLUMNS, -COLUMNS]
  for (const ring of [3, 2, 1]) for (const k of part.keys()) if (part[k] === ring + 1) for (const step of [...beside, COLUMNS + 1, COLUMNS - 1, 1 - COLUMNS, -1 - COLUMNS]) if (!part[k + step] && reach[k + step]) part[k + step] = ring
  // 每一格取四周的平均，来回抹到平顺。豁口里先随便填个数。
  for (const k of part.keys()) if (part[k] === 4) reach[k] = .9
  const rough = [...part.keys()].filter(k => part[k] > 1).map(k => [k, beside.map(step => k + step).filter(q => reach[q])])
  for (let n = 0; n < 300; n++) for (const [k, near] of rough) {
    const mean = (of, size, c) => { let sum = 0; for (const q of near) sum += of[size * q + c]; return sum / near.length }
    reach[k] = mean(reach, 1, 0)
    for (let c = 0; c < 3; c++) tint[4 * k + c] = mean(tint, 4, c)
  }
  const square = k => [k, k + 1, k + COLUMNS, k + COLUMNS + 1]
  // 原来那道棱有半厘米高，压到补的这块底下去。
  for (const q of points) {
    if (!q) continue
    const x = floor(q.x), y = floor(q.y)
    if (x < 0 || y < 0 || x > COLUMNS - 2 || y > ROWS - 2) continue
    const [a, b, c, d] = square(y * COLUMNS + x)
    if (!part[a] || !part[b] || !part[c] || !part[d]) continue
    const blend = f => lerp(lerp(f(a), f(b), q.x - x), lerp(f(c), f(d), q.x - x), q.y - y)
    const sink = blend(k => part[k] > 1 ? 1 : 0) * max(0, q.far + UNDER - blend(k => reach[k]))
    if (sink) position.setXYZ(q.i, ...q.p.multiplyScalar(1 - sink / q.far).add(MIDDLE))
  }
  const spots = [], triangles = []
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLUMNS; i++) {
    const k = j * COLUMNS + i, turn = (i + FIRST) * STEP, lift = (j + LOWEST) * STEP, far = reach[k] - (part[k] === 1 ? UNDER : 0)
    spots.push(MIDDLE.x + side * far * cos(lift) * cos(turn), MIDDLE.y + far * sin(lift), MIDDLE.z + far * cos(lift) * sin(turn))
    const [a, b, c, d] = square(k)
    if (part[a] && part[b] && part[c] && part[d] && max(part[a], part[b], part[c], part[d]) > 1) triangles.push(...side < 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d])
  }
  const patch = new BufferGeometry()
  patch.setIndex(triangles)
  patch.setAttribute('position', new Float32BufferAttribute(spots, 3))
  patch.setAttribute('color', new BufferAttribute(tint, 4))
  patch.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * cells).fill(head), 4))
  patch.setAttribute('skinWeight', new BufferAttribute(new Float32Array(4 * cells).map((_, i) => i % 4 ? 0 : 1), 4))
  patch.computeVertexNormals()
  // 和脸同一种材质，腮红和明暗都接得上。头发的影子也要落在上面，不然补的这一块比旁边的脸亮。
  const skin = new SkinnedMesh(patch, face.material)
  skin.name = name + '脸颊'
  skin.bind(face.skeleton, face.bindMatrix)
  skin.frustumCulled = false
  skin.castShadow = skin.receiveShadow = true
  face.parent.add(skin)
  return skin
}
