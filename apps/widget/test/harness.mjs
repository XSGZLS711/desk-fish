/**
 * 测试替身：可控时钟、假 DOM 元素、在 vm 里跑真实的 renderer.js / room/room.js / main.mjs（Electron 和翻译模块换成替身）。
 * animation.test.mjs、scene.test.mjs 共用；本文件不是测试（没有 .test. 后缀）。
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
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
import { createRoomLife } from '../room3d/life.mjs'
import { explainWalkStyle } from '../room3d/walk-style.mjs'
import * as scene from '../room/lib/scene.mjs'
import * as interact from '../room/lib/interact.mjs'
import * as sound from '../room/lib/sound.mjs'
import * as puppet from '../room/lib/puppet.mjs'
import * as motion from '../room/lib/motion.mjs'

export const here = fileURLToPath(new URL('..', import.meta.url))
export const read = (name) => readFileSync(path.join(here, name), 'utf8')
/** 旧的整套场景（自由走动、合成图、sprite 走路，2026-11-08 首尾帧片子换上之前的 scene2.json）：房间页的走路 / 坐下 / 作息这些机制都还在（熄灯时、没登记片子时照样用），测试拿它测。 */
export const CLASSIC_SCENE = 'test/fixtures/scene2-classic.json'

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
    style: { setProperty(name, value) { properties[name] = value } }, dataset: {}, textContent: '', title: '', offsetWidth: 240,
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
 * HTMLVideoElement 的最小替身（房间页的过渡片 #clip）：play() 返回 resolved promise（playRejects 时 rejected），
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
    ...room, ...scene, Date, AbortSignal, JSON, Buffer, ...ui.time, console: { log: (...s) => logs.push(s.join(' ')), warn: (...s) => logs.push(s.join(' ')), error: (...s) => logs.push(s.join(' ')) },
    BrowserWindow: windows.BrowserWindow,
    URL, path, fileURLToPath, AbortController, ...shares, resolveTranslatorUrl, os: { homedir: () => '/tmp' },
    fs: { ...pdf.fs, readFileSync, readdirSync }, writePdf: pdf.writePdf,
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
export function preloadRoom(app, win, sceneJson = JSON.parse(read('assets/room2/scene2.json'))) {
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
  room = roomRenderer({ fish: api, random: () => .5, sceneJson })
  return { room, api, sent, event, activation }
}

/**
 * 在 vm 里跑 room/room.js（独立房间场景页）。
 * @param {{ sceneJson?: object|null, fetchOk?: boolean, search?: string, fish?: object|null, screen?: { width: number, height: number }, reduced?: boolean, withClip?: boolean }} options
 *   sceneJson：fetch 返回的 scene2.json 内容（null = fetch 失败）；fish：window.fish 替身（null = 浏览器直接打开）；search：location.search；
 *   withClip：页面上有没有过渡片 <video id="clip">（video() 替身，ui.clip）。
 */
export function roomRenderer({ search = '', sceneJson = JSON.parse(read(CLASSIC_SCENE)), fetchOk = true, fish = {}, screen = { width: 960, height: 640 }, reduced = false, imagesLoad = true, withClip = true, random = null } = {}) {
  const time = clock()
  const ids = ['stage', 'bg', 'things', 'actor', 'pose-a', 'pose-b', 'rain', 'lamp', 'lampoff', 'lamp-tint-clip', 'steam', 'bubble', 'growth', 'phone-screen', 'laptop-screen',
    'desk-shares', 'share-panel', 'share-list', 'share-status', 'share-refresh', 'share-close']
  let activeElement = null
  function focus() { activeElement = this }
  const els = Object.fromEntries(ids.map((id) => [id, Object.assign(element(), { focus })]))
  for (const el of Object.values(els)) el.hidden = false
  // 模拟原生对话框自动聚焦「收起」。关掉时立即改变 open，close 事件排到下一轮。
  els['desk-shares'].hidden = true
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
  els['share-list'].replaceChildren = function (...children) {
    if (this.children.includes(activeElement)) activeElement = null
    this.children = children
  }
  if (withClip) els.clip = video()
  els['pose-a'].classList.add('active')
  const text = element()
  els.bubble.querySelector = () => text
  // 亮屏卡片里的几个小元素（时间、消息、任务）
  const screenParts = { time: element(), msg: element(), task: element() }
  els['phone-screen'].querySelector = (sel) => screenParts[sel.replace('.', '')] ?? null
  els['laptop-screen'].querySelector = (sel) => screenParts[sel.replace('.', '')] ?? null
  const callbacks = {}
  const readyInfo = []
  const interactions = [] // window.fish.interact(kind) 报上来的互动
  const api = fish === null ? null : {
    ...Object.fromEntries(['State', 'Bubble', 'ChatIncoming', 'ChatReply', 'TranslateDone', 'Growth', 'Life', 'ChatLatest', 'RoomSound', 'RoomGo'].map((name) => [`on${name}`, (cb) => { callbacks[name] = cb }])),
    roomReady: (info) => readyInfo.push({ ...info }),
    sceneConfig: async () => ({ scene: sceneJson, error: sceneJson ? null : '没有' }),
    interact: (kind) => interactions.push(kind),
    ...fish,
  }
  const created = []
  const documentElement = element()
  const windowListeners = {}
  const docListeners = {}
  const fetched = []
  const context = vm.createContext({
    ...scene, ...room, ...interact, ...sound, ...puppet, ...motion, roomActivity, createRoomLife, explainWalkStyle, Date, Math: random ? Object.create(Math, { random: { value: random } }) : Math, JSON, URLSearchParams, console, Uint8Array, Number, Boolean, String, Object, Array, // random：固定随机数（走路弯度、循环间隔……）
    setTimeout: time.setTimeout, clearTimeout: time.clearTimeout, requestAnimationFrame: (fn) => time.requestAnimationFrame(fn), cancelAnimationFrame: (id) => time.cancelAnimationFrame(id),
    performance: { now: time.now },
    location: { search },
    fetch: async (url) => { fetched.push(url); if (!fetchOk) throw new Error('fetch 不可用'); return { ok: true, json: async () => sceneJson } },
    window: { fish: api, innerWidth: screen.width, innerHeight: screen.height, addEventListener(name, fn) { windowListeners[name] = fn }, matchMedia: () => ({ matches: reduced, addEventListener() {} }) },
    document: {
      readyState: 'complete', visibilityState: 'visible', documentElement,
      get activeElement() { return activeElement },
      getElementById: (id) => els[id],
      createElement: (tag) => { const el = element(); el.tag = tag; el.hidden = false; el.focus = focus; if (tag === 'img') { el.complete = imagesLoad; el.naturalWidth = imagesLoad ? 300 : 0; el.naturalHeight = imagesLoad ? 400 : 0 } created.push(el); return el },
      addEventListener(name, fn) { (docListeners[name] ??= []).push(fn) },
    },
  })
  vm.runInContext(read('room/room.js').replace(/^import \{[\s\S]*?\} from '[^']+'\n/gm, ''), context)
  const roomDemo = () => vm.runInContext('window.roomDemo', context)
  return {
    time, els, text, api, callbacks, readyInfo, created, documentElement, windowListeners, fetched, interactions, screenParts,
    clip: els.clip ?? null, stage: els.stage, actor: els.actor, poses: [els['pose-a'], els['pose-b']], bubble: els.bubble, rain: els.rain, lamp: els.lamp, lampOff: els.lampoff, tintClip: els['lamp-tint-clip'], steam: els.steam, growth: els.growth,
    send: (name, payload) => callbacks[name]?.(payload),
    visible(shown) {
      context.document.visibilityState = shown ? 'visible' : 'hidden'
      for (const fn of docListeners.visibilitychange ?? []) fn()
    },
    demo: roomDemo,
    /** 当前显示的那张图的 src */
    shown: () => { const active = els['pose-a'].classList.contains('active') ? els['pose-a'] : els['pose-b']; return active.src },
    place: () => ({ x: parseFloat(els.actor.properties['--x']), y: parseFloat(els.actor.properties['--y']), height: parseFloat(els.actor.properties['--h']), facing: Number(els.actor.properties['--facing']) }),
    /** 组件名 → { el, shown（当前显示那张 <img> 的 src）, scale, z } */
    things: () => Object.fromEntries(els.things.children.map((el) => {
      const active = el.children.find((img) => img.classList.contains('active'))
      return [el.dataset.name, { el, shown: active?.src, scale: Number(active?.properties['--s']), z: Number(el.properties['--z']) }]
    })),
    settled: () => new Promise((resolve) => setImmediate(resolve)),
    run: (code) => vm.runInContext(code, context),
  }
}
