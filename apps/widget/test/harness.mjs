/**
 * 测试替身：可控时钟、假 DOM 元素、在 vm 里跑真实的 renderer.js / main.mjs（Electron 和翻译模块换成替身）。
 * animation.test.mjs 和 wallpaper.test.mjs 共用；本文件不是测试（没有 .test. 后缀）。
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { resolveTranslatorUrl } from '../lib/translator-path.mjs'
import * as room from '../lib/room.mjs'
import * as sprites from '../lib/sprites.mjs'
import * as wallpaper from '../lib/wallpaper.mjs'

export const here = fileURLToPath(new URL('..', import.meta.url))
export const read = (name) => readFileSync(path.join(here, name), 'utf8')

export function clock() {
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

export function main(ui, argv = ['electron', '.']) {
  const logs = []
  const handlers = {}
  const context = vm.createContext({
    ...room, ...wallpaper, Date, AbortSignal, JSON, ...ui.time, console: { log: (...s) => logs.push(s.join(' ')), warn: (...s) => logs.push(s.join(' ')), error: (...s) => logs.push(s.join(' ')) },
    URL, path, fileURLToPath, resolveTranslatorUrl, os: { homedir: () => '/tmp' }, fs: { existsSync: () => true, readFileSync, readdirSync },
    process: { argv, env: {}, platform: 'darwin' }, execFile() {},
    app: { requestSingleInstanceLock: () => true, on() {}, whenReady: () => ({ then() {} }), getAppPath: () => here },
    ipcMain: { on(ch, fn) { handlers[ch] = fn }, handle(ch, fn) { handlers[ch] = fn } }, shell: { showItemInFolder() {} },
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
  return { logs, handlers, run: (code) => vm.runInContext(code, context) }
}
