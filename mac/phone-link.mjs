#!/usr/bin/env node
/**
 * 打印手机页的链接（带 key），拿到手机上打开一次就行。
 *
 *   node mac/phone-link.mjs                       打印 http://100.79.219.19:57544/desk-fish/phone#k=<key>
 *   node mac/phone-link.mjs --host 100.79.219.19:57544   换地址（Windows 在 tailnet 里的 IP 或 MagicDNS 名，可带端口）
 *   node mac/phone-link.mjs --copy                用 pbcopy 复制到剪贴板（stdout 不再打印链接）
 *
 * key 读 $DESK_FISH_HOME/bridge.key（默认 ~/.desk-fish/bridge.key，和挂件用同一份）。
 * 链接里的 key 在 # 后面：浏览器不会把它发给服务器，页面打开后存进 localStorage 并从地址栏抹掉；
 * 但它还是一把钥匙——别发到聊天软件，用 AirDrop / 备忘录同步到手机，打开一次后可以删。见 docs/phone.md。
 * 零依赖。退出码：0 好了；1 读不到 key / 复制失败；2 参数不对。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const DEFAULT_HOST = '100.79.219.19:57544'
const REMINDER = '这个链接里有 key，别发到聊天软件；用 AirDrop / 备忘录同步到手机，打开一次后可以删。'

const argv = process.argv.slice(2)
const KNOWN = { '--host': 1, '--copy': 0, '--help': 0, '-h': 0 }
function die(msg, code = 1) { console.error('✗ ' + msg); process.exit(code) }
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (!Object.hasOwn(KNOWN, a)) die(`不认识的参数「${a}」。只认：--host <地址[:端口]>、--copy、--help`, 2)
  if (KNOWN[a]) {
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('-')) die(`${a} 后面要跟一个值`, 2)
    i++
  }
}
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法：node mac/phone-link.mjs [--host 100.79.219.19:57544] [--copy]')
  process.exit(0)
}

/** --host 的值规整成 host[:port]：去掉 http(s):// 和末尾的 /，没写端口补 57544 */
export function normalizeHost(raw, fallback = DEFAULT_HOST) {
  let h = String(raw ?? '').trim()
  if (!h) return fallback
  h = h.replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  if (!h) return fallback
  const hasPort = h.startsWith('[') ? /\]:\d+$/.test(h) : /^[^:]+:\d+$/.test(h)
  return hasPort ? h : `${h}:57544`
}

export function phoneLink(host, key) {
  return `http://${host}/desk-fish/phone#k=${encodeURIComponent(key)}`
}

const i = argv.indexOf('--host')
const host = normalizeHost(i >= 0 ? argv[i + 1] : undefined)
const keyFile = path.join(process.env.DESK_FISH_HOME || path.join(os.homedir(), '.desk-fish'), 'bridge.key')
let key = ''
try { key = fs.readFileSync(keyFile, 'utf8').trim() } catch {}
if (!key) die(`读不到 ${keyFile}（从 Windows 的 %USERPROFILE%\\.desk-fish\\bridge.key 拷过来，见 docs/windows-install.md「把 bridge.key 带到 Mac」）`)

const link = phoneLink(host, key)
if (argv.includes('--copy')) {
  const r = spawnSync('pbcopy', [], { input: link, stdio: ['pipe', 'inherit', 'pipe'] })
  if (r.error || r.status !== 0) die(`复制失败（pbcopy：${r.error?.message ?? `退出码 ${r.status}`}）。不复制就直接看：\n${link}`)
  console.log('链接已复制到剪贴板。')
} else {
  console.log(link)
}
console.error(REMINDER)
