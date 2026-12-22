/**
 * 用会话样例和挂件替身检查 B 站活动的识别，以及正式窗口与浏览器试作的隔离。
 * 不访问账号和网络。时间来自样例事件和替身时钟。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { events, BV } from '../../../tests/fixtures/dsh-session-events.mjs'
import { reduceLive, liveView } from '../../../windows/dsh-desk-fish-bridge/lib/live.js'
import { mapStatus } from '../lib/state.mjs'
import { main, renderer } from './harness.mjs'

test('只区分当前正在做的事，查看、撰写和失败都不能当作已分享', () => {
  const e = events()
  let session = reduceLive(null, e.turnStart())
  const view = () => mapStatus({
    ok: true, at: new Date(e.now()).toISOString(),
    fish: { state: 'watching', live: liveView(session) },
  })
  for (const [command, action] of [
    ['feed', 'browse'], ['search', 'browse'], ['watch-video', 'view'],
    ['subtitles', 'subtitles'], ['comments', 'comments'], ['comment', 'comment'],
    ['reply-draft', 'draft'], ['comment-del', undefined], ['dm', undefined],
  ]) {
    session = reduceLive(session, e.pwsh(command, 'node bili.mjs ' + command + ' ' + BV))
    assert.equal(view().tablet, action, command)
    session = reduceLive(session, e.toolResult(command, '失败', { isError: true }))
    assert.equal(view().tablet, undefined, '工具结束就撤掉对应的动作')
  }
  session = reduceLive(session, e.turnEnd())
  assert.equal(view().tablet, undefined, '历史状态不能触发动作')
})

test('正常窗口保留原画、点开房间、来信和离线状态，不加载被弃用的拼接试作', () => {
  const ui = renderer({ tabletFactory() { assert.fail('正常窗口不应创建平板试作') } })
  const app = main(ui)
  app.run("fish.polled = { state: 'watch', badge: false, tablet: 'subtitles' }; pushState()")
  assert.equal(ui.sprite.src, 'assets/sprites-v2/watch.png')
  assert.equal(ui.extra.tablet.hidden, true)
  const event = { button: 0, pointerId: 1, screenX: 125, screenY: 221, clientX: 125, clientY: 221 }
  ui.fish.listeners.pointerdown(event)
  ui.fish.listeners.pointerup(event)
  assert.equal(ui.api.rooms, 1)
  ui.callbacks.ChatIncoming()
  assert.equal(ui.sprite.dataset.sprite, 'surprised')
  ui.time.advance(1000)
  assert.equal(ui.sprite.dataset.sprite, 'phone')
  ui.callbacks.ChatReply({ fish: '收到啦' })
  assert.equal(ui.sprite.dataset.sprite, 'watch')
  ui.send('fish:state', { state: 'offline' })
  assert.ok(ui.sprite.classList.contains('gray'))
})
