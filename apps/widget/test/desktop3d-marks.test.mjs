/**
 * 漫画符号（惊叹线、问号、星星、爱心、zzz）。用本地模型和手动推进的时钟，
 * 看它们是不是只在有反应时出来、在画面里、不挡脸，以及被打断时会不会突然消失。
 * 不画图案本身，不开窗口，不连接桥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from '../spike3d/vendor/three.module.js'
import { seconds } from '../desktop3d/idle.mjs'
import { player } from '../desktop3d/player.mjs'
import { smallActions } from '../desktop3d/routine.mjs'
import { deskView } from '../desktop3d/view.mjs'
import { open, seated } from './models.mjs'

const camera = deskView()

const kinds = p => [...new Set(p.marks.map(mark => mark.kind))]
// 看得见多少：缩到很小或快透明的不算。
const seen = mark => mark.size * mark.tall * mark.alpha
// 从头走一遍，每帧交给 visit。
function run(show, length, visit) {
  for (let i = 0; i < length * 30; i++) {
    show.advance(1 / 30)
    visit(show.frame(), i / 30)
  }
}
const start = (activity, wait = 0) => {
  const show = player(activity, { random: () => .5 })
  for (let i = 0; i < wait * 30; i++) show.advance(1 / 30)
  return show
}
// 小动作要等她站稳才开始。
function acting(name) {
  const show = player(name, { random: () => .5 })
  while (!show.small) show.advance(1 / 60)
  return show
}

test('平时站着时一个符号也没有，换重心、呼吸、眨眼时也没有', () => {
  run(start('idle'), 55, p => assert.equal(p.marks.length, 0))
})

test('点她一下：先迸出三道惊叹线，脸上同时一惊；笑起来才飘出爱心，两秒半以内收干净', () => {
  const show = start('idle', 4), order = []
  let fond
  show.touch()
  run(show, 3, (p, t) => {
    for (const kind of kinds(p)) if (!order.includes(kind)) order.push(kind)
    if (t > .16 && t < .32) {
      assert.equal(p.marks.filter(mark => mark.kind === 'stroke' && seen(mark) > .4).length, 3)
      assert.ok(p.start > .5 && p.round > .5 && p.parted > .4, `第 ${t} 秒脸上没有惊讶`)
    }
    if (p.marks.some(mark => mark.kind === 'heart' && seen(mark) > .3)) fond ??= p
    if (t > 2.45) assert.equal(p.marks.length, 0)
  })
  assert.deepEqual(order, ['stroke', 'heart'])
  assert.ok(fond.delight > .9 && fond.smile > .6, '爱心出来时还没有笑')
})

test('做任务时，符号和表情是同一拍：长到最大时脸上正有那个反应', () => {
  const feelings = {
    message: { bang: p => p.round > .5, heart: p => p.laugh > .4 },
    receive: { stroke: p => p.round > .5 },
    research: { bulb: p => p.round > .5 },
    browse: { note: p => p.parted > .3 },
    translate: { ask: p => p.intent > .3, star: p => p.smile > .3 },
    deliver: { star: p => p.smile > .4 },
    share: { star: p => p.joy > .4 },
    diary: { heart: p => p.laugh > .4 },
    draw: { star: p => p.smile > .5 },
    confirm: { ask: p => p.cheek > .5 },
    celebrate: { star: p => p.laugh > .5 },
    sleep: { zed: p => p.close === 1 },
  }
  for (const [activity, wanted] of Object.entries(feelings)) {
    const found = {}
    run(start(activity), 14, p => {
      for (const kind in wanted) if (p.marks.some(mark => mark.kind === kind && seen(mark) > .2)) (found[kind] ??= []).push(wanted[kind](p))
    })
    for (const kind in wanted) {
      // 从看得见算起半秒以内，表情要到位。
      assert.ok(found[kind]?.slice(0, 15).some(Boolean), `${activity} 的 ${kind} 和表情对不上`)
    }
  }
})

test('会一直循环的活动不是每一轮都冒符号。等你确认时问一遍歇一会儿，睡着时 z 一个接一个', () => {
  const share = (activity, length) => {
    let shown = 0
    run(start(activity), length, p => { if (p.marks.length) shown++ })
    return shown / (length * 30)
  }
  for (const activity of ['translate', 'research', 'browse', 'view', 'diary', 'draw']) {
    const part = share(activity, 84)
    assert.ok(part > .02 && part < .2, `${activity} 有 ${part} 的时间挂着符号`)
  }
  const asking = share('confirm', 180)
  assert.ok(asking > .1 && asking < .25, `等你确认时有 ${asking} 的时间挂着问号`)
  assert.ok(share('sleep', 30) > .95)
  for (const activity of ['reply', 'subtitles', 'comments', 'comment']) assert.equal(share(activity, 20), 0, activity)
})

// 图案在画面里占多宽多高，半个画面是一。细长的几种按实际宽度算，其余按方的算。
function extent(obj, { kind }) {
  const long = 26 / 32, slim = { stroke: .5, bang: .42, ask: .6, bulb: .64 }[kind] ?? 1
  const w = obj.scale.x * long * slim / 2, h = obj.scale.y * long / 2, turn = obj.material.rotation
  const from = obj.getWorldPosition(new Vector3()), at = from.clone().project(camera)
  // 图案正对着镜头。从正中往右上挪半个身子，看画面里挪了多少。
  const corner = new Vector3(Math.abs(w * Math.cos(turn)) + Math.abs(h * Math.sin(turn)), Math.abs(w * Math.sin(turn)) + Math.abs(h * Math.cos(turn)), 0)
  const { x, y } = corner.applyQuaternion(camera.quaternion).add(from).project(camera).sub(at)
  return { at, x, y }
}

test('每个符号都整个在窗口里，不挡住她的脸', async () => {
  const model = await open(), pose = seated(model), part = name => model.scene.getObjectByName(name)
  // 脸上皮肤占画面里的哪一块。
  const face = () => {
    const mesh = part('09__脸和颈部'), box = new Box3(), v = new Vector3()
    mesh.skeleton.update()
    for (let i = 0; i < mesh.geometry.attributes.position.count; i += 3) box.expandByPoint(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).project(camera))
    return box
  }
  const scenes = [...['confirm', 'celebrate', 'message', 'receive', 'deliver', 'research', 'browse', 'share', 'draw', 'sleep', 'translate', 'diary']
    .map(activity => [activity, start(activity), 13]), ...smallActions.map(name => [name, acting(name), seconds(name)])]
  for (const activity of ['idle', 'browse', 'message', 'translate', 'celebrate']) {
    const show = start(activity, activity === 'celebrate' ? .8 : 5)
    show.touch()
    scenes.push(['点到 ' + activity, show, 2.4])
  }
  for (const [name, show, length] of scenes) {
    let shown = 0
    for (let t = 0; t < length; t += .12) {
      show.advance(.12)
      const p = show.frame()
      if (!p.marks.length) continue
      pose(show.clock, p)
      model.scene.updateMatrixWorld(true)
      const air = part('漫画符号'), skin = face()
      assert.equal(air.children.filter(obj => obj.visible).length, p.marks.length)
      p.marks.forEach((mark, i) => {
        const { at, x, y } = extent(air.children[i], mark), label = `${name} ${t.toFixed(2)} ${mark.kind}`
        assert.ok(Math.abs(at.x) + x < 1 && Math.abs(at.y) + y < 1, `${label} 出了窗口 ${at.x.toFixed(2)} ${at.y.toFixed(2)}`)
        // 哈欠的那团气本来就从嘴边出来，只看它有没有压在脸中间。
        const room = mark.kind === 'puff' ? .3 : 0, width = (skin.max.x - skin.min.x) * room
        const over = at.x + x > skin.min.x + width && at.x - x < skin.max.x - width && at.y + y > skin.min.y && at.y - y < skin.max.y
        assert.ok(!over, label + ' 挡住了脸')
        shown++
      })
    }
    // 安安静静的几样不需要符号。
    assert.ok(shown || ['glance', 'foot', 'akimbo', 'tidy'].includes(name), name + ' 没有符号')
  }
})

test('换任务、被点到、换场时，没散的符号就地淡掉，没有一个突然不见，也没有越堆越多', () => {
  for (const [from, wait, next] of [['confirm', 3, 'celebrate'], ['confirm', 3, 'browse'], ['confirm', 3, 'tap'], ['celebrate', 1.5, 'idle'],
    ['celebrate', 1.5, 'browse'], ['message', 1.4, 'reply'], ['message', 1.4, 'idle'], ['sleep', 8, 'wake'], ['sleep', 8, 'translate'],
    ['research', 6.4, 'translate'], ['stretch', 4.2, 'tap'], ['curtsy', 3.2, 'browse']]) {
    const show = smallActions.includes(from) ? acting(from) : start(from)
    for (let i = 0; i < wait * 30; i++) show.advance(1 / 30)
    let last = show.frame().marks
    assert.ok(last.length, from + ' 这时应当有符号')
    if (next === 'tap') show.touch()
    else show.request({ activity: next, manual: true })
    run(show, 1.5, (p, t) => {
      assert.ok(p.marks.length <= 10, `${from} 换 ${next} 同时有 ${p.marks.length} 个`)
      for (const mark of last) {
        const same = p.marks.filter(other => other.kind === mark.kind && other.ink === mark.ink && Math.hypot(other.x - mark.x, other.y - mark.y) < .2)
        const left = Math.max(0, ...same.map(seen))
        assert.ok(seen(mark) - left < .34, `${from} 换 ${next} 第 ${t.toFixed(2)} 秒 ${mark.kind} 突然不见，前一帧 ${seen(mark).toFixed(2)}，这一帧 ${left.toFixed(2)}`)
      }
      last = p.marks
    })
  }
})
