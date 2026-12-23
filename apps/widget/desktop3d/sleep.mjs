// 平板背面小鲸鱼的抱枕版。腹部和脸颊的颜色留在布面上，鳍、尾巴和绣线都有厚度。
import { Color, Euler, Float32BufferAttribute, Quaternion, SphereGeometry, Vector3 } from '../spike3d/vendor/three.module.js'
import { aim, Hand } from '../hands/rig.mjs'
import { smooth } from './motion.mjs'
import { group, oval, seam, solid } from './props.mjs'
import { nap } from './pile.mjs'

function plush(parent) {
  const whale = group(parent, '小鲸鱼抱枕')
  const body = new SphereGeometry(1, 96, 64)
  const p = body.attributes.position, colors = []
  const blue = new Color(0x75b8dc), cream = new Color(0xffefda), pink = new Color(0xff9f9f)
  const radius = x => 1 - .51 * smooth((x - .08) / .95)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const belly = smooth((-.27 - .26 * x - y) * 19)
    const blush = Math.exp(-(((x + .33) / .14) ** 2 + ((y + .07) / .089) ** 2))
    const color = blue.clone().lerp(cream, belly).lerp(pink, blush)
    colors.push(color.r, color.g, color.b)
    // 尾柄收进尾叉的转轴，转动时躯干末端就不会从两瓣上方翘出来。
    const stem = smooth((x - .48) / .52)
    p.setXYZ(i, x * .98 - .073 * stem, y * .69 * radius(x) + .16 * x ** 4 * (1 - stem) - .08 * stem,
      z * .54 * radius(x) - .058 * stem)
  }
  body.setAttribute('color', new Float32BufferAttribute(colors, 3))
  body.computeVertexNormals()
  const toy = solid(whale, body, 0xffffff, [0, 0, 0], true)
  toy.name = '鲸鱼布面'
  nap(toy, 2350, .043)
  const ink = 0x413d62
  const surface = (x, y) => [x * .98, y * .69 + .16 * x ** 4, .54 * Math.sqrt(1 - x*x - y*y) * radius(x) + .008]
  seam(whale, ink, [[-.55, .14], [-.50, .084], [-.425, .07], [-.34, .119]].map(v => surface(...v)), .023)
  seam(whale, ink, [[-.96, -.115], [-.87, -.18], [-.79, -.164], [-.74, -.094]].map(v => surface(...v)), .016)
  const fin = new SphereGeometry(1, 32, 20).scale(.266, .12, .072)
  const side = solid(whale, fin, 0x64a6d8, [.178, -.163, .495], true)
  side.rotation.z = -.47
  nap(side, 1750, .031)
  // 两瓣尾鳍共用一块布面。中间向内收出凹口，越靠近两端，截面越薄、越往后弯。
  const fluke = new SphereGeometry(1, 56, 72)
  const edge = fluke.attributes.position
  for (let i = 0; i < edge.count; i++) {
    const x = edge.getX(i), y = edge.getY(i), z = edge.getZ(i)
    const split = 1 - Math.exp(-((y / .31) ** 2))
    const center = .05 + .26 * split + .19 * y * y + .066 * y ** 4
    edge.setXYZ(i, center + x * (.286 - .102 * y * y), .36 * y, .102 * z - .026 * y * y)
  }
  fluke.computeVertexNormals()
  const tail = solid(whale, fluke, 0x76bbe0, [.81, -.11, -.12], true)
  tail.name = '鲸尾'
  nap(tail, 2000, .033)
  for (const [x, y, r] of [[.18,.53,.053], [.33,.43,.032], [.44,.52,.023]]) {
    oval(whale, 0xfff6ed, surface(x, y), [r, r, .017])
  }
  return whale
}

export function bedding(root) {
  const bed = group(root, '睡觉')
  const whale = plush(bed)
  const tail = whale.getObjectByName('鲸尾')
  // 座垫正中下陷，滚边沿外围一周，坐下以后双脚也能放在垫子上。
  const pillow = group(bed, '软垫')
  pillow.position.set(-.048, -2.112, .54)
  const cloth = new SphereGeometry(1, 192, 72), p = cloth.attributes.position
  const colors = [], free = []
  function contour(a, y) {
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const crease = 10 * a + .51 * Math.cos(3 * a) + .43 * y
    const gather = r ** 3 * (.5 + .5 * Math.cos(crease)) ** 4
    const dart = r ** 5 * (.5 + .5 * Math.cos(2 * crease - .8 * y)) ** 7
    const x = r * Math.cos(a), z = r * Math.sin(a)
    const dent = Math.exp(-(((x - .43) / .29) ** 2 + ((z - .6) / .32) ** 2))
    const lift = y * (.27 + .82 * r - .33 * gather - .092 * dart - .32 * dent)
    const edge = 1 - .068 * gather - .015 * dart - .023 * Math.exp(-y * y * 112)
    return [2.42 * x * edge, lift - .056 * z - .073 * x + .052 * Math.sin(5 * a) * r, 2.11 * z * edge]
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    p.setXYZ(i, ...contour(Math.atan2(z, x), y))
    const dye = new Color(0x9c8acf).lerp(new Color(0xe1cef5), smooth(.30 + y * 1.17))
    free.push(0, .49 * smooth((y - .08) / .92) * y, 0)
    colors.push(dye.r, dye.g, dye.b)
  }
  cloth.setAttribute('color', new Float32BufferAttribute(colors, 3))
  cloth.computeVertexNormals()
  cloth.morphTargetsRelative = true
  cloth.morphAttributes.position = [new Float32BufferAttribute(free, 3)]
  const pad = solid(pillow, cloth, 0xffffff, [0, 0, 0], true)
  pad.name = '绗缝布面'
  nap(pad, 600, .045)
  const edge = Array.from({ length: 192 }, (_, i) => contour(Math.PI * i / 96, 0))
  seam(pillow, 0xffdfbb, edge, .038, true)
  // 滚边下几颗奶油黄的小星星。
  for (const [a, size] of [[.68, .066], [.87, .027], [1.24, .085], [1.45, .033], [1.64, .06], [2.15, .072]]) {
    const [x, y, z] = contour(a, -.253)
    const spot = [x * 1.01, y, z * 1.016]
    for (const u of [.4, 1]) oval(pillow, 0xffe8b1, spot, [size * u, size * (1.4 - u), .029])
  }
  return p => {
    bed.visible = p.sleep
    if (!bed.visible) return
    whale.position.set(-.046, -.505 + .026 * p.breath + .025 * p.snuggle, 1.35)
    whale.rotation.set(-.024, .24, -.117 - .015 * p.breath, 'YXZ')
    whale.scale.set(.865 + .008 * p.snuggle, 1 - .068 * p.snuggle, .83 - .04 * p.snuggle)
    // 在怀里侧着夹在小臂和膝盖之间，腾开手伸懒腰后才舒展开。
    tail.rotation.set(-.96, .26, -.13, 'YXZ')
    pad.morphTargetInfluences[0] = .05 + .021 * p.breath - .04 * p.snuggle + .13 * (p.bed?.stretch ?? 0)
    pillow.scale.set(1, 1 + .012 * p.breath - .031 * p.snuggle + .037 * (p.bed?.stretch ?? 0), 1)
    pillow.position.set(-.048, -2.112, .54)
    pillow.rotation.z = 0
    pillow.visible = whale.visible = true
    if (p.bed) {
      const { rise, stretch, hand } = p.bed
      whale.position.x += .076 * rise
      whale.position.y -= .155 * rise + .045 * stretch
      whale.position.z += .034 * rise + .106 * stretch
      whale.rotation.y -= .106 * rise
      whale.rotation.z += .113 * rise - .037 * hand
      tail.rotation.z += .67 * stretch + .10 * rise
      tail.rotation.x += .83 * stretch
    }
    if (p.travel) {
      const { release, sink, arriving, bodies } = p.travel
      // 松开双手之后才游出去。离开时从左边扎入水面，回来时从右边跃入怀里。
      const side = arriving ? 1 : -1
      const jump = Math.sin(Math.PI * smooth((release - .08) / .59))
      const dive = smooth((release - .31) / .69)
      const away = smooth(release / .41)
      // 扎下去之前先游到软垫前沿，尾巴拍水时才不会扫进垫子。
      const ahead = arriving ? 0 : .83 * smooth((release - .28) / .4)
      whale.position.x += .69 * away + side * 1.37 * smooth((release - .14) / .54) + .36 * ahead
      whale.position.y += .42 * jump - 3.45 * dive - .36 * smooth((release - .81) / .19)
      whale.position.z += 1.53 * away + ahead
      whale.rotation.z += side * (.21 * jump - 1.17 * smooth((release - .37) / .48))
      // 游出去时离开指尖后再摆尾，回来时提前收好。
      const open = smooth((release - .12) / .38)
      tail.rotation.z += open * (.48 + .19 * Math.sin(13 * release))
      tail.rotation.x += .84 * open
      whale.visible = release < 1
      // 重心挪开，软垫慢半拍回弹。一边翘起来，带着滚边和星星滑入水面。
      const free = smooth(sink / .37)
      pad.morphTargetInfluences[0] += (.96 - pad.morphTargetInfluences[0]) * free
      pillow.position.y -= 1.76 * sink + .4 * bodies
      pillow.position.x += .65 * sink
      pillow.position.z += 1.36 * sink
      pillow.rotation.z = (arriving ? -.17 : .17) * Math.sin(Math.PI * sink)
      pillow.scale.x = 1 - .12 * sink
      pillow.scale.z = 1 - .22 * sink
      pillow.visible = sink < 1
    }
  }
}

const point = (x, y, z) => new Vector3(x, y, z)
const rotate = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))

// 左手抬到脸上揉眼、掩嘴。腕部位置用头部坐标，转脸时手也跟着眼角走。睡前、醒来和待机打哈欠共用。
export function rubbing(shape, wrist, palm, { hand = 0, scrub = 0, cover = 0, yawn = 0 }, head, chin, turn = (to, k) => palm.slerp(to, k)) {
  if (hand <= 0) return
  // 指节顺着下眼睑向外轻扫。离开眼角先让出鼻尖，再把手拢到嘴前。
  const local = point(.923 + .074 * scrub, .142 + .022 * scrub, .883 - .025 * scrub)
  local.lerp(point(.4, -.045 + .043 * yawn, 1.111), cover) // 指尖盖过另一边嘴角，张大嘴也不从指缝里露出来。
  local.z += .151 * Math.sin(Math.PI * cover)
  wrist.lerp(local.applyQuaternion(head).add(chin), hand)
  wrist.x += .306 * Math.sin(Math.PI * hand)
  wrist.z += .143 * Math.sin(Math.PI * hand)
  const eye = aim('L', [-.661 + .027 * scrub, .748 + .022 * scrub, .064], [-.202, -.095, -.975])
  const mouth = aim('L', [-.923, .368, .115], [-.177, -.139, -.974])
  turn(head.clone().multiply(eye.slerp(mouth, cover)), hand)
  shape.toward(new Hand('rub').toward('cover', cover), hand)
}

// 从原来的拥抱姿势起手，捋头发也用头部坐标。
export function bedside(p, head, chin, hands, hold) {
  const { snuggle, breath, bed } = p
  const { rise = 0, hand = 0, brush = 0, stretch = 0, reachR = 0 } = bed ?? {}
  // 两手从两侧抱住鲸鱼，掌心贴着它。
  const left = point(.806 - .02 * snuggle, -.619 + .03 * breath, 1.498)
  const right = point(-.859 + .019 * snuggle, -.637 + .03 * breath, 1.708)
  const palmL = aim('L', [-.346, -.286, .894], [-.93, -.021, -.366])
  const palmR = aim('R', [-.618, -.136, .775], [-.784, .033, -.62])
  hands.L.set('hug')
  hands.R.set('hug')
  left.addScaledVector(point(.048, -.033, .026), rise)
  // 坐起时鲸鱼转正，右腕也要让开鼓起来的额头。
  right.addScaledVector(point(-.047, -.004, -.05), rise)
  if (bed) rubbing(hands.L, left, palmL, bed, head, chin)
  if (brush > 0) {
    const lock = point(1.055, .34, .761).applyQuaternion(head).add(chin)
    left.lerp(lock, brush)
    // 理完鬓发沿脸颊外侧落手，别扫过刚睁开的眼睛。
    left.x += .29 * Math.sin(Math.PI * brush) * (1 - smooth(stretch / .2))
  }
  if (stretch > 0) {
    left.lerp(point(1.622, 1.354, 1.187), stretch)
    left.x += .437 * Math.sin(Math.PI * stretch)
    palmL.slerp(aim('L', [.488, .873, 0], [.027, -.015, 1]), stretch)
  }
  if (reachR > 0) {
    right.lerp(point(-1.676, .925, 1.41), reachR)
    right.x -= .521 * Math.sin(Math.PI * reachR)
    palmR.slerp(aim('R', [.71, .704, 0], [-.167, .168, .972]), reachR)
  }
  if (brush > 0) {
    palmL.slerp(head.clone().multiply(aim('L', [-.097, .989, .116], [-.178, .097, -.979])), brush)
    hands.L.toward('comb', brush)
  }
  // 举起来的路上手松松地握着，到头以后五指才依次张开。
  for (const [shape, reach] of [[hands.L, stretch], [hands.R, reachR]]) {
    shape.toward('fist', .7 * smooth(reach / .4)).toward('spread', .85 * smooth((reach - .4) / .6), { roll: .5, lead: -1 })
  }
  hold('L', left, point(1, -.32 - .5 * Math.max(hand, brush), .14 + .45 * stretch), palmL, 1, .058)
  hold('R', right, point(-1, -.32, .18 + .42 * reachR), palmR, 1, .058)
}
