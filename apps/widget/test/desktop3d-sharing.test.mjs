/**
 * 用虚构的笔记、桥状态和手动推进的时钟检查分享识别、动作先后、点按与中断。
 * 复用桥的纯文本解析，不读真实笔记或钥匙，不连接 Windows，不打开视频。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseChatNotebook } from '../../../windows/dsh-desk-fish-bridge/lib/state.js'
import { follower, playbackCommand } from '../desktop3d/follow.mjs'
import { player } from '../desktop3d/player.mjs'
import { previewArg } from '../desktop3d/routine.mjs'

const epoch = Date.UTC(2026, 11, 16, 1, 0)
const iso = seconds => new Date(epoch + seconds * 1000).toISOString()
const video = { channel: '评论分享', at: iso(5), bv: 'BV1Ab2345678', fish: '虚构的分享文字' }
function poll(follow, t, latest, { phase = 'watching', tool = 'bili.mjs feed', dm, state = 'awake', ...other } = {}) {
  const at = iso(t)
  const live = { phase, tool, detail: '分享 BV1Ab2345678', at, since: at }
  const json = { ok: true, at, fish: { state, live }, chat: { latest, lastIncomingAt: dm }, counts: { shares: t } }
  return follow({ now: 1000 * t, json, ...other })
}
function advance(show, seconds, inspect) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    show.advance(1 / 30)
    inspect?.(show.frame())
  }
}

test('从桥的分享记录识别一次邀请，传给画面的数据没有原话、视频号或链接', () => {
  const [latest] = parseChatNotebook('### 2026-12-16 07:10 · 评论分享（BV1Ab2345678）\n人家原话：虚构的分享文字')
  const follow = follower()
  const at = Date.parse(latest.at)
  const sample = t => follow({ json: { ok: true, fish: { state: 'awake' }, at: new Date(at + t).toISOString(),
    chat: { latest: t > 0 ? latest : null } }, now: t })
  assert.equal(sample(-1000).share, null)
  const reading = sample(4000)
  assert.equal(reading.share.bv, video.bv)
  assert.ok(playbackCommand(reading).shareId > 0)
  assert.doesNotMatch(JSON.stringify(playbackCommand(reading)), /BV1|虚构|https|评论/)
  assert.equal(sample(9000).share, reading.share)
  assert.equal(follow({ now: 34000 }).share, null)
  assert.equal(sample(39000).share, null)
})

test('筛掉普通评论、私信、草稿、空白、过期与异常视频号。计数和正在运行的工具不能触发分享', () => {
  for (const changes of [{ channel: '评论' }, { channel: '私信' }, { channel: '评论分享草稿' },
    { fish: ' ' }, { at: iso(-70) }, { at: iso(6) }, { at: '' }, { bv: null }, { bv: 'BV1' },
    { bv: 'BV1Ab2345678?to=other' }, { bv: 'https://invalid.test' }, { bv: ['BV1Ab2345678'] }]) {
    const follow = follower()
    poll(follow, 0)
    assert.equal(poll(follow, 5, { ...video, ...changes }, { phase: 'posting', tool: 'bili.mjs comment' }).share, null)
    assert.equal(poll(follow, 10, null, { phase: 'posting', tool: 'bili.mjs dm' }).share, null)
  }
})

test('初次连接、重连及手动试播时的记录不补演，断线、入睡、翻译、暂停和故障中断邀请', () => {
  const startup = follower()
  assert.equal(poll(startup, 5, video).share, null)
  assert.equal(poll(startup, 10, video).share, null)
  startup({ now: 13000, json: null })
  assert.equal(poll(startup, 15, { ...video, at: iso(14) }).share, null)
  for (const options of [{ mode: 'sharing' }, { paused: true }, { translating: true }, { phase: 'error' },
    { phase: 'waiting' }, { state: 'sleep', phase: 'idle' }]) {
    const follow = follower()
    poll(follow, 0)
    assert.ok(poll(follow, 5, video).share)
    const latest = { ...video, at: iso(10) }
    assert.equal(poll(follow, 10, latest, options).share, null)
    assert.equal(poll(follow, 15, latest).share, null)
  }
})

test('同一条记录被改字或读不到又恢复都不再递，下一条不同视频可在同一分钟出现', () => {
  const follow = follower()
  poll(follow, 0)
  const first = poll(follow, 5, video).share
  assert.equal(poll(follow, 10, null).share, first)
  assert.equal(poll(follow, 15, { ...video, fish: '补写一句' }).share, first)
  const next = poll(follow, 20, { ...video, at: iso(0), bv: 'BV1Bb422222B', channel: '私信分享' }).share
  assert.ok(next && next.id !== first.id)
  assert.equal(poll(follow, 25, video).share, next)
})

test('收信比分享优先。读手机时收到的分享不抢走手机，不把分享文字当成回复', () => {
  const follow = follower()
  poll(follow, 0)
  const chat = poll(follow, 5, video, { dm: iso(4) })
  assert.equal(chat.share, null)
  assert.equal(chat.chat.stage, 'read')
  const during = poll(follow, 10, { ...video, at: iso(9) }, { dm: iso(4) })
  assert.equal(during.chat, chat.chat)
  assert.equal(during.share, null)
})

test('先停手看屏幕，抬眼等一下才翻屏。没有回应时歪头问，主动收回后继续看最新的字幕', () => {
  const follow = follower()
  const show = player(poll(follow, 0).activity)
  advance(show, 1.15)
  assert.ok(show.frame().reach > .9)
  show.request(playbackCommand(poll(follow, 5, video)))
  advance(show, .7)
  const interest = show.frame()
  assert.ok(interest.round > .78 && interest.look === 0 && interest.cradle > .9)
  assert.equal(interest.reach + interest.kick + interest.present, 0)
  advance(show, 1.18)
  assert.ok(show.frame().look > .96 && show.frame().parted > .7 && show.frame().present === 0)
  advance(show, 1.76)
  let last = 0, ask = 0
  show.request(playbackCommand(poll(follow, 10, video, { tool: 'bili.mjs subtitles' })))
  advance(show, 4, p => {
    assert.equal(p.present, 1)
    assert.ok(p.film >= last && p.offer > .7)
    assert.equal(p.laugh + p.delight, 0)
    last = p.film
    ask = Math.max(ask, p.tiltZ)
  })
  assert.ok(ask > .1)
  advance(show, 3)
  assert.equal(show.activity, 'subtitles')
  assert.equal(show.frame().present, 0)
  assert.ok(show.frame().focus)
})

test('回应只笑一次，连点不推迟收屏。提前点也等到屏幕转稳再点头，继续刷视频时不会重播', () => {
  for (const t of [5.8, 7.55, 9.6, 10, 12.34]) {
    const show = player(previewArg(['--preview=sharing']))
    advance(show, t)
    const before = show.frame()
    show.touch()
    assert.deepEqual(show.frame(), before)
    let active = false, laughs = 0, maximum = 0
    for (let i = 0; i < 220; ++i) {
      if (i === 8 || i === 21) show.touch()
      show.advance(1 / 30)
      const p = show.frame()
      if (p.laugh > .8 && !active) ++laughs
      active = p.laugh > .8
      if (active) assert.ok(p.present > .99 && p.smile > .75)
      if (show.activity === 'share') maximum = Math.max(maximum, p.kick)
    }
    assert.equal(laughs, 1)
    assert.ok(maximum > .5)
    assert.equal(show.activity, 'browse')
  }
})

test('收到新留言或手动改选其它动作时先收回平板，之后不会被分享试播抢回', () => {
  for (const request of [{ activity: 'translate', manual: true }, { activity: null, chat: { id: 1, stage: 'read' } }]) {
    const show = player('sharing')
    advance(show, 9.45)
    assert.equal(show.frame().present, 1)
    show.request(request)
    assert.equal(show.frame().present, 1)
    assert.ok(show.moving)
    advance(show, 13)
    assert.equal(show.activity, request.chat ? 'message' : 'translate')
  }
})

test('回复已记下而画面还在回信时收到分享，先把手机放好，再递平板', () => {
  const follow = follower()
  const show = player(poll(follow, 0).activity)
  const reply = { channel: '挂件', at: iso(4), owner: '在干什么？', fish: '刷视频呢' }
  show.request(playbackCommand(poll(follow, 5, reply)))
  advance(show, 5)
  assert.equal(show.activity, 'message')
  show.request(playbackCommand(poll(follow, 10, { ...video, at: iso(9) })))
  const seen = []
  let bright = 0
  const inspect = p => {
    if (!show.moving && show.activity !== seen.at(-1)) seen.push(show.activity)
    if (p.present > .98) bright++
  }
  advance(show, 12, inspect)
  show.request(playbackCommand(follow({ now: 22000 })))
  advance(show, 9, inspect)
  assert.deepEqual(seen, ['message', 'reply', 'share', 'browse'])
  assert.ok(bright > 100)
})

test('从睡眠醒来和分享交接时平板不突然抬高，原片菜单到期不打断刚点下的笑容', () => {
  const follow = follower()
  const show = player(poll(follow, 0, null, { state: 'sleep', phase: 'idle' }).activity)
  show.request(playbackCommand(poll(follow, 5, video)))
  let prior = 0
  advance(show, 11.8, p => {
    if (show.activity !== 'share') return
    assert.ok(Math.abs(p.cradle - prior) < .12, '交接时跳变')
    prior = p.cradle
  })
  assert.ok(show.frame().offer > .95)
  show.touch()
  advance(show, .2)
  // 窗口播放慢于主进程的钟。菜单已过期，画面刚刚收到点按。
  const expired = follow({ now: 35000 })
  assert.equal(expired.share, null)
  show.request(playbackCommand(expired))
  advance(show, .6)
  assert.ok(show.frame().laugh > .9 && show.frame().delight > .9)
  advance(show, 4)
  assert.equal(show.activity, 'browse')
})

test('醒来先回信再递平板，递稳时仍能从右键菜单找到对应视频', () => {
  const follow = follower()
  const show = player(poll(follow, 0, null, { state: 'sleep', phase: 'idle' }).activity)
  show.request(playbackCommand(poll(follow, 5, { channel: '挂件', at: iso(4), owner: '看完了吗', fish: '刚看完' })))
  advance(show, 5)
  assert.equal(show.activity, 'message')
  const latest = { ...video, at: iso(9) }
  for (const t of [10, 15, 20]) {
    show.request(playbackCommand(poll(follow, t, latest)))
    advance(show, 5)
  }
  assert.equal(show.frame().present, 1)
  assert.equal(poll(follow, 25, latest).share?.bv, latest.bv)
})

test('等待确认先收回分享再摊手，已写好的聊天回复要演完再转入等待', () => {
  for (const latest of [video, { channel: '挂件', at: iso(4), owner: '好看吗', fish: '好看' }]) {
    const follow = follower()
    const show = player(poll(follow, 0).activity)
    show.request(playbackCommand(poll(follow, 5, latest)))
    advance(show, 5)
    show.request(playbackCommand(poll(follow, 10, latest, { phase: 'waiting' })))
    advance(show, 3)
    assert.equal(show.activity, latest === video ? 'confirm' : 'reply')
    let offer = 0
    advance(show, 9, p => {
      if (!show.moving && show.activity === 'confirm') offer = Math.max(offer, p.offer * p.cheek)
    })
    assert.equal(show.activity, 'confirm')
    assert.ok(offer > .9)
  }
})
