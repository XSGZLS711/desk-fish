/**
 * 按连播和中断时钟检查实际蒙皮后的手、纸与笔。只加载本地站姿，
 * 不开预览窗口，不连接桥接服务，不读写用户数据。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { Line3, Matrix4, Vector3 } from '../spike3d/vendor/three.module.js'
import { seated } from '../desktop3d/pose.mjs'
import { motion } from '../desktop3d/motion.mjs'
import { player } from '../desktop3d/player.mjs'

const bytes = readFileSync(new URL('../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url))
const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
const pose = seated(model)
const part = name => model.scene.getObjectByName(name)
const desk = part('翻译'), book = part('本子'), pen = part('铅笔'), cover = part('封底')
const page = part('译稿'), original = part('原稿').children[0]
const hands = ['30__右臂和手', '38__右指末节', '31__左臂和手', '35__左指末节'].map(part)
const right = hands.slice(0, 2)
const fingers = new Map()
for (const mesh of hands) {
  const { position, skinWeight, skinIndex } = mesh.geometry.attributes
  fingers.set(mesh, Array.from({ length: position.count }, (_, i) => {
    let j = 0
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k
    return mesh.skeleton.bones[skinIndex.getComponent(i, j)].name.replace(/0[12]/, '')
  }))
}
const v = new Vector3()
function visit(meshes, target, inspect) {
  const inv = target.matrixWorld.clone().invert()
  for (const mesh of meshes) {
    const matrix = new Matrix4().multiplyMatrices(inv, mesh.matrixWorld)
    const names = fingers.get(mesh)
    mesh.skeleton.update()
    for (let i = 0; i < names.length; i++) {
      inspect(mesh.getVertexPosition(i, v).applyMatrix4(matrix), names[i])
    }
  }
}
function at(activity, t) {
  const p = motion(t, -Infinity, activity)
  pose(t, p)
  return p.script
}

function shaft(label, grip = false) {
  // 实际笔杆为半径 .053 的十二边形。以外接圆留出余量，松开后允许任意一指离开。
  let nearest = Infinity
  const pads = { ThumbR: Infinity, IndexR: Infinity, MiddleR: Infinity }
  visit(right, pen, ({ x, y, z }, name) => {
    if (y < .163 || y > .973) return
    const d = Math.sqrt(x * x + z * z)
    nearest = Math.min(d, nearest)
    if (grip && d < pads[name]) pads[name] = d
  })
  assert.ok(nearest >= .053, label + ' 笔杆穿过右手')
  if (grip) for (const [name, d] of Object.entries(pads)) assert.ok(d < .063, label + ' 没有用到 ' + name)
  return nearest
}

function contact(sheet, label) {
  sheet.geometry.computeBoundingBox()
  const bounds = sheet.geometry.boundingBox
  const near = {}
  visit(hands, sheet, (p, name) => {
    if (bounds.containsPoint(p)) assert.fail(label + ' ' + name + ' 穿纸')
    const gap = bounds.distanceToPoint(p)
    if (gap < (near[name]?.gap ?? Infinity)) near[name] = { gap, y: p.y }
  })
  return near
}

test('连播中每次取笔、书写、落座和退手，右手不穿笔杆。递稿后收桌不再碰笔', () => {
  const show = player('showcase')
  let seen = 0
  for (let i = 0; i < 162 * 30; i++) {
    if (i) show.advance(1 / 30)
    const state = show.frame()
    if (!state.script) continue
    pose(show.clock, state)
    if (!desk.visible) continue
    const t = i / 30
    const d = shaft(t)
    if (t >= 54 && t < 59) assert.ok(d > .1, '退手后又靠回笔座 ' + t)
    seen++
  }
  assert.ok(seen > 1500)
})

test('查资料弯肘和写日记最后一行时袖口让开前臂，转去画画时退腕不甩手', () => {
  const sleeve = part('21__右泡袖')
  const wrist = part('HandR')
  const point = new Vector3(), closest = new Vector3()
  for (const [activity, times] of [['research', [2.65, 3.1, 4, 9.1]], ['diary', [9.43, 9.8]]]) {
    for (const t of times) {
      at(activity, t)
      const arm = new Line3(part('ForearmR').getWorldPosition(new Vector3()), wrist.getWorldPosition(new Vector3()))
      sleeve.skeleton.update()
      for (let i = 0; i < sleeve.geometry.attributes.position.count; i++) {
        sleeve.getVertexPosition(i, point).applyMatrix4(sleeve.matrixWorld)
        arm.closestPointToPoint(point, true, closest)
        assert.ok(point.distanceTo(closest) > .12, activity + ' 袖口挤到前臂中心 ' + t)
      }
    }
  }
  const show = player('activities')
  let last, count = 0
  for (let frame = 0; frame < 72 * 30; ++frame) {
    show.advance(1 / 30)
    const p = show.frame()
    if (!p.script) continue
    pose(show.clock, p)
    const here = wrist.getWorldPosition(new Vector3())
    if (last) assert.ok(here.distanceTo(last) < .15, '右手突然甩动 ' + frame)
    if (desk.visible) shaft(frame)
    last = here
    ++count
  }
  assert.ok(count > 800)
})

test('三指执笔时前臂贴近桌面，左手压住纸角。日记四角贴桌，回想时也不立起', () => {
  for (const activity of ['diary', 'draw', 'sketch']) {
    for (const t of [1.35, 2.1, 2.88, 4.36, 5.11, 6.84, 7.77, 9.43]) {
      const s = at(activity, t)
      if (s.show) continue
      const label = activity + ' ' + t
      assert.equal(book.rotation.x, 0)
      for (const x of [-.51, .51]) for (const z of [-.62, .62]) {
        const corner = new Vector3(x, -.011, z).applyMatrix4(cover.matrix)
        assert.ok(corner.y >= 0 && corner.y < .002, label)
      }
      const pads = contact(page, label)
      assert.ok(pads.IndexL.gap < .01 && pads.ThumbL.gap < .01, label)
      if (s.lift > 0) continue
      shaft(label, true)
      let low = Infinity
      visit(right, desk, (p, name) => {
        if (name === 'ForearmR' && Math.abs(p.z) < .77 && Math.abs(p.x) < 1.99) low = Math.min(low, p.y)
      })
      assert.ok(low >= 0 && low < .1, label + ' 右前臂离桌 ' + low)
    }
  }
})

test('接稿与举画时，两侧的拇指在纸上、食指在纸下。鲸鱼在收笔后随整张纸转半圈', () => {
  at('draw', 7.76)
  const facing = new Vector3(0, 0, 1).applyQuaternion(book.quaternion)
  assert.ok(facing.z > .99 && pen.position.y < .05)
  at('draw', 8.37)
  assert.ok(book.rotation.y === 0 && pen.position.x < -1.2)
  for (const [activity, t, sheet] of [['receive', 2.15, original], ['draw', 9.98, page]]) {
    at(activity, t)
    if (activity === 'draw') {
      const turned = new Vector3(0, 0, 1).applyQuaternion(book.quaternion)
      assert.ok(turned.z < -.5 && turned.y > .8)
    }
    const pads = contact(sheet, activity)
    for (const side of ['L', 'R']) {
      const thumb = pads['Thumb' + side], index = pads['Index' + side]
      assert.ok(thumb.gap < .008 && thumb.y > .011)
      assert.ok(index.gap < .008 && index.y < -.011)
    }
  }
  at('deliver', 2.04)
  const pads = contact(page, '递稿')
  for (const side of ['L', 'R']) assert.ok(pads['Index' + side].gap < .01 && pads['Thumb' + side].gap < .01)
})

test('还在夹纸时临时离桌或改写其他内容，先沿纸边放下手，再回笔座', () => {
  for (const [activity, t, to] of [
    ['draw', 9.8, 'browse'], ['draw', 9.8, 'diary'], ['receive', 2.2, 'browse'],
    ['receive', 1.45, 'diary'], ['translate', 4.3, 'receive'], ['receive', .77, 'translate'],
    ['deliver', .75, 'receive'], ['receive', 3.6, 'receive'],
  ]) {
    const show = player(activity)
    show.advance(t)
    pose(show.clock, show.frame())
    const last = original.parent.position.clone()
    show.request({ activity: to, manual: true })
    for (let i = 1; i <= 39; i++) {
      show.advance(1 / 30)
      pose(show.clock, show.frame())
      const label = activity + ' → ' + to + ' 第 ' + i + ' 帧'
      if (activity !== 'draw' && to !== 'diary' && to !== 'browse') {
        assert.ok(original.parent.position.distanceTo(last) < .23, label + ' 原稿跳动')
        last.copy(original.parent.position)
      }
      shaft(label)
      contact(page, label)
      if (original.parent.visible) contact(original, label)
    }
  }
})

test('原稿落桌时左指已接替右手，原稿到达桌面之前不独自滑走', () => {
  for (let i = 84; i <= 103; i++) {
    at('receive', i / 30)
    const near = contact(original, '放下原稿 ' + i)
    const support = Math.min(near.ThumbL.gap, near.IndexL.gap, near.ThumbR.gap, near.IndexR.gap)
    assert.ok(support < .015, i + ' 支撑距离 ' + support)
  }
})

test('日记回想时被轻触，跟随转头的右鬓不会扫过笔尾', () => {
  const lock = part('07__右鬓角')
  for (const t of [7.6, 7 + 19 / 30]) {
    const show = player('diary')
    show.advance(t)
    show.touch()
    for (let i = 0; i < 72; i++) {
      pose(show.clock, show.frame())
      const matrix = pen.matrixWorld.clone().invert().multiply(lock.matrixWorld)
      lock.skeleton.update()
      for (let j = 0; j < lock.geometry.attributes.position.count; j++) {
        lock.getVertexPosition(j, v).applyMatrix4(matrix)
        if (v.y > .973 && v.y < 1.181 && v.x * v.x + v.z * v.z < .057 ** 2) {
          assert.fail(t + ' 秒轻触后第 ' + i + ' 帧碰到笔尾')
        }
      }
      show.advance(1 / 30)
    }
  }
})
