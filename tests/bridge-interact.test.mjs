/**
 * 桥插件「房间互动」的测试：lib/interact.js 的纯函数（请求体、按天记账、每天前 10 次计成长、汇总一句、小本本）、
 * POST /desk-fish/interact 路由（假 DSH ctx），以及记完以后 GET /desk-fish/growth 里多出来的 interactions 计数、称号和回忆。
 * 文件都在临时目录里。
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
const I = await import(path.join(LIB, 'interact.js'))
const G = await import(path.join(LIB, 'growth.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime()

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-interact-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

// ───────── 纯函数 ─────────

test('parseInteractBody：认 { counts } 和 { kind, count }；不认识的种类、不是正整数、空的都报中文错', () => {
  assert.deepEqual(I.parseInteractBody({ counts: { poke: 3, lamp: 1 } }), { counts: { poke: 3, lamp: 1 }, error: null })
  assert.deepEqual(I.parseInteractBody({ kind: 'poke' }), { counts: { poke: 1 }, error: null })
  assert.deepEqual(I.parseInteractBody({ kind: 'phone', count: 2, counts: { phone: 1 } }).counts, { phone: 3 }, '两种写法加起来')
  assert.equal(I.parseInteractBody({ counts: { poke: 999 } }).counts.poke, I.COUNT_MAX, '一次最多 200')
  assert.match(I.parseInteractBody({ counts: { sofa: 1 } }).error, /不认识的互动 "sofa"/)
  assert.match(I.parseInteractBody({ kind: 'poke', count: 0 }).error, /poke 的次数要是正整数/)
  assert.match(I.parseInteractBody({ counts: { poke: 1.5 } }).error, /正整数/)
  assert.match(I.parseInteractBody({ counts: [] }).error, /counts 要是对象/)
  assert.match(I.parseInteractBody({}).error, /一次互动都没有/)
  assert.match(I.parseInteractBody(null).error, /请求体要是对象/)
})

test('recordInteractions：按天累计、丢掉 90 天前的；每天前 10 次计成长；creditedEvents 的 id 按天不重复', () => {
  const day1 = local(2026, 11, 9, 10)
  let ledger = I.recordInteractions(I.emptyInteractLedger(), { poke: 7, lamp: 1 }, day1)
  assert.deepEqual(ledger.days, { '2026-11-09': { poke: 7, lamp: 1 } })
  ledger = I.recordInteractions(ledger, { poke: 5 }, day1 + 3600_000)
  assert.deepEqual(ledger.days['2026-11-09'], { poke: 12, lamp: 1 })
  assert.equal(I.dayTotal(ledger.days['2026-11-09']), 13)
  assert.equal(I.dayCredited(ledger.days['2026-11-09']), I.DAILY_CREDIT, '超过 10 次不涨')
  assert.equal(I.dayCredited({ poke: 4 }), 4)
  ledger = I.recordInteractions(ledger, { phone: 2 }, local(2026, 11, 10, 9))
  const events = I.creditedEvents(ledger)
  assert.equal(events.length, 12, '9 号 10 件 + 10 号 2 件')
  assert.equal(new Set(events.map((e) => e.id)).size, 12)
  assert.ok(events.every((e) => Number.isFinite(e.at)))
  assert.ok(events.filter((e) => e.id.startsWith('2026-11-10')).every((e) => e.at >= local(2026, 11, 10)))
  // 90 天前的丢掉
  const old = { version: 1, days: { '2026-07-01': { poke: 3 }, '2026-11-09': { poke: 1 } } }
  assert.deepEqual(Object.keys(I.recordInteractions(old, { lamp: 1 }, local(2026, 11, 10)).days), ['2026-11-09', '2026-11-10'])
  // 坏账本 → 空
  assert.deepEqual(I.parseInteractLedger('nope'), I.emptyInteractLedger())
  assert.deepEqual(I.parseInteractLedger(JSON.stringify({ days: { bad: { poke: 1 }, '2026-02-30': { poke: 1 }, '2026-11-09': { poke: '3', sofa: 2, lamp: 0 } } })).days, { '2026-11-09': { poke: 3 } })
  assert.equal(I.dayStart('2026-02-30'), null)
})

test('summaryLine / renderNotebook / interactMemories：一天一句，她的口吻', () => {
  assert.equal(I.summaryLine({ poke: 12, lamp: 2 }), '今天老大戳了我 12 下，按了两次台灯。')
  assert.equal(I.summaryLine({ phone: 1, laptop: 3, window: 11 }), '今天老大看了一次我的手机，瞄了三次我的电脑屏幕，开关了11次窗外的雨声。')
  assert.equal(I.summaryLine({}), null)
  assert.equal(I.summaryLine({ poke: 1 }, { today: false }), '老大戳了我 1 下。')
  const ledger = { version: 1, days: { '2026-11-10': { phone: 1 }, '2026-11-09': { poke: 12, lamp: 2 } } }
  const text = I.renderNotebook(ledger)
  assert.match(text, /^# 房间互动\n/)
  assert.ok(text.indexOf('## 2026-11-09') < text.indexOf('## 2026-11-10'), '按日期顺序')
  assert.match(text, /## 2026-11-09\n11月09日老大戳了我 12 下，按了两次台灯。/)
  const mem = I.interactMemories(ledger, 3, local(2026, 11, 20))
  assert.equal(mem.length, 2)
  assert.equal(I.interactMemories(ledger, 3, local(2026, 11, 10, 9))[0].at, local(2026, 11, 10, 9), '今天这条的时间就是现在')
  assert.deepEqual([mem[0].from, mem[0].text], ['room', '老大看了一次我的手机。'], '最新的那天在前')
  assert.ok(mem[0].at > mem[1].at)
})

// ───────── 路由 ─────────

function mount(t) {
  const home = tmpdir(t)
  const H = { dsh: path.join(home, 'dsh'), fish: path.join(home, 'fish'), bili: path.join(home, 'bili') }
  for (const d of Object.values(H)) fs.mkdirSync(d, { recursive: true })
  fs.mkdirSync(path.join(H.bili, 'notebooks'), { recursive: true })
  process.env.DSH_HOME = H.dsh
  process.env.DESK_FISH_HOME = H.fish
  process.env.BILI_AI_HOME = H.bili
  t.after(() => { delete process.env.DSH_HOME; delete process.env.DESK_FISH_HOME; delete process.env.BILI_AI_HOME })
  const routes = {}
  const logs = []
  const origLog = console.log, origWarn = console.warn
  console.log = (...a) => logs.push(a.join(' '))
  console.warn = (...a) => logs.push(a.join(' '))
  t.after(() => { console.log = origLog; console.warn = origWarn })
  const ctx = {
    webServer: { register(spec) { routes[spec.path] = spec; return () => {} } },
    sessionController: { prompt: async () => ({ ok: true }) },
    connection: {},
    get(name) { return this[name] },
    effect() {},
  }
  plugin.apply(ctx)
  H.key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  return { routes, H, logs }
}

async function call(routes, { method = 'GET', url, key, host = '127.0.0.1:57544', body }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))])
  req.method = method
  req.url = url
  req.headers = { host, ...(key !== undefined ? { 'x-desk-fish-key': key } : {}) }
  const res = { headersSent: false, status: 0, chunks: [] }
  res.writeHead = (code, headers) => { res.status = code; res.headers = headers; res.headersSent = true }
  res.end = (s) => { if (s !== undefined) res.chunks.push(String(s)) }
  await routes[url.split('?')[0]].handler(req, res)
  const text = res.chunks.join('')
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

test('POST /desk-fish/interact：和别的路由一样要 key、只认回环、只支持 POST；请求体不对 400；记进 interact.json、写小本本；/growth 多出 interactions', async (t) => {
  const { routes, H, logs } = mount(t)
  assert.ok(routes['/desk-fish/interact'], '路由挂上了')
  assert.ok(logs.some((s) => s.includes('/desk-fish/interact')), '启动日志里列出来')
  const post = (body, extra = {}) => call(routes, { method: 'POST', url: '/desk-fish/interact', key: H.key, body, ...extra })
  assert.equal((await post({ counts: { poke: 1 } }, { key: undefined })).status, 401)
  assert.equal((await post({ counts: { poke: 1 } }, { host: '10.0.0.9:57544' })).status, 403)
  assert.equal((await call(routes, { url: '/desk-fish/interact', key: H.key })).status, 405)
  assert.equal((await post('{bad')).status, 400)
  const badKind = await post({ counts: { sofa: 1 } })
  assert.equal(badKind.status, 400)
  assert.match(badKind.body.error, /不认识的互动/)
  assert.equal((await post({})).status, 400)

  const first = await post({ counts: { poke: 7, lamp: 2 } })
  assert.equal(first.status, 200)
  assert.equal(first.body.ok, true)
  assert.deepEqual([first.body.counts, first.body.total, first.body.credited], [{ poke: 7, lamp: 2 }, 9, 9])
  assert.equal(first.body.day, I.dayKey(Date.now()))
  const second = await post({ kind: 'poke', count: 5 })
  assert.deepEqual([second.body.counts.poke, second.body.total, second.body.credited], [12, 14, I.DAILY_CREDIT], '超过 10 次不再计成长')
  const ledger = JSON.parse(fs.readFileSync(path.join(H.fish, 'interact.json'), 'utf8'))
  assert.deepEqual(ledger.days[first.body.day], { poke: 12, lamp: 2 })
  const notebook = fs.readFileSync(path.join(H.bili, 'notebooks', '房间互动.md'), 'utf8')
  assert.match(notebook, /老大戳了我 12 下，按了两次台灯。/, '每天汇总一句写进小本本')
  assert.equal((notebook.match(/^## /gm) ?? []).length, 1, '一天一段，不是一戳一条')

  const growth = await call(routes, { url: '/desk-fish/growth', key: H.key })
  assert.equal(growth.status, 200)
  assert.equal(growth.body.counts.interactions, I.DAILY_CREDIT, '今天计了 10 次')
  assert.equal(growth.body.xp, G.GROWTH.xp.interactions * I.DAILY_CREDIT + G.GROWTH.xp.days * 1, '每次和回一句话相当（2 经验）+ 来了一天')
  assert.ok(growth.body.titles.some((x) => x.id === 'first-poke'), '第一次被老大戳')
  assert.ok(growth.body.recent.some((m) => m.from === 'room' && /戳了我 12 下/.test(m.text)), '回忆里有今天这一句')
  // 再报：growth 缓存失效，计数跟着变（今天已经满 10，所以不变；换个检查：账本里的次数变了）
  await post({ counts: { window: 1 } })
  assert.equal(JSON.parse(fs.readFileSync(path.join(H.fish, 'interact.json'), 'utf8')).days[first.body.day].window, 1)
})

test('growth：COUNT_KEYS 多了 interactions，经验 2，称号「第一次被老大戳」「老大的玩伴」', () => {
  assert.ok(G.COUNT_KEYS.includes('interactions'))
  assert.equal(G.GROWTH.xp.interactions, 2)
  assert.ok(G.GROWTH.titles.some((x) => x.id === 'first-poke' && x.count === 'interactions' && x.need === 1))
  assert.ok(G.GROWTH.titles.some((x) => x.id === 'interactions-100' && x.need === 100))
  const { growth } = G.computeGrowth({ firstAt: null, events: { interactions: I.creditedEvents({ days: { '2026-11-09': { poke: 30 } } }) }, memories: [] }, G.emptyLedger(), { now: local(2026, 11, 9, 12) })
  assert.equal(growth.counts.interactions, 10)
})
