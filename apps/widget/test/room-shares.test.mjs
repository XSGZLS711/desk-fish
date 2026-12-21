/**
 * 书桌找回视频：用虚构的笔记走桥的纯解析，再接真实主进程、preload 和房间页。
 * 窗口、进程通信、状态读取、打开网页和时钟都用替身，不读钥匙或真实聊天，不访问网络。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseChatNotebook } from '../../../windows/dsh-desk-fish-bridge/lib/state.js'
import { recordedShare, sharedVideos } from '../lib/shares.mjs'
import { extractNote, mapStatus, statusLive } from '../lib/state.mjs'
import { main, preloadRoom, renderer } from './harness.mjs'

const notebook = parseChatNotebook(`
### 2026-12-01 08:00 · 评论分享（BV1Aa411111A）
人家原话：之前那次
### 2026-12-01 08:01 · 私信分享（BV1Bb422222B）
老大原话：不该带到书桌的内容
人家原话：看小船 <img src=x>
### 2026-12-01 08:01 · 评论分享（BV1Aa411111A）
人家原话：看鲸鱼
### 2026-12-01 08:02 · 挂件
人家原话：分享 https://www.bilibili.com/video/BV1Cc433333C/
### 2026-12-01 08:03 · 私信（BV1Cc433333C）
人家原话：只是聊天
### 2026-12-01 08:04 · 评论（BV1Cc433333C）
人家原话：只是评论
`, { limit: 50 })
const [comment, , , whale, boat] = notebook

test('笔记里只留明确标记、编号和原话齐全的分享，同一视频取最新一条，书桌能回看早已不再递平板的记录', () => {
  assert.deepEqual(sharedVideos(notebook), [
    { at: whale.at, channel: '评论分享', bv: 'BV1Aa411111A', fish: '看鲸鱼' },
    { at: boat.at, channel: '私信分享', bv: 'BV1Bb422222B', fish: '看小船 <img src=x>' },
  ])
  const at = Date.parse(whale.at)
  assert.equal(recordedShare(whale, at + 59_999).bv, whale.bv)
  assert.equal(recordedShare(whale, at + 60_000), null)
  assert.equal(recordedShare(whale, at - 1), null)
})

test('正文有链接、标题缺编号、草稿、只有主人原话和畸形数据均不成卡，最近 50 条以外也不补入', () => {
  const bad = [
    { channel: '分享' }, { channel: '私信分享草稿' }, { channel: '评论分享 ' },
    { bv: null, fish: 'https://www.bilibili.com/video/BV1Aa411111A/' },
    { bv: 'BV1' }, { bv: [whale.bv] }, { bv: 'BV1Aa411111A?to=other' },
    { bv: 'BV1Aa411111A/../' }, { bv: 'BV1Aa411111A\n' }, { bv: 'https://invalid.test/' },
    { at: null }, { at: '无日期' }, { fish: '  ', owner: '这条呢' }, { fish: [whale.fish] },
  ].map(changes => ({ ...whale, ...changes }))
  assert.deepEqual(sharedVideos([null, {}, ...bad]), [])
  const entries = sharedVideos([...Array(49).fill(comment), whale, boat])
  assert.deepEqual(entries.map(item => item.bv), [whale.bv])
})

async function setup(t, ...flags) {
  const widget = renderer(), app = main(widget, ['electron', '.', ...flags])
  t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 16, 12) + widget.time.now())
  const calls = [], opened = []
  const bridge = { history: { ok: true, exchanges: notebook } }
  Object.assign(app.run('globalThis'), {
    mapStatus, statusLive, extractNote,
    shell: { showItemInFolder() {}, openExternal: async url => { opened.push(url) } },
    async fetch(url, options) {
      const path = new URL(url).pathname
      calls.push({ url, ...options })
      const data = await (path === '/desk-fish/chat' ? bridge.history : path === '/desk-fish/status' ? bridge.status : null)
      if (!data) throw new Error('替身断网')
      return { ok: true, json: async () => data }
    },
  })
  app.run(`
    readBridgeKey = () => '测试钥匙'
    screen.getPrimaryDisplay = () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } })
  `)
  const win = app.run('openRoom()')
  win.emit('ready-to-show')
  win.emit('show')
  const connection = preloadRoom(app, win)
  const { room } = connection
  const poll = async latest => {
    bridge.status = latest === false ? null : {
      ok: true, at: new Date(Date.now()).toISOString(), fish: { state: 'awake' }, chat: { latest },
    }
    await app.run('poll()')
    await room.settled()
  }
  await room.settled()
  const click = async (target, extra = {}) => {
    const el = typeof target === 'string' ? room.els[target] : target
    el.listeners.click({ target: el, currentTarget: el, isTrusted: true, detail: 1, ...extra })
    room.time.advance(0)
    await room.settled()
  }
  const items = () => room.els['share-list'].children
  const reads = () => calls.filter(req => req.url.endsWith('/desk-fish/chat?limit=50'))
  return { ...connection, app, win, calls, opened, bridge, poll, click, items, reads }
}

test('房间打开和状态更新不读历史。她还在走去地毯时，书桌能直接查看、选择第二条原片，全程只读', async t => {
  const { room, calls, opened, click, poll, items, sent } = await setup(t)
  assert.equal(room.els['desk-shares'].hidden, false)
  assert.equal(calls.length, 0)
  await poll(comment)
  assert.equal(calls.length, 1)
  room.demo().go('rug')
  const journey = room.demo().clipping()
  assert.equal(journey.to, 'rug')
  await click('desk-shares')
  assert.equal(room.els['share-panel'].open, true)
  assert.equal(calls.length, 2)
  const req = calls[1]
  assert.equal(req.url, 'http://127.0.0.1:57544/desk-fish/chat?limit=50')
  assert.equal(req.headers['X-Desk-Fish-Key'], '测试钥匙')
  assert.equal(req.redirect, 'error')
  assert.equal(req.method, 'GET')
  assert.equal(items().length, 2)
  const text = el => el.children.map(part => part.textContent).join('')
  assert.match(text(items()[0]), /看鲸鱼/)
  assert.match(text(items()[1]), /看小船 <img src=x>/)
  assert.doesNotMatch(items().map(text).join(''), /只是|不该带到|之前那次|测试钥匙/)
  assert.deepEqual(opened, [])
  await click(items()[1], { isTrusted: false })
  await click(items()[1], { detail: 2 })
  let blocked = false
  items()[1].listeners.keydown({ key: 'Enter', repeat: true, preventDefault() { blocked = true } })
  assert.equal(blocked, true)
  assert.deepEqual(opened, [])
  await click(items()[1])
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Bb422222B/'])
  assert.deepEqual(room.demo().clipping(), journey)
  assert.equal(sent.filter(([name]) => name === 'room:open-share').length, 1)
  assert.ok(!sent.some(([name]) => name === 'room:interact' || name === 'fish:say'))
  assert.ok(calls.every(call => !call.body && (call.method ?? 'GET') === 'GET'))
})

test('只有当前小屋的主页面能取列表。入口只接受该次列表的编号，直接传视频号、网址或假编号均无效', async t => {
  const { app, api, event, opened, calls, activation, sent } = await setup(t)
  const readHistory = app.handlers['room:shares'], open = app.handlers['room:open-share']
  const other = [
    { sender: app.run('win.webContents'), senderFrame: event.senderFrame },
    { sender: event.sender, senderFrame: { ...event.senderFrame } },
  ]
  for (const fake of other) assert.equal((await readHistory(fake)).ok, false)
  const url = event.senderFrame.url
  event.senderFrame.url = new URL('../index.html', import.meta.url).href
  assert.equal((await readHistory(event)).ok, false)
  event.senderFrame.url = url
  assert.equal(calls.length, 0)
  const { items } = await api.roomShares()
  assert.deepEqual(Array.from(items, item => item.bv), [whale.bv, boat.bv])
  assert.doesNotMatch(JSON.stringify(items), /owner|不该带到|只是|之前那次|测试钥匙/)
  const id = items[0].id
  for (const fake of other) assert.equal(await open(fake, id), false)
  for (const bad of [undefined, null, whale.bv, 'https://invalid.test', { id }, [id]]) {
    assert.equal(await open(event, bad), false)
  }
  activation.isActive = false
  const n = sent.length
  assert.equal(await api.openShare(id), false)
  assert.equal(sent.length, n)
  activation.isActive = true
  const next = await api.roomShares()
  assert.equal(await open(event, id), false, '刷新后的旧编号已失效')
  assert.deepEqual(opened, [])
  assert.equal(await api.openShare(next.items[0].id), true)
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Aa411111A/'])
  api.closeShares()
  assert.equal(await open(event, next.items[1].id), false)
  assert.equal(opened.length, 1)
})

test('页面隐藏或窗口关掉，旧卡都失效。再显示不会自动拉历史或打开视频', async t => {
  const { api, event, win, app, click, items, room, opened, reads } = await setup(t)
  await click('desk-shares')
  const old = items()[0]
  win.close()
  win.emit('hide')
  room.visible(false)
  assert.equal(room.els['share-panel'].open, false)
  assert.equal((await app.handlers['room:shares'](event)).ok, false)
  await click(old)
  assert.deepEqual(opened, [])
  win.show()
  win.emit('show')
  room.visible(true)
  await room.settled()
  assert.equal(reads().length, 1)
  assert.equal(room.els['share-panel'].open, false)
  await click('desk-shares')
  await click(old)
  assert.deepEqual(opened, [])
  await click(items()[0])
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Aa411111A/'])
  await click('share-close')
  const { items: fresh } = await api.roomShares()
  win.hide()
  assert.equal(await app.handlers['room:open-share'](event, fresh[0].id), false)
  assert.equal(opened.length, 1)
})

test('演示、截图和启动自检禁用历史请求和打开视频', async t => {
  for (const flag of ['--chat-demo', '--room-demo', '--smoke', '--capture=/tmp/sample']) {
    await t.test(flag, async sub => {
      const { api, calls, opened } = await setup(sub, flag)
      assert.equal((await api.roomShares()).ok, false)
      assert.equal(await api.openShare(1), false)
      assert.deepEqual(calls, [])
      assert.deepEqual(opened, [])
    })
  }
})

test('有新记录才更新展开中的书桌，同一分钟原话相同但换了视频也能更新，聊天与翻译仍照常出现', async t => {
  const { app, bridge, room, click, items, reads, poll, opened } = await setup(t)
  bridge.history = { ok: true, exchanges: [whale] }
  await poll(whale)
  await click('desk-shares')
  const old = items()[0]
  await poll({ ...whale })
  assert.equal(reads().length, 1)
  assert.equal(items()[0], old)
  const next = { ...whale, bv: boat.bv }
  bridge.history = { ok: true, exchanges: [next, whale] }
  await poll(next)
  assert.equal(reads().length, 2)
  assert.equal(items().length, 2)
  await click(old)
  assert.deepEqual(opened, [])
  await click(items()[0])
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Bb422222B/'])
  const reply = { at: new Date(Date.now()).toISOString(), channel: '挂件', owner: '在吗', fish: '在呀' }
  bridge.history = { ok: true, exchanges: [reply, whale] }
  await poll(reply)
  assert.equal(reads().length, 3)
  assert.equal(items().length, 1)
  assert.equal(room.text.textContent, '在呀')
  const task = app.run("translate('/tmp/sample.pdf')")
  await room.settled()
  assert.equal(room.stage.dataset.state, 'translate')
  app.run("resolveTranslation({ outputPath: '/tmp/translated.pdf' })")
  await task
  assert.equal(room.stage.dataset.state, 'happy')
  assert.equal(room.text.textContent, '翻好了')
  assert.equal(items().length, 1)
  await click('share-close')
  await poll(boat)
  assert.equal(reads().length, 3)
  assert.equal(opened.length, 1)
})

test('关闭后再打开，前一次请求即使迟到也不能覆盖新卡片', async t => {
  const { bridge, click, reads, room, items, opened } = await setup(t)
  const late = Promise.withResolvers()
  bridge.history = late.promise
  await click('desk-shares')
  assert.equal(items().length, 0)
  await click('share-close')
  assert.equal(reads()[0].signal.aborted, true)
  bridge.history = { ok: true, exchanges: [boat] }
  await click('desk-shares')
  const seen = items()[0]
  late.resolve({ ok: true, exchanges: [whale] })
  await room.settled()
  assert.equal(items().length, 1)
  assert.equal(items()[0], seen)
  await click(seen)
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Bb422222B/'])
})

test('分享正在刷新时用 Tab 移到收起，结果返回后按回车仍只会关面板', async t => {
  const { bridge, room, poll, click, items, reads, opened } = await setup(t)
  await poll(whale)
  await click('desk-shares')
  items()[0].focus()
  const late = Promise.withResolvers()
  bridge.history = late.promise
  await poll(comment)
  assert.equal(reads().length, 2)
  room.els['share-close'].focus() // 用户趁读取未完成，改选了「收起」
  late.resolve({ ok: true, exchanges: [comment, boat, whale] })
  await room.settled()
  assert.equal(items()[0].dataset.bv, boat.bv)
  const focused = room.run('document.activeElement')
  await click(focused, { detail: 0 }) // 用回车触发当前焦点上的按钮
  assert.deepEqual(opened, [])
  assert.equal(room.els['share-panel'].open, false)
})

test('没有移焦时跟随同一个视频，刚收起又重开时不继承旧卡的焦点和点击', async t => {
  const { bridge, room, poll, click, items, opened } = await setup(t)
  await poll(whale)
  await click('desk-shares')
  const selected = items()[0]
  selected.focus()
  const late = Promise.withResolvers()
  bridge.history = late.promise
  await poll(comment)
  await click(selected, { detail: 0 })
  assert.deepEqual(opened, [], '读取期间不能按回车打开旧记录')
  late.resolve({ ok: true, exchanges: [comment, boat, whale] })
  await room.settled()
  const moved = items()[1]
  assert.equal(moved.dataset.bv, whale.bv)
  assert.equal(room.run('document.activeElement'), moved)
  room.els['share-panel'].close() // 原生 close 事件还在排队，立即重开
  await click('desk-shares')
  assert.equal(room.run('document.activeElement'), room.els['share-close'])
  await click(moved)
  assert.deepEqual(opened, [])
  await click(items()[0])
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Bb422222B/'])
})

test('没有钥匙不发请求，读取失败和确实没有分享要区分，重试成功才亮出有效按钮', async t => {
  const { app, bridge, calls, click, room, items, opened } = await setup(t)
  const status = () => room.els['share-status'].textContent
  app.run('readBridgeKey = () => null')
  await click('desk-shares')
  assert.equal(calls.length, 0)
  assert.equal(items().length, 0)
  const failure = status()
  assert.ok(failure)
  app.run("readBridgeKey = () => '测试钥匙'")
  for (const data of [null, { ok: false, exchanges: notebook }, { ok: true, exchanges: {} }]) {
    bridge.history = data
    await click('share-refresh')
    assert.equal(status(), failure)
    assert.equal(items().length, 0)
  }
  bridge.history = { ok: true, exchanges: [comment] }
  await click('share-refresh')
  assert.equal(items().length, 0)
  assert.notEqual(status(), failure)
  assert.match(status(), /分享/)
  bridge.history = { ok: true, exchanges: [whale] }
  await click('share-refresh')
  assert.equal(items().length, 1)
  assert.deepEqual(opened, [])
  await click(items()[0])
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Aa411111A/'])
})

test('断线和暂停立即作废原编号，连接恢复后只刷新一次，不自动打开', async t => {
  const { app, api, event, reads, poll, opened, room, click, items } = await setup(t)
  await poll(whale)
  const changed = []
  api.onSharesChanged(value => changed.push(value.offline))
  const first = await api.roomShares()
  await poll(false)
  await poll(false)
  assert.equal(await app.handlers['room:open-share'](event, first.items[0].id), false)
  assert.equal((await api.roomShares()).ok, false)
  assert.equal(reads().length, 1)
  await poll(whale)
  await poll(whale)
  assert.deepEqual(changed, [true, false])
  await click('desk-shares')
  assert.equal(items().length, 2)
  const old = items()[0]
  app.run('suspendPolling()')
  assert.equal(items().length, 0)
  assert.match(room.els['share-status'].textContent, /连接/)
  await click(old)
  app.run('resumePolling()')
  await room.settled()
  await poll(whale)
  await poll(whale)
  assert.equal(items().length, 2)
  assert.equal(reads().length, 3)
  assert.deepEqual(changed, [true, false, true, false])
  assert.deepEqual(opened, [])
})

test('打开原片的结果尚未返回时不重复打开，失败后可再次选择', async t => {
  const { app, api, opened } = await setup(t)
  const { items } = await api.roomShares()
  const pending = Promise.withResolvers()
  app.run('shell').openExternal = url => { opened.push(url); return pending.promise }
  const first = api.openShare(items[0].id)
  assert.equal(await api.openShare(items[0].id), false)
  pending.reject(new Error('模拟打不开'))
  assert.equal(await first, false)
  assert.equal(opened.length, 1)
  app.run('shell').openExternal = async url => { opened.push(url) }
  assert.equal(await api.openShare(items[1].id), true)
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Aa411111A/', 'https://www.bilibili.com/video/BV1Bb422222B/'])
})
