// 无头 Chrome 打开房间页，执行一串 [等待毫秒, JS] 步骤，打印每步的返回值和控制台输出
// node tools/clips/keyframes/probe-room.mjs <url> '<JSON 步骤数组>'，例：'[[0,"roomDemo.clip(\\"bed\\",\\"rug\\")"],[5500,"roomDemo.clipping()"]]'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const [url, stepsJson] = process.argv.slice(2)
const steps = JSON.parse(stepsJson)
const port = 9445
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${fs.mkdtempSync('/tmp/desk-fish-probe-')}`, '--window-size=960,640', '--no-first-run', '--autoplay-policy=no-user-gesture-required', url], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let targets = []
for (let i = 0; i < 60; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.some((t) => t.type === 'page' && t.url.includes('room'))) break } catch {} await sleep(250) }
const page = targets.find((t) => t.type === 'page' && t.url.includes('room'))
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0; const pending = new Map()
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } if (m.method === 'Runtime.consoleAPICalled') console.log('console:', m.params.args.map((a) => a.value ?? a.description).join(' ')) })
const call = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
await call('Runtime.enable')
for (let i = 0; i < 40; i++) { const r = await call('Runtime.evaluate', { expression: 'Boolean(window.roomDemo && roomDemo.scene())', returnByValue: true }); if (r.result?.result?.value) break; await sleep(250) }
await sleep(800)
for (const [wait, js] of steps) { await sleep(wait); const r = await call('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true }); console.log(`[${wait}ms] ${js} →`, JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.text ?? null)) }
ws.close(); chrome.kill()
