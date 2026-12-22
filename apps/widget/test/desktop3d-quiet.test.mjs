/**
 * 用本地站姿模型和手动推进的时钟检查 01、17、18。直接量鞋底、手掌、指尖与鬓角，
 * 点按、切换都由播放器接收，不开桌面窗口，不连接桥或读取实际作息。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, OrthographicCamera, Quaternion, Triangle, Vector3 } from '../spike3d/vendor/three.module.js'
import { player } from '../desktop3d/player.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { motion } from '../desktop3d/motion.mjs'
import { passage } from '../desktop3d/passage.mjs'
import { seated } from '../desktop3d/pose.mjs'
import { sceneOf, smallActions } from '../desktop3d/routine.mjs'
import { crossing } from '../desktop3d/surf.mjs'
import { owners, tips, wrist } from './arms.mjs'
import { open } from './models.mjs'

const model = await open()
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
// list 是要看的顶点序号，不给就看整块网格。
function vertices(name, visit, list) {
  const mesh = part(name), v = new Vector3()
  mesh.skeleton.update()
  for (const i of list ?? Array(mesh.geometry.attributes.position.count).keys()) {
    visit(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld))
  }
}

// 鞋不变形，跟着脚踝走。先在站定时找出鞋底的前掌和后跟，之后只看这两点离站定时多高、挪了多远。
pose(0, idleMotion(0))
const soles = Object.fromEntries([['L', '29__左皮鞋'], ['R', '28__右皮鞋']].map(([side, name]) => {
  const all = []
  vertices(name, v => all.push(v.clone()))
  const floor = Math.min(...all.map(v => v.y)), flat = all.filter(v => v.y < floor + .02)
  const ends = [flat.reduce((a, b) => a.z > b.z ? a : b), flat.reduce((a, b) => a.z < b.z ? a : b)]
  return [side, { floor, ends: ends.map(v => ({ y: v.y, at: part('Foot' + side).worldToLocal(v.clone()) })) }]
}))
function sole(side) {
  const [toe, heel] = soles[side].ends.map(({ at }) => part('Foot' + side).localToWorld(at.clone()))
  const [front, back] = [toe.y - soles[side].ends[0].y, heel.y - soles[side].ends[1].y]
  return { toe, low: Math.min(front, back), flat: Math.abs(front) < .003 && Math.abs(back) < .003 }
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
      const q = angle('Hand' + side), v = point('Middle03' + side), h = last?.[i]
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

test('01 站着，两脚踩在同一块地面上，腿不交叠，双手叠在围裙前', () => {
  assert.ok(Math.abs(soles.L.floor - soles.R.floor) < .002)
  for (let t = 2; t < 60; t += 1.7) {
    pose(t, idleMotion(t, -Infinity, { seed: 7 }))
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      const hip = point('Thigh' + side), knee = point('Shin' + side), ankle = point('Foot' + side)
      assert.ok(sole(side).flat)
      // 坐着时大腿往前伸，膝盖弯成直角。站着时从胯到脚踝差不多是一条竖线。
      assert.ok(knee.clone().sub(hip).angleTo(ankle.clone().sub(knee)) < .6, '膝盖弯了')
      assert.ok(ankle.clone().sub(hip).angleTo(new Vector3(0, -1, 0)) < .12, '腿没有站直')
      assert.ok(sign * knee.x > .2 && sign * ankle.x > .2, '两腿叠在一起')
    }
    const left = point('Middle03L'), right = point('Middle03R'), chest = point('Spine')
    assert.ok(point('HandL').x > 0 && point('HandR').x < 0 && left.x < right.x, '双手没有交叠')
    assert.ok(point('HandL').y < chest.y && point('HandL').z > chest.z + .5 && rightPalm().z < -.6)
  }
})

test('01 发呆时脚不挪动，手跟着身体，隔一阵换一次重心，停住的几秒整副骨架一动不动', () => {
  const at = (t, clock = t) => pose(clock, idleMotion(t, -Infinity, { seed: 7 }))
  const bones = []
  model.scene.traverse(o => { if (o.isBone) bones.push(o) })
  at(2)
  // 手搁在围裙上，围裙跟着胯走。
  const held = () => ['HandL', 'HandR'].map(name => part('Hips').worldToLocal(point(name)))
  const hands = held(), feet = ['FootL', 'FootR'].map(point), weight = []
  let paused = 0
  for (let t = 2; t < 90; t += .5) {
    at(t)
    held().forEach((v, i) => assert.ok(v.distanceTo(hands[i]) < .005))
    assert.ok(point('FootL').distanceTo(feet[0]) < .001 && point('FootR').distanceTo(feet[1]) < .001)
    weight.push(point('Hips').x)
    if (JSON.stringify(idleMotion(t, -Infinity, { seed: 7 })) !== JSON.stringify(idleMotion(t + 1, -Infinity, { seed: 7 }))) continue
    const before = bones.map(b => b.matrixWorld.clone())
    at(t + 1)
    bones.forEach((b, i) => assert.ok(b.matrixWorld.equals(before[i]), b.name))
    paused++
  }
  assert.ok(paused > 0)
  const sway = Math.max(...weight) - Math.min(...weight), fastest = Math.max(...weight.slice(1).map((x, i) => Math.abs(x - weight[i])))
  assert.ok(sway > .05 && sway < .2 && fastest < .06, `重心移了 ${sway}，半秒最多 ${fastest}`)
})

test('做小动作、等你确认和庆祝时，踩着的脚不打滑，也不陷进地面。庆祝时两脚真的离了地', () => {
  const acts = [...smallActions.map(name => [name, seconds(name), t => small(name, t)]),
    ['confirm', 9.6, t => draw('confirm', t)], ['celebrate', 3.4, t => draw('celebrate', t)]]
  for (const [name, end, act] of acts) {
    let last, highest = 0
    for (let t = 0; t < end; t += 1 / 30) {
      act(t)
      const now = { L: sole('L'), R: sole('R') }
      for (const side of ['L', 'R']) {
        const at = name + ' ' + t.toFixed(2) + ' ' + side
        assert.ok(now[side].low > -.01, at + ' 陷进地面 ' + now[side].low)
        if (!last || now[side].low > .008 || last[side].low > .008) continue
        const { x, z } = now[side].toe, far = Math.hypot(x - last[side].toe.x, z - last[side].toe.z)
        assert.ok(far < .02, at + ' 打滑 ' + far)
      }
      highest = Math.max(highest, Math.min(now.L.low, now.R.low))
      last = now
    }
    assert.ok(name === 'celebrate' ? highest > .1 : highest < .02, name + ' 两脚离地 ' + highest)
  }
})

test('屈膝礼先把重心移到左脚，右脚才往后划。庆祝时左脚往后翘，身体压在右脚上', () => {
  small('curtsy', 0)
  const start = point('Hips').x, behind = sole('R').toe.z
  small('curtsy', 1.3)
  assert.ok(point('Hips').x > start + .03 && Math.abs(sole('R').toe.z - behind) < .01)
  small('curtsy', 3)
  assert.ok(point('Hips').x > start + .08 && sole('R').toe.z < behind - .45)
  // 真的屈膝：胯往下沉，两个膝盖都弯。
  assert.ok(point('Hips').y < soles.L.floor + 2.15, '胯没有往下沉 ' + (point('Hips').y - soles.L.floor))
  draw('celebrate', 2.15)
  assert.ok(sole('L').low > .3 && sole('R').low < .02 && point('Hips').x < -.12)
})

test('换到坐着的任务：先踩着地屈膝，被浪托起来才离地。回来时脚先着地再站直，膝盖不突然弹直', () => {
  for (const activity of ['browse', 'message', 'sleep', 'translate', 'research']) {
    const show = player('idle', { random: () => .5 })
    show.advance(4)
    pose(show.clock, show.frame())
    const stood = ['L', 'R'].map(side => point('Foot' + side)), height = point('Hips').y
    const watch = leaving => {
      const last = {}
      let dipped = 0, planted = 0
      while (show.moving) {
        const p = show.frame(), b = p.travel?.bodies ?? 0
        pose(show.clock, p)
        if (p.quiet && b < .15) {
          planted++
          for (const [i, side] of ['L', 'R'].entries()) assert.ok(point('Foot' + side).distanceTo(stood[i]) < .002, `${activity} 还没离地脚就动了`)
          dipped = Math.max(dipped, height - point('Hips').y)
        }
        if (p.quiet) for (const name of ['ShinL', 'ShinR']) {
          const v = point(name), h = last[name], far = h ? v.distanceTo(h.v) : 0
          if (h?.far !== undefined) assert.ok(Math.abs(far - h.far) < .012, `${activity} ${name} 一下弹开 ${h.far} ${far}`)
          last[name] = { v, far: h ? far : undefined }
        }
        show.advance(1 / 60)
      }
      assert.ok(planted > 12 && dipped > .04, `${activity} 踩着 ${planted} 帧，屈膝 ${dipped}`)
      if (!leaving) for (const [i, side] of ['L', 'R'].entries()) {
        pose(show.clock, show.frame())
        assert.ok(point('Foot' + side).distanceTo(stood[i]) < .002)
      }
    }
    show.request({ activity, manual: true })
    watch(true)
    // 坐着的任务还是坐着：大腿往前伸，膝盖高过脚踝一大截。
    show.advance(6)
    pose(show.clock, show.frame())
    assert.ok(point('ShinL').z > point('ThighL').z + .4 || show.frame().sleep, activity + ' 应当坐着')
    show.request({ activity: 'idle', manual: true })
    watch(false)
  }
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
  assert.ok(yawn.bed.yawn > .9 && point('Middle03L').distanceTo(mouth) < .45)
  const bow = small('curtsy', 3.3)
  assert.ok(bow.tiltX > start.tiltX + .2 && point('Head').y < head.y - .05)
  assert.ok(bow.tugL > .9 && bow.tugR > .9 && point('HandL').x > lap.x + .2 && point('HandL').y < lap.y + .4)
  small('look', 2.1)
  assert.ok(point('Middle03L').y > part('Head').localToWorld(new Vector3(0, .3, 0)).y)
  // 眼睛先到，头再跟上。
  const glance = small('glance', .2)
  assert.ok(glance.gaze > 5 && Math.abs(glance.tiltY - start.tiltY) < .03)
  assert.ok(small('glance', 1.1).tiltY > start.tiltY + .3)
  const ear = small('ear', .4)
  assert.ok(ear.finL > .4 && Math.abs(ear.finR) < .1)
})

// 一块布此刻的全部三角形。
function cloth(name) {
  const at = [], index = part(name).geometry.index.array
  vertices(name, v => at.push(v.clone()))
  return Array.from({ length: index.length / 3 }, (_, i) => new Triangle(at[index[3 * i]], at[index[3 * i + 1]], at[index[3 * i + 2]]))
}

test('呼吸、弯腰吹泡泡、转身张望时，叠着的手一直搁在围裙上，不陷进布里', () => {
  const mesh = part('30__右臂和手'), hand = owners(mesh).flatMap((name, i) => /^(Hand|Thumb|Index|Middle|Ring|Little)/.test(name) ? [i] : [])
  for (const [name, ...times] of [['ear', 0], ['bubbles', 1, 1.8, 3.4, 4.3, 6.6], ['look', 2.2, 3, 5.5], ['yawn', 1, 3.3, 5.2], ['glance', 1.5]]) {
    for (const t of times) {
      small(name, t)
      const points = []
      vertices(mesh.name, v => points.push(v.clone()), hand)
      let gap = Infinity
      for (const { a, b, c } of cloth('06__围裙与白腰带')) {
        const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
        // 只看朝前的布面。从正面看手指压着哪一片，就量它离这一片多远。
        if (area < 1e-7) continue
        for (const v of points) {
          const u = ((v.x - a.x) * (c.y - a.y) - (c.x - a.x) * (v.y - a.y)) / area
          const w = ((b.x - a.x) * (v.y - a.y) - (v.x - a.x) * (b.y - a.y)) / area
          if (u >= 0 && w >= 0 && u + w <= 1) gap = Math.min(gap, v.z - a.z - u * (b.z - a.z) - w * (c.z - a.z))
        }
      }
      assert.ok(gap > 0 && gap < .12, `${name} ${t} 手离围裙 ${gap}`)
    }
  }
})

test('屈膝礼提裙边时，拇指和食指一直捏着裙布', () => {
  const near = new Vector3()
  for (const t of [1.7, 2.3, 2.9, 3.6, 4.2]) {
    small('curtsy', t)
    const skirt = cloth('02__百褶裙')
    for (const [side, name] of [['L', '31__左臂和手'], ['R', '30__右臂和手']]) for (const finger of ['Thumb', 'Index']) {
      const end = []
      vertices(name, v => end.push(v.clone()), owners(part(name)).flatMap((bone, i) => bone === finger + '03' + side ? [i] : []))
      const box = new Box3().setFromPoints(end).expandByScalar(.1)
      let gap = Infinity
      for (const face of skirt) if (box.intersectsTriangle(face)) {
        for (const v of end) gap = Math.min(gap, face.closestPointToPoint(v, near).distanceTo(v))
      }
      assert.ok(gap < .03, `${t} ${finger}${side} 离裙布 ${gap}`)
    }
  }
})

// 从桌面镜头看过去，一只手的每根手指有多少被前面的头发或衣服挡住。
function covered(side, front) {
  const mesh = part(side === 'L' ? '31__左臂和手' : '30__右臂和手'), bones = owners(mesh)
  const list = bones.flatMap((name, i) => i % 4 === 0 && /^(Thumb|Index|Middle|Ring|Little)/.test(name) ? [i] : [])
  const dots = []
  vertices(mesh.name, v => dots.push(v.clone().project(camera)), list)
  const box = new Box3().setFromPoints(dots), under = new Set()
  model.scene.traverse(other => {
    if (!other.isSkinnedMesh || !front.test(other.name)) return
    for (const { a, b, c } of cloth(other.name)) {
      for (const v of [a, b, c]) v.project(camera)
      if (Math.min(a.z, b.z, c.z) > box.max.z || Math.max(a.x, b.x, c.x) < box.min.x || Math.min(a.x, b.x, c.x) > box.max.x
        || Math.max(a.y, b.y, c.y) < box.min.y || Math.min(a.y, b.y, c.y) > box.max.y) continue
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
      if (Math.abs(area) < 1e-9) continue
      dots.forEach((v, i) => {
        const u = ((v.x - a.x) * (c.y - a.y) - (c.x - a.x) * (v.y - a.y)) / area
        const w = ((b.x - a.x) * (v.y - a.y) - (v.x - a.x) * (b.y - a.y)) / area
        if (u >= 0 && w >= 0 && u + w <= 1 && a.z + u * (b.z - a.z) + w * (c.z - a.z) < v.z - .0004) under.add(i)
      })
    }
  })
  const share = {}
  for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Little']) {
    const mine = list.flatMap((id, i) => bones[id].startsWith(finger) ? [i] : [])
    share[finger] = mine.filter(i => under.has(i)).length / mine.length
  }
  return share
}

test('举过头的手不扎进头发，去捏裙边的手不穿过围裙花边，五根手指都看得全', () => {
  for (const [name, front, times] of [['stretch', /^(00|01|03|04|07|11|14|27)__/, [2.2, 2.9, 3.6]], ['curtsy', /^(02|05|06|24)__/, [.8, 1, 5.6, 5.8]]]) {
    for (const t of times) for (const side of ['L', 'R']) {
      small(name, t)
      for (const [finger, share] of Object.entries(covered(side, front))) assert.ok(share < .12, `${name} ${t} ${finger}${side} 被挡住 ${share}`)
    }
  }
})

test('伸懒腰、手搭额前、举手庆祝时，手掌顺着小臂，手腕不折、不歪', () => {
  for (const [name, side, ...times] of [['stretch', 'L', 2.6, 3.2, 3.6], ['stretch', 'R', 2.6, 3.2, 3.6], ['look', 'L', 2, 2.5, 3],
    ['celebrate', 'L', 1.4, 1.8, 2.2], ['celebrate', 'R', 1.4, 1.8, 2.2]]) {
    for (const t of times) {
      if (name === 'celebrate') draw(name, t)
      else small(name, t)
      const { bend, lean } = wrist(part, side)
      assert.ok(Math.abs(bend) < 45 && Math.abs(lean) < 20, `${name} ${t} ${side} 弯 ${bend} 歪 ${lean}`)
    }
  }
})

test('小动作的手、呆毛、发梢和泡泡都在画面里', () => {
  const outer = []
  model.scene.traverse(m => { if (m.isSkinnedMesh && /^(04|11|14|15|27|30|31)__/.test(m.name)) outer.push(m.name) })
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

test('庆祝跳到半空时来了别的事，照常落地，不会在空中停住', () => {
  for (const to of ['confirm', 'idle']) {
    const show = player('celebrate')
    show.advance(.92)
    pose(show.clock, show.frame())
    assert.ok(sole('L').low > .1 && sole('R').low > .1)
    show.request({ activity: to, manual: true })
    for (let i = 0; i < 30; i++) {
      show.advance(1 / 30)
      pose(show.clock, show.frame())
      if (i > 6 && i < 18) assert.ok(sole('L').low < .02 && sole('R').low < .02, `第 ${i} 帧还在空中`)
    }
    assert.ok(sole('L').low < .003 && sole('R').low < .003)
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
  assert.ok(rightPalm().z < -.6)
  const chin = point('Head')
  const cheek = []
  vertices('09__脸和颈部', v => {
    if (v.x > chin.x && v.y < chin.y + .25 && v.z > chin.z + .25) cheek.push(v.clone())
  })
  let nearest = Infinity
  vertices('31__左臂和手', v => {
    for (const c of cheek) nearest = Math.min(nearest, v.distanceToSquared(c))
  }, tips(part('31__左臂和手')))
  assert.ok(nearest < .06 ** 2)
  for (const t of [3, 12.6]) {
    draw('confirm', t)
    const palm = point('HandR')
    assert.ok(rightPalm().y > .9 && palm.z > 1.5)
    draw('confirm', t + .8)
    assert.ok(point('HandR').y > palm.y + .07)
    draw('confirm', t + 3.5)
    assert.ok(rightPalm().z < -.6 && point('HandL').y > point('HandR').y + .4)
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
    assert.ok(show.frame().smile > .65)
    assert.ok(sole('L').flat && sole('R').flat)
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
    const hands = ['L', 'R'].map(side => ({ side, q: angle('Hand' + side), v: point('Middle03' + side) }))
    show.request({ activity: to, manual: true })
    for (let i = 0; i <= 36; i++) {
      if (i) show.advance(1 / 30)
      pose(show.clock, show.frame())
      for (const h of hands) {
        const q = angle('Hand' + h.side), v = point('Middle03' + h.side)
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
      for (const id of ['30__右臂和手', '31__左臂和手']) {
        vertices(id, v => assert.ok(!bangs.has(cell(v)), id + ' 碰到鬓发，秒数 ' + t))
      }
    }
  }
})
