// 复用桌边的小鲸鱼笔画、指节手势和握笔轴。桌面坐标以模型单位计，+Z 是她的正前方。
import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Mesh, Quaternion, SRGBColorSpace, Vector3,
} from '../../spike3d/vendor/three.module.js'
import { flatHand, guidePen } from '../../desktop3d/desk-hands.mjs'
import { pageScript, paperArt } from '../../desktop3d/pages.mjs'
import { writing } from '../../desktop3d/motion.mjs'
import { group, solid } from '../../desktop3d/props.mjs'
import { phase } from './steps.mjs'
import { manuscript } from './manuscript.mjs'

const v = (x, y, z) => new Vector3(x, y, z)
const box = (parent, color, xyz, w, h, d) => solid(parent, new BoxGeometry(w, h, d), color, xyz)
const cx = -.14, cz = -.06, width = 1.32, depth = 1.12, top = .042
const art = { x: -.23, z: -.143, width: .966, depth: .892 }

// 便笺上的小鲸鱼和笔尖按同一个矩形定位，四周留出按纸和装订的位置。
function stationery(paper) {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 396
  canvas.height = 336
  const c = canvas.getContext('2d')
  const doodle = document.createElement('canvas')
  const draw = paperArt(doodle)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  paper.material.map = map
  const left = width / 2 - cx + art.x - art.width / 2
  const near = depth / 2 - cz + art.z - art.depth / 2
  c.scale(canvas.width / width, canvas.height / depth)
  return script => {
    if (!draw(script)) return
    c.fillStyle = '#fff'
    c.fillRect(0, 0, width, depth)
    c.drawImage(doodle, left, near, art.width, art.depth)
    c.fillStyle = '#9ab5c9'
    c.fillRect(.065, depth - .093, .31, .014)
    c.fillRect(.065, depth - .137, .22, .011)
    c.fillStyle = '#eb8b81'
    c.beginPath()
    c.moveTo(width - .14, depth - .189)
    c.bezierCurveTo(width - .28, depth - .09, width - .19, depth - .023, width - .14, depth - .092)
    c.bezierCurveTo(width - .09, depth - .023, width, depth - .09, width - .14, depth - .189)
    c.fill()
    map.needsUpdate = true
  }
}

// 左掌压在纸的左半边，另一端掠过本子的封边时向上卷。弯曲只烘一次，
// 每帧改一个权重。完成的鲸鱼和移走的这一张共用贴图，桌上始终只留一叠。
function finishedNotes(desk) {
  const distance = 1.414, angle = .046
  const y = top + .002
  const stack = box(desk, 0xf7e7cb, [cx + distance, .0195, cz], width, .039, depth)
  stack.rotation.y = angle
  const last = box(desk, 0xfff8ed, [cx + distance, top - .0015, cz], width, .003, depth)
  last.name = '书桌 · 成稿'
  last.rotation.y = angle
  stationery(last)?.(pageScript('sketch', 9, writing))
  const geometry = new BoxGeometry(width, .003, depth, 20, 1, 4)
  const p = geometry.attributes.position
  const curl = new Float32Array(3 * p.count)
  for (let i = 0; i < p.count; i++) {
    const k = Math.max(0, -p.getX(i) * 2 / width)
    const bend = k * k * (.154 + .15 * p.getZ(i))
    curl[3 * i] = .96 * k * bend * bend
    curl[3 * i + 1] = bend
  }
  geometry.morphTargetsRelative = true
  geometry.morphAttributes.position = [new Float32BufferAttribute(curl, 3)]
  const moving = new Mesh(geometry, last.material)
  moving.name = '书桌 · 移页'
  desk.add(moving)
  const up = v(0, 1, 0)
  const move = u => new Quaternion().setFromAxisAngle(up, angle * u)
  return (t, clock) => {
    const slide = phase(clock, 11.07, 12.26)
    moving.visible = slide > 0 && slide < 1
    last.visible = slide === 1 || t >= 22
    if (moving.visible) {
      moving.position.set(cx + distance * slide, y, cz)
      moving.quaternion.copy(move(slide))
      moving.morphTargetInfluences[0] = Math.sin(Math.PI * slide)
    }
    // 左手先离开纸角，移到画旁压稳。跟纸平移到八成时抬腕，纸靠惯性滑完最后一截。
    const press = phase(clock, 10.44, 11.06)
    const release = phase(clock, 11.89, 12.92)
    const hold = slide <= .8 ? slide : .8 + .055 * (1 - Math.exp((.8 - slide) / .055))
    const twist = move(hold)
    const wrist = v(.572, .237, -.434)
    const contact = v(.30 - cx, .2405, -.523 - cz).applyQuaternion(twist)
    contact.add(v(cx + distance * hold, 0, cz))
    wrist.lerp(contact, press * (1 - release))
    wrist.y += .086 * Math.sin(Math.PI * press) + .184 * Math.sin(Math.PI * release)
    return { slide, wrist, palm: flatHand('L').premultiply(move(hold * (1 - release))) }
  }
}

export function journal(scene, anchors, scale) {
  const desk = group(scene, '书桌 · 写信')
  desk.scale.setScalar(scale)
  desk.rotation.y = Math.PI
  desk.position.set(anchors.hip[0], anchors.deskY, anchors.hip[2] - 1.54 * scale)
  box(desk, 0xe98a89, [cx, .011, cz], width + .047, .022, depth + .052)
  const paper = box(desk, 0xfff8ed, [cx, .032, cz], width, .020, depth)
  paper.name = '书桌 · 信纸'
  const draw = stationery(paper)
  const blank = pageScript('sketch', 0, writing)
  const notes = finishedNotes(desk)
  const socket = v(-1.045, .028, -.185)
  solid(desk, new CylinderGeometry(.149, .186, .135, 24), 0x6e99c0, [socket.x, .0675, socket.z])
  solid(desk, new CylinderGeometry(.155, .155, .03, 24), 0xffd88d, [socket.x, .137, socket.z])
  solid(desk, new CylinderGeometry(.082, .082, .01, 24), 0x453d68, [socket.x, .155, socket.z])
  const pen = group(desk, '书桌 · 铅笔')
  const section = (a, b, base, len, color) =>
    solid(pen, new CylinderGeometry(b, a, len, 12), color, [0, base + len / 2, 0])
  section(0, .017, 0, .058, 0x383454)
  section(.017, .053, .058, .105, 0xf6d5b4)
  section(.053, .053, .163, .56, 0xd66a73)
  section(.055, .055, .723, .058, 0xfbd991)
  section(.052, .052, .781, .079, 0xfec7ba)
  const job = manuscript(desk, pen, socket, { cx, cz, width, depth, top, stationery })
  desk.traverse(node => {
    if (node.isMesh) node.receiveShadow = node.castShadow = true
  })
  desk.updateMatrixWorld(true)
  return { desk, pen, paper, update(t, frame) {
    const working = job(frame)
    if (frame) {
      t = 0
      if (working) {
        notes(0, 0)
        draw?.(blank)
        return working
      }
    }
    // 每一笔的起落与纸面沿用同一时钟，逐帧跳转也能复现相同笔迹。
    const clock = Math.max(0, t - 9) % 13
    const script = pageScript('sketch', clock, writing)
    const left = notes(t, clock)
    draw?.(left.slide > 0 ? blank : script)
    const { u, v: line, lift, think } = script
    const dock = 1 - phase(t, 9.4, 9.93), release = 1 - phase(t, 9.09, 9.4)
    pen.position.set(art.x + (u - .5) * art.width, top + lift * .103 + think * .16, art.z + (line - .5) * art.depth)
    pen.position.lerp(socket, dock)
    pen.position.y += .22 * Math.sin(Math.PI * dock)
    pen.position.z += .22 * Math.sin(Math.PI * dock)
    // 左手换页时笔尖向右侧让出纸面，留够纸尾抬起的高度。
    const aside = phase(clock, 10.36, 11.03) * (1 - phase(clock, 12.12, 12.98))
    pen.position.lerp(v(-.52, .271, -.046), aside)
    const { wrist, palm, open } = guidePen(pen, dock, release)
    pen.updateMatrixWorld(true)
    return { script, dock, open, aside, L: left, R: { wrist, palm }, reach: frame ? 0 : undefined }
  } }
}
