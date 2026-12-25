#!/usr/bin/env node
/**
 * windows/install.mjs —— Windows 侧一键安装：桥插件 + 鱼的手（claude-task、draw、taste、recall、backup）+ persona 片段。
 *
 * 在鱼所在的 Windows 机器上，仓库根目录里跑：
 *   node windows\install.mjs
 *
 * 三步，每步可单独跳过：
 *   bridge   把 windows/dsh-desk-fish-bridge 拷到 <home>/.dsh/plugins/dsh-desk-fish-bridge，
 *            再 dsh plugin --profile desktop add "link:<目录>"（已装过就跳过）
 *   task     把 tools/ 下的 claude-task.mjs、draw.mjs、taste.mjs、recall.mjs、backup.mjs 拷到 <home>/.desk-fish/tools/，跑一次 doctor
 *   persona  把 docs/ 下的 persona-claude-task、persona-chat-widget、persona-dm、persona-draw、persona-taste、persona-recall
 *            追加到 <home>/.bili-ai/persona.md 末尾（HTML 注释做标记，重复跑原地替换；先备份；persona.md 不存在就报错退出）
 *
 * 参数：
 *   --only bridge,task,persona   只做这几步
 *   --skip bridge,task,persona   跳过这几步
 *   --dry-run                    只打印要做什么，不写文件、不跑命令
 *   --home <dir>                 用这个目录当用户目录（测试用；默认 %USERPROFILE%，没有就 os.homedir()）
 *   别的参数一律报错退出（退出码 2），什么都不做——写错的 --dry 不会被当成"真装"。
 *
 * 装完更新桥：node windows\reload-bridge.mjs 让 DSH 热替换（不用重启），见 docs/windows-install.md「让 DSH 载入新的桥」。
 *
 * 环境变量：DSH_BIN（dsh CLI 的路径，不设就自己找）。零依赖，macOS/Linux 上也能跑（给测试用）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const WIN = process.platform === 'win32'
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STEPS = ['bridge', 'task', 'persona']
const PLUGIN = 'dsh-desk-fish-bridge'
const PERSONA_SNIPPETS = ['persona-claude-task', 'persona-chat-widget', 'persona-dm', 'persona-draw', 'persona-taste', 'persona-recall']
/** 鱼的手：都复制到 <home>/.desk-fish/tools/ */
const TOOLS = ['claude-task.mjs', 'draw.mjs', 'taste.mjs', 'recall.mjs', 'backup.mjs']

// ---------- 参数 ----------
const argv = process.argv.slice(2)
function arg(flag) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : undefined }
function has(flag) { return argv.includes(flag) }
function list(flag) {
  const v = arg(flag)
  if (v === undefined) return null
  const items = v.split(',').map(s => s.trim()).filter(Boolean)
  for (const s of items) if (!STEPS.includes(s)) die(`${flag} 不认识「${s}」，只能是：${STEPS.join(', ')}`)
  return items
}
function die(msg, code = 1) { console.error('✗ ' + msg); process.exit(code) }

// 不认识的参数直接报错，别静默忽略：2026-11-07 把 --dry-run 写成 --dry，脚本照常真装了一遍。
// 值 = 1 表示后面要跟一个值。
// 只在直接执行时检查：被 import（测试）时 process.argv 是测试运行器的参数。
const KNOWN_ARGS = { '--only': 1, '--skip': 1, '--home': 1, '--dry-run': 0, '--help': 0, '-h': 0 }
const IS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
for (let i = 0; IS_MAIN && i < argv.length; i++) {
  const a = argv[i]
  if (!Object.hasOwn(KNOWN_ARGS, a)) {
    const hint = /^--?dry/.test(a) ? '（演练是 --dry-run）' : ''
    die(`不认识的参数「${a}」${hint}，什么都没做。只认：--only、--skip、--dry-run、--home、--help`, 2)
  }
  if (KNOWN_ARGS[a]) {
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('-')) die(`${a} 后面要跟一个值，什么都没做`, 2)
    i++
  }
}

if (has('--help') || has('-h')) {
  console.log(`用法：node windows\\install.mjs [--only bridge,task,persona] [--skip ...] [--dry-run] [--home <dir>]`)
  process.exit(0)
}
const DRY = has('--dry-run')
const HOME = path.resolve(arg('--home') || process.env.USERPROFILE || os.homedir())
const only = list('--only'), skip = list('--skip') || []
const todo = STEPS.filter(s => (only ? only.includes(s) : true) && !skip.includes(s))
if (!todo.length) die('没有要做的步骤（--only / --skip 把三步都排除了）')

const P = {
  bridgeSrc: path.join(REPO, 'windows', PLUGIN),
  bridgeDst: path.join(HOME, '.dsh', 'plugins', PLUGIN),
  toolsSrc: path.join(REPO, 'tools'),
  toolsDst: path.join(HOME, '.desk-fish', 'tools'),
  taskDst: path.join(HOME, '.desk-fish', 'tools', 'claude-task.mjs'),
  drawRefSrc: path.join(REPO, 'docs', 'img', 'classic', 'sprites-v2', 'idle.png'),   // 她的形象参考图（给 Gemini 看）
  drawRefDst: path.join(HOME, '.desk-fish', 'tools', 'draw-ref.png'),
  persona: path.join(HOME, '.bili-ai', 'persona.md'),
  key: path.join(HOME, '.desk-fish', 'bridge.key'),
  fishHome: path.join(HOME, '.desk-fish'),
}
const say = (s) => console.log((DRY ? '[演练] ' : '') + s)
let failed = 0

// ---------- 小工具 ----------
function isScript(file) { return /\.(mjs|cjs|js)$/i.test(file) }
function looksLikeNodeScript(file) {
  try {
    const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(120)
    const n = fs.readSync(fd, buf, 0, 120, 0); fs.closeSync(fd)
    const head = buf.toString('utf8', 0, n).split('\n')[0]
    return head.startsWith('#!') && /node/.test(head)
  } catch { return false }
}
/** 跑一个命令行工具；.mjs/.js 或 node shebang 的文件用当前 node 跑，.cmd/.bat 走 shell */
/** shell: true 时 Node 只是把参数拼成一行，路径里有空格（DSH 装在 "DeepSeek Harness" 目录下）必须自己加引号 */
export function quoteForShell(s) {
  return /[\s&()^]/.test(s) && !/^".*"$/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s
}
function exec(file, args) {
  let cmd = file, all = args, shell = false
  if (isScript(file) || looksLikeNodeScript(file)) { cmd = process.execPath; all = [file, ...args] }
  else if (/\.(cmd|bat)$/i.test(file)) { shell = true; cmd = quoteForShell(file); all = args.map(quoteForShell) }
  const r = spawnSync(cmd, all, { encoding: 'utf8', shell, windowsHide: true, env: childEnv() })
  return { ok: !r.error && r.status === 0, out: (r.stdout || '') + (r.stderr || ''), err: r.error }
}
/** 子进程的环境：--home 覆盖时把 DESK_FISH_HOME 也指过去（不覆盖用户已设的） */
function childEnv() {
  const env = { ...process.env }
  if (arg('--home') && !env.DESK_FISH_HOME) env.DESK_FISH_HOME = P.fishHome
  return env
}
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
function quote(s) { return /[\s"]/.test(s) ? `"${s}"` : s }

// ---------- 找 dsh ----------
function findDsh() {
  const tried = []
  const cands = []
  if (process.env.DSH_BIN) cands.push(process.env.DSH_BIN)
  const exts = WIN ? ['.cmd', '.exe', '.bat', ''] : ['']
  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) for (const e of exts) cands.push(path.join(dir, 'dsh' + e))
  const local = process.env.LOCALAPPDATA
  if (local) for (const e of exts) cands.push(path.join(local, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh' + e))
  for (const c of cands) {
    tried.push(c)
    try { if (fs.statSync(c).isFile()) return { file: c, tried } } catch { /* 不存在 */ }
  }
  return { file: null, tried }
}

// ---------- 步骤 ----------
function stepBridge() {
  console.log(`\n[1/3] 桥插件 ${PLUGIN}`)
  if (!fs.existsSync(path.join(P.bridgeSrc, 'package.json'))) die(`仓库里找不到插件目录：${P.bridgeSrc}`)
  say(`复制 ${P.bridgeSrc} → ${P.bridgeDst}`)
  if (!DRY) {
    fs.mkdirSync(P.bridgeDst, { recursive: true })
    fs.cpSync(P.bridgeSrc, P.bridgeDst, { recursive: true, force: true, filter: (s) => path.basename(s) !== 'node_modules' })
  }
  const manual = `dsh plugin --profile desktop add ${quote('link:' + P.bridgeDst)}`
  const { file } = findDsh()
  if (!file) {
    console.log(`✗ 找不到 dsh CLI（设 DSH_BIN，或把它加进 PATH）。请手动跑：\n    ${manual}`)
    failed++
    return
  }
  say(`dsh：${file}`)
  if (DRY) { say(`会跑：dsh plugin --profile desktop list，没装过再跑 ${manual}`); return }
  const ls = exec(file, ['plugin', '--profile', 'desktop', 'list'])
  if (ls.ok && ls.out.includes(PLUGIN)) { console.log(`✓ desktop profile 里已有 ${PLUGIN}，不用再 add（覆盖拷贝已生效，重启 DSH 即可）`); return }
  const add = exec(file, ['plugin', '--profile', 'desktop', 'add', 'link:' + P.bridgeDst])
  if (add.ok) { console.log(`✓ 已加进 desktop profile：${(add.out.trim().split('\n').pop() || '').trim() || 'link:' + P.bridgeDst}`); return }
  console.log(`✗ dsh add 失败：${(add.err ? add.err.message : add.out.trim()) || '没有输出'}\n  请手动跑：${manual}`)
  failed++
}

function stepTask() {
  console.log(`\n[2/3] 鱼的手：${TOOLS.map(f => f.replace(/\.mjs$/, '')).join(' + ')}`)
  for (const f of TOOLS) if (!fs.existsSync(path.join(P.toolsSrc, f))) die(`仓库里找不到 ${path.join(P.toolsSrc, f)}`)
  for (const f of TOOLS) say(`复制 ${path.join(P.toolsSrc, f)} → ${path.join(P.toolsDst, f)}`)
  say(`复制 ${P.drawRefSrc} → ${P.drawRefDst}`)
  if (DRY) { say(`会跑：node ${quote(P.taskDst)} doctor`); return }
  fs.mkdirSync(P.toolsDst, { recursive: true })
  for (const f of TOOLS) fs.copyFileSync(path.join(P.toolsSrc, f), path.join(P.toolsDst, f))
  if (fs.existsSync(P.drawRefSrc)) fs.copyFileSync(P.drawRefSrc, P.drawRefDst)
  else console.log(`  （没有 ${P.drawRefSrc}，画图时没有形象参考图，只靠文字描述）`)
  console.log(`✓ 已复制（draw.mjs 要有 ${path.join(P.fishHome, 'image-api.env')} 里的 ARK_API_KEY / GEMINI_API_KEY，或 ${path.join(P.fishHome, 'draw.json')} 才能画，见 docs/draw.md；taste、recall、backup 不用配置）。doctor：`)
  const r = spawnSync(process.execPath, [P.taskDst, 'doctor'], { encoding: 'utf8', windowsHide: true, env: childEnv() })
  const out = ((r.stdout || '') + (r.stderr || '')).replace(/\s+$/, '')
  console.log(out.replace(/^/gm, '    ') || '    （doctor 没有输出）')
  if (r.error || r.status !== 0) { console.log(`✗ doctor 退出码 ${r.status ?? r.error?.message}`); failed++ }
  console.log(`  备份她的记忆：node ${quote(path.join(P.toolsDst, 'backup.mjs'))} pack；每天自动：… schedule --go（见 docs/backup.md）`)
}

/** 把一段内容放进 text 里：有标记就原地替换，没有就追加到末尾。返回新文本（没变就返回原文） */
function upsertSection(text, name, body, eol = '\n') {
  const start = `<!-- desk-fish:${name} start -->`, end = `<!-- desk-fish:${name} end -->`
  const block = [start, body.replace(/\r?\n/g, eol).replace(/\s+$/, ''), end].join(eol)
  const a = text.indexOf(start), b = text.indexOf(end, a)
  if (a >= 0 && b > a) return text.slice(0, a) + block + text.slice(b + end.length)
  const sep = text.length === 0 ? '' : (text.endsWith(eol + eol) ? '' : text.endsWith(eol) ? eol : eol + eol)
  return text + sep + block + eol
}

function stepPersona() {
  console.log(`\n[3/3] persona 片段`)
  if (!fs.existsSync(P.persona)) {
    die(`找不到 ${P.persona}。这说明鱼（dsh-bili-whale）还没在这台机器上配好；安装脚本不会新建 persona.md。`)
  }
  const orig = fs.readFileSync(P.persona, 'utf8')
  const eol = orig.includes('\r\n') ? '\r\n' : '\n'
  let text = orig
  for (const name of PERSONA_SNIPPETS) {
    const src = path.join(REPO, 'docs', name + '.md')
    if (!fs.existsSync(src)) die(`仓库里找不到 ${src}`)
    const before = text
    text = upsertSection(text, name, fs.readFileSync(src, 'utf8'), eol)
    const had = before.includes(`<!-- desk-fish:${name} start -->`)
    say(`${name}：${before === text ? '已是最新' : had ? '原地替换' : '追加到末尾'}`)
  }
  if (text === orig) { console.log(`✓ persona.md 没变`); return }
  const bak = `${P.persona}.bak-${stamp()}`
  say(`备份 → ${bak}`)
  if (DRY) return
  fs.copyFileSync(P.persona, bak)
  fs.writeFileSync(P.persona, text)
  console.log(`✓ 已写入 ${P.persona}`)
}

function nextSteps() {
  console.log(`
下一步：
1. 让 DSH 载入新的桥：
   更新（桥已经装过、DSH 开着）：node windows\\reload-bridge.mjs —— 往 profile 补丁末尾追加一行注释，DSH 几秒内热替换，不用重启；
   热替换不生效就重启：在 Mac 上跑 node mac/dsh-restart.mjs；
   第一次装：完全退出 DeepSeek Harness（托盘图标也退出），再重新打开。
2. 重开后会生成 ${P.key}${fs.existsSync(P.key) ? '（现在已经存在，内容不在这里显示）' : ''}。
   把它的内容带到 Mac 的 ~/.desk-fish/bridge.key（U 盘、Tailscale 文件传输、或手抄；不要经聊天软件），
   在 Mac 上：mkdir -p ~/.desk-fish && chmod 700 ~/.desk-fish，写入后 chmod 600 ~/.desk-fish/bridge.key
3. 在这台 Windows 的 PowerShell 里自测（端口默认 57544）：
     $k = (Get-Content "$env:USERPROFILE\\.desk-fish\\bridge.key" -Raw).Trim()
     curl.exe -s -H "X-Desk-Fish-Key: $k" http://127.0.0.1:57544/desk-fish/status
   返回一段 JSON 就通了。详细说明：docs/windows-install.md`)
}

// ---------- 主流程 ----------
console.log(`desk-fish Windows 安装${DRY ? '（演练，不动手）' : ''}\n用户目录：${HOME}\n步骤：${todo.join(' → ')}`)
// 只有 `node windows/install.mjs` 直接执行才动手；被 import（测试）时什么都不做
if (IS_MAIN) {
  if (todo.includes('bridge')) stepBridge()
  if (todo.includes('task')) stepTask()
  if (todo.includes('persona')) stepPersona()
  nextSteps()
  if (failed) { console.log(`\n有 ${failed} 步没做成，见上面的 ✗`); process.exit(1) }
}
