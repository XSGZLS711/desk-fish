import assert from 'node:assert/strict'
import vm from 'node:vm'
import test from 'node:test'
import { read, renderer, main } from './harness.mjs'

test('七种状态只改断线变灰和角标，等确认时底下照旧', () => {
  const ui = renderer()
  const on = name => ui.body.classList.contains(name)
  for (const state of ['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline']) {
    ui.send('fish:state', { state })
    assert.equal(ui.body.dataset.state, state === 'wait' ? 'idle' : state)
    assert.equal(on('offline'), state === 'offline')
    assert.equal(on('wait'), state === 'wait')
  }
  ui.send('fish:state', { state: 'sleep', badge: true })
  assert.ok(on('wait'))
  ui.send('fish:state', { state: 'dancing' })
  assert.equal(ui.body.dataset.state, 'idle')
  assert.ok(!on('wait'))
})

test('翻译成功后说一声「翻好了」，2.6 秒后回到发呆', async () => {
  const ui = renderer(), app = main(ui)
  const translating = app.run("translate('/tmp/sample-en.pdf')")
  await new Promise(setImmediate)
  assert.equal(ui.body.dataset.state, 'translate')
  app.run("resolveTranslation({ outputPath: '/tmp/translated.pdf' })")
  await translating
  assert.ok(app.logs.includes('[bubble] 翻好了'))
  assert.equal(ui.text.textContent, '翻好了')
  assert.equal(ui.body.dataset.state, 'happy')
  ui.time.advance(2599)
  assert.equal(ui.body.dataset.state, 'happy')
  ui.time.advance(1)
  assert.equal(ui.body.dataset.state, 'idle')
})

test('a new translation cancels old completion timers and failures never hand out', async () => {
  const ui = renderer(), app = main(ui)
  let task = app.run("translate('/tmp/first.pdf')")
  await new Promise(setImmediate)
  app.run("resolveTranslation({ outputPath: '/tmp/first-out.pdf' })")
  await task
  ui.time.advance(1000)
  task = app.run("translate('/tmp/second.pdf')")
  await new Promise(setImmediate)
  ui.time.advance(2000)
  assert.equal(ui.body.dataset.state, 'translate')
  app.run("rejectTranslation(new Error('test failure'))")
  await task
  assert.equal(ui.body.dataset.state, 'offline', '回到最近一次读到的状态')
  assert.match(ui.text.textContent, /翻译失败/)
})

test('preload preserves existing progress API and exposes unsubscribable animation events', () => {
  let api
  const listeners = new Map()
  const ipc = { on: (ch, fn) => listeners.set(ch, fn), removeListener: (ch) => listeners.delete(ch) }
  vm.runInNewContext(read('preload.cjs'), {
    require: () => ({ contextBridge: { exposeInMainWorld: (_name, value) => { api = value } }, ipcRenderer: ipc }),
  })
  assert.equal(typeof api.onProgress, 'function')
  for (const [method, channel] of [['onTranslateDone', 'fish:translate-done'], ['onChatIncoming', 'fish:chat-incoming'], ['onChatReply', 'fish:chat-reply'], ['onOpenChat', 'fish:open-chat']]) {
    let seen = false
    const off = api[method](() => { seen = true })
    listeners.get(channel)({}, { stage: 'Typesetting' })
    assert.ok(seen)
    off()
    assert.ok(!listeners.has(channel))
  }
  assert.doesNotMatch(read('index.html'), /id="progress"|role="progressbar"|class="pct"/)
  assert.doesNotMatch(read('renderer.js'), /onProgress|fish:progress|p\.percent/)
})

test('来信时收起气泡，回复最多显示六十个字，停八秒', () => {
  const ui = renderer()
  ui.send('fish:bubble', { text: '在看视频', ms: 6000 })
  ui.callbacks.ChatIncoming()
  assert.ok(!ui.bubble.classList.contains('show'))
  ui.callbacks.ChatReply({ fish: '🐳'.repeat(61) })
  assert.equal(ui.text.textContent, '🐳'.repeat(60) + '…')
  ui.time.advance(7999)
  assert.ok(ui.bubble.classList.contains('show'))
  ui.time.advance(1)
  assert.ok(!ui.bubble.classList.contains('show'))
})

test('chat input sends trimmed text, keeps failed drafts and closes with Escape', async () => {
  const ui = renderer()
  const form = ui.extra['chat-form'], input = ui.extra['chat-input']
  ui.callbacks.OpenChat()
  assert.equal(form.hidden, false)
  assert.ok(input.focused)
  input.value = '  你好  '
  const sent = []
  ui.api.say = async (text) => { sent.push(text); return { ok: true } }
  await form.listeners.submit({ preventDefault() {} })
  assert.deepEqual(sent, ['你好'])
  assert.equal(input.value, '')
  assert.equal(form.hidden, true)
  ui.callbacks.OpenChat()
  input.value = '再试一次'
  ui.api.say = async () => ({ ok: false, error: 'HTTP 503' })
  await form.listeners.submit({ preventDefault() {} })
  assert.equal(ui.text.textContent, 'HTTP 503')
  assert.equal(input.value, '再试一次')
  assert.equal(form.hidden, false)
  assert.ok(!ui.submit.disabled)
  form.listeners.keydown({ key: 'Escape', preventDefault() {} })
  assert.equal(form.hidden, true)
})

test('poll chat flow emits each event once and does not use an old reply for a new message', () => {
  const ui = renderer(), app = main(ui)
  const incoming = () => app.logs.filter(s => s.startsWith('[chat-incoming]')).length
  // 启动后第一次拿到 chat 只记住，不演启动前的旧消息
  app.run(`processChat({ lastIncomingAt: '2026-11-05T03:00:00Z', latest: { at: '2026-11-05T03:00:00Z', fish: '昨天的回复' } })`)
  assert.equal(incoming(), 0)
  assert.equal(ui.text.textContent, '')
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:00:01Z', latest: { at: '2026-11-05T03:00:00Z', fish: '昨天的回复' } })`)
  assert.equal(incoming(), 1)
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:00:01Z', latest: { at: '2026-11-05T04:00:02Z', fish: '收到啦' } })`)
  assert.equal(ui.text.textContent, '收到啦')
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:00:01Z', latest: { at: '2026-11-05T04:00:02Z', fish: '收到啦' } })`)
  assert.equal(incoming(), 1)
  assert.equal(app.logs.filter(s => s.startsWith('[chat-reply]')).length, 1)
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:05:00Z', latest: { at: '2026-11-05T04:00:02Z', fish: '旧消息的回复' } })`)
  assert.equal(incoming(), 2)
  assert.equal(app.logs.filter(s => s.startsWith('[chat-reply]')).length, 1)
  // 同一分钟里她又回了一句：at 相同、内容不同，也要显示
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:05:00Z', latest: { at: '2026-11-05T04:05:00Z', fish: '第一句' } })`)
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:05:00Z', latest: { at: '2026-11-05T04:05:00Z', fish: '第二句' } })`)
  assert.equal(ui.text.textContent, '第二句')
  assert.equal(app.logs.filter(s => s.startsWith('[chat-reply]')).length, 3)
})

test('say POST uses key and text, reads immediately on success and reports HTTP/network failures', async () => {
  const ui = renderer(), app = main(ui)
  app.run(`
    readBridgeKey = () => 'test-only-key'
    let request
    fetch = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ ok: true, sessionId: 's1' }) } }
  `)
  const result = await app.handlers['fish:say']({}, '  你好  ')
  assert.equal(result.ok, true)
  assert.equal(result.sessionId, 's1')
  assert.equal(app.run('request.url'), 'http://127.0.0.1:57544/desk-fish/say')
  assert.equal(app.run('request.options.method'), 'POST')
  assert.equal(app.run("request.options.headers['X-Desk-Fish-Key']"), 'test-only-key')
  assert.equal(app.run('request.options.body'), '{"text":"你好"}')
  app.run(`chatSeeded = true`)
  app.run(`processChat({ lastIncomingAt: new Date().toISOString(), latest: null })`)
  assert.equal(app.logs.filter(s => s.startsWith('[chat-incoming]')).length, 1, 'Polling a local send must not restart reading')
  ui.callbacks.ChatReply({ fish: '完成' })
  app.run(`fetch = async () => ({ ok: false, status: 503, json: async () => ({ error: '暂时不可用' }) })`)
  assert.equal((await app.handlers['fish:say']({}, '测试')).error, '暂时不可用')
  app.run(`fetch = async () => { throw new Error('network down') }`)
  assert.equal((await app.handlers['fish:say']({}, '测试')).error, 'network down')
  app.run('readBridgeKey = () => null')
  assert.match((await app.handlers['fish:say']({}, '测试')).error, /bridge.key/)
  assert.equal((await app.handlers['fish:say']({}, ' ')).ok, false)
  assert.equal((await app.handlers['fish:say']({}, { text: 'bad' })).ok, false)
})

test('chat-demo drives the main-process incoming/reply logs three seconds apart', () => {
  const ui = renderer(), app = main(ui, ['electron', '.', '--chat-demo'])
  app.run('rendererReady = false; startPolling = () => {}')
  app.handlers['fish:ready']()
  ui.time.advance(1200)
  assert.ok(app.logs.some(s => s.startsWith('[chat-incoming]')))
  ui.time.advance(2999)
  assert.ok(!app.logs.some(s => s.startsWith('[chat-reply]')))
  ui.time.advance(1)
  assert.ok(app.logs.some(s => s.startsWith('[chat-reply]')))
  assert.match(ui.text.textContent, /收到啦/)
})

test('widget.json: an old saved mode (room / wallpaper) is ignored, the window is always compact, drags keep the size and saves drop mode', () => {
  const plain = (v) => JSON.parse(JSON.stringify(v)) // vm 那边的对象原型不同，比内容
  for (const old of ['wallpaper', 'room', 'compact', undefined]) {
    const ui = renderer(), app = main(ui)
    app.run(`
      let stored = { x: 600, y: 200, mode: ${JSON.stringify(old ?? null)}, room: { x: 50, y: 60, width: 1000, height: 700 } }
      fs.readFileSync = () => JSON.stringify(stored)
      fs.mkdirSync = () => {}
      fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
      let cursor = { x: 0, y: 0 }
      screen = {
        getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1280, height: 800 } }],
        getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }),
        getCursorScreenPoint: () => cursor,
      }
      createWindow()
    `)
    const win = app.windows[0]
    assert.deepEqual(plain(win.bounds), { x: 600, y: 200, width: 250, height: 310 }, `mode=${old} 也是紧凑窗口`)
    assert.ok(win.loaded.file.endsWith('index.html'))
    assert.ok(app.logs.includes('[widget] 窗口 250x310 @ 600,200'))
    app.handlers['fish:drag-start']()
    app.run('cursor = { x: 20, y: 30 }')
    app.handlers['fish:drag-move']()
    assert.deepEqual(plain(win.bounds), { x: 620, y: 230, width: 250, height: 310 })
    app.handlers['fish:drag-end']()
    ui.time.advance(500)
    assert.deepEqual(plain(app.run('stored')), { x: 620, y: 230, room: { x: 50, y: 60, width: 1000, height: 700 }, sound: { enabled: true } }, '不再写 mode，房间窗口的大小位置照旧；音效开关一起写')
  }
  assert.doesNotMatch(read('main.mjs'), /setMode|--mode=|fish:mode/)
})

test('挂件只有三维这一种画面：旧的 2D 选择不起作用，下次保存时去掉，菜单里也没有', () => {
  const ui = renderer(), app = main(ui)
  app.run(`
    let stored = { x: 60, y: 20, appearance: 'classic' }
    fs.readFileSync = () => JSON.stringify(stored)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
    screen.getAllDisplays = () => [{ workArea: { x: 0, y: 0, width: 1280, height: 800 } }]
    Menu = { buildFromTemplate: items => items }
    createWindow()
    win.showInactive()
    pushState()
    saveWidgetState()
  `)
  const [, desk] = app.windows[0].sent.find(([channel]) => channel === 'fish:desk')
  assert.equal(desk.command.activity, 'idle')
  assert.equal(app.run("'appearance' in stored"), false)
  assert.equal(app.run('stored.x'), 60)
  assert.ok(!app.run('buildMenu()').some(item => /形象|原画/.test(item.label)))
  const html = read('index.html')
  assert.doesNotMatch(html, /<img|<video|\.png|\.webm/)
  assert.doesNotMatch(read('fish.css') + read('renderer.js'), /sprite|\.png|\.webm/)
})
