/**
 * 她注意到你的时候怎么反应：看鼠标、被摸头、被拎起来、放下，没人理时自己看看你、想点事情。
 * 时钟手动推进，随机数用固定的数列，鼠标是虚构的。只看骨架和脸的数值，不需要三维素材，不开窗口。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { company } from '../desktop3d/attention.mjs'
import { faceOf, moods, performer, recipes } from '../desktop3d/express.mjs'
import { gazer, REST } from '../desktop3d/gaze.mjs'
import { idleMotion } from '../desktop3d/idle.mjs'
import { player } from '../desktop3d/player.mjs'
import { smallActions } from '../desktop3d/routine.mjs'

const { abs, cos, max, min, sin, PI } = Math
const dice = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647
// 站着一动不动的样子。加上她的反应以后多出来的，都是她自己的。
const still = idleMotion(0)

function lab({ seed = 5, fps = 30, free = true, lull = 0, pose = still } = {}) {
  const her = company({ random: dice(seed) })
  // 往前走几秒，每走一步记下她的样子。mouse 给出第几秒时鼠标在哪，idle 是这几秒里手上有没有空。
  const run = (seconds, mouse, idle = free) => Array.from({ length: Math.round(seconds * fps) }, (_, i) => {
    if (mouse) her.point(mouse(i / fps))
    her.advance(1 / fps, idle, lull)
    return { ...her.dress(pose), t: (i + 1) / fps, fps: her.fps }
  })
  return { her, run }
}
// 在旁边一处小幅度地动，在头上来回摸，从头上一划而过。
const near = (x, y) => s => ({ x: x + 12 * cos(9 * s), y: y + 12 * sin(9 * s) })
const rub = s => ({ x: 40 * sin(2 * PI * 1.6 * s), y: -50 })
const pass = s => s < .5 ? { x: -300 + 1200 * s, y: -50 } : null
// 身子、手脚和头，不算一直在微微动的脸、耳朵、呆毛和头发。
const limbs = Object.keys(still).filter(key => /^(tilt|shift|push|squat|hip|lean|twist|bend|shrug|step|heel|turn|wrist|elbow|palm|clasp|behind|raise|sway|leap|flare|stretch)/.test(key))
const apart = (a, b = still) => max(...limbs.map(key => abs((a[key] ?? 0) - (b[key] ?? 0))))

test('鼠标到了身边，那边的耳朵竖起来，眼睛先到，头和胸口随后。胸口转得少一半，胯更少，转过去就停住', () => {
  for (const [side, ear, other] of [[1, 'finL', 'finR'], [-1, 'finR', 'finL']]) {
    const { run } = lab(), before = run(5).at(-1), list = run(4, near(side * 170, 0))
    const turned = key => list.map(p => side * (p[key] - before[key])), eye = list.map(p => side * p.face.lookX)
    // 走到一半是第几秒。
    const when = curve => list[curve.findIndex(v => v > .5 * max(...curve))].t
    const head = turned('tiltY'), chest = turned('twist'), hips = turned('hipY')
    // 平时脸就朝着画面左边一点，往左看转得少。
    assert.ok(max(...head) > .12 && max(...eye) > 4.5)
    assert.ok(when(eye) < when(head) && when(head) <= when(chest) && when(chest) < when(hips), [eye, head, chest, hips].map(when).join(' '))
    const perked = key => max(...list.slice(0, 15).map(p => p[key] - before[key]))
    assert.ok(perked(ear) > .3 && perked(ear) > 1.3 * perked(other), `耳朵竖了 ${perked(ear)}，另一只 ${perked(other)}`)
    const share = (part, whole) => part.at(-1) / whole.at(-1)
    assert.ok(share(chest, head) > .3 && share(chest, head) < .65, `胸口转了头的 ${share(chest, head)}`)
    assert.ok(share(hips, chest) > .25 && share(hips, chest) < .65, `胯转了胸口的 ${share(hips, chest)}`)
    // 到位以后只跟着鼠标的小圈动一点点，不来回晃。
    const settled = head.slice(-60)
    assert.ok(max(...settled) - min(...settled) < .08, `头还在晃 ${max(...settled) - min(...settled)}`)
  }
})

test('鼠标走了，她看看你，再回到平时的样子', () => {
  const { her, run } = lab()
  run(5)
  assert.ok(apart(run(3, near(170, 20)).at(-1)) > .2)
  her.point(null)
  assert.ok(apart(run(9).at(-1)) < .01)
})

test('鼠标停着不动她不会一直看。一直在旁边动，看上十来秒也会腻', () => {
  const { run } = lab(), watching = list => list.filter(p => p.tiltY - still.tiltY > .25).length / list.length
  run(5)
  assert.ok(watching(run(8, near(190, 0)).slice(30)) > .9)
  const later = watching(run(60, near(190, 0)).slice(15 * 30))
  assert.ok(later < .5, `腻了以后还有 ${later} 的时间在看`)
  const other = lab()
  other.run(5, () => ({ x: 190, y: 0 }))
  assert.equal(watching(other.run(20, () => ({ x: 190, y: 0 }))), 0)
})

test('鼠标停在她头上不动，她也不动，放多久耳朵和身子都是原来的样子', () => {
  const { run } = lab()
  run(5)
  const list = run(60, () => ({ x: 0, y: -60 })).slice(5 * 30)
  assert.ok(max(...list.map(p => apart(p))) < .01)
  // 耳朵自己偶尔抖一下，抖完放下来。
  for (const key of ['finL', 'finR']) assert.ok(max(...list.map(p => abs(p[key]))) < .5 && list.filter(p => abs(p[key]) > .1).length < list.length / 6, key)
})

test('在头上来回摸，她眯起眼睛、脸红，隔一会儿飘一颗小爱心，摸完再站回来。只是路过不算', () => {
  const { her, run } = lab()
  run(5)
  assert.ok(run(3, pass).every(p => p.delight < .1 && !p.marks?.length))
  run(20)
  const list = run(6, rub), happy = list.slice(60)
  assert.ok(happy.every(p => p.close > .9 && p.delight > .9 && p.face.flush > .4))
  const born = happy.filter((p, i) => i && (p.marks?.length ?? 0) > (happy[i - 1].marks?.length ?? 0)).length
  assert.ok(born >= 2 && born <= 5, `四秒里飘了 ${born} 颗`)
  her.point(null)
  const after = run(14)
  assert.ok(after.slice(40, 70).some(p => p.close < .1), '手拿开就睁开眼')
  assert.ok(max(...after.slice(30, 160).map(p => abs(p.shift))) > .03, '笑得身子跟着动')
  assert.ok(apart(after.at(-1)) < .01)
  assert.equal(after.at(-1).marks?.length ?? 0, 0)
})

test('拎起来时脚离地、脚尖垂着，走得越快荡得越开，往走的反方向荡。放下时屈膝接住，几秒后站回原样', () => {
  const swings = [300, 1500, -1500].map(speed => {
    const { her, run } = lab()
    run(5)
    her.point({ x: 0, y: -60 })
    her.grab()
    const up = run(1.5)
    assert.ok(up.at(-1).hang.lift > .2 && up.at(-1).heelL > .8 && up.at(-1).heelR > .8)
    assert.ok(max(...up.slice(5, 25).map(p => p.face.open)) > 20, '吓得张开嘴')
    const carried = run(.6, () => { her.carry(speed, 0); return { x: 0, y: -60 } })
    const swing = carried.map(p => p.hang.angle).reduce((a, b) => abs(a) > abs(b) ? a : b)
    her.drop()
    const down = run(9)
    const knees = down.slice(0, 12).map(p => p.squat)
    assert.ok(max(...knees) > .1, `膝盖只弯了 ${max(...knees)}`)
    assert.ok(down.slice(6, 12).every(p => p.face.lidL > .8 && p.face.lidR > .8), '落地那一下闭紧眼睛')
    assert.ok(down.slice(30).every(p => abs(p.hang?.lift ?? 0) < .002 && abs(p.heelL) < .01 && abs(p.heelR) < .01), '颠一下就踩稳了')
    assert.ok(apart(down.at(-1)) < .01)
    return swing
  })
  const [slow, right, left] = swings
  assert.ok(right < 0 && left > 0 && abs(right + left) < .01, swings.join(' '))
  assert.ok(abs(right) > 1.3 * abs(slow), swings.join(' '))
})

test('手上有事时，头、眼睛、身子和手都不动，看鼠标、被摸、被拎着只有耳朵、呆毛和发梢跟着晃', () => {
  const pose = player('draw').frame(), soft = /^(fin|tuft|hair|marks|hang)/
  const { her, run } = lab({ free: false, pose })
  const same = list => {
    for (const p of list) for (const key in pose) {
      if (typeof pose[key] === 'number' && !soft.test(key)) assert.equal(p[key], pose[key], key)
    }
  }
  run(2)
  same(run(3, near(170, 0)))
  same(run(3, rub))
  her.grab()
  const up = run(2, () => { her.carry(900, 0); return rub(0) })
  same(up)
  assert.ok(up.some(p => abs(p.hang.angle) > .02), '连人带东西轻轻地晃')
  assert.ok(up.every(p => p.hang.lift === 0), '坐着的不离开座位')
  // 忙完了接着站好，不会把刚才没做的反应补一遍。
  her.drop()
  assert.ok(apart(run(3).at(-1), pose) < 1e-6)
})

test('忙着的时候被放下，闲下来以后不再补一次落地。忙着时被拎起来、闲下来才放下的，照样屈膝接住', () => {
  const { her, run } = lab(), working = seconds => run(seconds, null, false)
  const knees = list => max(...list.map(p => p.squat - still.squat))
  run(5)
  her.grab()
  run(1)
  working(1)
  her.drop()
  working(20)
  const back = run(3)
  assert.ok(knees(back) < .002 && back.every(p => p.face.lidL < .5), `又蹲了 ${knees(back)}`)
  working(1)
  her.grab()
  working(1)
  run(1)
  her.drop()
  assert.ok(knees(run(.5)) > .1)
})

test('每秒画二十张、三十张还是六十张，她的反应都一样', () => {
  const ends = [20, 30, 60].map(fps => {
    const { her, run } = lab({ fps })
    run(4)
    her.point({ x: 150, y: 30 })
    run(1)
    her.point({ x: 160, y: 20 })
    run(1)
    her.grab()
    her.carry(700, 100)
    run(1)
    her.drop()
    return run(2).at(-1)
  })
  for (const end of ends.slice(1)) for (const key of limbs) assert.ok(abs(end[key] - ends[0][key]) < 1e-6, `${key} 差了 ${end[key] - ends[0][key]}`)
})

test('没人理她时，站定的几秒里也会看看你、想点事情。来不及做完的不做，动着的时候不起头', () => {
  // 站定 still 秒、动六秒，来回六十遍，都做过什么。
  const thoughts = still => {
    const { her } = lab(), seen = new Set()
    for (let i = 0; i < 60; i++) for (let t = 0; t < still + 6; t += .5) {
      her.advance(.5, true, max(0, still - t))
      seen.add(her.doing)
    }
    return seen
  }
  assert.deepEqual([...thoughts(0)], ['rest'], '动着的时候')
  assert.deepEqual([...thoughts(1.5)], ['rest'], '只剩一秒半')
  assert.ok(thoughts(5).size > 4, '五秒够做好几样')
})

test('站定时每秒二十张就够，看过去、被摸、被拎着的时候三十张', () => {
  const { her, run } = lab()
  const share = list => list.filter(p => p.fps === 30).length / list.length
  assert.ok(share(run(10).slice(30)) < .25)
  assert.ok(share(run(.8, near(180, 0)).slice(6)) > .9)
  assert.ok(share(run(2, rub).slice(10)) > .5)
  her.grab()
  assert.equal(share(run(2, () => ({ x: 0, y: -60 }))), 1)
})

test('头慢慢起步、慢慢收住，转到位不冲过头。盯着一处时眼珠隔一阵轻轻跳一下', () => {
  const eyes = gazer(dice(9)), h = 1 / 120
  eyes.at = { kind: 'away', yaw: .4, pitch: .2, share: 1, pace: .6, since: 1 }
  const yaws = [], looks = []
  for (let t = 1; t < 41; t += h) { eyes.step(t, h); yaws.push(eyes.head.yaw); looks.push(eyes.eye.x) }
  const goal = .4 - REST, steps = yaws.slice(1).map((v, i) => v - yaws[i]), top = max(...steps)
  assert.ok(min(...steps) >= 0 && max(...yaws) <= goal + 1e-6 && yaws.at(-1) > goal - .01)
  assert.ok(steps.findIndex(v => v > .9 * top) > 10, '一开始就转得飞快')
  assert.ok(max(...steps.slice(1).map((v, i) => abs(v - steps[i]))) < .2 * top, '忽快忽慢')
  const hops = looks.slice(240).filter((v, i, list) => i && abs(v - list[i - 1]) > .15).length
  assert.ok(hops > 5, '眼珠定住了')
  assert.ok(max(...looks.slice(240).map(abs)) < 4, '盯着一处时眼珠不该跑远')
})

test('现成的表情翻到她脸上都在画得出来的范围里，左右不弄反，做完收得干干净净', () => {
  const most = { browL: 24, browR: 24, knitL: 1.6, knitR: 1.6, lidL: 1, lidR: 1, arc: 1, pupil: .2, lift: 30, wide: 16, open: 46, round: 1, side: 8, skew: 6 }
  for (const name in recipes) {
    const act = performer(dice(3)), { seconds: [move, hold] } = recipes[name]
    act.play(name)
    // 眉眼和嘴角自己的小动静关掉，只看这个表情。
    const list = Array.from({ length: 300 }, () => faceOf(act.step(1 / 60, moods.neutral, 0)))
    for (const f of list) for (const key in f) assert.ok(abs(f[key]) <= most[key], `${name} 的 ${key} 到了 ${f[key]}`)
    assert.ok(Object.values(list[Math.round(60 * (move + hold / 2))]).some(v => abs(v) > .3), name + ' 看不出来')
    assert.ok(Object.values(list.at(-1)).every(v => abs(v) < 1e-9), name + ' 没收干净')
  }
  const wink = faceOf(recipes.wink.shapes)
  assert.ok(wink.lidL === 1 && wink.lidR < .1, '眨的是左眼')
})

// 真的时间线和她的反应接在一起，和 stage.mjs 里一样推进。
function together(seed, activity = 'idle') {
  const show = player(activity, { random: dice(seed) }), her = company({ random: dice(seed + 100) })
  const run = (seconds, mouse) => Array.from({ length: Math.round(seconds * 30) }, (_, i) => {
    if (mouse) her.point(mouse(i / 30))
    show.advance(1 / 30)
    her.advance(1 / 30, show.free, show.lull)
    show.steady(her.absorbed)
    if (her.engaged) show.hush()
    else if (her.stroked && !show.free) show.touch()
    return { ...her.dress(show.frame()), small: show.small, lull: show.lull, doing: her.doing }
  })
  return { show, her, run }
}
// 前后两张之间，身上哪一处变得最多。
const jump = list => max(...list.slice(1).map((p, i) => apart(p, list[i])))

test('站着手上没事时眼神才归她自己，做小动作、忙任务和换场时都让开', () => {
  const show = player('idle', { random: dice(5) }), step = seconds => { for (let i = 0; i < seconds * 30; i++) show.advance(1 / 30) }
  step(3)
  assert.ok(show.free)
  show.request({ activity: 'stretch', manual: true })
  step(2)
  assert.equal(show.small, 'stretch')
  assert.ok(!show.free)
  step(9)
  assert.ok(show.free)
  show.request({ activity: 'draw' })
  for (let i = 0; i < 12; i++) { step(.5); assert.ok(!show.free) }
  show.request({ activity: 'idle' })
  step(12)
  assert.ok(show.free)
})

test('小动作做到一半被摸头，手顺势放下，一处也不突然跳', () => {
  for (const name of ['stretch', 'tidy', 'curtsy', 'bubbles']) {
    const { show, run } = together(5)
    run(2)
    show.request({ activity: name, manual: true })
    const list = run(3)
    assert.equal(list.at(-1).small, name)
    list.push(...run(4, rub))
    assert.equal(list.at(-1).small, null)
    assert.ok(list.at(-1).delight > .9, '摸的那一下她也认得出')
    assert.ok(jump(list) < .2, `${name} 一下变了 ${jump(list)}`)
  }
})

test('陪着你时不来小动作，等你走了再重新等', () => {
  const { her, run } = together(5)
  assert.ok(run(190, rub).every(({ small }) => !small))
  her.point(null)
  assert.ok(run(55).every(({ small }) => !small), '刚走就来小动作')
  assert.ok(run(140).some(({ small }) => small))
})

test('逗个不停，每样都来不及做完，哪一处也不会一下子跳过去。停手以后站回平时的样子', () => {
  const random = dice(11), pick = list => list[Math.floor(random() * list.length)]
  const { show, her, run } = together(7), list = run(1)
  for (let i = 0; i < 60; i++) {
    if (random() < .2) show.request({ activity: pick(smallActions), manual: true })
    list.push(...run(.2 + 1.4 * random(), pick([rub, rub, near(170, 0), near(-150, 60), pass, () => null])))
  }
  assert.ok(new Set(list.map(({ doing }) => doing)).size > 3 && list.some(({ small }) => small))
  assert.ok(jump(list) < .2, `一下变了 ${jump(list)}`)
  her.point(null)
  run(40)
  while (her.doing !== 'rest' || show.small) run(1)
  assert.ok(apart(run(3).at(-1), show.frame()) < .01)
})

test('一心看着鼠标时站稳了不开始下一段，不看了接着动', () => {
  const { show, her, run } = together(5)
  while (!show.lull) run(1 / 30)
  // 每隔几秒换一边动，她一直有兴趣看。
  const list = run(6, s => near(s % 3 < 1.5 ? 150 : -150, 20)(s))
  const looking = list.filter(({ doing }) => doing === 'watching')
  assert.ok(looking.length > 90)
  assert.ok(looking.every(({ lull }) => lull > 0), '看着看着自己换了条腿')
  her.point(null)
  assert.ok(run(12).some(({ lull }) => lull === 0))
})
