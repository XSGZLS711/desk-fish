/**
 * 用本地站姿模型测指节、鬓发与抱枕的间隙，以及出入水面的动作顺序。
 * 固定步长代替窗口时钟，活动全部来自测试，不开窗口、不读取本机作息和翻译文件。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { Box3, Quaternion, Ray, Vector3 } from '../spike3d/vendor/three.module.js'
import { motion } from '../desktop3d/motion.mjs'
import { seated } from '../desktop3d/pose.mjs'
import { passage } from '../desktop3d/passage.mjs'
import { player } from '../desktop3d/player.mjs'
import { crossing } from '../desktop3d/surf.mjs'
import { sceneOf } from '../desktop3d/routine.mjs'
import { tips } from './arms.mjs'

const bytes = readFileSync(new URL('../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url))
const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
const pose = seated(model)
const part = name => model.scene.getObjectByName(name)
const point = name => part(name).getWorldPosition(new Vector3())
const angle = name => part(name).getWorldQuaternion(new Quaternion()).normalize()
const draw = show => pose(show.clock, show.frame())
function advance(show, seconds) {
  while (seconds > 1 / 30) {
    show.advance(1 / 30)
    seconds -= 1 / 30
  }
  show.advance(seconds)
  draw(show)
}

test('犯困和睡醒都用松弯的手指轻触闭眼处，掩嘴时手背仍朝外，伸展时才张手', () => {
  const distance = (a, b) => point(a + 'L').distanceTo(point(b + 'L'))
  const length = () => distance('Hand', 'Middle03')
  // 手掌局部的负 X 指向手背，头部局部的正 Z 朝前。
  const back = () => new Vector3(-1, 0, 0).applyQuaternion(angle('HandL')).applyQuaternion(angle('Head').invert())
  pose(0, motion(0, -Infinity, 'sleep'))
  const resting = length()
  for (const action of ['drowse', 'wake']) {
    for (const t of [2.2, 2.46]) {
      const state = motion(t, -Infinity, action)
      pose(t, state)
      assert.equal(state.close, 1)
      assert.ok(back().z > .85)
      assert.ok(length() > resting * .92 && length() < resting)
      assert.ok(distance('Thumb03', 'Index03') > .15)
      // 直接量指尖与睫毛的间距，防止把手停在眼前半空。
      const lashes = []
      vertices('睫毛根部_·_左', v => lashes.push(v.clone()))
      let gap = Infinity
      vertices('31__左臂和手', v => {
        for (const lash of lashes) gap = Math.min(gap, v.distanceToSquared(lash))
      }, tips(part('31__左臂和手')))
      assert.ok(gap < .06 ** 2, action + ' ' + t)
    }
  }
  const relaxed = distance('Index03', 'Little03')
  pose(4.1, motion(4.1, -Infinity, 'drowse'))
  assert.ok(back().z > .85)
  pose(4.44, motion(4.44, -Infinity, 'wake'))
  assert.ok(length() > resting)
  assert.ok(distance('Index03', 'Little03') > relaxed + .03)
})

// list 是要看的顶点序号，不给就看整块网格。
function vertices(name, visit, list) {
  const mesh = part(name), v = new Vector3()
  mesh.skeleton.update()
  for (const i of list ?? Array(mesh.geometry.attributes.position.count).keys()) {
    visit(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld))
  }
}

test('盘腿接鲸鱼、松手和重新坐好时，手指不能从围裙底下穿上来', () => {
  const apron = '06__围裙与白腰带'
  const index = part(apron).geometry.index.array
  const ray = new Ray(new Vector3(), new Vector3(0, 1, 0)), hit = new Vector3()
  function check(label) {
    const cloth = []
    vertices(apron, p => cloth.push(p.clone()))
    for (const hand of ['31__左臂和手', '30__右臂和手']) {
      const ends = []
      vertices(hand, p => ends.push(p.clone()), tips(part(hand)))
      const box = new Box3().setFromPoints(ends)
      box.max.y += .16
      for (let i = 0; i < index.length; i += 3) {
        const a = cloth[index[i]], b = cloth[index[i + 1]], c = cloth[index[i + 2]]
        // 只查指尖上方一指厚范围内的布面。排除远处竖直的腰带和胸前花边。
        if (Math.max(a.y, b.y, c.y) < box.min.y || Math.min(a.y, b.y, c.y) > box.max.y) continue
        const x1 = Math.min(a.x, b.x, c.x), x2 = Math.max(a.x, b.x, c.x)
        const z1 = Math.min(a.z, b.z, c.z), z2 = Math.max(a.z, b.z, c.z)
        if (x2 < box.min.x || x1 > box.max.x || z2 < box.min.z || z1 > box.max.z) continue
        for (const tip of ends) {
          if (tip.x < x1 || tip.x > x2 || tip.z < z1 || tip.z > z2) continue
          ray.origin.copy(tip)
          if (ray.intersectTriangle(a, b, c, false, hit) && hit.y - tip.y < .16) {
            assert.fail(label + ' ' + hand + ' 在围裙下方')
          }
        }
      }
    }
  }
  const show = player('showcase')
  let elapsed = 0
  for (const t of [5.67, 6.43, 6.66, 29.94, 30.26, 60.9, 82.42, 84.5, 138.56]) {
    advance(show, t - elapsed)
    check(t)
    elapsed = t
  }
  const interrupt = player('respond')
  advance(interrupt, 5)
  interrupt.request({ activity: 'message' })
  advance(interrupt, .61)
  interrupt.request({ activity: 'sleep' })
  advance(interrupt, 1.22)
  check('手机在路上时改去睡觉')
})

test('抬手、抱紧和松手时，手臂不钻进鲸鱼腹部，举臂时不碰鬓发', () => {
  const leaving = passage('sleep')
  const arms = ['30__右臂和手', '31__左臂和手']
  // 在原本会穿过的区域取样，格子对角线小于 .035。腹部用布面内侧的椭球检查，给绒毛留余量。
  const cell = v => Math.floor(v.x * 50) * 65536 + Math.floor(v.y * 50) * 256 + Math.floor(v.z * 50)
  const poses = [
    ...[1.5, 1.72, 2.4, 4.5, 5.27, 5.4, 5.72, 8.8].map(t => [t, motion(t, -Infinity, 'wake')]),
    [3.97, motion(3.97, -Infinity, 'drowse')], [9.5, motion(9.5, -Infinity, 'sleep')],
    [8, motion(8, -Infinity, 'translate')], [1.99, leaving.frame(1.99, false)], [2.1, leaving.frame(2.1, true)],
  ]
  for (const [t, state] of poses) {
    pose(t, state)
    const locks = new Set()
    for (const name of ['07__右鬓角', '03__中分与左鬓角']) vertices(name, v => locks.add(cell(v)))
    const local = part('小鲸鱼抱枕').matrixWorld.clone().invert()
    for (const name of arms) vertices(name, v => {
      assert.ok(!locks.has(cell(v)), name + ' 碰到鬓发，秒数 ' + t)
      if (!state.sleep) return
      const { x, y, z } = v.applyMatrix4(local)
      assert.ok(Math.hypot(x / .9, y / .6, z / .47) > 1, name + ' 深入抱枕，秒数 ' + t)
    })
  }
})

test('三套道具都在水面完全收起，中点每一根骨骼都能接上下一段', () => {
  const reference = new Map()
  for (const activity of ['sleep', 'translate', 'browse', 'wake', 'drowse']) {
    const route = passage(activity, motion(4.4, -Infinity, activity))
    pose(4.4, route.frame(route.duration, true))
    const visible = new Set()
    model.scene.traverseVisible(obj => visible.add(obj.name))
    assert.ok(visible.has('星潮水面'))
    for (const key of ['Tablet', '翻译', '椅子', '小鲸鱼抱枕', '软垫']) assert.ok(!visible.has(key), key)
    model.scene.traverse(bone => {
      if (!bone.isBone) return
      const key = bone.name
      if (!reference.has(key)) reference.set(key, { v: point(key), q: angle(key) })
      assert.ok(reference.get(key).v.distanceTo(point(key)) < .0001, key)
      assert.ok(reference.get(key).q.angleTo(angle(key)) < .0001, key)
    })
  }
})

test('六个方向的道具都先经过水面，最后一帧连绒毛和笔尖也沉入水下', () => {
  const props = { sleep: ['小鲸鱼抱枕', '软垫'], translate: ['翻译', '椅子'], browse: ['Tablet'] }
  for (const from in props) for (const to in props) {
    if (from === to) continue
    const beat = crossing(sceneOf(from), sceneOf(to))
    for (const activity of [from, to]) {
      const trip = passage(activity)
      for (const name of props[activity]) {
        const obj = part(name)
        // 从看不见的换场中点往回找，取显示前后两帧，避免测试绑死每个道具的出发时间。
        let t = trip.duration
        const sample = () => pose(0, trip.frame(t, activity === to, beat))
        sample()
        assert.ok(!obj.visible)
        while (!obj.visible && t > 0) {
          t -= 1 / 60
          sample()
        }
        assert.ok(t > 0 && part('星潮水面').visible)
        const water = point('星潮水面')
        const box = new Box3().setFromObject(obj, true)
        assert.ok(box.max.y < water.y, from + ' → ' + to + ' ' + name + ' 还露在水面上')
        assert.ok(box.max.x - box.min.x > 1, name + ' 不应凭空缩成一点')
        obj.traverse(o => {
          if (!o.isMesh) return
          const line = o.material.clippingPlanes[0]
          assert.ok(Math.abs(line.distanceToPoint(water)) < .001)
          assert.ok(line.distanceToPoint(box.max) < 0)
        })
      }
    }
  }
})

test('送走鲸鱼、躲纸船和迎回抱枕有不同的抬脚与表情，临时去睡觉时不会突然换浪', () => {
  const cross = (from, to) => {
    const show = player(from)
    show.request({ activity: to })
    advance(show, passage(from).duration)
    const visible = new Set()
    model.scene.traverseVisible(obj => visible.add(obj.name))
    return { ...show.frame(), boat: visible.has('纸船'), foot: point('FootR').y }
  }
  const dive = cross('sleep', 'translate')
  const boat = cross('translate', 'browse')
  const home = cross('browse', 'sleep')
  assert.ok(!dive.boat && !home.boat && boat.boat)
  assert.ok(dive.close < .1 && boat.close > .95 && home.close < .95)
  assert.ok(boat.foot > home.foot + .4)
  assert.ok(home.gaze > 0)
  for (const early of [true, false]) {
    const show = player('translate')
    show.request({ activity: 'browse' })
    advance(show, early ? .48 : 1.93)
    const wrist = point('HandL')
    show.request({ activity: 'sleep' })
    draw(show)
    assert.ok(point('HandL').distanceTo(wrist) < .0001)
    advance(show, early ? 1.5 : .05)
    assert.equal(!!show.frame().travel.wave.boat, !early)
    advance(show, 4)
    assert.equal(show.activity, 'sleep')
    assert.ok(!show.moving && show.frame().close === 1)
  }
})

test('平板斜着入水和回到掌心时，手指让开边框，平板让开双膝和裙边', () => {
  const tablet = part('Tablet')
  const parts = ['30__右臂和手', '31__左臂和手',
    '02__百褶裙', '05__下摆荷叶边', '06__围裙与白腰带', '10__左腿', '12__右腿']
  const paths = [['browse', 'sleep'], ['translate', 'browse'], ['sleep', 'browse'], ['browse', 'translate']]
  for (const [from, to] of paths) {
    const path = passage('browse')
    const beat = crossing(sceneOf(from), sceneOf(to))
    for (let i = 12; i <= 25; i++) {
      pose(0, path.frame(i / 30, to === 'browse', beat))
      const local = tablet.matrixWorld.clone().invert()
      for (const key of parts) vertices(key, v => {
        const { x, y, z } = v.applyMatrix4(local)
        // 平板的外框为 1.245 × .98，检查内部，排除贴着边框的指腹。
        if (Math.abs(x) < .61 && Math.abs(y) < .46 && Math.abs(z) < .032) {
          assert.fail(from + ' → ' + to + ' ' + key + ' 穿过平板，第 ' + i + ' 帧')
        }
      })
    }
  }
})

test('从睡觉去翻译，先醒来放开鲸鱼、收垫子，再展开桌子拿笔，书写从第一行开始', () => {
  const show = player('sleep')
  show.request({ activity: 'translate', manual: true })
  advance(show, .8)
  assert.ok(show.frame().close < .4 && !part('翻译').visible)
  const whale = point('小鲸鱼抱枕')
  advance(show, 1.57)
  assert.ok(point('小鲸鱼抱枕').distanceTo(whale) > .7)
  assert.ok(part('软垫').scale.x < 1)
  assert.ok(part('星潮水面').visible)
  const pad = part('绗缝布面')
  assert.ok(pad.morphTargetInfluences[0] > .3)
  assert.equal(pad.getObjectByName('绒毛').morphTargetInfluences, pad.morphTargetInfluences)
  advance(show, 1.6)
  const desk = part('翻译')
  assert.ok(!part('睡觉').visible && desk.visible && desk.scale.x < 1)
  const height = desk.position.y
  advance(show, .81)
  assert.ok(desk.position.y > height && desk.scale.x === 1)
  const atRest = part('铅笔').position.x
  advance(show, .56)
  assert.ok(part('铅笔').position.x > atRest)
  assert.deepEqual(show.frame().script.ink, [0, 0, 0])
  advance(show, 2)
  assert.ok(!show.moving && show.frame().script.ink[0] > 0)
  assert.ok(!part('星潮水面').visible)
})

test('触发翻译时即使正在揉眼、掩嘴或伸懒腰也不会突然翻腕', () => {
  for (const [action, time] of [['wake', 2.2], ['wake', 4.5], ['drowse', 3.36], ['browse', 1.2]]) {
    const show = player(action)
    advance(show, time)
    const hands = ['HandL', 'HandR']
    const last = hands.map(angle)
    show.request({ activity: 'translate' })
    for (let i = 0; i < 180; i++) {
      advance(show, 1 / 30)
      for (const [j, name] of hands.entries()) {
        const next = angle(name)
        assert.ok(next.angleTo(last[j]) < Math.PI / 6, action + ' ' + name + ' 第 ' + i + ' 帧')
        last[j] = next
      }
    }
    assert.ok(!show.moving && show.frame().script)
  }
})

test('收笔后任务改变，沿原路回来接上同一行。入场中改去看视频只接最新活动', () => {
  const show = player('translate')
  advance(show, 5)
  const ink = show.frame().script.ink
  show.request({ activity: 'sleep' })
  advance(show, 1.24)
  assert.ok(show.moving)
  assert.deepEqual(show.frame().script.ink, ink)
  const before = point('HandR')
  show.request({ activity: 'translate' })
  draw(show)
  assert.ok(point('HandR').distanceTo(before) < .0001)
  advance(show, 1.24)
  assert.ok(Math.abs(ink[1] - show.frame().script.ink[1]) < .0001)
  show.request({ activity: 'sleep' })
  advance(show, 3.39)
  assert.ok(part('软垫').visible)
  show.request({ activity: 'browse' })
  advance(show, .43)
  show.request({ activity: 'subtitles' })
  advance(show, 4)
  assert.equal(show.activity, 'subtitles')
  assert.ok(!show.moving && part('Tablet').visible)
  assert.equal(show.frame().focus, 1)
  assert.equal(show.frame().reach, 0)
})

test('醒来时更新平板活动、换场时轻触，均不打断接道具的动作', () => {
  const show = player('sleep')
  advance(show, 2)
  show.request({ activity: 'browse', cue: 'wake' })
  advance(show, 4.4)
  show.request({ activity: 'subtitles' })
  assert.ok(show.frame().bed.stretch > .9)
  advance(show, 5.5)
  const before = show.frame()
  show.touch()
  advance(show, .18)
  assert.ok(show.frame().flick > before.flick + .5)
  assert.ok(show.frame().travel.release > before.travel.release)
  advance(show, 5)
  assert.equal(show.activity, 'subtitles')
  assert.ok(!show.moving && part('Tablet').visible)
})

test('翻译时收到入睡通知，先把铅笔放回桌上，再移开桌子，不会写出新的笔画', () => {
  const show = player('translate')
  advance(show, 3.3)
  const initial = part('铅笔').position.clone()
  const desk = point('翻译'), ink = show.frame().script.ink
  show.request({ activity: 'sleep' })
  advance(show, .29)
  assert.ok(part('铅笔').position.y > initial.y)
  advance(show, .43)
  const socket = part('铅笔').position.clone()
  assert.ok(socket.x < initial.x - .4 && socket.y < initial.y)
  assert.ok(point('翻译').distanceTo(desk) < .001)
  advance(show, .65)
  assert.ok(point('翻译').z > desk.z + .5)
  assert.deepEqual(show.frame().script.ink, ink)
  assert.ok(part('铅笔').position.distanceTo(socket) < .001)
  advance(show, 5)
  assert.ok(!show.moving && show.frame().close === 1)
  assert.ok(part('睡觉').visible && !part('翻译').visible)
})

test('已经播完的犯困或睡醒在退场中再次手动选择，折返回来后能从头重播', () => {
  for (const action of ['drowse', 'wake']) {
    const show = player(action)
    advance(show, 12)
    assert.ok(!show.frame().bed?.hand)
    show.request({ activity: 'translate', manual: true })
    advance(show, 1)
    show.request({ activity: action, manual: true })
    advance(show, 3.3)
    assert.ok(!show.moving && show.frame().bed?.hand > .9, action)
  }
})

test('推桌和迎桌时两手留在原稿和译稿上方，递稿后同样先收手', () => {
  const pages = [part('原稿').children[0], part('译稿')]
  for (const page of pages) page.geometry.computeBoundingBox()
  for (const [key, start, arriving] of [['deliver', 4, false], ['translate', 0, true]]) {
    const route = passage(key, motion(start, -Infinity, key))
    for (let i = 49; i < 79; i++) {
      pose(start, route.frame(i / 60, arriving, 'boat'))
      const check = pages.map(page => ({ inv: page.matrixWorld.clone().invert(), box: page.geometry.boundingBox }))
      const local = new Vector3()
      for (const name of ['30__右臂和手', '31__左臂和手']) vertices(name, v => {
        for (const { inv, box } of check) {
          const { x, y, z } = local.copy(v).applyMatrix4(inv)
          if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue
          assert.ok(y >= box.max.y, key + ' ' + name + ' 在第 ' + i + ' 帧低于纸面')
        }
      })
    }
  }
})

test('桌子经过膝盖之前，松开原稿的左手从纸堆上方绕开', () => {
  const route = passage('translate')
  const stack = part('待翻译的稿纸')
  const boxes = []
  stack.traverse(obj => {
    if (!obj.isMesh) return
    obj.geometry.computeBoundingBox()
    boxes.push(obj)
  })
  assert.ok(boxes.length > 0)
  const q = new Vector3()
  for (let i = 15; i <= 42; i++) {
    pose(0, route.frame(i / 30, false))
    const bounds = boxes.map(obj => ({ inv: obj.matrixWorld.clone().invert(), box: obj.geometry.boundingBox }))
    vertices('31__左臂和手', v => {
      for (const { inv, box } of bounds) {
        if (box.containsPoint(q.copy(v).applyMatrix4(inv))) assert.fail('左手在第 ' + i + ' 帧穿过稿纸')
      }
    })
  }
})
