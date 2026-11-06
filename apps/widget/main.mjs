/**
 * desk-fish 桌面挂件主进程。
 *
 * - 透明、无边框、置顶的小窗口画啾啾；托盘菜单：显示/隐藏、打开 DSH、翻译 PDF、调试、退出。
 * - 每 5 秒 GET http://127.0.0.1:57544/desk-fish/status（桥插件，带 X-Desk-Fish-Key），
 *   用 lib/state.mjs 的 mapStatus 翻成表情推给渲染层。
 * - 拖 PDF 到鱼身上 → packages/pdf-translate 的 translatePdf；模块还没合并时用 3 秒的假实现。
 * - `--smoke`：渲染层报 ready（人物 sprite 解码完、房间书桌在）就打印 smoke ok 退出 0；10 秒没报打印 smoke timeout 退出 1。
 * - 其它开关：`--skip-translation`（或 DESK_FISH_SKIP_TRANSLATION=1）离线翻译；`--state=<状态>` 启动即锁定某个状态；
 *   `--translate=<pdf>` 启动后直接翻这个文件（等同拖进来）；`--capture=<目录>` 把每个状态截成 PNG 后退出；
 *   `--mode=room|compact|wallpaper` 启动用这个模式（盖过 widget.json 记住的）。
 * - 壁纸房间模式：窗口铺满主显示器（screen.getPrimaryDisplay().bounds）、透明、置顶、默认鼠标穿透（setIgnoreMouseEvents(true, { forward: true })），
 *   渲染层按指针位置经 fish:set-ignore-mouse 决定什么时候接鼠标；人物位置由 assets/room/anchors.json 决定（fish:wallpaper-config 把它读给渲染层）。
 * - 独立房间场景：挂件默认是紧凑模式（只有她），点她 openRoom() 开一个普通的、可缩放的窗口加载 room/index.html（组件化场景 v2，
 *   布局在 assets/room2/scene2.json；旧版 v1 在 assets/room/scene.json，页面 ?scene=v1），大小位置记在 widget.json 的 room 字段，关闭只是隐藏。
 *   send() 把状态/气泡/消息同时推给两个窗口。
 *   `--room-demo` 启动直接开房间并自动演示（最后一段按一天作息走一遍）；`--capture` 多截 room-* 九张；`--smoke` 还要房间页报 room:ready（hasScene）。
 * - 她的生活：每 60 秒 GET /desk-fish/life（作息、在做什么、天气），normalizeLife 后推给两个窗口 fish:life（房间页用）；
 *   拿不到（旧桥插件没有这条路由、离线）就推 null，房间照旧只跟状态走。托盘第二行显示一句摘要。
 */
import { app, BrowserWindow, Tray, Menu, nativeImage, shell, ipcMain, screen, dialog, powerMonitor } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mapStatus, extractNote, STATES } from './lib/state.mjs'
import { shouldStartReading, shouldShowReply, replyMatchesIncoming, replyKey, truncateBubble, CHAT_CLOCK_SLACK_MS } from './lib/room.mjs'
import { fishIconBitmap } from './lib/tray-icon.mjs'
import { normalizeMode, indexSprites, parseAnchorsConfig, wallpaperScript, ANCHORS_FILE, WALLPAPER_FILE, SPRITE_DIRS } from './lib/wallpaper.mjs'
import { resolveTranslatorUrl } from './lib/translator-path.mjs'
import { SCENE_SPRITE_DIRS, parseScene, sceneFileFor } from './room/lib/scene.mjs'
import { normalizeLife, sampleLife, IDLE_ROTATE_MS } from './room/lib/scene.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
// 正常只用回环转发的 57544；DESK_FISH_DSH_URL 只给本机测试桥插件用（例如 http://127.0.0.1:3998/）
const DSH_URL = (process.env.DESK_FISH_DSH_URL || 'http://127.0.0.1:57544/').replace(/\/?$/, '/')
const STATUS_URL = `${DSH_URL}desk-fish/status`
const DESK_FISH_HOME = path.join(os.homedir(), '.desk-fish')
const KEY_FILE = path.join(DESK_FISH_HOME, 'bridge.key')
const POSITION_FILE = path.join(DESK_FISH_HOME, 'widget.json')
const PDF_TRANSLATE_URL = resolveTranslatorUrl(import.meta.url) // 打包后用 vendor/pdf-translate，仓库里回退到 packages/pdf-translate
const POLL_MS = 5_000
const FETCH_TIMEOUT_MS = 5_000
const SMOKE_TIMEOUT_MS = 10_000
const HANDOFF_MS = 2_600
const WIN_W = 420
const WIN_H = 320
const COMPACT_W = 250
const COMPACT_H = 310
const ROOM_W = 960
const ROOM_H = 640

const argv = process.argv.slice(1)
const SMOKE = argv.includes('--smoke')
const CHAT_DEMO = argv.includes('--chat-demo')
const ROOM_DEMO = argv.includes('--room-demo')
const startStateArg = (argv.find((a) => a.startsWith('--state=')) ?? '').slice('--state='.length)
const CAPTURE_DIR = (argv.find((a) => a.startsWith('--capture=')) ?? '').slice('--capture='.length) || null
const TRANSLATE_ARG = (argv.find((a) => a.startsWith('--translate=')) ?? '').slice('--translate='.length) || null
const MODE_ARG = normalizeMode((argv.find((a) => a.startsWith('--mode=')) ?? '').slice('--mode='.length), null)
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
/** @type {BrowserWindow|null} 独立房间场景窗口（room/index.html），关了只是隐藏 */
let roomWin = null
let roomReady = false
let roomBounds = null // widget.json 的 room 字段：{ x, y, width, height }
let quitting = false
/** @type {Tray|null} */
let tray = null
let rendererReady = false
let pollTimer = null
let polling = false
let translating = false
let dragOrigin = null
let saveTimer = null
let activityTimer = null
let mode = MODE_ARG ?? 'compact'
let floating = { x: 0, y: 0 } // 房间/紧凑模式的窗口位置；壁纸模式铺满屏幕时记着它，切回来用
let chatSeeded = false // 第一次拿到 chat 只记下来，不把启动前的旧消息/旧回复演一遍
let lastIncomingSeen = null
let lastReplySeen = null // replyKey(chat.latest)
let localReadingSince = null
let localReadingTimer = null

/** 房间/紧凑模式的窗口尺寸（壁纸模式切回来时也按这个算，默认房间）。 */
function floatingSize(which = mode) { return which === 'compact' ? { width: COMPACT_W, height: COMPACT_H } : { width: WIN_W, height: WIN_H } }
function primaryBounds() { return { ...screen.getPrimaryDisplay().bounds } }
function windowSize() {
  if (mode !== 'wallpaper') return floatingSize()
  const { width, height } = primaryBounds()
  return { width, height }
}
/** 窗口该在哪：壁纸模式 = 主显示器整个 bounds（不是 workArea，壁纸是铺满全屏的）；其它 = 记住的位置 + 该模式的尺寸。 */
function windowBounds() { return mode === 'wallpaper' ? primaryBounds() : { ...floating, ...floatingSize() } }
/** 壁纸模式：铺满主显示器、默认鼠标穿透（转发 mousemove 让渲染层知道指针在哪），并把屏幕尺寸告诉渲染层。 */
function applyWallpaperBounds() {
  if (!win || win.isDestroyed() || mode !== 'wallpaper') return
  const bounds = primaryBounds()
  win.setBounds(bounds)
  win.setIgnoreMouseEvents(true, { forward: true })
  send('fish:screen', { width: bounds.width, height: bounds.height })
}
function chatIncoming(payload = {}) {
  console.log('[chat-incoming] reading phone')
  send('fish:chat-incoming', payload)
}
function chatReply(exchange) {
  console.log('[chat-reply] reply received')
  localReadingSince = null
  clearTimeout(localReadingTimer)
  send('fish:chat-reply', { ...exchange, fish: truncateBubble(exchange.fish) })
}
function processChat(chat) {
  let changed = false
  if (!chatSeeded) {
    chatSeeded = true
    lastIncomingSeen = typeof chat?.lastIncomingAt === 'string' ? chat.lastIncomingAt : null
    lastReplySeen = replyKey(chat?.latest)
    return false
  }
  if (shouldStartReading(chat, lastIncomingSeen)) {
    lastIncomingSeen = chat.lastIncomingAt
    // A successful local send is already animated. Do not reset its 60-second limit.
    if (!localReadingSince) { chatIncoming({ at: chat.lastIncomingAt }); changed = true }
  }
  if (shouldShowReply(chat, lastReplySeen)) {
    lastReplySeen = replyKey(chat.latest)
    if (replyMatchesIncoming(chat) && (!localReadingSince || Date.parse(chat.latest.at) + CHAT_CLOCK_SLACK_MS >= localReadingSince)) { chatReply(chat.latest); changed = true }
  }
  return changed
}
async function say(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) return { ok: false, error: '请输入 1–2000 字的留言' }
  const key = readBridgeKey()
  if (!key) return { ok: false, error: '缺少 bridge.key，暂时发不出去' }
  try {
    const startedAt = Date.now()
    const response = await fetch(`${DSH_URL}desk-fish/say`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Desk-Fish-Key': key },
      body: JSON.stringify({ text: text.trim() }), signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const result = await response.json().catch(() => null)
    if (!response.ok || result?.ok !== true) return { ok: false, error: String(result?.error || `发送失败（HTTP ${response.status}）`) }
    localReadingSince = startedAt
    clearTimeout(localReadingTimer)
    localReadingTimer = setTimeout(() => { localReadingSince = null }, 60_000)
    chatIncoming({ local: true })
    return { ok: true, sessionId: result.sessionId }
  } catch (error) { return { ok: false, error: describeFetchError(error) } }
}
function openChat() {
  win?.show()
  win?.focus()
  send('fish:open-chat')
}
function setMode(next) {
  const previous = mode
  mode = normalizeMode(next)
  if (win && !win.isDestroyed()) {
    if (mode === 'wallpaper') {
      if (previous !== 'wallpaper') { const [x, y] = win.getPosition(); floating = { x, y } }
      applyWallpaperBounds()
    } else {
      if (previous === 'wallpaper') win.setIgnoreMouseEvents(false)
      const { width, height } = windowSize()
      const bounds = previous === 'wallpaper' ? { ...floating, width, height } : win.getBounds()
      const area = screen.getDisplayMatching(bounds).workArea
      win.setBounds({ width, height, x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)), y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)) })
    }
  }
  send('fish:mode', mode)
  refreshTray()
  savePositionSoon()
}

/** 渲染层要的壁纸配置：anchors.json 校验后的内容 + 各 sprite 目录里有哪些图（名字 → 相对 index.html 的路径）。 */
function wallpaperConfig() {
  try {
    const config = parseAnchorsConfig(JSON.parse(fs.readFileSync(path.join(HERE, ANCHORS_FILE), 'utf8')))
    const listing = {}
    for (const dir of SPRITE_DIRS) {
      try { listing[dir] = fs.readdirSync(path.join(HERE, dir)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)) } catch { listing[dir] = [] }
    }
    return { config, sprites: indexSprites(listing) }
  } catch (err) {
    const error = `读 ${ANCHORS_FILE} 失败：${err?.message || err}`
    console.warn(`[wallpaper] ${error}`)
    return { config: null, sprites: null, error }
  }
}

/**
 * 托盘「把房间设成壁纸」：把包里的壁纸图复制到 ~/.desk-fish/（.app 升级后路径不会失效），再用 osascript 设成所有桌面的壁纸。
 * 只在用户点菜单时做，不自动改壁纸。
 */
function setDesktopWallpaper() {
  if (process.platform !== 'darwin') return bubble('只有 macOS 能从这里设壁纸', 5000)
  const src = path.join(app.getAppPath?.() ?? HERE, WALLPAPER_FILE)
  const dst = path.join(DESK_FISH_HOME, path.basename(WALLPAPER_FILE))
  try {
    fs.mkdirSync(DESK_FISH_HOME, { recursive: true })
    fs.copyFileSync(src, dst)
  } catch (err) {
    return bubble(`复制壁纸失败：${err?.message || err}`, 8000)
  }
  execFile('osascript', ['-e', wallpaperScript(dst)], { timeout: 15_000 }, (err, _stdout, stderr) => {
    if (err) {
      console.error(`[wallpaper] 设壁纸失败：${stderr || err.message}`)
      bubble(`设壁纸失败：${String(stderr || err.message).trim().split('\n')[0]}`, 8000)
    } else {
      console.log(`[wallpaper] 壁纸已设为 ${dst}`)
      bubble('壁纸换好啦，切到「壁纸房间」我就住进去', 6000)
    }
  })
}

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

/** 推给挂件窗口和房间窗口（都只在各自报过 ready 之后）。 */
function send(channel, payload) {
  if (win && !win.isDestroyed() && rendererReady) win.webContents.send(channel, payload)
  if (roomWin && !roomWin.isDestroyed() && roomReady) roomWin.webContents.send(channel, payload)
}

function pushState() {
  const hour = new Date().getHours()
  send('fish:state', { ...currentView(), night: hour < 7 || hour >= 19 })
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
    const chatChanged = !CHAT_DEMO && view.state !== 'offline' && processChat(json.chat)
    console.log(`[poll] state=${view.state}${view.badge ? ' badge' : ''}${fish.lastError ? ' error=' + fish.lastError : ''}`)
    if (view.bubble && fish.activity !== 'happy' && !chatChanged && !localReadingSince) bubble(view.bubble, 6000)
  } finally {
    polling = false
  }
}

function startPolling() {
  if (pollTimer || SMOKE || CAPTURE_DIR || ROOM_DEMO) return
  poll()
  pollTimer = setInterval(poll, POLL_MS)
  startLifePolling() // life 和状态一起轮询（60 秒一次）
}

// ───────────────────────── 她的生活（/desk-fish/life） ─────────────────────────
// 每 60 秒拉一次，推给房间页（fish:life）。拉不到（旧桥插件没这条路由、断网）就推 null，房间照旧只跟状态走。
// 桥插件只在 DSH 启动时加载：Windows 上没重启 DSH 之前这里一直是 404，挂件照常用。

const LIFE_URL = `${DSH_URL}desk-fish/life`
const LIFE_POLL_MS = 60_000
const PHASE_LABELS = { sleep: '睡觉时间', morning: '早上', day: '白天', evening: '晚上' }
const ACTIVITY_LABELS = { post: '发动态', reply: '回评论', watch: '看视频', diary: '写日记', idle: '发呆' }
const WEATHER_LABELS = { rain: '下雨', clear: '晴', cloudy: '多云' }
let life = null // normalizeLife 之后的；null = 没有
let lifeError = null
let lifeTimer = null
let lifePolling = false

/** @returns {Promise<{ life: object|null, error: string|null }>} */
async function fetchLife() {
  const headers = { Accept: 'application/json' }
  const key = readBridgeKey()
  if (key) headers['X-Desk-Fish-Key'] = key
  try {
    const res = await fetch(LIFE_URL, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) return { life: null, error: `HTTP ${res.status}${res.status === 404 ? '（桥插件还是旧版？Windows 上重启 DSH 才会加载 /desk-fish/life）' : ''}` }
    const value = normalizeLife(await res.json().catch(() => null))
    return value ? { life: value, error: null } : { life: null, error: '响应不是 life 格式（桥插件还是旧版？）' }
  } catch (err) {
    return { life: null, error: describeFetchError(err) }
  }
}

function pushLife() { send('fish:life', life) }

async function pollLife() {
  if (lifePolling) return
  lifePolling = true
  try {
    const result = await fetchLife()
    life = result.life
    if (result.error && result.error !== lifeError) console.log(`[life] 拿不到：${result.error}（房间照旧只跟状态走）`)
    lifeError = result.error
    if (life) console.log(`[life] ${life.clock?.phase ?? '?'} · ${life.activity.kind} · ${life.weather.kind}`)
    pushLife()
    refreshTray()
  } finally {
    lifePolling = false
  }
}

function startLifePolling() {
  if (lifeTimer || SMOKE || CAPTURE_DIR || ROOM_DEMO) return
  pollLife()
  lifeTimer = setInterval(pollLife, LIFE_POLL_MS)
}

/** 托盘里的一句：「白天 · 在看视频 · 晴」；没有 life → null */
function lifeText() {
  if (!life) return null
  const parts = [PHASE_LABELS[life.clock?.phase], `在${ACTIVITY_LABELS[life.activity.kind] ?? '发呆'}`, WEATHER_LABELS[life.weather.kind]].filter(Boolean)
  return parts.join(' · ')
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
  const { width, height } = floatingSize()
  return screen.getAllDisplays().some(({ workArea: a }) => x >= a.x && y >= a.y && x + width <= a.x + a.width && y + height <= a.y + a.height)
}

/** 读 ~/.desk-fish/widget.json：{ x, y, mode, room }。x/y 永远是房间/紧凑模式的位置（壁纸模式铺满屏幕，不存它的位置）；room 是房间窗口的大小位置。 */
function initialPosition() {
  try {
    const saved = JSON.parse(fs.readFileSync(POSITION_FILE, 'utf8'))
    if (!SMOKE && !CAPTURE_DIR && !CHAT_DEMO && !MODE_ARG) mode = normalizeMode(saved?.mode)
    const r = saved?.room
    if (['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r?.[k])) && r.width >= 320 && r.height >= 240) roomBounds = { x: r.x, y: r.y, width: r.width, height: r.height }
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y) && onSomeDisplay(saved.x, saved.y)) return { x: saved.x, y: saved.y }
  } catch {
    // 没存过或文件坏了：放右下角
  }
  const a = screen.getPrimaryDisplay().workArea
  return { x: a.x + a.width - floatingSize().width - 24, y: a.y + a.height - floatingSize().height - 24 }
}

function savePositionSoon() {
  if (SMOKE || CAPTURE_DIR || CHAT_DEMO || ROOM_DEMO) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return
    if (mode !== 'wallpaper') { const [x, y] = win.getPosition(); floating = { x, y } }
    if (roomWin && !roomWin.isDestroyed()) roomBounds = roomWin.getBounds()
    try {
      fs.mkdirSync(DESK_FISH_HOME, { recursive: true })
      const saved = { x: floating.x, y: floating.y, mode }
      if (roomBounds) saved.room = { x: roomBounds.x, y: roomBounds.y, width: roomBounds.width, height: roomBounds.height }
      fs.writeFileSync(POSITION_FILE, `${JSON.stringify(saved)}\n`)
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
  floating = initialPosition()
  const bounds = windowBounds()
  win = new BrowserWindow({
    ...bounds,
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
  if (mode === 'wallpaper') win.setIgnoreMouseEvents(true, { forward: true })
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
  console.log(`[widget] 窗口 ${bounds.width}x${bounds.height} @ ${bounds.x},${bounds.y}（${mode === 'wallpaper' ? '壁纸房间' : mode === 'compact' ? '紧凑' : '房间'}模式）`)
}

// ───────────────────────── 房间窗口 ─────────────────────────

/** 房间窗口默认大小位置：记住的，否则 960×640 放主屏中间。 */
function initialRoomBounds() {
  if (roomBounds && screen.getAllDisplays().some(({ workArea: a }) => roomBounds.x >= a.x && roomBounds.y >= a.y && roomBounds.x < a.x + a.width && roomBounds.y < a.y + a.height)) return roomBounds
  const a = screen.getPrimaryDisplay().workArea
  return { x: Math.round(a.x + (a.width - ROOM_W) / 2), y: Math.round(a.y + (a.height - ROOM_H) / 2), width: ROOM_W, height: ROOM_H }
}

/**
 * 打开独立房间场景：普通窗口（有标题栏、可缩放），加载 room/index.html，同一份 preload。
 * 已经有就直接显示（关闭只是隐藏，再开秒出）。demo 时带 ?demo=1 自动演示。
 */
function openRoom({ show = true, demo = false } = {}) {
  if (roomWin && !roomWin.isDestroyed()) {
    if (show) { roomWin.show(); roomWin.focus() }
    return roomWin
  }
  roomReady = false
  const bounds = initialRoomBounds()
  roomWin = new BrowserWindow({
    ...bounds,
    minWidth: 320,
    minHeight: 240,
    show: false,
    title: '啾啾的房间',
    backgroundColor: '#070c18',
    webPreferences: {
      preload: path.join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  })
  roomWin.setMenuBarVisibility?.(false)
  roomWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  roomWin.webContents.on('will-navigate', (event) => event.preventDefault())
  roomWin.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) console.log(`[room] ${message} (${path.basename(sourceId || '')}:${line})`)
  })
  roomWin.webContents.on('did-fail-load', (_event, code, desc) => {
    console.error(`[room] 房间页加载失败：${code} ${desc}`)
    if (SMOKE) app.exit(1)
  })
  roomWin.on('close', (event) => {
    if (quitting || SMOKE || CAPTURE_DIR) return
    event.preventDefault() // 关闭只是藏起来，下次秒开
    roomWin.hide()
    refreshTray()
  })
  roomWin.on('closed', () => { roomWin = null; roomReady = false })
  roomWin.on('resize', savePositionSoon)
  roomWin.on('moved', savePositionSoon)
  roomWin.on('show', refreshTray)
  roomWin.on('hide', refreshTray)
  roomWin.once('ready-to-show', () => { if (show) roomWin.show() })
  roomWin.loadFile(path.join(HERE, 'room', 'index.html'), demo ? { query: { demo: '1' } } : undefined)
  console.log(`[room] 房间窗口 ${bounds.width}x${bounds.height} @ ${bounds.x},${bounds.y}${demo ? '（演示）' : ''}`)
  return roomWin
}

/**
 * 房间页要的配置：场景文件（校验过；页面自己 fetch 不到时的后路）+ 各 sprite 目录里有哪些图（名字 → 相对 apps/widget 的路径，
 * 页面预加载就不用逐个目录试）。version 是 'v1' 读旧版 assets/room/scene.json，其它读 v2 的 assets/room2/scene2.json。
 * 场景文件坏了 scene 为 null，错误写进日志和返回值。
 */
function sceneConfig(version = 'v2') {
  const SCENE_FILE = sceneFileFor(version)
  const listing = {}
  for (const dir of SCENE_SPRITE_DIRS) {
    try { listing[dir] = fs.readdirSync(path.join(HERE, dir)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)) } catch { listing[dir] = [] }
  }
  const sprites = {}
  for (const dir of SCENE_SPRITE_DIRS) for (const name of listing[dir]) if (!(name in sprites)) sprites[name] = `${dir}/${name}.png`
  try {
    return { scene: parseScene(JSON.parse(fs.readFileSync(path.join(HERE, SCENE_FILE), 'utf8'))), sprites, error: null }
  } catch (err) {
    const error = `读 ${SCENE_FILE} 失败：${err?.message || err}`
    console.warn(`[room] ${error}`)
    return { scene: null, sprites, error }
  }
}

/** 显示器增减或分辨率变了：壁纸模式要重新铺满、渲染层重算锚点。 */
function onDisplayChanged() {
  if (mode === 'wallpaper') applyWallpaperBounds()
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
  if (lifeText()) lines.push({ label: lifeText(), enabled: false })
  return Menu.buildFromTemplate([
    ...lines,
    { type: 'separator' },
    { label: win?.isVisible() ? '隐藏啾啾' : '显示啾啾', click: toggleWindow },
    { label: '跟她说话…', click: openChat },
    { label: '打开房间', click: () => openRoom() },
    { type: 'separator' },
    { label: '紧凑模式', type: 'radio', checked: mode === 'compact', click: () => setMode('compact') },
    { label: '小屋模式（旧 SVG 小屋）', type: 'radio', checked: mode === 'room', click: () => setMode('room') },
    { label: '壁纸房间（备选）', type: 'radio', checked: mode === 'wallpaper', click: () => setMode('wallpaper') },
    { label: '把房间设成壁纸', click: setDesktopWallpaper },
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
  if (mode === 'wallpaper') { const { width, height } = windowSize(); send('fish:screen', { width, height }) }
  send('fish:mode', mode)
  pushState()
  startPolling()
  if (first && CHAT_DEMO && !SMOKE && !CAPTURE_DIR) {
    setDebugState('idle')
    setTimeout(() => {
      chatIncoming({ demo: true })
      setTimeout(() => chatReply({ at: new Date().toISOString(), channel: '挂件', bv: null, owner: '演示留言', fish: '收到啦！我就在小屋里陪你，今天也一起慢慢来吧。' }), 3000)
    }, 1200)
  }
  if (first && TRANSLATE_ARG && !SMOKE && !CAPTURE_DIR) translate(path.resolve(TRANSLATE_ARG))
})
ipcMain.handle('fish:say', (_event, text) => say(text))
ipcMain.handle('fish:wallpaper-config', () => wallpaperConfig())
// 壁纸模式的点击穿透：渲染层说指针在人物/热区/输入框上就接鼠标，离开就穿透。其它模式不理。
ipcMain.on('fish:set-ignore-mouse', (_event, ignore) => {
  if (win && !win.isDestroyed() && mode === 'wallpaper') win.setIgnoreMouseEvents(Boolean(ignore), { forward: true })
})
ipcMain.on('fish:open-dsh', openDsh)
ipcMain.on('fish:open-room', () => openRoom())
ipcMain.handle('fish:scene-config', (_event, version) => sceneConfig(version))
let roomReadyInfo = null
const roomReadyWaiters = []
ipcMain.on('room:ready', (_event, info) => {
  roomReady = true
  roomReadyInfo = info ?? {}
  console.log(`[room] 房间页就绪：scene=${info?.hasScene ? `有（${info?.scene ?? 'v2'}）` : '没读到场景文件'}，sprite=${info?.hasSprites ? '有' : '无'}`)
  pushState() // 让新开的房间窗口拿到当前状态
  pushLife()
  for (const resolve of roomReadyWaiters.splice(0)) resolve(roomReadyInfo)
})
/** 等房间页报 room:ready（已经报过就立刻返回）。 */
function whenRoomReady(timeoutMs = SMOKE_TIMEOUT_MS) {
  if (roomReady && roomReadyInfo) return Promise.resolve(roomReadyInfo)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('房间页没有报 room:ready')), timeoutMs)
    roomReadyWaiters.push((info) => { clearTimeout(timer); resolve(info) })
  })
}
ipcMain.on('fish:drop-pdf', (_event, filePath) => translate(filePath))
ipcMain.on('fish:set-state', (_event, state) => setDebugState(state))
ipcMain.on('fish:menu', () => buildMenu().popup({ window: win ?? undefined }))
ipcMain.on('fish:drag-start', () => {
  if (!win) return
  const [x, y] = win.getPosition()
  dragOrigin = { x, y, cursor: screen.getCursorScreenPoint() }
})
ipcMain.on('fish:drag-move', () => {
  if (!win || !dragOrigin || mode === 'wallpaper') return
  const c = screen.getCursorScreenPoint()
  win.setBounds({ x: dragOrigin.x + c.x - dragOrigin.cursor.x, y: dragOrigin.y + c.y - dragOrigin.cursor.y, ...windowSize() })
})
ipcMain.on('fish:drag-end', () => {
  dragOrigin = null
  savePositionSoon()
})

// ───────────────────────── 截图（--capture=<目录>） ─────────────────────────
// 不靠系统截屏权限：用 capturePage 把每个状态的真实渲染结果存成 PNG（垫浅色底方便看），存完退出。
// 壁纸模式那组把壁纸图画成 html 背景（只在截图时这么做，正常壁纸模式背景透明），本地一眼能看出锚点对不对。
// `--capture=<目录> --mode=wallpaper` 只截壁纸那组；不带 --mode 时房间、紧凑、壁纸全截。

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** 壁纸模式的截图：坐床待机、躺床睡、书桌背影、走到手机旁看消息、回复气泡。 */
const WALLPAPER_SHOTS = [
  { name: 'wallpaper-idle', state: 'idle' },
  { name: 'wallpaper-sleep', state: 'sleep' },
  { name: 'wallpaper-desk', state: 'watch' },
  { name: 'wallpaper-phone', state: 'idle', incoming: true },
  { name: 'wallpaper-reply', state: 'idle', reply: true },
]

async function captureAllStates(dir) {
  fs.mkdirSync(dir, { recursive: true })
  if (MODE_ARG === 'wallpaper') {
    await captureWallpaper(dir)
    return
  }
  await win.webContents.executeJavaScript("document.documentElement.style.background = '#eef3fa'")
  setMode('room')
  const shots = [
    ...STATES.map((s) => ({ name: s, state: s })),
    { name: 'idle-bubble', state: 'idle', bubble: '翻好了～在 Finder 里给你摆好啦' },
    { name: 'translate-writing', state: 'translate', phase: 'Translate' },
    { name: 'translate-done', state: 'happy', done: true },
    { name: 'sleep-wait', state: 'sleep', badge: true },
    ...['browse', 'window', 'bed', 'stretch'].map((action) => ({ name: `idle-${action}`, state: 'idle', action })),
    { name: 'phone-reading', state: 'idle', incoming: true },
    { name: 'chat-reply', state: 'idle', reply: true },
    { name: 'chat-input', state: 'idle', input: true },
    { name: 'night', state: 'idle', night: true },
    { name: 'compact', state: 'idle', compact: true },
  ]
  for (const shot of shots) {
    fish.debugState = null
    fish.activity = null
    fish.polled = { state: shot.state, badge: Boolean(shot.badge), bubble: null }
    if (shot.state === 'wait') fish.debugState = 'wait'
    pushState()
    await win.webContents.executeJavaScript(`document.body.classList.toggle('night', ${Boolean(shot.night)})`)
    if (shot.action) await win.webContents.executeJavaScript(`window.roomDemo.action(${JSON.stringify(shot.action)})`)
    if (shot.incoming) chatIncoming({ demo: true })
    if (shot.reply) chatReply({ fish: '收到啦！我就在小屋里陪你，今天也一起慢慢来吧。' })
    if (shot.input) send('fish:open-chat')
    if (shot.compact) setMode('compact')
    if (shot.phase) send('fish:writing-phase', { stage: shot.phase })
    if (shot.done) {
      send('fish:translate-done')
      bubble('翻好了', HANDOFF_MS)
    }
    if (shot.bubble) bubble(shot.bubble, 10_000)
    await wait(shot.done ? 1450 : shot.phase ? 2300 : 1150)
    const image = await win.webContents.capturePage()
    const file = path.join(dir, `widget-${shot.name}.png`)
    fs.writeFileSync(file, image.toPNG())
    console.log(`[capture] ${file}`)
    await win.webContents.executeJavaScript("window.hideBubble(); document.getElementById('chat-form').hidden = true")
  }
  await captureWallpaper(dir)
}

async function captureWallpaper(dir) {
  setMode('wallpaper')
  await win.webContents.executeJavaScript(`document.documentElement.style.background = ${JSON.stringify(`#0b1a33 url(${WALLPAPER_FILE}) center / cover no-repeat`)}`)
  await wait(400)
  for (const shot of WALLPAPER_SHOTS) {
    fish.debugState = null
    fish.activity = null
    fish.polled = { state: shot.state, badge: false, bubble: null }
    pushState()
    if (shot.incoming) chatIncoming({ demo: true })
    if (shot.reply) chatReply({ fish: '收到啦！我就在床上陪你，今天也一起慢慢来吧。' })
    await wait(2400) // 壁纸模式走路最长 2 秒
    const image = await win.webContents.capturePage()
    const file = path.join(dir, `widget-${shot.name}.png`)
    fs.writeFileSync(file, image.toPNG())
    console.log(`[capture] ${file}`)
    await win.webContents.executeJavaScript("window.hideBubble(); document.getElementById('chat-form').hidden = true")
  }
  await captureRoom(dir)
}

/**
 * 独立房间场景的截图：坐床沿待机、坐桌前、睡被窝、趴床看手机、回复气泡、走到一半、坐地毯看书；
 * 再推两份造出来的 life（sampleLife）：早上刚起床坐床沿、晴天窗外亮（room-morning），白天多云在窗边发呆、没有雨（room-rain-off）。
 * settle() 跳过走路和过渡直接落位，走路那张不 settle。
 */
const ROOM_SHOTS = [
  { name: 'room-bed', state: 'idle' },
  { name: 'room-desk', state: 'watch' },
  { name: 'room-sleep', state: 'sleep' },
  { name: 'room-phone', state: 'idle', incoming: true },
  { name: 'room-reply', state: 'idle', reply: true },
  { name: 'room-walking', state: 'watch', walking: true },
  { name: 'room-rug', state: 'idle', roam: 'rug' },
  { name: 'room-morning', state: 'idle', life: { phase: 'morning', kind: 'idle', weather: 'clear', wakeAgoMs: 60_000 } },
  { name: 'room-rain-off', state: 'idle', life: { phase: 'day', kind: 'idle', weather: 'cloudy', sinceAgoMs: IDLE_ROTATE_MS + 60_000 } },
]

async function captureRoom(dir) {
  openRoom({ show: true })
  const info = await whenRoomReady()
  if (!info?.hasScene) throw new Error('房间页没读到场景文件，截不了房间')
  const page = roomWin.webContents
  for (const shot of ROOM_SHOTS) {
    fish.debugState = null
    fish.activity = null
    fish.polled = { state: shot.state, badge: false, bubble: null }
    pushState()
    if (shot.life) { life = sampleLife(Date.now(), shot.life); pushLife() }
    if (shot.incoming) chatIncoming({ demo: true })
    if (shot.reply) chatReply({ fish: '收到啦！我就在房间里陪你，今天也一起慢慢来吧。' })
    if (shot.roam) await page.executeJavaScript(`window.roomDemo.roam(${JSON.stringify(shot.roam)}, 600000)`)
    if (shot.walking) {
      await wait(1500) // 从床到书桌约 980 像素、5 秒多，1.5 秒时正走在走廊上
    } else {
      await page.executeJavaScript('window.roomDemo.settle()')
      await wait(700) // 0.4 秒交叉淡入淡出 + 一点余量
    }
    const image = await page.capturePage()
    const file = path.join(dir, `widget-${shot.name}.png`)
    fs.writeFileSync(file, image.toPNG())
    console.log(`[capture] ${file}`)
    await page.executeJavaScript('window.hideBubble()')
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
    if (!info?.hasFish || !info?.hasRoom || (mode === 'wallpaper' && !info?.hasAnchors)) {
      clearTimeout(timer)
      console.log(`smoke fail: 渲染层没画出鱼（sprite=${info?.hasFish ? '有' : '没加载出来'}，房间=${info?.hasRoom ? '有' : '无'}，锚点=${info?.hasAnchors ? '有' : '没读到 anchors.json'}）`)
      app.exit(1)
      return
    }
    // 房间窗口也要能加载：藏着开一个，等它报 room:ready 且读到了 v2 场景文件（assets/room2/scene2.json）
    openRoom({ show: false })
    let room
    try { room = await whenRoomReady() } catch (err) { clearTimeout(timer); console.log(`smoke fail: ${err.message}`); app.exit(1); return }
    if (!room?.hasScene || (room.scene != null && room.scene !== 'v2')) {
      clearTimeout(timer)
      console.log(room?.hasScene ? `smoke fail: 房间页默认用了 ${room.scene}，应该是 v2（scene2.json）` : `smoke fail: 房间页没读到场景文件 ${sceneFileFor('v2')}`)
      app.exit(1)
      return
    }
    const { fake } = await loadTranslator()
    clearTimeout(timer)
    console.log(`smoke: 模式=${mode}，托盘=${tray ? '有' : '无'}，房间=有（${sceneFileFor('v2')} 已读），翻译模块=${fake ? '假实现（packages/pdf-translate 还没接上）' : '已接上'}${mode === 'wallpaper' ? `，窗口=${windowSize().width}x${windowSize().height}` : ''}`)
    console.log('smoke ok')
    app.exit(0)
  })
}

if (!SMOKE && !CAPTURE_DIR && !CHAT_DEMO && !ROOM_DEMO && !app.requestSingleInstanceLock()) {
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
  app.on('before-quit', () => { quitting = true }) // 退出时房间窗口才真的关
  app.whenReady().then(() => {
    app.dock?.hide()
    createWindow()
    createTray()
    if (ROOM_DEMO) { fish.debugState = 'idle'; openRoom({ demo: true }) }
    powerMonitor.on('resume', () => poll())
    powerMonitor.on('resume', () => pollLife())
    for (const event of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(event, onDisplayChanged)
  })
}
