// 用无头 Chrome 打开房间页，执行一段 JS，然后录屏（CDP screencast）若干秒，帧存成 jpg + 时间戳
// node tools/clips/keyframes/record-room.mjs <url> <seconds> <outDir> [js-before]
// 每次用新的临时配置目录（固定目录会缓存旧的 room.js / 场景，录到旧画面）
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const [url, secs, outDir, js = ''] = process.argv.slice(2)
const port = 9444
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${fs.mkdtempSync('/tmp/desk-fish-rec-')}`, '--window-size=960,640',
  '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', url,
], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let targets = []
for (let i = 0; i < 60; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.some((t) => t.type === 'page' && t.url.includes('room'))) break } catch {} await sleep(250) }
const page = targets.find((t) => t.type === 'page' && t.url.includes('room'))
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0; const pending = new Map(); const frames = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  if (m.method === 'Page.screencastFrame') {
    frames.push({ t: m.params.metadata.timestamp, data: m.params.data })
    ws.send(JSON.stringify({ id: ++id, method: 'Page.screencastFrameAck', params: { sessionId: m.params.sessionId } }))
  }
})
const call = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const evalJs = async (expr) => (await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result
await call('Page.enable')
await call('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
for (let i = 0; i < 40; i++) { const r = await evalJs('Boolean(window.roomDemo && roomDemo.scene())'); if (r?.result?.value) break; await sleep(250) }
await sleep(800)
if (js) console.log('js:', JSON.stringify((await evalJs(js))?.result?.value ?? null))
await call('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 960, maxHeight: 640, everyNthFrame: 1 })
await sleep(Number(secs) * 1000)
await call('Page.stopScreencast')
fs.mkdirSync(outDir, { recursive: true })
const t0 = frames[0]?.t ?? 0
const list = []
frames.forEach((f, i) => { const name = `f${String(i).padStart(4, '0')}.jpg`; fs.writeFileSync(`${outDir}/${name}`, Buffer.from(f.data, 'base64')); list.push({ name, t: f.t - t0 }) })
// ffmpeg concat 列表（按真实时间间隔）
let txt = ''
list.forEach((f, i) => { const next = list[i + 1]; txt += `file '${f.name}'\nduration ${next ? Math.max(0.001, next.t - f.t).toFixed(4) : 0.04}\n` })
if (list.length) txt += `file '${list[list.length - 1].name}'\n`
fs.writeFileSync(`${outDir}/frames.txt`, txt)
console.log('frames:', frames.length, 'span s:', list.length ? list[list.length - 1].t.toFixed(2) : 0)
ws.close(); chrome.kill()
