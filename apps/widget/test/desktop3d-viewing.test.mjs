/**
 * 用站姿模型检查划屏、捧近、分享和中途收回。固定秒数代替桌面时钟，
 * 直接读取同一块平板与手指的位置，不开窗口、不连接视频服务。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { Quaternion, Raycaster, Vector3 } from '../spike3d/vendor/three.module.js'
import { motion } from '../desktop3d/motion.mjs'
import { seated } from '../desktop3d/pose.mjs'
import { player } from '../desktop3d/player.mjs'

const bytes = readFileSync(new URL('../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url))
const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
const pose = seated(model)
const part = name => model.scene.getObjectByName(name)
const angle = name => part(name).getWorldQuaternion(new Quaternion()).normalize()
const tablet = part('Tablet'), sail = part('纸船_·_主帆'), dot = part('当前时刻')
const facing = () => new Vector3(0, 0, -1).applyQuaternion(angle('Tablet')).dot(new Vector3(.34, .11, .94))
function draw(activity, t) {
  const p = motion(t, -Infinity, activity)
  pose(t, p)
  return p
}

test('平板搁下或捧起时，白围裙始终盖住膝前的深色裙褶', () => {
  const skirt = part('02__百褶裙'), apron = part('06__围裙与白腰带')
  const ray = new Raycaster()
  for (const key of ['browse', 'subtitles', 'share']) {
    draw(key, 2.5)
    for (const layer of [skirt, apron]) {
      layer.skeleton.update()
      layer.computeBoundingSphere()
    }
    // 从上往下，检查原本穿出白围裙的区域。平板和手不会挡住这两层衣料的测量。
    for (const x of [-.43, -.28, -.12, .03, .29, .43]) {
      ray.set(model.scene.localToWorld(new Vector3(x, 2, 1.18)), new Vector3(0, -1, 0))
      const top = layer => ray.intersectObject(layer, false)[0]?.distance
      assert.ok(top(apron) < top(skirt), key + ' ' + x)
    }
  }
})

test('刷到视频后停手捧近，读字幕时逐行扫视，点她时先看人', () => {
  const browsing = draw('browse', 1.2)
  const height = tablet.position.y
  assert.ok(browsing.reach > .9)
  for (const activity of ['view', 'subtitles']) {
    const p = draw(activity, 1.2)
    assert.equal(p.reach, 0)
    assert.equal(p.kick, 0)
    assert.ok(tablet.position.y > height + .15 && facing() < -.85)
    const tapped = motion(2.18, 1.4, activity)
    assert.ok(tapped.look > .9 && tapped.down < .1 && tapped.cradle < p.cradle * .5)
  }
  assert.ok(draw('subtitles', 1.66).gaze < -5)
  assert.ok(draw('subtitles', 2.18).gaze > 5)
  assert.ok(Math.abs(draw('view', 2.18).gaze) < 1)
})

test('分享先看人再亮出正向屏幕，纸船和进度一起前进，收回后安静停住', () => {
  assert.ok(draw('share', .8).look > .95 && facing() < -.8)
  assert.equal(draw('share', 1.9).close, 0)
  draw('share', 2.18)
  const x = sail.position.x, progress = dot.position.x
  assert.ok(facing() > .9 && new Vector3(0, 1, 0).applyQuaternion(angle(sail.name)).y > .9)
  assert.ok(draw('share', 2.7).delight > .9)
  draw('share', 3.21)
  assert.ok(facing() > .9 && sail.position.x > x && dot.position.x > progress)
  for (const t of [4.7, 6.1, 9.1, 22.6, 34.9]) {
    const p = draw('share', t)
    assert.ok(facing() < -.8 && p.look === 0 && p.reach === 0)
    assert.equal(sail.position.x, 0)
    assert.equal(dot.position.x, 0)
  }
})

// 距离按机身外框量。划屏还要分辨哪根手指靠近朝里的一面。
function gap(name, inspect) {
  const mesh = part(name)
  mesh.skeleton.update()
  const local = tablet.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
  const v = new Vector3()
  let nearest = Infinity
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    const { x, y, z } = mesh.getVertexPosition(i, v).applyMatrix4(local)
    nearest = Math.min(nearest, Math.max(Math.abs(x) - .623, Math.abs(y) - .487, Math.abs(z) - .046))
    if (inspect && Math.abs(x) < .601 && Math.abs(y) < .466 && z < 0) inspect(mesh, i, v)
  }
  return nearest
}

// 以屏幕局部坐标量食指指腹、其余部位到屏面的距离，以及整手离外壳的间隙。
function screenContact() {
  let tip, other = Infinity
  function inspect(mesh, j, v) {
    const { skinWeight, skinIndex } = mesh.geometry.attributes
    let k = 0
    for (let a = 1; a < 4; a++) if (skinWeight.getComponent(j, a) > skinWeight.getComponent(j, k)) k = a
    if (mesh.skeleton.bones[skinIndex.getComponent(j, k)].name === 'Index02L') {
      if (!tip || v.z > tip.z) tip = v.clone()
    } else other = Math.min(other, -v.z)
  }
  const left = Math.min(gap('31__左臂和手', inspect), gap('35__左指末节', inspect))
  return { tip, other, left }
}

test('上滑时只有左手食指末节贴屏，手肘留在肩下，另一手始终托住平板', () => {
  const point = name => part(name).getWorldPosition(new Vector3())
  const contacts = []
  let atRest, lifted = false
  for (let i = 14; i <= 65; i++) {
    const p = draw('browse', i / 30)
    const wrist = tablet.worldToLocal(point('HandL'))
    atRest ??= wrist
    assert.ok(wrist.x < atRest.x + .2 && point('ForearmL').y < point('UpperArmL').y - .2, '左臂外张 ' + i)
    const right = Math.min(gap('30__右臂和手'), gap('38__右指末节'))
    assert.ok(right >= 0 && right < .018, '右手托框 ' + i)
    assert.ok(gap('06__围裙与白腰带') >= 0, '平板下沿压进围裙 ' + i)
    const { tip, other, left } = screenContact()
    assert.ok(left >= 0, '绕过边框或离屏时穿入平板 ' + i)
    if (p.reach === 1) {
      // 屏幕底色位于 -.046，夕照和海面图层向外延伸到约 -.050。
      assert.ok(tip && tip.z <= -.0495 && tip.z > -.058 && other > .085, '食指独自贴屏 ' + i)
      assert.ok(!contacts.length || tip.y >= contacts.at(-1).tip.y - .01, '上滑时指尖回跳 ' + i)
      contacts.push({ tip, wrist })
    } else if (contacts.length && left > .035) lifted = true
    if (i === 65) assert.ok(left < .015 && wrist.distanceTo(atRest) < .01, '离屏后回握')
  }
  assert.ok(contacts.length >= 10 && lifted)
  const start = contacts[0], end = contacts.at(-1)
  assert.ok(end.tip.y - start.tip.y > .2 && end.wrist.y - start.wrist.y < .14)
})

test('评论区短划一小段。写草稿和评论分开点键，每次换键前食指离屏，右手不断开', () => {
  for (const [activity, count] of [['comments', 1], ['draft', 3], ['comment', 5]]) {
    const strokes = []
    let active = false
    for (let i = 0; i < 145; i++) {
      const p = draw(activity, i / 30)
      if (!p.reach) continue
      const hold = Math.min(gap('30__右臂和手'), gap('38__右指末节'))
      assert.ok(hold >= 0 && hold < .018, '右手没有托住边框')
      const { tip, other, left } = screenContact()
      // 松开和重新握框时拇指贴近侧框，食指落下时其余指节必须让开。
      assert.ok(other > .05, '其它指节碰到屏幕')
      assert.ok(left >= 0 && (!tip || tip.z <= -.049), activity + ' 穿入平板，第 ' + i + ' 帧')
      if (tip && tip.z > -.057) {
        assert.ok(other > .085, '只有食指可以点键')
        if (!active) strokes.push([])
        active = true
        strokes.at(-1).push(tip)
      } else if (!tip || tip.z < -.085) active = false
    }
    assert.equal(strokes.length, count, activity)
    if (activity === 'comments') {
      const line = strokes[0], dy = line.at(-1).y - line[0].y
      assert.ok(dy > .1 && dy < .19)
    } else {
      const x = strokes.map(keys => keys[0].x)
      assert.ok(Math.max(...x) - Math.min(...x) > .085)
      assert.ok(strokes.every(keys => keys.every(tip => tip.distanceTo(keys[0]) < .022)))
    }
  }
})

test('划到屏幕和翻转平板时，双手靠住原边框或屏面，指尖不穿入机身', () => {
  for (const [activity, times] of [['browse', [.96, 1.5]], ['subtitles', [1.22]],
    ['share', [1.12, 1.32, 1.37, 1.48, 1.6, 1.73, 2.2, 3.68, 3.97, 4.1, 4.48]]]) {
    for (const t of times) {
      draw(activity, t)
      assert.ok(gap('06__围裙与白腰带') > -.008)
      for (const side of [['30__右臂和手', '38__右指末节'], ['31__左臂和手', '35__左指末节']]) {
        const distance = Math.min(...side.map(name => gap(name)))
        assert.ok(distance > -.012 && distance < .03, activity + ' ' + t + ' ' + side[0] + ' 间距 ' + distance)
      }
    }
  }
})

test('递屏等回应时，点头和自然收回两条路线都保持握持，平板正面朝外且手腕不翻折', () => {
  for (const tap of [300, Infinity]) {
    const show = player('sharing')
    let last, lastProgress = 0, visible = 0
    for (let frame = 1; frame < 15 * 30; frame++) {
      show.advance(1 / 30)
      if (frame === tap) show.touch()
      const p = show.frame()
      if (!p.present) continue
      pose(show.clock, p)
      const current = ['HandL', 'HandR', 'ForearmL', 'ForearmR'].map(angle)
      if (last) current.forEach((q, j) => assert.ok(q.angleTo(last[j]) < .19, '腕肘跳变 ' + frame))
      last = current
      if (p.present > .99) {
        visible++
        assert.ok(facing() > .9 && dot.position.x >= lastProgress)
        lastProgress = dot.position.x
      }
      for (const side of [['30__右臂和手', '38__右指末节'], ['31__左臂和手', '35__左指末节']]) {
        const d = Math.min(...side.map(name => gap(name)))
        assert.ok(d > -.012 && d < .03, side[0] + ' 第 ' + frame + ' 帧距平板 ' + d)
      }
    }
    assert.ok(visible > (tap === Infinity ? 120 : 90))
  }
})

test('从划屏转入读字幕和分享，展示中改回浏览或直接去翻译，平板和手腕都沿原姿势收回', () => {
  for (const to of ['browse', 'translate']) {
    const show = player('browse')
    const advance = dt => {
      show.advance(dt)
      pose(show.clock, show.frame())
    }
    advance(1.16)
    show.request({ activity: 'subtitles', manual: true })
    advance(1.4)
    assert.ok(show.frame().cradle > .8 && !show.moving)
    show.request({ activity: 'share', manual: true })
    advance(2.3)
    assert.ok(facing() > .9)
    const progress = dot.position.x
    show.request({ activity: to, manual: true })
    for (let i = 0; i < 16; i++) {
      const names = ['Tablet', 'HandL', 'HandR']
      const before = names.map(angle)
      advance(1 / 30)
      names.forEach((name, j) => assert.ok(angle(name).angleTo(before[j]) < .4, to + ' ' + name))
      if (facing() > 0) assert.ok(Math.abs(dot.position.x - progress) < 1e-6)
    }
    assert.ok(facing() < -.7 && dot.position.x === 0)
    assert.equal(show.moving, to === 'translate')
  }
})
