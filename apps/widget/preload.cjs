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
  /** 主进程推状态：{ state, badge } */
  onState: (cb) => on('fish:state', cb),
  /** 翻译进度：{ stage, percent, message }；null 表示结束 */
  onProgress: (cb) => on('fish:progress', cb),
  /** 写字阶段，仅传 stage，不把翻译数字或消息传入角色动画 */
  onWritingPhase: (cb) => on('fish:writing-phase', cb),
  /** 翻译成功：站起并递出文件 */
  onTranslateDone: (cb) => on('fish:translate-done', cb),
  /** 气泡：{ text, ms } */
  onBubble: (cb) => on('fish:bubble', cb),
  onMode: (cb) => on('fish:mode', cb),
  onChatIncoming: (cb) => on('fish:chat-incoming', cb),
  onChatReply: (cb) => on('fish:chat-reply', cb),
  /** 她的生活（桥插件 /desk-fish/life，主进程每 60 秒推一次）：{ at, clock, activity, weather } 或 null（拿不到） */
  onLife: (cb) => on('fish:life', cb),
  onOpenChat: (cb) => on('fish:open-chat', cb),
  say: (text) => ipcRenderer.invoke('fish:say', text),
  /** 壁纸模式：读 assets/room/anchors.json 和各 sprite 目录里有哪些图 → { config, sprites } */
  wallpaperConfig: () => ipcRenderer.invoke('fish:wallpaper-config'),
  /** 壁纸模式的点击穿透：指针在人物/手机热区/输入框上时传 false，离开传 true */
  setIgnoreMouse: (ignore) => ipcRenderer.send('fish:set-ignore-mouse', Boolean(ignore)),
  onScreen: (cb) => on('fish:screen', cb),
  openDsh: () => ipcRenderer.send('fish:open-dsh'),
  /** 点她：打开独立的房间窗口（room/index.html） */
  openRoom: () => ipcRenderer.send('fish:open-room'),
  /** 房间页：fetch 不到场景文件时让主进程读（version 'v1' 是旧版 assets/room/scene.json，其它是 v2 的 assets/room2/scene2.json）→ { scene, sprites } 或 { scene: null, error } */
  sceneConfig: (version) => ipcRenderer.invoke('fish:scene-config', version),
  /** 房间页的 smoke 握手：{ hasScene, hasSprites } */
  roomReady: (info) => ipcRenderer.send('room:ready', info ?? {}),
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
