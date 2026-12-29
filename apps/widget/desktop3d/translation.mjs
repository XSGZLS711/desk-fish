// 原稿、译稿和本子复用同一张桌上的纸。笔尖和墨水共用同一条轨迹，不接触用户的文件。
import {
  BoxGeometry, CanvasTexture, Color, Quaternion, CylinderGeometry, ExtrudeGeometry, Shape, SRGBColorSpace, Vector3,
} from '../spike3d/vendor/three.module.js'
import { group, oval, seam, solid } from './props.mjs'
import { smooth } from './motion.mjs'
import { pinch } from './pinch.mjs'
import { guidePen, restHand } from './desk-hands.mjs'
import { grips } from '../hands/grips.mjs'
import { Hand } from '../hands/rig.mjs'
import { paperArt } from './pages.mjs'

const v = (x, y, z) => new Vector3(x, y, z)
const box = (parent, color, xyz, w, h, d) => solid(parent, new BoxGeometry(w, h, d), color, xyz)

function slab(parent, color, y, width, depth, height, r) {
  const x = width / 2, z = depth / 2
  const s = new Shape()
  s.moveTo(-x + r, -z)
  s.lineTo(x - r, -z)
  s.quadraticCurveTo(x, -z, x, -z + r)
  s.lineTo(x, z - r)
  s.quadraticCurveTo(x, z, x - r, z)
  s.lineTo(-x + r, z)
  s.quadraticCurveTo(-x, z, -x, z - r)
  s.lineTo(-x, -z + r)
  s.quadraticCurveTo(-x, -z, -x + r, -z)
  const bevel = .013
  const surface = new ExtrudeGeometry(s, { depth: height - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 })
  solid(parent, surface, color, [0, y - height + bevel, 0]).rotation.x = -Math.PI / 2
}

function furniture(desk) {
  const sky = 0x96bde2, shade = 0x6589b8, trim = 0xffd993
  slab(desk, 0xc1dcf3, 0, 3.98, 1.54, .112, .155)
  slab(desk, shade, -.11, 3.93, 1.49, .079, .142)
  box(desk, sky, [0, -.278, .53], 3.41, .25, .166)
  box(desk, shade, [0, -.399, .53], 3.4, .042, .18)
  for (const side of [-1, 1]) {
    oval(desk, trim, [side * .78, -.281, .655], [.078, .069, .047])
    for (const z of [-.55, .55]) {
      const leg = group(desk, '桌脚')
      leg.position.set(side * 1.722, -.16, z)
      leg.rotation.set(-.098, 0, side * .041)
      const length = 2.339 - z * .098
      solid(leg, new CylinderGeometry(.118, .086, length, 20), sky, [0, -length / 2, 0])
      solid(leg, new CylinderGeometry(.091, .091, .052, 20), trim, [0, .126 - length, 0])
      oval(leg, shade, [0, .027 - length, 0], [.092, .093, .092])
    }
  }
}

function documents(desk) {
  const stack = group(desk, '待翻译的稿纸')
  stack.position.set(1.594, 0, .144)
  for (let i = 0; i < 7; i++) {
    const sheet = group(stack, '稿纸')
    sheet.position.set(.017 * Math.sin(i * 3), i * .067, 0)
    sheet.rotation.y = .068 * Math.cos(i * 2.5)
    box(sheet, 0xe2e2ef, [0, .027, 0], .702, .061, 1)
    box(sheet, 0xfff9f1, [0, .059, 0], .708, .014, 1.003)
    if (i === 2 || i === 5) {
      const color = i === 2 ? 0xffb25e : 0xf68893, x = i === 2 ? .13 : -.14
      box(sheet, color, [x, .064, .51], .14, .012, .155)
      box(sheet, color, [x, .013, .582], .14, .113, .012)
    }
  }
  for (let i = 0; i < 5; i++) {
    box(stack, 0x98acce, [0, .471, -.207 + .107 * i], i ? .455 : .31, .009, i ? .019 : .045)
  }
  const original = group(desk, '原稿')
  original.position.set(.544, .02, .095)
  original.rotation.y = -.09
  box(original, 0xfff8ee, [0, 0, 0], .863, .022, 1.19)
  box(original, 0x6c82a6, [-.107, .015, .419], .486, .008, .065)
  for (let i = 0; i < 8; i++) {
    const w = i % 4 === 3 ? .373 : .68
    box(original, 0x96a5bc, [w / 2 - .338, .015, .279 - .101 * i], w, .009, .025)
  }
  const backing = box(desk, 0xe2ceae, [-.434, .012, .079], 1.02, .022, 1.24)
  backing.name = '封底'
  const book = group(desk, '本子')
  const paper = box(book, 0xfffaf3, [0, .031, 0], .962, .022, 1.194)
  paper.name = '译稿'
  let update
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    update = paperArt(canvas)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    paper.material.map = texture
  }
  const sand = backing.material.color.clone(), rose = new Color(0xf08286), sea = new Color(0x52aebd)
  function pose(s, grip) {
    const { fetch = 0, bundle = 0, read = 0, offer = 0, forward = 0, diary = 0, draw = 0,
      show = 0, raised = 0 } = s
    const free = 1 - grip

    // 首页在纸堆上向内滑，右手接稳后才转向自己。被打断时先回落再带走桌子。
    const stacked = diary + draw > .5
    const stack = stacked ? 1 : bundle + ((bundle > .21 ? 1 : 0) - bundle) * grip
    const take = read * free
    const restack = s.restack ?? 0
    const high = Math.max(raised * free, smooth(stack / .13) * (1 - restack))
    const x = .558 - .368 * smooth((high - .24) / .59) * (1 - restack * (1 - stack)) + 1.384 * stack
    const clear = 1 - smooth((stack - .18) / .204)
    const lower = .12 * clear * smooth((high - .68) / .32) * (1 - .69 * take)
    original.position.set(x, .012 + .477 * high + .023 * take - lower, .052 + .036 * stack + .042 * take)
    original.rotation.set(-.6 * take, 0, 0)
    // 封底下表面在桌面上。书写、停笔和换行都只在桌面内转动。
    const art = draw, journal = diary, display = show * free
    const give = offer * free, extend = forward * give
    const tilt = .98 * display, spin = (s.spin ?? 0) * free
    book.scale.set(1 + .38 * art + .21 * journal, 1, 1)
    book.rotation.set(tilt, Math.PI * spin - .103 * journal, 0, 'XYZ')
    book.position.set(-.434 + .23 * art + .24 * journal + .046 * give + .126 * spin,
      .616 * Math.sin(tilt), .079 - .079 * art - .072 * journal + .034 * give + .104 * extend + .087 * display)
    original.visible = art + journal < .5
    backing.material.color.copy(sand).lerp(rose, diary).lerp(sea, draw)
    backing.rotation.set(0, -.103 * journal, 0)
    backing.scale.copy(book.scale)
    backing.position.set(-.434 + .23 * art + .24 * journal, .012, .079 - .079 * art - .072 * journal)
    if (update?.(s)) paper.material.map.needsUpdate = true
    return { take, high, reach: fetch * free, give, extend, art, journal, display, spin }
  }
  return { book, original, pose }
}

function pencil(desk) {
  const pen = group(desk, '铅笔')
  const section = (base, top, y, h, color) =>
    solid(pen, new CylinderGeometry(top, base, h, 12), color, [0, y + h / 2, 0])
  section(0, .017, 0, .058, 0x363052)
  section(.017, .053, .058, .105, 0xffd7a8)
  const barrel = section(.053, .053, .163, .81, 0xe89a54)
  section(.057, .057, .973, .076, 0xffe5ae)
  section(.052, .052, 1.049, .104, 0xf38388)
  oval(pen, 0xf38388, [0, 1.153, 0], [.052, .028, .052])
  return { pen, barrel }
}

function nib(progress, row) {
  const a = 2 * Math.PI * progress
  return [-.129 - progress * .506 + .018 * Math.sin(a * 11), .048,
    -.09 + .128 * row + .047 * Math.sin(a * 10) + .018 * Math.cos(a * 17)]
}

export function study(root) {
  const desk = group(root, '翻译')
  const home = v(.074, -.641, 1.661)
  desk.position.copy(home)
  desk.rotation.set(.098, .083, 0, 'YXZ')
  const level = desk.quaternion.clone()
  furniture(desk)
  const pages = documents(desk)
  const { book, original } = pages
  const chair = group(root, '椅子')
  chair.rotation.y = .1
  slab(chair, 0x98bde2, 0, 2.946, 1.568, .149, .208)
  for (const side of [-1, 1]) {
    solid(chair, new CylinderGeometry(.105, .086, 1.06, 20), 0x8aadd5, [side * 1.204, -.619, .592])
    oval(chair, 0x678cb1, [side * 1.204, -1.137, .592], [.086, .058, .086])
  }
  const { pen, barrel } = pencil(desk)
  const ochre = barrel.material.color.clone(), peach = new Color(0xe47079), blue = new Color(0x458ecd)
  // 笔座跟桌子一起升降。放笔时先提离纸面，移到笔座上方，再松手。
  const socket = v(-1.306, .028, .113)
  solid(desk, new CylinderGeometry(.153, .195, .137, 32), 0x769dc9, [socket.x, .069, socket.z])
  solid(desk, new CylinderGeometry(.158, .158, .035, 32), 0xffdc91, [socket.x, .135, socket.z])
  solid(desk, new CylinderGeometry(.084, .084, .013, 32), 0x504568, [socket.x, .15, socket.z])
  // 写完后从本子上沿带出一页干净的纸，盖住旧墨迹。
  const page = box(book, 0xfffaf3, [0, .057, 0], .962, .009, 1.194)
  const lines = [0, 1, 2].map(i => {
    const path = Array.from({ length: 121 }, (_, j) => nib(j / 120, i))
    const ink = seam(book, 0x525c8f, path, .009)
    ink.position.set(.434, 0, -.079)
    return ink.geometry
  })
  return (p, hands) => {
    chair.visible = desk.visible = !!p.script
    if (!desk.visible) return
    const { release = 0, grip = 0, sink = 0, slide = 0, lift: palmLift = 0 } = p.travel ?? {}
    chair.position.set(.02 + .21 * sink, -1.793 - 1.32 * sink, .422 + .49 * sink)
    chair.visible = sink < 1
    const s = p.script
    const { row, progress, lift, ink, think, diary = 0, draw = 0, dock = 0, change = 0 } = s
    const { take, high, reach, give, extend, art, journal, display, spin } = pages.pose(s, grip)
    lines.forEach((line, i) => line.setDrawRange(0, Math.floor(ink[i] * line.index.count / 3) * 3))
    page.visible = p.script.page > 0
    page.scale.z = p.script.page
    page.position.z = -.597 + .597 * p.script.page
    const raised = Math.max(p.look, lift)
    // 墨线按弧长展开。落笔期间用同一条曲线定位笔尖，换行才在两行间移动。
    if (Number.isInteger(row) && progress >= 0 && progress <= 1) {
      lines[row].parameters.path.getPointAt(progress, pen.position)
    } else pen.position.set(...nib(progress, row))
    pen.position.y = .043
    barrel.material.color.copy(ochre).lerp(peach, diary).lerp(blue, draw)
    const custom = diary + draw
    if (custom) {
      const mark = v(.962 * ((s.u ?? .5) - .5), .043, 1.194 * ((s.v ?? .5) - .5))
      pen.position.lerp(mark.multiply(book.scale).applyQuaternion(book.quaternion).add(book.position), custom)
    }
    pen.position.y += .103 * raised + .158 * think + .29 * change
    pen.position.z -= .137 * think
    pen.position.lerp(v(-.45, .524, .041), think * diary)
    // 日记回想中被摸头，笔尾顺着转头方向稍往前避开右鬓。
    pen.position.z += .125 * p.look * diary
    const park = dock + (1 - dock) * smooth(grip / .64)
    const releasePen = Math.max(s.unclasp ?? 0, Math.min(1, (grip - .64) / .36))
    pen.position.lerp(socket, park)
    pen.position.y += .164 * Math.sin(Math.PI * park)
    // 靠近笔座先从鬓发前绕过。最后一行更靠前，送笔时收短这段弧线。
    pen.position.z += (.285 - .194 * smooth((pen.position.z + .012) / .168)) * Math.sin(Math.PI * park)
    const { wrist: writing, palm: right, open } = guidePen(pen, park, releasePen)
    const rest = s.carry ?? 0, offer = (s.done ?? 0) * rest
    // 指尖点着纸面：原稿厚 .022，躺在桌上时正面高 .023，译稿和本子高 .042。
    const above = grips.press.wrist[1]
    writing.lerp(v(-.767 - .328 * offer + .046 * give, above + .042, -.389 + .034 * give + .104 * extend), rest)
    writing.y += .168 * Math.sin(Math.PI * rest) + .235 * palmLift
    // 指尖往里转多少跟着前臂走，手腕不用往外撇。
    right.slerp(restHand('R', .48 - .28 * offer), rest)
    const bundled = s.bundle ?? 0
    const left = restHand('L', .62 + .4 * offer + .12 * journal + reach * (.35 - 1.1 * bundled))
    const reading = v(.777 - .119 * journal + .014 * art - .515 * offer + .046 * give,
      above + .023 + .019 * Math.min(1, custom + offer), -.4 + .034 * give + .104 * extend)
    hands.R.set('pen').toward('letGo', open).toward('press', rest)
    hands.L.set('press')
    reading.y += .132 * change + .72 * (s.restack ?? 0) + .215 * palmLift + .13 * Math.sin(Math.PI * offer)
    reading.z += .066 * (s.restack ?? 0)
    if (reach) {
      reading.lerp(v(original.position.x - .097 + .599 * (1 - bundled), original.position.y + .018 + above, -.603), reach)
      reading.z -= .116 * Math.sin(Math.PI * reach)
      reading.y += .285 * Math.sin(Math.PI * reach)
      reading.z -= .085 * reach * (1 - bundled)
    }
    // 放回原稿时，左手先从纸边移到正面，掌心和前臂随同一张纸降低。
    if (s.laying) {
      reading.y += s.laying * (original.position.y - .012)
      reading.x -= .13 * s.laying * high
    }
    // 原稿从手底下抬起来时，手先往上一跳，顺势往前让，不蹭到脸边的鬓发。
    const hop = (1 - (s.laying ?? 0)) * .74 * high * (1 - reach) * (1 - bundled) * (1 - (s.clipL ?? 0)) * (1 - smooth(high / .58))
    reading.y += hop
    reading.z += .8 * hop
    if (art) {
      const drag = Math.sin(Math.PI * spin)
      reading.x -= .31 * drag
      reading.z -= .14 * drag
    }
    const meet = (s.catchArt ?? 0) * (1 - grip)
    function clampEdge(side, edge, tilt, weight, arch = .19) {
      const { offset, palm, show, open } = pinch(side, tilt)
      const wrist = side === 'L' ? reading : writing
      wrist.lerp(edge.add(offset), weight)
      wrist.y += arch * Math.sin(Math.PI * weight)
      if (side === 'R') right.slerp(palm, weight)
      else left.slerp(palm, weight)
      hands[side].toward(new Hand('paper').toward('paperShow', show).toward('paperTurn', open), weight)
    }
    for (const side of ['L', 'R']) {
      const weight = (s['clip' + side] ?? 0) * (1 - grip)
      if (!weight) continue
      const sign = side === 'L' ? 1 : -1
      const angle = original.rotation.x
      const edge = v(sign * .4315, 0, side === 'R' ? .019 : -.052).applyAxisAngle(v(1, 0, 0), angle).add(original.position)
      const approach = smooth(weight / .7)
      const slip = 1 - smooth((weight - .7) / .3)
      edge.x += sign * .212 * slip
      if (side === 'R') {
        if (s.laying) {
          // 左手接稳后，右手逐渐脱离横移的纸边，顺势朝笔座退开。
          edge.x -= (original.position.x - .24) * slip
          edge.y += .036 * smooth((slip - .48) / .52)
        } else {
          edge.x = Math.min(edge.x, -.047)
          edge.y += .078 * smooth((slip - .77) / .23) * (1 - (s.bundle ?? 0))
        }
      }
      // 接稿翻掌时沿纸边向外绕，给中指留余量，手肘不用跟着高抬。
      const laying = side === 'L' ? s.laying ?? 0 : 0
      clampEdge(side, edge, angle, approach, side === 'L' ? .238 - .085 * reach : .18)
      if (laying) reading.x += .102 * laying * Math.sin(Math.PI * approach)
      if (side === 'L') left.premultiply(new Quaternion().setFromAxisAngle(v(1, 0, 0),
        -.52 * reach * Math.sin(Math.PI * approach)))
    }
    if (meet) {
      for (const side of ['L', 'R']) {
        const sign = side === 'L' ? 1 : -1
        const angle = book.rotation.x
        const edge = v(sign * .481 * book.scale.x, .031, -.052)
          .applyAxisAngle(v(1, 0, 0), angle).add(book.position)
        // 指侧先靠住纸边。抬出指厚后，食指才从侧边滑入下方。
        const slip = .183 - .033 * smooth((display - .134) / .079) - .15 * smooth((display - .218) / .11)
        edge.x += sign * slip
        edge.y += .12 * (1 - smooth(display / .253))
        clampEdge(side, edge, angle, meet, side === 'L' ? .292 : .19)
      }
    }
    const onDesk = p => p.applyQuaternion(level).add(home)
    // 先把桌板推到膝盖前面，再让远端先入水。纸和笔跟着整张桌子走。
    desk.position.copy(home).add(v(.79 * slide, -3.81 * release, 1.67 * slide))
    desk.rotation.set(.098 - .054 * slide, .083 + .145 * slide, -.093 * Math.sin(Math.PI * release), 'YXZ')
    desk.scale.setScalar(1 - .054 * smooth(release))
    desk.visible = release < 1
    return { writing: onDesk(writing.clone()), reading: onDesk(reading.clone()),
      right: level.clone().multiply(right), left: level.clone().multiply(left),
      arch: Math.max(think, park) * (1 - (s.clipR ?? 0)), raise: take,
      // 举起画给人看时抬高手肘，小臂顺着斜下去，手腕不用折过来。
      wing: display * meet,
      support(side, arms) {
        const normal = v(0, 1, 0).applyQuaternion(level)
        let height = side === 'R' ? .17 + .048 * smooth((writing.x + .77) / .29) + .036 * art + .02 * (1 - custom) : .188 + .04 * offer
        if (side === 'L' && s.laying) height += s.laying * (original.position.y - .012)
        const free = side === 'R' ? Math.max(park * (1 - rest), think, raised * .6 * (1 - rest), change, s.clipR ?? 0, meet) : Math.max(take, reach, change, palmLift, meet, s.clipL ?? 0)
        if (side === 'L' && reach) {
          return { normal, height: normal.dot(home) + height + (.419 - height) * reach, weight: (1 - arms) * Math.max(reach, 1 - free) }
        }
        if (side === 'R' && s.clipR) {
          height += .2 * s.clipR
          return { normal, height: normal.dot(home) + height, weight: (1 - arms) * Math.max(s.clipR, 1 - free) }
        }
        return { normal, height: normal.dot(home) + height, weight: (1 - arms) * (1 - free) }
      } }
  }
}
