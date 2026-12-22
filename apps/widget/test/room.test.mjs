import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { truncateBubble, shouldStartReading, shouldShowReply, replyMatchesIncoming, replyKey } from '../lib/room.mjs'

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

test('reply bubbles trim and truncate Unicode characters without breaking emoji', () => {
  assert.equal(truncateBubble(null), '')
  assert.equal(truncateBubble('  收到啦  '), '收到啦')
  assert.equal(truncateBubble('鱼'.repeat(60)), '鱼'.repeat(60))
  assert.equal(truncateBubble('🐳'.repeat(61)), '🐳'.repeat(60) + '…')
})

test('房间页的导入表和安全策略里的摘要对得上，指到的文件都在，没有放开别的内联脚本', () => {
  const page = new URL('../room/index.html', import.meta.url)
  const html = readFileSync(page, 'utf8')
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
  const inline = scripts.filter(([, attributes]) => !/ src=/.test(attributes))
  assert.deepEqual(inline.map(([, attributes]) => attributes.trim()), ['type="importmap"'])
  const map = inline[0][2]
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
  const hash = createHash('sha256').update(map).digest('base64')
  assert.ok(policy.split('; ').includes(`script-src 'self' 'sha256-${hash}'`), `导入表改过，摘要要换成 sha256-${hash}`)
  for (const [name, target] of Object.entries(JSON.parse(map).imports)) assert.ok(existsSync(new URL(target, page)), name)
})
