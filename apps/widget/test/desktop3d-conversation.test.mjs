/**
 * 用固定的桥状态和手动推进的时钟演练刷视频、看留言、回复和中断。
 * 只用虚构的时间和文字，不读钥匙、访问网络或启动真实挂件。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { follower } from '../desktop3d/follow.mjs'
import { player } from '../desktop3d/player.mjs'
import { previewArg } from '../desktop3d/routine.mjs'

const epoch = Date.UTC(2026, 2, 1, 0, 0)
const iso = s => new Date(epoch + 1000 * s).toISOString()
const record = (at, channel = '私信', fish = '答复甲') => ({ at: iso(at), channel, owner: '问题甲', fish })
function poll(follow, second, { dm, pending = 0, latest, tool = 'bili.mjs feed', phase = 'watching',
  detail, since = second, state = 'awake', ...options } = {}) {
  const at = iso(second)
  const json = { ok: true, at, fish: { state, live: { at, since: iso(since), phase, tool, detail } },
    chat: { lastIncomingAt: dm == null ? null : iso(dm), latest }, inbox: { pending } }
  // Mac 的本机时间刻意设得和桥不同。
  return follow({ json, now: second * 1000, ...options })
}
const writing = { phase: 'replying', detail: '在写回复', tool: 'edit' }
const reading = { phase: 'replying', detail: '在看老大的挂件留言', tool: 'read' }
function advance(show, seconds, inspect) {
  for (let i = 0; i < Math.round(30 * seconds); i++) {
    show.advance(1 / 30)
    inspect?.(show.frame())
  }
}

test('首次连接、重新连接和旧聊天记录恢复时不补演，连续读取不会重复来信', () => {
  const follow = follower()
  const old = { dm: 3, latest: record(0), pending: 1 }
  assert.equal(poll(follow, 5, old).chat, null)
  assert.equal(poll(follow, 10, old).chat, null)
  assert.equal(follow({ json: null, now: 12000 }).interrupt, true)
  assert.equal(poll(follow, 15, { dm: 14, latest: record(0), pending: 1 }).chat, null)
  const first = poll(follow, 20, { dm: 18 })
  assert.equal(first.chat.stage, 'read')
  assert.equal(poll(follow, 25, { dm: 18, latest: old.latest }).chat, first.chat)
  assert.equal(follow({ now: 26000 }).chat, first.chat)
  assert.equal(poll(follow, 30, { dm: 12, latest: record(12) }).chat, first.chat)
  assert.equal(poll(follow, 95, { dm: 91 }).chat, null)
})

test('挂件新信和打开同一封信只拿一次手机，读留言、写回复、写入记录是三个不同信号', () => {
  const follow = follower()
  poll(follow, 0)
  const letter = poll(follow, 5, { pending: 1 })
  assert.equal(letter.chat.stage, 'read')
  assert.equal(poll(follow, 10, { ...reading, pending: 1 }).chat, letter.chat)
  assert.equal(poll(follow, 15, writing).chat.stage, 'write')
  const response = poll(follow, 20, { latest: record(0, '挂件') })
  assert.deepEqual(response.chat, { id: letter.chat.id, stage: 'written' })
  assert.doesNotMatch(JSON.stringify(response), /问题甲|答复甲|在写回复|bili\.mjs/)
  assert.equal(poll(follow, 25, { latest: record(0, '挂件') }).chat, null)
  assert.equal(poll(follow, 30, { ...reading, since: 10 }).chat, null)
  assert.equal(poll(follow, 35, reading).chat.stage, 'read')
})

test('两次读取之间已收取并删掉的挂件信，凭新的完整记录补上一次动作', () => {
  const follow = follower()
  const latest = record(60, '挂件')
  poll(follow, 58)
  assert.equal(poll(follow, 63, { latest }).chat?.stage, 'written')
  assert.equal(poll(follow, 68, { latest }).chat, null)
  assert.equal(poll(follow, 73, { latest: record(0, '挂件', '旧回复') }).chat, null)
})

test('挂件已回复后删信虽被标作正在看留言，待处理数下降时不重新拿手机', () => {
  const follow = follower()
  poll(follow, 0)
  poll(follow, 5, { pending: 1 })
  const latest = record(0, '挂件')
  assert.equal(poll(follow, 10, { pending: 1, latest }).chat.stage, 'written')
  assert.equal(poll(follow, 15, { ...reading, tool: 'pwsh', since: 14, pending: 0, latest }).chat, null)
})

test('暂停前或暂停期间的挂件来信，恢复后收到回复记录也不重播', () => {
  for (const paused of [true, false]) {
    const follow = follower()
    poll(follow, 0)
    poll(follow, 5, { pending: 1, paused })
    follow({ paused: true, now: 6000 })
    follow({ now: 7000 })
    assert.equal(poll(follow, 10, { latest: record(4, '挂件') }).chat, null)
    assert.equal(poll(follow, 15, { pending: 1 }).chat.stage, 'read')
  }
})

test('暂停和恢复夹在两轮读取之间，暂停期间的私信和已经开始读的挂件信均不补演', () => {
  const follow = follower()
  poll(follow, 0)
  follow({ paused: true, now: 1000 })
  follow({ now: 4000 })
  assert.equal(poll(follow, 5, { dm: 2 }).chat, null)
  poll(follow, 10, { paused: true, pending: 1 })
  follow({ now: 12000 })
  assert.equal(poll(follow, 15, { pending: 1, ...reading, since: 11 }).chat, null)
  assert.equal(poll(follow, 20, { pending: 1, dm: 18 }).chat.stage, 'read')
})

test('同一分钟内，甲的空白记录补上回复时乙刚来，乙要等自己的回复', () => {
  const follow = follower()
  poll(follow, 0)
  const a = poll(follow, 5, { dm: 4 }).chat
  poll(follow, 10, { dm: 4, latest: record(0, '私信', '') })
  const b = poll(follow, 15, { dm: 13, latest: record(0) }).chat
  assert.notEqual(a.id, b.id)
  assert.equal(b.stage, 'read')
  const latest = { ...record(0, '私信', '答复乙'), owner: '问题乙' }
  assert.deepEqual(poll(follow, 20, { dm: 13, latest }).chat, { id: b.id, stage: 'written' })
})

test('私信时间晚一轮才出现，仍认本次在线期间的新来信。重连前的私信不补演', () => {
  const follow = follower()
  poll(follow, 5)
  poll(follow, 10)
  assert.equal(poll(follow, 15, { dm: 7 }).chat?.stage, 'read')
  assert.equal(poll(follow, 20, { dm: 7, latest: record(0) }).chat.stage, 'written')
  follow({ json: null, now: 21000 })
  poll(follow, 30)
  assert.equal(poll(follow, 35, { dm: 26 }).chat, null)
})

test('记录先到、私信时间后到也能收尾。下一条私信不可重复使用上次的记录', () => {
  const follow = follower()
  poll(follow, 0)
  const latest = record(0)
  assert.equal(poll(follow, 5, { latest }).chat, null)
  assert.equal(poll(follow, 10, { dm: 4, latest }).chat?.stage, 'written')
  assert.equal(poll(follow, 15, { dm: 14, latest }).chat?.stage, 'read')
})

test('不把历史、公开评论、空回复、其它渠道和过早开始的写入当作这条私信的完成', () => {
  const follow = follower()
  poll(follow, 58)
  const read = poll(follow, 63, { dm: 61, ...writing, since: 57, latest: record(0) })
  assert.equal(read.chat.stage, 'read')
  for (const [i, latest] of [record(60, '评论'), record(60, '挂件'), record(60, '私信', ' '), record(150)].entries()) {
    assert.equal(poll(follow, 68 + 5 * i, { dm: 61, latest }).chat, read.chat)
  }
  assert.equal(poll(follow, 89, { dm: 61, latest: record(60) }).chat.stage, 'written')
  assert.equal(poll(follow, 94, { dm: 61, latest: record(60) }).chat, null)
  const repeated = poll(follow, 99, { dm: 98, latest: record(60, '私信', '答复乙') })
  assert.notEqual(repeated.chat.id, read.chat.id)
  assert.equal(repeated.chat.stage, 'written')
})

test('同轮读到来信和回复也会先看完、想一想、双手打字，最后对视笑一次，再跟随最新的视频状态', () => {
  const follow = follower()
  const show = player(poll(follow, 0).activity)
  show.request(poll(follow, 5, { dm: 5, latest: record(0) }))
  const actions = [], taps = [], smiles = []
  let thinking = false, stopped = false
  for (let frame = 1; frame < 17 * 30; frame++) {
    if (frame === 150) show.request(poll(follow, 10, { dm: 5, latest: record(0), tool: 'bili.mjs subtitles' }))
    if (frame === 300) show.request(poll(follow, 15, { dm: 5, latest: record(0), tool: 'bili.mjs subtitles' }))
    show.advance(1 / 30)
    const p = show.frame()
    if (show.moving) continue
    if (show.activity !== actions.at(-1)) actions.push(show.activity)
    if (show.activity === 'message') {
      assert.equal(p.tapL + p.tapR + p.laugh + Math.abs(p.doubleTap), 0)
      if (p.intent > .5 && p.down < .25) thinking = true
    }
    if (show.activity === 'reply') {
      if (p.tapL > .85 || p.tapR > .85) taps.push([frame, p.tapL, p.tapR])
      if (p.look > .8 && p.tapL + p.tapR === 0) stopped = true
      if (p.laugh > .8 && p.delight > .8) smiles.push(frame)
    }
  }
  assert.deepEqual(actions, ['message', 'reply', 'subtitles'])
  assert.ok(thinking && stopped && taps.some(t => t[1] > .85) && taps.some(t => t[2] > .85))
  assert.ok(smiles.length >= 6 && smiles[0] > taps.at(-1)[0] + 12)
  assert.equal(smiles.at(-1) - smiles[0] + 1, smiles.length)
  assert.ok(show.frame().focus > .9)
})

test('第二封信打断正在打字的第一封，旧回复不触发笑容。到六十秒无回复时松手回平板', () => {
  const follow = follower()
  const show = player(poll(follow, 0).activity)
  show.request(poll(follow, 5, { dm: 5 }))
  advance(show, 5)
  show.request(poll(follow, 10, { dm: 5, ...writing }))
  advance(show, 3)
  assert.equal(show.activity, 'reply')
  const next = poll(follow, 15, { dm: 14, latest: record(5) })
  assert.equal(next.chat.stage, 'read')
  show.request(next)
  advance(show, 1)
  assert.equal(show.activity, 'message')
  advance(show, 58, p => {
    assert.equal(p.tapL + p.tapR + p.laugh, 0)
    assert.ok(p.lift <= 1 && p.lift >= .5)
  })
  assert.equal(follow({ now: 74999 }).chat.stage, 'read')
  const timeout = follow({ now: 75000 })
  assert.equal(timeout.chat, null)
  show.request(timeout)
  advance(show, 4)
  assert.equal(show.activity, 'browse')
})

test('写入结束而记录没到时停指等候，收到有效记录才放松抬头', () => {
  const follow = follower()
  const show = player(poll(follow, 0).activity)
  show.request(poll(follow, 5, { dm: 4 }))
  advance(show, 5)
  show.request(poll(follow, 10, { dm: 4, ...writing }))
  advance(show, 5)
  const waiting = poll(follow, 15, { dm: 4 })
  show.request(waiting)
  advance(show, .5)
  advance(show, 9.5, p => {
    assert.ok(p.compose > .99)
    assert.equal(p.tapL + p.tapR + p.laugh + p.look, 0)
  })
  show.request(poll(follow, 25, { dm: 4, latest: record(0) }))
  advance(show, 1.1)
  assert.ok(show.frame().look > .9 && show.frame().smile > .9)
})

test('拿手机和读信期间写入信号就已消失，空等阶段不再开始打字', () => {
  const follow = follower()
  const show = player(poll(follow, 0).activity)
  show.request(poll(follow, 5, { dm: 4, ...writing }))
  advance(show, 5)
  show.request(poll(follow, 10, { dm: 4 }))
  advance(show, 5, p => assert.equal(p.tapL + p.tapR + p.laugh, 0))
  show.request(poll(follow, 15, { dm: 4, latest: record(0) }))
  advance(show, 3.4)
  assert.ok(show.frame().smile > .9)
})

test('翻译、暂停、手选、离线、入睡和报错中止读信，恢复后不重新接上旧信', () => {
  for (const options of [{ translating: true }, { paused: true }, { mode: 'draw', manual: true },
    { offline: true }, { phase: 'idle', state: 'sleep' }, { phase: 'error' }]) {
    const follow = follower()
    const show = player(poll(follow, 0).activity)
    show.request(poll(follow, 5, { dm: 4 }))
    advance(show, 4)
    const stop = options.offline ? follow({ json: null, now: 10000 }) : poll(follow, 10, { dm: 4, ...options })
    assert.equal(stop.chat, null)
    show.request(stop)
    advance(show, 5)
    assert.notEqual(show.activity, 'message')
    const again = poll(follow, 15, { dm: 4, latest: record(0) })
    assert.equal(again.chat, null)
  }
})

test('独立试播读写顺序固定，可以中断、点按和从头重播。原来的 18 段连播仍可单独选择', () => {
  const demo = previewArg(['--preview=conversation'])
  assert.equal(demo, 'conversation')
  const show = player(demo)
  advance(show, 10)
  assert.equal(show.activity, 'message')
  show.touch()
  advance(show, .8)
  assert.ok(show.frame().look > .95)
  show.request({ activity: 'showcase', manual: true })
  advance(show, 4)
  assert.equal(show.activity, 'idle')
  show.request({ activity: demo, manual: true })
  advance(show, 4)
  assert.equal(show.activity, 'browse')
  advance(show, 8)
  assert.equal(show.activity, 'message')
  show.request({ activity: 'sleep', manual: true })
  advance(show, 16)
  assert.equal(show.activity, 'sleep')
})
