#!/usr/bin/env node
/**
 * windows/reload-bridge.mjs —— 更新完桥插件的文件后，让开着的 DSH 热替换成新版，不用重启。
 *
 * 做法（docs/dsh-0.2.2.md §2.3，2026-11-07 在 Windows 的 DSH 0.2.1-rc.3 上验证过）：
 * 往 <home>/.dsh/profiles/<profile>/cordis.patch.yml 末尾追加一行带时间的注释。
 * DSH 桌面版的 HMR 盯着这个文件，内容一变就重组 profile，只重启"文件变了"的插件；
 * 注释每次都不一样，因为 HMR 比的是内容，只 touch 改时间不算。配置本身没变，别的插件不受影响。
 *
 *   node windows\reload-bridge.mjs                先 node windows\install.mjs --only bridge 覆盖文件，再跑这个
 *   node windows\reload-bridge.mjs --dry-run      只打印要追加的那一行
 *   node windows\reload-bridge.mjs --home <dir>   用这个目录当用户目录（测试用）
 *   node windows\reload-bridge.mjs --profile <名> 默认 desktop
 *
 * 过 3–5 秒用 /desk-fish/status 验证（新加的字段或路由能响应）。
 * 新代码 import 失败或 apply 抛错时，旧桥已经停了、不会自动回到旧版，桥会离线：修好文件再跑一次。
 * 不生效（比如这台机器的 Node 不支持替换模块）就退回 Mac 上的 node mac/dsh-restart.mjs。
 * 补丁文件改动前不备份：只在末尾加一行 `# desk-fish reload …` 注释，删掉这些行就回到原样。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const argv = process.argv.slice(2)
const KNOWN = { '--home': 1, '--profile': 1, '--dry-run': 0, '--help': 0, '-h': 0 }
function die(msg, code = 1) { console.error('✗ ' + msg); process.exit(code) }
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (!Object.hasOwn(KNOWN, a)) die(`不认识的参数「${a}」，什么都没做。只认：--home、--profile、--dry-run、--help`, 2)
  if (KNOWN[a]) {
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('-')) die(`${a} 后面要跟一个值，什么都没做`, 2)
    i++
  }
}
function arg(flag) { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined }
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法：node windows\\reload-bridge.mjs [--dry-run] [--home <dir>] [--profile desktop]')
  process.exit(0)
}

const DRY = argv.includes('--dry-run')
const HOME = path.resolve(arg('--home') || process.env.USERPROFILE || os.homedir())
const PROFILE = arg('--profile') || 'desktop'
if (!/^[\w.-]+$/.test(PROFILE)) die(`profile 名字不对：${PROFILE}`, 2)
const file = path.join(HOME, '.dsh', 'profiles', PROFILE, 'cordis.patch.yml')
if (!fs.existsSync(file)) die(`找不到 ${file}。DSH 的 ${PROFILE} profile 还没建好？第一次装插件要重启 DSH，见 docs/windows-install.md`)

const text = fs.readFileSync(file, 'utf8')
const eol = text.includes('\r\n') ? '\r\n' : '\n'
const line = `# desk-fish reload ${new Date().toISOString()}`
const add = (text.length === 0 || text.endsWith('\n') ? '' : eol) + line + eol
if (DRY) {
  console.log(`[演练] 会往 ${file} 末尾追加：${line}`)
  process.exit(0)
}
fs.appendFileSync(file, add)
console.log(`✓ 已往 ${file} 末尾追加：${line}`)
console.log('  过 3–5 秒看 /desk-fish/status 能不能响应新代码；桥离线就修好文件再跑一次，热替换不生效就用 Mac 上的 node mac/dsh-restart.mjs 重启。')
