/**
 * 测试替身：可控时钟、假 DOM 元素、在 vm 里跑真实的 renderer.js / room/room.js / main.mjs（Electron 和翻译模块换成替身）。
 * 各个 *.test.mjs 共用；本文件不是测试（没有 .test. 后缀）。
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { resolveTranslatorUrl } from '../lib/translator-path.mjs'
import * as room from '../lib/room.mjs'
import * as shares from '../lib/shares.mjs'
import * as sprites from '../lib/sprites.mjs'
import { TABLET_LABELS } from '../lib/tablet.mjs'
import { missingModels } from '../lib/models.mjs'
import { widgetDesk } from '../desktop3d/widget.mjs'
import { statusInterval } from '../desktop3d/follow.mjs'
import { roomSignals, roomActivity } from '../room3d/activity.mjs'
import { chooseWalkStyle } from '../room3d/walk-style.mjs'
import * as life from '../lib/life.mjs'
import * as interact from '../room/lib/interact.mjs'
import * as sound from '../room/lib/sound.mjs'

export const here = fileURLToPath(new URL('..', import.meta.url))
export const read = (name) => readFileSync(path.join(here, name), 'utf8')

export function clock() {
  let now = 0
  let nextId = 0
  const timers = new Map()
  return {
    now: () => now,
    setTimeout(fn, delay) { const id = ++nextId; timers.set(id, { at: now + delay, fn }); return id },
    clearTimeout(id) { timers.delete(id) },
    // requestAnimationFrame 当作 16 ms 后的一次 setTimeout，回调拿到当时的时间
    requestAnimationFrame(fn) { return this.setTimeout(() => fn(now), 16) },
    cancelAnimationFrame(id) { timers.delete(id) },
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

export function element() {
  const classes = new Set()
  const listeners = {}
  const properties = {}
  return {
    listeners, properties, hidden: true, value: '', focus() { this.focused = true },
    style: { setProperty(name, value) { properties[name] = value } }, dataset: {}, textContent: '', title: '', offsetWidth: 240, offsetHeight: 40,
    src: '', complete: true, naturalWidth: 328, children: [],
    appendChild(child) { this.children.push(child); return child },
    querySelector() { return null },
    classList: {
      add: (...names) => names.forEach((s) => classes.add(s)),
      remove: (...names) => names.forEach((s) => classes.delete(s)),
      contains: (s) => classes.has(s),
      toggle: (s, enabled) => enabled ? classes.add(s) : classes.delete(s),
    },
    addEventListener(name, fn) { listeners[name] = fn },
    attributes: {}, setAttribute(name, value) { this.attributes[name] = String(value) },
  }
}

/**
 * HTMLVideoElement 的最小替身（挂件的动画 #anim）：play() 返回 resolved promise（playRejects 时 rejected），
 * fire('canplay' | 'ended' | 'error') 手动触发事件；记下 src 变化、play/load/pause 次数。
 */
export function video() {
  const el = element()
  el.hidden = false
  el.tag = 'video'
  let src = ''
  Object.assign(el, {
    paused: true, muted: false, currentTime: 0, readyState: 0, plays: 0, loads: 0, pauses: 0, sources: [], playRejects: false,
    play() { this.plays++; if (this.playRejects) return Promise.reject(new Error('NotAllowedError')); this.paused = false; return Promise.resolve() },
    pause() { this.pauses++; this.paused = true },
    load() { this.loads++; this.readyState = 0; this.currentTime = 0 },
    removeAttribute(name) { if (name === 'src') src = '' },
    fire(name) { this.listeners[name]?.({ type: name, target: this }) },
  })
  Object.defineProperty(el, 'src', { get: () => src, set: (value) => { src = String(value); el.sources.push(src) }, enumerable: true })
  return el
}

/**
 * 在 vm 里跑 renderer.js（挂件窗口，只有紧凑模式）。
 * @param {{ readyState?: string, naturalWidth?: number, tabletFactory?: Function, deskFactory?: Function, withClip?: boolean }} options
 */
export function renderer({ readyState = 'loading', naturalWidth = 328, tabletFactory, deskFactory, withClip = false } = {}) {
  const time = clock()
  const body = element(), fish = element(), bubble = element(), text = element()
  fish.hidden = false // 真实 DOM 里 #fish 和 #bubble 不是 hidden；替身默认 hidden 是给输入框用的
  bubble.hidden = false
  const readyInfo = []
  const callbacks = {}
  bubble.querySelector = () => text
  const api = {
    onState: (cb) => { callbacks['fish:state'] = cb },
    onBubble: (cb) => { callbacks['fish:bubble'] = cb },
    onWritingPhase: (cb) => { callbacks['fish:writing-phase'] = cb },
    onTranslateDone: (cb) => { callbacks['fish:translate-done'] = cb },
    ...Object.fromEntries(['ChatIncoming', 'ChatReply', 'OpenChat'].map(name => ['on'+name, cb => { callbacks[name] = cb; callbacks['fish:' + name.replace(/[A-Z]/g, (s, i) => (i ? '-' : '') + s.toLowerCase())] = cb }])),
    say: async () => ({ ok: true }),
    ready: (info) => readyInfo.push(info),
    onProgress: () => { throw new Error('Renderer must not subscribe to fish:progress') },
    dragStart() { api.drags = (api.drags ?? 0) + 1 }, dragMove() {}, dragEnd() {}, openDsh() { api.opened = (api.opened ?? 0) + 1 },
    openRoom() { api.rooms = (api.rooms ?? 0) + 1 },
  }
  // The character is one <img id="sprite">.
  const extra = Object.fromEntries(['chat-form', 'chat-input', 'chat-close', 'sprite'].map(id => [id, element()]))
  const submit = element()
  extra['chat-form'].querySelector = () => submit
  extra.sprite.naturalWidth = naturalWidth
  if (tabletFactory) extra.tablet = element()
  if (withClip) extra.anim = video()
  if (deskFactory) {
    extra.desk = element()
    api.onDesk = cb => { callbacks['fish:desk'] = cb }
    api.deskReady = ok => { api.deskLoaded = ok }
  }
  const created = []
  const docListeners = {}
  const windowListeners = {}
  const context = vm.createContext({
    ...room, ...sprites, TABLET_LABELS, createTablet: tabletFactory, embedDesk: deskFactory, Date, Math,
    window: { fish: api, addEventListener(name, fn) { windowListeners[name] = fn } }, console, ...time,
    document: { body, readyState, getElementById: (id) => ({ fish, bubble, ...extra })[id], createElement: () => { const el = element(); created.push(el); return el }, addEventListener(name, fn) { docListeners[name] = fn } },
  })
  vm.runInContext(read('renderer.js').replace(/^import .*$/gm, ''), context)
  return {
    time, body, text, bubble, fish, api, extra, submit, callbacks, readyInfo, created, docListeners, windowListeners,
    sprite: extra.sprite, form: extra['chat-form'],
    send: (channel, payload) => callbacks[channel]?.(payload),
    run: (code) => vm.runInContext(code, context),
  }
}

/** BrowserWindow 替身：记下构造参数和事件处理器，webContents.send 走 dispatch（给 ui.send 或自定义）。 */
export function browserWindowDouble(dispatch = () => {}) {
  const instances = []
  class BrowserWindow {
    constructor(options) {
      this.options = options
      this.handlers = {}
      this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height }
      this.visible = false
      this.destroyed = false
      this.loaded = null
      this.sent = []
      this.scripts = []
      this.webContents = {
        send: (channel, payload) => { this.sent.push([channel, payload]); dispatch(channel, payload) },
        on() {}, setWindowOpenHandler() {},
        executeJavaScript: async (code) => { this.scripts.push(code); return null },
        capturePage: async () => ({ toPNG: () => Buffer.from('png') }),
      }
      instances.push(this)
    }
    on(name, fn) { this.handlers[name] = fn; return this }
    once(name, fn) { this.handlers[name] = fn; return this }
    emit(name, ...args) { return this.handlers[name]?.(...args) }
    loadFile(file, options) { this.loaded = { file, options } }
    show() { this.visible = true }
    showInactive() { this.visible = true }
    focus() {}
    hide() { this.visible = false }
    close() { const event = { prevented: false, preventDefault() { this.prevented = true } }; this.emit('close', event); if (!event.prevented) { this.destroyed = true; this.emit('closed') } return event }
    isVisible() { return this.visible }
    isDestroyed() { return this.destroyed }
    getBounds() { return { ...this.bounds } }
    setBounds(b) { this.bounds = { ...this.bounds, ...b } }
    getPosition() { return [this.bounds.x, this.bounds.y] }
    setMenuBarVisibility() {}
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
  }
  return { BrowserWindow, instances }
}

// 旧挂件测试给翻译替身的路径都是虚构的。拖入时登记原稿，成功返回时才登记
// 对应的输出，两者文件号不同。内容来自仓库样本，不打开虚构路径上的真实文件。
function translationFiles() {
  let sample, ino = 0n
  const files = new Map()
  function writePdf(file) {
    sample ??= readFileSync(new URL('../../../tests/fixtures/sample-en.pdf', import.meta.url))
    const mtimeMs = BigInt(Date.now())
    files.set(path.resolve(file), {
      dev: 1n, ino: ++ino, isFile: () => true, size: BigInt(sample.length),
      mtimeMs, mtimeNs: mtimeMs * 1_000_000n,
    })
  }
  return {
    writePdf,
    fs: {
      existsSync(file) { if (!files.has(path.resolve(file))) writePdf(file); return true },
      statSync: file => files.get(path.resolve(file)),
      openSync: file => files.get(path.resolve(file)),
      fstatSync: handle => handle,
      readSync: (_handle, buffer, offset, length, position) => sample.copy(buffer, offset, position, position + length),
      closeSync() {},
    },
  }
}

/** packaged：当成打好的包，值是包里有没有三维模型（{ models: false } = 经典原画版）。 */
export function main(ui, argv = ['electron', '.'], { packaged = null } = {}) {
  const logs = []
  const handlers = {}
  const onceHandlers = {}
  const appHandlers = {}
  const exits = []
  const windows = browserWindowDouble(ui.send)
  const pdf = translationFiles()
  const context = vm.createContext({
    ...room, ...life, Date, AbortSignal, JSON, Buffer, ...ui.time, console: { log: (...s) => logs.push(s.join(' ')), warn: (...s) => logs.push(s.join(' ')), error: (...s) => logs.push(s.join(' ')) },
    BrowserWindow: windows.BrowserWindow,
    URL, path, fileURLToPath, AbortController, ...shares, resolveTranslatorUrl, os: { homedir: () => '/tmp' },
    fs: { ...pdf.fs, readFileSync }, writePdf: pdf.writePdf,
    missingModels: packaged ? () => packaged.models ? [] : ['desktop3d/models/standing/jiujiu-h35.glb'] : missingModels,
    signalTranslation: () => () => {}, widgetDesk, statusInterval, roomSignals,
    process: { argv, env: {}, platform: 'darwin' },
    app: { isPackaged: Boolean(packaged), requestSingleInstanceLock: () => true, on(name, fn) { appHandlers[name] = fn }, whenReady: () => ({ then(fn) { appHandlers.ready = fn } }), getAppPath: () => here, exit(code) { exits.push(code) }, quit() { exits.push('quit') } },
    ipcMain: { on(ch, fn) { handlers[ch] = fn }, handle(ch, fn) { handlers[ch] = fn }, once(ch, fn) { onceHandlers[ch] = fn } }, shell: { showItemInFolder() {} },
    screen: { on() {} },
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
      const result = await new Promise((resolve, reject) => { resolveTranslation = resolve; rejectTranslation = reject })
      if (result?.outputPath) writePdf(result.outputPath)
      return result
    } })
  `, context)
  return { logs, handlers, onceHandlers, appHandlers, exits, windows: windows.instances, run: (code) => vm.runInContext(code, context) }
}

// 用同一个窗口的主框架转发 preload 消息。只传给对应的页面，不把小屋事件串给挂件。
export function preloadRoom(app, win, options = {}) {
  const sender = win.webContents
  sender.mainFrame = { url: new URL('../room/index.html', import.meta.url).href }
  const event = { sender, senderFrame: sender.mainFrame }
  const ipcRenderer = new EventEmitter()
  const sent = []
  const activation = { isActive: true }
  let api, room
  sender.send = (channel, payload) => {
    win.sent.push([channel, payload])
    ipcRenderer.emit(channel, {}, payload)
  }
  ipcRenderer.send = (channel, ...args) => {
    sent.push([channel, ...args])
    return app.handlers[channel](event, ...args)
  }
  ipcRenderer.invoke = async (...args) => ipcRenderer.send(...args)
  const contextBridge = { exposeInMainWorld(name, value) { if (name === 'fish') api = value } }
  vm.runInNewContext(read('preload.cjs'), {
    require(name) { assert.equal(name, 'electron'); return { ipcRenderer, contextBridge } },
    navigator: { userActivation: activation },
    get document() { return room?.run('document') },
  })
  room = roomRenderer({ fish: api, random: () => .5, ...options })
  return { room, api, sent, event, activation }
}

/**
 * 灯塔画室的替身，它的 create 交给 roomRenderer 当 createStage。记下挂件交来的动作、作息、灯和天色。
 * 什么时候载好（auto: false 时手动 finish / fail）、她做到哪一步、点中了什么，都由测试决定。
 */
export function lighthouse({ auto = true } = {}) {
  const visits = []
  function create(host) {
    const loading = Promise.withResolvers()
    const visit = {
      host, calls: [], actions: [], environment: {}, lamps: [], skies: [], held: null, paused: null, opened: 0, freed: null,
      get current() { return visit.actions.at(-1) },
      /** 她做到了哪一步。真的画室画完那一帧才会报。 */
      report(phase, command = visit.current) { host.report({ ...command, phase }) },
      finish() { loading.resolve(stage) },
      fail(error = new Error('模拟载入失败')) { loading.reject(error) },
    }
    const on = (name, note) => (value) => {
      assert.equal(visit.freed, null, '房间收回以后不该再碰它：' + name)
      visit.calls.push(name)
      note(value)
    }
    const stage = {
      perform: on('perform', (command) => visit.actions.push({ ...command })),
      setEnvironment: on('environment', (next) => Object.assign(visit.environment, next)),
      setLamp: on('lamp', (lit) => visit.lamps.push(lit)),
      setSky: on('sky', (name) => visit.skies.push(name)),
      hold: on('hold', (held) => { visit.held = held }),
      pause: on('pause', (paused) => { visit.paused = paused }),
      open: on('open', () => { visit.opened++ }),
      dispose: on('dispose', ({ afterPresent = false } = {}) => { visit.freed = { afterPresent } }),
    }
    visits.push(visit)
    if (auto) visit.finish()
    return loading.promise
  }
  return { create, visits, get at() { return visits.at(-1) } }
}

/**
 * 在 vm 里跑 room/room.js（小屋页面）和真实的 room3d/controller.mjs，元素按 room/index.html 里的 id 建。
 * @param {{ search?: string, fish?: object|null, reduced?: boolean, random?: Function|null, createStage?: Function }} options
 *   fish：window.fish 替身（null = 浏览器直接打开）；search：location.search；random：固定随机数；
 *   createStage：灯塔画室的替身（见 lighthouse），不给就一直停在载入中。页面要等一轮 settled() 才接好小屋。
 */
export function roomRenderer({ search = '', fish = {}, reduced = false, random = null, createStage = () => new Promise(() => {}) } = {}) {
  const time = clock()
  const html = read('room/index.html')
  let activeElement = null
  function focus() { activeElement = this; this.focused = true }
  /** 同一个元素上房间页和控制器都会挂监听，按顺序都触发。 */
  function part(props) {
    const el = Object.assign(element(), { hidden: false, focus }, props)
    el.addEventListener = (name, listener) => {
      const previous = el.listeners[name]
      el.listeners[name] = (event) => { previous?.(event); listener(event) }
    }
    return el
  }
  const els = Object.fromEntries(Array.from(html.matchAll(/<\w+[^>]*? id="([^"]+)"[^>]*>/g), ([tag, id]) => [id, part({ hidden: / hidden[ >]/.test(tag) })]))
  // 模拟原生对话框自动聚焦「收起」。关掉时立即改变 open，close 事件排到下一轮。
  Object.assign(els['share-panel'], {
    open: false,
    showModal() { this.open = true; els['share-close'].focus() },
    close() {
      if (!this.open) return
      this.open = false
      els['desk-shares'].focus()
      time.setTimeout(() => this.listeners.close?.(), 0)
    },
  })
  els['desk-shares'].click = () => els['desk-shares'].listeners.click()
  els['share-list'].replaceChildren = function (...children) {
    if (this.children.includes(activeElement)) activeElement = null
    this.children = children
  }
  const view = els['room3d-view']
  view.replaceChildren = (...children) => {
    view.children = children
    for (const child of children) child.remove = () => { view.children = view.children.filter((el) => el !== child) }
  }
  const text = element(), task = element()
  els.bubble.querySelector = () => text
  els['laptop-screen'].querySelector = () => task
  const callbacks = {}
  const interactions = [] // window.fish.interact(kind) 报上来的互动
  let ready = 0
  const api = fish === null ? null : {
    ...Object.fromEntries(['State', 'Bubble', 'ChatIncoming', 'ChatReply', 'TranslateDone', 'Growth', 'Life', 'RoomSound'].map((name) => [`on${name}`, (cb) => { callbacks[name] = cb }])),
    roomReady: () => { ready++ },
    roomConfig: async () => ({ packaged: true, has3d: true }),
    interact: (kind) => interactions.push(kind),
    ...fish,
  }
  const media = Object.assign(element(), { matches: reduced })
  const windowListeners = {}, docListeners = {}
  const context = vm.createContext({
    ...room, ...life, ...interact, ...sound, roomActivity, chooseWalkStyle, Date, JSON, URLSearchParams,
    console: { ...console, warn() {} },
    Math: random ? Object.create(Math, { random: { value: random } }) : Math,
    setTimeout: time.setTimeout, clearTimeout: time.clearTimeout,
    performance: { now: time.now },
    location: { search },
    createStage,
    window: { fish: api, addEventListener(name, fn) { const before = windowListeners[name]; windowListeners[name] = (event) => { before?.(event); fn(event) } }, matchMedia: () => media },
    document: {
      readyState: 'complete', visibilityState: 'visible', body: part(),
      get activeElement() { return activeElement },
      getElementById: (id) => els[id] ?? null,
      createElement: (tag) => part({ tag }),
      addEventListener(name, fn) { (docListeners[name] ??= []).push(fn) },
    },
  })
  const controller = read('room3d/controller.mjs').replace(/^export /gm, '')
    .replaceAll('import.meta.url', JSON.stringify(new URL('../room3d/controller.mjs', import.meta.url).href))
  vm.runInContext(`var bindRoom = (() => {\n${controller}\nreturn options => bindRoom(options, createStage)\n})()`, context)
  vm.runInContext(read('room/room.js').replace(/^import \{[\s\S]*?\} from '[^']+'\n/gm, ''), context)
  return {
    time, els, text, task, api, media, callbacks, windowListeners, interactions, view,
    stage: els.stage, bubble: els.bubble, growth: els.growth, caption: els['room3d-caption'], notice: els['room3d-notice'],
    ready: () => ready,
    demo: () => context.window.roomDemo,
    mode: () => context.document.body.dataset.room3d,
    send: (name, payload) => callbacks[name]?.(payload),
    visible(shown) {
      context.document.visibilityState = shown ? 'visible' : 'hidden'
      for (const fn of docListeners.visibilitychange ?? []) fn()
    },
    settled: () => new Promise((resolve) => setImmediate(resolve)),
    run: (code) => vm.runInContext(code, context),
  }
}
