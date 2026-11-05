/**
 * desk-fish 桌面挂件主进程。
 *
 * - 透明、无边框、置顶的小窗口画啾啾；托盘菜单：显示/隐藏、打开 DSH、翻译 PDF、调试、退出。
 * - 每 20 秒 GET http://127.0.0.1:57544/desk-fish/status（桥插件，带 X-Desk-Fish-Key），
 *   用 lib/state.mjs 的 mapStatus 翻成表情推给渲染层。
 * - 拖 PDF 到鱼身上 → packages/pdf-translate 的 translatePdf；模块还没合并时用 3 秒的假实现。
 * - `--smoke`：渲染层报 ready 就打印 smoke ok 退出 0；10 秒没报打印 smoke timeout 退出 1。
 * - 其它开关：`--skip-translation`（或 DESK_FISH_SKIP_TRANSLATION=1）离线翻译；`--state=<状态>` 启动即锁定某个状态；
 *   `--translate=<pdf>` 启动后直接翻这个文件（等同拖进来）；`--capture=<目录>` 把每个状态截成 PNG 后退出。
 */
import { app, BrowserWindow, Tray, Menu, nativeImage, shell, ipcMain, screen, dialog, powerMonitor } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mapStatus, extractNote, STATES } from './lib/state.mjs'
import { fishIconBitmap } from './lib/tray-icon.mjs'
import { resolveTranslatorUrl } from './lib/translator-path.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
// 正常只用回环转发的 57544；DESK_FISH_DSH_URL 只给本机测试桥插件用（例如 http://127.0.0.1:3998/）
const DSH_URL = (process.env.DESK_FISH_DSH_URL || 'http://127.0.0.1:57544/').replace(/\/?$/, '/')
const STATUS_URL = `${DSH_URL}desk-fish/status`
const DESK_FISH_HOME = path.join(os.homedir(), '.desk-fish')
const KEY_FILE = path.join(DESK_FISH_HOME, 'bridge.key')
const POSITION_FILE = path.join(DESK_FISH_HOME, 'widget.json')
const PDF_TRANSLATE_URL = resolveTranslatorUrl(import.meta.url) // 打包后用 vendor/pdf-translate，仓库里回退到 packages/pdf-translate
const POLL_MS = 20_000
const FETCH_TIMEOUT_MS = 5_000
const SMOKE_TIMEOUT_MS = 10_000
const HANDOFF_MS = 2_600
const WIN_W = 250
const WIN_H = 310

const argv = process.argv.slice(1)
const SMOKE = argv.includes('--smoke')
const startStateArg = (argv.find((a) => a.startsWith('--state=')) ?? '').slice('--state='.length)
const CAPTURE_DIR = (argv.find((a) => a.startsWith('--capture=')) ?? '').slice('--capture='.length) || null
const TRANSLATE_ARG = (argv.find((a) => a.startsWith('--translate=')) ?? '').slice('--translate='.length) || null
let skipTranslation = argv.includes('--skip-translation') || process.env.DESK_FISH_SKIP_TRANSLATION === '1'

const LABELS = {
  idle: '醒着',
  sleep: '在睡觉',
  watch: '在看/在忙',
  translate: '在写译稿',
  wait: '等你确认方案',
  happy: '开心',
  offline: '离线',
}

/** @type {BrowserWindow|null} */
let win = null
/** @type {Tray|null} */
let tray = null
let rendererReady = false
let pollTimer = null
let polling = false
let translating = false
let dragOrigin = null
let saveTimer = null
let activityTimer = null

const fish = {
  polled: { state: 'offline', badge: false, bubble: null }, // 最近一次轮询的结果
  lastError: null, // 最近一次拉状态失败的原因（托盘里显示）
  prevNote: null, // 已经弹过的 note，去重用
  night: null,
  pendingCount: 0,
  activity: null, // 主进程自己的临时状态：'translate' | 'happy' | 'idle' | null
  debugState: STATES.includes(startStateArg) ? startStateArg : null, // 调试菜单锁定的状态
}

// ───────────────────────── 状态 ─────────────────────────

function currentView() {
  if (fish.debugState) return { state: fish.debugState, badge: fish.debugState === 'wait' }
  return { state: fish.activity ?? fish.polled.state, badge: fish.polled.badge }
}

function send(channel, payload) {
  if (win && !win.isDestroyed() && rendererReady) win.webContents.send(channel, payload)
}

function pushState() {
  send('fish:state', currentView())
  refreshTray()
}

function bubble(text, ms = 4000) {
  console.log(`[bubble] ${text}`)
  send('fish:bubble', { text: String(text), ms })
}

function setActivity(activity) {
  fish.activity = activity
  pushState()
}

function setDebugState(state) {
  fish.debugState = STATES.includes(state) ? state : null
  pushState()
}

function readBridgeKey() {
  try {
    return fs.readFileSync(KEY_FILE, 'utf8').trim() || null
  } catch {
    return null
  }
}

function describeFetchError(err) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return `超时（${FETCH_TIMEOUT_MS / 1000} 秒没回）`
  const code = err?.cause?.code ?? err?.code
  if (code === 'ECONNREFUSED') return '连不上 127.0.0.1:57544（转发没开？）'
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET') return '连接被断开（Windows 那头没响应？）'
  return err?.message || String(err)
}

/** @returns {Promise<{ json: object|null, error: string|null }>} */
async function fetchStatus() {
  const headers = { Accept: 'application/json' }
  const key = readBridgeKey()
  if (key) headers['X-Desk-Fish-Key'] = key
  try {
    const res = await fetch(STATUS_URL, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) {
      const hint = res.status === 401 || res.status === 403 ? '（钥匙不对？）' : res.status === 404 ? '（桥插件没装？）' : ''
      return { json: null, error: `HTTP ${res.status}${hint}` }
    }
    const json = await res.json().catch(() => null)
    if (!json || typeof json !== 'object') return { json: null, error: '响应不是 JSON（桥插件没装？）' }
    if (json.ok !== true) return { json, error: json.error ? String(json.error) : '桥插件返回 ok=false' }
    return { json, error: null }
  } catch (err) {
    return { json: null, error: describeFetchError(err) }
  }
}

async function poll() {
  if (polling) return
  polling = true
  try {
    const { json, error } = await fetchStatus()
    const view = mapStatus(json, fish.prevNote)
    fish.polled = view
    fish.lastError = view.state === 'offline' ? (error ?? '状态格式不对') : null
    if (view.state !== 'offline') {
      const note = extractNote(json)
      if (note) fish.prevNote = note
      fish.night = json.fish.night ?? null
      fish.pendingCount = Array.isArray(json.plans) ? json.plans.filter((p) => p?.status === 'pending').length : 0
    } else {
      fish.pendingCount = 0
    }
    if (fish.activity === 'idle') fish.activity = null
    pushState()
    console.log(`[poll] state=${view.state}${view.badge ? ' badge' : ''}${fish.lastError ? ' error=' + fish.lastError : ''}`)
    if (view.bubble && fish.activity !== 'happy') bubble(view.bubble, 6000)
  } finally {
    polling = false
  }
}

function startPolling() {
  if (pollTimer || SMOKE || CAPTURE_DIR) return
  poll()
  pollTimer = setInterval(poll, POLL_MS)
}

// ───────────────────────── 翻译 ─────────────────────────

function fakeTranslatePdf(filePath, { onProgress } = {}) {
  return new Promise((resolve) => {
    let percent = 0
    const tick = setInterval(() => {
      percent = Math.min(percent + 10, 90)
      onProgress?.({ stage: 'fake', percent, message: '假装在翻…' })
    }, 300)
    setTimeout(() => {
      clearInterval(tick)
      onProgress?.({ stage: 'done', percent: 100, message: '完成' })
      resolve({ outputPath: filePath })
    }, 3000)
  })
}

async function loadTranslator() {
  try {
    const mod = await import(PDF_TRANSLATE_URL.href)
    if (typeof mod.translatePdf === 'function') return { translatePdf: mod.translatePdf, fake: false }
    console.warn('[widget] packages/pdf-translate 没有导出 translatePdf，改用假实现')
  } catch (err) {
    console.warn(`[widget] 加载 packages/pdf-translate 失败，改用假实现：${err?.message || err}`)
  }
  return { translatePdf: fakeTranslatePdf, fake: true }
}

function normalizeProgress(p) {
  const percent = Number(p?.percent)
  return {
    stage: String(p?.stage ?? ''),
    percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : null,
    message: String(p?.message ?? ''),
  }
}

async function translate(filePath) {
  if (typeof filePath !== 'string' || !filePath) return
  if (!/\.pdf$/i.test(filePath)) return bubble('把 PDF 交给我就好啦')
  if (!fs.existsSync(filePath)) return bubble('找不到这个文件')
  if (translating) return bubble('上一份还没写完，等等我～')

  translating = true
  clearTimeout(activityTimer)
  setActivity('translate')
  send('fish:progress', { stage: 'start', percent: 0, message: `开始翻译 ${path.basename(filePath)}` })
  try {
    const { translatePdf, fake } = await loadTranslator()
    let writingStage = null
    const options = { onProgress: (p) => {
      const progress = normalizeProgress(p)
      send('fish:progress', progress) // preserve the existing IPC contract
      if (progress.stage !== writingStage) {
        writingStage = progress.stage
        send('fish:writing-phase', { stage: writingStage })
      }
    } }
    if (skipTranslation) options.skipTranslation = true
    const result = await translatePdf(filePath, options)
    const outputPath = result?.outputPath
    if (fake) {
      bubble('翻译模块还没接上', 5000)
      setActivity(null)
    } else {
      setActivity('happy')
      send('fish:translate-done')
      bubble('翻好了', HANDOFF_MS)
      activityTimer = setTimeout(() => {
        if (fish.activity === 'happy') setActivity('idle')
      }, HANDOFF_MS)
      if (outputPath) shell.showItemInFolder(outputPath)
    }
  } catch (err) {
    console.error('[widget] 翻译失败：', err)
    setActivity(null)
    bubble(`翻译失败：${err?.message || err}`, 8000)
  } finally {
    translating = false
    send('fish:progress', null)
  }
}

async function pickPdf() {
  app.focus({ steal: true })
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: '选一个 PDF 给啾啾翻译',
    properties: ['openFile'],
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  })
  if (!canceled && filePaths[0]) translate(filePaths[0])
}

// ───────────────────────── 窗口 ─────────────────────────

function openDsh() {
  shell.openExternal(DSH_URL)
}

function onSomeDisplay(x, y) {
  return screen.getAllDisplays().some(({ workArea: a }) => x >= a.x && y >= a.y && x + WIN_W <= a.x + a.width && y + WIN_H <= a.y + a.height)
}

function initialPosition() {
  try {
    const saved = JSON.parse(fs.readFileSync(POSITION_FILE, 'utf8'))
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y) && onSomeDisplay(saved.x, saved.y)) return saved
  } catch {
    // 没存过或文件坏了：放右下角
  }
  const a = screen.getPrimaryDisplay().workArea
  return { x: a.x + a.width - WIN_W - 24, y: a.y + a.height - WIN_H - 24 }
}

function savePositionSoon() {
  if (SMOKE || CAPTURE_DIR) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return
    const [x, y] = win.getPosition()
    try {
      fs.mkdirSync(DESK_FISH_HOME, { recursive: true })
      fs.writeFileSync(POSITION_FILE, `${JSON.stringify({ x, y })}\n`)
    } catch (err) {
      console.warn(`[widget] 记不住窗口位置：${err.message}`)
    }
  }, 500)
}

function toggleWindow() {
  if (!win) return
  if (win.isVisible()) win.hide()
  else win.showInactive()
  refreshTray()
}

function createWindow() {
  const { x, y } = initialPosition()
  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x,
    y,
    show: false,
    title: '啾啾',
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    acceptFirstMouse: true, // 窗口没焦点时第一下点击也算数
    webPreferences: {
      preload: path.join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  })
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault()) // 文件拖到非鱼区域也别把页面换掉
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) console.log(`[renderer] ${message} (${path.basename(sourceId || '')}:${line})`)
  })
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[widget] 渲染进程挂了：${details.reason}`)
    if (SMOKE) app.exit(1)
  })
  win.webContents.on('did-fail-load', (_event, code, desc) => {
    console.error(`[widget] 页面加载失败：${code} ${desc}`)
    if (SMOKE) app.exit(1)
  })
  win.once('ready-to-show', () => {
    if (!SMOKE) win.showInactive()
  })
  win.on('show', refreshTray)
  win.on('hide', refreshTray)
  win.on('moved', savePositionSoon)
  win.loadFile(path.join(HERE, 'index.html'))
  console.log(`[widget] 窗口 ${WIN_W}x${WIN_H} @ ${x},${y}`)
}

// ───────────────────────── 托盘 ─────────────────────────

function statusText() {
  const { state } = currentView()
  let text = `啾啾：${LABELS[state] ?? state}`
  if (state === 'offline' && fish.lastError) text += `（${fish.lastError}）`
  if (fish.pendingCount > 0) text += ` · ${fish.pendingCount} 个方案待确认`
  if (fish.debugState) text += ' · 调试锁定'
  return text
}

function buildMenu() {
  const { state } = currentView()
  const lines = [{ label: statusText(), enabled: false }]
  if (state === 'sleep' && fish.night?.nextWakeText) lines.push({ label: `下次醒来：${fish.night.nextWakeText}`, enabled: false })
  return Menu.buildFromTemplate([
    ...lines,
    { type: 'separator' },
    { label: win?.isVisible() ? '隐藏啾啾' : '显示啾啾', click: toggleWindow },
    { label: '打开 DSH', click: openDsh },
    { label: '翻译 PDF…', click: pickPdf },
    { label: '立即刷新状态', click: () => poll() },
    { type: 'separator' },
    {
      label: '调试',
      submenu: [
        { label: '恢复自动（跟随 DSH）', type: 'radio', checked: fish.debugState === null, click: () => setDebugState(null) },
        ...STATES.map((s) => ({
          label: `切到 ${s}（${LABELS[s]}）`,
          type: 'radio',
          checked: fish.debugState === s,
          click: () => setDebugState(s),
        })),
        { type: 'separator' },
        { label: '发一句测试气泡', click: () => bubble('咕噜咕噜～我是啾啾，这是一句测试气泡！') },
        {
          label: '离线翻译（skipTranslation）',
          type: 'checkbox',
          checked: skipTranslation,
          click: (item) => {
            skipTranslation = item.checked
          },
        },
        { label: '打开开发者工具', click: () => win?.webContents.openDevTools({ mode: 'detach' }) },
      ],
    },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() },
  ])
}

function refreshTray() {
  if (!tray || tray.isDestroyed()) return
  tray.setToolTip(statusText())
  tray.setContextMenu(buildMenu())
}

function createTray() {
  let icon = nativeImage.createFromBitmap(fishIconBitmap(32), { width: 32, height: 32, scaleFactor: 2 })
  const usable = !icon.isEmpty()
  if (usable) icon.setTemplateImage(true)
  else icon = nativeImage.createEmpty()
  tray = new Tray(icon)
  if (!usable) tray.setTitle('🐟')
  refreshTray()
}

// ───────────────────────── IPC ─────────────────────────

ipcMain.on('fish:ready', () => {
  const first = !rendererReady
  rendererReady = true
  pushState()
  startPolling()
  if (first && TRANSLATE_ARG && !SMOKE && !CAPTURE_DIR) translate(path.resolve(TRANSLATE_ARG))
})
ipcMain.on('fish:open-dsh', openDsh)
ipcMain.on('fish:drop-pdf', (_event, filePath) => translate(filePath))
ipcMain.on('fish:set-state', (_event, state) => setDebugState(state))
ipcMain.on('fish:menu', () => buildMenu().popup({ window: win ?? undefined }))
ipcMain.on('fish:drag-start', () => {
  if (!win) return
  const [x, y] = win.getPosition()
  dragOrigin = { x, y, cursor: screen.getCursorScreenPoint() }
})
ipcMain.on('fish:drag-move', () => {
  if (!win || !dragOrigin) return
  const c = screen.getCursorScreenPoint()
  win.setBounds({ x: dragOrigin.x + c.x - dragOrigin.cursor.x, y: dragOrigin.y + c.y - dragOrigin.cursor.y, width: WIN_W, height: WIN_H })
})
ipcMain.on('fish:drag-end', () => {
  dragOrigin = null
  savePositionSoon()
})

// ───────────────────────── 截图（--capture=<目录>） ─────────────────────────
// 不靠系统截屏权限：用 capturePage 把每个状态的真实渲染结果存成 PNG（垫浅色底方便看），存完退出。

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function captureAllStates(dir) {
  fs.mkdirSync(dir, { recursive: true })
  await win.webContents.executeJavaScript("document.documentElement.style.background = '#eef3fa'")
  const shots = [
    ...STATES.map((s) => ({ name: s, state: s })),
    { name: 'idle-bubble', state: 'idle', bubble: '翻好了～在 Finder 里给你摆好啦' },
    { name: 'translate-writing', state: 'translate', phase: 'Translate' },
    { name: 'translate-done', state: 'happy', done: true },
    { name: 'sleep-wait', state: 'sleep', badge: true },
  ]
  for (const shot of shots) {
    fish.debugState = null
    fish.activity = null
    fish.polled = { state: shot.state, badge: Boolean(shot.badge), bubble: null }
    if (shot.state === 'wait') fish.debugState = 'wait'
    pushState()
    if (shot.phase) send('fish:writing-phase', { stage: shot.phase })
    if (shot.done) {
      send('fish:translate-done')
      bubble('翻好了', HANDOFF_MS)
    }
    if (shot.bubble) bubble(shot.bubble, 10_000)
    await wait(shot.bubble || shot.done ? 900 : shot.phase ? 2300 : 700)
    const image = await win.webContents.capturePage()
    const file = path.join(dir, `widget-${shot.name}.png`)
    fs.writeFileSync(file, image.toPNG())
    console.log(`[capture] ${file}`)
    if (shot.bubble || shot.done) await win.webContents.executeJavaScript('window.hideBubble()')
  }
}

// ───────────────────────── 启动 ─────────────────────────

if (CAPTURE_DIR) {
  ipcMain.once('fish:ready', () => {
    setTimeout(async () => {
      try {
        await captureAllStates(path.resolve(CAPTURE_DIR))
        app.exit(0)
      } catch (err) {
        console.error(`[capture] 截图失败：${err?.message || err}`)
        app.exit(1)
      }
    }, 800)
  })
}

if (SMOKE) {
  const timer = setTimeout(() => {
    console.log('smoke timeout')
    app.exit(1)
  }, SMOKE_TIMEOUT_MS)
  ipcMain.once('fish:ready', async (_event, info) => {
    if (!info?.hasFish) {
      clearTimeout(timer)
      console.log('smoke fail: 渲染层没画出鱼')
      app.exit(1)
      return
    }
    const { fake } = await loadTranslator()
    clearTimeout(timer)
    console.log(`smoke: 托盘=${tray ? '有' : '无'}，翻译模块=${fake ? '假实现（packages/pdf-translate 还没接上）' : '已接上'}`)
    console.log('smoke ok')
    app.exit(0)
  })
}

if (!SMOKE && !CAPTURE_DIR && !app.requestSingleInstanceLock()) {
  console.log('[widget] 已经有一只啾啾在桌上了，这个实例退出')
  app.quit()
} else {
  app.on('second-instance', () => {
    win?.showInactive()
    bubble('我已经在桌上啦')
  })
  app.on('window-all-closed', () => {
    // 挂件常驻托盘，窗口没了也不退出
  })
  app.whenReady().then(() => {
    app.dock?.hide()
    createWindow()
    createTray()
    powerMonitor.on('resume', () => poll())
  })
}
