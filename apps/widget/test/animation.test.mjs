import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import test from 'node:test'
import { resolveTranslatorUrl } from '../lib/translator-path.mjs'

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
  return {
    dataset: {}, textContent: '', title: '', offsetWidth: 240,
    classList: {
      add: (...names) => names.forEach((s) => classes.add(s)),
      remove: (...names) => names.forEach((s) => classes.delete(s)),
      contains: (s) => classes.has(s),
      toggle: (s, enabled) => enabled ? classes.add(s) : classes.delete(s),
    },
    addEventListener() {},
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
    onProgress: () => { throw new Error('Renderer must not subscribe to fish:progress') },
  }
  const context = vm.createContext({
    window: { fish: api }, console, ...time,
    document: { body, getElementById: (id) => ({ fish, bubble })[id], addEventListener() {} },
  })
  vm.runInContext(read('renderer.js'), context)
  return { time, body, text, callbacks, send: (channel, payload) => callbacks[channel]?.(payload) }
}

function main(ui) {
  const logs = []
  const context = vm.createContext({
    ...ui.time, console: { log: (...s) => logs.push(s.join(' ')), warn() {}, error: (...s) => logs.push(s.join(' ')) },
    URL, path, fileURLToPath, resolveTranslatorUrl, os: { homedir: () => '/tmp' }, fs: { existsSync: () => true },
    process: { argv: ['electron', '.'], env: {} },
    app: { requestSingleInstanceLock: () => true, on() {}, whenReady: () => ({ then() {} }) },
    ipcMain: { on() {} }, shell: { showItemInFolder() {} },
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
  return { logs, run: (code) => vm.runInContext(code, context) }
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
  for (const [method, channel] of [['onWritingPhase', 'fish:writing-phase'], ['onTranslateDone', 'fish:translate-done']]) {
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
