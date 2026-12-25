/**
 * 桥插件认 bili-whale 0.x / 1.x 的测试：
 * - lib/whale.js：装的哪一版、她用哪几个会话、长期记忆里做过的事、新日记的时间
 * - lib/whale-say.js + 路由：挂件来信、claude-task 通知投进哪个会话；没有会话时怎么建；哪一步坏了怎么退
 * - 状态、生活、等级在 1.x 下从新位置读
 * 替身：临时目录当 DSH_HOME，假的 DSH ctx；fakeWhale() 是一个只有几个函数的假 bili-whale 1.x 插件（真的写在临时目录里让桥去 import）。
 * 最后一条拿真的 bili-whale 跑：BILI_WHALE_DIR 指向它的目录（装好的，或 git checkout 出来的）才跑，不设就跳过。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LIB = path.resolve(HERE, '..', 'windows', 'dsh-desk-fish-bridge', 'lib')
const {
  makeWhale, findPlugin, privatePointer, browsePointer, lifeFingerprint, lifeEvent, parseLifeDiary, newerLog, INFO_REFRESH_MS,
} = await import(path.join(LIB, 'whale.js'))
const { WIDGET_ROUTE_NOTE } = await import(path.join(LIB, 'whale-say.js'))
const { makeLiveWatcher } = await import(path.join(LIB, 'live.js'))
const { makeGrowthReader } = await import(path.join(LIB, 'growth.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

const SELF = '1001', OWNER = '2002'
const BV1 = 'BV1Aa411111A', BV2 = 'BV1Bb422222B', BV3 = 'BV1Cc433333C'

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-whale-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}
const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
}
const pluginDir = (dsh, profile = 'desktop') => path.join(dsh, 'profiles', profile, 'node_modules', 'dsh-bili-whale')
const install = (dsh, version, profile) => write(path.join(pluginDir(dsh, profile), 'package.json'), { name: 'dsh-bili-whale', version, type: 'module' })
const configure = (dsh, extra = {}) => write(path.join(dsh, 'bili-whale.config.json'), { self: { mid: SELF }, owner: { mid: OWNER }, ...extra })
const lifeDir = (dsh) => path.join(dsh, 'whale-life', lifeFingerprint(SELF, OWNER))
const remember = (dsh, events) => write(path.join(lifeDir(dsh), 'checkpoint.json'), { schema: 1, state: { events } })
const diaryText = (rows) => '# 浏览日记\n\n这是已提交日记事件的派生视图；范围：public。\n\n' + rows.map(([head, body], i) => `## ${head}（北京时间）\n\n${body}\n\n<!-- diary-event:${i} -->\n`).join('\n')

// ───────── whale.js ─────────

test('findPlugin：desktop 优先；没有 desktop 用别的 profile；没装 → null', (t) => {
  const dsh = tmpdir(t)
  assert.equal(findPlugin(dsh), null)
  install(dsh, '0.4.6', 'aaa')
  assert.equal(findPlugin(dsh).version, '0.4.6')
  install(dsh, '1.1.0', 'desktop')
  assert.equal(findPlugin(dsh).version, '1.1.0')
})

test('会话：0.x 只认 whale-session.json；升到 1.x 换成私信和刷 B 站两个，旧的垫底；退回 0.x 又用旧的', (t) => {
  const dsh = tmpdir(t)
  let clock = Date.now()
  const whale = makeWhale({ dshHome: dsh, now: () => clock })
  assert.deepEqual(whale.sessionIds(), [])
  configure(dsh)
  write(path.join(dsh, 'whale-session.json'), { id: 'bili-whale' })
  write(path.join(dsh, privatePointer(SELF, OWNER)), { id: 'dm-1' })
  write(path.join(dsh, browsePointer(SELF, OWNER)), { id: 'browse-1' })
  install(dsh, '0.4.6')
  clock += INFO_REFRESH_MS
  assert.equal(whale.privateSession(), 'bili-whale', '有 1.x 留下的指针也不认')
  assert.deepEqual(whale.sessionIds(), ['bili-whale'])

  install(dsh, '1.1.0')
  write(path.join(dsh, `whale-session-${'a'.repeat(24)}.json`), { id: 'comment-1' })
  const old = path.join(dsh, `whale-session-${'b'.repeat(24)}.json`)
  write(old, { id: 'comment-old' })
  fs.utimesSync(old, new Date(clock - 3 * 86400000), new Date(clock - 3 * 86400000))
  clock += INFO_REFRESH_MS
  assert.equal(whale.privateSession(), 'dm-1')
  assert.deepEqual(whale.sessionIds(), ['dm-1', 'browse-1', 'comment-1', 'bili-whale'], '三天没动的评论会话不看')

  write(path.join(dsh, privatePointer(SELF, OWNER)), { id: 'dm-2' })
  assert.equal(whale.privateSession(), 'dm-2', '换会话马上跟着换')

  install(dsh, '0.4.6')
  clock += INFO_REFRESH_MS
  assert.equal(whale.privateSession(), 'bili-whale')
})

test('认不出版本时看 1.x 的心跳：5 分钟内跳过算 1.x，停了很久不算', (t) => {
  const dsh = tmpdir(t)
  const now = Date.now()
  write(path.join(dsh, 'whale-scheduler.json'), { lastTickAt: now - 60000 })
  assert.equal(makeWhale({ dshHome: dsh, now: () => now }).info().modern, true)
  assert.equal(makeWhale({ dshHome: dsh, now: () => now + 600000 }).info().modern, false)
})

test('lifeEvent：看视频、发动态、写评论、回私信、写日记；私信和日记不带原文；老大说的话不算她做的事', () => {
  const at = 1000
  assert.deepEqual(lifeEvent({ kind: 'video-read', at, target: BV1, data: { title: '红石机关' } }), { kind: 'watch', at, detail: '看《红石机关》', note: '看《红石机关》', bv: BV1 })
  assert.equal(lifeEvent({ kind: 'video-read', at, target: BV1 }).detail, `看 ${BV1}`)
  assert.equal(lifeEvent({ kind: 'sent', channel: 'dynamic', at }).kind, 'post')
  assert.equal(lifeEvent({ kind: 'sent', channel: 'comment', at }).kind, 'reply')
  for (const e of [{ kind: 'sent', channel: 'dm', at, text: '悄悄话' }, { kind: 'diary', at, text: '悄悄话', data: { visibility: 'private' } }]) {
    assert.doesNotMatch(JSON.stringify(lifeEvent(e)), /悄悄话/)
  }
  assert.equal(lifeEvent({ kind: 'received', at, text: '早' }), null)
  assert.equal(lifeEvent({ kind: 'video-read' }), null, '没时间的不要')
})

test('parseLifeDiary：标题是北京时间，换成哪个时区的电脑都是同一刻；注释行不进正文', () => {
  const rows = parseLifeDiary(diaryText([['2026-12-25 07:30', '早上看了猫。\n\n第二段。'], ['2026-12-25 21:05', '晚安。']]))
  assert.deepEqual(rows, [
    { at: Date.parse('2026-12-24T23:30:00Z'), text: '早上看了猫。 第二段。' },
    { at: Date.parse('2026-12-25T13:05:00Z'), text: '晚安。' },
  ])
  assert.deepEqual(parseLifeDiary('## 2026-11-05（周四）· 给老大的信（22:59）\n旧格式'), [])
})

test('events / lastLog：读 checkpoint，没有就读 state；写到一半先用上一次的', (t) => {
  const dsh = tmpdir(t)
  configure(dsh); install(dsh, '1.1.0')
  const whale = makeWhale({ dshHome: dsh })
  assert.deepEqual(whale.events(), [])
  assert.equal(whale.lastLog(), null)
  write(path.join(lifeDir(dsh), 'state.json'), { events: [{ kind: 'video-read', at: 5000, target: BV1 }, { kind: 'sent', channel: 'dm', at: 3000 }] })
  assert.deepEqual(whale.events().map((e) => e.at), [3000, 5000])
  remember(dsh, [{ kind: 'video-read', at: 9000, target: BV2, data: { title: '猫' } }])
  assert.deepEqual(whale.lastLog(), { at: new Date(9000).toISOString(), kind: 'watch', note: '看《猫》' })
  fs.writeFileSync(path.join(lifeDir(dsh), 'checkpoint.json'), '{"schema":1,"sta')
  assert.equal(whale.events().length, 1)
})

test('newerLog：取新的那条，缺一条就用另一条', () => {
  const a = { at: '2026-12-25T01:00:00Z' }, b = { at: '2026-12-25T02:00:00Z' }
  assert.equal(newerLog(a, b), b)
  assert.equal(newerLog(b, a), b)
  assert.equal(newerLog(null, a), a)
  assert.equal(newerLog(null, null), null)
})

// ───────── 实时状态：几个会话一起看 ─────────

test('live：两个会话各记各的；都在忙先给私信；有一个在等老大就给它；都停了给最后动的', () => {
  let t0 = 1_000_000
  const w = makeLiveWatcher({ sessionId: () => ['dm', 'browse'], now: () => t0 })
  const send = (id, type, data = {}) => { t0 += 100; return w.handle({ id }, { type, data, time: t0 }) }
  const tool = (command) => ({ callId: 'c', name: 'pwsh', arguments: JSON.stringify({ command }) })
  assert.equal(send('别的会话', 'turn/start'), false)
  send('browse', 'turn/start'); send('browse', 'tool/call', tool(`node bili.mjs debrief ${BV1}`))
  assert.equal(w.snapshot().phase, 'watching')
  send('dm', 'turn/start')
  assert.equal(w.snapshot().phase, 'thinking', '私信优先')
  send('browse', 'approval/asked', { id: 'a', callId: 'c' })
  assert.equal(w.snapshot().phase, 'waiting')
  send('browse', 'approval/decided', { id: 'a' })
  send('dm', 'turn/end', { reason: { kind: 'completed' } })
  assert.equal(w.snapshot().phase, 'watching', '私信说完了，刷 B 站的还在看，没被冲掉')
  send('browse', 'turn/end', { reason: { kind: 'error', error: { code: 'ACCOUNT_QUOTA' } } })
  assert.equal(w.snapshot().phase, 'error')
  send('dm', 'turn/start'); send('dm', 'turn/end', { reason: { kind: 'completed' } })
  assert.equal(w.snapshot().phase, 'idle')
})

// ───────── 等级 ─────────

test('growth：1.x 看过的视频和新日记算数；那边清掉旧的以后，新的照样往上加', (t) => {
  const home = tmpdir(t)
  const dsh = path.join(home, 'dsh'), fish = path.join(home, 'fish'), bili = path.join(home, 'bili')
  configure(dsh); install(dsh, '1.1.0')
  write(path.join(dsh, 'whale-log.jsonl'), JSON.stringify({ at: '2026-11-01T01:00:00Z', kind: 'night', note: `看 ${BV1}` }) + '\n')
  const noon = Date.parse('2026-12-20T04:00:00Z')
  remember(dsh, [{ kind: 'video-read', at: noon, target: BV1 }, { kind: 'video-read', at: noon, target: BV2 }])
  const pub = path.join(lifeDir(dsh), 'whale-diary.md')
  write(pub, diaryText([['2026-12-20 12:00', '今天看了猫。']]))
  write(path.join(lifeDir(dsh), 'whale-diary-private.md'), diaryText([['2026-12-21 12:00', '不给老大看的话。']]))
  const now = Date.parse('2026-12-25T04:00:00Z')
  const reader = () => makeGrowthReader({ dshHome: dsh, biliHome: bili, fishHome: fish, whale: makeWhale({ dshHome: dsh }) })
  let g = reader().read(now)
  assert.equal(g.counts.videos, 2, '旧日志里看过的同一条不重复算')
  assert.equal(g.counts.diaryDays, 2)
  assert.ok(g.recent.some((m) => m.text === '今天看了猫。'))
  assert.doesNotMatch(JSON.stringify(g), /不给老大看/)

  remember(dsh, [{ kind: 'video-read', at: noon + 1000, target: BV3 }]) // 旧的清掉了，来了条新的
  write(pub, diaryText([['2026-12-22 12:00', '又一天。']]))
  g = reader().read(now)
  assert.equal(g.counts.videos, 3)
  assert.equal(g.counts.diaryDays, 3)
})

// ───────── 投递 ─────────

/** 假的 bili-whale 1.x：记下桥怎么用它（写进 globalThis[tag]） */
function fakeWhale(dsh, tag, { broken = false, createFails = false, slowMemory = false } = {}) {
  const dir = pluginDir(dsh)
  install(dsh, '1.1.0')
  const files = {
    'tools/lib/config.mjs': `export const configPath = ${JSON.stringify(path.join(dsh, 'bili-whale.config.json'))}
export const config = () => ({ self: { mid: '${SELF}' }, owner: { mid: '${OWNER}' }, persona: { name: '啾啾', diaryTitle: '补上的默认值' } })`,
    'tools/lib/paths.mjs': `export const personaPath = ${JSON.stringify(path.join(dsh, 'persona.md'))}`,
    'tools/lib/session-boundary.mjs': `export const sessionBoundaryFingerprint = (s, cfg, text) => 'gen:' + Object.keys(cfg.persona ?? {}) + ':' + text`,
    'tools/lib/life-runtime.mjs': `const rec = globalThis[${JSON.stringify(tag)}]
export const lifeStore = () => ({
  read: () => ({}),
  async captureContext(id, query, scene, sessionId) { rec.push(['context', query, sessionId]); ${slowMemory ? 'await new Promise(() => {})' : ''} return { text: '老大喜欢红石', includesAffect: true } },
  async ingestOwnerMessage(m) { rec.push(['ingest', m]); return { id: 'e1' } },
  affectContext: () => '',
})`,
    'lib/scoped-delivery.js': broken ? 'export const nothing = 1' : `import fs from 'node:fs'
import path from 'node:path'
const rec = globalThis[${JSON.stringify(tag)}]
export const createScopedDelivery = (o) => ({
  async send(r, signal) {
    rec.push(['scoped', r.memoryScene, r.sessionRole, o.persona(), o.contextGeneration()])
    ${createFails ? "throw new Error('建不了')" : ''}
    await o.controller.create({ sessionId: 'dm-new', cwd: o.cwd })
    fs.writeFileSync(path.join(o.dshHome, ${JSON.stringify(privatePointer(SELF, OWNER))}), JSON.stringify({ id: 'dm-new' }))
    await o.controller.prompt({ sessionId: 'dm-new', content: r.content, mode: r.mode, requestId: r.requestId }, signal)
  },
})`,
  }
  for (const [name, text] of Object.entries(files)) write(path.join(dir, name), text)
}

/** 装好桥，返回路由和 DSH 收到的投递 */
function mount(t, { dsh, home, prompt }) {
  const H = { fish: path.join(home, 'desk-fish'), bili: path.join(home, 'bili') }
  const want = { DESK_FISH_HOME: H.fish, DSH_HOME: dsh, BILI_AI_HOME: H.bili, HOME: home, USERPROFILE: home }
  const saved = Object.fromEntries(Object.keys(want).map((k) => [k, process.env[k]]))
  Object.assign(process.env, want)
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')))
  const routes = {}, prompts = [], created = [], effects = []
  const ctx = {
    webServer: { register(spec) { routes[spec.path] = spec; return () => {} } },
    sessionController: {
      create: async (r) => { created.push(r); return { sessionId: r.sessionId } },
      prompt: async (r, signal) => { assert.ok(signal instanceof AbortSignal); await prompt?.(r); prompts.push(r); return { ok: true } },
    },
    connection: {},
    get(name) { return this[name] },
    effect(fn, name) { if (/notices/.test(name ?? '')) effects.push(fn()) },
  }
  fs.mkdirSync(path.join(dsh, 'whale-work'), { recursive: true })
  plugin.apply(ctx)
  t.after(() => effects.forEach((off) => off?.()))
  const key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  const call = async (method, url, body) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { method, url, headers: { host: '127.0.0.1:1', 'x-desk-fish-key': key } })
    const res = { headersSent: false, writeHead(code) { this.status = code; this.headersSent = true }, end(s) { this.body = JSON.parse(s) } }
    await routes[url].handler(req, res)
    return res
  }
  return { ...H, logs, prompts, created, say: (text) => call('POST', '/desk-fish/say', { text }), get: (url) => call('GET', url), inbox: () => fs.readdirSync(path.join(H.fish, 'inbox')) }
}

function scene(t, options) {
  const home = tmpdir(t), dsh = path.join(home, 'dsh'), tag = `whale-${path.basename(home)}`
  const rec = (globalThis[tag] = [])
  t.after(() => { delete globalThis[tag] })
  configure(dsh, { persona: { name: '啾啾' } })
  write(path.join(dsh, 'persona.md'), '我是啾啾。\n')
  write(path.join(dsh, 'whale-session.json'), { id: 'bili-whale' })
  fakeWhale(dsh, tag, options)
  return { home, dsh, rec }
}

test('/say（1.x）：投进私信那个会话，带上有关的记忆和「只在挂件上回」；送到后原话进长期记忆，投递里不带原话', async (t) => {
  const s = scene(t)
  write(path.join(s.dsh, privatePointer(SELF, OWNER)), { id: 'dm-1' })
  const m = mount(t, s)
  const r = await m.say('你还记得红石吗')
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(r.body.sessionId, 'dm-1')
  assert.equal(m.prompts.length, 1)
  const [p] = m.prompts
  assert.equal(p.sessionId, 'dm-1')
  assert.equal(p.mode, 'queue')
  const text = p.content[0].text
  assert.match(text, /老大喜欢红石[\s\S]*桌面挂件来信 #/)
  assert.ok(text.endsWith(WIDGET_ROUTE_NOTE))
  assert.doesNotMatch(text, /你还记得红石吗/)
  assert.deepEqual(s.rec, [
    ['context', '你还记得红石吗', 'dm-1'],
    ['ingest', { text: '你还记得红石吗', actor: OWNER, messageId: `desk-fish:${r.body.id}`, channel: 'bili-dm' }],
  ])
})

test('/say（1.x，还没有私信会话）：用 bili-whale 自己的投递器建；连发两封只建一个', async (t) => {
  const s = scene(t)
  const m = mount(t, s)
  const [a, b] = await Promise.all([m.say('第一封'), m.say('第二封')])
  assert.deepEqual([a.body.sessionId, b.body.sessionId], ['dm-new', 'dm-new'])
  assert.equal(m.created.length, 1)
  assert.equal(m.prompts.length, 2)
  const scoped = s.rec.filter((x) => x[0] === 'scoped')
  assert.equal(scoped.length, 1)
  assert.deepEqual(scoped[0].slice(1, 3), ['private-reply', 'private-main'])
  assert.match(scoped[0][3], /你是「啾啾」[\s\S]*我是啾啾。/)
  assert.equal(scoped[0][4], 'gen:name:我是啾啾。', '人设去掉首尾空白、设置不补默认值再算，和 bili-whale 一样')
  assert.equal(s.rec.filter((x) => x[0] === 'ingest').length, 2)
})

test('/say（1.x）：建会话失败就送进原来的会话；插件内部换了样子也照送，只写日志', async (t) => {
  for (const options of [{ createFails: true }, { broken: true }]) {
    await t.test(JSON.stringify(options), async (t2) => {
      const s = scene(t2, options)
      const m = mount(t2, s)
      const r = await m.say('在吗')
      assert.equal(r.status, 200, JSON.stringify(r.body))
      assert.equal(r.body.sessionId, 'bili-whale')
      assert.deepEqual(m.prompts.map((p) => p.sessionId), ['bili-whale'])
      assert.ok(m.logs.some((l) => /先送进原来的会话|用不了 bili-whale/.test(l)))
    })
  }
})

test('/say（1.x）：建好会话后投递报错，不换条路再投一遍', async (t) => {
  const s = scene(t)
  const tried = []
  const m = mount(t, { ...s, prompt: async (r) => { tried.push(r.sessionId); throw new Error('agent-busy') } })
  const r = await m.say('在吗')
  assert.equal(r.status, 500)
  assert.deepEqual(tried, ['dm-new'])
  assert.deepEqual(m.inbox(), [], '没送到的信不留着')
  assert.ok(!s.rec.some((x) => x[0] === 'ingest'), '没送到就不记')
})

test('/say（1.x）：长期记忆 3 秒没回音，信照样送', async (t) => {
  const s = scene(t, { slowMemory: true })
  write(path.join(s.dsh, privatePointer(SELF, OWNER)), { id: 'dm-1' })
  const m = mount(t, s)
  const r = await m.say('在吗')
  assert.equal(r.status, 200)
  assert.match(m.prompts[0].content[0].text, /^（桌面挂件来信 #/)
})

test('/say：1.x 没填 mid 又没有旧会话 → 503；0.x 的投递内容和以前一字不差', async (t) => {
  const s = scene(t)
  write(path.join(s.dsh, 'bili-whale.config.json'), {})
  fs.rmSync(path.join(s.dsh, 'whale-session.json'))
  const m = mount(t, s)
  assert.equal((await m.say('在吗')).status, 503)

  await t.test('0.x', async (t2) => {
    const s2 = scene(t2)
    install(s2.dsh, '0.4.6')
    const m2 = mount(t2, s2)
    const r = await m2.say('在吗')
    assert.equal(r.body.sessionId, 'bili-whale')
    assert.match(m2.prompts[0].content[0].text, /^（桌面挂件来信 #[0-9a-f]{16}：[\s\S]*处理完删掉这个文件。）$/)
    assert.deepEqual(s2.rec, [], '0.x 不碰长期记忆')
  })
})

test('claude-task 通知（1.x）：投进私信会话，不当成老大说的话记下来，也不说「只在挂件上回」', async (t) => {
  const s = scene(t)
  write(path.join(s.dsh, privatePointer(SELF, OWNER)), { id: 'dm-1' })
  write(path.join(s.home, 'desk-fish', 'notices', '20261225-aaaa-research.json'), { id: '20261225-aaaa-research', at: new Date().toISOString() })
  const m = mount(t, s)
  for (let i = 0; i < 200 && !m.prompts.length; i++) await new Promise((r) => setTimeout(r, 10))
  assert.equal(m.prompts[0]?.sessionId, 'dm-1')
  const text = m.prompts[0].content[0].text
  assert.match(text, /claude-task 通知 #20261225-aaaa-research/)
  assert.ok(!text.includes(WIDGET_ROUTE_NOTE))
  assert.ok(!s.rec.some((x) => x[0] === 'ingest'))
})

test('/status、/life（1.x）：刚看的视频从长期记忆里来', async (t) => {
  const s = scene(t)
  write(path.join(s.dsh, privatePointer(SELF, OWNER)), { id: 'dm-1' })
  remember(s.dsh, [{ kind: 'video-read', at: Date.now() - 60000, target: BV1, data: { title: '红石机关' } }])
  const m = mount(t, s)
  const { fish } = (await m.get('/desk-fish/status')).body
  assert.equal(fish.sessionId, 'dm-1')
  assert.equal(fish.state, 'watching')
  assert.equal(fish.lastLog.note, '看《红石机关》')
  const { activity } = (await m.get('/desk-fish/life')).body
  assert.deepEqual([activity.kind, activity.detail, activity.source], ['watch', '看《红石机关》', 'whale-life'])
})

// ───────── 真的 bili-whale ─────────

const REAL = process.env.BILI_WHALE_DIR
test('真的 bili-whale：挂件来信投进它自己认的私信会话，记得住，算出来的位置都对', { skip: REAL ? false : '没设 BILI_WHALE_DIR' }, async (t) => {
  const home = tmpdir(t), dsh = path.join(home, 'dsh')
  configure(dsh, { persona: { name: '啾啾' } })
  write(path.join(home, '.bili-ai', 'persona.md'), '我是啾啾。\n')
  write(path.join(dsh, 'whale-session.json'), { id: 'bili-whale', startedAt: 1 })
  fs.mkdirSync(path.dirname(pluginDir(dsh)), { recursive: true })
  fs.symlinkSync(path.resolve(REAL), pluginDir(dsh), 'junction')
  const whale = makeWhale({ dshHome: dsh })
  const m = mount(t, { home, dsh })
  const first = await m.say('我最近迷上红石了，你记一下')
  assert.equal(first.status, 200, JSON.stringify(first.body))

  if (!whale.info().modern) {
    assert.equal(first.body.sessionId, 'bili-whale')
    assert.deepEqual(m.logs.filter((l) => /长期记忆/.test(l)), [])
    return
  }
  const id = whale.privateSession()
  assert.ok(id, '私信会话的指针文件名和它的一样')
  assert.equal(first.body.sessionId, id)
  assert.match(m.prompts[0].content[0].text, /我是啾啾。[\s\S]*桌面挂件来信/)

  const second = await m.say('红石那个，你还记得吗')
  assert.equal(second.body.sessionId, id, '第二封还在同一个会话')
  assert.equal(m.prompts.length, 2)
  assert.deepEqual(m.logs.filter((l) => /没带上|没记进|用不了|没能建好/.test(l)), [])
  assert.match(m.prompts[1].content[0].text, /红石/, '第一封的内容从长期记忆里带出来了')

  const at = (p) => import(path.join(REAL, ...p))
  const { lifeStore } = await at(['tools', 'lib', 'life-runtime.mjs'])
  const { config } = await at(['tools', 'lib', 'config.mjs'])
  const life = lifeStore(config({ fresh: true }), { dshHome: dsh })
  assert.equal(life.dir, whale.info().lifeDir, '长期记忆目录和它的一样')
  const heard = life.read().events.filter((e) => e.kind === 'received')
  assert.deepEqual(heard.map((e) => [e.text, e.verifiedRole]), [['我最近迷上红石了，你记一下', 'owner'], ['红石那个，你还记得吗', 'owner']])

  // 它自己收到私信时，接着用同一个会话，不另开一个
  const { createScopedDelivery } = await at(['lib', 'scoped-delivery.js'])
  const { sessionBoundaryFingerprint } = await at(['tools', 'lib', 'session-boundary.mjs'])
  const got = []
  // 照它的 lib/scheduler.js：设置读原文件，不补默认值（老大没填 persona.diaryTitle 时两种读法算出的指纹不一样）
  const raw = () => JSON.parse(fs.readFileSync(path.join(dsh, 'bili-whale.config.json'), 'utf8'))
  const own = createScopedDelivery({
    controller: { create: async () => assert.fail('不该再建会话'), prompt: async (r) => { got.push(r.sessionId) } },
    dshHome: dsh, cwd: home, config: raw, persona: () => '我是啾啾。',
    contextGeneration: () => sessionBoundaryFingerprint(life.read(), raw(), '我是啾啾。'),
  })
  await own.send({ requestId: 'bili-whale-dm-1', content: [{ type: 'text', text: '在吗' }], memoryScene: 'private-reply' }, new AbortController().signal)
  assert.deepEqual(got, [id])

  await life.record('video-read', { target: BV1, origin: 'video', text: '字幕', data: { title: '红石机关' } })
  assert.equal(whale.lastLog().note, '看《红石机关》')
})
