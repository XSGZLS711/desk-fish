/**
 * 用本地站姿模型和手动推进的时钟检查 01、17、18。直接量手掌、指尖与鬓角，
 * 点按、切换都由播放器接收，不开桌面窗口，不连接桥或读取实际作息。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { OrthographicCamera, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { player } from '../desktop3d/player.mjs'
import { motion } from '../desktop3d/motion.mjs'
import { seated } from '../desktop3d/pose.mjs'

const bytes = readFileSync(new URL('../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url))
const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
const pose = seated(model)
const part = name => model.scene.getObjectByName(name)
const point = name => part(name).getWorldPosition(new Vector3())
const angle = name => part(name).getWorldQuaternion(new Quaternion()).normalize()
const rightPalm = () => new Vector3(-1, 0, 0).applyQuaternion(angle('HandR'))
function draw(activity, time, touched = -Infinity) {
  const state = motion(time, touched, activity)
  pose(time, state)
  return state
}
function vertices(name, visit) {
  const mesh = part(name), v = new Vector3()
  mesh.skeleton.update()
  for (let i = 0; i < mesh.geometry.attributes.position.count; ++i) {
    visit(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld))
  }
}

test('01 双手朝下放在膝边，先移眼再转头，落下的左手轻点两下', () => {
  const start = draw('idle', 0)
  const wrist = point('HandL')
  assert.ok(rightPalm().y < -.6 && wrist.y < -.5)
  const glance = draw('idle', 1.13)
  assert.ok(glance.gaze < -3 && Math.abs(glance.tiltY - start.tiltY) < .01)
  assert.ok(draw('idle', 3).tiltY < start.tiltY - .2)
  draw('idle', 9.37)
  const first = point('HandL').y
  draw('idle', 9.65)
  assert.ok(first - point('HandL').y > .1)
  draw('idle', 9.91)
  assert.ok(point('HandL').y > wrist.y + .06 && point('HandL').y < first)
})

test('17 食指贴近面颊，右掌稍后朝上邀请，收手后还会再次等待', () => {
  draw('confirm', 1.5)
  assert.ok(rightPalm().y < -.6)
  const chin = point('Head')
  const cheek = []
  vertices('09__脸和颈部', v => {
    if (v.x > chin.x && v.y < chin.y + .25 && v.z > chin.z + .25) cheek.push(v.clone())
  })
  let nearest = Infinity
  vertices('35__左指末节', v => {
    for (const c of cheek) nearest = Math.min(nearest, v.distanceToSquared(c))
  })
  assert.ok(nearest < .06 ** 2)
  for (const t of [3, 12.6]) {
    draw('confirm', t)
    const palm = point('HandR')
    assert.ok(rightPalm().y > .9 && palm.z > 1.5)
    draw('confirm', t + .8)
    assert.ok(point('HandR').y > palm.y + .07)
    draw('confirm', t + 3.5)
    assert.ok(rightPalm().y < -.6 && point('HandL').y > point('HandR').y + .4)
  }
})

test('18 先蓄力再挥双手，收在胸前微笑，停留不重复欢呼，手动重播才重新举手', () => {
  const show = player('celebrate')
  const advance = t => { show.advance(t); pose(show.clock, show.frame()) }
  advance(.51)
  const low = point('Head').y
  advance(.55)
  assert.ok(point('Head').y - low > .15)
  advance(.3)
  const lifted = point('HandL')
  assert.ok(lifted.y > .65 && point('HandR').y > .65)
  assert.ok(show.frame().close > .95 && show.frame().smile > .9)
  advance(.45)
  assert.ok(lifted.distanceTo(point('HandL')) > .05)
  for (const t of [2, 6, 21]) {
    advance(t)
    assert.ok(point('HandR').y < -.5 && point('HandL').y > -.38)
    assert.ok(show.frame().smile > .65 && show.frame().hop === 0)
  }
  show.request({ activity: 'celebrate', manual: true })
  advance(1.5)
  assert.ok(point('HandL').y > .6 && point('HandR').y > .6)
})

test('三段空手动作都不会定时打招呼，点按后只回应一次，回到当下动作', () => {
  for (const activity of ['idle', 'confirm', 'celebrate']) {
    const show = player(activity)
    show.advance(5.9)
    assert.equal(show.frame().look, 0)
    show.touch()
    show.advance(.57)
    assert.ok(show.frame().look > .9)
    show.touch()
    show.advance(.46)
    assert.ok(show.frame().delight > .9)
    show.advance(1.32)
    const state = show.frame()
    assert.equal(state.look, 0)
    assert.equal(state.quiet, 1)
    assert.ok(!state.bed && !state.script)
    pose(show.clock, state)
    assert.ok(!part('Tablet').visible && !part('翻译').visible && !part('睡觉').visible)
  }
})

test('托腮、举手、挥手时随时切换，掌心不会突然翻面，手指不会跳到新位置', () => {
  for (const [from, t, to] of [
    ['idle', 9.38, 'confirm'], ['confirm', 3.7, 'celebrate'], ['celebrate', 1.52, 'idle'],
    ['celebrate', 2.32, 'confirm'], ['confirm', 2.81, 'idle'], ['idle', 2.25, 'celebrate'],
    ['confirm', 1.34, 'browse'], ['celebrate', 1.37, 'browse'],
  ]) {
    const show = player(from)
    show.advance(t)
    pose(show.clock, show.frame())
    const hands = ['L', 'R'].map(side => ({ side, q: angle('Hand' + side), v: point('Middle02' + side) }))
    show.request({ activity: to, manual: true })
    for (let i = 0; i <= 36; i++) {
      if (i) show.advance(1 / 30)
      pose(show.clock, show.frame())
      for (const h of hands) {
        const q = angle('Hand' + h.side), v = point('Middle02' + h.side)
        assert.ok(q.angleTo(h.q) < Math.PI / 6, from + ' → ' + to + ' 翻腕，帧 ' + i)
        assert.ok(v.distanceTo(h.v) < (i ? .33 : .0001), from + ' → ' + to + ' 跳手，帧 ' + i)
        h.q = q
        h.v = v
      }
    }
  }
})

test('18 欢呼和点按叠加时，头顶呆毛不越界，双手从鬓发外侧经过', () => {
  const camera = new OrthographicCamera(-3, 3, 3.6, -3.6, .1, 50)
  camera.position.set(6.9, 2.2, 19)
  camera.lookAt(new Vector3(0, -.014, 0))
  camera.updateMatrixWorld(true)
  const cell = v => Math.floor(v.x * 50) * 65536 + Math.floor(v.y * 50) * 256 + Math.floor(v.z * 50)
  for (const tap of [-Infinity, .62]) {
    for (const t of [.95, 1.02, 1.2, 1.51, 1.8, 2.14]) {
      draw('celebrate', t, tap)
      vertices('15__头顶卷发', v => assert.ok(v.project(camera).y < 1, '呆毛越界，秒数 ' + t))
      const bangs = new Set()
      for (const id of ['07__右鬓角', '03__中分与左鬓角']) vertices(id, v => bangs.add(cell(v)))
      for (const id of ['30__右臂和手', '31__左臂和手', '35__左指末节', '38__右指末节']) {
        vertices(id, v => assert.ok(!bangs.has(cell(v)), id + ' 碰到鬓发，秒数 ' + t))
      }
    }
  }
})
