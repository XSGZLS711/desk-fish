// 只暴露这个小窗需要的动作，状态详情和连接用的钥匙都留在主进程。
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('deskPet', {
  ready: () => ipcRenderer.send('pet:ready'),
  playing: (fps) => ipcRenderer.send('pet:playing', Number(fps)),
  failed: () => ipcRenderer.send('pet:failed'),
  hit: (inside) => ipcRenderer.send('pet:hit', Boolean(inside)),
  drag: (phase) => ipcRenderer.send('pet:drag', phase),
  menu: onCushion => ipcRenderer.send('pet:menu', Boolean(onCushion)),
  onChange: (handler) => ipcRenderer.on('pet:change', (_event, message) => handler(message)),
})
