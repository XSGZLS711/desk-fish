/**
 * 三维待机的规矩：平时照真人的样子站着，歇几秒、换条腿或者往旁边看看，闲上一到三分钟才来一个小动作，有事随时放下。
 * 时钟手动推进，随机数用固定的数列。不需要三维素材，不开窗口，不连接桥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { enact, length } from '../desktop3d/enact.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { player } from '../desktop3d/player.mjs'
import { isSmall, previewArg, previews, sceneOf, smallActions } from '../desktop3d/routine.mjs'
import { turnAt } from '../desktop3d/sway.mjs'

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
  assert.deepEqual(smallActions, ['glance', 'ear', 'stretch', 'yawn', 'curtsy', 'bubbles', 'look', 'foot', 'akimbo', 'tidy'])
  for (const name of smallActions) {
    assert.doesNotMatch(previews[name], /^\d/)
    assert.equal(sceneOf(name), 'quiet')
    assert.equal(previewArg(['--preview=' + name]), name)
  }
  for (const [name, title] of Object.entries(previews)) if (/^\d/.test(title)) assert.equal(isSmall(name), false, title)
})

// 站着时可以变的量，和各自最多离开原位多远。没写在这里的，平时一点也不许动。手臂的几组左右一样，后面配上 L、R 和 X、Y、Z。
const sided = { wrist: .12, elbow: .08, palm: .28 }
const loose = {
  breath: 1.7, close: 1.01, tiltX: .45, tiltY: 1, tiltZ: .26,
  shift: .3, push: .14, squat: .04, hipX: .09, hipY: .22, hipZ: .1, lean: .14, twist: .4, bend: .16, shrugL: .32, shrugR: .32,
  fistL: .1, fistR: .1, claspL: 1.01, claspR: 1.01, behindL: 1.01, behindR: 1.01,
  hairX: .07, hairY: .22, hairZ: .08, tipX: .03, tipY: .03, tipZ: .02, tuftX: .09, tuftZ: .05, finL: .03, finR: .03,
  ...Object.fromEntries(['L', 'R'].flatMap(side => [
    ...Object.entries(sided).flatMap(([part, most]) => ['X', 'Y', 'Z'].map(axis => [part + side + axis, most])),
    ...['Index', 'Middle', 'Ring', 'Little'].flatMap(name => [1, 2].map(joint => ['curl' + side + name + joint, 95])),
  ])),
}

test('平时只是站着：呼吸、眨眼、换换脚、偶尔看看别处，手不举起来，也不会忽然一跳', () => {
  for (const seed of [7, 40]) {
    const neutral = idleMotion(0, -Infinity, { seed }), blinks = []
    let last
    for (let i = 0; i < 240 * 30; i++) {
      const p = idleMotion(2 + i / 30, -Infinity, { seed })
      for (const key in p) {
        if (typeof p[key] !== 'number') continue
        if (key in loose) assert.ok(Math.abs(p[key] - neutral[key]) < loose[key], `${key} 离开原位 ${p[key] - neutral[key]}`)
        else assert.equal(p[key], neutral[key], key)
      }
      if (last) {
        // 一段接一段时不能跳。头转得最快，三十分之一秒画面上也只走三四个像素。
        for (const [most, ...keys] of [[.03, 'shift', 'push', 'hipY', 'hipZ', 'twist', 'bend', 'lean', 'wristLX', 'wristLY', 'wristLZ', 'wristRX', 'wristRY', 'wristRZ'], [.045, 'tiltX', 'tiltZ', 'claspL', 'claspR', 'behindL', 'behindR'], [.09, 'tiltY']]) {
          for (const key of keys) assert.ok(Math.abs(p[key] - last[key]) < most, `${key} 一下动了 ${p[key] - last[key]}`)
        }
        if (p.close > .5 && last.close <= .5) blinks.push(i / 30)
      }
      last = p
    }
    const gaps = blinks.slice(1).map((at, i) => at - blinks[i])
    assert.ok(gaps.length > 40 && Math.max(...gaps) - Math.min(...gaps) > 4)
  }
})

test('身子不会定住三秒，也看不出在循环：一分半钟里找不到一段和前面重样', () => {
  const keys = ['shift', 'hipY', 'twist', 'bend', 'tiltX', 'tiltY'], step = .1
  for (const seed of [3, 14]) {
    const neutral = idleMotion(0, -Infinity, { seed })
    const curve = Array.from({ length: 1800 }, (_, i) => { const p = idleMotion(3 + i * step, -Infinity, { seed }); return keys.map(key => p[key] - neutral[key]) })
    // 画面上大约挪了几个像素：头和胸口离腰越远，转同样的角度挪得越多。
    const pixels = [38, 14, 14, 60, 30, 34], apart = (a, b) => Math.max(...pixels.map((size, k) => size * Math.abs(a[k] - b[k])))
    for (let i = 0; i + 30 < curve.length; i++) {
      assert.ok(Math.max(...curve.slice(i, i + 31).map(at => apart(at, curve[i]))) > .4, `种子 ${seed}，第 ${i * step} 秒起三秒没动`)
    }
    for (let lag = 40; lag <= 900; lag++) {
      let most = 0
      for (let i = 0; i < 900; i++) most = Math.max(most, apart(curve[i], curve[i + lag]))
      assert.ok(most > 5, `种子 ${seed}，每 ${lag * step} 秒重复一次`)
    }
  }
})

test('站几秒、动一段、再站几秒：两段之间一定歇着，歇够换手的工夫，同一段不会连着来', () => {
  for (let seed = 0; seed < 60; seed++) {
    let last, still = 0, all = 0
    for (let t = 0; t < 1200;) {
      const { from, start, to, name } = turnAt(t, seed)
      assert.ok(Math.abs(from - t) < .02, `${from} ${t}`)
      assert.ok(start - from > 2.2 && start - from < 7, `歇了 ${start - from} 秒`)
      assert.ok(Math.abs(to - start - length(name)) < 1e-6)
      assert.notEqual(name, last)
      still += start - from
      all += to - from
      last = name
      t = to + .01
    }
    assert.ok(still / all > .2 && still / all < .4, '歇着的占 ' + still / all)
  }
})

test('每一段真人的动作都从站直开始、回到站直，左右翻过来只是换边', () => {
  const back = { L: 'R', R: 'L' }, swap = key => key.replace(/^(shrug|step|heel|turn|wrist|elbow|palm|curl|raise|brow)([LR])/, (_, part, side) => part + back[side])
  const signed = /^(shift|hipY|hipZ|twist|bend|tiltY|tiltZ|eyeY|step.X|turn.)$/
  const names = new Set([...Array.from({ length: 40 }, (_, seed) => turnAt(0, seed).name), 'stretch', 'yawn', 'look', 'foot', 'akimbo', 'tidy', 'giggle'])
  assert.equal(names.size, 18)
  for (const name of names) {
    const end = length(name)
    for (const t of [0, .001, end - .001, end, end + 1]) for (const [key, value] of Object.entries(enact(name, t))) assert.ok(Math.abs(value) < .01, `${name} ${t} ${key} ${value}`)
    const plain = enact(name, .43 * end), other = enact(name, .43 * end, { flip: true })
    for (const key in plain) assert.ok(Math.abs(plain[key] - (signed.test(key) ? -1 : 1) * other[swap(key)]) < 1e-9, `${name} ${key}`)
  }
})

test('手不钉在身侧：平时的每一段里，身子动的时候两只手都跟着挪', () => {
  const names = new Set(Array.from({ length: 40 }, (_, seed) => turnAt(0, seed).name))
  for (const name of names) {
    const path = Array.from({ length: Math.floor(length(name) * 10) }, (_, i) => enact(name, i / 10)), reach = key => { const at = path.map(o => o[key] ?? 0); return Math.max(...at) - Math.min(...at) }
    for (const side of ['L', 'R']) assert.ok(Math.hypot(...['X', 'Y', 'Z'].map(axis => reach('wrist' + side + axis))) > .035, `${name} ${side} ${Math.hypot(...['X', 'Y', 'Z'].map(axis => reach('wrist' + side + axis)))}`)
  }
})

test('往旁边看时多半眼睛先到，头再转过去，胸口跟着转一小半，胯更少', () => {
  const early = [], chest = [], hips = [], middle = list => list.slice().sort((a, b) => a - b)[list.length >> 1]
  for (const name of new Set(Array.from({ length: 40 }, (_, seed) => turnAt(0, seed).name))) {
    const path = Array.from({ length: Math.floor(length(name) * 30) }, (_, i) => enact(name, i / 30)), at = (i, key) => path[Math.max(0, Math.min(path.length - 1, i))][key] ?? 0
    for (let i = 15; i < path.length - 45; i++) {
      // 前面站定了半秒，随后一秒里头转出去一大截，才算看了一次。
      const turned = at(i + 30, 'tiltY') - at(i, 'tiltY')
      if (Math.abs(turned) < .3 || Math.abs(at(i, 'tiltY') - at(i - 15, 'tiltY')) > .03 || Math.abs(at(i + 3, 'tiltY') - at(i, 'tiltY')) < .02) continue
      const way = Math.sign(turned)
      const fastest = key => { let most = 0, when = 0; for (let k = -6; k < 40; k++) { const v = way * (at(i + k + 1, key) - at(i + k, key)); if (v > most) { most = v; when = k } } return when }
      early.push((fastest('eyeY') - fastest('tiltY')) / 30)
      chest.push(way * (at(i + 40, 'twist') - at(i, 'twist')) / Math.abs(turned))
      hips.push(way * (at(i + 40, 'hipY') - at(i, 'hipY')) / Math.abs(turned))
      i += 60
    }
  }
  assert.ok(early.length >= 8, '只看了 ' + early.length + ' 次')
  assert.ok(middle(early) < 0, '眼睛比头早 ' + -middle(early) + ' 秒')
  assert.ok(middle(chest) > .2 && middle(chest) < .6, '胸口转了头的 ' + middle(chest))
  assert.ok(middle(hips) < .7 * middle(chest), '胯转了头的 ' + middle(hips))
})

test('三种站姿轮流换：手多半垂着，隔一阵叠到身前或背到身后，每次都先放下来再换', () => {
  const total = { rest: 0, clasp: 0, behind: 0 }
  for (let seed = 0; seed < 20; seed++) {
    const turns = [], step = .25
    for (let t = 2; t < 400; t += step) {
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
      assert.ok(long > 6.5 && long < 28, `${now} 了 ${long} 秒`)
    })
  }
  const all = total.rest + total.clasp + total.behind
  assert.ok(total.rest > .5 * all && total.clasp > .1 * all && total.behind > .08 * all, JSON.stringify(total))
})

test('手叠着或背着时只来不用手的小动作，手留在原处。要用手的等手放下来才做，做完还是原来的站姿', () => {
  const show = player('idle', { random: dice(17) }), held = p => [p.claspL, p.claspR, p.behindL, p.behindR]
  const handy = ['akimbo', 'curtsy', 'stretch', 'tidy', 'yawn'], kinds = { free: new Set(), busy: new Set() }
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
  assert.deepEqual([...kinds.busy].sort(), ['bubbles', 'ear', 'foot', 'glance', 'look'])
  assert.deepEqual([...kinds.free].filter(name => handy.includes(name)).sort(), handy)
})

test('闲上一到三分钟来一个小动作，十个都会轮到，不会连着来两次同样的', () => {
  const show = player('idle', { random: dice(11) })
  const seen = []
  let quiet = 0, last = null
  for (let i = 0; i < 100 * 60 * 10; i++) {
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
  const lifted = p => Math.max(p.raiseL, p.raiseR, p.pinchL, p.pinchR, p.bed?.hand ?? 0) * (1 - (p.travel?.arms ?? 0))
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
      // 垂着的手也会轻轻动一动，抬起不到百分之二看不出来。
      assert.ok(now < Math.max(last, .02) + 1e-6, `${name} ${activity} ${gone} 又抬手 ${last} ${now}`)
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

test('试播把十个小动作依次做一遍再回到发呆，单看只做点名的那一个', () => {
  const show = player(previewArg(['--preview=idling']), { random: dice(3) })
  const seen = []
  for (let i = 0; i < 90 * 30; i++) {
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
  const span = ['close', 'smile', 'delight', 'notice', 'yawn', 'round', 'parted', 'laugh', 'tear', 'pinchL', 'pinchR', 'raiseL', 'raiseR']
  const numbers = p => Object.fromEntries(Object.entries(p).filter(([key, value]) => typeof value === 'number' && key !== 'close'))
  for (const name of smallActions) {
    // 从发呆里自己开始、自己做完，每六十分之一秒看一眼，开始、做完和停稳都不能跳。
    const show = player('idle', { random: dice(5) })
    advance(show, 7)
    show.request({ activity: name, manual: true })
    let last = numbers(show.frame()), started = 0, after = 0
    while (after < 2) {
      show.advance(1 / 60)
      const now = show.frame(), doing = show.small === name
      for (const [key, value] of Object.entries(numbers(now))) {
        const most = /^curl/.test(key) ? 9 : /^(gaze|start)$/.test(key) ? 2.2 : key === 'leap' ? .2 : .13
        assert.ok(Math.abs(value - (last[key] ?? 0)) < most, `${name} ${key} 一下动了 ${value - (last[key] ?? 0)}`)
      }
      for (const key of span) if (now[key] !== undefined) assert.ok(now[key] >= -.02 && now[key] <= 1.02, `${name} ${key} ${now[key]}`)
      for (const value of Object.values(now.bed ?? {})) assert.ok(Math.abs(value) <= 1)
      last = numbers(now)
      if (doing) started += 1 / 60
      else if (started) after += 1 / 60
    }
    assert.ok(Math.abs(started - seconds(name)) < .04, `${name} 做了 ${started} 秒`)
    // 停稳以后和站直时一样，只剩呼吸和站着的那一点晃。
    const neutral = numbers(idleMotion(0, -Infinity))
    for (const key in last) if (key !== 'breath') assert.ok(Math.abs(last[key] - neutral[key]) < (/^curl/.test(key) ? .01 : /^shrug/.test(key) ? .26 : .12), `${name} 停稳后 ${key} ${last[key]} ${neutral[key]}`)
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
