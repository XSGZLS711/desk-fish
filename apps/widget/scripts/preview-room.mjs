// 本地试演独立进程。直接加载同一张房间页，不装挂件的预加载脚本，不读桥或用户的设置。
import { app, BrowserWindow } from 'electron'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const smoke = process.argv.includes('--smoke')
const option = name => process.argv.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3)
const query = { v: '3d' }
if (['wide', 'side', 'close'].includes(option('shot'))) query.shot = option('shot')
if (Number.isFinite(Number(option('at'))) && Number(option('at')) >= 0) query.at = option('at')

app.setName('啾啾的立体小屋')
app.setPath('userData', join(tmpdir(), 'desk-fish-room-preview'))
let room
app.on('window-all-closed', () => app.quit())

app.whenReady().then(async () => {
  room = new BrowserWindow({
    title: '啾啾的立体小屋', width: 1120, height: 760, minWidth: 320, minHeight: 240,
    show: false, backgroundColor: '#172746',
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
      partition: 'offline-room-preview', backgroundThrottling: !smoke,
    },
  })
  const page = room.webContents
  page.session.webRequest.onBeforeRequest((request, next) => next({ cancel: !/^(file|blob|data):/.test(request.url) }))
  page.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  page.setWindowOpenHandler(() => ({ action: 'deny' }))
  page.on('will-navigate', event => event.preventDefault())
  if (!smoke) room.once('ready-to-show', () => room.show())
  await room.loadFile(fileURLToPath(new URL('../room/index.html', import.meta.url)), { query })
  if (!smoke) return
  const ready = await page.executeJavaScript(`new Promise(resolve => {
    function check() {
      const mode = document.body.dataset.room3d
      if (mode === 'ready') resolve(Boolean(document.querySelector('#room3d-view canvas')?.width))
      else if (mode === 'failed') resolve(false)
      else setTimeout(check, 80)
    }
    check()
    setTimeout(() => resolve(false), 20000)
  })`)
  if (!ready) throw new Error('立体小屋首帧未完成')
  console.log('立体小屋首帧通过')
  app.exit(0)
}).catch(error => {
  console.error('[立体小屋]', error.message)
  app.exit(1)
})
