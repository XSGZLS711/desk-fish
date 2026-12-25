/**
 * 按真实留言的相对时序重建一轮睡眠、读信、查推荐、翻评论、回信和清理。
 * 只保留阶段和时间差。日期、消息、工具参数均为替身，不读用户文件或联网。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { follower, playbackCommand, statusInterval } from '../desktop3d/follow.mjs'
import { player } from '../desktop3d/player.mjs'

const epoch = Date.UTC(2026, 2, 1, 0, 0, 49)
const iso = ms => new Date(epoch + ms).toISOString()
const events = [
  [-2000, 'idle'], [0, 'thinking'], [7436, 'watching', 'bili.mjs feed'],
  [22612, 'thinking'], [32034, 'watching', 'bili.mjs comments'], [37503, 'thinking'],
  [43354, 'replying', 'pwsh', '在写回复'], [43829, 'thinking'],
  [47760, 'replying', 'pwsh', '在看老大的挂件留言'], [48211, 'thinking'], [50463, 'idle'],
]

function status(ms) {
  const [since, phase, tool, detail] = events.findLast(([at]) => at <= ms)
  const live = { phase, tool, detail, at: iso(since), since: iso(since) }
  const latest = ms < 43829 ? null : { channel: '挂件', owner: '测试甲', fish: '回信乙', at: iso(-49000) }
  return { ok: true, at: iso(ms), fish: { state: 'sleep', live }, inbox: { pending: +(ms >= 0 && ms < 48211) }, chat: { latest } }
}

test('同一封挂件信让出平板，写完后不为删信再读一次。快速与常规采样都看得到翻评论', () => {
  // 包括写入、删除操作恰好落在两次读取之间的情况。
  for (const step of [500, 1000, 5000]) {
    const follow = follower(), show = player('sleep')
    const actions = [], calls = new Set()
    let last, next = -1000, smile = false
    for (let frame = -30; frame < 65 * 30; ++frame) {
      const ms = Math.round(1000 * frame / 30)
      if (ms >= next) {
        const data = playbackCommand(follow({ json: status(ms), now: ms }))
        if (data.chat) calls.add(data.chat.id)
        if (data.cue || JSON.stringify(data) !== last) show.request(data)
        last = JSON.stringify(data)
        next = ms < 0 ? 0 : ms + step
      }
      show.advance(1 / 30)
      if (show.moving) continue
      if (actions.at(-1) !== show.activity) actions.push(show.activity)
      if (show.activity === 'reply' && show.frame().laugh > .5) smile = true
    }
    assert.equal(calls.size, 1)
    assert.deepEqual(actions.filter(x => ['message','browse','comments','reply'].includes(x)), ['message','browse','comments','reply'])
    assert.ok(smile, '看到了完整回复才笑')
    assert.ok(show.frame().sleep)
  }
})

test('读写和思考时加快采样，等你批准时两秒，空闲、离线、报错及长时间干活恢复五秒', () => {
  for (const phase of ['thinking','watching','replying','posting']) assert.equal(statusInterval({ phase }), 1000)
  assert.equal(statusInterval({ phase: 'waiting' }), 2000)
  for (const phase of ['idle','error','researching']) assert.equal(statusInterval({ phase }), 5000)
  assert.equal(statusInterval(null), 5000)
})

test('清理旧信后新信依然可以触发。断线后不补演查资料期间的旧回信', () => {
  const follow = follower()
  const read = ms => follow({ json: status(ms), now: ms })
  read(-1000)
  const first = read(200).chat
  assert.equal(read(8500).chat, null)
  assert.equal(read(44000).chat.id, first.id)
  assert.equal(read(48000).chat, null)
  read(48500)
  const json = status(49000)
  json.inbox.pending = 1
  const second = follow({ json, now: 49000 }).chat
  assert.notEqual(first.id, second.id)
  assert.equal(second.stage, 'read')
  follow({ json: null, now: 49100 })
  assert.equal(read(49500).chat, null)
})

test('留言先落盘，下一次才醒来。只读本轮新信，切走、断线或一分钟过期均不补读', () => {
  for (const stop of ['正常', '暂停', '过期', '断线', '初次连接']) {
    const follow = follower()
    if (stop !== '初次连接') follow({ json: status(-2000), now: 0 })
    const asleep = status(-500)
    asleep.inbox.pending = 1
    const incoming = follow({ json: asleep, now: 1500 })
    assert.equal(incoming.chat, null)
    assert.equal(incoming.activity, 'sleep')
    if (stop === '暂停') follow({ paused: true, now: 1600 })
    if (stop === '断线') follow({ json: null, now: 1600 })
    if (stop === '过期') follow({ json: { ...asleep, at: iso(30000) }, now: 32000 })
    const awake = follow({ json: status(stop === '过期' ? 61000 : 2000), now: stop === '过期' ? 63000 : 4000 })
    if (stop !== '正常') { assert.equal(awake.chat, null, stop); continue }
    assert.equal(awake.chat.stage, 'read')
    const reply = follow({ json: status(44000), now: 46000 })
    assert.deepEqual(reply.chat, { id: awake.chat.id, stage: 'written' })
  }
})

test('醒来首次同步已经在挑视频就让出手机，睡眠时已经写完的回复不再触发空等', () => {
  for (const finished of [false, true]) {
    const follow = follower()
    const read = (json, now) => follow({ json, now })
    read(status(-2000), 0)
    read({ ...status(-500), inbox: { pending: 1 } }, 1500)
    if (finished) {
      const reply = status(51000)
      read(reply, 53000)
      reply.fish.live.phase = 'thinking'
      assert.equal(read(reply, 54000).chat, null)
    } else {
      const watching = read(status(10000), 12000)
      assert.equal(watching.chat, null)
      assert.equal(watching.activity, 'browse')
      assert.equal(read(status(44000), 46000).chat.stage, 'written')
    }
  }
})
