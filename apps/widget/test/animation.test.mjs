import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import test from 'node:test'
import { resolveTranslatorUrl } from '../lib/translator-path.mjs'
import * as room from '../lib/room.mjs'

const here = fileURLToPath(new URL('..', import.meta.url))
const read = (name) => readFileSync(path.join(here, name), 'utf8')

function clock() {
  let now = 0
  let nextId = 0
  const timers = new Map()
  return {
    setTimeout(fn, delay) { const id = ++nextId; timers.set(id, { at: now + delay, fn }); return id },
    clearTimeout(id) { timers.delete(id) },
    advance(ms) {
      const end = now + ms
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        now = due[1].at
        timers.delete(due[0])
        due[1].fn()
      }
      now = end
    },
  }
}

function element() {
  const classes = new Set()
  const listeners = {}
  const properties = {}
  return {
    listeners, properties, hidden: true, value: '', focus() { this.focused = true },
    style: { setProperty(name, value) { properties[name] = value } }, dataset: {}, textContent: '', title: '', offsetWidth: 240,
    classList: {
      add: (...names) => names.forEach((s) => classes.add(s)),
      remove: (...names) => names.forEach((s) => classes.delete(s)),
      contains: (s) => classes.has(s),
      toggle: (s, enabled) => enabled ? classes.add(s) : classes.delete(s),
    },
    addEventListener(name, fn) { listeners[name] = fn },
  }
}

function renderer() {
  const time = clock()
  const body = element(), fish = element(), bubble = element(), text = element()
  const callbacks = {}
  bubble.querySelector = () => text
  const api = {
    onState: (cb) => { callbacks['fish:state'] = cb },
    onBubble: (cb) => { callbacks['fish:bubble'] = cb },
    onWritingPhase: (cb) => { callbacks['fish:writing-phase'] = cb },
    onTranslateDone: (cb) => { callbacks['fish:translate-done'] = cb },
    ...Object.fromEntries(['Mode', 'ChatIncoming', 'ChatReply', 'OpenChat'].map(name => ['on'+name, cb => { callbacks[name] = cb; callbacks['fish:' + name.replace(/[A-Z]/g, (s, i) => (i ? '-' : '') + s.toLowerCase())] = cb }])),
    say: async () => ({ ok: true }),
    onProgress: () => { throw new Error('Renderer must not subscribe to fish:progress') },
  }
  const extra = Object.fromEntries(['phone', 'chat-form', 'chat-input', 'chat-close'].map(id => [id, element()]))
  const submit = element()
  extra['chat-form'].querySelector = () => submit
  const context = vm.createContext({
    ...room, idleDelay: () => 20_000, Date,
    window: { fish: api }, console, ...time,
    document: { body, readyState: 'loading', querySelector: () => null, getElementById: (id) => ({ fish, bubble, ...extra })[id], addEventListener() {} },
  })
  vm.runInContext(read('renderer.js').replace(/^import .*$/gm, ''), context)
  return { time, body, text, bubble, fish, api, extra, submit, callbacks, send: (channel, payload) => callbacks[channel]?.(payload) }
}

function main(ui, argv = ['electron', '.']) {
  const logs = []
  const handlers = {}
  const context = vm.createContext({
    ...room, Date, AbortSignal, ...ui.time, console: { log: (...s) => logs.push(s.join(' ')), warn() {}, error: (...s) => logs.push(s.join(' ')) },
    URL, path, fileURLToPath, resolveTranslatorUrl, os: { homedir: () => '/tmp' }, fs: { existsSync: () => true },
    process: { argv, env: {} },
    app: { requestSingleInstanceLock: () => true, on() {}, whenReady: () => ({ then() {} }) },
    ipcMain: { on(ch, fn) { handlers[ch] = fn }, handle(ch, fn) { handlers[ch] = fn } }, shell: { showItemInFolder() {} },
    STATES: ['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline'],
    dispatch: ui.send,
  })
  // Execute the actual main-process flow with Electron and the translator replaced by doubles.
  const source = read('main.mjs').replace(/^import .*$/gm, '').replaceAll('import.meta.url', JSON.stringify(new URL('../main.mjs', import.meta.url).href))
  vm.runInContext(source, context)
  vm.runInContext(`
    rendererReady = true
    win = { isDestroyed: () => false, webContents: { send: dispatch } }
    let resolveTranslation, rejectTranslation
    loadTranslator = async () => ({ fake: false, translatePdf: async (_file, options) => {
      options.onProgress({ stage: 'Translate Paragraphs', percent: 10, message: 'hidden' })
      options.onProgress({ stage: 'Translate Paragraphs', percent: 80, message: 'hidden' })
      return new Promise((resolve, reject) => { resolveTranslation = resolve; rejectTranslation = reject })
    } })
  `, context)
  return { logs, handlers, run: (code) => vm.runInContext(code, context) }
}

test('seven states and wait overlay remain independent of writing phases', () => {
  const ui = renderer()
  for (const state of ['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline']) {
    ui.send('fish:state', { state })
    assert.equal(ui.body.dataset.state, state === 'wait' ? 'idle' : state)
  }
  ui.send('fish:state', { state: 'translate', badge: true })
  ui.send('fish:writing-phase', { stage: 'Typesetting' })
  assert.ok(ui.body.classList.contains('new-sheet'))
  assert.ok(ui.body.classList.contains('wait'))
  assert.equal(ui.text.textContent, '')
  ui.time.advance(550)
  assert.ok(!ui.body.classList.contains('new-sheet'))
  ui.send('fish:state', { state: 'sleep', badge: true })
  ui.send('fish:writing-phase', { stage: 'Save PDF' })
  assert.ok(!ui.body.classList.contains('new-sheet'))
  assert.ok(ui.body.classList.contains('wait'))
})

test('translation completes with a held handoff, completion bubble, then idle', async () => {
  const ui = renderer(), app = main(ui)
  const phases = []
  const cue = ui.callbacks['fish:writing-phase']
  ui.callbacks['fish:writing-phase'] = (p) => { phases.push(p); cue(p) }
  const translating = app.run("translate('/tmp/sample-en.pdf')")
  await new Promise(setImmediate)
  assert.equal(ui.body.dataset.state, 'translate')
  assert.equal(phases.length, 1, 'Only a changed stage should move the paper')
  assert.deepEqual(Object.keys(phases[0]), ['stage'])
  app.run("resolveTranslation({ outputPath: '/tmp/translated.pdf' })")
  await translating
  assert.ok(app.logs.includes('[bubble] 翻好了'))
  assert.equal(ui.text.textContent, '翻好了')
  assert.ok(ui.body.classList.contains('handoff'))
  ui.time.advance(2000)
  assert.ok(ui.body.classList.contains('handoff'))
  ui.time.advance(600)
  assert.equal(ui.body.dataset.state, 'idle')
  assert.ok(!ui.body.classList.contains('handoff'))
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
  assert.ok(!ui.body.classList.contains('handoff'))
  app.run("rejectTranslation(new Error('test failure'))")
  await task
  assert.ok(!ui.body.classList.contains('handoff'))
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
  for (const [method, channel] of [['onWritingPhase', 'fish:writing-phase'], ['onTranslateDone', 'fish:translate-done'], ['onMode', 'fish:mode'], ['onChatIncoming', 'fish:chat-incoming'], ['onChatReply', 'fish:chat-reply'], ['onOpenChat', 'fish:open-chat']]) {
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

test('phone interrupts idle, keeps reading across polls, times out, and reply lasts eight seconds', () => {
  const ui = renderer()
  ui.send('fish:state', { state: 'idle' })
  ui.callbacks.ChatIncoming()
  assert.equal(ui.fish.properties['--x'], String(room.ANCHORS.phone.x) + 'px')
  assert.ok(ui.body.classList.contains('walking'))
  ui.time.advance(room.WALK_MS)
  assert.ok(!ui.body.classList.contains('walking'))
  ui.time.advance(30_000)
  ui.send('fish:state', { state: 'watch', badge: true })
  assert.ok(ui.body.classList.contains('reading'))
  assert.equal(ui.fish.properties['--x'], String(room.ANCHORS.phone.x) + 'px')
  ui.time.advance(30_000)
  assert.ok(!ui.body.classList.contains('reading'))
  assert.equal(ui.fish.properties['--x'], String(room.ANCHORS.desk.x) + 'px')
  ui.callbacks.ChatIncoming()
  ui.callbacks.ChatReply({ fish: '🐳'.repeat(61) })
  assert.ok(!ui.body.classList.contains('reading'))
  assert.equal(ui.text.textContent, '🐳'.repeat(60) + '…')
  ui.time.advance(7999)
  assert.ok(ui.bubble.classList.contains('show'))
  ui.time.advance(1)
  assert.ok(!ui.bubble.classList.contains('show'))
})

test('compact cancels idle roaming and switching back keeps the current phone interaction', () => {
  const ui = renderer()
  ui.send('fish:state', { state: 'idle' })
  ui.time.advance(20_001)
  assert.ok(ui.body.dataset.action)
  ui.callbacks.Mode('compact')
  assert.ok(ui.body.classList.contains('compact'))
  assert.equal(ui.body.dataset.action, undefined)
  ui.time.advance(120_000)
  assert.equal(ui.body.dataset.action, undefined)
  ui.callbacks.ChatIncoming()
  ui.callbacks.Mode('room')
  assert.ok(ui.body.classList.contains('reading'))
  assert.equal(ui.fish.properties['--x'], String(room.ANCHORS.phone.x) + 'px')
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
  // 启动后第一次拿到 chat 只记住，不演启动前的旧消息
  app.run(`processChat({ lastIncomingAt: '2026-11-05T03:00:00Z', latest: { at: '2026-11-05T03:00:00Z', fish: '昨天的回复' } })`)
  assert.ok(!ui.body.classList.contains('reading'))
  assert.equal(ui.text.textContent, '')
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:00:01Z', latest: { at: '2026-11-05T03:00:00Z', fish: '昨天的回复' } })`)
  assert.ok(ui.body.classList.contains('reading'))
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:00:01Z', latest: { at: '2026-11-05T04:00:02Z', fish: '收到啦' } })`)
  assert.equal(ui.text.textContent, '收到啦')
  assert.ok(!ui.body.classList.contains('reading'))
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:00:01Z', latest: { at: '2026-11-05T04:00:02Z', fish: '收到啦' } })`)
  assert.equal(app.logs.filter(s => s.startsWith('[chat-incoming]')).length, 1)
  assert.equal(app.logs.filter(s => s.startsWith('[chat-reply]')).length, 1)
  app.run(`processChat({ lastIncomingAt: '2026-11-05T04:05:00Z', latest: { at: '2026-11-05T04:00:02Z', fish: '旧消息的回复' } })`)
  assert.ok(ui.body.classList.contains('reading'))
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
  assert.ok(ui.body.classList.contains('reading'))
  app.run(`chatSeeded = true`)
  app.run(`processChat({ lastIncomingAt: new Date().toISOString(), latest: null })`)
  assert.equal(app.logs.filter(s => s.startsWith('[chat-incoming]')).length, 1, 'Polling a local send must not restart reading')
  ui.callbacks.ChatReply({ fish: '完成' })
  app.run(`fetch = async () => ({ ok: false, status: 503, json: async () => ({ error: '暂时不可用' }) })`)
  assert.equal((await app.handlers['fish:say']({}, '测试')).error, '暂时不可用')
  assert.ok(!ui.body.classList.contains('reading'))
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
  assert.ok(ui.body.classList.contains('reading'))
  ui.time.advance(2999)
  assert.ok(!app.logs.some(s => s.startsWith('[chat-reply]')))
  ui.time.advance(1)
  assert.ok(app.logs.some(s => s.startsWith('[chat-reply]')))
  assert.ok(!ui.body.classList.contains('reading'))
  assert.match(ui.text.textContent, /收到啦/)
})

test('mode restores from widget.json, resizes on screen, saves mode and uses current size when dragging', () => {
  const ui = renderer(), app = main(ui)
  app.run(`
    let stored = { x: 600, y: 200, mode: 'compact' }
    fs.readFileSync = () => JSON.stringify(stored)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
    screen = {
      getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1280, height: 800 } }],
      getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }),
      getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }),
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    }
  `)
  assert.equal(app.run('initialPosition().x'), 600)
  assert.equal(app.run('windowSize().width'), 250)
  app.run(`
    let bounds = { x: 1000, y: 600, width: 250, height: 310 }
    win.getBounds = () => bounds
    win.getPosition = () => [bounds.x, bounds.y]
    win.setBounds = (value) => { bounds = value }
    setMode('room')
  `)
  assert.equal(app.run('bounds.width'), 420)
  assert.equal(app.run('bounds.height'), 320)
  assert.equal(app.run('bounds.x'), 860)
  assert.equal(app.run('bounds.y'), 480)
  ui.time.advance(500)
  assert.equal(app.run('stored.mode'), 'room')
  app.run("setMode('compact')")
  app.handlers['fish:drag-start']()
  app.handlers['fish:drag-move']()
  assert.equal(app.run('bounds.width'), 250)
  assert.equal(app.run('bounds.height'), 310)
})
