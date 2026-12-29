/**
 * 对本地站姿、手机、小电脑的实际网格取样。用固定步长代替桌面时钟，
 * 在各道具自己的坐标系量手指、屏盖与裙摆的间隙，不启动窗口、不读取消息。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { motion } from '../desktop3d/motion.mjs'
import { player } from '../desktop3d/player.mjs'
import { deskView } from '../desktop3d/view.mjs'
import { outline, touch } from '../hands/touch.mjs'
import { open, seated } from './models.mjs'

const [model, { scene: phone }, { scene: laptop }] = await Promise.all(
  ['standing/jiujiu-h35', 'props/phone', 'props/laptop'].map(open))
const pose = seated(model, { phone, laptop })
const part = name => model.scene.getObjectByName(name)
const point = name => part(name).getWorldPosition(new Vector3())
const lid = part('Lid')
const hands = [['31__左臂和手'], ['30__右臂和手']]
const lap = ['02__百褶裙', '05__下摆荷叶边', '06__围裙与白腰带', '10__左腿', '12__右腿']

function vertices(names, device, visit) {
  const inv = device.matrixWorld.clone().invert()
  const v = new Vector3()
  for (const name of names) {
    const mesh = part(name)
    mesh.skeleton.update()
    for (let i = 0; i < mesh.geometry.attributes.position.count; ++i) {
      visit(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv), name)
    }
  }
}

function step(show, frames) {
  for (let i = 0; i < frames; ++i) show.advance(1 / 30)
  pose(show.clock, show.frame())
}

test('连播 01:21 先松平板，掌心落在膝边，只留左手去接手机。开电脑前腕肘不甩动', () => {
  const show = player('showcase')
  const tablet = part('Tablet')
  const joints = ['HandR', 'HandL', 'ForearmR', 'ForearmL']
  const last = new Map()
  const angle = name => part(name).getWorldQuaternion(new Quaternion()).normalize()
  const palm = side => new Vector3(side === 'R' ? -1 : 1, 0, 0).applyQuaternion(angle('Hand' + side)).y
  for (let i = 0; i <= 98 * 30; i++) {
    if (i) show.advance(1 / 30)
    const t = i / 30
    if (t < 80.5 || (t > 87.9 && t < 94)) continue
    step(show, 0)
    for (const name of joints) {
      const pos = point(name), q = angle(name), before = last.get(name)
      if (before?.frame === i - 1) {
        assert.ok(pos.distanceTo(before.pos) < .12, name + ' 位移突跳 ' + t)
        assert.ok(q.angleTo(before.q) < Math.PI / 10, name + ' 突然反转 ' + t)
      }
      last.set(name, { frame: i, pos, q })
    }
    if (t < 88) assert.ok(point('FootR').x > point('FootL').x + .6, '仍然跷腿 ' + t)
    if (t >= 82.1 && t < 88) assert.ok(palm('R') < -.9 && point('HandR').y < -.59, '右手落稳 ' + t)
    if (t >= 82.1 && t <= 82.9) assert.ok(palm('L') < -.9, '左手已松开 ' + t)
    if (t >= 84.2 && t < 88) assert.ok(phone.visible && palm('L') > 0 && !tablet.visible)
    if (tablet.visible && t >= 81.2 && t <= 81.8) {
      vertices(hands.flat(), tablet, ({ x, y, z }, name) => {
        if (Math.abs(x) < .621 && Math.abs(y) < .486) {
          assert.ok(z < -.043 || z > .04, name + ' 穿入平板边框 ' + t)
        }
      })
    }
  }
})

test('来信先动鳍耳，举到眼前再读。回信两个拇指分别点到屏幕，其他手指留在机背', () => {
  const buzz = motion(.27, -Infinity, 'message')
  const read = motion(1.88, -Infinity, 'message')
  assert.ok(buzz.flick > .6 && buzz.lift < .1 && read.lift > .9)
  assert.equal(read.compose, 0)
  for (const [side, meshes] of [['L', hands[0]], ['R', hands[1]]]) {
    const frames = Array.from({ length: 35 }, (_, i) => motion(.82 + i / 30, -Infinity, 'reply'))
    const key = 'tap' + side
    const sorted = frames.sort((a, b) => a[key] - b[key])
    const distances = [sorted[0], sorted.at(-1)].map(p => {
      pose(1, p)
      let touch = -Infinity, rest = Infinity
      vertices(meshes, phone, ({ x, y, z }) => {
        if (Math.abs(x) > .304 || Math.abs(y) > .54) return
        if (z < 0) touch = Math.max(touch, z)
        else rest = Math.min(rest, z)
      })
      assert.ok(rest > .044 && rest < .075, '手指应搭在机背 ' + side)
      return -touch
    })
    assert.ok(distances[0] - distances[1] > .024, '拇指要抬起 ' + side)
    assert.ok(distances[1] >= .045 && distances[1] < .055, '拇指贴近屏幕 ' + side)
  }
})

test('看手机时拇指整根搭在机身侧边外面，不会被手机挡掉一截', () => {
  const [[left]] = hands, thumb = outline(part(left), /^Thumb0[23]/)
  for (const t of [1.2, 1.88, 2.5, 3.2]) {
    pose(1, motion(t, -Infinity, 'message'))
    const inverse = phone.matrixWorld.clone().invert()
    let covered = 0, away = Infinity
    touch(part(left), thumb, v => {
      const { x, y } = v.applyMatrix4(inverse)
      if (Math.abs(y) < .54 && Math.abs(x) < .3) covered++
      away = Math.min(away, Math.abs(x) - .304)
    })
    assert.equal(covered, 0, '拇指有一截在机身前后 ' + t)
    assert.ok(away < .02, '拇指要挨着侧边 ' + t)
  }
})

test('左右手落在键区，打完字才去触控板。膝盖与围裙不从底座穿出', () => {
  for (const t of [.5, 1.5, 2.75, 4.7, 6.47]) {
    const p = motion(t, -Infinity, 'research')
    pose(t, p)
    assert.ok(laptop.visible && !phone.visible && !part('Tablet').visible)
    let left = Infinity, right = Infinity, trackpad = Infinity
    vertices(hands.flat(), laptop, ({ x, y, z }) => {
      if (Math.abs(x) < .75 && z > -.81 && z < -.18) {
        if (x > 0) left = Math.min(left, y)
        else right = Math.min(right, y)
      }
      if (x > -.21 && x < .28 && z > -1.11 && z < -.89) trackpad = Math.min(trackpad, y)
    })
    assert.ok(Math.min(left, right, trackpad) > -.012)
    if (t === 1.5) assert.ok(Math.max(left, right) < .018 && trackpad > .05)
    if (t === 2.75) assert.ok(trackpad < .026 && Math.min(left, right) > .045)
    vertices(lap, laptop, ({ x, y, z }, name) => {
      if (Math.abs(x) < .92 && z > -1.18 && z < 0) assert.ok(y <= -.118, name + ' 露出底座')
    })
  }
})

test('滑动触控板时中途改成回复，先提指再让开屏盖，右肘不突然翻转', () => {
  for (const start of [2.75, 9.42]) {
    const show = player('research')
    show.advance(start)
    assert.ok(show.frame().doubleTap > .95)
    step(show, 0)
    show.request({ activity: 'reply', manual: true })
    let elbow = point('ForearmR')
    for (let i = 0; i < 18; ++i) {
      step(show, 1)
      const next = point('ForearmR')
      assert.ok(elbow.distanceTo(next) < .34, '右肘跳动，第 ' + i + ' 帧')
      elbow = next
      if (i === 5) {
        let distance = Infinity
        vertices(hands[1], laptop, ({ x, y, z }) => {
          if (Math.abs(x) < .84 && z > -1.11 && z < -.14) distance = Math.min(y, distance)
        })
        assert.ok(distance > .04, '合盖前右手需先抬离键盘')
      }
    }
    assert.ok(lid.rotation.x < -1.5)
  }
})

test('手机从掌侧交接，合盖前两手让开，电脑和手机只在收妥后交替出现', () => {
  const show = player('message')
  step(show, 22)
  const elbow = () => point('ForearmR')
  for (const [activity, samples] of [
    ['reply', [4, 14, 16, 17, 18, 21, 44]],
    ['research', [8, 9, 14, 16, 17, 18, 32, 52, 77, 78, 95, 96, 97, 100, 106, 110, 154]],
    ['message', [3, 5, 7, 9, 11, 12, 13, 14, 16, 23, 30, 31, 32, 34, 47, 62, 88, 91, 92, 93, 94, 96, 100, 110]],
  ]) {
    show.request({ activity, manual: true })
    let before = elbow()
    for (let frame = 1; frame <= samples.at(-1); ++frame) {
      step(show, 1)
      const after = elbow()
      assert.ok(after.distanceTo(before) < .34, '肘部突然翻转 ' + activity + frame)
      before = after
      assert.ok(!(phone.visible && laptop.visible))
      if (!samples.includes(frame)) continue
      if (phone.visible) {
        vertices([...hands.flat(), ...lap], phone, ({ x, y, z }, name) => {
          if (Math.abs(x) < .304 && Math.abs(y) < .538) assert.ok(Math.abs(z) >= .045, name + frame)
        })
      }
      if (laptop.visible) {
        // 屏盖相对转轴略向后仰，检查面板主体，避开圆角和外侧贴花。
        vertices(hands.flat(), lid, ({ x, y, z }, name) => {
          if (Math.abs(x) < .93 && y > .13 && y < 1.03) assert.ok(Math.abs(z - y * .16 - .047) > .065, name + frame)
        })
        if (show.frame().travel?.slide > 0) assert.ok(lid.rotation.x < -1.5)
      }
    }
    assert.equal(show.activity, activity)
    assert.equal(show.moving, false)
  }
})

test('坐到桌前、抱着小电脑、捧着平板、窝在软垫里，鞋尖、桌脚、垫子和呆毛都整个在窗口里', () => {
  // 镜头从高处往下看，伸在前头的东西落得低，最容易出底边。
  const camera = deskView(), v = new Vector3(), pictures = part('漫画符号')
  const drawn = mesh => {
    for (let o = mesh; o; o = o.parent) if (!o.visible || o === pictures) return false
    return true
  }
  for (const [activity, moments] of Object.entries({
    translate: [1.3, 8], draw: [1.3, 10], research: [2, 5], browse: [6], message: [3], drowse: [3], sleep: [6], wake: [4, 8],
  })) {
    const show = player(activity, { random: () => .5 })
    let clock = 0
    for (const t of moments) {
      step(show, Math.round(30 * (t - clock)))
      clock = t
      model.scene.updateMatrixWorld(true)
      model.scene.traverse(mesh => {
        if (!mesh.isMesh || !drawn(mesh)) return
        const { count } = mesh.geometry.attributes.position
        for (let i = 0; i < count; i += Math.ceil(count / 900)) {
          const { x, y } = mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).project(camera)
          assert.ok(Math.max(Math.abs(x), Math.abs(y)) < 1, `${activity} ${t} 秒 ${mesh.name || mesh.parent.name} 出画 ${x.toFixed(2)} ${y.toFixed(2)}`)
        }
      })
    }
  }
})
