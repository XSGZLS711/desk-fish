/**
 * 闲下来以后她自己找的事：什么缘由做什么、多久一次、真实活动来了怎么让开。
 * 用虚构的桥状态、可控时钟和固定的随机数，动作由真实的播放器演。不读模型，不开窗口，不连接桥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { widgetDesk } from '../desktop3d/widget.mjs'
import { createLeisure } from '../desktop3d/leisure.mjs'
import { player } from '../desktop3d/player.mjs'

const origin = Date.UTC(2026, 11, 22, 4), second = 1000, minute = 60 * second
const iso = ms => new Date(ms).toISOString()
const clock = { wakeAt: iso(origin - 180 * minute), bedAt: iso(origin + 600 * minute) }
function seeded(seed = 7) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

// 每五秒读一次桥，到点的事另外补一次，和主进程的安排相同。画面按每秒 30 帧推进。
function scene({ random = () => .5, show = null, life = clock } = {}) {
  const desk = widgetDesk({ random })
  const log = []
  let now = origin, poll = origin, world = {}
  function status() {
    const { state = 'awake', live, pending = 0, offline } = world
    if (offline) return null
    return { ok: true, at: iso(now), inbox: { pending },
      fish: { state, live: live && { since: iso(now), at: iso(now), ...live } } }
  }
  function update(json) {
    const before = desk.pastime
    const message = desk.update({ enabled: true, json, now, clock: life, ...world.options })
    if (message?.command) show?.request(message.command)
    if (desk.pastime !== before) log.push([(now - origin) / minute, desk.pastime])
    return message
  }
  return {
    desk, log, get now() { return now },
    set(next) { world = next; return update(status()) },
    update,
    run(ms, frame) {
      const end = now + ms
      while (now < end) {
        const next = Math.min(end, poll, Math.max(now + 1, desk.dueAt), show ? now + 1000 / 30 : Infinity)
        show?.advance((next - now) / 1000)
        now = next
        if (now >= poll) { poll = now + 5 * second; update(status()) } else if (now >= desk.dueAt) update()
        frame?.()
      }
    },
    until(name, limit = 60 * minute) {
      const end = now + limit
      while (desk.pastime !== name && now < end) this.run(second)
      assert.equal(desk.pastime, name)
    },
  }
}
const watching = { live: { phase: 'watching', tool: 'bili.mjs feed' } }

test('刚看完视频先画两笔，快到睡觉时间先犯困，闲久了才打盹', () => {
  const after = scene()
  after.set(watching)
  after.run(minute)
  after.set({})
  after.run(2 * minute)
  assert.deepEqual(after.log.map(([, name]) => name), ['画小鲸鱼', null])

  const late = scene({ life: { ...clock, bedAt: iso(origin + 30 * minute) } })
  late.run(4 * minute)
  assert.deepEqual(late.log.map(([, name]) => name), ['打个盹', '抱着小鲸鱼坐一会儿', null])

  const day = scene({ life: null })
  day.run(19 * minute)
  assert.ok(day.log.length && day.log.every(([, name]) => name !== '打个盹'), '没有作息时，刚闲下来不犯困')
  day.until('打个盹')
})

test('一整天里隔几分钟才换一件事，发呆仍是主要的，也不会连着干等一刻钟', () => {
  for (const seed of [3, 11, 2026]) {
    const day = scene({ random: seeded(seed) })
    day.run(540 * minute)
    let busy = 0
    const names = new Set()
    day.log.reduce(([at, name], [next, following]) => {
      if (name) { busy += next - at; names.add(name) } else assert.ok(next - at < 15, '第 ' + at + ' 分钟起一直在发呆')
      return [next, following]
    }, [0, null])
    assert.deepEqual([...names].sort(), ['打个盹', '抱着小鲸鱼坐一会儿', '画小鲸鱼'].sort())
    assert.ok(busy > 27 && busy < 135, '自己找的事占 ' + busy + ' 分钟')
  }
})

test('离线、睡着、有真实活动、等确认、出错、藏起来或切回原画时，都不自己找事', () => {
  const cases = [
    { offline: true }, { state: 'sleep' }, { state: 'busy' }, watching,
    { live: { phase: 'thinking' } }, { live: { phase: 'waiting' } }, { live: { phase: 'error' } },
    { options: { hidden: true } }, { options: { enabled: false } }, { options: { debug: 'idle' } },
    { options: { activity: 'translate' } },
  ]
  for (const world of cases) {
    const quiet = scene()
    quiet.set(world)
    quiet.run(90 * minute)
    assert.deepEqual(quiet.log, [], JSON.stringify(world))
  }
})

test('正画着、睡着或抱着鲸鱼时，留言、翻译和看视频都当场接手，画到一半的回来接着画', () => {
  const visits = {
    message: { pending: 1 }, translate: { options: { activity: 'translate' } }, browse: watching,
    confirm: { live: { phase: 'waiting', tool: 'ask_user_question' } }, idle: { offline: true },
  }
  for (const pastime of ['画小鲸鱼', '打个盹', '抱着小鲸鱼坐一会儿']) {
    for (const [activity, world] of Object.entries(visits)) {
      const show = player('idle'), home = scene({ show })
      home.until(pastime)
      home.run(9 * second)
      const message = home.set(world)
      assert.equal(home.desk.pastime, null)
      if (activity === 'message') assert.equal(message.command.chat.stage, 'read')
      else assert.equal(message.command.activity, activity)
      home.run(9 * second)
      assert.equal(show.activity, activity, pastime + ' → ' + activity)
      if (pastime !== '画小鲸鱼' || activity === 'message') continue
      home.set({})
      home.run(3 * minute)
      assert.equal(home.log.at(-2)[1], '画小鲸鱼', '回来先把没画完的画完')
    }
  }
})

test('每次都画完、举给你看过再收笔', () => {
  for (const random of [() => .2, () => .8]) {
    const show = player('idle'), home = scene({ random, show })
    home.until('画小鲸鱼')
    let shown = 0, last
    while (home.desk.pastime) {
      const p = show.frame()
      if (show.activity === 'draw' && !show.moving) {
        shown = Math.max(shown, p.script.show)
        last = p.script
      }
      home.run(1000 / 30)
    }
    assert.equal(shown, 1)
    // 收尾时纸已放平、换成新的一张，手里没有笔。
    assert.ok(last.dock > .9 && last.unclasp > .5 && !last.turning, JSON.stringify(last))
    home.run(5 * second)
    assert.equal(show.activity, 'idle')
  }
})

test('打盹先哈欠再闭眼，点她就醒来抱着鲸鱼，画画时点她只抬头', () => {
  const show = player('idle'), late = { ...clock, bedAt: iso(origin + 30 * minute) }
  const home = scene({ show, life: late })
  home.until('打个盹')
  let yawn = 0
  home.run(12 * second, () => { yawn = Math.max(yawn, show.frame().bed?.yawn ?? 0) })
  assert.ok(yawn > .9)
  assert.equal(show.frame().close, 1)
  show.touch()
  assert.equal(home.desk.touch(home.now), true)
  home.update()
  assert.equal(home.desk.pastime, '抱着小鲸鱼坐一会儿')
  home.run(12 * second)
  assert.equal(show.activity, 'wake')
  assert.ok(show.frame().close < .1 && show.frame().sleep)
  assert.equal(show.fps, 12, '抱着鲸鱼发呆时不必满帧画')
  assert.equal(home.desk.touch(home.now), false)

  const desk = scene()
  desk.until('画小鲸鱼')
  assert.equal(desk.desk.touch(desk.now), false)
  assert.equal(desk.desk.pastime, '画小鲸鱼')
})

test('打着盹到了睡觉时间就接着睡，不再从头困一遍，也不睁眼', () => {
  const show = player('idle'), home = scene({ show, life: { ...clock, bedAt: iso(origin + 30 * minute) } })
  home.until('打个盹')
  home.run(12 * second)
  home.set({ state: 'sleep' })
  assert.equal(home.desk.pastime, null)
  home.run(10 * second, () => assert.equal(show.frame().close, 1))
})

test('任何时刻被叫走，画面都从当时的姿势接着动', () => {
  for (const pastime of ['画小鲸鱼', '打个盹', '抱着小鲸鱼坐一会儿']) {
    for (let at = 0; at < 26; at += 1.3) {
      const show = player('idle'), home = scene({ show })
      home.until(pastime)
      home.run(at * second)
      const before = show.frame()
      home.set(watching)
      const after = show.frame()
      for (const key of ['close', 'down', 'gaze', 'smile', 'look', 'breath']) {
        assert.ok(Math.abs(after[key] - before[key]) < .02, [pastime, at, key].join(' '))
      }
    }
  }
})

test('合盖几小时或时钟往回拨，都重新算闲了多久，不补演错过的事', () => {
  for (const jump of [180 * minute, -30 * minute]) {
    const leisure = createLeisure({ random: () => .5 })
    let now = origin
    const step = () => leisure.next({ now, resting: true, clock })
    step()
    while (!leisure.doing) { now += second; step() }
    now += jump
    assert.equal(step(), null)
    now += 30 * second
    assert.equal(step(), null)
  }
})

test('试播依次画画、打盹、醒来，最后回到发呆', () => {
  const show = player('leisure'), seen = []
  for (let i = 0; i < 90 * 30; i++) {
    if (!show.moving && seen.at(-1) !== show.activity) seen.push(show.activity)
    show.advance(1 / 30)
  }
  assert.deepEqual(seen, ['idle', 'draw', 'idle', 'drowse', 'wake', 'idle'])
})
