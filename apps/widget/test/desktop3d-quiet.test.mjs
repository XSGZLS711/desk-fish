/**
 * 用本地站姿模型和手动推进的时钟检查 01、17、18。直接量鞋底、手掌、指尖与鬓角，
 * 点按、切换都由播放器接收，不开桌面窗口，不连接桥或读取实际作息。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, OrthographicCamera, Quaternion, Ray, Triangle, Vector3 } from '../spike3d/vendor/three.module.js'
import { player } from '../desktop3d/player.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { motion } from '../desktop3d/motion.mjs'
import { passage } from '../desktop3d/passage.mjs'
import { seated } from '../desktop3d/pose.mjs'
import { sceneOf, smallActions } from '../desktop3d/routine.mjs'
import { crossing } from '../desktop3d/surf.mjs'
import { swaying } from '../desktop3d/sway.mjs'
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

// 小动作做到第 t 秒。种子 3 站到第 28 秒时手垂着，要用手的小动作都从这个站姿开始。
function small(name, t) {
  const state = idleMotion(28 + t, -Infinity, { act: { name, t }, since: t, seed: 3 })
  pose(28 + t, state)
  return state
}
// 手叠着、背着或正在换过去的份量，平时垂着是 0。
const held = p => (p.claspL ?? 0) + (p.claspR ?? 0) + (p.behindL ?? 0) + (p.behindR ?? 0)
const camera = new OrthographicCamera(-3.237, 3.237, 3.6, -3.6, .1, 50)
camera.position.set(6.9, 2.2, 19)
camera.lookAt(new Vector3(0, -.014, 0))
camera.updateMatrixWorld(true)
// 逐帧跟住两只手。手掌转得太快、指尖一下挪太远，或者正动着突然停住，都算不自然。庆祝是使劲往上甩，loose 放宽一点。
function follow(label, loose = 1) {
  let last
  return () => {
    const now = ['L', 'R'].map((side, i) => {
      const q = angle('Hand' + side), v = point('Middle03' + side), h = last?.[i]
      if (!h) return { q, v }
      const turn = h.q.angleTo(q), far = h.v.distanceTo(v)
      assert.ok(turn < loose * Math.PI / 7, label() + ' 翻腕 ' + turn)
      assert.ok(far < loose * .28, label() + ' 跳手 ' + far)
      assert.ok(Math.abs(far - (h.far ?? far)) < loose * .06, label() + ' 忽快忽慢 ' + h.far + ' ' + far)
      return { q, v, far }
    })
    last = now
  }
}

test('01 站着时抬头挺胸，总有一只脚踩实，腿不交叠，两手垂在身侧', () => {
  assert.ok(Math.abs(soles.L.floor - soles.R.floor) < .002)
  for (let t = 2; t < 60; t += 1.7) {
    const p = idleMotion(t, -Infinity, { seed: 7 })
    pose(t, p)
    assert.ok(sole('L').flat || sole('R').flat, t + ' 两只脚都没踩实')
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      const hip = point('Thigh' + side), knee = point('Shin' + side), ankle = point('Foot' + side)
      // 不吃力的那只脚可以松一松脚跟，脚尖还点在地上。
      assert.ok(Math.abs(sole(side).low) < .005, `${t} ${side} 脚尖离地 ${sole(side).low}`)
      // 坐着时大腿往前伸，膝盖弯成直角。站着时从胯到脚踝差不多是一条竖线，松着的那条腿膝盖可以多弯一点。
      const bent = knee.clone().sub(hip).angleTo(ankle.clone().sub(knee))
      assert.ok(bent < (sole(side).flat ? .5 : .8), `${t} ${side} 膝盖弯了 ${bent}`)
      assert.ok(ankle.clone().sub(hip).angleTo(new Vector3(0, -1, 0)) < .15, '腿没有站直')
      assert.ok(sign * knee.x > .2 && sign * ankle.x > .2, '两腿叠在一起')
      const hand = point('Hand' + side), elbow = point('Forearm' + side), tip = point('Middle03' + side)
      if (!held(p)) assert.ok(sign * hand.x > 1 && hand.y < elbow.y - .25 && tip.y < hand.y - .2, `${t} ${side} 手没有垂在身侧`)
    }
    // 脸比平视略抬一点，脖子立在肩膀正上方。低头、探脖子就显得驼背。
    const face = part('Head').localToWorld(new Vector3(0, 0, 1)).sub(part('Head').localToWorld(new Vector3())).normalize()
    const neck = point('Head').sub(point('Spine'))
    assert.ok(face.y > .08 && face.y < .2, `${t} 脸抬了 ${face.y}`)
    assert.ok(Math.abs(neck.z / neck.y) < .04, `${t} 脖子往前探 ${neck.z / neck.y}`)
  }
})

test('01 发呆时脚尖不挪动，隔一阵换一次重心。中间身子也轻轻摇着，每一帧都只动一点点', () => {
  const at = t => pose(t, idleMotion(t, -Infinity, { seed: 7 }))
  at(2)
  const toes = ['L', 'R'].map(side => sole(side).toe), weight = []
  for (let t = 2; t < 90; t += .5) {
    at(t)
    for (const [i, side] of ['L', 'R'].entries()) assert.ok(sole(side).toe.distanceTo(toes[i]) < .003, `${t} ${side} 脚尖挪了`)
    weight.push(point('Hips').x)
  }
  const sway = Math.max(...weight) - Math.min(...weight), fastest = Math.max(...weight.slice(1).map((x, i) => Math.abs(x - weight[i])))
  assert.ok(sway > .15 && sway < .42 && fastest < .14, `重心移了 ${sway}，半秒最多 ${fastest}`)
  // 头顶离脚最远，动得最多。桌面上一格是 43 像素，一帧不到半个像素，三秒里又看得出她在动。
  let last, far = 0
  for (let t = 50; t < 80; t += 1 / 30) {
    at(t)
    const now = part('Head').localToWorld(new Vector3(0, 1.5, 0))
    if (last) assert.ok(now.distanceTo(last) < .012, `${t} 头一下动了 ${now.distanceTo(last)}`)
    last = now
  }
  for (let t = 50; t < 80; t += 3) {
    const seen = [0, 1, 2, 3].map(k => { at(t + k); return part('Head').localToWorld(new Vector3(0, 1.5, 0)) })
    far = Math.max(...seen.map(v => v.distanceTo(seen[0])))
    assert.ok(far > .01, `${t} 三秒里几乎没动 ${far}`)
  }
})

test('01 垂着的手像挂在肩上：身子移开时先落在后面，晚一点荡过头，再回来停住。吸气时跟着抬一点', () => {
  // 身子一直在轻轻摇，单看一次分不清。把几次换重心对齐了取平均，摇晃互相抵消，剩下的就是手怎么跟。
  // 只看垂着的手，这里不让它们叠到身前或背到身后。
  const mean = { Hips: [], HandL: [], HandR: [] }, step = 1 / 30, hanging = { claspL: 0, claspR: 0, behindL: 0, behindR: 0 }
  let times = 0
  for (const seed of [3, 7, 14, 40]) {
    const at = t => ({ ...idleMotion(t, -Infinity, { seed }), ...hanging }), only = t => at(t).shift - swaying(t, seed).shift
    for (let t = 8; t < 55; t += .1) {
      if (Math.abs(only(t + .1) - only(t)) < 1e-9) continue
      const far = only(t + 3) - only(t)
      if (Math.abs(far) > .1) {
        const from = {}
        for (let i = 0; i < 135; i++) {
          pose(t, at(t + i * step))
          for (const name in mean) {
            const { x } = point(name)
            from[name] ??= x
            mean[name][i] = (mean[name][i] ?? 0) + Math.sign(far) * (x - from[name])
          }
        }
        times++
      }
      t += 4.5
    }
  }
  assert.ok(times >= 8, '只找到 ' + times + ' 次')
  for (const name in mean) mean[name] = mean[name].map(x => x / times)
  const far = mean.Hips.at(-1), quarter = mean.Hips.findIndex(x => x > far / 4), there = mean.Hips.findIndex(x => x > .97 * far)
  assert.ok(far > .12, '挪得太近 ' + far)
  for (const name of ['HandL', 'HandR']) {
    const hand = mean[name], end = hand.at(-1), most = Math.max(...hand), when = hand.indexOf(most)
    assert.ok(hand[quarter] < .8 * mean.Hips[quarter], `胯走了 ${mean.Hips[quarter]}，${name} 已经走了 ${hand[quarter]}`)
    assert.ok(most > end + .04, name + ' 没有荡过头')
    assert.ok(when > there - 6 && when < there + 18, `${name} 在胯停下后 ${(when - there) * step} 秒荡到最远`)
    assert.ok(Math.max(...hand.slice(100)) - Math.min(...hand.slice(100)) < .03, name + ' 还没停住')
  }
  // 只差一口气的两刻：肩膀和手都抬起来一点。
  const calm = idleMotion(50, -Infinity, { seed: 7 }), height = breath => {
    pose(50, { ...calm, breath, shrugL: calm.shrugL + .09 * (breath - calm.breath), shrugR: calm.shrugR + .09 * (breath - calm.breath) })
    return ['HandL', 'HandR'].map(name => point(name).y)
  }
  const out = height(0)
  height(1).forEach((y, i) => assert.ok(y - out[i] > .02 && y - out[i] < .12, '吸气时手抬了 ' + (y - out[i])))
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
  // 小动作开头先从摇着的站姿收回来站正，从那时量起。
  small('curtsy', .9)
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
    // 不吃力的那只脚跟会松一松，所以看脚尖。脚跟抬起来时量的这一点自己也会挪千分之三。
    const stood = ['L', 'R'].map(side => sole(side).toe), height = point('Hips').y
    const watch = leaving => {
      const last = {}
      let dipped = 0, planted = 0
      while (show.moving) {
        const p = show.frame(), b = p.travel?.bodies ?? 0
        pose(show.clock, p)
        if (p.quiet && b < .15) {
          planted++
          for (const [i, side] of ['L', 'R'].entries()) assert.ok(sole(side).toe.distanceTo(stood[i]) < .004, `${activity} 还没离地脚就动了`)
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
        assert.ok(sole(side).toe.distanceTo(stood[i]) < .004)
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

test('七个小动作从头到做完，双手连贯，不翻腕，也没有任何任务道具', () => {
  for (const name of smallActions) {
    // 做完以后再看一秒多，接着发呆时手也不跳。
    let t = 0
    const step = follow(() => name + ' ' + t.toFixed(2)), end = seconds(name)
    for (; t <= end + 1.4; t += 1 / 30) {
      if (t <= end) small(name, t)
      else pose(28 + t, idleMotion(28 + t, -Infinity, { since: t - end, stand: 28 + t - end, seed: 3, done: { name, t: t - end } }))
      step()
      for (const prop of ['Tablet', '翻译', '睡觉']) assert.equal(part(prop).visible, false, name)
    }
  }
})

test('小动作各有各的样子：伸懒腰举过头，哈欠掩住嘴，屈膝礼低头提裙，张望时手搭额前', () => {
  const start = small('stretch', 0)
  const head = point('Head')
  small('stretch', 2.85)
  assert.ok(point('HandL').y > head.y + .3 && point('HandR').y > head.y + .3)
  const yawn = small('yawn', 3.2)
  const mouth = part('Head').localToWorld(new Vector3(0, .12, .8))
  assert.ok(yawn.bed.yawn > .9 && point('Middle03L').distanceTo(mouth) < .45)
  // 先捏住裙边，再往两边提开。
  small('curtsy', 1.35)
  const pinched = ['L', 'R'].map(side => point('Index03' + side))
  const bow = small('curtsy', 3.3)
  assert.ok(bow.tiltX > start.tiltX + .2 && point('Head').y < head.y - .05)
  assert.ok(bow.tugL > .9 && bow.tugR > .9)
  assert.ok(point('Index03L').x > pinched[0].x + .15 && point('Index03R').x < pinched[1].x - .1, '裙边没有提开')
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

// 从身体中轴水平往外看，一只手最靠里的地方在裙子外面多远。陷进裙子就是负数。
const ray = new Ray(), hit = new Vector3()
function clearance(side) {
  const mesh = part(side === 'L' ? '31__左臂和手' : '30__右臂和手'), hip = point('Hips'), rays = []
  const list = owners(mesh).flatMap((name, i) => i % 20 === 0 && /^(Hand|Thumb|Index|Middle|Ring|Little)/.test(name) ? [i] : [])
  vertices(mesh.name, v => {
    const from = new Vector3(hip.x, v.y, hip.z)
    rays.push({ from, along: v.clone().sub(from).normalize(), far: v.distanceTo(from), cloth: 0 })
  }, list)
  for (const { a, b, c } of cloth('02__百褶裙')) for (const r of rays) {
    if (Math.min(a.y, b.y, c.y) > r.from.y || Math.max(a.y, b.y, c.y) < r.from.y) continue
    ray.set(r.from, r.along)
    if (ray.intersectTriangle(a, b, c, false, hit)) r.cloth = Math.max(r.cloth, hit.distanceTo(r.from))
  }
  return Math.min(...rays.filter(r => r.cloth).map(r => r.far - r.cloth))
}

test('垂着的手贴近裙子两侧，换重心、弯腰吹泡泡、转身张望时都不陷进布里', () => {
  for (const [name, ...times] of [['', 5, 8, 12, 26, 28.3, 31, 47, 52], ['bubbles', 1, 1.8, 4.3, 6.6], ['look', 6.1], ['yawn', 1], ['glance', 1.5], ['ear', 1]]) {
    for (const t of times) {
      if (name) small(name, t)
      else pose(t, idleMotion(t, -Infinity, { seed: 3 }))
      for (const side of ['L', 'R']) {
        const gap = clearance(side)
        assert.ok(gap > .02 && gap < .6, `${name} ${t} ${side} 手离裙子 ${gap}`)
      }
    }
  }
})

test('叠手时左手盖在右手上，背手时两手在裙子后面。放上去和放下来的路上都从裙子外面绕，不穿过布', () => {
  const at = t => pose(t, idleMotion(t, -Infinity, { seed: 14 }))
  // 种子 14：第 13 秒多叠到身前，21 秒多放下来，33 秒多背到身后，43 秒多放下来。
  for (const t of [16, 18.5, 21]) {
    at(t)
    const [l, r] = ['L', 'R'].map(side => point('Middle01' + side))
    assert.ok(l.distanceTo(r) < .35 && l.z > r.z, `${t} 两手没有叠好 ${l.toArray()} ${r.toArray()}`)
    assert.ok(Math.abs((l.x + r.x) / 2 - point('Spine').x) < .2, t + ' 没有叠在身子正中')
  }
  for (const t of [36, 39, 42]) {
    at(t)
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      const hand = point('Hand' + side), elbow = point('Forearm' + side)
      assert.ok(point('Middle03' + side).z < point('Hips').z && hand.z < elbow.z, `${t} ${side} 手不在身后`)
      assert.ok(sign * elbow.x > sign * hand.x && sign * elbow.x > .9, `${t} ${side} 肘没有露在外面`)
    }
  }
  for (const t of [13.4, 13.7, 14, 14.4, 18, 21.6, 21.9, 22.3, 33.6, 33.8, 34, 34.3, 34.7, 39, 43.4, 43.6, 43.8, 44.2, 45]) {
    at(t)
    for (const side of ['L', 'R']) {
      const gap = clearance(side)
      assert.ok(gap > -.01, `${t} ${side} 手陷进裙子 ${gap}`)
    }
  }
})

test('叠着手、背着手时被点到，手不松开，跟着肩膀一提。被叫去做别的，手先放回身侧', () => {
  for (const [from, name] of [[18, 'clasp'], [39, 'behind']]) {
    const at = tap => { const p = idleMotion(from, from - tap, { seed: 14 }); pose(from, p); return p }
    at(-1)
    const apart = point('HandL').distanceTo(point('HandR')), height = point('HandL').y
    assert.equal(at(.33)[name + 'L'], 1)
    assert.ok(point('HandL').y > height + .1, name + ' 手没有跟着提起来')
    for (let tap = 0; tap < 2.4; tap += .1) {
      at(tap)
      assert.ok(Math.abs(point('HandL').distanceTo(point('HandR')) - apart) < .1, `${name} 点按后 ${tap} 秒两手松开了`)
    }
    for (const activity of ['confirm', 'celebrate', 'browse', 'translate']) {
      let n = 0
      const show = player('idle', { random: () => n++ === 1 ? .0145 : .5 }), label = name + ' ' + activity
      show.advance(from)
      assert.equal(show.frame()[name + 'L'], 1)
      const step = follow(() => label, activity === 'celebrate' ? 1.25 : 1)
      for (let i = 0; i < 45; i++) {
        if (i === 2) show.request({ activity, manual: true })
        show.advance(1 / 30)
        pose(show.clock, show.frame())
        step()
        // 背着的手绕回来之前，不能从裙子中间穿到前面。
        if (name === 'behind' && i % 3 === 0 && i < 24) for (const side of ['L', 'R']) assert.ok(clearance(side) > -.03, `${label} 第 ${i} 帧 ${side} 手穿过裙子 ${clearance(side)}`)
      }
      assert.ok(held(show.frame()) < .01, label + ' 手还没放开')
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

test('伸懒腰、手搭额前、收拳蓄力、举手庆祝时，手掌顺着小臂，手腕不折、不歪', () => {
  for (const [name, side, ...times] of [['stretch', 'L', 2.6, 3.2, 3.6], ['stretch', 'R', 2.6, 3.2, 3.6], ['look', 'L', 2, 2.5, 3],
    ['celebrate', 'L', .52, 1.4, 1.8, 2.2], ['celebrate', 'R', .56, 1.4, 1.8, 2.2]]) {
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

test('被点到时脸上先一惊，身子和两手随后弹开，脚尖不离地，一秒内落回身侧。正蹦着庆祝时不另外吓一跳', () => {
  const at = tap => {
    const p = idleMotion(30, 30 - tap, { seed: 3 })
    pose(30, p)
    return p
  }
  at(0)
  const rest = ['L', 'R'].map(side => point('Hand' + side)), toes = ['L', 'R'].map(side => sole(side).toe)
  const ankles = ['L', 'R'].map(side => point('Foot' + side).y)
  const spread = side => angle('Index01' + side).angleTo(angle('Little01' + side)), folded = ['L', 'R'].map(spread)
  const first = at(.17)
  assert.ok(first.start > .95 && first.leap < .5, '脸上没有先反应过来')
  assert.ok(at(.33).leap > .95)
  for (const [i, [side, sign]] of [['L', 1], ['R', -1]].entries()) {
    const hand = point('Hand' + side), far = hand.clone().sub(rest[i])
    assert.ok(sign * far.x > .05 && far.y > .3 && far.z > .1, `${side} 手没有往外弹开 ${far.toArray()}`)
    assert.ok(spread(side) > folded[i] + .05, side + ' 手指没有张开')
    assert.ok(point('Foot' + side).y > ankles[i] + .1, side + ' 脚跟没有弹起来')
    assert.ok(sole(side).toe.distanceTo(toes[i]) < .02, `${side} 脚尖挪了 ${sole(side).toe.distanceTo(toes[i])}`)
  }
  at(.95)
  for (const [i, side] of ['L', 'R'].entries()) {
    // 她正转过来看你，手跟着身子转了一点，高低已经回到原处。
    const far = point('Hand' + side).sub(rest[i])
    assert.ok(Math.abs(far.y) < .03 && far.length() < .2, `${side} 手没有落回身侧 ${far.toArray()}`)
  }
  for (let tap = 0; tap < .8; tap += .1) assert.equal(motion(1.2, 1.2 - tap, 'celebrate').leap, 0)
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

test('等你确认时问完放下手、站一会儿再抬手，两手前后都接得上。换的时候正好被点到也一样', () => {
  // 被点到时两手本来就会往外一弹，那一下快一些。
  for (const [tap, most] of [[Infinity, .2], [8.1, .33]]) {
    const show = player('confirm', { random: () => 0 })
    let hands, asked = 0
    for (let i = 0; i < 40 * 30; i++) {
      if (i / 30 >= tap && i / 30 < tap + 1 / 30) show.touch()
      show.advance(1 / 30)
      pose(show.clock, show.frame())
      const now = ['L', 'R'].map(side => ({ side, q: angle('Hand' + side), v: point('Middle03' + side) }))
      now.forEach(({ side, q, v }, k) => {
        if (!hands) return
        assert.ok(q.angleTo(hands[k].q) < Math.PI / 6, `${side} 翻腕，第 ${(i / 30).toFixed(2)} 秒`)
        assert.ok(v.distanceTo(hands[k].v) < most, `${side} 跳手，第 ${(i / 30).toFixed(2)} 秒`)
      })
      if (i > 28 * 30) asked = Math.max(asked, show.frame().cheek)
      hands = now
    }
    assert.ok(asked > .9, '歇完又问了一遍')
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
