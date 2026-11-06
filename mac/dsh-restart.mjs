#!/usr/bin/env node
/**
 * 从 Mac 远程重启 Windows 上的 DSH（经桥插件的 /desk-fish/restart）：
 * 等 DSH 空下来 → 在用户桌面会话里让它正常退出 → 重新打开 → 等桥回来，打印 Windows 那边 restart.log 的最后几行。
 *
 *   node mac/dsh-restart.mjs              等空下来再重启（默认最多等 30 分钟）
 *   node mac/dsh-restart.mjs --force      不等，马上重启（会打断正在跑的任务）
 *   node mac/dsh-restart.mjs --max-wait 90   最多等 90 分钟
 *   node mac/dsh-restart.mjs --status     只看进度和上一次的 restart.log
 *   node mac/dsh-restart.mjs --cancel     取消还在等的那次
 *
 * 地址 DESK_FISH_DSH_URL（默认 http://127.0.0.1:57544，即 dsh-tunnel 转发到 Windows 的端口），
 * key 读 $DESK_FISH_HOME/bridge.key（默认 ~/.desk-fish/bridge.key）。
 * 退出码：0 重启好了 / 已取消 / 状态已打印；1 出错；2 放弃了（等太久、DSH 没回来）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const POLL_MS = Number(process.env.DESK_FISH_RESTART_POLL_MS) || 5000
const BOOT_TIMEOUT_MS = Number(process.env.DESK_FISH_RESTART_BOOT_MS) || 5 * 60 * 1000
const LAUNCHED_STUCK_MS = 3 * 60 * 1000
const BASE = (process.env.DESK_FISH_DSH_URL || 'http://127.0.0.1:57544').replace(/\/+$/, '')
const KEY_FILE = path.join(process.env.DESK_FISH_HOME || path.join(os.homedir(), '.desk-fish'), 'bridge.key')

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
function opt(name) {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}
const stamp = () => new Date().toLocaleTimeString('zh-CN', { hour12: false })
const say = (msg) => console.log(`${stamp()} ${msg}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let key
try { key = fs.readFileSync(KEY_FILE, 'utf8').trim() } catch {
  console.error(`读不到 ${KEY_FILE}（从 Windows 的 %USERPROFILE%\\.desk-fish\\bridge.key 拷过来，见 docs/windows-ssh.md）`)
  process.exit(1)
}

async function api(method, body) {
  const res = await fetch(`${BASE}/desk-fish/restart`, {
    method,
    headers: { 'X-Desk-Fish-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  })
  let json = null
  try { json = await res.json() } catch {}
  return { status: res.status, body: json }
}

/** 拿得到就返回 GET 的 body，DSH 不在（连不上、隧道断、非 200）返回 null */
async function peek() {
  try {
    const r = await api('GET')
    return r.status === 200 && r.body?.ok ? r.body : null
  } catch {
    return null
  }
}

function describe(r) {
  if (!r) return '?'
  if (r.phase === 'waiting') return `等 DSH 空下来：${r.waitingText ?? r.waitingFor ?? '检查中'}`
  if (r.phase === 'launched') return '小脚本已起，DSH 正在退出'
  if (r.phase === 'gave-up') return `等太久，放弃了（最后在等：${r.waitingText ?? r.waitingFor ?? '?'}）`
  if (r.phase === 'failed') return `小脚本没起来：${r.error ?? '?'}`
  return r.phase
}

function printLog(lines) {
  if (!lines?.length) return
  console.log('  Windows restart.log：')
  for (const l of lines.slice(-6)) console.log('    ' + l)
}

async function main() {
  if (flag('--status')) {
    const r = await peek()
    if (!r) { say(`连不上 ${BASE}/desk-fish/restart（DSH 没开、隧道断了，或桥还是旧版本）`); return 1 }
    say(`${describe(r.restart)}（桥这次载入于 ${r.restart.bootAt}）`)
    printLog(r.lastLog)
    return 0
  }
  if (flag('--cancel')) {
    const r = await api('DELETE')
    if (r.status !== 200) { say(`取消失败：HTTP ${r.status} ${r.body?.error ?? ''}`); return 1 }
    say(r.body.cancelled ? '已取消' : `没有在等的重启（${describe(r.body.restart)}）`)
    return 0
  }

  const before = await peek()
  const force = flag('--force')
  const maxWaitMin = opt('--max-wait') !== undefined ? Number(opt('--max-wait')) : undefined
  let r
  try {
    r = await api('POST', { force, ...(maxWaitMin ? { maxWaitMin } : {}) })
  } catch (e) {
    say(`连不上 ${BASE}：${e?.message ?? e}。DSH 没开或隧道断了：先 ssh 看 Get-Process "DeepSeek Harness"，没在跑就请人在 Windows 上双击打开。`)
    return 1
  }
  // 没有这条路由时 DSH 自己回：GET 404，POST 405（响应体不是桥的 JSON）
  if (r.status === 404 || (r.status === 405 && typeof r.body?.ok !== 'boolean')) {
    say('桥还是旧版本，没有 /desk-fish/restart。这一次得在 Windows 上手动重开 DSH（ssh 里 taskkill /IM "DeepSeek Harness.exe" /T /F，再请人双击），之后就能远程重启了。')
    return 1
  }
  if (r.status === 409) say(`已经有一次重启在进行：${describe(r.body?.restart)}，接着等它`)
  else if (r.status !== 202) { say(`没发起来：HTTP ${r.status} ${r.body?.error ?? ''}`); return 1 }
  else say(`已发起${force ? '（--force，不等）' : ''}：${describe(r.body.restart)}`)

  const bootAt = r.body?.restart?.bootAt ?? before?.restart?.bootAt
  const maxWaitMs = r.body?.restart?.maxWaitMs ?? 30 * 60 * 1000
  const deadline = Date.now() + maxWaitMs + BOOT_TIMEOUT_MS
  let last = describe(r.body?.restart)
  let downSince = null
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    const now = await peek()
    if (!now) {
      if (!downSince) { downSince = Date.now(); say('DSH 已经关了，等它重新打开…') }
      continue
    }
    if (now.restart.bootAt !== bootAt) {
      const secs = downSince ? Math.round((Date.now() - downSince) / 1000) : null
      say(`DSH 回来了${secs !== null ? `（停了约 ${secs} 秒）` : ''}，桥这次载入于 ${now.restart.bootAt}`)
      printLog(now.lastLog)
      return 0
    }
    if (downSince) { downSince = null; say('DSH 又能连上了，但还是原来那个（没重启成）') }
    const text = describe(now.restart)
    if (text !== last) { say(text); last = text }
    if (now.restart.phase === 'gave-up' || now.restart.phase === 'failed') { printLog(now.lastLog); return 2 }
    if (now.restart.phase === 'idle') { say('重启被取消了'); return 0 }
    if (now.restart.phase === 'launched' && Date.now() - Date.parse(now.restart.launchedAt) > LAUNCHED_STUCK_MS) {
      say('小脚本起了 3 分钟 DSH 还在原样跑，没重启成')
      printLog(now.lastLog)
      return 2
    }
  }
  say('等太久还没重启好。ssh 看一下 Windows：Get-Content $env:USERPROFILE\\.desk-fish\\restart.log -Tail 20')
  return 2
}

process.exitCode = await main()
