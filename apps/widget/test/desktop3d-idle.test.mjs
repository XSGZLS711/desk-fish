/**
 * 三维待机的规矩：平时几乎不动，闲上一到三分钟才来一个小动作，有事随时放下。
 * 时钟手动推进，随机数用固定的数列。不需要三维素材，不开窗口，不连接桥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { player } from '../desktop3d/player.mjs'
import { isSmall, previewArg, previews, sceneOf, smallActions } from '../desktop3d/routine.mjs'
import { swaying } from '../desktop3d/sway.mjs'
import { IDLE_ACTIONS } from '../lib/sprites.mjs'

const dice = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647
const advance = (show, time) => { for (let i = 0; i < Math.round(time * 30); i++) show.advance(1 / 30) }
const doing = (name, time, seed = 5) => {
  const show = player(name, { random: dice(seed) })
  while (!show.small) show.advance(1 / 30)
  advance(show, time)
  assert.equal(show.small, name)
  return show
}

test('待机只用计划里的小动作，编了号的大动作一个都不在里面', () => {
  assert.deepEqual(smallActions, ['glance', 'ear', ...IDLE_ACTIONS])
  for (const name of smallActions) {
    assert.doesNotMatch(previews[name], /^\d/)
    assert.equal(sceneOf(name), 'quiet')
    assert.equal(previewArg(['--preview=' + name]), name)
  }
  for (const [name, title] of Object.entries(previews)) if (/^\d/.test(title)) assert.equal(isSmall(name), false, title)
})

// 站着时可以变的量，和各自最多离开原位多远。没写在这里的，平时一点也不许动。
const loose = {
  breath: 1.7, close: 1.01, gaze: 3.2, down: .06, tiltX: .06, tiltY: .11, tiltZ: .1,
  shift: .2, push: .03, hipX: .04, hipY: .05, lean: .03, twist: .12, bend: .04, heelL: .14, heelR: .14, shrugL: .16, shrugR: .16,
  hangLX: .09, hangLY: .04, hangLZ: .16, hangRX: .09, hangRY: .04, hangRZ: .16, swayX: .19, swayY: .02, swayZ: .02, turning: .11,
  fistL: .25, fistR: .25, claspL: 1.01, claspR: 1.01, behindL: 1.01, behindR: 1.01,
  hairX: .03, hairY: .03, hairZ: .04, tipX: .01, tipY: .01, tipZ: .01, tuftX: .01, tuftZ: .01, finL: .01, finR: .01,
  skirtX: .01, skirtY: .01, skirtZ: .01, flare: .01,
}

test('平时只有呼吸、眨眼、偶尔换个视线和重心，身子一直轻轻摇着，幅度小，动得慢', () => {
  for (const seed of [7, 40]) {
    const neutral = idleMotion(0, -Infinity, { seed }), blinks = []
    let last
    for (let i = 0; i < 240 * 30; i++) {
      const p = idleMotion(2 + i / 30, -Infinity, { seed })
      for (const key in p) {
        if (key in loose) assert.ok(Math.abs(p[key] - neutral[key]) < loose[key], `${key} 离开原位 ${p[key] - neutral[key]}`)
        else assert.deepEqual(p[key], neutral[key], key)
      }
      if (last) {
        // 换重心、换站姿都要一两秒，不是猛地一晃。
        for (const key of ['shift', 'heelL', 'heelR']) assert.ok(Math.abs(p[key] - last[key]) < .009, key + ' 动得太快')
        for (const key of ['tiltX', 'tiltY', 'tiltZ', 'twist']) assert.ok(Math.abs(p[key] - last[key]) < .006, key + ' 动得太快')
        for (const key of ['claspL', 'claspR', 'behindL', 'behindR']) assert.ok(Math.abs(p[key] - last[key]) < .045, key + ' 动得太快')
        if (p.close > .5 && last.close <= .5) blinks.push(i / 30)
      }
      last = p
    }
    const gaps = blinks.slice(1).map((at, i) => at - blinks[i])
    assert.ok(gaps.length > 40 && Math.max(...gaps) - Math.min(...gaps) > 4)
  }
})

test('身子的摇晃不会停住，也看不出在循环：一分半钟里找不到一段和前面重样', () => {
  const keys = ['shift', 'hipY', 'twist', 'bend', 'tiltX', 'tiltZ'], step = .1
  for (const seed of [3, 14]) {
    const curve = Array.from({ length: 1800 }, (_, i) => { const p = swaying(i * step, seed); return keys.map(key => p[key]) })
    const size = keys.map((_, k) => Math.max(...curve.map(at => Math.abs(at[k]))))
    // 每个量差多少，按它自己的幅度算，取差得最多的那个。
    const apart = (a, b) => Math.max(...keys.map((_, k) => Math.abs(a[k] - b[k]) / size[k]))
    for (let i = 0; i + 20 < curve.length; i++) {
      assert.ok(Math.max(...curve.slice(i, i + 21).map(at => apart(at, curve[i]))) > .05, `种子 ${seed}，第 ${i * step} 秒起两秒没动`)
    }
    for (let lag = 40; lag <= 900; lag++) {
      let most = 0
      for (let i = 0; i < 900; i++) most = Math.max(most, apart(curve[i], curve[i + lag]))
      assert.ok(most > .3, `种子 ${seed}，每 ${lag * step} 秒重复一次`)
    }
  }
})

test('换重心时各部位先后动：胯先走，胸口、头、左手、右手依次跟上', () => {
  // 摇晃一直都在，减掉它才看得出是哪一刻开始换的。
  const at = t => { const p = idleMotion(t, -Infinity, { seed: 7 }), drift = swaying(t, 7); return key => p[key] - drift[key] }
  const order = ['shift', 'twist', 'tiltZ', 'hangLZ', 'hangRZ'], same = (a, b) => Math.abs(a - b) < 1e-9
  let from = 40
  while (same(at(from + 1 / 30)('shift'), at(from)('shift'))) from += 1 / 30
  const rest = at(from), began = order.map(key => {
    let t = from
    while (same(at(t)(key), rest(key))) t += 1 / 60
    return t - from
  })
  began.slice(1).forEach((t, i) => assert.ok(t > began[i] + .05, `${order[i + 1]} 在第 ${t} 秒动，没有比 ${order[i]} 晚`))
  assert.ok(began.at(-1) < 1.1)
})

test('三种站姿轮流换：手多半垂着，隔一阵叠到身前或背到身后，每次都先放下来再换', () => {
  const total = { rest: 0, clasp: 0, behind: 0 }
  for (let seed = 0; seed < 20; seed++) {
    const turns = [], step = .25
    for (let t = 2; t < 200; t += step) {
      const { claspL, claspR, behindL, behindR } = idleMotion(t, -Infinity, { seed })
      assert.ok(Math.max(claspL, claspR) === 0 || Math.max(behindL, behindR) === 0, '一只手叠着，一只手背着')
      const now = claspL + claspR > 1 ? 'clasp' : behindL + behindR > 1 ? 'behind' : 'rest'
      total[now]++
      if (now === turns.at(-1)?.now) turns.at(-1).long += step
      else turns.push({ now, long: step })
    }
    assert.equal(turns[0].now, 'rest')
    turns.slice(1, -1).forEach(({ now, long }, i) => {
      if (now === 'rest') return
      assert.equal(turns[i].now, 'rest', '没有先把手放下来')
      assert.ok(long > 6.5 && long < 14, `${now} 了 ${long} 秒`)
    })
  }
  const all = total.rest + total.clasp + total.behind
  assert.ok(total.rest > .5 * all && total.clasp > .15 * all && total.behind > .1 * all, JSON.stringify(total))
})

test('手叠着或背着时只来不用手的小动作，手留在原处。要用手的等手放下来才做，做完还是原来的站姿', () => {
  const show = player('idle', { random: dice(17) }), held = p => [p.claspL, p.claspR, p.behindL, p.behindR]
  const handy = ['curtsy', 'look', 'stretch', 'yawn'], kinds = { free: new Set(), busy: new Set() }
  let frames = 0, place
  for (let i = 0; i < 4 * 3600 * 10; i++) {
    show.advance(.1)
    const name = show.small
    if (!name && !frames) continue
    const now = held(show.frame())
    if (!name) {
      if (place) assert.deepEqual(now, place, '做完以后手换了地方')
      frames = 0
      place = null
      continue
    }
    if (!frames) {
      kinds[Math.max(...now) > .5 ? 'busy' : 'free'].add(name)
      if (handy.includes(name)) assert.ok(Math.max(...now) < .05, name + ' 开始时手还没放下来 ' + now)
    }
    // 开始时正换到一半的，两秒多换完，之后一直留在那里。
    if (++frames === 24) place = now
    if (place) assert.deepEqual(now, place, name + ' 做到一半手换了地方')
  }
  assert.deepEqual([...kinds.busy].sort(), ['bubbles', 'ear', 'glance'])
  assert.deepEqual([...kinds.free].filter(name => handy.includes(name)).sort(), handy)
})

test('闲上一到三分钟来一个小动作，七个都会轮到，不会连着来两次同样的', () => {
  const show = player('idle', { random: dice(11) })
  const seen = []
  let quiet = 0, last = null
  for (let i = 0; i < 60 * 60 * 10; i++) {
    show.advance(.1)
    if (show.small && !last) {
      assert.ok(quiet > 59.9 && quiet < 180.2, '隔了 ' + quiet)
      assert.notEqual(show.small, seen.at(-1))
      seen.push(show.small)
    }
    quiet = show.small ? 0 : quiet + .1
    last = show.small
  }
  assert.ok(seen.length > 20)
  assert.deepEqual([...new Set(seen)].sort(), [...smallActions].sort())
})

test('闲着两小时，她一直空手站着，不画画、不睡觉，也不拿出任何任务道具', () => {
  const show = player('idle', { random: dice(23) })
  for (let i = 0; i < 2 * 3600 * 4; i++) {
    show.advance(.25)
    const p = show.frame()
    assert.equal(show.activity, 'idle')
    assert.equal(show.moving, false)
    assert.equal(p.quiet, 1)
    assert.ok(!p.script && !p.phone && !p.laptop)
    assert.ok(Object.keys(p.bed ?? {}).every(key => ['hand', 'cover', 'scrub', 'yawn'].includes(key)))
  }
})

test('小动作做到一半，点按、留言和任务都马上接过去，剩下的不再接着做', () => {
  for (const name of smallActions) for (const part of [.2, .5, .8]) {
    const show = doing(name, seconds(name) * part)
    show.touch()
    assert.equal(show.small, null)
    advance(show, .6)
    assert.ok(show.frame().look > .9, name)
    for (let i = 0; i < 55 * 30; i++) { show.advance(1 / 30); assert.equal(show.small, null, name) }
    for (const activity of ['message', 'browse', 'translate', 'sleep', 'confirm']) {
      const next = doing(name, seconds(name) * part)
      next.request({ activity, manual: true })
      next.advance(1 / 30)
      assert.equal(next.small, null)
      assert.equal(next.moving, activity !== 'confirm')
      advance(next, 8)
      assert.equal(next.activity, activity)
      assert.equal(next.frame().foam, undefined)
    }
  }
})

test('有任务时不计时，做完回来重新等，暂停期间也不会攒着一起补', () => {
  const show = player('idle', { random: dice(41) })
  advance(show, 55)
  show.request({ activity: 'browse', manual: true })
  for (let i = 0; i < 600 * 10; i++) { show.advance(.1); assert.equal(show.small, null) }
  show.request({ activity: 'idle', manual: true })
  for (let i = 0; i < 58 * 10; i++) { show.advance(.1); assert.equal(show.small, null) }
  let wait = 0
  while (!show.small) { show.advance(.1); wait += .1 }
  assert.ok(wait < 130)
})

test('做到一半被叫走，马上又没事了，手放下就不再抬起来补做，也重新等一到三分钟', () => {
  const lifted = p => Math.max(p.riseL, p.riseR, p.visor, p.pinchL, p.pinchR, p.bed?.hand ?? 0) * (1 - (p.travel?.arms ?? 0))
  for (const name of smallActions) for (const activity of ['browse', 'message', 'translate']) for (const gone of [.1, .5, .9]) {
    const show = doing(name, seconds(name) * .4)
    show.request({ activity })
    advance(show, gone)
    show.request({ activity: 'idle' })
    let last = lifted(show.frame())
    // 手四秒里就放下了，那之后隔五分之一秒看一眼，看满一分钟。
    for (let t = 0; t < 60; t += t < 4 ? 1 / 30 : .2) {
      show.advance(t < 4 ? 1 / 30 : .2)
      const now = lifted(show.frame())
      assert.ok(now < last + 1e-6, `${name} ${activity} ${gone} 又抬手 ${last} ${now}`)
      assert.equal(show.small, null)
      assert.equal(show.activity, 'idle')
      last = now
    }
    assert.equal(show.moving, false)
  }
  const waiting = player('idle', { random: () => 0 })
  advance(waiting, 59)
  waiting.request({ activity: 'browse' })
  advance(waiting, .3)
  waiting.request({ activity: 'idle' })
  for (let i = 0; i < 59 * 30; i++) { waiting.advance(1 / 30); assert.equal(waiting.small, null) }
})

test('打断时从手上那一刻接起，前后两帧几乎没有差别，再顺势放下', () => {
  for (const name of smallActions) for (const part of [.15, .4, .65, .9]) for (const next of ['tap', 'confirm', 'browse']) {
    const show = doing(name, seconds(name) * part)
    show.advance(1 / 30)
    const before = show.frame()
    if (next === 'tap') show.touch()
    else show.request({ activity: next, manual: true })
    const after = show.frame()
    for (const key in before) if (typeof before[key] === 'number') {
      assert.ok(Math.abs((after[key] ?? 0) - before[key]) < 1e-6, `${name} ${part} ${next} ${key}`)
    }
  }
})

test('试播把七个小动作依次做一遍再回到发呆，单看只做点名的那一个', () => {
  const show = player(previewArg(['--preview=idling']), { random: dice(3) })
  const seen = []
  for (let i = 0; i < 75 * 30; i++) {
    show.advance(1 / 30)
    if (show.small && show.small !== seen.at(-1)) seen.push(show.small)
    assert.equal(show.activity, 'idle')
  }
  assert.deepEqual(seen, smallActions)
  assert.equal(show.small, null)
  const one = doing('curtsy', 2)
  one.request({ activity: 'curtsy' })
  advance(one, seconds('curtsy') - 2.2)
  assert.equal(one.small, 'curtsy')
  advance(one, 30)
  assert.equal(one.small, null)
  one.request({ activity: 'yawn', manual: true })
  advance(one, 2)
  assert.equal(one.small, 'yawn')
})

test('每个小动作从发呆的样子开始，也回到发呆的样子，表情和手的量都在范围里', () => {
  const span = ['close', 'smile', 'delight', 'notice', 'yawn', 'round', 'parted', 'laugh', 'visor', 'tear', 'pinchL', 'pinchR', 'riseL', 'riseR']
  for (const name of smallActions) {
    const end = seconds(name), at = t => idleMotion(20 + t, -Infinity, { act: { name, t }, since: t, seed: 3 })
    // after 是做完以后几秒，不给就当没做过。做小动作时不换站姿，做完从停下的地方接着数。
    const rest = (t, after) => idleMotion(20 + t, -Infinity, { since: 20 + t, stand: 20 + Math.max(0, t - end), seed: 3, done: after === undefined ? null : { name, t: after } })
    const same = (a, b, when) => {
      for (const key in a) if (typeof a[key] === 'number' && key !== 'close') assert.ok(Math.abs(a[key] - (b[key] ?? 0)) < .001, `${name} ${when} ${key} ${a[key]} ${b[key]}`)
    }
    same(at(0), rest(0), '开始时')
    // 刚做完时手臂和发梢还在轻轻晃，发呆时接着晃完，不会一下子定住。一秒半以后和没做过一样。
    same(at(end), rest(end, 0), '做完时')
    same(rest(end + 1.5, 1.5), rest(end + 1.5), '停稳后')
    for (let t = 0; t < seconds(name); t += 1 / 30) {
      const p = at(t)
      for (const key of span) if (p[key] !== undefined) assert.ok(p[key] >= -1e-9 && p[key] <= 1, `${name} ${t.toFixed(2)} ${key} ${p[key]}`)
      for (const value of Object.values(p.bed ?? {})) assert.ok(Math.abs(value) <= 1)
    }
  }
})

test('泡泡一个个从嘴边吹大再飘走，破掉以后不留在画面上。被打断时立刻破掉', () => {
  const at = t => idleMotion(20 + t, -Infinity, { act: { name: 'bubbles', t }, since: t }).foam
  let most = 0
  for (let t = 0; t < seconds('bubbles'); t += 1 / 30) {
    most = Math.max(most, at(t).length)
    for (const b of at(t)) {
      assert.ok([b.r, b.hold, b.burst, b.x, b.y, b.z].every(Number.isFinite))
      assert.ok(b.hold > 0 || b.y > .2)
    }
  }
  assert.ok(most > 1 && most <= 4)
  assert.equal(at(0).length + at(8).length, 0)
  const show = doing('bubbles', 4)
  assert.ok(show.frame().foam.some(b => !b.burst))
  show.touch()
  advance(show, .3)
  assert.ok((show.frame().foam ?? []).every(b => b.burst === 1))
  advance(show, .6)
  assert.equal(show.frame().foam, undefined)
})
