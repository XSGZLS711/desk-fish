/**
 * 用本地站姿和桌上的原稿、本子、笔检查交接与落笔。固定动作时钟，画布只记路径，
 * 不启动窗口、不读取翻译中的文件，也不依赖作息或真实触碰。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '../spike3d/vendor/three.module.js'
import { motion } from '../desktop3d/motion.mjs'
import { seated } from '../desktop3d/pose.mjs'
import { paperArt } from '../desktop3d/pages.mjs'
import { passage } from '../desktop3d/passage.mjs'
import { player } from '../desktop3d/player.mjs'
import { tips, wrist } from './arms.mjs'
import { open } from './models.mjs'

const model = await open()
const pose = seated(model)
const part = name => model.scene.getObjectByName(name)
const desk = part('翻译'), book = part('本子'), sheet = part('译稿'), original = part('原稿'), pen = part('铅笔')
const point = name => part(name).getWorldPosition(new Vector3())
function at(activity, t) {
  const p = motion(t, -Infinity, activity)
  pose(t, p)
  return p
}

test('接稿把整张原稿朝自己读，放平后才拿笔。递稿先放笔，再将原尺寸成稿平推到桌沿', () => {
  at('receive', 0)
  const socket = pen.position.clone()
  const size = original.scale.clone()
  assert.ok(original.position.x > 1.3 && original.position.y > .46)
  at('receive', 1.85)
  assert.ok(original.scale.equals(size) && original.rotation.x < -.5 && original.position.x < .3)
  assert.ok(pen.position.distanceTo(socket) < .001)
  at('receive', 4.2)
  const flat = original.position.clone()
  assert.ok(flat.y < .04 && flat.x < .7 && pen.position.distanceTo(socket) > .6)
  at('receive', 16)
  assert.ok(original.position.distanceTo(flat) < .001)
  at('translate', 0)
  assert.ok(original.position.distanceTo(flat) < .001)
  const start = at('deliver', .9)
  assert.deepEqual(start.script.ink, [1, 1, 1])
  assert.ok(pen.position.distanceTo(socket) < .001 && book.rotation.x < .02)
  const paperSize = book.scale.clone()
  at('deliver', 1.68)
  const aligned = book.position.clone()
  for (let i = 51; i <= 105; i++) {
    at('deliver', i / 30)
    assert.ok(book.scale.equals(paperSize) && book.rotation.x === 0 && book.position.y === 0)
  }
  at('deliver', 4.3)
  const offered = book.position.clone()
  assert.ok(offered.z > aligned.z + .1 && offered.z + .597 < .83)
  at('deliver', 23)
  assert.ok(book.position.distanceTo(offered) < .001 && pen.position.distanceTo(socket) < .001)
})

test('每一笔的墨迹止于纸面上的铅笔尖，停下看人时不接着画，画完会举起给人看', () => {
  const ends = []
  const context = {
    beginPath() {}, moveTo() {}, scale() {}, fillRect() { ends.length = 0 }, fill() {},
    lineTo(x, y) { this.last = [x, y] }, stroke() { ends.push(this.last) },
  }
  const paint = paperArt({ getContext: () => context })
  for (const [activity, times] of [['diary', [1.1, 2.7, 4.2, 9.2]], ['draw', [1.4, 3.5, 5.68, 6.4, 7.1, 7.71]]]) {
    for (const t of times) {
      const { script } = at(activity, t)
      const tip = sheet.worldToLocal(point('铅笔'))
      assert.ok(Math.abs(tip.y - .011) < .002)
      assert.ok(paint(script) && !paint(script))
      assert.ok(ends.some(([x, y]) => Math.abs(tip.x - (x - .5) * .962) < .001 &&
        Math.abs(tip.z - (y - .5) * 1.194) < .001), activity + ' ' + t)
      const tap = motion(t + 1, t, activity)
      pose(t + 1, tap)
      assert.deepEqual(tap.script.marks, script.marks)
      assert.ok(sheet.worldToLocal(point('铅笔')).y > .075)
    }
    at(activity, 13 - .0001)
    const before = point('铅笔')
    at(activity, 13)
    assert.ok(point('铅笔').distanceTo(before) < .001)
  }
  assert.ok(at('diary', 6.9).close > .9)
  assert.ok(pen.position.y > .5)
  const { script } = at('draw', 9.8)
  assert.ok(script.marks.every(x => x === 1))
  assert.ok(book.rotation.x > .8 && pen.position.x < -.9)
})

test('同桌换稿时手先放下纸，笔迹在新纸下交替。半途改画画不会跳手或漏掉第一笔', () => {
  const show = player('deliver')
  const advance = dt => {
    show.advance(dt)
    pose(show.clock, show.frame())
  }
  advance(4.3)
  const table = point('翻译')
  show.request({ activity: 'diary', manual: true })
  advance(.65)
  assert.ok(sheet.visible && desk.visible && book.rotation.x < .03)
  assert.ok(show.frame().script.page > .99)
  assert.ok(pen.position.x < -1.1)
  const before = ['HandL', 'HandR', '铅笔', '原稿', '译稿'].map(name => [name, point(name)])
  show.request({ activity: 'draw', manual: true })
  advance(0)
  for (const [name, v] of before) assert.ok(point(name).distanceTo(v) < .0001, name)
  for (let i = 0; i < 39; i++) {
    advance(1 / 30)
    assert.ok(point('翻译').distanceTo(table) < .0001)
  }
  assert.ok(show.frame().script.marks.every(x => !x))
  advance(2)
  assert.ok(show.frame().script.marks[0] > 0)
})

test('临时离桌时，半展开的原稿落回纸堆或桌面，笔与本子在桌子移开前归位', () => {
  for (const [activity, t] of [['receive', 1.2], ['receive', 1.47], ['deliver', 3.1], ['diary', 5], ['draw', 9.8]]) {
    const route = passage(activity, at(activity, t))
    const table = point('翻译')
    pose(t + .68, route.frame(.68, false))
    assert.ok(point('翻译').distanceTo(table) < .001)
    assert.ok(book.rotation.x < .001 && pen.position.x < -1.1)
    assert.ok(original.position.y < .04 || original.position.x > 1.4 && original.position.y > .46)
    assert.ok(Math.abs(original.rotation.x) < .001)
  }
})

test('接过原稿自己读、举起画给人看时，手腕顺着小臂。抬手和放下的路上也不折成直角', () => {
  const wrists = (activity, t) => {
    at(activity, t)
    return ['L', 'R'].map(side => ({ ...wrist(part, side), where: `${activity} ${t} ${side}` }))
  }
  for (const [activity, times] of [['receive', [1.85, 2.2, 2.6]], ['draw', [9.8, 10.4, 11]]]) {
    for (const t of times) for (const { bend, lean, where } of wrists(activity, t)) {
      assert.ok(Math.abs(bend) < 30 && lean > -30 && lean < 15, `${where} 弯 ${bend} 歪 ${lean}`)
    }
  }
  for (const [activity, end] of [['receive', 4.4], ['draw', 12.6]]) {
    for (let i = 0; i <= end * 10; i++) for (const { bend, lean, where } of wrists(activity, i / 10)) {
      assert.ok(Math.abs(bend) < 65 && Math.abs(lean) < 62, `${where} 弯 ${bend} 歪 ${lean}`)
    }
  }
})

test('接纸、递纸、写画及收起的关键帧，手臂和指尖避开纸面与鬓发', () => {
  const hands = ['30__右臂和手', '31__左臂和手']
  const v = new Vector3(), q = new Vector3()
  // list 是要看的顶点序号，不给就看整块网格。
  function vertices(name, visit, list) {
    const mesh = part(name)
    mesh.skeleton.update()
    for (const i of list ?? Array(mesh.geometry.attributes.position.count).keys()) {
      visit(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld))
    }
  }
  const cell = v => Math.floor(v.x * 50) * 65536 + Math.floor(v.y * 50) * 256 + Math.floor(v.z * 50)
  at('receive', .77)
  const top = original.children[0]
  top.geometry.computeBoundingBox()
  const inverse = top.matrixWorld.clone().invert()
  let gap = Infinity
  vertices('31__左臂和手', v => {
    gap = Math.min(gap, top.geometry.boundingBox.distanceToPoint(v.applyMatrix4(inverse)))
  }, tips(part('31__左臂和手')))
  assert.ok(gap < .035, '取稿前指尖应贴近纸面')
  function check(label) {
    const locks = new Set()
    for (const name of ['07__右鬓角', '03__中分与左鬓角']) vertices(name, v => locks.add(cell(v)))
    const pages = [original.children[0], sheet].filter(m => m.parent.visible).map(m => {
      m.geometry.computeBoundingBox()
      return { matrix: m.matrixWorld.clone().invert(), box: m.geometry.boundingBox }
    })
    for (const name of hands) vertices(name, v => {
      if (locks.has(cell(v))) assert.fail(label + ' ' + name + ' 碰到鬓发')
      for (const { box, matrix } of pages) {
        if (box.containsPoint(q.copy(v).applyMatrix4(matrix))) assert.fail(label + ' ' + name + ' 穿过纸面')
      }
    })
  }
  for (const [activity, times] of [
    ['receive', [.53, .77, 1.18, 1.33, 1.47, 2.05]], ['deliver', [1.46, 1.9, 2.93]],
    ['diary', [.8, 1.84, 3, 4.4, 8.27, 8.78]], ['draw', [1.6, 3.5, 8.1, 9.63]],
  ]) {
    for (const t of times) {
      at(activity, t)
      check(activity + ' ' + t)
    }
  }
  const show = player('draw')
  show.advance(9.8)
  show.request({ activity: 'receive', manual: true })
  for (let i = 1; i <= 39; i++) {
    show.advance(1 / 30)
    pose(show.clock, show.frame())
    check('画画转接稿 第 ' + i + ' 帧')
  }
  assert.ok(original.visible && sheet.visible && desk.visible)
})
