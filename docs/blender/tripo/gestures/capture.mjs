// 独立的隐藏窗口只读取项目里的模型和绘制代码。用户配置、会话和中间帧留在临时目录。
import { app, BrowserWindow } from 'electron'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const destination = process.argv[2]
if (!destination?.endsWith('.json')) throw new Error('请指定临时目录里的 .json 文件')
app.setPath('userData', mkdtempSync(join(dirname(resolve(destination)), 'electron-')))
app.dock?.hide()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] },
    (_, done) => done({ cancel: true }))
  win.webContents.on('console-message', (_, level, message) => { if (level > 1) console.error(message) })
  await win.loadFile(fileURLToPath(new URL('capture.html', import.meta.url)))
  const result = await win.webContents.executeJavaScript('window.samples')
  if (!result?.samples?.length) throw new Error('未采集到姿势')
  writeFileSync(destination, JSON.stringify(result))
  console.log('已采集', result.samples.length, '个姿势，含缩略图与骨骼方向', destination)
  app.exit(0)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
