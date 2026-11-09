import test from 'node:test'
import assert from 'node:assert/strict'
import { selectIdleAction, truncateBubble, shouldStartReading, shouldShowReply, replyMatchesIncoming, replyKey, roomCompanion } from '../lib/room.mjs'

const at = (second) => `2026-11-05T04:00:${String(second).padStart(2, '0')}.000Z`
test('chat timestamps ignore duplicates, stale, missing and malformed bridge data', () => {
  for (const chat of [null, {}, { lastIncomingAt: null }, { lastIncomingAt: 'bad-date' }]) assert.equal(shouldStartReading(chat), false)
  assert.ok(shouldStartReading({ lastIncomingAt: at(2) }, at(1)))
  assert.equal(shouldStartReading({ lastIncomingAt: at(2) }, at(2)), false)
  assert.equal(shouldStartReading({ lastIncomingAt: at(1) }, at(2)), false)
  assert.ok(shouldStartReading({ lastIncomingAt: at(1) }))
  for (const latest of [null, {}, { at: at(1), fish: '  ' }, { at: 'bad', fish: '你好' }, { at: at(1), fish: 8 }]) assert.equal(shouldShowReply({ latest }), false)
  const chat = { latest: { at: at(3), owner: '在吗', fish: '收到' } }
  assert.ok(shouldShowReply(chat, null))
  assert.ok(shouldShowReply(chat, replyKey({ at: at(2), owner: '在吗', fish: '收到' })))
  assert.equal(shouldShowReply(chat, replyKey(chat.latest)), false)
  // 块标题只到分钟：同一分钟里内容变了也算新回复
  assert.ok(shouldShowReply({ latest: { at: at(3), owner: '在吗', fish: '收到～' } }, replyKey(chat.latest)))
  assert.ok(shouldShowReply({ latest: { at: at(3), owner: '还在吗', fish: '收到' } }, replyKey(chat.latest)))
  assert.equal(replyKey(null), null)
  assert.equal(replyKey({ at: at(3), fish: ' 收到 ' }), replyKey({ at: at(3), owner: '', fish: '收到' }))
  assert.ok(replyMatchesIncoming({ lastIncomingAt: at(2), latest: { at: at(3) } }))
  // 回复块 21:30（分钟精度）早于私信到达的 21:30:45 也算本次的回复
  assert.ok(replyMatchesIncoming({ lastIncomingAt: '2026-11-05T04:00:45.000Z', latest: { at: '2026-11-05T04:00:00.000Z' } }))
  assert.equal(replyMatchesIncoming({ lastIncomingAt: '2026-11-05T04:02:00.000Z', latest: { at: '2026-11-05T04:00:00.000Z' } }), false)
})

test('idle choices stay bounded and avoid immediate repeats', () => {
  const actions = ['front', 'window', 'bookshelf', 'rug'] // 房间页的出门目的地（room/lib/scene.mjs 的 ROAM_TARGETS）
  for (const previous of [null, ...actions]) {
    for (const random of [0, .25, .5, .75, 1]) {
      const action = selectIdleAction(previous, () => random, actions)
      assert.ok(actions.includes(action))
      assert.notEqual(action, previous)
    }
  }
  assert.equal(selectIdleAction(null, () => 0.5), undefined, '没给候选就没有')
})

test('reply bubbles trim and truncate Unicode characters without breaking emoji', () => {
  assert.equal(truncateBubble(null), '')
  assert.equal(truncateBubble('  收到啦  '), '收到啦')
  assert.equal(truncateBubble('鱼'.repeat(60)), '鱼'.repeat(60))
  assert.equal(truncateBubble('🐳'.repeat(61)), '🐳'.repeat(60) + '…')
})

test('roomCompanion: 房间显示时藏挂件，关房间只还原自己藏的那次', () => {
  // 挂件显示着，房间开了 → 藏起来并记账
  assert.deepEqual(roomCompanion('show', { widgetVisible: true, hiddenForRoom: false }), { action: 'hide', hiddenForRoom: true })
  // 挂件本来就藏着（用户在托盘里隐藏过）→ 不动、也不记账
  assert.deepEqual(roomCompanion('show', { widgetVisible: false, hiddenForRoom: false }), { action: null, hiddenForRoom: false })
  // 房间关了：是房间藏的 → 放出来
  assert.deepEqual(roomCompanion('hide', { widgetVisible: false, hiddenForRoom: true }), { action: 'show', hiddenForRoom: false })
  // 房间关了：用户手动隐藏的（没记账）→ 不动
  assert.deepEqual(roomCompanion('hide', { widgetVisible: false, hiddenForRoom: false }), { action: null, hiddenForRoom: false })
  // 房间关了但挂件已经在桌面上（second-instance 叫出来过）→ 不重复显示，账清掉
  assert.deepEqual(roomCompanion('hide', { widgetVisible: true, hiddenForRoom: true }), { action: null, hiddenForRoom: false })
  // 不认识的事件什么都不做
  assert.deepEqual(roomCompanion('focus', { widgetVisible: true, hiddenForRoom: true }), { action: null, hiddenForRoom: true })
  assert.deepEqual(roomCompanion('show'), { action: null, hiddenForRoom: false })
})
