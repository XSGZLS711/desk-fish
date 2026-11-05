import test from 'node:test'
import assert from 'node:assert/strict'
import { ANCHORS, IDLE_ACTIONS, anchorFor, idleDelay, selectIdleAction, facingDirection, truncateBubble, shouldStartReading, shouldShowReply, replyMatchesIncoming, replyKey } from '../lib/room.mjs'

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

test('idle choices stay bounded, avoid immediate repeats and choose usable anchors', () => {
  assert.equal(idleDelay(() => 0), 20_000)
  assert.equal(idleDelay(() => 1), 60_000)
  for (const previous of [null, ...IDLE_ACTIONS]) {
    for (const random of [0, .25, .5, .75, 1]) {
      const action = selectIdleAction(previous, () => random)
      assert.ok(IDLE_ACTIONS.includes(action))
      assert.notEqual(action, previous)
      assert.ok(ANCHORS[anchorFor('idle', action)])
    }
  }
  assert.equal(anchorFor('translate'), 'desk')
  assert.equal(anchorFor('watch'), 'desk')
  assert.equal(anchorFor('sleep'), 'sleep')
  assert.equal(anchorFor('translate', 'reading'), 'phone')
  for (const { x, y } of Object.values(ANCHORS)) {
    assert.ok(x >= 0 && x + 132 <= 420)
    assert.ok(y >= 0 && y + 148.5 <= 320)
  }
  assert.equal(facingDirection(ANCHORS.phone, ANCHORS.desk), -1)
  assert.equal(facingDirection(ANCHORS.desk, ANCHORS.phone), 1)
})

test('reply bubbles trim and truncate Unicode characters without breaking emoji', () => {
  assert.equal(truncateBubble(null), '')
  assert.equal(truncateBubble('  收到啦  '), '收到啦')
  assert.equal(truncateBubble('鱼'.repeat(60)), '鱼'.repeat(60))
  assert.equal(truncateBubble('🐳'.repeat(61)), '🐳'.repeat(60) + '…')
})
