#!/usr/bin/env node
/**
 * 本地预览手机页：用 node:http 把桥插件挂起来（假的 DSH ctx），在 Mac 浏览器里过目 /desk-fish/phone。
 *
 *   node windows/dsh-desk-fish-bridge/scripts/phone-dev.mjs                 临时目录里造一套样例数据，key 固定 dev
 *   node windows/dsh-desk-fish-bridge/scripts/phone-dev.mjs --home <目录>   用这个目录当用户目录（<目录>/.dsh、.bili-ai、.desk-fish）
 *   node windows/dsh-desk-fish-bridge/scripts/phone-dev.mjs --port 8788     默认 127.0.0.1:8787
 *
 * 打印 http://127.0.0.1:8787/desk-fish/phone#k=dev，浏览器打开即可。
 * 假 ctx：webServer.register 收集路由、按路径分发；sessionController.prompt 只打印，5 秒后假装她回了一句
 * （把 inbox 里的来信写进 聊天原文.md 的「挂件」块再删掉），页面上能看到「送到了，等她回 → 她回了」。
 * 不联网（天气没配置），不碰家目录。只是开发用，不装到 Windows。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const KNOWN = { '--home': 1, '--port': 1, '--help': 0, '-h': 0 }
function die(msg, code = 1) { console.error('✗ ' + msg); process.exit(code) }
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (!Object.hasOwn(KNOWN, a)) die(`不认识的参数「${a}」。只认：--home <目录>、--port <端口>、--help`, 2)
  if (KNOWN[a]) {
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('-')) die(`${a} 后面要跟一个值`, 2)
    i++
  }
}
const arg = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined }
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法：node windows/dsh-desk-fish-bridge/scripts/phone-dev.mjs [--home <目录>] [--port 8787]')
  process.exit(0)
}
const PORT = Number(arg('--port') ?? 8787)
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) die('--port 要是 1–65535 的整数', 2)

// ───────────────────────── 样例数据 ─────────────────────────

const pad = (n) => String(n).padStart(2, '0')
const localStamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const ago = (ms) => new Date(Date.now() - ms)
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR

function sampleHome(root) {
  const dsh = path.join(root, '.dsh'), bili = path.join(root, '.bili-ai'), fish = path.join(root, '.desk-fish')
  fs.mkdirSync(path.join(bili, 'notebooks'), { recursive: true })
  fs.mkdirSync(path.join(dsh, 'whale-work'), { recursive: true })
  fs.mkdirSync(fish, { recursive: true })
  const t3 = ago(3 * MIN), t50 = ago(50 * MIN), t2h = ago(2 * HOUR), y = ago(DAY + 2 * HOUR), old = ago(3 * DAY)

  fs.writeFileSync(path.join(dsh, 'whale-log.jsonl'), [
    { at: old.toISOString(), kind: 'morning', note: `${hm(old)}；搜缺氧更新，看 DroidDeck 新版演示；没叼，留候补` },
    { at: y.toISOString(), kind: 'night', note: `${hm(y)}；逛热门，看 MC 建筑 BV1o1xC6DEAa；自评一条；日记补` },
    { at: t2h.toISOString(), kind: 'night', note: `${hm(t2h)} 觉：只写日记不看不发` },
    { at: t3.toISOString(), kind: 'night', note: `${hm(t3)}；搜智能家居，看张超人 4000 全屋智能（9:58）；没叼，留备查` },
  ].map((o) => JSON.stringify(o)).join('\n') + '\n')
  fs.writeFileSync(path.join(dsh, 'whale-night.json'), JSON.stringify({
    window: '18:00–20:00', atText: localStamp(new Date(Date.now() + 2 * HOUR)), wakes: 3, fired: false,
    startsAt: Date.now() - HOUR, endsAt: Date.now() + 2 * HOUR,
  }, null, 2))
  fs.writeFileSync(path.join(dsh, 'whale-session.json'), JSON.stringify({ id: 'bili-whale', startedAt: Date.now() - DAY }))
  fs.writeFileSync(path.join(dsh, 'bili-whale.config.json'), '﻿' + JSON.stringify({
    owner: { name: '老大' },
    night: { windows: [{ start: '8:00', end: '12:00', wakes: 3 }, { start: '13:30', end: '17:00', wakes: 3 }, { start: '18:00', end: '20:00', wakes: 3 }, { start: '21:00', end: '23:00', wakes: 2 }], skipChance: 0.2 },
  }, null, 2))
  const diaryDay = (d, lines) => `## ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 日记\n\n${lines.join('\n\n')}\n\n| 看过 | BV |\n|---|---|\n| MC 建筑 | BV1o1xC6DEAa |\n`
  fs.writeFileSync(path.join(dsh, 'whale-diary.md'), [
    '# 啾啾的日记\n',
    diaryDay(old, [`${hm(old)} 今天看了三条做饭的，看饿了。`]),
    diaryDay(y, [`${hm(y)} 老大今天夸人家画得像，偷偷开心了一下午。`]),
    diaryDay(t2h, [`${hm(t2h)} 这一觉只写日记，外面好像在下雨。`]),
  ].join('\n'))
  fs.writeFileSync(path.join(dsh, 'whale-diary-private.md'), `# 私密日记\n\n${diaryDay(y, [`${hm(y)} 不给老大看的碎碎念。`])}`)
  fs.writeFileSync(path.join(bili, 'notebooks', '聊天原文.md'), [
    '# 聊天原文',
    '',
    `### ${localStamp(old)} / ${hm(new Date(old.getTime() + 6 * MIN))} · 评论（BV1R6pE6TE4j）`,
    '老大原话：@lucian的小跟班 看看人家的小鱼还会画图',
    '人家原话：看到啦——最后那只蓝头发小鱼被钓起来，可爱得有点惨。人家的鱼只会看，画图还得学。',
    '发送状态：rpid=…；公开。',
    '',
    `### ${localStamp(y)} · 私信`,
    '老大原话：是的，你也学学画画',
    '人家原话：好呀，人家学！不过得先有个能出图的工具——老大教人家从哪开始？',
    '',
    `### ${localStamp(t50)} · 挂件`,
    '老大原话：啾啾，在房间里干嘛呢',
    '人家原话：在书桌前看平板呢，老大要人家过来吗？',
    '',
  ].join('\n'))
  fs.writeFileSync(path.join(bili, 'dm-await-state.json'), JSON.stringify({ lastIncoming: Math.floor(y.getTime() / 1000) }))
  fs.writeFileSync(path.join(bili, 'quota.json'), JSON.stringify({ log: [{ at: y.toISOString(), share: true, target: 'BV1o1xC6DEAa' }] }))
  fs.writeFileSync(path.join(fish, 'bridge.key'), 'dev\n')
  return { dsh, bili, fish }
}

const homeArg = arg('--home')
const root = homeArg ? path.resolve(homeArg) : fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-phone-dev-'))
const H = homeArg
  ? { dsh: path.join(root, '.dsh'), bili: path.join(root, '.bili-ai'), fish: path.join(root, '.desk-fish') }
  : sampleHome(root)
if (!homeArg) console.log(`样例数据在 ${root}`)
process.env.DSH_HOME = H.dsh
process.env.BILI_AI_HOME = H.bili
process.env.DESK_FISH_HOME = H.fish
if (!fs.existsSync(path.join(H.fish, 'bridge.key'))) {
  fs.mkdirSync(H.fish, { recursive: true })
  fs.writeFileSync(path.join(H.fish, 'bridge.key'), 'dev\n')
}
const KEY = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()

// ───────────────────────── 假 DSH ctx ─────────────────────────

const plugin = (await import(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'index.js'))).default
const routes = new Map()
let onEvent = null
const fishSession = { header: { id: 'bili-whale' }, get id() { return this.header.id } }
const emit = (type, data, extra = {}) => { onEvent?.(fishSession, { type, seq: Date.now(), time: Date.now(), data, ...extra }) }

/** 假装她读了来信、过几秒回一句：写进 聊天原文.md 的「挂件」块，删掉 inbox 文件 */
function fakeReply(requestId) {
  const id = String(requestId ?? '').replace(/^desk-fish-/, '')
  const file = path.join(H.fish, 'inbox', `${id}.json`)
  let letter = null
  try { letter = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return }
  emit('turn/start', { turn: 1 })
  emit('tool/call', { turn: 1, step: 1, callId: `c-${id}`, name: 'read', arguments: JSON.stringify({ file_path: file }) })
  setTimeout(() => {
    const now = new Date()
    const block = `\n### ${localStamp(now)} · 挂件\n老大原话：${letter.text}\n人家原话：收到啦老大，人家这就看看（这是 phone-dev 假装的回复）\n`
    fs.appendFileSync(path.join(H.bili, 'notebooks', '聊天原文.md'), block)
    try { fs.unlinkSync(file) } catch {}
    emit('tool/result', { turn: 1, step: 1, message: { source: { kind: 'tool', callId: `c-${id}` } } })
    emit('turn/end', { turn: 1, reason: { kind: 'completed' } })
    console.log(`[dev] 假装回了来信 #${id}`)
  }, 5000)
}

const ctx = {
  webServer: {
    port: PORT,
    register(spec) { routes.set(spec.path, spec.handler); return () => routes.delete(spec.path) },
  },
  sessionController: {
    async prompt(req) {
      console.log(`[dev] prompt → ${req.sessionId}：${req.content?.[0]?.text ?? ''}`)
      fakeReply(req.requestId)
      return { ok: true }
    },
  },
  connection: {},
  get(name) { return this[name] },
  on(event, handler) { if (event === 'session/event') onEvent = handler; return () => { onEvent = null } },
  effect(fn) { try { fn() } catch (e) { console.warn('[dev] effect 出错：', e?.message ?? e) } },
}
plugin.apply(ctx)

const server = http.createServer((req, res) => {
  let pathname = '/'
  try { pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname } catch {}
  const handler = routes.get(pathname)
  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(`没有这条路由：${pathname}\n有的：\n${[...routes.keys()].join('\n')}\n`)
    return
  }
  Promise.resolve(handler(req, res)).catch((e) => {
    console.warn('[dev] 路由出错：', e?.message ?? e)
    if (!res.headersSent) { res.writeHead(500); res.end() }
  })
})
server.listen(PORT, '127.0.0.1', () => {
  console.log(`手机页预览：http://127.0.0.1:${PORT}/desk-fish/phone#k=${encodeURIComponent(KEY)}`)
  console.log('Ctrl-C 退出。发一句话，5 秒后她会假装回一句。')
})
