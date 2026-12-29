// 照视频把她的脸改得像大肥鱼（「大肥鱼火鸡面」为准，「欢迎光临麦当当」作补充）。桌面挂件和灯塔画室用同一份，模型文件不用改。
// 两边按眼珠对齐了量：头和脸一样宽，差在眼睛矮了一截、下巴尖了一点、睫毛太碎，还有眼珠、腮红和肤色的颜料。
// 单位和 portrait.mjs 一样：x 从鼻梁起，y 从头顶往下，z 往她正前方，200 个单位是模型里的 1。
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Vector3 } from '../spike3d/vendor/three.module.js'
import { AHOGE, crescent } from './ahoge.mjs'
import { fillCheek } from './cheek.mjs'
import { swap } from './features.mjs'

const { abs, atan2, exp, floor, hypot, max, min, sin, PI } = Math
const step = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x) }
const mix = (a, b, t) => a + (b - a) * t

// 下眼眶往下放，眼睛才是竖着的椭圆。底下的脸颊跟着往下让一点，到嘴边就不动了。
const lowered = ([x, y, z]) => 13 * step(546, 574, y) * (1 - step(580, 632, y)) * step(34, 62, abs(x)) * (1 - step(118, 148, abs(x))) * step(150, 195, z)
// 腮和下巴往外、往下放圆，像个小包子。从两眼中间往下量，turn 是往下转了多少，far 是离脸的边有几成远。
// 脖子不动。越往脑后放得越少，两边放得慢，从侧面看腮帮子才没有棱。
function rounded([x, y, z]) {
  const down = max(0, y - 560), turn = atan2(down, abs(x)), far = hypot(x / 143, down / 88)
  return (.14 * step(-.05, .65, turn) + .02 * exp(-(((turn - .75) / .28) ** 2))) * step(.55, 1, far) * step(mix(138, 30, step(45, 95, abs(x))), 184, z)
}
// 腮上鼓出来的一团。正面看不太出来，头一转，远处那边脸就不再是从眼角直直削到下巴的一条线，像片纸，而是从眼睛底下鼓出去、再收回下巴。
// 正中在哪，横竖多宽，往前、往外、往下各鼓多少。明暗照同一份来，见 facelight.mjs。
export const BUN = { x: 114, y: 612, wide: 44, tall: 30, high: 10.5, out: 4, low: 1.5 }
/** 腮鼓起来以后，跟前的一点挪到哪里去。贴着脸的鬓发也照着挪，见 tresses.mjs。 */
export function swell([x, y, z]) {
  const k = exp(-(((abs(x) - BUN.x) / BUN.wide) ** 2) - ((y - BUN.y) / BUN.tall) ** 2) * step(120, 170, z)
  return [x + Math.sign(x) * BUN.out * k, y + BUN.low * k, z + BUN.high * k]
}
// 脸上的一点挪到哪里去，腮还没有鼓。
function mould(at) {
  const [x, y, z] = at, k = rounded(at)
  return [x * (1 + k), y + max(0, y - 560) * k + lowered(at), z]
}

// 眼皮是一条 21 排、每排 91 个点的带子，从眼头排到眼尾，围着眼睛一圈。眼头那边原来露着一截眼白，眼珠像浮在中间，
// 所以挨着眼睛的边往外多盖一点，正好贴着眼珠；上下两条在眼头叠上一点，不留缝。带子外面的边不动，底下的脸才不会露出来。
const tucked = (name, i) => {
  const upper = name.startsWith('上'), row = floor(i / 91) / 20, rim = upper ? row : 1 - row
  return ([x, y, z]) => {
    const near = 1 - step(28, 66, abs(x)), meet = step(.85, 1, near)
    return [x + Math.sign(x) * 17 * rim * near, mix(y, upper ? 542 : 539, meet), z + 9 * min(1, 2.5 * rim) * near]
  }
}

// 带子上的一圈线，先沿上眼皮从眼头到眼尾，再沿下眼皮回来。part 是从外沿往眼珠走了几成。
function ring(lids, part) {
  const line = upper => { const first = 91 * Math.round(20 * (upper ? part : 1 - part)); return lids.find(({ name }) => name.startsWith('上') === upper).points.slice(first, first + 91) }
  return [...line(true), ...line(false).reverse()]
}
// 这一点在不在圈里，圈上离它最近的是哪里。
function beside(ring, [x, y]) {
  let inside = false, best = Infinity, spot
  ring.forEach(([ax, ay, az], i) => {
    const [bx, by, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dy = by - ay
    if (ay > y !== by > y && x < ax + (y - ay) / dy * dx) inside = !inside
    const t = min(1, max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), far = hypot(x - ax - t * dx, y - ay - t * dy)
    if (far < best) { best = far; spot = [ax + t * dx, ay + t * dy, az + t * (bz - az)] }
  })
  return { inside, spot }
}
// 眼珠换成光滑的一整片，绷在眼皮带子后面，颜料照着位置画上去。模型上的有前后两层，边也是碎的，侧过脸会看见两道边。
const ROWS = 12
function eyeball(line) {
  // 眼尾那一截压在睫毛底下。上下两条带子在这里碰不上，所以紧贴着睫毛的背面往外伸：从这边看露不出来，从另一边看过来也望不穿。
  const ring = line.map(([x, y, z]) => {
    const far = step(146, 154, abs(x))
    return [Math.sign(x) * min(158, abs(x)), mix(y, mix(518, 527, step(508, 522, y)), far), mix(z, 209.5, far)]
  }), n = ring.length, middle = [0, 1].map(k => ring.reduce((sum, p) => sum + p[k], 0) / n), spots = [], faces = []
  for (let i = 0; i <= ROWS; i++) ring.forEach((edge, j) => {
    const [x, y] = middle.map((c, k) => mix(c, edge[k], i / ROWS)), here = i * n + j, next = i * n + (j + 1) % n
    // 深浅照着这一圈匀，离哪边近就更像哪边。
    let deep = 0, all = 0
    for (const [a, b, z] of ring) { const w = 1 / ((a - x) ** 2 + (b - y) ** 2 + .01); deep += w * z; all += w }
    // 眼头的带子窄，多藏进去一点。
    spots.push(new Vector3(...mould([x, y, deep / all - 3 - 5 * (1 - step(36, 52, abs(x)))])))
    if (i) faces.push(here - n, next - n, here, here, next - n, next)
  })
  const geometry = sheet(spots, faces)
  // 眼皮合上时往里退九格，给眼皮让开。原来看平板时眼珠往下转的那一样，画的时候挪（见下面的 eye）。
  geometry.morphAttributes.position = [-9, 0].map(back => new BufferAttribute(new Float32Array(spots.flatMap(() => [0, 0, back / 200])), 3))
  geometry.morphTargetsRelative = true
  return geometry
}
// 眼皮带子靠眼尾的一头翘在皮肤外面三毫米，躺下时鬓角贴着脸，它就从头发里戳出来。往皮肤上压下去，压在睫毛的尖底下。
const pressed = ([x, y, z]) => { const k = step(148, 163, abs(x)); return [x - Math.sign(x) * 10 * k, y, z - 7 * k] }
// 太阳穴那一小块皮肤往里让，不从睫毛的尖旁边冒出来。
const temple = ([x, y, z]) => {
  const u = abs(x), k = step(146, 158, u) * (1 - step(172, 182, u)) * step(498, 520, y) * (1 - step(562, 580, y)) * step(140, 160, z)
  return [x - Math.sign(x) * 9 * k, y, z - 16 * k]
}

// 眼尾上面模型鼓着一小粒，和脸是脱开的。正面看不出来，侧过脸就戳到脸外面去，按回脸上。
const level = ([x, y, z]) => {
  const t = abs(x) - 100, flat = 242 - .62 * t - .0026 * t * t
  return [x, y, t > 4 && t < 42 && y > 482 && y < 505 && z > flat + 3.5 ? flat - 1 : z]
}

// 模型上的睫毛是几根疙疙瘩瘩的粗条，换成照视频里的轮廓剪的一整片。一行是一道肋：外沿的一点、贴着眼珠那边的一点，再六个数是闭上眼时的，
// 都照 portrait.mjs 会怎么挪倒推过；最后四个数是闭眼笑时两点在画面上的位置，不再挪。从眼头走到眼尾的尖，再勾下来一小截。
const RIBS = [
  [39.5, 530.4, 256, 39.5, 530.4, 256, 42.8, 549.6, 258.5, 42.8, 549.6, 258.5, 44, 563, 44, 563],
  [44.9, 519.8, 255.5, 48.2, 523, 258, 49.2, 551.2, 258.5, 50.3, 553.8, 258, 49, 557, 50, 561],
  [54.6, 511.7, 253.5, 59, 517.6, 253, 59, 553.4, 253, 60.1, 557.9, 252, 57, 551, 59, 557.8],
  [66.5, 506.6, 250.3, 70.9, 515.3, 250, 69.8, 554.7, 250.2, 70.9, 561, 249.3, 67, 546, 69, 555.4],
  [79.5, 503, 248.3, 83.8, 514.2, 245.5, 81.7, 554.5, 248.5, 82.8, 562, 247.4, 79, 542.6, 80, 554.2],
  [93.6, 501.2, 244, 97.9, 514.4, 240, 94.6, 553.7, 244.6, 95.7, 562.2, 243.6, 92, 541, 92, 554.2],
  [107.6, 501.8, 239, 109.8, 515.8, 232, 107.6, 552.1, 239, 108.7, 561.5, 238.2, 105, 541.4, 104, 555.6],
  [120.6, 501.1, 231.5, 121.1, 515.7, 224.5, 120.6, 546.7, 232, 120.1, 557.1, 232, 117, 544, 114, 558.2],
  [134, 500.1, 224, 131.6, 517, 218, 134, 537.3, 223, 130.5, 550.4, 225.3, 128, 548.4, 123, 562],
  [147.6, 500.3, 212, 140.6, 519.6, 211, 147.6, 527.5, 212.5, 140.6, 543.5, 218, 138, 554, 131, 566.4],
  [160.6, 504.4, 206, 145.9, 524.6, 208, 160.3, 521.9, 205, 148.2, 539.2, 209, 146.5, 560.4, 137, 571],
  [171.6, 520.2, 203, 148.5, 529.7, 208, 171.6, 523.7, 203, 151.4, 538.3, 207, 154, 569, 140, 574.6],
  [160.9, 530.2, 205, 148.6, 536, 208, 162.8, 532.3, 204, 152, 541.4, 206, 146, 571, 140.6, 576.6],
  [143.6, 549.3, 203, 143.6, 549.3, 203, 147.4, 550.9, 206, 147.4, 550.9, 206, 141, 581, 141, 581],
]
// 眼尾的尖是第几道肋，那里不磨圆。
const CORNER = 11
// 上沿翘起来的两小根：从第几道肋起、到第几道肋止，尖在哪，再三个数是闭上眼时的，最后两个是闭眼笑时画面上的。
const TIPS = [
  [6.3, 6.8, 121.7, 491.6, 232, 122.8, 538.6, 232, 117, 532],
  [7.95, 8.45, 141.5, 488.2, 217, 144, 521.6, 214.5, 138, 538],
]
const FINE = 6

// 画脸的单位换成模型的，铺成一片。side 是 -1 时左右翻过来。
const inModel = (points, side = 1) => new Float32Array(points.flatMap(({ x, y, z }) => [side * x / 200, (701 - y) / 200, z / 200]))
function sheet(points, faces, side) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(inModel(points, side), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(points.flatMap(() => [0, 0, 1])), 3))
  geometry.setIndex(faces)
  return geometry
}

/** 一只眼睛的睫毛。side 是哪一边，左 1，右 -1。 */
function lashes(side) {
  // 每一样都沿着肋走一遍，是一条顺的线，尖上断开成两截。前四样三个数一组，闭眼笑时的两样两个数一组。
  const trails = [[0, 3], [3, 6], [6, 9], [9, 12], [12, 14], [14, 16]].map(part => [RIBS.slice(0, CORNER + 1), RIBS.slice(CORNER)].map(ribs =>
    new CatmullRomCurve3(ribs.map(rib => new Vector3(...rib.slice(...part))), false, 'centripetal')))
  const at = (k, rib) => rib <= CORNER ? trails[k][0].getPoint(rib / CORNER) : trails[k][1].getPoint((rib - CORNER) / (RIBS.length - 1 - CORNER))
  const spots = [], shut = [], joy = [], faces = [], put = (open, closed, smiling) => { spots.push(open); shut.push(closed); joy.push(smiling.x, smiling.y); return spots.length - 1 }
  const across = 3, along = FINE * (RIBS.length - 1)
  for (let i = 0; i <= along; i++) for (let j = 0; j <= across; j++) {
    // 中间朝外鼓一点，脸是圆的，太平会陷进去。
    const w = j / across, bulge = 1.2 * sin(PI * w), here = put(...[0, 2, 4].map(k => at(k, i / FINE).lerp(at(k + 1, i / FINE), w)))
    spots[here].z += bulge
    shut[here].z += bulge
    if (i && j) faces.push(here - across - 2, here - 1, here - across - 1, here - across - 1, here - 1, here)
  }
  for (const [from, to, ...tip] of TIPS) {
    const root = [from, to].map(rib => put(...[0, 2, 4].map(k => at(k, rib).lerp(at(k + 1, rib), .2))))
    faces.push(...root, put(...[0, 3, 6].map(k => new Vector3(...tip.slice(k, k + 3)))))
  }
  const geometry = sheet(spots, side > 0 ? faces : faces.map((_, i) => faces[i - i % 3 + [0, 2, 1][i % 3]]), side), open = geometry.attributes.position.array
  geometry.setAttribute('joy', new BufferAttribute(new Float32Array(joy), 2))
  geometry.morphAttributes.position = [new BufferAttribute(inModel(shut, side).map((v, i) => v - open[i]), 3)]
  geometry.morphTargetsRelative = true
  return geometry
}
// 视频里没有的：眼皮上的红线、睫毛上的反光、腮红上的几道斜线和亮点、鼻尖的亮点。剪睫毛时，原来那几根也并进去了。
const spare = /^眼睑|^下眼睑_·_[左右]$|^眼线反光|^眼尾高光|^面颊|^鼻尖|^睫稍|^睫尾|^外眼角/

/** 改网格，眼皮闭上时的样子跟着一起改。载入以后先做这一步，后面量头发、量碰撞才照新的脸来。同一个她只改一次。 */
export function reshape(root) {
  const face = root.getObjectByName('09__脸和颈部'), lids = [], eyes = []
  if (face.geometry.userData.likeness) return
  face.geometry.userData.likeness = true
  const at = new Vector3(), more = new Vector3(), flat = v => [200 * v.x, 701 - 200 * v.y, 200 * v.z]
  // 每个点挪一下，闭上眼时的那一处也挪一下。move 收到的是它现在的位置和它排第几个。
  const shift = ({ attributes: { position }, morphAttributes: { position: shapes = [] } }, move) => {
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = move(flat(at.fromBufferAttribute(position, i)), i)
      for (const shape of shapes) {
        const [a, b, c] = move(flat(more.fromBufferAttribute(shape, i).add(at)), i)
        shape.setXYZ(i, (a - x) / 200, (y - b) / 200, (c - z) / 200)
      }
      position.setXYZ(i, x / 200, (701 - y) / 200, z / 200)
    }
    for (const changed of [position, ...shapes]) changed.needsUpdate = true
  }
  // 换上另一片，跟着头走，和原来的一样。
  const dress = (mesh, geometry) => {
    const { skinIndex, skinWeight } = mesh.geometry.attributes, n = geometry.attributes.position.count
    for (const [name, { array, itemSize, normalized }] of Object.entries({ skinIndex, skinWeight })) {
      const all = new array.constructor(n * itemSize)
      for (let i = 0; i < n; i++) all.set(array.subarray(0, itemSize), i * itemSize)
      geometry.setAttribute(name, new BufferAttribute(all, itemSize, normalized))
    }
    mesh.geometry.dispose()
    mesh.geometry = geometry
  }
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return
    // 模型自带的动作里还记着它们的名字，藏起来，不摘掉。
    if (spare.test(mesh.name)) mesh.visible = false
    else if (/^[上下]眼睑/.test(mesh.name)) lids.push(mesh)
    else if (/^3[67]__/.test(mesh.name)) eyes.push(mesh)
    else if (mesh.name.startsWith(AHOGE.part)) crescent(mesh.geometry)
    else if (/^睫毛根部/.test(mesh.name)) dress(mesh, lashes(mesh.name.includes('左') ? 1 : -1))
  })
  // 眼珠铺到带子正中间。脸上眼眶的洞边是碎的，睁大眼、转过头就从眼皮旁边漏出来，所以带子底下的皮肤也都拉到正中间，垫在眼珠后面。
  const bands = ['左', '右'].map(side => lids.filter(({ name }) => name.includes(side)).map(({ name, geometry: { attributes: { position } } }) =>
    ({ name, points: Array.from({ length: position.count }, (_, i) => tucked(name, i)(flat(at.fromBufferAttribute(position, i)))) })))
  const [outer, middle] = [.05, .5].map(part => bands.map(band => ring(band, part)))
  const open = p => {
    if (abs(p[0]) > 170 || p[1] < 485 || p[1] > 600 || p[2] < 140) return p
    const side = p[0] > 0 ? 0 : 1
    if (!beside(outer[side], p).inside) return p
    const [x, y, z] = beside(middle[side], p).spot
    return [x, y, z - 6]
  }
  for (const { name, geometry } of lids) {
    // 带子最外面一排像缝个边：下眼皮的折到眼珠和皮肤后面去，从旁边看才不会从带子底下望穿到头发。
    // 上眼皮的贴着皮肤背面再往上铺一截，合上眼时带子往下走，边上才不会裂开一道细缝。
    const { points } = bands.flat().find(band => band.name === name), upper = name.startsWith('上'), hem = upper ? 0 : 1820
    shift(geometry, (p, i) => {
      if (i < hem || i >= hem + 91) return mould(pressed(tucked(name, i)(p)))
      const [x, y, z] = points[(upper ? 91 : 910) + i - hem]
      return mould(pressed([x, upper ? y - 10 : y, z - 7]))
    })
  }
  for (const mesh of eyes) { dress(mesh, eyeball(middle[mesh.name.includes('左') ? 0 : 1])) }
  shift(face.geometry, p => mould(temple(level(open(p)))))
  // 脸颊上缺的那两块照新的脸补，挨着眼尾的边也压到带子后面。
  const head = face.skeleton.bones.findIndex(({ name }) => name === 'Head'), cheeks = ['右', '左'].map(side => fillCheek(face, head, side))
  // 腮最后才鼓，脸、补的两块、眼皮和眼珠一起往外走，谁压着谁都不变。先鼓再补，补的那块会翘到下眼皮前面去。
  for (const { geometry } of [face, ...cheeks, ...lids, ...eyes]) shift(geometry, swell)
}

// 眼睛的颜料，整个换掉 portrait.mjs 里的 eye()。眼珠是竖着的椭圆，几块颜色叠着，块和块之间界线分明：上半是夜蓝，瞳仁从里面垂下来，
// 两边各一片天蓝从瞳仁旁边斜着往外落，底下最亮的一片从瞳仁脚下散开。左上一大粒光，中间两小粒。
const eye = /* glsl */ `
  uniform vec2 look;
  uniform float pupil;
  uniform float shine;
  vec3 eye() {
    vec2 p = original.xy - vec2(sign(original.x) * (87.6 - 3.2 * reading) + gaze + look.x, 547.4 + 15.6 * reading - 2.5 * notice + look.y);
    // 吓一跳时瞳仁缩小一圈，露出更多眼白，和漫画里一样。
    p /= 1. - .24 * startled;
    // 眼睛这一圈，横的画出来会收窄、竖的会拉长（见 portrait.mjs 的 shape），先折算过来，下面的数都是画面上的。
    p *= vec2(.925, 1.092);
    // 眼睛睁大时上眼皮抬起来，眼珠跟着长高一截，顶上还是藏在睫毛底下。睁大多少，瞳仁就小多少（见 express.mjs）。
    float wider = p.y < 0. ? clamp(8. * (1. - pupil), 0., 1.) : 0.;
    vec2 uv = p / vec2(34.5,40.5 + 9. * wider);
    float radius = pow(pow(abs(uv.x) + .0001, 2.3) + pow(abs(uv.y) + .0001, 2.3), .4348), soft = max(.02, .65 * fwidth(radius));
    float aside = abs(p.x), blur = max(2., .7 * fwidth(p.y));
    vec3 iris = mix(vec3(.118,.125,.285), vec3(.190,.245,.515), smoothstep(-32., 6., p.y));
    float shore = p.y + 5. - .50 * max(0., aside - 7.) + 1.6 * cos(.42 * aside);
    vec3 pool = mix(vec3(.335,.455,.700), vec3(.415,.575,.785), smoothstep(-4., 30., p.y));
    iris = mix(iris, pool, smoothstep(-blur, blur, shore));
    float fan = p.y - 13. - .042 * aside * aside;
    iris = mix(iris, mix(vec3(.480,.660,.860), vec3(.660,.785,.905), smoothstep(12., 38., p.y)), smoothstep(-blur, 1.6 * blur, fan));
    // 瞳仁是一粒竖着的圆角方块。
    vec2 pill = (p - vec2(0., 2.5)) / (vec2(7.8, 11.) * pupil);
    float hole = pow(pow(abs(pill.x) + .0001, 3.2) + pow(abs(pill.y) + .0001, 3.2), .3125), rim = max(.17, .8 * fwidth(hole));
    iris = mix(iris, vec3(.070,.130,.345), 1. - smoothstep(1. - rim, 1. + rim, hole));
    // 边上一圈深的，到正底下淡掉。
    float foot = smoothstep(30., 38., p.y) * (1. - smoothstep(7., 15., aside));
    iris = mix(iris, mix(vec3(.090,.105,.235), vec3(.640,.720,.850), foot), smoothstep(.905 - soft, .945 + soft, radius));
    // 眼里的反光是窗户照进来的，眼珠转过去时它留在后面一点。
    vec2 lit = p + .3 * look;
    iris = mix(iris, vec3(1.,.995,.985), oval(lit - vec2(-12.,-20.), vec2(9.4) * shine) * .98);
    iris = mix(iris, vec3(.780,.790,.920), oval(lit - vec2(4.,-28.5), vec2(3.4,3.) * (2. * shine - 1.)) * .80);
    iris = mix(iris, vec3(.88,.92,1.), oval(lit - vec2(0.,-11.5), vec2(2.4) * (2. * shine - 1.)) * .85);
    // 上睫毛在眼白上落一道影子。往下慢慢接到皮肤的颜色上，下眼皮不勾线。
    float across = abs(portrait.x) - 88., under = portrait.y - 512. - .0085 * across * across;
    vec3 white = mix(vec3(.985,.958,.960), vec3(.770,.715,.755), .92 * (1. - smoothstep(6., 21., under)));
    float lid = 592. - .0135 * max(0., across) * across - portrait.y;
    white = mix(white, vec3(.970,.853,.812), .95 * (1. - smoothstep(1., 15., lid)));
    return mix(white, iris, 1. - smoothstep(1. - soft, 1. + soft, radius));
  }
`
// 睫毛：上沿近黑，眼头带一点棕，眼尾透出一点红褐，上面有一粒若有若无的光。
const lash = ['mix(vec3(.147,.098,.149),vec3(.279,.151,.178),smoothstep(104.,170.,abs(portrait.x)))', `mix(mix(vec3(.085,.060,.120), vec3(.235,.130,.165), .8 * (1. - smoothstep(46.,66.,abs(portrait.x)))), vec3(.225,.070,.095), smoothstep(116.,168.,abs(portrait.x) + .6 * (portrait.y - 520.)))
    + vec3(.17,.12,.13) * spot(vec2(abs(portrait.x), portrait.y) - vec2(96.,505.), vec2(4.2,1.7))`]

// 皮肤的颜料。前面是 portrait.mjs 里的，后面是换成的。整张脸一样白净，额头和下巴只深一点点；腮红淡而大，落在眼睛外侧的底下。
const paints = [
  ['vec3 complexion() {', 'uniform vec2 shut;\n  vec3 complexion() {'],
  ['vec3(.984,.808,.776), ', 'vec3(.988,.858,.826), '],
  ['skin = mix(skin,vec3(.914,.659,.658),shade);', 'skin = mix(skin,vec3(.985,.868,.850),shade);'],
  ['vec3(.978,.536,.55),spot(p-vec2(94.,584. - 7. * delight),vec2(41. + 6. * laugh,17.)) * (.40 + .27 * warmth + .18 * laugh)', 'vec3(.958,.690,.632),spot(p-vec2(107.,609. - 7. * delight),vec2(38. + 5. * laugh,25.)) * (.74 + .10 * warmth + .10 * laugh)'],
  // 鼻子只有一个淡淡的小点。眼皮的褶子是内侧一小段细线，闭眼时跟着眼皮往下走。
  ['skin = mix(skin,vec3(1.,.643,.565),spot(p-vec2(0.,575.),vec2(13.,7.)) * .26);', `skin = mix(skin,vec3(.860,.640,.600),.55 * oval(p-vec2(0.,590.),vec2(1.9,1.3)));
    float fold = (p.x - 56.) / 30., line = abs(p.y - 497. - 40. * (portrait.x > 0. ? shut.x : shut.y) + 7. * fold + 3. * fold * (1. - fold));
    skin = mix(skin,vec3(.640,.460,.460),.75 * smoothstep(0.,.25,fold) * smoothstep(1.,.6,fold) * (1. - smoothstep(.40,.90 + .7 * fwidth(p.y),line)));`],
  ['spot(p-vec2(94.,510.),vec2(55.,15.)) * .28', 'spot(p-vec2(94.,510.),vec2(55.,15.)) * .06'],
  // 照着网格的朝向算的明暗，下眼皮那一圈会显出一道眼袋，平涂才干净。
  ['skin *= 1. + min(1.,side) * (soft - .68) * vec3(.069,.128,.105);', ''],
]

// 闭眼笑时 portrait.mjs 把眼睛一圈往上拱十八格，换成新的睫毛太高了，眼珠会从睫毛上面露出来，改成拱八格。脸、眼珠、睫毛要一起改。
const arch = text => swap(text, 'delight * (18. * arch - 2.)', 'delight * (8. * arch - 2.)')
// 睫毛贴在眼皮上，往镜头这边挪一点再比远近：眼皮怎么动都盖不住它，挡在前面的头发和手照样挡得住。眼睛睁大时眼皮堆起来，多挪一点。
// 闭上眼笑的时候，弯成又粗又高的一道；快闭上了才开始弯，早了眼皮跟不上，会露出一线眼珠。
const curl = [
  ['varying vec3 original;', 'varying vec3 original;\n  attribute vec2 joy;'],
  ['transformed.y = (701. - v.y) / 200.;', `v.xy = mix(v.xy, vec2(sign(v.x) * joy.x, joy.y), delight * smoothstep(.55, 1., morphTargetInfluences[0]));
  portrait = v;
  transformed.xy = vec2(v.x, 701. - v.y) / 200.;`],
  ['#include <project_vertex>', `#include <project_vertex>
  vec4 nearer = projectionMatrix * (mvPosition + vec4(0., 0., (.03 + .15 * max(0., -morphTargetInfluences[0])) * length(modelViewMatrix[2].xyz), 0.));
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;`],
]

// 眼珠伸到眼尾外面的那一截，快闭上眼时缩回眼皮底下，不然睫毛一落下来，它就露在睫毛上面。
const hide = ['#include <morphtarget_vertex>', `#include <morphtarget_vertex>
  transformed -= vec3(sign(position.x) * .07, 0., .06) * smoothstep(.70, .77, abs(position.x)) * smoothstep(.55, 1., morphTargetInfluences[0]);`]

/** 把 portrait.mjs 里的颜料换成上面这些，三样各接在自己的材质上。bend 改的是形状，睫毛另有自己的弯法。 */
export const paintEye = text => swap(text, 'vec3 eye() {', eye.trim() + '\n  vec3 former() {')
export const paintLash = text => swap(text, ...lash)
export const paintSkin = text => paints.reduce((text, change) => swap(text, ...change), text)
export const bend = shader => { shader.vertexShader = arch(shader.vertexShader) }
export const bendEye = shader => { shader.vertexShader = swap(arch(shader.vertexShader), ...hide) }
export const bendLash = shader => { shader.vertexShader = curl.reduce((text, change) => swap(text, ...change), arch(shader.vertexShader)) }
