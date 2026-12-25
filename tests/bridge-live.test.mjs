/**
 * 桥插件实时状态（fish.live）的测试：
 * - lib/live.js 的纯函数：classifyCall（一次工具调用 → phase / detail）、maskSecrets、stripPaths、reduceLive（事件序列 → 状态）
 * - makeLiveWatcher：只看鱼的会话、跟着 whale-session.json 换会话、agent 已经 idle 时兜底
 * - lib/index.js：用假的 DSH ctx（on / effect）订阅会话事件，status 里带上 fish.live；订阅不上时不带、不报错
 * 事件替身在 tests/fixtures/dsh-session-events.mjs，形状照 DSH dsh-v0.2.1-rc.3（来源文件写在那份的开头）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { session, events, FISH, WIN, BILI_MJS, BV } from './fixtures/dsh-session-events.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LIB = path.resolve(HERE, '..', 'windows', 'dsh-desk-fish-bridge', 'lib')
const {
  classifyCall, maskSecrets, stripPaths, baseName, clip, reduceLive, liveView, makeLiveWatcher, sessionIdOf,
  LIVE_PHASES, DEFAULT_FISH_SESSION, SESSION_REFRESH_MS, DETAIL_MAX,
} = await import(path.join(LIB, 'live.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

const pwsh = (command) => JSON.stringify({ description: 'Run command', command })
const view = (state) => { const v = liveView(state); return v && { phase: v.phase, tool: v.tool, detail: v.detail } }
const fold = (list, state = null) => list.reduce((s, e) => reduceLive(s, e), state)

// ───────── classifyCall ─────────

test('classifyCall：她的命令和工具 → phase / tool / detail（表）', () => {
  const table = [
    // 看视频：bili.mjs 的 debrief / video / watch-video / subtitles / comments / search / feed
    ['pwsh', pwsh(`cd ${WIN}\\.dsh\\plugins\\dsh-bili-whale\\tools; node bili.mjs debrief ${BV} --bucket 30 --top 5`), 'watching', 'bili.mjs debrief', `在看 ${BV}`],
    ['pwsh', pwsh(`node "${BILI_MJS}" video ${BV}`), 'watching', 'bili.mjs video', `在看 ${BV}`],
    ['pwsh', pwsh(`node bili.mjs watch-video ${BV} 3x3`), 'watching', 'bili.mjs watch-video', `在看 ${BV} 的画面`],
    ['pwsh', pwsh(`node bili.mjs frames ${BV}`), 'watching', 'bili.mjs frames', `在看 ${BV} 的画面`],
    ['pwsh', pwsh(`node bili.mjs subtitles ${BV} --print 40`), 'watching', 'bili.mjs subtitles', `在看 ${BV} 的字幕`],
    ['pwsh', pwsh(`node bili.mjs comments ${BV} --sort hot`), 'watching', 'bili.mjs comments', `在看 ${BV} 的评论`],
    ['pwsh', pwsh('node bili.mjs search 我的世界 建筑'), 'watching', 'bili.mjs search', '在 B 站搜视频'],
    ['pwsh', pwsh('node bili.mjs debrief'), 'watching', 'bili.mjs debrief', '在看视频'],
    ['video_watch', JSON.stringify({ bvid: BV }), 'watching', 'video_watch', `在看 ${BV}`],
    ['video_frames', '{}', 'watching', 'video_frames', '在看视频'],
    ['read_image', JSON.stringify({ file_path: `${WIN}\\.dsh\\shots\\grid-${BV}-3x3.jpg` }), 'watching', 'read_image', `在看 ${BV} 的画面`],
    // 画图、调研
    ['pwsh', pwsh(`node "${WIN}\\.desk-fish\\tools\\draw.mjs" "趴在书桌上睡着，旁边一杯热可可"`), 'drawing', 'draw.mjs', '在画：趴在书桌上睡着，旁边一杯热可可'],
    ['pwsh', pwsh('node ~/.desk-fish/tools/draw.mjs doctor'), 'working', 'draw.mjs doctor', '在检查画图工具'],
    ['pwsh', pwsh(`node ${WIN}\\.desk-fish\\tools\\claude-task.mjs research "帮我装个 PDF 翻译的技能" --from ${WIN}\\.dsh\\shots\\subs\\${BV}-debrief.txt`), 'researching', 'claude-task.mjs research', '在调研：帮我装个 PDF 翻译的技能'],
    ['pwsh', pwsh('node claude-task.mjs apply 20261105-a1 --only 1'), 'researching', 'claude-task.mjs apply', '在按方案装东西'],
    // 回话：挂件来信（inbox/）、写 聊天原文.md
    ['read', JSON.stringify({ file_path: `${WIN}\\.desk-fish\\inbox\\3f9c2a7b1d4e8f06.json` }), 'replying', 'read', '在看老大的挂件留言'],
    ['pwsh', pwsh(`Remove-Item ${WIN}\\.desk-fish\\inbox\\3f9c2a7b1d4e8f06.json`), 'replying', 'pwsh', '在看老大的挂件留言'],
    ['edit', JSON.stringify({ file_path: `${WIN}\\.bili-ai\\notebooks\\聊天原文.md`, old_string: 'a', new_string: 'b' }), 'replying', 'edit', '在写回复'],
    ['pwsh', pwsh(`Add-Content -Path "${WIN}\\.bili-ai\\notebooks\\聊天原文.md" -Value $block -Encoding utf8`), 'replying', 'pwsh', '在写回复'],
    ['pwsh', pwsh(`Get-Content "${WIN}\\.bili-ai\\notebooks\\聊天原文.md" -Tail 30`), 'working', 'pwsh', '在跑 Get-Content'],
    ['read', JSON.stringify({ file_path: `${WIN}\\.bili-ai\\notebooks\\聊天原文.md` }), 'working', 'read', '在翻 聊天原文.md'],
    // 发东西：bili.mjs 的 comment / dm / dynamic
    ['pwsh', pwsh(`node bili.mjs comment ${BV} "这个红石机关好厉害"`), 'posting', 'bili.mjs comment', `在给 ${BV} 写评论`],
    ['pwsh', pwsh('node bili.mjs dm "老大晚安"'), 'posting', 'bili.mjs dm', '在给老大发私信'],
    // bili-whale 1.x 新加的命令
    ['pwsh', pwsh('node bili.mjs dm-batch --file a.json --go'), 'posting', 'bili.mjs dm-batch', '在给老大发私信'],
    ['pwsh', pwsh(`node bili.mjs motion ${BV}`), 'watching', 'bili.mjs motion', `在看 ${BV} 的画面`],
    ['pwsh', pwsh('node bili.mjs stickers list'), 'working', 'bili.mjs stickers', '在挑表情包'],
    ['pwsh', pwsh(`node bili.mjs dynamic post ${WIN}\\.dsh\\whale-work\\post.txt`), 'posting', 'bili.mjs dynamic', '在发动态'],
    ['pwsh', pwsh('node bili.mjs dynamic check 1234567890'), 'working', 'bili.mjs dynamic', '在看动态'],
    ['pwsh', pwsh(`node bili.mjs dynamic-image --pic ${WIN}\\.dsh\\whale-work\\draw\\a.png`), 'posting', 'bili.mjs dynamic-image', '在发图文动态'],
    ['pwsh', pwsh('node bili.mjs danmaku send 22603245 "晚上好"'), 'posting', 'bili.mjs danmaku', '在发弹幕'],
    // 等你
    ['ask_user_question', JSON.stringify({ questions: [{ question: '要装吗？' }] }), 'waiting', 'ask_user_question', '在等你回答'],
    // 别的活
    ['pwsh', pwsh('node bili.mjs diary log watch --note "看了 MC"'), 'working', 'bili.mjs diary', '在记小本本'],
    ['pwsh', pwsh('node bili.mjs quota status'), 'working', 'bili.mjs quota', '在跑 bili.mjs quota'],
    ['pwsh', pwsh(`node ${WIN}\\scripts\\tidy-notes.mjs --dry`), 'working', 'pwsh', '在跑 tidy-notes.mjs'],
    ['pwsh', pwsh('git status'), 'working', 'pwsh', '在跑 git'],
    ['pwsh', pwsh('Get-ChildItem a | Select-Object -First 3'), 'working', 'pwsh', '在跑命令'],
    ['read', JSON.stringify({ file_path: `${WIN}\\.dsh\\whale-diary.md` }), 'working', 'read', '在翻日记'],
    ['write', JSON.stringify({ file_path: `${WIN}\\.dsh\\whale-diary-private.md`, content: '……' }), 'working', 'write', '在写日记'],
    ['write', JSON.stringify({ file_path: `${WIN}\\.bili-ai\\notebooks\\老大.md`, content: '……' }), 'working', 'write', '在写 老大.md'],
    ['web_fetch', JSON.stringify({ url: 'https://www.bilibili.com/video/x?token=abc' }), 'working', 'web_fetch', '在看网页 www.bilibili.com'],
    ['grep', JSON.stringify({ pattern: 'SESSDATA', path: WIN }), 'working', 'grep', '在翻找内容'],
    ['some_plugin_tool', '{}', 'working', 'some_plugin_tool', '在用 some_plugin_tool'],
    ['pwsh', 'not json', 'working', 'pwsh', '在跑命令'],
  ]
  for (const [name, args, phase, tool, detail] of table) {
    assert.deepEqual(classifyCall(name, args), { phase, tool, detail }, `${name} ${args}`)
  }
  for (const silent of ['todo_write', 'update_goal', 'exit_plan_mode']) assert.equal(classifyCall(silent, '{}').phase, null, silent)
  assert.deepEqual(classifyCall('', '{}'), { phase: 'working', tool: null, detail: null })
  assert.deepEqual(classifyCall(undefined), { phase: 'working', tool: null, detail: null })
})

test('classifyCall：detail 里不出现完整路径和密钥，按码点截断', () => {
  const secrets = [
    `$env:GEMINI_API_KEY="AIzaSyD0123456789abcdefghijklmnop"; node ${WIN}\\.desk-fish\\tools\\draw.mjs "趴着睡 token=abc123"`,
    'node draw.mjs "用 sk-abcdefghijklmnopqrst 画一只鱼"',
    `node claude-task.mjs research "装 ${WIN}\\Downloads\\secret-plan\\skill.zip 里的东西"`,
  ]
  for (const command of secrets) {
    const { detail } = classifyCall('pwsh', pwsh(command))
    assert.ok(!/AIza[0-9A-Za-z]|abc123|sk-[a-z]{5}|C:\\|Users/.test(detail), `${command} → ${detail}`)
  }
  assert.equal(classifyCall('pwsh', pwsh('node draw.mjs "趴着睡 token=abc123"')).detail, '在画：趴着睡 token=***')
  assert.equal(classifyCall('pwsh', pwsh(`node claude-task.mjs research "装 ${WIN}\\Downloads\\skill.zip 里的东西"`)).detail, '在调研：装 skill.zip 里的东西')
  const long = classifyCall('pwsh', pwsh(`node draw.mjs "${'🐳'.repeat(60)}"`)).detail
  assert.equal(long, `在画：${'🐳'.repeat(24)}…`, '参数里摘的那段最多 24 个字')
  assert.ok(Array.from(long).length <= DETAIL_MAX + 1)
  const big = JSON.stringify({ file_path: `${WIN}\\.bili-ai\\notebooks\\聊天原文.md`, content: 'x'.repeat(300 * 1024) })
  assert.deepEqual(classifyCall('write', big), { phase: 'replying', tool: 'write', detail: '在写回复' }, '超大的 arguments 只从开头摘 file_path')
})

test('maskSecrets / stripPaths / baseName / clip', () => {
  const masked = maskSecrets('curl -H "Authorization: Bearer abc.def" -H "X-Desk-Fish-Key: Zm9vYmFy" "https://x/?access_token=123&a=1" --cookie SESSDATA=xyz --api-key sk-abcdefghijklmn')
  for (const leak of ['abc.def', 'Zm9vYmFy', '=123', 'xyz', 'sk-abcdefghijklmn']) assert.ok(!masked.includes(leak), `${leak} 漏了：${masked}`)
  assert.ok(masked.includes('a=1'), '不是密钥的参数不动')
  assert.equal(maskSecrets('Cookie: SESSDATA=abc; bili_jct=def; buvid3=x'), 'Cookie: ***; bili_jct=***; buvid3=x')
  assert.equal(maskSecrets('-ApiKey 123abc -Name 鱼'), '-ApiKey *** -Name 鱼')
  assert.equal(maskSecrets('ghp_0123456789abcdefghijABCDEFGHIJ'), '***')
  assert.equal(maskSecrets('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N'), '***')
  assert.equal(maskSecrets('k 0123456789abcdef0123456789abcdef01 x'), 'k *** x', '32 位以上带数字的长串')
  assert.equal(maskSecrets(`看 ${BV} 和 frames-${BV}.txt`), `看 ${BV} 和 frames-${BV}.txt`, 'BV 号不打码')
  assert.equal(stripPaths(`看 ${WIN}\\a\\b.png 和 /Users/x/c.jpg、~/d/e.txt、%USERPROFILE%\\f\\g.md，还有 1/2 和 A/B`), '看 b.png 和 c.jpg、e.txt、g.md，还有 1/2 和 A/B')
  assert.equal(baseName(`${WIN}\\.desk-fish\\tools\\draw.mjs`), 'draw.mjs')
  assert.equal(baseName('/Users/x/y/'), 'y')
  assert.equal(baseName(''), '')
  assert.equal(clip('  鱼鱼鱼  ', 2), '鱼鱼…')
})

// ───────── reduceLive ─────────

test('reduceLive：一次醒来——想 → 挑视频 → 看视频 → 想 → 发评论 → 结束；since 只在显示变了时动，at 每条都更新', () => {
  const e = events()
  let s = null
  const step = (event) => { s = reduceLive(s, event); return s }
  step(e.turnStart())
  assert.deepEqual(view(s), { phase: 'thinking', tool: null, detail: null })
  const thinkingSince = s.since
  step(e.userMessage())
  step(e.stepStart())
  step(e.requestHeader())
  assert.equal(s.since, thinkingSince, '还在想，since 不动')
  assert.equal(s.at, new Date(e.now()).toISOString(), 'at 跟着最后一条事件')
  step(e.pwsh('call_1', 'node bili.mjs feed 我的世界 --n 6'))
  assert.deepEqual(view(s), { phase: 'watching', tool: 'bili.mjs feed', detail: '在挑视频看' })
  step(e.toolResult('call_1'))
  assert.equal(view(s).phase, 'thinking')
  step(e.pwsh('call_2', `node bili.mjs debrief ${BV}`))
  const watchSince = s.since
  assert.equal(watchSince, new Date(e.now()).toISOString())
  assert.deepEqual(view(s), { phase: 'watching', tool: 'bili.mjs debrief', detail: `在看 ${BV}` })
  step(e.stepEnd())
  assert.equal(s.since, watchSince)
  step(e.toolResult('call_2', '字幕……'))
  step(e.stepStart(1, 2))
  step(e.pwsh('call_3', `node bili.mjs comment ${BV} "好厉害"`))
  assert.deepEqual(view(s), { phase: 'posting', tool: 'bili.mjs comment', detail: `在给 ${BV} 写评论` })
  step(e.toolResult('call_3'))
  step(e.turnEnd({ kind: 'completed' }))
  assert.deepEqual(view(s), { phase: 'idle', tool: null, detail: null })
  assert.deepEqual(Object.keys(liveView(s)), ['phase', 'tool', 'detail', 'since', 'at'])
  assert.ok(LIVE_PHASES.includes(liveView(s).phase))
})

test('reduceLive：同时在跑两个工具，结果按 message.source.callId 对上；还有在跑的就显示它', () => {
  const e = events()
  const s1 = fold([e.turnStart(), e.pwsh('a', `node bili.mjs debrief ${BV}`), e.pwsh('b', 'node draw.mjs "看视频的我"')])
  assert.equal(view(s1).phase, 'drawing', '显示最后开始的那个')
  // tool/result 的 data 里没有 callId，只在 message.source.callId（和 toolCallId）
  const result = e.toolResult('b')
  assert.equal(result.data.callId, undefined)
  const s2 = reduceLive(s1, result)
  assert.deepEqual(view(s2), { phase: 'watching', tool: 'bili.mjs debrief', detail: `在看 ${BV}` })
  const s3 = reduceLive(s2, e.toolResult('not-mine'))
  assert.equal(view(s3).phase, 'watching', '对不上的结果不动')
  assert.equal(view(reduceLive(s3, e.toolResult('a'))).phase, 'thinking')
  // todo_write 这类不改显示
  const s4 = fold([e.toolCall('t', 'todo_write', { todos: [] })], s3)
  assert.equal(view(s4).phase, 'watching')
})

test('reduceLive：问问题、等审批 → waiting；批完回到在跑的工具', () => {
  const e = events()
  const asked = fold([e.turnStart(), e.toolCall('q', 'ask_user_question', { questions: [] })])
  assert.deepEqual(view(asked), { phase: 'waiting', tool: 'ask_user_question', detail: '在等你回答' })
  assert.equal(view(reduceLive(asked, e.toolResult('q'))).phase, 'thinking')

  const running = fold([e.pwsh('c', 'node bili.mjs dm "晚安"')], reduceLive(asked, e.toolResult('q')))
  const approval = reduceLive(running, e.approvalAsked('ap1', 'pwsh', 'c'))
  assert.deepEqual(view(approval), { phase: 'waiting', tool: 'bili.mjs dm', detail: '在等你批准（bili.mjs dm）' })
  assert.equal(liveView(approval).want, '给老大发私信', '挂件照着跟老大说')
  const decided = reduceLive(approval, e.approvalDecided('ap1'))
  assert.ok(!('want' in liveView(decided)), '批完就不带了')
  assert.deepEqual(view(decided), { phase: 'posting', tool: 'bili.mjs dm', detail: '在给老大发私信' })
  const noCall = reduceLive(decided, e.approvalAsked('ap2', 'web_fetch'))
  assert.equal(view(noCall).detail, '在等你批准（web_fetch）')
  assert.ok(!('want' in liveView(noCall)), '对不上是哪次调用')
  const wants = (name, args) => liveView(fold([e.turnStart(), e.toolCall('w', name, args), e.approvalAsked('ap3', name, 'w')])).want
  assert.equal(wants('edit', { file_path: 'C:\\Users\\x\\.bili-ai\\notebooks\\聊天原文.md' }), '给老大回话')
  assert.equal(wants('edit', { file_path: 'C:\\x\\老大.md' }), '改 老大.md')
  assert.equal(wants('web_search', { query: '番茄钟' }), '去网上查：番茄钟')
})

test('reduceLive：turn/end 的 reason.kind → idle / error；漏了 turn/start 也认得出在干活', () => {
  const e = events()
  const base = [e.turnStart(), e.pwsh('x', 'git status')]
  assert.deepEqual(view(fold([...base, e.turnEnd({ kind: 'error', error: { message: '429 Too Many Requests: https://api…', code: 'RATE_LIMIT' } })])),
    { phase: 'error', tool: null, detail: '这一轮出错了（RATE_LIMIT）' }, '只带错误码，不带原文')
  assert.equal(view(fold([...base, e.turnEnd({ kind: 'error', error: { message: 'x', code: 'UNKNOWN' } })])).detail, '这一轮出错了')
  assert.equal(view(fold([...base, e.turnEnd({ kind: 'max-tokens' })])).phase, 'error')
  for (const kind of ['completed', 'aborted', 'blocked', 'interrupted', 'something-new']) {
    assert.equal(view(fold([...base, e.turnEnd({ kind })])).phase, 'idle', kind)
  }
  assert.equal(view(fold([e.turnStart(), e.turnEnd({ kind: 'error', error: { code: 'X' } }), e.turnStart()])).phase, 'thinking', '新一轮清掉出错')
  // 桥起来的时候她正在回合中间：第一条就是 tool/call
  assert.equal(view(fold([e.pwsh('y', 'node draw.mjs "鱼"')])).phase, 'drawing')
  assert.equal(view(fold([e.stepStart()])).phase, 'thinking')
  // 回合外的杂事件只更新 at
  const idle = fold([...base, e.turnEnd()])
  const later = reduceLive(idle, e.requestHeader())
  assert.equal(view(later).phase, 'idle')
  assert.equal(later.since, idle.since)
  assert.notEqual(later.at, idle.at)
  assert.equal(reduceLive(idle, null), idle)
  assert.equal(reduceLive(idle, { data: {} }), idle)
})

// ───────── makeLiveWatcher ─────────

function watcher({ id = FISH, status = null } = {}) {
  const box = { id, status, now: Date.parse('2026-11-07T06:00:00.000Z'), logs: [] }
  const w = makeLiveWatcher({ sessionId: () => box.id, agentStatus: () => box.status, now: () => box.now, log: (m) => box.logs.push(m) })
  return { w, box }
}

test('makeLiveWatcher：只看鱼的会话；没见过事件是 null', () => {
  const { w } = watcher()
  const e = events()
  assert.equal(w.snapshot(), null)
  assert.equal(w.handle(session('someone-else'), e.turnStart()), false)
  assert.equal(w.handle(session('subagent-1', { origin: 'subagent', parentSession: FISH }), e.pwsh('s', 'git log')), false, '子代理的会话也不算')
  assert.equal(w.snapshot(), null)
  assert.equal(w.handle(session(FISH), e.turnStart()), true)
  assert.equal(w.handle({ header: { id: FISH } }, e.pwsh('c', `node bili.mjs debrief ${BV}`)), true, '只有 header 的老形状也认')
  assert.equal(w.snapshot().detail, `在看 ${BV}`)
  assert.equal(w.handle(null, e.turnStart()), false)
  assert.equal(w.handle(session(FISH), undefined), true, '坏事件不抛错')
  assert.equal(sessionIdOf(session('a')), 'a')
  assert.equal(sessionIdOf({}), null)
})

test('makeLiveWatcher：bili-whale 换会话（whale-session.json 的 id 变了）就跟着换，旧会话的事件不再算', () => {
  const { w, box } = watcher()
  const e = events()
  w.handle(session(FISH), e.turnStart())
  w.handle(session(FISH), e.pwsh('c', `node bili.mjs debrief ${BV}`))
  assert.equal(w.snapshot().phase, 'watching')
  box.id = '7b1c2d3e-0000-4000-8000-000000000001'
  box.now += SESSION_REFRESH_MS - 1
  assert.equal(w.snapshot().phase, 'watching', '没到重读时间')
  box.now += 1
  assert.equal(w.snapshot(), null, '换了会话：从头记')
  assert.ok(box.logs.some((m) => m.includes('鱼换会话了') && m.includes(box.id)))
  assert.equal(w.handle(session(FISH), e.pwsh('d', 'node draw.mjs "鱼"')), false, '旧会话的事件不算了')
  assert.equal(w.handle(session(box.id), e.turnStart()), true)
  assert.equal(w.snapshot().phase, 'thinking')
})

test('makeLiveWatcher：没有 whale-session.json 用 bili-whale 默认的会话 id；sessionId 抛错也一样', () => {
  const nul = makeLiveWatcher({ sessionId: () => null })
  assert.equal(nul.handle(session(DEFAULT_FISH_SESSION), events().turnStart()), true)
  const bad = makeLiveWatcher({ sessionId: () => { throw new Error('读不了') } })
  assert.equal(bad.handle(session(DEFAULT_FISH_SESSION), events().turnStart()), true)
})

test('makeLiveWatcher：漏了 turn/end、agent 已经 idle → 当这一轮结束了；running / 拿不到就照旧；disable 以后一直 null', () => {
  const { w, box } = watcher()
  const e = events()
  w.handle(session(FISH), e.turnStart())
  w.handle(session(FISH), e.pwsh('c', 'node claude-task.mjs research "装个技能"'))
  box.status = 'running'
  assert.equal(w.snapshot().phase, 'researching')
  box.status = null
  assert.equal(w.snapshot().phase, 'researching', 'agents 服务拿不到就信事件')
  const at = w.snapshot().at
  box.status = 'idle'
  const fixed = w.snapshot()
  assert.equal(fixed.phase, 'idle')
  assert.equal(fixed.at, at, '兜底不算新事件')
  box.status = 'running'
  assert.equal(w.snapshot().phase, 'idle', '改过的就留着，等下一次 turn/start')
  w.disable()
  assert.equal(w.snapshot(), null)
  assert.equal(w.handle(session(FISH), e.turnStart()), false)
})

// ───────── 插件：status 里的 fish.live ─────────

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-live-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

/** 在临时目录里 apply 插件。ctxExtra 盖到假 ctx 上（on / effect / agents）。 */
function mount(t, ctxExtra = {}, { sessionFile = { id: FISH, startedAt: 1 } } = {}) {
  const home = tmpdir(t)
  const H = { fish: path.join(home, 'desk-fish'), dsh: path.join(home, 'dsh'), bili: path.join(home, 'bili') }
  fs.mkdirSync(H.dsh, { recursive: true })
  if (sessionFile) fs.writeFileSync(path.join(H.dsh, 'whale-session.json'), JSON.stringify(sessionFile))
  const saved = { DESK_FISH_HOME: process.env.DESK_FISH_HOME, DSH_HOME: process.env.DSH_HOME, BILI_AI_HOME: process.env.BILI_AI_HOME }
  Object.assign(process.env, { DESK_FISH_HOME: H.fish, DSH_HOME: H.dsh, BILI_AI_HOME: H.bili })
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')))
  const routes = {}
  const listeners = {}
  const cleanups = []
  const ctx = {
    webServer: { register(spec) { routes[spec.path] = spec; return () => {} } },
    sessionController: { prompt: async () => ({ ok: true }) },
    connection: {},
    get(name) { return this[name] },
    // 和 cordis 一样：effect 马上执行，返回的清理函数先收着
    effect(fn) { const off = fn(); if (typeof off === 'function') cleanups.push(off) },
    on(name, cb) { (listeners[name] ??= []).push(cb); return () => { listeners[name] = listeners[name].filter((x) => x !== cb) } },
    ...ctxExtra,
  }
  plugin.apply(ctx)
  H.key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  const emit = (s, e) => { for (const cb of listeners['session/event'] ?? []) cb(s, e) }
  return { routes, H, logs, listeners, emit, dispose: () => cleanups.splice(0).forEach((f) => f()) }
}

async function status(routes, key) {
  const req = Readable.from([])
  req.method = 'GET'
  req.url = '/desk-fish/status'
  req.headers = { host: '127.0.0.1:57544', 'x-desk-fish-key': key }
  const res = { headersSent: false, status: 0, chunks: [] }
  res.writeHead = (code) => { res.status = code; res.headersSent = true }
  res.end = (s) => { if (s !== undefined) res.chunks.push(String(s)) }
  await routes['/desk-fish/status'].handler(req, res)
  return { status: res.status, body: JSON.parse(res.chunks.join('')) }
}

const OLD_FISH_KEYS = ['name', 'state', 'lastLog', 'night', 'sessionId']

test('/desk-fish/status：订阅上了、见过鱼的会话事件才带 fish.live；旧字段一个不变', async (t) => {
  const { routes, H, logs, listeners, emit, dispose } = mount(t)
  assert.equal(listeners['session/event']?.length, 1, '在 apply 里订阅了 session/event')
  assert.ok(logs.some((s) => s.includes('已订阅会话事件')))
  const before = await status(routes, H.key)
  assert.equal(before.status, 200)
  assert.deepEqual(Object.keys(before.body.fish), OLD_FISH_KEYS, '还没见过事件：不带 live')

  const e = events(Date.now() - 10_000)
  emit(session('someone-else'), e.turnStart())
  assert.deepEqual(Object.keys((await status(routes, H.key)).body.fish), OLD_FISH_KEYS, '别的会话不算')
  emit(session(FISH), e.turnStart())
  emit(session(FISH), e.pwsh('call_1', `node bili.mjs debrief ${BV}`))
  const during = (await status(routes, H.key)).body
  assert.deepEqual(Object.keys(during.fish), [...OLD_FISH_KEYS, 'live'])
  assert.deepEqual(Object.keys(during), Object.keys(before.body), '顶层字段也不变')
  assert.equal(during.fish.state, before.body.fish.state, 'fish.state 还是原来的猜法')
  assert.deepEqual({ ...during.fish.live, since: null, at: null }, { phase: 'watching', tool: 'bili.mjs debrief', detail: `在看 ${BV}`, since: null, at: null })
  assert.equal(during.fish.live.since, new Date(e.now()).toISOString())

  emit(session(FISH), e.toolResult('call_1'))
  emit(session(FISH), e.turnEnd())
  assert.equal((await status(routes, H.key)).body.fish.live.phase, 'idle', '回合结束也带着（挂件看到 idle 走旧逻辑）')
  assert.ok(!fs.readdirSync(H.fish).some((f) => /live/i.test(f)), '只放内存，不写盘')

  dispose()
  assert.equal(listeners['session/event'].length, 0, 'ctx.effect 收走了订阅')
})

test('/desk-fish/status：whale-session.json 换了会话 id，live 跟着换', async (t) => {
  const { routes, H, emit } = mount(t)
  const e = events(Date.now() - 10_000)
  emit(session(FISH), e.turnStart())
  assert.equal((await status(routes, H.key)).body.fish.live.phase, 'thinking')
  const next = '9d3c0e5a-1111-4222-8333-444455556666'
  fs.writeFileSync(path.join(H.dsh, 'whale-session.json'), JSON.stringify({ id: next, startedAt: 2, rotatedFrom: FISH }))
  await new Promise((r) => setTimeout(r, SESSION_REFRESH_MS + 50))
  const rotated = (await status(routes, H.key)).body
  assert.equal(rotated.fish.sessionId, next)
  assert.equal(rotated.fish.live, undefined, '新会话还没事件')
  emit(session(next), e.pwsh('c', 'node draw.mjs "新的一天"'))
  assert.equal((await status(routes, H.key)).body.fish.live.phase, 'drawing')
})

test('/desk-fish/status：agents 服务说鱼的 agent 已经 idle，就不再显示在干活', async (t) => {
  const agents = { status: 'running', get(id) { return id === FISH ? { status: this.status } : undefined } }
  const { routes, H, emit } = mount(t, { agents })
  const e = events(Date.now() - 10_000)
  emit(session(FISH), e.turnStart())
  emit(session(FISH), e.pwsh('c', 'node claude-task.mjs research "装个技能"'))
  assert.equal((await status(routes, H.key)).body.fish.live.phase, 'researching')
  agents.status = 'idle'
  assert.equal((await status(routes, H.key)).body.fish.live.phase, 'idle')
})

test('/desk-fish/status：DSH 没有 ctx.on、on 抛错都不影响路由，status 不带 live；没有 ctx.effect 就直接订阅', async (t) => {
  for (const [what, extra] of [
    ['没有 on', { on: undefined }],
    ['on 抛错', { on() { throw new Error('unknown event session/event') } }],
    ['没有 effect（直接订阅）', { effect: undefined }],
  ]) {
    await t.test(what, async (tt) => {
      const { routes, H, logs, emit } = mount(tt, extra)
      emit(session(FISH), events(Date.now()).turnStart())
      const r = await status(routes, H.key)
      assert.equal(r.status, 200)
      if (what.startsWith('没有 effect')) assert.equal(r.body.fish.live.phase, 'thinking')
      else {
        assert.deepEqual(Object.keys(r.body.fish), OLD_FISH_KEYS)
        assert.ok(logs.some((s) => s.includes('订阅不了会话事件')), logs.join('\n'))
      }
      for (const p of ['/desk-fish/chat', '/desk-fish/life', '/desk-fish/plans', '/desk-fish/say', '/desk-fish/restart']) assert.ok(routes[p], p)
    })
  }
})
