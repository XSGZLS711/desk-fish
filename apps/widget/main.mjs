/**
 * desk-fish 桌面挂件主进程。
 *
 * - 挂件只有紧凑模式：透明、无边框、置顶的 250×310 小窗口画啾啾；托盘菜单：显示/隐藏、打开房间、打开 DSH、翻译 PDF、调试、退出。
 * - 空闲每 5 秒、思考和读写时每秒 GET http://127.0.0.1:57544/desk-fish/status（桥插件，带 X-Desk-Fish-Key），
 *   用 lib/state.mjs 的 mapStatus 翻成表情推给渲染层。
 * - 拖 PDF 到鱼身上 → packages/pdf-translate 的 translatePdf；模块还没合并时用 3 秒的假实现。
 * - `--smoke`：渲染层报 ready（人物 sprite 解码完）就打印 smoke ok 退出 0；10 秒没报打印 smoke timeout 退出 1。
 * - 其它开关：`--skip-translation`（或 DESK_FISH_SKIP_TRANSLATION=1）离线翻译；`--state=<状态>` 启动即锁定某个状态；
 *   `--translate=<pdf>` 启动后直接翻这个文件（等同拖进来）；`--capture=<目录>` 把每个状态截成 PNG 后退出。
 * - 独立房间场景：点她 openRoom() 开一个普通的、可缩放的窗口加载 room/index.html（组件化场景，布局在 assets/room2/scene2.json），
 *   大小位置记在 widget.json 的 room 字段，关闭只是隐藏。
 *   send() 把状态/气泡/消息同时推给两个窗口。
 *   `--room-demo` 启动直接开房间并自动演示（最后一段按一天作息走一遍）；`--capture` 多截 room-* 十张；`--smoke` 还要房间页报 room:ready（hasScene）。
 * - 她的生活：每 60 秒 GET /desk-fish/life（作息、在做什么、天气），normalizeLife 后推给两个窗口 fish:life（房间页用）；
 *   拿不到（旧桥插件没有这条路由、离线）就推 null，房间照旧只跟状态走。托盘第二行显示一句摘要。
 *   调试菜单锁定了状态时也推 null：房间只跟锁定的状态走（不然作息压过它，房间里看不出切换）。
 * - 房间窗口显示时挂件藏起来，房间关了（藏起来）再放回来；用户自己点「隐藏啾啾」藏掉的不碰。
 * - 她此刻在干什么：status 的 fish.live（桥订阅 DSH 会话事件）新鲜时 mapStatus 优先用它选表情、拿 detail 弹气泡（最近弹过的同一句不再弹）；
 *   刚开始回话（replying）就接上看手机（fish:chat-incoming），她的回复照旧从 chat.latest 来；
 *   live 并进 fish:life 一起推给房间页（life.live，变了才推），房间按它去书桌 / 拿手机。旧桥插件没有 live 时一切照旧。
 * - 养成：每 5 分钟 GET /desk-fish/growth（等级、称号、进度、计数、最近的回忆），normalizeGrowth 后推给房间页 fish:growth（右键她显示状态条）；
 * - 房间互动（2026-11-09）：房间页 room:interact 报上来的戳她 / 点家具攒着，去抖 3 秒后 POST /desk-fish/interact 给桥插件（成长 + 当日汇总记忆）；
 *   桥不在线就留着每分钟重试，退出前写进 widget.json 的 interact。托盘「房间音效」开关记在 widget.json 的 sound，推给房间页 fish:room-sound；
 *   status 里老大最近一条消息（chat.latest）变了就推 fish:chat-latest（房间里点床头柜手机亮屏用）。
 *   新升一级、新得称号时她开心一下（happy + 气泡，两个窗口都看得到），庆祝过的记在 widget.json 的 growth（{ level, titles }），同一个只庆祝一次；
 *   第一次拿到只记下来不庆祝。拿不到（旧桥插件 404、离线）就推 null，房间不显示状态条。
 */
import { app, BrowserWindow, Tray, Menu, nativeImage, shell, ipcMain, screen, dialog, powerMonitor } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mapStatus, extractNote, statusLive, STATES } from './lib/state.mjs'
import { shouldStartReading, shouldShowReply, replyMatchesIncoming, replyKey, truncateBubble, CHAT_CLOCK_SLACK_MS, READING_MS } from './lib/room.mjs'
import { normalizeGrowth, normalizeGrowthRecord, growthNews, celebrationText, growthNextText, sampleGrowth, GROWTH_POLL_MS } from './lib/room.mjs'
import { normalizeInteractions, addInteraction, mergeInteractions, hasInteractions, INTERACT_DEBOUNCE_MS, INTERACT_RETRY_MS } from './lib/room.mjs'
import { SHARE_LIMIT, sharedVideos, shareVideoUrl } from './lib/shares.mjs'
import { fishIconBitmap } from './lib/tray-icon.mjs'
import { resolveTranslatorUrl } from './lib/translator-path.mjs'
import { missingModels } from './lib/models.mjs'
import { signalTranslation } from './lib/translation-signal.mjs'
import { widgetDesk } from './desktop3d/widget.mjs'
import { statusInterval } from './desktop3d/follow.mjs'
import { roomSignals } from './room3d/activity.mjs'
import { SCENE_FILE, SCENE_SPRITE_DIRS, parseScene } from './room/lib/scene.mjs'
import { normalizeLife, sampleLife, IDLE_ROTATE_MS } from './room/lib/scene.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
// 正常只用回环转发的 57544；DESK_FISH_DSH_URL 只给本机测试桥插件用（例如 http://127.0.0.1:3998/）
const DSH_URL = (process.env.DESK_FISH_DSH_URL || 'http://127.0.0.1:57544/').replace(/\/?$/, '/')
const STATUS_URL = `${DSH_URL}desk-fish/status`
const DESK_FISH_HOME = path.join(os.homedir(), '.desk-fish')
const KEY_FILE = path.join(DESK_FISH_HOME, 'bridge.key')
const POSITION_FILE = path.join(DESK_FISH_HOME, 'widget.json')
const PDF_TRANSLATE_URL = resolveTranslatorUrl(import.meta.url) // 打包后用 vendor/pdf-translate，仓库里回退到 packages/pdf-translate
const FETCH_TIMEOUT_MS = 5_000
const SMOKE_TIMEOUT_MS = 10_000
const HANDOFF_MS = 2_600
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
const desk = widgetDesk()
const roomSignal = roomSignals()
let translationSerial = 0, roomJobId = null
// 没有私有素材时打出来的包只有经典原画。用户选过的形象照旧保留，换回三维版就恢复。
const has3d = !app.isPackaged || !missingModels(HERE, 'packaged').length
let useDesk = true, deskHidden = false, deskFailed = false
let pollDelay = 0
let pollTimer = null
let polling = false
let suspended = false, pollEpoch = 0
let awaitingStatus = false, awaitingLife = false
let lastPollLog
let translating = false
let dragOrigin = null
let saveTimer = null
let activityTimer = null
let floating = { x: 0, y: 0 } // 挂件窗口的位置（widget.json 的 x/y）
let growthSeen = null // widget.json 的 growth：庆祝过的 { level, titles: [id] }；null = 还没记过（第一次拿到只记不庆祝）
let soundEnabled = true // widget.json 的 sound.enabled：托盘「房间音效」，默认开
let interactPending = {} // widget.json 的 interact：还没报给桥插件的互动 { poke: 3, … }
let interactTimer = null
let interactSending = false
let chatLatestKey = null // 上次推给房间页的 chat.latest
let chatSeeded = false // 第一次拿到 chat 只记下来，不把启动前的旧消息/旧回复演一遍
let lastIncomingSeen = null
let lastReplySeen = null // replyKey(chat.latest)
let lastInbox, clearingLetter = false
let localReadingSince = null
let localReadingTimer = null
let phoneReading = false // 挂件 / 房间正在演看手机（fish:chat-incoming 之后、回复或 60 秒之前）
let phoneReadingTimer = null

/** 挂件窗口的尺寸（只有紧凑模式）。 */
function floatingSize() { return { width: COMPACT_W, height: COMPACT_H } }
/** 窗口该在哪：记住的位置 + 紧凑尺寸。 */
function windowBounds() { return { ...floating, ...floatingSize() } }
function chatIncoming(payload = {}) {
  console.log('[chat-incoming] reading phone')
  phoneReading = true
  clearTimeout(phoneReadingTimer)
  phoneReadingTimer = setTimeout(() => { phoneReading = false }, READING_MS)
  send('fish:chat-incoming', payload)
}
function chatReply(exchange) {
  console.log('[chat-reply] reply received')
  localReadingSince = null
  clearTimeout(localReadingTimer)
  phoneReading = false
  if (exchange?.channel === '挂件' && lastInbox > 0) clearingLetter = true
  clearTimeout(phoneReadingTimer)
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
    if (pollTimer) poll()
    return { ok: true, sessionId: result.sessionId }
  } catch (error) { return { ok: false, error: describeFetchError(error) } }
}
function openChat() {
  win?.show()
  win?.focus()
  send('fish:open-chat')
}
const fish = {
  polled: { state: 'offline', badge: false, bubble: null }, // 最近一次轮询的结果
  lastError: null, // 最近一次拉状态失败的原因（托盘里显示）
  prevNote: null, // 已经弹过的 note，去重用
  night: null,
  pendingCount: 0,
  activity: null, // 主进程自己的临时状态：'translate' | 'happy' | 'idle' | null
  debugState: STATES.includes(startStateArg) ? startStateArg : null, // 调试菜单锁定的状态
  live: null, // 最近一次 status 里还算数的 fish.live（statusLive）；null = 没有 / 不新鲜 / 回合结束
  liveAt: null, // 那次 status 的 at（Windows 的钟），推给房间页当 life.at
  liveKey: null, // 上一次推给房间页的 live（phase|since|detail），变了才推
  liveSeen: [], // 最近弹过的 live 气泡：[{ text, at }]，LIVE_SEEN_MS 内同一句不再弹
  liveReplySince: null, // 已经为哪一次回话（replying 的 since）接过看手机
  chatLatest: null, // 老大最近一条消息 { at, owner, fish }（推给房间页 fish:chat-latest）
}
const LIVE_SEEN_MS = 10 * 60_000
const LIVE_SEEN_MAX = 8
const LIVE_LABELS = { thinking: '在想事情', working: '在忙', watching: '在看视频', drawing: '在画画', researching: '在调研', replying: '在回话', posting: '在发东西', waiting: '在等你', error: '出错了' }

// ───────────────────────── 状态 ─────────────────────────

function currentView() {
  if (fish.debugState) return { state: fish.debugState, badge: fish.debugState === 'wait' }
  const view = { state: fish.activity ?? fish.polled.state, badge: fish.polled.badge }
  if (!fish.activity && view.state === 'watch' && fish.polled.tablet) view.tablet = fish.polled.tablet
  return view
}

/** 推给挂件窗口和房间窗口（都只在各自报过 ready 之后）。 */
function send(channel, payload) {
  if (win && !win.isDestroyed() && rendererReady) win.webContents.send(channel, payload)
  if (roomWin && !roomWin.isDestroyed() && roomReady) roomWin.webContents.send(channel, payload)
}

function pushDesk(json, force = false) {
  if (!win || win.isDestroyed() || !rendererReady) return
  const update = desk.update({
    json, force, hidden: deskHidden || suspended,
    enabled: has3d && useDesk && !deskFailed && !CHAT_DEMO && !CAPTURE_DIR,
    packaged: Boolean(app.isPackaged), debug: fish.debugState, activity: fish.activity,
    delivering: fish.activity === 'happy' && !celebrating,
  })
  if (update) win.webContents.send('fish:desk', update)
}

function pushRoomActivity(json, force = false, completedId = null) {
  if (SMOKE || CHAT_DEMO || ROOM_DEMO || CAPTURE_DIR) return
  const ready = roomReady && roomWin && !roomWin.isDestroyed()
  const paused = !ready || !roomWin.isVisible?.() || suspended || !!fish.debugState
  const update = roomSignal({ json, force, paused, jobId: roomJobId, completedId })
  if (ready && update) roomWin.webContents.send('room:activity', update)
}

// 状态图标按窗口分别去重，重载的页面单独补发。每次读取仍要交给三维判断新信、分享和过期。
const sentState = new WeakMap()
function pushWindowState(target) {
  if (!target || target.isDestroyed()) return
  const hour = new Date().getHours()
  // 开盖后的临时待机只属于桌面。不要改写小屋和托盘共用的状态，也不要打断本地任务。
  const view = target === win && awaitingStatus && !fish.debugState && !fish.activity
    ? { state: 'offline', badge: fish.polled.badge } : currentView()
  const state = { ...view, night: hour < 7 || hour >= 19 }
  const key = JSON.stringify(state)
  if (sentState.get(target) === key) return
  target.webContents.send('fish:state', state)
  sentState.set(target, key)
}
function pushState(json, completedId = null, forceRoom = false) {
  if (rendererReady) pushWindowState(win)
  if (roomReady) pushWindowState(roomWin)
  pushDesk(json)
  pushRoomActivity(json, forceRoom, completedId)
  refreshTray()
}

function bubble(text, ms = 4000) {
  console.log(`[bubble] ${text}`)
  send('fish:bubble', { text: String(text), ms })
}

function setActivity(activity, completedId = null) {
  fish.activity = activity
  pushState(undefined, completedId)
}

function setDebugState(state) {
  fish.debugState = STATES.includes(state) ? state : null
  pushState()
  pushLife() // 锁定时推 null（房间只跟状态走），恢复自动时把作息推回去
}

// 调试：房间里直接让她去某个地方（压过作息和「出去逛」），null = 她自己定。只记在内存里，重启就没了。
const ROOM_GO = [['window', '去窗边'], ['rug', '去地毯上看书'], ['desk', '去书桌'], ['bed', '回床沿']]
let roomGo = null
function pushRoomGo() {
  if (roomWin && !roomWin.isDestroyed() && roomReady) roomWin.webContents.send('room:go', { target: roomGo })
}
function setRoomGo(target) {
  roomGo = ROOM_GO.some(([t]) => t === target) ? target : null
  if (roomGo) openRoom() // 房间没开就开起来（开好后 room:ready 里再推一次），不然看不到
  pushRoomGo()
  refreshTray()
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
    const res = await fetch(STATUS_URL, { headers, redirect: 'error', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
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

/** LIVE_SEEN_MS 内弹过的 live 气泡（给 mapStatus 去重）。 */
function liveSeenTexts(now = Date.now()) {
  fish.liveSeen = fish.liveSeen.filter((s) => now - s.at < LIVE_SEEN_MS)
  return fish.liveSeen.map((s) => s.text)
}
function rememberLiveBubble(text, now = Date.now()) {
  fish.liveSeen = [...fish.liveSeen.filter((s) => s.text !== text), { text, at: now }].slice(-LIVE_SEEN_MAX)
}

/** 记下这次 status 的 live；和上次推给房间页的不一样（换了活、过期了）返回 true。 */
function updateLive(live, at) {
  fish.live = live
  fish.liveAt = live && typeof at === 'string' ? at : null
  const key = live ? [live.phase, live.since, live.detail ?? ''].join('|') : null
  if (key === fish.liveKey) return false
  fish.liveKey = key
  return true
}

/** 她刚开始回话：没在演看手机就接上（每次回话只接一次）。返回有没有接。 */
function startLiveReply(live, count) {
  const removed = count < lastInbox
  if (lastInbox !== count) clearingLetter = false
  lastInbox = count
  if (live?.phase !== 'replying' || live.since === fish.liveReplySince) return false
  if (live.detail === '在看老大的挂件留言' && (removed || clearingLetter || (count === 0 && live.tool !== 'read'))) return false
  fish.liveReplySince = live.since
  if (phoneReading || localReadingSince) return false
  chatIncoming({ live: true })
  return true
}

async function poll() {
  if (polling || suspended || quitting) return
  const epoch = pollEpoch
  polling = true
  try {
    const { json, error } = await fetchStatus()
    if (epoch !== pollEpoch || quitting) return
    const resumed = awaitingStatus
    awaitingStatus = false
    const view = mapStatus(json, fish.prevNote, { seenLive: liveSeenTexts() })
    fish.polled = view
    fish.lastError = view.state === 'offline' ? (error ?? '状态格式不对') : null
    const live = view.state !== 'offline' ? statusLive(json) : null
    if (view.state !== 'offline') {
      const note = extractNote(json)
      if (note && !live) fish.prevNote = note // 她在干活时日志的 note 先不算看过，忙完再弹
      fish.night = json.fish.night ?? null
      fish.pendingCount = Array.isArray(json.plans) ? json.plans.filter((p) => p?.status === 'pending').length : 0
    } else {
      fish.pendingCount = 0
    }
    if (view.bubble && live) rememberLiveBubble(view.bubble) // 这次被看手机、回复压下去没弹的也算过了，免得过后补一句旧的
    const liveChanged = updateLive(live, json?.at)
    if (fish.activity === 'idle') fish.activity = null
    pushState(json)
    const replyStarted = !CHAT_DEMO && startLiveReply(live, json?.inbox?.pending)
    const chatChanged = !CHAT_DEMO && view.state !== 'offline' && processChat(json.chat)
    if (view.state !== 'offline') pushChatLatest(json.chat?.latest ?? null)
    updateShareSource(json?.chat?.latest, view.state === 'offline')
    if ((liveChanged && life) || (resumed && lifeTimer)) pushLife()
    const log = `[poll] state=${view.state}${view.badge ? ' badge' : ''}${live ? ' live=' + live.phase : ''}${fish.lastError ? ' error=' + fish.lastError : ''}`
    if (log !== lastPollLog) console.log(log)
    lastPollLog = log
    const reading = localReadingSince || (live && phoneReading) // 看手机时不插 live 的气泡，回复气泡会来
    if (view.bubble && fish.activity !== 'happy' && !chatChanged && !replyStarted && !reading) bubble(view.bubble, 6000)
  } finally {
    polling = false
    if (pollTimer && !quitting && !suspended) {
      if (epoch !== pollEpoch) poll()
      else setPollInterval()
    }
  }
}

function setPollInterval() {
  const delay = statusInterval(fish.live)
  if (pollTimer && delay === pollDelay) return
  if (pollTimer) clearInterval(pollTimer)
  pollDelay = delay
  pollTimer = setInterval(poll, delay)
}

function startPolling() {
  if (pollTimer || SMOKE || CAPTURE_DIR || ROOM_DEMO) return
  setPollInterval()
  poll()
  startLifePolling() // life 和状态一起轮询（60 秒一次）
  startGrowthPolling() // 养成 5 分钟一次
}

// 合盖前的请求可能在唤醒后才返回。每路仍只允许一次读取，旧请求结束后立即补读。
function suspendPolling() {
  suspended = true
  pollEpoch++
  updateShareSource(null, true)
  pushDesk(null)
  pushRoomActivity(null)
  refreshTray()
}
function resumePolling() {
  suspended = false
  pollEpoch++
  awaitingStatus = Boolean(pollTimer)
  awaitingLife = Boolean(lifeTimer)
  pushRoomActivity(null)
  if (pollTimer) {
    if (rendererReady) pushWindowState(win)
    pushDesk(null)
    poll()
  } else pushDesk()
  if (lifeTimer) pollLife()
  if (growthTimer) pollGrowth()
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

/**
 * 推给房间页的 life：有还算数的 live 就并进去（life.live），at 换成那次 status 的 at，
 * 房间页按它推算墙上时间（每 5 秒重推也不会把时间拨回去）。没有 live 就是原样的 life。
 */
function lifePayload() {
  // 调试菜单锁定了状态时房间也只跟锁定的状态走：有 life 时作息会压过状态（白天锁成 sleep 她还坐在书桌前），房间里看不出切换
  if (!life || fish.debugState) return null
  return fish.live ? { ...life, at: fish.liveAt ?? life.at, live: fish.live } : life
}
function pushLife() {
  // 开盖的两路读取都已返回再合并作息和活动，避免把新活动配给旧作息，或把旧活动补回去。
  if (!awaitingStatus && !awaitingLife) send('fish:life', lifePayload())
}

async function pollLife() {
  if (lifePolling || suspended || quitting) return
  const epoch = pollEpoch
  lifePolling = true
  try {
    const result = await fetchLife()
    if (epoch !== pollEpoch || quitting) return
    awaitingLife = false
    life = result.life
    if (result.error && result.error !== lifeError) console.log(`[life] 拿不到：${result.error}（房间照旧只跟状态走）`)
    lifeError = result.error
    if (life) console.log(`[life] ${life.clock?.phase ?? '?'} · ${life.activity.kind} · ${life.weather.kind}`)
    pushLife()
    refreshTray()
  } finally {
    lifePolling = false
    if (lifeTimer && epoch !== pollEpoch && !suspended && !quitting) pollLife()
  }
}

function startLifePolling() {
  if (lifeTimer || SMOKE || CAPTURE_DIR || ROOM_DEMO) return
  pollLife()
  lifeTimer = setInterval(pollLife, LIFE_POLL_MS)
}

// ───────────────────────── 养成（/desk-fish/growth） ─────────────────────────
// 每 5 分钟拉一次推给房间页（fish:growth）。新升一级 / 新得称号：她开心一下（happy + 气泡），记进 widget.json 的 growth，同一个只庆祝一次。
// 拉不到（旧桥插件 404、离线）就推 null；Windows 上重启 DSH 加载新桥插件之前一直是这样，挂件照常用。

const GROWTH_URL = `${DSH_URL}desk-fish/growth`
const CELEBRATE_MS = 3_000
let growth = null // normalizeGrowth 之后的；null = 没有
let growthError = null
let growthTimer = null
let growthPolling = false
let celebrating = null // 正在庆祝的那句（推给房间页时带上，房间页把状态条亮一下）

/** @returns {Promise<{ growth: object|null, error: string|null }>} */
async function fetchGrowth() {
  const headers = { Accept: 'application/json' }
  const key = readBridgeKey()
  if (key) headers['X-Desk-Fish-Key'] = key
  try {
    const res = await fetch(GROWTH_URL, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) return { growth: null, error: `HTTP ${res.status}${res.status === 404 ? '（桥插件还是旧版？Windows 上重启 DSH 才会加载 /desk-fish/growth）' : ''}` }
    const value = normalizeGrowth(await res.json().catch(() => null))
    return value ? { growth: value, error: null } : { growth: null, error: '响应不是 growth 格式（桥插件还是旧版？）' }
  } catch (err) {
    return { growth: null, error: describeFetchError(err) }
  }
}

function pushGrowth() { send('fish:growth', growth ? { ...growth, celebrate: celebrating ? { text: celebrating } : null } : null) }

/**
 * 有没庆祝过的等级 / 称号就庆祝一次，并记进 widget.json。第一次（widget.json 里还没有 growth）只记下来。
 * 正在翻译、调试锁定、已经在开心（翻好了递文件）时先不庆祝也不记，下一次轮询再说。返回庆祝的那句或 null。
 */
function maybeCelebrate() {
  if (!growth) return null
  const { record, news, baseline } = growthNews(growth, growthSeen)
  if (baseline) { growthSeen = record; saveWidgetState(); return null }
  if (!news) return null
  const text = celebrationText(news)
  if (!text || translating || fish.debugState || fish.activity === 'happy' || fish.activity === 'translate') return null
  growthSeen = record
  saveWidgetState()
  console.log(`[growth] 庆祝：${text}`)
  clearTimeout(activityTimer)
  celebrating = text
  setActivity('happy')
  bubble(text, 5000)
  activityTimer = setTimeout(() => {
    celebrating = null
    if (fish.activity === 'happy') setActivity('idle')
  }, CELEBRATE_MS)
  return text
}

async function pollGrowth() {
  if (growthPolling || suspended || quitting) return
  const epoch = pollEpoch
  growthPolling = true
  try {
    const result = await fetchGrowth()
    if (epoch !== pollEpoch || quitting) return
    growth = result.growth
    if (result.error && result.error !== growthError) console.log(`[growth] 拿不到：${result.error}（房间不显示状态条）`)
    growthError = result.error
    if (growth) console.log(`[growth] Lv.${growth.level}${growth.title ? ` · ${growth.title}` : ''} · ${growth.xp} 经验`)
    maybeCelebrate()
    pushGrowth()
    refreshTray()
  } finally {
    growthPolling = false
    if (growthTimer && epoch !== pollEpoch && !suspended && !quitting) pollGrowth()
  }
}

function startGrowthPolling() {
  if (growthTimer || SMOKE || CAPTURE_DIR || ROOM_DEMO) return
  pollGrowth()
  growthTimer = setInterval(pollGrowth, GROWTH_POLL_MS)
}

/** 托盘里的一句：「Lv.4「陪老大一周」· 还差 71 升级」；没有 growth → null */
function growthText() {
  if (!growth) return null
  return [`Lv.${growth.level}${growth.title ? `「${growth.title}」` : ''}`, growthNextText(growth)].filter(Boolean).join(' · ')
}

/** 托盘里的一句：「白天 · 在看视频 · 晴」；没有 life → null */
function lifeText() {
  if (!life) return null
  const parts = [PHASE_LABELS[life.clock?.phase], `在${ACTIVITY_LABELS[life.activity.kind] ?? '发呆'}`, WEATHER_LABELS[life.weather.kind]].filter(Boolean)
  return parts.join(' · ')
}

// ───────────────────────── 房间互动：音效开关、老大最近一条消息、上报桥插件 ─────────────────────────

function pushRoomSound() { send('fish:room-sound', { enabled: soundEnabled }) }
function setRoomSound(enabled) {
  soundEnabled = Boolean(enabled)
  saveWidgetState()
  pushRoomSound()
  refreshTray()
}
/** 老大最近一条消息（status 的 chat.latest）变了才推给房间页；force 时（房间刚开）照推。 */
function pushChatLatest(latest, force = false) {
  const value = latest && typeof latest === 'object' ? { at: latest.at ?? null, owner: typeof latest.owner === 'string' ? latest.owner : '', fish: typeof latest.fish === 'string' ? latest.fish : '' } : null
  const key = value ? replyKey(value) : null
  fish.chatLatest = value
  if (!force && key === chatLatestKey) return
  chatLatestKey = key
  send('fish:chat-latest', value)
}

// 小屋书桌只在展开时读取笔记。复用状态轮询来发现新记录，合起后不留视频列表，也不上报互动。
const ROOM_PAGE = new URL('./room/index.html', import.meta.url).href
let sharePanel = null, shareSerial = 0
let shareSource = [null, null, null]
function roomRequest(event) {
  if (!roomReady || !roomWin || roomWin.isDestroyed() || !roomWin.isVisible()) return false
  if (SMOKE || CAPTURE_DIR || ROOM_DEMO || CHAT_DEMO || quitting) return false
  return event.sender === roomWin.webContents && event.senderFrame === event.sender.mainFrame &&
    event.senderFrame?.url === ROOM_PAGE
}

function resetRoomShares(watching = false) {
  sharePanel?.controller?.abort()
  sharePanel = watching ? { videos: new Map() } : null
}

function updateShareSource(latest, offline) {
  // 手机的去重键没有渠道和视频号。同一时刻、同一句话也可能分享两条不同视频。
  const next = offline ? null : [chatLatestKey, latest?.channel ?? null, latest?.bv ?? null]
  if (next === shareSource || (next && shareSource && next.every((value, i) => value === shareSource[i]))) return
  shareSource = next
  if (!sharePanel) return
  resetRoomShares(true)
  roomWin.webContents.send('room:shares-changed', { offline })
}

async function roomShares(event) {
  if (!roomRequest(event)) return { ok: false }
  resetRoomShares(true)
  const panel = sharePanel
  if (suspended || awaitingStatus || !shareSource) return { ok: false }
  const key = readBridgeKey()
  if (!key) return { ok: false }
  panel.controller = new AbortController()
  try {
    const response = await fetch(`${DSH_URL}desk-fish/chat?limit=${SHARE_LIMIT}`, {
      method: 'GET', headers: { Accept: 'application/json', 'X-Desk-Fish-Key': key },
      redirect: 'error', signal: AbortSignal.any([panel.controller.signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]),
    })
    if (!response.ok) return { ok: false }
    const json = await response.json()
    if (panel !== sharePanel || json?.ok !== true || !Array.isArray(json.exchanges)) return { ok: false }
    const items = sharedVideos(json.exchanges).map(video => {
      const id = ++shareSerial
      panel.videos.set(id, video.bv)
      return { id, ...video }
    })
    return { ok: true, items }
  } catch {
    return { ok: false }
  }
}

// 桌边菜单和书桌卡片共用固定地址。房间页只能选择本次返回的记录，不能指定视频号或网址。
async function openSharedVideo(bv) {
  const url = shareVideoUrl(bv)
  if (!url) return false
  try { await shell.openExternal(url); return true } catch { return false }
}
async function openRoomShare(event, id) {
  const panel = sharePanel
  if (!roomRequest(event) || suspended || !panel || panel.opening || !panel.videos.has(id)) return false
  panel.opening = true
  try { return await openSharedVideo(panel.videos.get(id)) } finally { panel.opening = false }
}

const INTERACT_URL = `${DSH_URL}desk-fish/interact`
/** 房间页报上来一下互动：攒着，去抖后一起报。 */
function queueInteraction(kind) {
  const next = addInteraction(interactPending, kind)
  if (next[kind] === interactPending[kind]) return // 不认识的种类
  interactPending = next
  clearTimeout(interactTimer)
  interactTimer = setTimeout(flushInteractions, INTERACT_DEBOUNCE_MS)
}
/** 把攒着的报给桥插件；失败就并回来，一分钟后再试（桥不在线时一直留着，退出前写进 widget.json）。 */
async function flushInteractions() {
  clearTimeout(interactTimer)
  interactTimer = null
  if (!hasInteractions(interactPending)) return
  if (interactSending) { interactTimer = setTimeout(flushInteractions, INTERACT_DEBOUNCE_MS); return } // 上一批还在路上：等它回来再报
  const batch = interactPending
  interactPending = {}
  interactSending = true
  let ok = false
  try {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' }
    const key = readBridgeKey()
    if (key) headers['X-Desk-Fish-Key'] = key
    const res = await fetch(INTERACT_URL, { method: 'POST', headers, body: JSON.stringify({ counts: batch, at: new Date().toISOString() }), signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    const json = await res.json().catch(() => null)
    ok = res.ok && json?.ok === true
    if (ok) console.log(`[interact] 报了 ${Object.entries(batch).map(([k, n]) => `${k}×${n}`).join(' ')}（今天第 ${json.total ?? '?'} 次，计成长 ${json.credited ?? '?'}）`)
    else console.log(`[interact] 没报出去：HTTP ${res.status}${res.status === 404 ? '（桥插件还是旧版？Windows 上重启 DSH 才会加载 /desk-fish/interact）' : ''}${json?.error ? ` ${json.error}` : ''}`)
  } catch (err) {
    console.log(`[interact] 没报出去：${describeFetchError(err)}`)
  } finally {
    interactSending = false
  }
  if (!ok) {
    interactPending = mergeInteractions(batch, interactPending)
    saveWidgetState()
    interactTimer = setTimeout(flushInteractions, INTERACT_RETRY_MS)
  } else if (hasInteractions(interactPending)) interactTimer = setTimeout(flushInteractions, INTERACT_DEBOUNCE_MS)
  else saveWidgetState()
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

// stat 会跟随软链接，用完整的设备号、文件号也能认出原稿的硬链接。
function pdfStat(file) {
  try { return fs.statSync(file, { bigint: true, throwIfNoEntry: false }) }
  catch { return null }
}

function beginPdfCheck(file) {
  // 只查 BabelDOC 的两个约定目标（docs/pdf-translate.md），不遍历桌面。
  const stem = path.basename(file, path.extname(file))
  const previous = new Map()
  for (const suffix of ['.zh.dual.pdf', '.no_watermark.zh.dual.pdf']) {
    const target = path.join(os.homedir(), 'Desktop', stem + suffix)
    previous.set(target, pdfStat(target))
  }
  return { file, source: pdfStat(file), previous, started: Date.now() }
}

function samePdf(a, b) {
  return a && b && a.dev === b.dev && a.ino === b.ino
}

function samePdfVersion(a, b) {
  return samePdf(a, b) && a.size === b.size && (a.mtimeNs ?? a.mtimeMs) === (b.mtimeNs ?? b.mtimeMs)
}

// PyMuPDF 可以写普通交叉引用表或交叉引用流。仅按 startxref 定位检查
// 索引开头和结束标志，加上文件头尾总共最多读取 2,057 字节。
function hasPdfIndex(fd, size) {
  function read(at, length) {
    const bytes = Buffer.alloc(length)
    return fs.readSync(fd, bytes, 0, length, at) === length ? bytes.toString('latin1') : ''
  }
  if (!/^%PDF-[12]\.\d[\r\n]/.test(read(0, 9))) return false
  const tailAt = Math.max(0, size - 1024)
  const tail = read(tailAt, size - tailAt)
  const footer = /[\r\n]startxref\s+(\d+)\s+%%EOF[\0\t\r\n ]*$/.exec(tail)
  if (!footer) return false
  const offset = Number(footer[1])
  const length = tailAt + footer.index - offset
  if (!Number.isSafeInteger(offset) || offset < 9 || length <= 0) return false
  const index = read(offset, Math.min(1024, length))
  const end = tail.slice(0, footer.index).trimEnd()
  if (index.startsWith('xref')) {
    return /^xref\s+\d+\s+[1-9]\d*\s+\d{10}\s+\d{5}\s+[nf]\b/.test(index) && end.endsWith('>>')
  }
  return /^\d+\s+\d+\s+obj\s*<</.test(index) && /\/Type\s*\/XRef\b/.test(index) &&
    /endstream\s+endobj$/.test(end)
}

function hasNewPdf(job, output) {
  if (!job?.source?.isFile() || typeof output !== 'string' || !/\.pdf$/i.test(output)) return false
  const target = path.resolve(output)
  if (target === path.resolve(job.file)) return false
  const info = pdfStat(target)
  if (!info?.isFile() || samePdf(job.source, info) || samePdf(pdfStat(job.file), info)) return false
  const previous = job.previous.get(target)
  if (samePdfVersion(previous, info)) return false
  // 同毫秒完成也算。仅在确知目标刚新建或改写时，兼容只记到整秒的文件系统。
  const modified = Number(info.mtimeMs)
  const coarse = job.previous.has(target) && previous !== null && modified % 1000 === 0
  const earliest = coarse ? Math.floor(job.started / 1000) * 1000 : job.started
  if (!Number.isFinite(modified) || modified < earliest) return false
  const size = Number(info.size)
  if (!Number.isSafeInteger(size) || size < 14) return false
  // 打开后和读完时都要核对，避免把途中被替换的文件当成结果。
  const fd = fs.openSync(target, 'r')
  try {
    return samePdfVersion(info, fs.fstatSync(fd, { bigint: true })) &&
      hasPdfIndex(fd, size) &&
      samePdfVersion(info, pdfStat(target))
  } finally { fs.closeSync(fd) }
}

async function translate(filePath) {
  if (typeof filePath !== 'string' || !filePath) return
  if (!/\.pdf$/i.test(filePath)) return bubble('把 PDF 交给我就好啦')
  if (!fs.existsSync(filePath)) return bubble('找不到这个文件')
  if (translating) return bubble('上一份还没写完，等等我～')

  translating = true
  const skip = skipTranslation
  clearTimeout(activityTimer)
  celebrating = null
  setActivity('translate')
  send('fish:progress', { stage: 'start', percent: 0, message: `开始翻译 ${path.basename(filePath)}` })
  let stopSignal
  let running = true
  try {
    const { translatePdf, fake } = await loadTranslator()
    let writingStage = null
    const options = { onProgress: (p) => {
      if (!running) return // 已结束的任务不能再让下一份稿子翻页
      const progress = normalizeProgress(p)
      send('fish:progress', progress) // preserve the existing IPC contract
      if (progress.stage !== writingStage) {
        writingStage = progress.stage
        send('fish:writing-phase', { stage: writingStage })
      }
    } }
    if (skip) options.skipTranslation = true
    if (!fake && !skip) {
      roomJobId = ++translationSerial
      pushRoomActivity()
      stopSignal = signalTranslation(process.env.DESK_FISH_HOME || DESK_FISH_HOME)
    }
    const check = fake ? null : beginPdfCheck(filePath)
    const result = await translatePdf(filePath, options)
    running = false
    const outputPath = result?.outputPath
    const finished = roomJobId
    roomJobId = null
    // 进度到 100% 甚至进程正常退出都不能代替译稿。跳过翻译时照旧展示
    // 离线处理的文件，但不把它说成译稿，也不触发任何窗口的递稿动作。
    const produced = hasNewPdf(check, outputPath)
    if (fake) {
      bubble('翻译模块还没接上', 5000)
      setActivity(null)
    } else if (skip) {
      bubble('已跳过翻译', 4000)
      setActivity(null)
    } else if (!produced) {
      bubble('没有找到译稿，请检查输出文件', 5000)
      setActivity(null)
    } else {
      setActivity('happy', finished)
      send('fish:translate-done')
      // 两个页面收到递稿后会自行切换姿势，下一次仍要同步主进程的实际状态（含调试锁定）。
      sentState.delete(win)
      sentState.delete(roomWin)
      bubble('翻好了', HANDOFF_MS)
      activityTimer = setTimeout(() => {
        if (fish.activity === 'happy') setActivity('idle')
      }, HANDOFF_MS)
    }
    if (produced) {
      try { shell.showItemInFolder(outputPath) } catch { bubble('暂时打不开输出文件夹') }
    }
  } catch (err) {
    roomJobId = null
    console.error('[widget] 翻译失败：', err)
    setActivity(null)
    const cancelled = err?.name === 'AbortError' || err?.message === '已取消'
    bubble(cancelled ? '已取消翻译' : `翻译失败：${err?.message || err}`, 8000)
  } finally {
    running = false
    stopSignal?.()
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

/**
 * 读 ~/.desk-fish/widget.json：{ x, y, room, growth }。x/y 是挂件窗口的位置，room 是房间窗口的大小位置，
 * growth 是庆祝过的等级和称号（{ level, titles: [id] }）。
 * 旧版本还写过 mode 字段（另外两种挂件模式已删掉），现在只有紧凑模式：读到什么值都当紧凑，下次保存时不再写它。
 */
function initialPosition() {
  try {
    const saved = JSON.parse(fs.readFileSync(POSITION_FILE, 'utf8'))
    if (!SMOKE && !CAPTURE_DIR) useDesk = saved?.appearance !== 'classic'
    growthSeen = normalizeGrowthRecord(saved?.growth)
    soundEnabled = saved?.sound?.enabled !== false // 没写过就是开
    interactPending = normalizeInteractions(saved?.interact)
    const r = saved?.room
    if (['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r?.[k])) && r.width >= 320 && r.height >= 240) roomBounds = { x: r.x, y: r.y, width: r.width, height: r.height }
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y) && onSomeDisplay(saved.x, saved.y)) return { x: saved.x, y: saved.y }
  } catch {
    // 没存过或文件坏了：放右下角
  }
  const a = screen.getPrimaryDisplay().workArea
  return { x: a.x + a.width - floatingSize().width - 24, y: a.y + a.height - floatingSize().height - 24 }
}

/** 把挂件位置、房间大小位置、庆祝过的成长、音效开关、没报出去的互动一起写进 widget.json（演示、截图、smoke 不写）。 */
function saveWidgetState() {
  if (SMOKE || CAPTURE_DIR || CHAT_DEMO || ROOM_DEMO) return
  try {
    fs.mkdirSync(DESK_FISH_HOME, { recursive: true })
    const saved = { x: floating.x, y: floating.y }
    if (!useDesk) saved.appearance = 'classic'
    if (roomBounds) saved.room = { x: roomBounds.x, y: roomBounds.y, width: roomBounds.width, height: roomBounds.height }
    if (growthSeen) saved.growth = { level: growthSeen.level, titles: [...growthSeen.titles] }
    saved.sound = { enabled: soundEnabled }
    if (hasInteractions(interactPending)) saved.interact = normalizeInteractions(interactPending)
    fs.writeFileSync(POSITION_FILE, `${JSON.stringify(saved)}\n`)
  } catch (err) {
    console.warn(`[widget] 写不进 widget.json：${err.message}`)
  }
}

function savePositionSoon() {
  if (SMOKE || CAPTURE_DIR || CHAT_DEMO || ROOM_DEMO) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return
    const [x, y] = win.getPosition()
    floating = { x, y }
    if (roomWin && !roomWin.isDestroyed()) roomBounds = roomWin.getBounds()
    saveWidgetState()
  }, 500)
}

function toggleWindow() {
  if (!win) return
  if (win.isVisible()) win.hide()
  else { win.showInactive(); widgetHiddenForRoom = false } // 房间开着时自己叫回挂件：关房间就不再多显示一次
  refreshTray()
}

// 房间窗口开着时挂件藏起来（她在房间里，桌上就不用再站一个），房间关了（藏起来）再放回来。
// 用户自己点「隐藏啾啾」藏掉的不算，关房间也不会把它叫出来。--smoke / --capture 是自动跑的，不动挂件。
let widgetHiddenForRoom = false
function onRoomShown() {
  if (!SMOKE && !CAPTURE_DIR && win && !win.isDestroyed() && typeof win.isVisible === 'function' && win.isVisible()) {
    win.hide()
    widgetHiddenForRoom = true
  }
  pushRoomActivity()
  refreshTray()
}
function onRoomHidden() {
  resetRoomShares()
  pushRoomActivity()
  if (widgetHiddenForRoom && win && !win.isDestroyed() && typeof win.isVisible === 'function' && !win.isVisible()) win.showInactive()
  widgetHiddenForRoom = false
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
  win.on('show', () => { deskHidden = false; pushDesk(); refreshTray() })
  win.on('hide', () => { deskHidden = true; pushDesk(); refreshTray() })
  win.on('moved', savePositionSoon)
  win.loadFile(path.join(HERE, 'index.html'))
  console.log(`[widget] 窗口 ${bounds.width}x${bounds.height} @ ${bounds.x},${bounds.y}`)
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
  roomWin.on('closed', () => { roomWin = null; roomReady = false; onRoomHidden() })
  roomWin.on('resize', savePositionSoon)
  roomWin.on('moved', savePositionSoon)
  roomWin.on('show', onRoomShown)
  roomWin.on('hide', onRoomHidden)
  roomWin.once('ready-to-show', () => { if (show) roomWin.show() })
  roomWin.loadFile(path.join(HERE, 'room', 'index.html'), demo ? { query: { demo: '1' } } : undefined)
  console.log(`[room] 房间窗口 ${bounds.width}x${bounds.height} @ ${bounds.x},${bounds.y}${demo ? '（演示）' : ''}`)
  return roomWin
}

/**
 * 房间页要的配置：场景文件 assets/room2/scene2.json（校验过；页面自己 fetch 不到时的后路）+ 各 sprite 目录里有哪些图（名字 → 相对 apps/widget 的路径，
 * 页面预加载就不用逐个目录试）。场景文件坏了 scene 为 null，错误写进日志和返回值。
 */
function sceneConfig() {
  const listing = {}
  for (const dir of SCENE_SPRITE_DIRS) {
    try { listing[dir] = fs.readdirSync(path.join(HERE, dir)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)) } catch { listing[dir] = [] }
  }
  const sprites = {}
  for (const dir of SCENE_SPRITE_DIRS) for (const name of listing[dir]) if (!(name in sprites)) sprites[name] = `${dir}/${name}.png`
  try {
    return { scene: parseScene(JSON.parse(fs.readFileSync(path.join(HERE, SCENE_FILE), 'utf8'))), sprites, packaged: Boolean(app.isPackaged), has3d, error: null }
  } catch (err) {
    const error = `读 ${SCENE_FILE} 失败：${err?.message || err}`
    console.warn(`[room] ${error}`)
    return { scene: null, sprites, packaged: Boolean(app.isPackaged), has3d, error }
  }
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

function menuLines(video) {
  const { state } = currentView()
  const lines = [{ label: statusText(), enabled: false }]
  if (video) lines.push({ label: '在 B 站打开这条分享', click: async () => {
    if (desk.video() !== video) return
    if (!await openSharedVideo(video.bv)) bubble('暂时打不开这条分享')
  } })
  if (deskFailed && useDesk) lines.push({ label: '三维加载失败，已用原画', enabled: false })
  if (state === 'sleep' && fish.night?.nextWakeText) lines.push({ label: `下次醒来：${fish.night.nextWakeText}`, enabled: false })
  if (fish.live) lines.push({ label: `现在：${fish.live.detail ?? LIVE_LABELS[fish.live.phase] ?? fish.live.phase}`, enabled: false })
  for (const label of [lifeText(), growthText()]) if (label) lines.push({ label, enabled: false })
  return lines
}

function buildMenu(lines = menuLines(desk.video())) {
  return Menu.buildFromTemplate([
    ...lines,
    { type: 'separator' },
    { label: win?.isVisible() ? '隐藏啾啾' : '显示啾啾', click: toggleWindow },
    { label: '跟她说话…', click: openChat },
    { label: '打开房间', click: () => openRoom() },
    { label: '桌面形象', submenu: [has3d ? '三维啾啾' : '三维啾啾（这个版本没有）', '经典原画'].map((label, index) => ({
      label, type: 'radio', checked: (has3d && useDesk) === (index === 0), enabled: has3d,
      click: () => {
        useDesk = index === 0
        deskFailed = false
        saveWidgetState()
        pushDesk(undefined, true)
        refreshTray()
      },
    })) },
    { label: '房间音效', type: 'checkbox', checked: soundEnabled, click: (item) => setRoomSound(item.checked) },
    { type: 'separator' },
    { label: '打开 DSH', click: openDsh },
    { label: '翻译 PDF…', click: pickPdf },
    { label: '立即刷新状态', click: () => poll() },
    { type: 'separator' },
    {
      label: '调试',
      submenu: [
        { label: '恢复自动（跟随 DSH）', type: 'radio', checked: fish.debugState === null, click: () => { setDebugState(null); setRoomGo(null) } },
        ...STATES.map((s) => ({
          label: `切到 ${s}（${LABELS[s]}）`,
          type: 'radio',
          checked: fish.debugState === s,
          click: () => setDebugState(s),
        })),
        { type: 'separator' },
        { label: '房间：她自己定去哪', type: 'radio', checked: roomGo === null, click: () => setRoomGo(null) },
        ...ROOM_GO.map(([target, label]) => ({
          label: `房间：${label}`,
          type: 'radio',
          checked: roomGo === target,
          click: () => setRoomGo(target),
        })),
        { type: 'separator' },
        { label: '发一句测试气泡', click: () => bubble('咕噜咕噜～我是啾啾，这是一句测试气泡！') },
        {
          label: '离线翻译（skipTranslation）',
          type: 'checkbox',
          checked: skipTranslation,
          click: (item) => {
            skipTranslation = item.checked
            refreshTray()
          },
        },
        { label: '打开开发者工具', click: () => win?.webContents.openDevTools({ mode: 'detach' }) },
      ],
    },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() },
  ])
}

let trayKey
function refreshTray() {
  if (quitting || !tray || tray.isDestroyed() || win?.isDestroyed()) return
  const video = desk.video()
  const lines = menuLines(video)
  // 两条分享的显示文字一样，点击时绑定的记录却不同。把本次分享序号也纳入比较。
  const key = JSON.stringify([lines.map(line => line.label), video?.id, win?.isVisible(),
    useDesk, soundEnabled, fish.debugState, roomGo, skipTranslation])
  if (key === trayKey) return
  tray.setToolTip(lines[0].label)
  tray.setContextMenu(buildMenu(lines))
  trayKey = key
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
  sentState.delete(win)
  if (!first) pushDesk(undefined, true)
  pushState()
  startPolling()
  if (first && CHAT_DEMO && !SMOKE && !CAPTURE_DIR) {
    setDebugState('idle')
    setTimeout(() => {
      chatIncoming({ demo: true })
      setTimeout(() => chatReply({ at: new Date().toISOString(), channel: '挂件', bv: null, owner: '演示留言', fish: '收到啦！我就在桌上陪你，今天也一起慢慢来吧。' }), 3000)
    }, 1200)
  }
  if (first && TRANSLATE_ARG && !SMOKE && !CAPTURE_DIR) translate(path.resolve(TRANSLATE_ARG))
})
ipcMain.on('fish:desk-ready', (event, ok) => {
  if (event.sender !== win?.webContents) return
  deskFailed = ok !== true
  if (deskFailed) pushDesk()
  console.log(deskFailed ? '[桌边] 加载失败，已保留原画' : '[桌边] 三维首帧就绪')
  refreshTray()
})
ipcMain.handle('fish:say', (_event, text) => say(text))
ipcMain.on('fish:open-dsh', openDsh)
ipcMain.on('fish:open-room', () => openRoom())
ipcMain.handle('fish:scene-config', () => sceneConfig())
ipcMain.handle('room:shares', roomShares)
ipcMain.handle('room:open-share', openRoomShare)
ipcMain.on('room:close-shares', event => { if (roomRequest(event)) resetRoomShares() })
ipcMain.on('room:interact', (_event, kind) => queueInteraction(String(kind ?? '')))
let roomReadyInfo = null
const roomReadyWaiters = []
ipcMain.on('room:ready', (_event, info) => {
  resetRoomShares()
  roomReady = true
  sentState.delete(roomWin)
  roomReadyInfo = info ?? {}
  console.log(`[room] 房间页就绪：scene=${info?.hasScene ? `有（${info?.scene ?? 'v2'}）` : '没读到场景文件'}，sprite=${info?.hasSprites ? '有' : '无'}`)
  pushState(undefined, null, true) // 让新开的房间窗口拿到当前状态
  pushRoomSound()
  pushChatLatest(fish.chatLatest ?? null, true)
  pushGrowth()
  pushLife()
  if (roomGo) pushRoomGo() // 新开 / 重新加载的房间页本来就是「她自己定」，指定了去处才补推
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
  if (!win || !dragOrigin) return
  const c = screen.getCursorScreenPoint()
  win.setBounds({ x: dragOrigin.x + c.x - dragOrigin.cursor.x, y: dragOrigin.y + c.y - dragOrigin.cursor.y, ...floatingSize() })
})
ipcMain.on('fish:drag-end', () => {
  dragOrigin = null
  savePositionSoon()
})

// ───────────────────────── 截图（--capture=<目录>） ─────────────────────────
// 不靠系统截屏权限：用 capturePage 把每个状态的真实渲染结果存成 PNG（垫浅色底方便看），存完退出。
// 先截挂件（紧凑模式）的各状态和说话，再打开房间窗口截 room-* 七张。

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
    { name: 'chat-reply', state: 'idle', reply: true },
    { name: 'chat-input', state: 'idle', input: true },
  ]
  for (const shot of shots) {
    fish.debugState = null
    fish.activity = null
    fish.polled = { state: shot.state, badge: Boolean(shot.badge), bubble: null }
    if (shot.state === 'wait') fish.debugState = 'wait'
    pushState()
    if (shot.reply) chatReply({ fish: '收到啦！我就在桌上陪你，今天也一起慢慢来吧。' })
    if (shot.input) send('fish:open-chat')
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
  await captureRoom(dir)
}

/**
 * 独立房间场景的截图：坐床沿待机、坐桌前、睡被窝、趴床看手机、回复气泡、走到一半、坐地毯看书；
 * 再推两份造出来的 life（sampleLife）：早上刚起床坐床沿、晴天窗外亮（room-morning），白天多云在窗边发呆、没有雨（room-rain-off）。
 * 最后推一份假的成长（sampleGrowth）并把状态条亮出来（room-growth）。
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
  { name: 'room-rain-off', state: 'idle', roam: 'window', life: { phase: 'day', kind: 'idle', weather: 'cloudy', sinceAgoMs: IDLE_ROTATE_MS + 60_000 } }, // 发呆时她自己逛，截图指定站窗边
  { name: 'room-growth', state: 'idle', growth: true, life: { phase: 'morning', kind: 'idle', weather: 'clear', wakeAgoMs: 60_000 } },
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
    if (shot.growth) { growth = sampleGrowth(Date.now()); pushGrowth(); await page.executeJavaScript('window.roomDemo.growthBar(true)') }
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
    if (shot.growth) await page.executeJavaScript('window.roomDemo.growthBar(false)')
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
  const firstFrame = new Promise(resolve => ipcMain.once('fish:desk-ready', (_event, ok) => resolve(ok)))
  const timer = setTimeout(() => {
    console.log('smoke timeout')
    app.exit(1)
  }, SMOKE_TIMEOUT_MS)
  ipcMain.once('fish:ready', async (_event, info) => {
    if (!info?.hasFish) {
      clearTimeout(timer)
      console.log('smoke fail: 渲染层没画出鱼（sprite 没加载出来）')
      app.exit(1)
      return
    }
    // 房间窗口也要能加载：藏着开一个，等它报 room:ready 且读到了场景文件（assets/room2/scene2.json）
    openRoom({ show: false })
    let room
    try { room = await whenRoomReady() } catch (err) { clearTimeout(timer); console.log(`smoke fail: ${err.message}`); app.exit(1); return }
    if (!room?.hasScene || (room.scene != null && room.scene !== 'v2')) {
      clearTimeout(timer)
      console.log(room?.hasScene ? `smoke fail: 房间页默认用了 ${room.scene}，应该是 v2（scene2.json）` : `smoke fail: 房间页没读到场景文件 ${SCENE_FILE}`)
      app.exit(1)
      return
    }
    if (has3d && info.expectsDesk && !(await firstFrame)) {
      clearTimeout(timer)
      console.log('smoke fail: 三维画面未就绪')
      app.exit(1)
      return
    }
    const { fake } = await loadTranslator()
    clearTimeout(timer)
    console.log(`smoke: 托盘=${tray ? '有' : '无'}，房间=有（${SCENE_FILE} 已读），翻译模块=${fake ? '假实现（packages/pdf-translate 还没接上）' : '已接上'}`)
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
  app.on('before-quit', () => { quitting = true; if (hasInteractions(interactPending)) saveWidgetState() }) // 退出时房间窗口才真的关；没报出去的互动留到下次
  app.whenReady().then(() => {
    app.dock?.hide()
    createWindow()
    createTray()
    if (ROOM_DEMO) { fish.debugState = 'idle'; openRoom({ demo: true }) }
    powerMonitor.on('suspend', suspendPolling)
    powerMonitor.on('resume', resumePolling)
  })
}
