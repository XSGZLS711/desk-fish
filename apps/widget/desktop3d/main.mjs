// 独立试用窗口。不接管旧挂件，不改动桌面位置、聊天记录或开机启动设置。
import { app, BrowserWindow, ipcMain, Menu, screen, shell } from 'electron'
import { readFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { watchPointer } from '../lib/pointer.mjs'
import { translatingNow } from '../lib/translation-signal.mjs'
import { isDemo, isSmall, previewArg, previews, smallActions } from './routine.mjs'
import { follower, playbackCommand, statusInterval } from './follow.mjs'
import { statusLive } from '../lib/state.mjs'

const smoke = process.argv.includes('--smoke')
const here = fileURLToPath(new URL('.', import.meta.url))
const deskHome = process.env.DESK_FISH_HOME || join(homedir(), '.desk-fish')
const statusURL = 'http://127.0.0.1:57544/desk-fish/status'
let mode = previewArg(process.argv) ?? 'auto'
const follow = follower()
let current = follow({ mode, translating: translationActive() }), localTimer
const scales = { 小: 244, 中: 310, 大: 394 }
let win, paused = false, polling, drag, draggingTimer, startup
let scale = '中', pass = false
// 和正式挂件一样，她会看鼠标，能摸头，能拎起来。
const pointer = watchPointer({
  cursor: () => screen.getCursorScreenPoint(), box: () => win.getBounds(),
  tell: at => { if (win && !win.isDestroyed()) win.webContents.send('pet:pointer', at) },
})
app.setName('啾啾桌边预览')
app.setPath('userData', smoke ? join(tmpdir(), 'jiujiu-check-' + process.pid) : join(app.getPath('appData'), 'desk-fish-3d-preview'))
app.dock?.hide()
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    win?.showInactive()
    const next = previewArg(argv)
    if (next) { mode = next; refresh(true) }
    else send({ look: true })
  })
  app.whenReady().then(openPet).catch(failed)
}

function send(data) {
  if (win && !win.isDestroyed()) win.webContents.send('pet:change', data)
}
function failed(err) {
  console.error('[啾啾] 无法启动预览', err?.message ?? '')
  app.exit(1)
}
function limit(rect, area) {
  return {
    x: Math.round(Math.max(area.x, Math.min(area.x + area.width - rect.width, rect.x))),
    y: Math.round(Math.max(area.y, Math.min(area.y + area.height - rect.height, rect.y))),
    width: rect.width, height: rect.height,
  }
}
function dimensions(key) {
  return { width: Math.round(scales[key] * .83), height: scales[key] }
}
function resize(key) {
  const box = win.getBounds(), area = screen.getDisplayMatching(box).workArea
  const size = dimensions(key)
  scale = key
  win.setBounds(limit({ ...size, x: box.x + (box.width - size.width) / 2, y: box.y + box.height - size.height }, area))
}
function dragToCursor() {
  if (!drag || !win) return
  const p = screen.getCursorScreenPoint(), now = performance.now(), seconds = (now - drag.at) / 1000
  const dx = p.x - drag.cursor.x, dy = p.y - drag.cursor.y
  if (!drag.moved && Math.hypot(dx, dy) < 4) return
  if (!drag.moved) send({ grab: true })
  drag.moved = true
  // 拖得快慢决定她吊着晃多大。
  if (seconds > .004) {
    win.webContents.send('pet:carry', (p.x - drag.last.x) / seconds, (p.y - drag.last.y) / seconds)
    Object.assign(drag, { last: p, at: now })
  }
  const r = limit({ ...drag.box, x: drag.box.x + dx, y: drag.box.y + dy }, screen.getDisplayNearestPoint(p).workArea)
  win.setPosition(r.x, r.y, false)
}
function finishDrag(tap) {
  if (!drag) return
  clearInterval(draggingTimer)
  if (drag.moved) send({ drop: true })
  else if (tap) send({ look: true })
  drag = null
}

// 第一行显示实际活动，互动选项跟随眼前的姿势。伸懒腰期间可能已经收到看视频的信号。
function showMenu(_event, onCushion) {
  finishDrag(false)
  const video = current.share?.until > Date.now() && current.share
  const choice = key => ({
    label: previews[key], type: 'radio', checked: key === mode, click: () => { mode = key; refresh(true) },
  })
  Menu.buildFromTemplate([
    { label: current.status, enabled: false },
    ...(video ? [{ label: '在 B 站打开这条分享', click: () => {
      if (video !== current.share || Date.now() >= video.until) return
      shell.openExternal('https://www.bilibili.com/video/' + video.bv + '/')
        .catch(() => console.error('[啾啾] 无法打开视频'))
    } }] : []),
    { type: 'separator' },
    ...Object.keys(previews).filter(key => !isSmall(key)).map(choice),
    { label: '单看一个待机小动作', submenu: smallActions.map(choice) },
    { type: 'separator' },
    { label: onCushion ? '轻轻摸一下' : '看看我', enabled: !paused, click: () => send({ look: true }) },
    { label: paused ? '继续动作' : '暂停动作', click: () => {
      paused = !paused
      refresh()
      send({ paused })
    } },
    { label: '大小', submenu: Object.keys(scales).map(k => ({
      label: k, type: 'radio', checked: k === scale, click: () => resize(k),
    })) },
    { type: 'separator' },
    { label: '退出啾啾预览', click: () => app.quit() },
  ]).popup({ window: win })
}

function translationActive() {
  return !smoke && mode === 'auto' && translatingNow(deskHome)
}
function refresh(manual = false, json) {
  const next = follow({ mode, translating: translationActive(), paused, manual, json })
  if (current.status !== next.status) console.log('[啾啾]', next.status)
  if (manual || current.activity !== next.activity || current.chat !== next.chat ||
      current.share !== next.share || current.cancelShare !== next.cancelShare || current.interrupt !== next.interrupt) {
    send(playbackCommand(next, manual))
  }
  current = next
}

// 只读取老挂件同一个本地状态接口。没有新鲜活动时，继续预览动作，菜单明确标示。
async function snapshot() {
  if (isDemo(mode)) return null
  try {
    const key = readFileSync(join(deskHome, 'bridge.key'), 'utf8').trim()
    if (key) {
      const res = await fetch(statusURL, {
        headers: { 'X-Desk-Fish-Key': key }, redirect: 'error', signal: AbortSignal.timeout(3500),
      })
      if (res.ok) return await res.json()
    }
  } catch { /* 离线、未配置或者旧桥接程序，保留本地动作。 */ }
  return null
}
async function readStatus() {
  const json = await snapshot()
  if (!win || win.isDestroyed()) return
  refresh(false, json)
  polling = setTimeout(readStatus, statusInterval(statusLive(json)))
}

function openPet() {
  const area = screen.getPrimaryDisplay().workArea, size = dimensions(scale)
  const x = area.x + area.width - size.width - 24
  const y = area.y + area.height - size.height - 6
  win = new BrowserWindow({
    ...limit({ ...size, x, y }, area),
    title: '啾啾 · 桌边预览', show: false, frame: false, transparent: true, hasShadow: false,
    acceptFirstMouse: true, resizable: false, maximizable: false, minimizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: join(here, 'preload.cjs'), spellcheck: false, backgroundThrottling: !smoke,
    },
  })
  win.setAlwaysOnTop(true, 'floating')
  if (!smoke) win.setVisibleOnAllWorkspaces(true)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.on('render-process-gone', failed)
  win.webContents.on('console-message', (_event, level, message) => {
    if (level >= 2) console.error('[画面]', message.slice(0, 260))
  })
  win.webContents.on('before-input-event', (_event, key) => {
    if (key.type === 'keyDown' && key.key === 'Escape') app.quit()
  })
  win.on('closed', () => { win = null; app.quit() })
  win.on('blur', () => finishDrag(false))
  screen.on('display-removed', () => resize(scale))
  screen.on('display-metrics-changed', () => resize(scale))
  ipcMain.on('pet:hit', (_event, inside) => {
    if (drag || pass === !inside) return
    pass = !inside
    win.setIgnoreMouseEvents(pass, { forward: true })
  })
  ipcMain.on('pet:drag', (_event, phase) => {
    if (phase === 'begin' && !drag) {
      const cursor = screen.getCursorScreenPoint()
      drag = { box: win.getBounds(), cursor, last: cursor, at: performance.now(), moved: false }
      draggingTimer = setInterval(dragToCursor, 16)
    } else if (phase === 'end') {
      dragToCursor()
      finishDrag(true)
    }
  })
  ipcMain.on('pet:menu', showMenu)
  ipcMain.once('pet:failed', failed)
  ipcMain.once('pet:playing', (_event, fps) => {
    console.log('[啾啾] 前 60 帧绘制速度', fps, '帧/秒', '窗口可见', win.isVisible())
  })
  ipcMain.on('pet:ready', () => {
    clearTimeout(startup)
    if (smoke) { console.log('桌边预览首帧通过'); app.quit(); return }
    send({ ...playbackCommand(current), paused })
    win.showInactive()
    pointer.start()
    console.log('[啾啾] 已显示', win.isVisible(), win.getBounds(), app.getGPUFeatureStatus().webgl)
    if (localTimer) return
    localTimer = setInterval(refresh, 1000)
    readStatus()
  })
  startup = setTimeout(failed, 30000)
  return win.loadFile(join(here, 'index.html'), { query: { activity: playbackCommand(current).activity } })
}
app.on('before-quit', () => {
  clearInterval(localTimer)
  clearTimeout(polling)
  clearTimeout(startup)
  finishDrag(false)
  pointer.stop()
})
