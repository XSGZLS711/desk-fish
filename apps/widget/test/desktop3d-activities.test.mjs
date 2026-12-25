/**
 * 用仓库里的会话事件替身和可控时钟，从桥的解析一路检查到桌面动作。
 * 所有命令、来信和时间都是本地样例，不执行工具、不读真实文件或连接 Windows。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { events } from '../../../tests/fixtures/dsh-session-events.mjs'
import { reduceLive, liveView } from '../../../windows/dsh-desk-fish-bridge/lib/live.js'
import { follower, playbackCommand } from '../desktop3d/follow.mjs'
import { motion } from '../desktop3d/motion.mjs'
import { player } from '../desktop3d/player.mjs'
import { isDemo, previewArg } from '../desktop3d/routine.mjs'

const clock = Date.UTC(2026, 11, 16, 9)
const iso = s => new Date(clock + 1000 * s).toISOString()
function poll(follow, second, live, extra = {}) {
  const at = iso(second)
  const json = { ok: true, at, fish: { state: 'awake', live: live && { at, since: at, ...live } }, ...extra }
  return follow({ json, now: second * 1000 })
}
const action = event => playbackCommand(poll(follower(), 5, liveView(reduceLive(null, event)))).activity
const tick = (show, n) => {
  for (let i = 0; i < Math.round(n * 30); i++) show.advance(1 / 30)
}

test('按工具和阶段区分读写评论、调研和创作，窗口只收到动作', () => {
  const run = command => action(events(clock).pwsh('x', command))
  assert.equal(run('node bili.mjs comments BV1Demo00001'), 'comments')
  assert.equal(run('node bili.mjs reply-draft'), 'draft')
  assert.equal(run('node bili.mjs comment BV1Demo00001'), 'comment')
  assert.equal(run('node claude-task.mjs research "查什么"'), 'research')
  assert.equal(run('node bili.mjs diary log watch'), 'diary')
  assert.equal(run('node draw.mjs "小船"'), 'sketch')
  const tool = (name, args) => action(events(clock).toolCall('x', name, args))
  assert.equal(tool('web_fetch', { url: 'https://example.invalid/' }), 'research')
  assert.equal(tool('web_search', { query: '海水' }), 'research')
  assert.equal(tool('edit', { file_path: 'whale-diary.md' }), 'diary')
  assert.equal(tool('ask_user_question', {}), 'confirm')
  assert.equal(action(events(clock).approvalAsked('x', 'pwsh')), 'confirm')
  const live = liveView(reduceLive(null, events(clock).pwsh('x', 'node draw.mjs "不应显示画稿描述"')))
  const result = poll(follower(), 5, live)
  assert.doesNotMatch(JSON.stringify([result.status, playbackCommand(result)]), /画稿描述|draw\.mjs/)
})

test('翻旧日记、检查绘图工具、部署、删除评论和过往方案都不冒充创作或等待', () => {
  for (const command of ['node draw.mjs doctor', 'node claude-task.mjs list',
    'node claude-task.mjs apply', 'node bili.mjs comment-del']) {
    assert.equal(action(events(clock).pwsh('x', command)), 'idle')
  }
  assert.equal(action(events(clock).toolCall('x', 'read', { file_path: 'whale-diary.md' })), 'idle')
  const plans = [{ status: 'pending' }]
  assert.equal(playbackCommand(poll(follower(), 0, null, { plans })).activity, 'idle')
})

test('失联、旧活动和出错时收起道具。恢复时只按新信号动作，不推测完成或庆祝', () => {
  const follow = follower()
  const live = { phase: 'drawing', tool: 'draw.mjs', at: iso(0) }
  const show = player(poll(follow, 0, live).activity)
  for (const stale of [poll(follow, 1801, live), follow({ json: null, now: 1802000 }),
    poll(follow, 1803, { phase: 'error', tool: 'draw.mjs' })]) {
    show.request(playbackCommand(stale))
    tick(show, 4)
    assert.equal(show.activity, 'idle')
    assert.ok(show.frame().quiet && !show.frame().reach && !show.frame().script)
    show.request(playbackCommand(poll(follower(), 1, live)))
    tick(show, 4)
    assert.equal(show.activity, 'sketch')
  }
  assert.match(follow({ now: 1804000 }).status, /出错/)
})

test('翻译和手动选段优先。回到自动后接上已变化的书桌动作', () => {
  const follow = follower()
  const research = { phase: 'working', tool: 'web_search' }
  poll(follow, 0, research)
  assert.equal(follow({ now: 1000, translating: true }).activity, 'translate')
  assert.equal(follow({ mode: 'draw', now: 2000, manual: true, translating: true }).activity, 'draw')
  poll(follow, 5, { phase: 'working', tool: 'bili.mjs diary' })
  assert.equal(follow({ now: 5400 }).activity, 'diary')
})

test('已开始伸展时先醒完，再接最新任务。中途断线不继续去书桌', () => {
  for (const offline of [false, true]) {
    const follow = follower(), show = player('sleep')
    poll(follow, 0, null, { fish: { state: 'sleep' } })
    show.request(playbackCommand(poll(follow, 5, { phase: 'working', tool: 'web_search' })))
    tick(show, 4)
    assert.equal(show.activity, 'wake')
    show.request(playbackCommand(offline ? follow({ json: null, now: 10000 })
      : poll(follow, 10, { phase: 'working', tool: 'bili.mjs diary' })))
    if (!offline) assert.ok(!show.moving && show.frame().bed.stretch > .8)
    tick(show, 12)
    assert.equal(show.activity, offline ? 'idle' : 'diary')
    assert.equal(show.moving, false)
  }
})

test('正在等回复时先处理等待提示。摸头只回应，恢复后能继续收到回复', () => {
  const follow = follower()
  const chat = { lastIncomingAt: iso(4) }
  poll(follow, 0)
  const letter = poll(follow, 5, null, { chat })
  const show = player('browse')
  show.request(playbackCommand(letter))
  tick(show, 5)
  const wait = poll(follow, 10, { phase: 'waiting', tool: 'ask_user_question' }, { chat })
  assert.match(wait.status, /等你回应/)
  show.request(playbackCommand(wait))
  tick(show, 6)
  assert.ok(show.frame().offer > .85 && show.frame().cheek > .9)
  show.touch()
  tick(show, 1)
  assert.equal(show.activity, 'confirm')
  const grin = show.frame()
  assert.ok(grin.smile > .8 && grin.delight > .9 && grin.round < .1)
  const answer = poll(follow, 20, null, {
    chat: { ...chat, latest: { at: iso(4), channel: '私信', owner: '今天呢', fish: '在画画' } },
  })
  assert.equal(answer.chat.id, letter.chat.id)
  assert.equal(answer.chat.stage, 'written')
  show.request(playbackCommand(answer))
  tick(show, 4)
  assert.equal(show.activity, 'message')
  tick(show, 4)
  assert.equal(show.activity, 'reply')
})

test('等你回应时问一遍就放下手，照平常站二三十秒再问，不一直招手。点她照样应你', () => {
  let n = 0
  const show = player('idle', { random: () => n++ % 2 ? .9 : .1 })
  show.request({ activity: 'confirm' })
  const spans = []
  let shut = 0, longest = 0
  for (let i = 0; i < 180 * 30; i++) {
    show.advance(1 / 30)
    const p = show.frame(), asking = p.cheek > .02 || p.offer > .02 || p.marks.length > 0
    assert.equal(show.activity, 'confirm')
    if (asking) assert.equal(show.fps, 30)
    shut = p.close > .4 ? shut + 1 : 0
    longest = Math.max(longest, shut)
    if (spans.at(-1)?.asking !== asking) spans.push({ asking, seconds: 0 })
    spans.at(-1).seconds += 1 / 30
  }
  const asks = spans.filter(span => span.asking), rests = spans.filter(span => !span.asking).slice(1, -1)
  assert.ok(asks.length >= 4 && asks.slice(0, -1).every(span => span.seconds > 7 && span.seconds < 9))
  assert.ok(rests.every(span => span.seconds > 20 && span.seconds < 42), rests.map(span => span.seconds).join())
  assert.ok(new Set(rests.map(span => Math.round(span.seconds))).size > 1, '隔多久不是死的')
  assert.ok(longest <= 7, `换过去时眼睛闭了 ${(longest / 30).toFixed(2)} 秒，像没睡醒`)

  // 刚要放下手时点她一下，回应接着做完，不会中途断掉。
  const other = player('idle')
  other.request({ activity: 'confirm' })
  tick(other, 8)
  other.touch()
  tick(other, 1)
  assert.ok(other.frame().look > .9 && other.frame().delight > .7)
  tick(other, 2)
  assert.equal(other.frame().look, 0)

  // 有事做就马上去做，下次再等你时从头问起。
  tick(other, 6)
  assert.ok(other.frame().cheek < .01)
  other.request({ activity: 'browse' })
  tick(other, 5)
  assert.equal(other.activity, 'browse')
  other.request({ activity: 'confirm' })
  tick(other, 5)
  assert.ok(other.frame().cheek > .9)
})

test('等待中写完回复不会再响铃或重新读信，等人回来才接续回信，久等就放下', () => {
  for (const [delay, hidden] of [[0, false], [10, false], [75, false], [75, true]]) {
    const follow = follower()
    const chat = { lastIncomingAt: iso(4) }
    const show = player(poll(follow, 0, { phase: 'working', tool: 'web_search' }).activity)
    function update(t, live, letter = chat) {
      show.request(playbackCommand(poll(follow, t, live, { chat: letter })))
    }
    const wait = { phase: 'waiting', tool: 'ask_user_question' }
    update(5, null)
    tick(show, 5)
    update(10, { phase: 'replying', tool: 'edit', detail: '在写回复' })
    tick(show, 5)
    assert.equal(show.activity, 'reply')
    update(15, wait)
    tick(show, 5)
    const done = { ...chat, latest: { at: iso(4), channel: '私信', owner: '后来呢', fish: '刚写完' } }
    for (let i = 0; i < delay; i += 5) {
      update(20 + i, wait, done)
      if (!hidden) tick(show, 5)
      assert.equal(show.activity, 'confirm')
      assert.equal(show.moving, false)
    }
    update(20 + delay, null, done)
    let replied = false
    for (let i = 0; i < 11 * 30; i++) {
      show.advance(1 / 30)
      assert.notEqual(show.activity, 'message')
      if (show.activity === 'reply' && show.frame().delight > .9) replied = true
    }
    assert.equal(replied, delay < 60)
    assert.equal(show.activity, 'idle')
  }
})

test('翻评论只划一小段，读完才笑。写草稿先想一下，写评论时先下指', () => {
  const pose = (action, t) => motion(t, -Infinity, action)
  const press = pose('comments', 1.26), stop = pose('comments', 1.63)
  assert.ok(stop.swipe - press.swipe > .4 && stop.swipe - press.swipe < .7)
  assert.ok(press.reach === 1 && stop.reach === 1)
  assert.ok(pose('comments', 3.1).cradle > .6 && pose('comments', 3.1).reach === 0)
  assert.ok(pose('comments', 3.96).smile > .59)
  const think = pose('draft', 1), type = pose('comment', 1)
  assert.ok(think.down < .2 && think.reach === 0 && think.tiltZ < -.1)
  assert.ok(type.down > .8 && type.reach === 1 && type.keyLift === 0)
  for (const name of ['comments', 'draft', 'comment']) {
    for (let i = 0; i < 900; i++) {
      const p = pose(name, i / 30)
      assert.ok(p.kick === 0 && !p.present && p.look === 0)
    }
  }
})

test('细读和敲字途中碰她，抬眼时停手，回应完从同一位置继续', () => {
  for (const [activity, at] of [['comments', 1.4], ['draft', 2.33], ['comment', 1]]) {
    const show = player(activity)
    tick(show, at)
    const before = show.frame()
    show.touch()
    assert.deepEqual(show.frame(), before)
    tick(show, 1)
    assert.ok(show.frame().look > .9 && show.frame().reach === 0)
    show.advance(.66)
    show.advance(.67)
    for (const k of ['reach', 'swipe', 'keySide', 'keyLift']) {
      assert.ok(Math.abs(show.frame()[k] - before[k]) < 1e-6, activity + k)
    }
  }
})

test('绘图状态只在桌上画和端详，单选 16 仍会把画转向观众', () => {
  const desk = player('sketch')
  let strokes = false, think = false
  for (let i = 0; i < 850; i++) {
    const { script } = desk.frame()
    assert.equal(script.spin + script.show + script.present, 0)
    if (script.marks[0] > .1 && script.lift === 0) strokes = true
    if (script.think > .9 && script.dock === 1) think = true
    desk.advance(1 / 30)
  }
  assert.ok(strokes && think)
  assert.equal(motion(10, -Infinity, 'draw').script.show, 1)
})

test('整段试播串起评论和书桌，手动切走后不会被抢回', () => {
  const mode = previewArg(['--preview=activities'])
  assert.ok(isDemo(mode))
  const show = player(mode)
  const seen = []
  for (let i = 0; i < 85 * 30; i++) {
    if (!show.moving && seen.at(-1) !== show.activity) seen.push(show.activity)
    const p = show.frame()
    assert.ok([p.close, p.gaze, p.smile, p.down].every(Number.isFinite))
    show.advance(1 / 30)
  }
  assert.deepEqual(seen, ['browse', 'subtitles', 'comments', 'draft', 'comment', 'research', 'diary', 'sketch', 'confirm', 'idle'])
  show.request({ activity: mode, manual: true })
  tick(show, 14)
  show.request({ activity: 'sleep', manual: true })
  tick(show, 74)
  assert.equal(show.activity, 'sleep')
})
