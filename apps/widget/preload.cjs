/**
 * 渲染层和主进程之间唯一的桥：window.fish。挂件窗口（index.html）和房间窗口（room/index.html）用同一份。
 * contextIsolation 开着、nodeIntegration 关着，渲染层只能调这里暴露的几个方法。
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron')

function on(channel, cb) {
  const handler = (_event, payload) => cb(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('fish', {
  onDesk: (cb) => on('fish:desk', cb),
  onRoomActivity: (cb) => on('room:activity', cb),
  deskReady: (ok) => ipcRenderer.send('fish:desk-ready', ok === true),
  /** 主进程推状态：{ state, badge, ask? }，ask 是她在等你的那件事，见 lib/ask.mjs */
  onState: (cb) => on('fish:state', cb),
  /** 翻译进度：{ stage, percent, message }；null 表示结束 */
  onProgress: (cb) => on('fish:progress', cb),
  /** 翻译成功：房间页切到开心 */
  onTranslateDone: (cb) => on('fish:translate-done', cb),
  /** 气泡：{ text, ms } */
  onBubble: (cb) => on('fish:bubble', cb),
  onChatIncoming: (cb) => on('fish:chat-incoming', cb),
  onChatReply: (cb) => on('fish:chat-reply', cb),
  /** 她的生活（桥插件 /desk-fish/life，主进程每 60 秒推一次）：{ at, clock, activity, weather } 或 null（拿不到） */
  onLife: (cb) => on('fish:life', cb),
  /** 菜地只发单次操作，另收主进程确认过的快照。屋里睡着或正忙时先别报喜。 */
  onGarden: (cb) => on('room:garden', cb),
  gardenAction: (action) => ipcRenderer.invoke('room:garden-action', action),
  gardenQuiet: (quiet) => ipcRenderer.send('room:garden-quiet', quiet),
  /** 养成（桥插件 /desk-fish/growth，主进程每 5 分钟推一次）：normalizeGrowth 之后的，或 null（拿不到）；刚庆祝过时带 celebrate: { text } */
  onGrowth: (cb) => on('fish:growth', cb),
  /** 书桌回看只读已有记录。只在用户点选时允许把本次记录序号交给主进程。 */
  roomShares: () => ipcRenderer.invoke('room:shares'),
  onSharesChanged: (cb) => on('room:shares-changed', cb),
  closeShares: () => ipcRenderer.send('room:close-shares'),
  openShare: (id) => document.visibilityState === 'visible' && navigator.userActivation.isActive
    ? ipcRenderer.invoke('room:open-share', id) : Promise.resolve(false),
  /** 托盘「房间音效」开关：{ enabled } */
  onRoomSound: (cb) => on('fish:room-sound', cb),
  /** 房间页：和她互动了一下（poke / lamp / laptop），主进程去抖后上报桥插件 */
  interact: (kind) => ipcRenderer.send('room:interact', String(kind)),
  /** 鼠标在窗口里的位置 { x, y }，窗口外面也算。离得太远、看不到时是 null */
  onPointer: (cb) => on('fish:pointer', cb),
  onOpenChat: (cb) => on('fish:open-chat', cb),
  say: (text) => ipcRenderer.invoke('fish:say', text),
  openDsh: () => ipcRenderer.send('fish:open-dsh'),
  /** 点了她等你的那件事的第几个按钮，见 lib/ask.mjs */
  answer: (id, button) => ipcRenderer.send('fish:answer', id, button),
  /** 点她：打开独立的房间窗口（room/index.html） */
  openRoom: () => ipcRenderer.send('fish:open-room'),
  /** 房间页的配置：{ packaged, has3d }，去哪里找模型、这个版本有没有带模型 */
  roomConfig: () => ipcRenderer.invoke('fish:room-config'),
  /** 房间页准备好收消息了（smoke 也等它） */
  roomReady: () => ipcRenderer.send('room:ready'),
  dropPdf: (filePath) => ipcRenderer.send('fish:drop-pdf', String(filePath)),
  /** 调试用：强制切状态；传 null 恢复自动 */
  setState: (state) => ipcRenderer.send('fish:set-state', state ?? null),
  pathForFile: (file) => webUtils.getPathForFile(file),
  // 以下是 PLAN 之外补的：smoke 握手、右键菜单、手动拖窗口（拖动区域收不到点击，所以鱼身上自己实现拖动）
  ready: (info) => ipcRenderer.send('fish:ready', info ?? {}),
  showMenu: () => ipcRenderer.send('fish:menu'),
  dragStart: () => ipcRenderer.send('fish:drag-start'),
  dragMove: () => ipcRenderer.send('fish:drag-move'),
  dragEnd: () => ipcRenderer.send('fish:drag-end'),
})
