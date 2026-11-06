/**
 * 测试替身：可控时钟、假 DOM 元素、在 vm 里跑真实的 renderer.js / room/room.js / main.mjs（Electron 和翻译模块换成替身）。
 * animation.test.mjs、wallpaper.test.mjs、scene.test.mjs 共用；本文件不是测试（没有 .test. 后缀）。
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { resolveTranslatorUrl } from '../lib/translator-path.mjs'
import * as room from '../lib/room.mjs'
import * as sprites from '../lib/sprites.mjs'
import * as wallpaper from '../lib/wallpaper.mjs'
import * as scene from '../room/lib/scene.mjs'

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
    style: { setProperty(name, value) { properties[name] = value } }, dataset: {}, textContent: '', title: '', offsetWidth: 240,
    src: '', complete: true, naturalWidth: 328, children: [],
    rect: null, // 设了就是 getBoundingClientRect 的返回值（壁纸模式的指针命中测试用）
    getBoundingClientRect() { return this.rect ?? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } },
    appendChild(child) { this.children.push(child); return child },
    querySelector() { return null },
    classList: {
      add: (...names) => names.forEach((s) => classes.add(s)),
      remove: (...names) => names.forEach((s) => classes.delete(s)),
      contains: (s) => classes.has(s),
      toggle: (s, enabled) => enabled ? classes.add(s) : classes.delete(s),
    },
    addEventListener(name, fn) { listeners[name] = fn },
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
    fire(name) { this.listeners[name]?.({ type: name, target: this }) },
  })
  Object.defineProperty(el, 'src', { get: () => src, set: (value) => { src = String(value); el.sources.push(src) }, enumerable: true })
  return el
}

/**
 * 在 vm 里跑 renderer.js。
 * @param {{ readyState?: string, naturalWidth?: number, wallpaperConfig?: object|null, screen?: { width: number, height: number } }} options
 *   wallpaperConfig：api.wallpaperConfig() 的返回值（主进程 fish:wallpaper-config 的格式）；不给就不暴露这个方法（像旧 preload）。
 */
export function renderer({ readyState = 'loading', naturalWidth = 328, wallpaperConfig = undefined, screen = { width: 1280, height: 832 } } = {}) {
  const time = clock()
  const body = element(), fish = element(), bubble = element(), text = element()
  fish.hidden = false // 真实 DOM 里 #fish 和 #bubble 不是 hidden；替身默认 hidden 是给输入框用的
  bubble.hidden = false
  const readyInfo = []
  const callbacks = {}
  const ignoreMouse = [] // 渲染层发给主进程的 fish:set-ignore-mouse 序列
  bubble.querySelector = () => text
  const api = {
    onState: (cb) => { callbacks['fish:state'] = cb },
    onBubble: (cb) => { callbacks['fish:bubble'] = cb },
    onWritingPhase: (cb) => { callbacks['fish:writing-phase'] = cb },
    onTranslateDone: (cb) => { callbacks['fish:translate-done'] = cb },
    ...Object.fromEntries(['Mode', 'Screen', 'ChatIncoming', 'ChatReply', 'OpenChat'].map(name => ['on'+name, cb => { callbacks[name] = cb; callbacks['fish:' + name.replace(/[A-Z]/g, (s, i) => (i ? '-' : '') + s.toLowerCase())] = cb }])),
    say: async () => ({ ok: true }),
    ready: (info) => readyInfo.push(info),
    onProgress: () => { throw new Error('Renderer must not subscribe to fish:progress') },
    setIgnoreMouse: (ignore) => ignoreMouse.push(ignore),
    dragStart() { api.drags = (api.drags ?? 0) + 1 }, dragMove() {}, dragEnd() {}, openDsh() { api.opened = (api.opened ?? 0) + 1 },
    openRoom() { api.rooms = (api.rooms ?? 0) + 1 },
  }
  if (wallpaperConfig !== undefined) api.wallpaperConfig = async () => wallpaperConfig
  // The character is one <img id="sprite">; the room desk is static SVG with children.
  const extra = Object.fromEntries(['phone', 'phone-hotspot', 'whale', 'chat-form', 'chat-input', 'chat-close', 'sprite', 'room-desk'].map(id => [id, element()]))
  const submit = element()
  extra['chat-form'].querySelector = () => submit
  extra.sprite.naturalWidth = naturalWidth
  extra['room-desk'].children = [element()]
  const created = []
  const docListeners = {}
  const windowListeners = {}
  const context = vm.createContext({
    ...room, ...sprites, ...wallpaper, idleDelay: () => 20_000, Date, Math,
    window: { fish: api, innerWidth: screen.width, innerHeight: screen.height, addEventListener(name, fn) { windowListeners[name] = fn } }, console, ...time,
    document: { body, readyState, getElementById: (id) => ({ fish, bubble, ...extra })[id], createElement: () => { const el = element(); created.push(el); return el }, addEventListener(name, fn) { docListeners[name] = fn } },
  })
  vm.runInContext(read('renderer.js').replace(/^import .*$/gm, ''), context)
  return {
    time, body, text, bubble, fish, api, extra, submit, callbacks, readyInfo, created, docListeners, windowListeners, ignoreMouse,
    sprite: extra.sprite, hotspot: extra['phone-hotspot'], form: extra['chat-form'], whale: extra.whale,
    send: (channel, payload) => callbacks[channel]?.(payload),
    mousemove: (x, y) => docListeners.mousemove?.({ clientX: x, clientY: y }),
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
    setIgnoreMouseEvents() {}
  }
  return { BrowserWindow, instances }
}

export function main(ui, argv = ['electron', '.']) {
  const logs = []
  const handlers = {}
  const onceHandlers = {}
  const appHandlers = {}
  const exits = []
  const windows = browserWindowDouble(ui.send)
  const context = vm.createContext({
    ...room, ...wallpaper, ...scene, Date, AbortSignal, JSON, Buffer, ...ui.time, console: { log: (...s) => logs.push(s.join(' ')), warn: (...s) => logs.push(s.join(' ')), error: (...s) => logs.push(s.join(' ')) },
    BrowserWindow: windows.BrowserWindow,
    URL, path, fileURLToPath, resolveTranslatorUrl, os: { homedir: () => '/tmp' }, fs: { existsSync: () => true, readFileSync, readdirSync },
    process: { argv, env: {}, platform: 'darwin' }, execFile() {},
    app: { requestSingleInstanceLock: () => true, on(name, fn) { appHandlers[name] = fn }, whenReady: () => ({ then() {} }), getAppPath: () => here, exit(code) { exits.push(code) }, quit() { exits.push('quit') } },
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
    win = { isDestroyed: () => false, webContents: { send: dispatch }, setIgnoreMouseEvents() {} }
    let resolveTranslation, rejectTranslation
    loadTranslator = async () => ({ fake: false, translatePdf: async (_file, options) => {
      options.onProgress({ stage: 'Translate Paragraphs', percent: 10, message: 'hidden' })
      options.onProgress({ stage: 'Translate Paragraphs', percent: 80, message: 'hidden' })
      return new Promise((resolve, reject) => { resolveTranslation = resolve; rejectTranslation = reject })
    } })
  `, context)
  return { logs, handlers, onceHandlers, appHandlers, exits, windows: windows.instances, run: (code) => vm.runInContext(code, context) }
}

/**
 * 在 vm 里跑 room/room.js（独立房间场景页）。
 * @param {{ sceneJson?: object|null, fetchOk?: boolean, search?: string, fish?: object|null, screen?: { width: number, height: number }, reduced?: boolean, withClip?: boolean }} options
 *   sceneJson：fetch 返回的 scene.json 内容（null = fetch 失败）；fish：window.fish 替身（null = 浏览器直接打开）；search：location.search；
 *   withClip：页面上有没有过渡片 <video id="clip">（video() 替身，ui.clip）。
 */
export function roomRenderer({ search = '', sceneJson = JSON.parse(read(scene.sceneFileFor(new URLSearchParams(search).get('scene')))), fetchOk = true, fish = {}, screen = { width: 960, height: 640 }, reduced = false, imagesLoad = true, withClip = true } = {}) {
  const time = clock()
  const ids = ['stage', 'bg', 'things', 'actor', 'pose-a', 'pose-b', 'occluders', 'rain', 'lamp', 'steam', 'bubble']
  const els = Object.fromEntries(ids.map((id) => [id, element()]))
  for (const el of Object.values(els)) el.hidden = false
  if (withClip) els.clip = video()
  els['pose-a'].classList.add('active')
  const text = element()
  els.bubble.querySelector = () => text
  const callbacks = {}
  const readyInfo = []
  const api = fish === null ? null : {
    ...Object.fromEntries(['State', 'Bubble', 'ChatIncoming', 'ChatReply', 'TranslateDone'].map((name) => [`on${name}`, (cb) => { callbacks[name] = cb }])),
    roomReady: (info) => readyInfo.push({ ...info }),
    sceneConfig: async () => ({ scene: sceneJson, error: sceneJson ? null : '没有' }),
    ...fish,
  }
  const created = []
  const documentElement = element()
  const windowListeners = {}
  const fetched = []
  const context = vm.createContext({
    ...scene, ...room, Date, Math, JSON, URLSearchParams, console,
    setTimeout: time.setTimeout, clearTimeout: time.clearTimeout, requestAnimationFrame: (fn) => time.requestAnimationFrame(fn), cancelAnimationFrame: (id) => time.cancelAnimationFrame(id),
    performance: { now: time.now },
    location: { search },
    fetch: async (url) => { fetched.push(url); if (!fetchOk) throw new Error('fetch 不可用'); return { ok: true, json: async () => sceneJson } },
    window: { fish: api, innerWidth: screen.width, innerHeight: screen.height, addEventListener(name, fn) { windowListeners[name] = fn }, matchMedia: () => ({ matches: reduced, addEventListener() {} }) },
    document: {
      readyState: 'complete', documentElement,
      getElementById: (id) => els[id],
      createElement: (tag) => { const el = element(); el.tag = tag; el.hidden = false; if (tag === 'img') { el.complete = imagesLoad; el.naturalWidth = imagesLoad ? 300 : 0 } created.push(el); return el },
      addEventListener() {},
    },
  })
  vm.runInContext(read('room/room.js').replace(/^import [\s\S]*?from '.\/lib\/scene.mjs'\n/m, ''), context)
  const roomDemo = () => vm.runInContext('window.roomDemo', context)
  return {
    time, els, text, api, callbacks, readyInfo, created, documentElement, windowListeners, fetched,
    clip: els.clip ?? null, stage: els.stage, actor: els.actor, poses: [els['pose-a'], els['pose-b']], bubble: els.bubble, occluders: els.occluders, rain: els.rain, lamp: els.lamp, steam: els.steam,
    send: (name, payload) => callbacks[name]?.(payload),
    demo: roomDemo,
    /** 当前显示的那张图的 src */
    shown: () => { const active = els['pose-a'].classList.contains('active') ? els['pose-a'] : els['pose-b']; return active.src },
    place: () => ({ x: parseFloat(els.actor.properties['--x']), y: parseFloat(els.actor.properties['--y']), height: parseFloat(els.actor.properties['--h']), facing: Number(els.actor.properties['--facing']) }),
    visibleOccluders: () => els.occluders.children.filter((el) => !el.hidden).map((el) => el.dataset.name),
    /** v2：组件名 → { el, shown（当前显示那张 <img> 的 src）, scale, z } */
    things: () => Object.fromEntries(els.things.children.map((el) => {
      const active = el.children.find((img) => img.classList.contains('active'))
      return [el.dataset.name, { el, shown: active?.src, scale: Number(active?.properties['--s']), z: Number(el.properties['--z']) }]
    })),
    settled: () => new Promise((resolve) => setImmediate(resolve)),
    run: (code) => vm.runInContext(code, context),
  }
}
