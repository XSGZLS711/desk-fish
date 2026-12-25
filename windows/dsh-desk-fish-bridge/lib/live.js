/**
 * 桥的实时状态（status 里的 fish.live）：订阅 DSH 的 session/event，只看鱼的会话，把事件折叠成她此刻在干什么。
 *
 *   fish.live = { phase, tool, detail, since, at, want? }
 *     phase  thinking / working / watching / drawing / researching / replying / posting / waiting / error / idle（LIVE_PHASES）
 *     tool   在跑的东西：'bili.mjs debrief'、'draw.mjs'、'claude-task.mjs research'、'read'、'pwsh'…；没有为 null
 *     detail 一句短中文（「在看 BV1o1xC6DEAa」「在画：趴在书桌上睡着」）；路径只留文件名，token / cookie / key 打码
 *     since  这个 phase + detail 从什么时候开始（ISO）
 *     at     最后一次见到鱼的会话事件的时间（ISO）
 *     want   只在等批准时有：她想做的事（「给老大发私信」「改 日记.md」），挂件照着跟老大说
 *
 * 做法改写自 PC2005-cloud/dsh-pet（MIT，Copyright (c) 2026 PC2005-cloud，v0.4.5，commit 29a5af5）：
 *   dsh-pet/src/host/plugin/session-watch.ts —— ctx.on('session/event', (session, event) => …)、在途调用记账
 *     （tool/call 的 callId 在 data.callId，tool/result 的在 data.message.source.callId；还有别的在跑就显示它）
 *   dsh-pet/src/host/work-status.ts —— turn/start → 思考，approval/asked、ask_user_question → 等待，turn/end 按 reason.kind 分完成 / 出错
 *   dsh-pet/src/host/tool-detail/{detail,target,copy}.ts —— 工具调用折叠成一句话、长路径只留文件名、按码点截断
 * 事件形状照 deepseek-ai/deepseek-harness 的 dsh-v0.2.1-rc.3（Windows 上跑的就是这个版本）：
 *   packages/core/session/src/index.ts       'session/event'(session, event)：追加后才发，失败不影响追加
 *   packages/core/session/src/types.ts       SessionEvent = { type, seq, time, data }；turn/start { turn }、turn/end { turn, reason: { kind } }、
 *                                            tool/call { turn, step, callId, name, arguments（模型给的原始 JSON 字符串） }、
 *                                            tool/result { turn, step, message: ToolResultMessage, error? }
 *   packages/llm/llm/src/message.ts          ToolResultMessage { source: { kind: 'tool', callId }, toolCallId, isError? }
 *   packages/interaction/user-approval/src/types.ts  approval/asked { id, toolName, callId?, reason? }、approval/decided { id, outcome }
 *   packages/core/agent/src/runtime-types.ts agents.get(sessionId).status：'idle' | 'running'（漏了 turn/end 时拿它兜底）
 * 鱼的命令照 Alterssss/dsh-bili-whale v0.4.6 的 tools/bili.mjs 子命令表（她在 pwsh 里跑 node bili.mjs <子命令>，v0.4.6 没有注册 video_* 工具，
 * 别的插件注册了也认），以及本仓库的 tools/draw.mjs、tools/claude-task.mjs、docs/persona-chat-widget.md（挂件来信在 inbox/、回复写进 聊天原文.md）。
 *
 * 只放内存，不写盘。纯函数（classifyCall / maskSecrets / reduceLive / liveView）给 tests/bridge-live.test.mjs 直接测。
 */
import path from 'node:path'

export const LIVE_PHASES = Object.freeze(['thinking', 'working', 'watching', 'drawing', 'researching', 'replying', 'posting', 'waiting', 'error', 'idle'])
/** bili-whale 不写 whale-session.json 时（没开会话轮换）用的就是这个会话 id（dsh-bili-whale lib/index.js 的 startScheduler） */
export const DEFAULT_FISH_SESSION = 'bili-whale'
/** whale-session.json 最多隔这么久重读一次（bili-whale 轮换会话时跟着换） */
export const SESSION_REFRESH_MS = 3000
/** detail 最长多少个字（码点），参数里摘出来的那段最长多少 */
export const DETAIL_MAX = 40
export const SNIPPET_MAX = 24
/** arguments 超过这么长不整体 JSON.parse（write 会带整个文件内容），只从开头摘 file_path */
const MAX_ARGS_CHARS = 256 * 1024

const SHELL_TOOLS = new Set(['pwsh', 'bash', 'powershell', 'shell', 'cmd'])
/** 不改显示的工具：清单、目标这些另有含义，报出来只是噪音（dsh-pet tool-detail/copy.ts 的 SILENT_TOOLS） */
const SILENT_TOOLS = new Set(['todo_write', 'create_goal', 'get_goal', 'update_goal', 'exit_plan_mode'])
const ASK_TOOL = 'ask_user_question'
const BV_RE = /\bBV[0-9A-Za-z]{10}\b/

// ───────────────────────── 文字处理 ─────────────────────────

/** 按码点截断，超了加省略号 */
export function clip(text, max = DETAIL_MAX) {
  const points = Array.from(String(text ?? '').trim())
  return points.length > max ? points.slice(0, max).join('') + '…' : points.join('')
}

const SECRET_NAME = '[A-Za-z0-9_.-]*(?:token|cookie|key|secret|passw(?:or)?d|pwd|sessdata|jct|csrf|auth|credential|dedeuserid)[A-Za-z0-9_.-]*'
const SECRET_PAIR = new RegExp(`(${SECRET_NAME})(\\s*[:=]\\s*)(["']?)[^\\s"'&;,]+\\3`, 'gi')
const SECRET_FLAG = new RegExp(`(--?${SECRET_NAME})(\\s+)(["']?)[^\\s"']+\\3`, 'gi')

/**
 * 命令行 / 参数里的密钥打码：Bearer xxx、name=xxx / name: xxx（名字带 token、cookie、key、secret、password、sessdata、bili_jct…）、
 * --token xxx / -ApiKey xxx、常见的 key 形状（sk-…、AIza…、ghp_…、JWT），以及 32 位以上又有字母又有数字的长串。
 */
export function maskSecrets(text) {
  return String(text ?? '')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 ***')
    .replace(SECRET_PAIR, '$1$2$3***$3')
    .replace(SECRET_FLAG, '$1$2***')
    .replace(/\bsk-[A-Za-z0-9_-]{10,}/g, 'sk-***')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, 'AIza***')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}/g, '***')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '***')
    .replace(/(?<![A-Za-z0-9+/_-])(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{32,}={0,2}/g, '***')
}

/** 文件名（Windows 和 / 分隔都认） */
export function baseName(p) {
  const s = String(p ?? '').trim().replace(/[\\/]+$/, '')
  return s ? path.win32.basename(s) : ''
}

/** 一段话里的路径只留文件名（C:\…\a.png、/Users/…/a.png、~/…、%USERPROFILE%\…、$env:X\…）；中文标点不算路径的一部分 */
export function stripPaths(text) {
  return String(text ?? '').replace(
    /(?<![^\s"'(=，、。；：（])(?:[A-Za-z]:|~|%[A-Za-z_]+%|\$env:[A-Za-z_]+|\$HOME|\.{1,2})?(?:[\\/][^\\/\s"'`，、。；：！？（）《》【】,;]+)+[\\/]?/g,
    (m) => baseName(m) || m,
  )
}

/** 参数里摘出来给人看的那一段：打码、去路径、压空白、截断 */
function snippet(text, max = SNIPPET_MAX) {
  const s = stripPaths(maskSecrets(text)).replace(/\s+/g, ' ').trim()
  return s ? clip(s, max) : ''
}

/** tool/call 的 arguments（原始 JSON 字符串；也接对象）→ 参数对象；太大只摘开头的 file_path / path */
export function parseArgs(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
  if (typeof raw !== 'string' || !raw) return null
  if (raw.length > MAX_ARGS_CHARS) {
    const m = /"(file_path|filePath|path)"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw.slice(0, 4096))
    if (!m) return null
    try { return { [m[1]]: JSON.parse(`"${m[2]}"`) } } catch { return null }
  }
  try {
    const o = JSON.parse(raw)
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null
  } catch { return null }
}

function str(v) { return typeof v === 'string' && v.trim() ? v.trim() : null }
function firstStr(o, keys) { for (const k of keys) { const v = str(o?.[k]); if (v) return v } return null }

/** 命令里某个脚本后面的参数：第一个引号里的整段，或者第一个词 */
function argAfter(command, scriptRe) {
  const m = new RegExp(`${scriptRe}["'\`]?\\s+([\\s\\S]*)$`, 'i').exec(command)
  if (!m) return { sub: null, rest: '' }
  const rest = m[1].trim()
  const sub = /^([A-Za-z][A-Za-z0-9-]*)/.exec(rest)?.[1]?.toLowerCase() ?? null
  return { sub, rest }
}

/** 第一个引号里的话（PowerShell / bash 的单双引号）；没有引号就是第一个不是开关的词 */
function firstQuoted(text) {
  const q = /(["'])((?:(?!\1)[\s\S])*)\1/.exec(text)
  if (q) return q[2]
  return text.split(/\s+/).find((w) => w && !w.startsWith('-')) ?? ''
}

// ───────────────────────── 一次工具调用 → phase / detail ─────────────────────────

const BILI_WATCH = {
  debrief: (bv) => (bv ? `在看 ${bv}` : '在看视频'),
  video: (bv) => (bv ? `在看 ${bv}` : '在看视频'),
  frames: (bv) => (bv ? `在看 ${bv} 的画面` : '在看视频画面'),
  'watch-video': (bv) => (bv ? `在看 ${bv} 的画面` : '在看视频画面'),
  subtitles: (bv) => (bv ? `在看 ${bv} 的字幕` : '在看字幕'),
  comments: (bv) => (bv ? `在看 ${bv} 的评论` : '在看评论区'),
  search: () => '在 B 站搜视频',
  feed: () => '在挑视频看',
  // 1.x 才有
  audio: (bv) => (bv ? `在听 ${bv}` : '在听视频'),
  motion: (bv) => (bv ? `在看 ${bv} 的画面` : '在看视频画面'),
}
const BILI_POST = {
  comment: (bv) => (bv ? `在给 ${bv} 写评论` : '在写评论'),
  dm: () => '在给老大发私信',
  'dm-batch': () => '在给老大发私信',
  dynamic: () => '在发动态',
  'dynamic-image': () => '在发图文动态',
  'dynamic-edit': () => '在改动态',
  'comment-del': () => '在删评论',
  'reply-draft': () => '在写回复草稿',
}
/** 1.x 新加的、不算看也不算发的命令 */
const BILI_WORK = {
  life: '在翻自己的记忆', memory: '在翻自己的记忆', shelf: '在理窗台上的小东西', stickers: '在挑表情包',
  like: '在点赞', follow: '在关注 UP 主', behavior: '在看小抄', footprints: '在翻自己的足迹',
}

function biliCall(command, tool) {
  const { sub } = argAfter(command, 'bili\\.mjs')
  const bv = BV_RE.exec(command)?.[0] ?? null
  const label = sub ? `bili.mjs ${sub}` : 'bili.mjs'
  if (sub && BILI_WATCH[sub]) return { phase: 'watching', tool: label, detail: BILI_WATCH[sub](bv) }
  if (sub === 'dynamic' && /\bdynamic\s+check\b/i.test(command)) return { phase: 'working', tool: label, detail: '在看动态' }
  if (sub === 'dynamic' && /\bdynamic\s+rm\b/i.test(command)) return { phase: 'posting', tool: label, detail: '在删动态' }
  if (sub && BILI_POST[sub]) return { phase: 'posting', tool: label, detail: BILI_POST[sub](bv) }
  if (sub === 'danmaku') {
    return /\bdanmaku\s+send\b/i.test(command)
      ? { phase: 'posting', tool: label, detail: '在发弹幕' }
      : { phase: 'working', tool: label, detail: '在看直播弹幕' }
  }
  if (sub && Object.hasOwn(BILI_WORK, sub)) return { phase: 'working', tool: label, detail: BILI_WORK[sub] }
  if (sub === 'diary') return { phase: 'working', tool: label, detail: '在记小本本' }
  return { phase: 'working', tool: label || tool, detail: sub ? `在跑 bili.mjs ${sub}` : '在忙 B 站的事' }
}

function drawCall(command) {
  const { sub, rest } = argAfter(command, 'draw\\.mjs')
  if (sub === 'doctor' && !/^["']/.test(rest)) return { phase: 'working', tool: 'draw.mjs doctor', detail: '在检查画图工具' }
  const what = snippet(firstQuoted(rest))
  return { phase: 'drawing', tool: 'draw.mjs', detail: what ? `在画：${what}` : '在画画' }
}

const CLAUDE_TASK = { apply: '在按方案装东西', list: '在翻调研方案', show: '在翻调研方案', drop: '在删调研方案', doctor: '在检查 claude-task', apps: '在看部署了哪些项目', start: '在启动部署好的项目', stop: '在停掉部署的项目' }
function claudeTaskCall(command) {
  const { sub, rest } = argAfter(command, 'claude-task\\.mjs')
  const tool = sub ? `claude-task.mjs ${sub}` : 'claude-task.mjs'
  if (sub === 'research') {
    const what = snippet(firstQuoted(rest.slice('research'.length)))
    return { phase: 'researching', tool, detail: what ? `在调研：${what}` : '在调研' }
  }
  return { phase: 'researching', tool, detail: CLAUDE_TASK[sub] ?? '在找 Claude 帮忙' }
}

const INBOX_RE = /(?:^|[\\/])\.?desk-fish[\\/]inbox(?:[\\/]|$)/i
const CHAT_NOTE_RE = /聊天原文\.md/

/** 挂件来信（inbox/）和回复（聊天原文.md）：接得上挂件那边的「看手机 → 回复气泡」 */
function replyCall(text, tool, writing) {
  if (INBOX_RE.test(text)) return { phase: 'replying', tool, detail: '在看老大的挂件留言' }
  if (CHAT_NOTE_RE.test(text) && writing) return { phase: 'replying', tool, detail: '在写回复' }
  return null
}

const COMMAND_LIKE = /^[A-Za-z][A-Za-z0-9_.-]+$/
const RUNNERS = new Set(['node', 'node.exe', 'python', 'python3', 'py', 'deno', 'bun', 'npx', 'pnpm', 'npm'])

/** 别的命令：说跑的是哪个程序（node 后面跟脚本就说脚本名）；复合命令不猜 */
function genericCommand(command, tool) {
  if (/[;|\n]|&&/.test(command)) return { phase: 'working', tool, detail: '在跑命令' }
  const words = command.trim().split(/\s+/).map((w) => w.replace(/^[&.("'`]+|["'`)]+$/g, '')).filter(Boolean)
  const at = words.findIndex((w) => COMMAND_LIKE.test(baseName(w)))
  if (at < 0) return { phase: 'working', tool, detail: '在跑命令' }
  const name = baseName(words[at])
  if (RUNNERS.has(name.toLowerCase())) {
    const script = words.slice(at + 1).find((w) => !w.startsWith('-'))
    if (script && /\.[cm]?[jt]s$|\.py$/i.test(script)) return { phase: 'working', tool, detail: `在跑 ${clip(baseName(script), SNIPPET_MAX)}` }
  }
  return { phase: 'working', tool, detail: `在跑 ${clip(name, SNIPPET_MAX)}` }
}

/** 命令在写文件（Get-Content 读聊天原文.md 不算在回话） */
const SHELL_WRITES = /Add-Content|Set-Content|Out-File|>>?|AppendAll|WriteAll|appendFile|writeFile/i

function shellCall(name, args) {
  const command = maskSecrets(firstStr(args, ['command', 'cmd', 'script']) ?? '')
  if (!command) return { phase: 'working', tool: name, detail: '在跑命令' }
  if (/draw\.mjs/i.test(command)) return drawCall(command)
  if (/claude-task\.mjs/i.test(command)) return claudeTaskCall(command)
  if (/bili\.mjs/i.test(command)) return biliCall(command, name)
  const reply = replyCall(command, name, SHELL_WRITES.test(command))
  if (reply) return reply
  return genericCommand(command, name)
}

const FILE_VERBS = { read: '在翻', read_image: '在看图', write: '在写', edit: '在改', str_replace_editor: '在改', present: '在给你看' }
const WRITE_TOOLS = new Set(['write', 'edit', 'str_replace_editor'])

function fileCall(name, args) {
  const p = firstStr(args, ['file_path', 'filePath', 'path']) ?? (Array.isArray(args?.files) ? firstStr(args.files[0], ['path']) : null) ?? ''
  const reply = replyCall(p, name, WRITE_TOOLS.has(name))
  if (reply) return reply
  const base = clip(maskSecrets(baseName(p)), SNIPPET_MAX)
  if (name === 'read_image') {
    const bv = BV_RE.exec(p)?.[0]
    if (bv) return { phase: 'watching', tool: name, detail: `在看 ${bv} 的画面` }
    if (/frames|grid|shots|cover/i.test(p)) return { phase: 'watching', tool: name, detail: '在看视频画面' }
  }
  if (/whale-diary/i.test(base)) return { phase: 'working', tool: name, detail: WRITE_TOOLS.has(name) ? '在写日记' : '在翻日记' }
  return { phase: 'working', tool: name, detail: base ? `${FILE_VERBS[name]} ${base}` : `${FILE_VERBS[name]}文件` }
}

/**
 * 一次 tool/call → { phase, tool, detail }；不该改显示的工具（todo_write 这些）phase 为 null。
 * @param {string} name tool/call 的 data.name
 * @param {string|object} rawArgs data.arguments（模型给的原始 JSON 字符串）
 */
export function classifyCall(name, rawArgs) {
  const tool = str(name)
  if (!tool) return { phase: 'working', tool: null, detail: null }
  if (SILENT_TOOLS.has(tool)) return { phase: null, tool, detail: null }
  if (tool === ASK_TOOL) return { phase: 'waiting', tool, detail: '在等你回答' }
  const args = parseArgs(rawArgs) ?? {}
  if (/^video_/i.test(tool)) {
    const bv = BV_RE.exec(typeof rawArgs === 'string' ? rawArgs.slice(0, 4096) : JSON.stringify(args))?.[0]
    return { phase: 'watching', tool, detail: bv ? `在看 ${bv}` : '在看视频' }
  }
  if (SHELL_TOOLS.has(tool)) return finish(shellCall(tool, args))
  if (FILE_VERBS[tool]) return finish(fileCall(tool, args))
  if (tool === 'glob' || tool === 'grep') return { phase: 'working', tool, detail: tool === 'glob' ? '在找文件' : '在翻找内容' }
  if (tool === 'web_search') {
    const q = snippet(Array.isArray(args.queries) ? args.queries.find((x) => str(x)) ?? '' : firstStr(args, ['queries', 'query']) ?? '', 16)
    return { phase: 'working', tool, detail: q ? `在网上查：${q}` : '在网上查东西' }
  }
  if (tool === 'web_fetch') {
    let host = ''
    try { host = new URL(firstStr(args, ['url']) ?? '').host } catch {}
    return { phase: 'working', tool, detail: host ? `在看网页 ${clip(host, SNIPPET_MAX)}` : '在看网页' }
  }
  if (tool === 'subagent' || tool === 'subagent_fork') {
    const what = snippet(firstStr(args, ['description']) ?? '')
    return { phase: 'working', tool, detail: what ? `叫帮手：${what}` : '叫帮手帮忙' }
  }
  if (tool === 'skill') {
    const what = snippet(firstStr(args, ['name']) ?? '')
    return { phase: 'working', tool, detail: what ? `在用技能 ${what}` : '在用技能' }
  }
  return { phase: 'working', tool, detail: `在用 ${clip(tool, SNIPPET_MAX)}` }
}

function finish(c) { return { ...c, detail: c.detail ? clip(maskSecrets(c.detail)) : null } }

// ───────────────────────── 事件 → 状态（纯函数） ─────────────────────────

/** 一次回合的错误 → 一句话（只带错误码，不带原文：原文可能很长、带地址） */
function turnEndView(reason) {
  const kind = String(reason?.kind ?? '')
  if (kind === 'error') {
    const code = str(reason?.error?.code)
    return { phase: 'error', detail: code && code !== 'UNKNOWN' ? `这一轮出错了（${clip(code, 20)}）` : '这一轮出错了' }
  }
  if (kind === 'max-tokens') return { phase: 'error', detail: '话说到一半被截断了' }
  return { phase: 'idle', detail: null } // completed、aborted、blocked、interrupted……回合都结束了
}

function callIdOf(event) {
  const d = event?.data
  const raw = event?.type === 'tool/result' ? (d?.message?.source?.callId ?? d?.message?.toolCallId ?? d?.callId) : d?.callId
  return typeof raw === 'string' && raw ? raw : null
}

/** 「在改 日记.md」→「改 日记.md」，「在网上查：…」→「去网上查：…」：批准以后她要做的事 */
function wantOf(detail) {
  if (detail === '在写回复') return '给老大回话'
  return detail?.replace(/^在(?=网上| B 站)/, '去').replace(/^在/, '')
}

/** 当前该显示什么：等审批 > 在跑的工具（最后开始的那个；问问题算等待）> 回合里就是在想 > 回合结束后的 idle / error */
export function liveView(state) {
  if (!state) return null
  const base = { since: state.since, at: state.at }
  if (!state.open) return { phase: state.ended?.phase ?? 'idle', tool: null, detail: state.ended?.detail ?? null, ...base }
  const ask = state.approvals.at(-1)
  if (ask) return { phase: 'waiting', tool: ask.tool, detail: ask.tool ? `在等你批准（${clip(ask.tool, SNIPPET_MAX)}）` : '在等你批准', ...(ask.want && { want: ask.want }), ...base }
  const shown = state.calls.filter((c) => c.phase)
  const waiting = shown.find((c) => c.phase === 'waiting')
  const c = waiting ?? shown.at(-1)
  if (c) return { phase: c.phase, tool: c.tool, detail: c.detail, ...base }
  return { phase: 'thinking', tool: null, detail: null, ...base }
}

const iso = (ms) => new Date(ms).toISOString()
const sameView = (a, b) => a && b && a.phase === b.phase && a.tool === b.tool && a.detail === b.detail

/**
 * 鱼的会话来了一条事件 → 新状态（不改旧对象）。state 为 null = 还没见过事件。
 * 内部状态：{ open（回合进行中）, calls（在途工具调用）, approvals（在等的审批）, ended（回合怎么结束的）, since, at }
 * @param {number} now 事件没带 time 时用
 */
export function reduceLive(state, event, now = Date.now()) {
  const type = typeof event?.type === 'string' ? event.type : ''
  if (!type) return state
  const t = Number.isFinite(event.time) ? event.time : now
  const prev = state ?? { open: false, calls: [], approvals: [], ended: { phase: 'idle', detail: null }, since: iso(t), at: iso(t) }
  const next = { ...prev, calls: prev.calls, approvals: prev.approvals, at: iso(t) }
  const opened = () => { if (!next.open) { next.open = true; next.ended = null } }
  const d = event.data ?? {}
  switch (type) {
    case 'turn/start':
      next.open = true
      next.ended = null
      next.calls = []
      next.approvals = []
      break
    case 'step/start':
    case 'user/message':
    case 'assistant/message':
      opened()
      break
    case 'tool/call': {
      opened()
      const id = callIdOf(event) ?? `anon-${event.seq ?? t}`
      next.calls = [...next.calls.filter((c) => c.id !== id), { id, ...classifyCall(d.name, d.arguments) }]
      break
    }
    case 'tool/result': {
      const id = callIdOf(event)
      const at = id ? next.calls.findIndex((c) => c.id === id) : next.calls.findIndex((c) => c.id.startsWith('anon-'))
      if (at >= 0) next.calls = next.calls.filter((_, i) => i !== at)
      break
    }
    case 'approval/asked': {
      opened()
      const call = next.calls.find((c) => c.id === d.callId)
      next.approvals = [...next.approvals, { id: String(d.id ?? ''), tool: call?.tool ?? str(d.toolName), want: wantOf(call?.detail) }]
      break
    }
    case 'approval/decided':
      next.approvals = next.approvals.filter((a) => a.id !== String(d.id ?? ''))
      break
    case 'turn/end':
      next.open = false
      next.calls = []
      next.approvals = []
      next.ended = turnEndView(d.reason)
      break
    default:
      break // 别的事件（request/header、compaction、job……）只说明她还在，更新 at
  }
  if (!state || !sameView(liveView(prev), liveView(next))) next.since = iso(t)
  return next
}

// ───────────────────────── 订阅（有状态的壳） ─────────────────────────

/** DSH 的 Session：id 是 getter（header.id），老版本可能只有 header */
export function sessionIdOf(session) {
  const id = session?.id ?? session?.header?.id
  return typeof id === 'string' && id ? id : null
}

/**
 * 只看鱼的会话的事件，维护她的实时状态。
 * bili-whale 1.x 私信、刷 B 站各一个会话，可能同时在动：每个会话各记各的，显示时
 * 先挑在等老大的，再挑正在忙的（排在前面的优先，私信在最前），都没在忙就给最后有动静的那个。
 * @param {object} options
 * @param {() => string|string[]|null} options.sessionId 鱼现在的会话 id，可以给好几个（见 lib/whale.js；没有就 DEFAULT_FISH_SESSION）
 * @param {(id: string) => string|null} [options.agentStatus] DSH agents 服务里这个会话的 agent 状态（'idle' / 'running'），拿不到 null
 * @param {() => number} [options.now]
 * @param {(msg: string) => void} [options.log]
 * @returns {{ handle(session, event): boolean, snapshot(): object|null, disable(): void }}
 */
export function makeLiveWatcher({ sessionId, agentStatus = () => null, now = Date.now, log = () => {} } = {}) {
  let ids = null
  let checkedAt = -Infinity
  const states = new Map() // 会话 id → reduceLive 的状态
  let disabled = false

  function currentIds(t) {
    if (ids === null || t - checkedAt >= SESSION_REFRESH_MS) {
      checkedAt = t
      let next = []
      try { next = [sessionId?.() ?? []].flat().filter(Boolean) } catch {}
      if (!next.length) next = [DEFAULT_FISH_SESSION]
      if (ids !== null && !next.some((id) => ids.includes(id))) log(`鱼换会话了：${ids[0]} → ${next[0]}，实时状态从头记`)
      ids = next
      for (const id of states.keys()) if (!ids.includes(id)) states.delete(id)
    }
    return ids
  }

  return {
    /** session/event 的监听器：不是鱼的会话就跳过；绝不往 DSH 里抛错 */
    handle(session, event) {
      if (disabled) return false
      try {
        const t = now()
        const id = sessionIdOf(session)
        if (!id || !currentIds(t).includes(id)) return false
        states.set(id, reduceLive(states.get(id) ?? null, event, t))
        return true
      } catch {
        return false
      }
    },
    /** status 里的 fish.live；还没见过事件（DSH 刚启动、没有这个事件）或订阅失败 → null */
    snapshot() {
      if (disabled) return null
      const t = now()
      const seen = []
      for (const id of currentIds(t)) {
        let state = states.get(id)
        if (!state) continue
        // 漏了 turn/end（DSH 退出时被打断等）：agent 已经 idle 了还显示在干活，就当这一轮结束了
        if (state.open) {
          let status = null
          try { status = agentStatus?.(id) ?? null } catch {}
          if (status === 'idle') {
            state = reduceLive(state, { type: 'turn/end', time: Date.parse(state.at), data: { reason: { kind: 'aborted' } } }, t)
            states.set(id, state)
          }
        }
        seen.push(state)
      }
      if (!seen.length) return null
      const open = seen.filter((s) => s.open)
      const shown = open.find((s) => liveView(s).phase === 'waiting') ?? open[0]
        ?? seen.reduce((a, b) => (Date.parse(b.at) > Date.parse(a.at) ? b : a))
      return liveView(shown)
    },
    disable() { disabled = true; states.clear() },
  }
}
