/**
 * 用会话样例检查 B 站活动的识别。
 * 不访问账号和网络。时间来自样例事件和替身时钟。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { events, BV } from '../../../tests/fixtures/dsh-session-events.mjs'
import { reduceLive, liveView } from '../../../windows/dsh-desk-fish-bridge/lib/live.js'
import { mapStatus } from '../lib/state.mjs'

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
