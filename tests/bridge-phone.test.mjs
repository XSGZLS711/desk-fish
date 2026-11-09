/**
 * 手机页（/desk-fish/phone）的测试：
 * - lib/state.js 的 isTrustedHost（回环 / Tailscale 地址段 / *.ts.net / 本机主机名）和拆 Host 的小函数
 * - lib/phone-view.js 的纯函数（activeLive、pickPicture、headline、lifeLine、growthLine、formatExchanges、relTime），全部表驱动，
 *   activeLive 的表和挂件 tests/widget-state.test.mjs 的一样（手机页不能 import 挂件的文件，所以两边各测一遍）
 * - lib/index.js + lib/phone.js 的路由：假 DSH ctx（webServer.register 收集 handler），静态文件不查 key、Host 仍要可信，
 *   API 路由在 tailnet Host 上照样要 key
 * - assets/phone/ 本身：index.html 的 meta、没有外部资源；app.js 没有 eval、fetch 带 key；phone-view.js 一个 node: 模块都不引
 * 全部放在临时目录里（DESK_FISH_HOME / DSH_HOME / BILI_AI_HOME），不碰家目录，不起 HTTP 服务。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BRIDGE = path.resolve(HERE, '..', 'windows', 'dsh-desk-fish-bridge')
const LIB = path.join(BRIDGE, 'lib')
const ASSETS = path.join(BRIDGE, 'assets', 'phone')
const SPRITES = path.resolve(HERE, '..', 'apps', 'widget', 'assets', 'sprites-v2')
const { isTrustedHost, isLoopbackHost, splitHost, parseIPv4, parseIPv6 } = await import(path.join(LIB, 'state.js'))
const V = await import(path.join(LIB, 'phone-view.js'))
const { phoneFiles, PHONE_PATH } = await import(path.join(LIB, 'phone.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

const MIN = 60_000
const local = (y, mo, d, h = 0, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s).getTime()
const isoAt = (ms) => new Date(ms).toISOString()

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-phone-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

// ───────── Host 校验 ─────────

test('isTrustedHost：回环、Tailscale IPv4 / IPv6、*.ts.net、本机主机名（不分大小写）→ 真；别的 → 假', () => {
  const mine = os.hostname()
  const yes = [
    '127.0.0.1:57544', 'localhost', '[::1]:1', '100.79.219.19:57544', '100.64.0.1', '100.127.255.255:1',
    '[fd7a:115c:a1e0::1]:57544', '[fd7a:115c:a1e0:ab12:4843:cd96:6263:d9f3]', 'lushan-laptop.tail1234.ts.net', 'a.ts.net:57544',
    mine, mine.toUpperCase(), `${mine.toLowerCase()}:57544`,
  ]
  const no = [
    '100.63.255.255', '101.0.0.1', '100.128.0.0', 'evil.com', '192.168.1.2', '', undefined, null, 'undefined',
    '100.64.0.1.evil.com', 'x.ts.net.evil.com', '.ts.net', 'ts.net', '[fd7a:115c:a1e1::1]', '[fd7b:115c:a1e0::1]',
    '100.64.0.1:abc', '100.64.0.1:1:2', '[fd7a:115c:a1e0::1', '10.0.0.9:3998', '127.0.0.1.evil.com', `${mine}.evil.com`,
  ]
  for (const h of yes) assert.equal(isTrustedHost(h), true, String(h))
  for (const h of no) assert.equal(isTrustedHost(h), false, String(h))
  assert.equal(isTrustedHost('Lushan-Laptop:57544', { hostname: 'lushan-laptop' }), true, '注入的主机名，不分大小写')
  assert.equal(isTrustedHost('lushan-laptop', { hostname: 'other-pc' }), false)
  assert.equal(isTrustedHost('lushan-laptop', { hostname: '' }), false, '没有主机名就不认名字')
  for (const h of ['127.0.0.1', 'localhost:1', '[::1]']) assert.equal(isLoopbackHost(h), true, '回环规则没变')
})

test('splitHost / parseIPv4 / parseIPv6：拆 Host、认地址', () => {
  assert.deepEqual(splitHost('100.79.219.19:57544'), { name: '100.79.219.19', port: 57544 })
  assert.deepEqual(splitHost(' Lushan-Laptop '), { name: 'lushan-laptop', port: null })
  assert.deepEqual(splitHost('[fd7a:115c:a1e0::1]:1'), { name: 'fd7a:115c:a1e0::1', port: 1 })
  assert.deepEqual(splitHost('[::1]'), { name: '::1', port: null })
  assert.deepEqual(splitHost('::1'), { name: '::1', port: null }, '没加中括号的 IPv6')
  for (const bad of ['', null, '[::1', 'a:b', '[::1]x']) assert.equal(splitHost(bad), null, String(bad))
  assert.equal(isTrustedHost('a:1:2x'), false, '多个冒号当 IPv6 解析，解析不了就是假')
  assert.deepEqual(parseIPv4('100.64.0.1'), [100, 64, 0, 1])
  for (const bad of ['100.64.0', '100.64.0.256', '100.64.0.1.2', 'a.b.c.d', '']) assert.equal(parseIPv4(bad), null, bad)
  assert.deepEqual(parseIPv6('fd7a:115c:a1e0::1'), [0xfd7a, 0x115c, 0xa1e0, 0, 0, 0, 0, 1])
  assert.deepEqual(parseIPv6('::1'), [0, 0, 0, 0, 0, 0, 0, 1])
  assert.deepEqual(parseIPv6('FD7A:115C:A1E0:AB12:4843:CD96:6263:D9F3'), [0xfd7a, 0x115c, 0xa1e0, 0xab12, 0x4843, 0xcd96, 0x6263, 0xd9f3])
  for (const bad of ['1:2:3', '1::2::3', 'fd7a:115c:a1e0::1:2:3:4:5:6', 'g::1', '::ffff:1.2.3.4', '']) assert.equal(parseIPv6(bad), null, bad)
})

// ───────── 纯函数：实时状态 ─────────

const AT = '2026-11-07T06:00:00.000Z'
const T = Date.parse(AT)

test('activeLive：和挂件同一张表——idle → null；thinking / error 2 分钟；跑工具 30 分钟；不合法 → null', () => {
  assert.equal(V.LIVE_FRESH_MS, 2 * MIN)
  assert.equal(V.LIVE_TOOL_MS, 30 * MIN)
  assert.equal(V.activeLive({ phase: 'idle', at: AT }, T), null)
  assert.equal(V.activeLive({ phase: 'thinking', at: AT }, T + V.LIVE_FRESH_MS), null)
  assert.equal(V.activeLive({ phase: 'thinking', at: AT }, T + V.LIVE_FRESH_MS - 1).phase, 'thinking')
  assert.equal(V.activeLive({ phase: 'error', at: AT, detail: '这一轮出错了' }, T + V.LIVE_FRESH_MS - 1).detail, '这一轮出错了')
  assert.equal(V.activeLive({ phase: 'error', at: AT }, T + V.LIVE_FRESH_MS + 1), null)
  for (const phase of V.LIVE_TOOL_PHASES) {
    assert.equal(V.activeLive({ phase, at: AT }, T + V.LIVE_TOOL_MS - 1).phase, phase, phase)
    assert.equal(V.activeLive({ phase, at: AT }, T + V.LIVE_TOOL_MS), null, phase)
  }
  assert.equal(V.liveExpiresAt({ phase: 'posting', at: AT }), T + V.LIVE_TOOL_MS)
  assert.equal(V.liveExpiresAt({ phase: 'thinking', at: AT }), T + V.LIVE_FRESH_MS)
  for (const bad of [null, undefined, 'x', [], {}, { phase: 'dancing', at: AT }, { phase: 'watching' }, { phase: 'watching', at: '不是时间' }]) {
    assert.equal(V.activeLive(bad, T), null, JSON.stringify(bad))
    assert.equal(V.normalizeLive(bad), null)
  }
  assert.deepEqual(V.normalizeLive({ phase: 'watching', at: AT, tool: ' bili.mjs debrief ', detail: '在看 BV1' }),
    { phase: 'watching', tool: 'bili.mjs debrief', detail: '在看 BV1', since: AT, at: AT })
})

// ───────── 纯函数：图、一句话、作息 ─────────

function status({ state = 'awake', live = null, note = null, noteAgoMs = MIN, at = AT } = {}) {
  const t = Date.parse(at)
  return {
    ok: true, at,
    fish: {
      name: '啾啾', state,
      lastLog: note === null ? null : { at: isoAt(t - noteAgoMs), kind: 'night', note },
      night: null,
      ...(live ? { live: { at, since: at, tool: null, detail: null, ...live } } : {}),
    },
    plans: [], inbox: { pending: 0 },
  }
}
const life = ({ phase = 'day', kind = 'idle', sinceAgoMs = MIN, detail = null, weather = 'unknown', city = null, at = AT } = {}) => ({
  ok: true, at,
  clock: { phase, wakeAt: at, bedAt: at, wakeText: '8:00', bedText: '23:00', source: 'config' },
  activity: { kind, since: isoAt(Date.parse(at) - sinceAgoMs), detail, source: 'log' },
  weather: { kind: weather, updatedAt: null, city },
})

test('pickPicture：拿不到 → idle + offline；live 新鲜按阶段；否则 fish.state；醒着且 life 在看视频 → phone', () => {
  const now = T
  for (const bad of [null, undefined, {}, { ok: false, fish: {} }, { ok: true }, { ok: true, fish: null }, []]) {
    assert.deepEqual(V.pickPicture({ status: bad, now }), { picture: 'idle', offline: true }, JSON.stringify(bad))
  }
  const liveTable = [
    ['watching', 'watch'], ['drawing', 'watch'], ['researching', 'watch'], ['posting', 'watch'], ['thinking', 'watch'], ['working', 'watch'],
    ['replying', 'phone'], ['waiting', 'idle'], ['error', 'idle'],
  ]
  for (const [phase, picture] of liveTable) {
    assert.deepEqual(V.pickPicture({ status: status({ state: 'sleep', live: { phase } }), now }), { picture, offline: false }, `live ${phase} 盖过 sleep`)
  }
  assert.deepEqual(V.pickPicture({ status: status({ state: 'sleep', live: { phase: 'idle' } }), now }), { picture: 'sleep', offline: false }, 'live idle 交给 fish.state')
  assert.deepEqual(V.pickPicture({ status: status({ state: 'sleep', live: { phase: 'watching', at: isoAt(T - 31 * MIN) } }), now }), { picture: 'sleep', offline: false }, '过期的 live 不算')
  const stateTable = [['sleep', 'sleep'], ['watching', 'watch'], ['busy', 'watch'], ['awake', 'idle'], ['dancing', 'idle'], [undefined, 'idle']]
  for (const [state, picture] of stateTable) assert.deepEqual(V.pickPicture({ status: status({ state }), now }), { picture, offline: false }, String(state))
  // 醒着 + life 说在看视频（20 分钟内）→ 趴床玩手机
  assert.equal(V.pickPicture({ status: status({ state: 'awake' }), life: life({ kind: 'watch', sinceAgoMs: 19 * MIN }), now }).picture, 'phone')
  assert.equal(V.pickPicture({ status: status({ state: 'awake' }), life: life({ kind: 'watch', sinceAgoMs: 21 * MIN }), now }).picture, 'idle', '超过 20 分钟不算')
  assert.equal(V.pickPicture({ status: status({ state: 'awake' }), life: life({ kind: 'reply', sinceAgoMs: MIN }), now }).picture, 'idle', '别的活不换图')
  assert.equal(V.pickPicture({ status: status({ state: 'sleep' }), life: life({ kind: 'watch' }), now }).picture, 'sleep', 'fish.state 先于 life')
  assert.equal(V.pickPicture({ status: status({ state: 'watching' }), life: life({ kind: 'watch' }), now }).picture, 'watch')
  assert.equal(V.pickPicture({ status: status({ state: 'awake' }), life: { ok: true, activity: { kind: 'watch' } }, now }).picture, 'phone', '没有 since 也算新鲜')
  // 新鲜度用响应自己的 at（Windows 的钟），手机的钟不准也没关系
  const skewed = status({ state: 'sleep', live: { phase: 'watching' }, at: AT })
  assert.equal(V.pickPicture({ status: skewed, now: T + 10 * 60 * 60_000 }).picture, 'watch', 'now 偏了 10 小时也按 status.at 算')
  for (const p of ['idle', 'sleep', 'watch', 'phone', 'happy']) assert.ok(V.PICTURES.includes(p))
})

test('headline：live.detail（只取气泡阶段）> 20 分钟内的日志 note > life.activity.detail > 按作息的固定话；offline → 连不上', () => {
  const now = T
  assert.equal(V.headline({ status: null, now }), '连不上她的电脑')
  assert.equal(V.headline({ status: { ok: false }, now }), '连不上她的电脑')
  const bubble = { watching: '在看 BV1o1xC6DEAa', drawing: '在画：趴在书桌上睡着', researching: '在调研：帮我装个 PDF 技能', posting: '在给老大发私信', waiting: '在等你批准（bili.mjs dm）', error: '这一轮出错了（RATE_LIMIT）' }
  for (const [phase, detail] of Object.entries(bubble)) {
    assert.equal(V.headline({ status: status({ live: { phase, detail }, note: '10:00；看 BV1xx' }), now }), detail, phase)
  }
  for (const phase of ['thinking', 'working', 'replying']) {
    assert.equal(V.headline({ status: status({ live: { phase, detail: '在翻 老大.md' }, note: '10:00；看 BV1xx' }), now }), '看 BV1xx', `${phase} 的 detail 不当一句话`)
  }
  assert.equal(V.headline({ status: status({ live: { phase: 'watching', detail: null }, note: '看 BV1xx' }), now }), '看 BV1xx', 'live 没 detail 就往下')
  assert.equal(V.headline({ status: status({ note: '11-05 10:48；搜智能家居，看张超人 4000 全屋智能', noteAgoMs: 19 * MIN }), now }), '搜智能家居，看张超人 4000 全屋智能', '去掉开头的日期时间')
  assert.equal(V.headline({ status: status({ note: '看 BV1xx', noteAgoMs: 21 * MIN }), life: life({ kind: 'watch', detail: '看 BV1o1xC6DEAa' }), now }), '看 BV1o1xC6DEAa', '日志太老看 life')
  assert.equal(V.headline({ status: status(), life: life({ kind: 'idle', detail: '上一件：看视频' }), now }), '醒着，闲着呢', 'life 是 idle 不用它的 detail')
  assert.equal(V.headline({ status: status(), life: life({ kind: 'watch', detail: '看 BV1', sinceAgoMs: 25 * MIN, phase: 'evening' }), now }), '晚上，在刷 B 站', 'life 太老按作息')
  const phaseTable = [['sleep', '睡着了'], ['morning', '醒了，在刷 B 站'], ['day', '醒着，闲着呢'], ['evening', '晚上，在刷 B 站']]
  for (const [phase, text] of phaseTable) assert.equal(V.headline({ status: status(), life: life({ phase }), now }), text, phase)
  assert.equal(V.headline({ status: status(), life: null, now }), '在呢')
  const long = V.headline({ status: status({ live: { phase: 'watching', detail: '看'.repeat(60) } }), now })
  assert.equal(Array.from(long).length, 40, '最多 40 字')
  assert.ok(long.endsWith('…'))
  assert.equal(Array.from(V.headline({ status: status({ note: '搜'.repeat(45) }), now })).length, 40)
})

test('lifeLine：作息段 · 天气 · 城市；天气不认识就只有作息；什么都没有 → 空', () => {
  assert.equal(V.lifeLine(life({ phase: 'evening', weather: 'rain', city: '上海' })), '晚上 · 窗外下雨 · 上海')
  assert.equal(V.lifeLine(life({ phase: 'morning', weather: 'clear', city: 'Shanghai' })), '早上 · 外面晴 · Shanghai')
  assert.equal(V.lifeLine(life({ phase: 'day', weather: 'cloudy' })), '白天 · 外面多云')
  assert.equal(V.lifeLine(life({ phase: 'sleep', weather: 'unknown', city: '上海' })), '深夜', '天气 unknown 时城市也不显示')
  assert.equal(V.lifeLine({ ok: true, clock: { phase: 'dancing' }, weather: { kind: 'rain' } }), '窗外下雨')
  for (const bad of [null, undefined, {}, [], 'x']) assert.equal(V.lifeLine(bad), '', String(bad))
})

test('growthLine：Lv、称号、进度、计数文字（最多 4 项，0 的不显示）；不合法 → null', () => {
  const g = { ok: true, level: 4, title: '陪老大一周', progress: 0.395, counts: { days: 11, videos: 37, shares: 7, diaryDays: 8, replies: 27, draws: 0, skills: 0, tastes: 0 } }
  assert.deepEqual(V.growthLine(g), { level: 4, title: '陪老大一周', progress: 0.395, countsText: '来了 11 天 · 看了 37 条 · 分享 7 次 · 日记 8 天' })
  assert.equal(V.growthLine(g, { maxCounts: 6 }).countsText, '来了 11 天 · 看了 37 条 · 分享 7 次 · 日记 8 天 · 回了 27 句')
  assert.deepEqual(V.growthLine({ ok: true, level: 1, title: null, progress: 2, counts: {} }), { level: 1, title: null, progress: 1, countsText: '' })
  assert.equal(V.growthLine({ ok: true, level: 2, progress: -1, counts: { draws: 3 } }).progress, 0)
  assert.equal(V.growthLine({ ok: true, level: 2, progress: 'x', counts: { skills: 2 } }).countsText, '学会 2 个 skill')
  assert.equal(V.growthLine({ ok: true, level: '4' }).level, 4, '数字字符串也认（和挂件的 normalizeGrowth 一样）')
  for (const bad of [null, undefined, {}, { ok: false, level: 3 }, { ok: true, level: 0 }, { ok: true, level: 'x' }, { ok: true, level: 1.5 }, []]) {
    assert.equal(V.growthLine(bad), null, JSON.stringify(bad))
  }
})

// ───────── 纯函数：聊天流 ─────────

test('relTime：刚刚 / N 分钟前 / N 小时前（今天）/ 昨天 HH:MM / MM-DD HH:MM；不合法 → 空', () => {
  const now = local(2026, 11, 7, 15, 30)
  const table = [
    [now, '刚刚'], [now - 59_000, '刚刚'], [now + 30_000, '刚刚'],
    [now - MIN, '1 分钟前'], [now - 59 * MIN, '59 分钟前'],
    [now - 60 * MIN, '1 小时前'], [local(2026, 11, 7, 0, 5), '15 小时前'],
    [local(2026, 11, 6, 23, 50), '昨天 23:50'], [local(2026, 11, 6, 8, 5), '昨天 08:05'],
    [local(2026, 11, 5, 23, 59), '11-05 23:59'], [local(2026, 1, 2, 3, 4), '01-02 03:04'], [local(2025, 11, 7, 15, 30), '11-07 15:30'],
  ]
  for (const [t, text] of table) assert.equal(V.relTime(isoAt(t), now), text, text)
  for (const bad of [null, undefined, '', '不是时间', 123]) assert.equal(V.relTime(bad, now), '', String(bad))
})

test('formatExchanges：最新在后；每次来回拆成老大一条、她一条，缺的不出；带相对时间和渠道', () => {
  const now = local(2026, 11, 7, 15, 30)
  const chat = {
    ok: true,
    exchanges: [
      { at: isoAt(now - 50 * MIN), channel: '挂件', bv: null, owner: '啾啾，在房间里干嘛呢', fish: '' },
      { at: isoAt(local(2026, 11, 6, 17, 15)), channel: '私信', bv: null, owner: '是的，你也学学画画', fish: '好呀，人家学！' },
      { at: isoAt(local(2026, 11, 2, 14, 50)), channel: '评论', bv: 'BV1R6pE6TE4j', owner: ' @lucian的小跟班 看看 ', fish: '看到啦——' },
      { at: isoAt(local(2026, 11, 1, 10, 0)), channel: '私信', bv: null, owner: '', fish: '' },
      null, 'x',
    ],
  }
  const out = V.formatExchanges(chat, now)
  assert.deepEqual(out.map((m) => [m.who, m.text, m.timeText, m.channel]), [
    ['owner', '@lucian的小跟班 看看', '11-02 14:50', '评论'],
    ['fish', '看到啦——', '11-02 14:50', '评论'],
    ['owner', '是的，你也学学画画', '昨天 17:15', '私信'],
    ['fish', '好呀，人家学！', '昨天 17:15', '私信'],
    ['owner', '啾啾，在房间里干嘛呢', '50 分钟前', '挂件'],
  ])
  assert.equal(out[0].at, isoAt(local(2026, 11, 2, 14, 50)))
  assert.deepEqual(V.formatExchanges(chat.exchanges.slice(0, 1), now).length, 1, '也接数组')
  for (const bad of [null, undefined, {}, { exchanges: 'x' }, 'x']) assert.deepEqual(V.formatExchanges(bad, now), [], String(bad))
  assert.equal(V.exchangeKey(chat.exchanges[0]), `${chat.exchanges[0].at}\n啾啾，在房间里干嘛呢\n`)
  assert.notEqual(V.exchangeKey(chat.exchanges[0]), V.exchangeKey({ ...chat.exchanges[0], fish: '来啦' }), '同一分钟里她回了，指纹要变')
  assert.equal(V.exchangeKey(null), null)
})

test('clip / stripLeadingTime', () => {
  assert.equal(V.clip('  短  '), '短')
  assert.equal(V.clip('a'.repeat(40)), 'a'.repeat(40))
  assert.equal(V.clip('a'.repeat(41)), 'a'.repeat(39) + '…')
  assert.equal(V.clip('abcdef', 3), 'ab…')
  assert.equal(V.stripLeadingTime('11-05 10:00 看了一条'), '看了一条')
  assert.equal(V.stripLeadingTime('10:48；搜智能家居'), '搜智能家居')
  assert.equal(V.stripLeadingTime('没时间'), '没时间')
})

// ───────── 文件本身 ─────────

test('phone-view.js 一个 import 都没有（浏览器直接用）；app.js 不用 eval、fetch 带 key、只 import ./view.js；index.html 不引外部资源', () => {
  const view = fs.readFileSync(path.join(LIB, 'phone-view.js'), 'utf8')
  assert.ok(!/^\s*import\s/m.test(view), 'phone-view.js 不许 import')
  assert.ok(!/\bnode:/.test(view.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), '代码里不许出现 node:')
  assert.ok(!/\brequire\s*\(/.test(view))
  const app = fs.readFileSync(path.join(ASSETS, 'app.js'), 'utf8')
  const appCode = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  assert.ok(!/\beval\s*\(|new Function\s*\(/.test(appCode), '不用 eval')
  assert.ok(!/https?:\/\//.test(appCode), '不引外部资源')
  const imports = [...appCode.matchAll(/^\s*import\s[^\n]*from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1])
  assert.deepEqual(imports, ['./view.js'])
  assert.match(app, /'X-Desk-Fish-Key'/)
  assert.match(app, /localStorage/)
  assert.match(app, /replaceState/)
  assert.match(app, /visibilitychange/)
  for (const route of ['/status', '/chat?limit=', '/life', '/growth', '/say']) assert.ok(app.includes(`'${route}`) || app.includes(`\`${route}`), route)
  const html = fs.readFileSync(path.join(ASSETS, 'index.html'), 'utf8')
  assert.match(html, /<meta name="viewport"/)
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/)
  assert.match(html, /prefers-color-scheme: dark/)
  assert.match(html, /<html lang="zh-CN">/)
  assert.ok(!/https?:\/\//.test(html), '不引外部资源')
  assert.ok(!/<script(?![^>]*src=)/.test(html), '没有内联脚本')
  assert.match(html, /<script type="module" src="\/desk-fish\/phone\/app\.js">/)
  assert.match(html, /id="voice-slot"/, '底部留了放录音键的位置')
  for (const id of ['pic', 'headline', 'life', 'growth', 'chat', 'form', 'text', 'send', 'hint', 'gear', 'sheet', 'key-input', 'key-save', 'key-err']) {
    assert.ok(html.includes(`id="${id}"`), `index.html 少了 #${id}`)
  }
})

test('phoneFiles：路径写死、文件都在；五张图和 apps/widget/assets/sprites-v2 的字节一致', () => {
  const files = phoneFiles()
  assert.deepEqual(files.map((f) => f.path), [
    '/desk-fish/phone', '/desk-fish/phone/app.js', '/desk-fish/phone/view.js',
    '/desk-fish/phone/img/idle.png', '/desk-fish/phone/img/sleep.png', '/desk-fish/phone/img/watch.png', '/desk-fish/phone/img/phone.png', '/desk-fish/phone/img/happy.png',
  ])
  assert.equal(PHONE_PATH, '/desk-fish/phone')
  for (const f of files) assert.ok(fs.existsSync(f.file), f.file)
  assert.equal(files.find((f) => f.path === '/desk-fish/phone/view.js').file, path.join(LIB, 'phone-view.js'))
  for (const name of ['idle', 'sleep', 'watch', 'phone', 'happy']) {
    const a = fs.readFileSync(path.join(ASSETS, 'img', `${name}.png`))
    const b = fs.readFileSync(path.join(SPRITES, `${name}.png`))
    assert.ok(a.equals(b), `${name}.png 和 sprites-v2 不一致`)
    assert.ok(a.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), '是 PNG')
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(BRIDGE, 'package.json'), 'utf8'))
  assert.ok(pkg.files.includes('assets'), 'package.json files 要带 assets')
  assert.equal(pkg.exports['./phone'], './lib/phone.js')
  assert.equal(pkg.exports['./phone-view'], './lib/phone-view.js')
})

// ───────── 路由（假 ctx） ─────────

function mount(t) {
  const home = tmpdir(t)
  const H = { fish: path.join(home, 'desk-fish'), dsh: path.join(home, 'dsh'), bili: path.join(home, 'bili') }
  fs.mkdirSync(H.dsh, { recursive: true })
  fs.writeFileSync(path.join(H.dsh, 'whale-session.json'), JSON.stringify({ id: 'bili-whale' }))
  const saved = { DESK_FISH_HOME: process.env.DESK_FISH_HOME, DSH_HOME: process.env.DSH_HOME, BILI_AI_HOME: process.env.BILI_AI_HOME }
  Object.assign(process.env, { DESK_FISH_HOME: H.fish, DSH_HOME: H.dsh, BILI_AI_HOME: H.bili })
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')))
  const routes = {}
  const prompts = []
  const ctx = {
    webServer: { register(spec) { assert.equal(spec.kind, 'exact'); routes[spec.path] = spec; return () => {} } },
    sessionController: { prompt: async (req) => { prompts.push(req); return { ok: true } } },
    connection: {},
    get(name) { return this[name] },
    effect() {},
  }
  plugin.apply(ctx)
  H.key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  return { routes, prompts, H, logs }
}

/** 假请求/响应；body 是 Buffer（静态文件）或已 JSON.parse 的对象 */
async function call(routes, { method = 'GET', url, body, key, host = '127.0.0.1:57544' }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)])
  req.method = method
  req.url = url
  req.headers = { host, ...(key !== undefined ? { 'x-desk-fish-key': key } : {}) }
  const res = { headersSent: false, status: 0, chunks: [] }
  res.writeHead = (code, headers) => { res.status = code; res.headers = headers; res.headersSent = true }
  res.end = (s) => { if (s !== undefined) res.chunks.push(Buffer.isBuffer(s) ? s : Buffer.from(String(s))) }
  const spec = routes[url.split('?')[0]]
  assert.ok(spec, `没有路由 ${url}`)
  await spec.handler(req, res)
  const raw = Buffer.concat(res.chunks)
  const type = String(res.headers?.['Content-Type'] ?? '')
  return { status: res.status, headers: res.headers, raw, body: type.startsWith('application/json') && raw.length ? JSON.parse(raw.toString('utf8')) : raw }
}

const TAILNET = '100.79.219.19:57544'

test('路由：/desk-fish/phone 在 tailnet Host、不带 key 时 200 + HTML（no-cache、CSP）；Host evil.com → 403；POST → 405', async (t) => {
  const { routes, logs } = mount(t)
  assert.ok(logs.some((l) => l.includes('路由已挂载') && l.includes('/desk-fish/phone')), logs.join('\n'))
  const r = await call(routes, { url: '/desk-fish/phone', host: TAILNET })
  assert.equal(r.status, 200)
  assert.equal(r.headers['Content-Type'], 'text/html; charset=utf-8')
  assert.equal(r.headers['Cache-Control'], 'no-cache')
  assert.equal(r.headers['X-Content-Type-Options'], 'nosniff')
  assert.match(r.headers['Content-Security-Policy'], /default-src 'self'/)
  assert.equal(r.headers['Referrer-Policy'], 'no-referrer')
  assert.equal(r.headers['Content-Length'], r.raw.length)
  assert.ok(r.raw.equals(fs.readFileSync(path.join(ASSETS, 'index.html'))), '字节和源文件一致')
  assert.match(r.raw.toString('utf8'), /^<!doctype html>/i)
  for (const host of ['127.0.0.1:57544', 'localhost', '[fd7a:115c:a1e0::1]:57544', 'lushan-laptop.tail1234.ts.net', os.hostname()]) {
    assert.equal((await call(routes, { url: '/desk-fish/phone', host })).status, 200, host)
  }
  for (const host of ['evil.com', '10.0.0.9:57544', '192.168.1.2', '', '100.63.255.255']) {
    const bad = await call(routes, { url: '/desk-fish/phone', host })
    assert.equal(bad.status, 403, host)
    assert.deepEqual(bad.body, { ok: false, error: '不受信任的来源' })
  }
  const post = await call(routes, { method: 'POST', url: '/desk-fish/phone', host: TAILNET, body: '{}' })
  assert.equal(post.status, 405)
  assert.deepEqual(post.body, { ok: false, error: '只支持 GET' })
  const head = await call(routes, { method: 'HEAD', url: '/desk-fish/phone', host: TAILNET })
  assert.equal(head.status, 200)
  assert.equal(head.raw.length, 0, 'HEAD 只给头')
  assert.equal(head.headers['Content-Length'], r.raw.length)
})

test('路由：img/idle.png 是 image/png、字节和源文件一致、缓存一天；view.js 就是 lib/phone-view.js；app.js 是 JS', async (t) => {
  const { routes } = mount(t)
  const img = await call(routes, { url: '/desk-fish/phone/img/idle.png', host: TAILNET })
  assert.equal(img.status, 200)
  assert.equal(img.headers['Content-Type'], 'image/png')
  assert.equal(img.headers['Cache-Control'], 'public, max-age=86400')
  assert.ok(img.raw.equals(fs.readFileSync(path.join(SPRITES, 'idle.png'))), '和 apps/widget/assets/sprites-v2/idle.png 一致')
  assert.equal(img.headers['Content-Security-Policy'], undefined, '图不带 CSP')
  for (const name of ['sleep', 'watch', 'phone', 'happy']) {
    const r = await call(routes, { url: `/desk-fish/phone/img/${name}.png`, host: TAILNET })
    assert.equal(r.status, 200, name)
    assert.ok(r.raw.equals(fs.readFileSync(path.join(SPRITES, `${name}.png`))), name)
  }
  const view = await call(routes, { url: '/desk-fish/phone/view.js', host: TAILNET })
  assert.equal(view.status, 200)
  assert.equal(view.headers['Content-Type'], 'text/javascript; charset=utf-8')
  assert.equal(view.headers['Cache-Control'], 'no-cache')
  assert.ok(view.raw.equals(fs.readFileSync(path.join(LIB, 'phone-view.js'))))
  const app = await call(routes, { url: '/desk-fish/phone/app.js', host: TAILNET })
  assert.equal(app.status, 200)
  assert.equal(app.headers['Content-Type'], 'text/javascript; charset=utf-8')
  assert.ok(app.raw.equals(fs.readFileSync(path.join(ASSETS, 'app.js'))))
  // 不做前缀匹配：别的名字根本没有路由
  for (const url of ['/desk-fish/phone/img/done.png', '/desk-fish/phone/img/../../lib/state.js', '/desk-fish/phone/index.html', '/desk-fish/phone/']) {
    assert.equal(routes[url], undefined, `${url} 不该有路由`)
  }
  assert.equal(Object.keys(routes).filter((p) => p.startsWith('/desk-fish/phone')).length, 8, '只注册这 8 条')
})

test('路由：API 在 tailnet Host 上照样要 key——/status 带 key 200、没 key 401、错 key 401；/say 也一样', async (t) => {
  const { routes, prompts, H } = mount(t)
  const ok = await call(routes, { url: '/desk-fish/status', host: TAILNET, key: H.key })
  assert.equal(ok.status, 200, JSON.stringify(ok.body))
  assert.equal(ok.body.ok, true)
  assert.equal(ok.body.fish.name, '啾啾')
  const none = await call(routes, { url: '/desk-fish/status', host: TAILNET })
  assert.equal(none.status, 401)
  assert.deepEqual(none.body, { ok: false, error: 'key 不对' })
  assert.equal((await call(routes, { url: '/desk-fish/status', host: TAILNET, key: 'wrong' })).status, 401)
  assert.equal((await call(routes, { url: '/desk-fish/status', host: 'evil.com', key: H.key })).status, 403, 'Host 先于 key')
  for (const url of ['/desk-fish/chat?limit=8', '/desk-fish/life', '/desk-fish/growth']) {
    assert.equal((await call(routes, { url, host: '[fd7a:115c:a1e0::1]:57544', key: H.key })).status, 200, url)
    assert.equal((await call(routes, { url, host: TAILNET })).status, 401, url)
  }
  const say = await call(routes, { method: 'POST', url: '/desk-fish/say', host: TAILNET, key: H.key, body: JSON.stringify({ text: '手机上发的' }) })
  assert.equal(say.status, 200, JSON.stringify(say.body))
  assert.equal(prompts.length, 1)
  assert.equal((await call(routes, { method: 'POST', url: '/desk-fish/say', host: TAILNET, body: JSON.stringify({ text: 'x' }) })).status, 401)
  assert.equal(prompts.length, 1, '没 key 的没投进去')
})

test('路由：静态文件缺了 → 404 JSON，别的路由不受影响', async (t) => {
  const { makeFileHandler } = await import(path.join(LIB, 'phone.js'))
  const h = makeFileHandler({ path: '/desk-fish/phone/app.js', file: path.join(tmpdir(t), 'missing.js'), type: 'text/javascript; charset=utf-8', cache: 'no-cache' }, { isTrusted: () => true })
  const routes = { '/x': { handler: h } }
  const r = await call(routes, { url: '/x' })
  assert.equal(r.status, 404)
  assert.deepEqual(r.body, { ok: false, error: '文件不存在' })
})
