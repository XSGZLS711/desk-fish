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
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { motion } from '../desktop3d/motion.mjs'
import { passage } from '../desktop3d/passage.mjs'
import { seated } from '../desktop3d/pose.mjs'
import { sceneOf, smallActions } from '../desktop3d/routine.mjs'
import { crossing } from '../desktop3d/surf.mjs'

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

// 小动作做到第 t 秒。
function small(name, t) {
  const state = idleMotion(20 + t, -Infinity, { act: { name, t }, since: t, seed: 3 })
  pose(20 + t, state)
  return state
}
const camera = new OrthographicCamera(-3.237, 3.237, 3.6, -3.6, .1, 50)
camera.position.set(6.9, 2.2, 19)
camera.lookAt(new Vector3(0, -.014, 0))
camera.updateMatrixWorld(true)
// 逐帧跟住两只手。手掌转得太快、指尖一下挪太远，或者正动着突然停住，都算不自然。
function follow(label) {
  let last
  return () => {
    const now = ['L', 'R'].map((side, i) => {
      const q = angle('Hand' + side), v = point('Middle02' + side), h = last?.[i]
      if (!h) return { q, v }
      const turn = h.q.angleTo(q), far = h.v.distanceTo(v)
      assert.ok(turn < Math.PI / 7, label() + ' 翻腕 ' + turn)
      assert.ok(far < .28, label() + ' 跳手 ' + far)
      assert.ok(Math.abs(far - (h.far ?? far)) < .06, label() + ' 忽快忽慢 ' + h.far + ' ' + far)
      return { q, v, far }
    })
    last = now
  }
}

test('01 双手朝下搭在裙边，发呆时手脚不挪动，停住的几秒整副骨架一动不动', () => {
  const at = (t, clock = t) => pose(clock, idleMotion(t, -Infinity, { seed: 7 }))
  const bones = []
  model.scene.traverse(o => { if (o.isBone) bones.push(o) })
  at(2)
  assert.ok(rightPalm().y < -.6 && point('HandL').y < -.5)
  const hands = ['HandL', 'HandR'].map(point), feet = ['FootL', 'FootR'].map(point)
  let paused = 0
  for (let t = 2; t < 90; t += .5) {
    at(t)
    assert.ok(point('HandL').distanceTo(hands[0]) < .04 && point('HandR').distanceTo(hands[1]) < .04)
    assert.ok(point('FootL').distanceTo(feet[0]) < .01 && point('FootR').distanceTo(feet[1]) < .01)
    if (JSON.stringify(idleMotion(t, -Infinity, { seed: 7 })) !== JSON.stringify(idleMotion(t + 1, -Infinity, { seed: 7 }))) continue
    const before = bones.map(b => b.matrixWorld.clone())
    at(t + 1)
    bones.forEach((b, i) => assert.ok(b.matrixWorld.equals(before[i]), b.name))
    paused++
  }
  assert.ok(paused > 0)
})

test('七个小动作里双手连贯，不翻腕，也没有任何任务道具', () => {
  for (const name of smallActions) {
    let t = 0
    const step = follow(() => name + ' ' + t.toFixed(2))
    for (; t <= seconds(name); t += 1 / 30) {
      small(name, t)
      step()
      for (const prop of ['Tablet', '翻译', '睡觉']) assert.equal(part(prop).visible, false, name)
    }
  }
})

test('小动作各有各的样子：伸懒腰举过头，哈欠掩住嘴，屈膝礼低头提裙，张望时手搭额前', () => {
  const start = small('stretch', 0)
  const head = point('Head'), lap = point('HandL')
  small('stretch', 2.85)
  assert.ok(point('HandL').y > head.y + .3 && point('HandR').y > head.y + .3)
  const yawn = small('yawn', 3.2)
  const mouth = part('Head').localToWorld(new Vector3(0, .12, .8))
  assert.ok(yawn.bed.yawn > .9 && point('Middle02L').distanceTo(mouth) < .45)
  const bow = small('curtsy', 3.3)
  assert.ok(bow.tiltX > start.tiltX + .2 && point('Head').y < head.y - .05)
  assert.ok(bow.tugL > .9 && bow.tugR > .9 && point('HandL').x > lap.x + .2 && point('HandL').y < lap.y + .4)
  small('look', 2.1)
  assert.ok(point('Middle02R').y > part('Head').localToWorld(new Vector3(0, .3, 0)).y)
  // 眼睛先到，头再跟上。
  const glance = small('glance', .2)
  assert.ok(glance.gaze > 5 && Math.abs(glance.tiltY - start.tiltY) < .03)
  assert.ok(small('glance', 1.1).tiltY > start.tiltY + .3)
  const ear = small('ear', .4)
  assert.ok(ear.finL > .4 && Math.abs(ear.finR) < .1)
})

test('小动作的手、呆毛、发梢和泡泡都在画面里', () => {
  const outer = []
  model.scene.traverse(m => { if (m.isSkinnedMesh && /^(04|11|14|15|27|30|31|35|38)__/.test(m.name)) outer.push(m.name) })
  assert.ok(outer.length > 6)
  for (const [name, ...times] of [['stretch', 2.4, 2.9, 4.6], ['yawn', 3.2, 6.6], ['curtsy', 3.4], ['look', 2.1, 6.1], ['bubbles', 3.3, 5, 6.65]]) {
    for (const t of times) {
      small(name, t)
      for (const id of outer) vertices(id, v => {
        v.project(camera)
        assert.ok(Math.abs(v.x) < 1 && Math.abs(v.y) < 1, `${name} ${t} ${id} 出画`)
      })
      for (const bubble of part('泡泡').children) if (part('泡泡').visible && bubble.visible) {
        const v = bubble.getWorldPosition(new Vector3()).project(camera)
        assert.ok(Math.abs(v.x) < .94 && Math.abs(v.y) < .94, `${name} ${t} 泡泡出画`)
      }
    }
  }
})

test('小动作做到一半被点到或换任务，双手顺势放下，连着打断两次也不停在半空', () => {
  for (const name of smallActions) for (const share of [.3, .55]) for (const plan of [['tap'], ['confirm'], ['browse'], ['tap', 'browse'], ['browse', 'idle']]) {
    const show = player(name, { random: () => .5 })
    let i = 0
    const step = follow(() => `${name} ${share} ${plan.join('、')} 第 ${i} 帧`)
    const advance = frames => {
      for (let k = 0; k < frames; k++, i++) {
        show.advance(1 / 30)
        pose(show.clock, show.frame())
        step()
      }
    }
    while (!show.small) show.advance(1 / 30)
    show.advance(seconds(name) * share)
    advance(3)
    plan.forEach((next, k) => {
      if (next === 'tap') show.touch()
      else show.request({ activity: next, manual: true })
      advance(k < plan.length - 1 ? 11 : next === 'idle' ? 80 : 40)
    })
  }
})

test('小动作做到一半就换场，水面中点两边的骨架一致', () => {
  const beat = crossing('quiet', sceneOf('research'))
  const into = passage('research')
  const bones = []
  model.scene.traverse(o => { if (o.isBone) bones.push(o) })
  pose(8, into.frame(into.duration, true, beat))
  const arrived = bones.map(b => b.matrixWorld.clone())
  for (const name of smallActions) {
    const out = passage('idle', small(name, seconds(name) * .4))
    pose(3, out.frame(out.duration, false, beat))
    bones.forEach((b, i) => {
      const delta = arrived[i].elements.map((x, k) => Math.abs(x - b.matrixWorld.elements[k]))
      assert.ok(Math.max(...delta) < .0001, name + ' ' + b.name)
    })
  }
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
