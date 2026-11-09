/**
 * 养成（桥插件 GET /desk-fish/growth）在挂件这边的测试：
 * - lib/room.mjs：normalizeGrowth、状态条文字、growthNews（第一次只记不庆祝、同一个里程碑只庆祝一次、记录只往上合并）、celebrationText
 * - 主进程：pollGrowth 带 key 拉、推给房间页 fish:growth；新升一级 / 新得称号时 happy + 气泡、记进 widget.json 的 growth；
 *   重启后读回记录不再庆祝；翻译时先不庆祝；挪窗口保存时 growth 留着；404 推 null
 * - 房间页：状态条的内容、悬停 / 点她显示、离开后收起、庆祝时亮一下（同一句一次）、她坐进哪件家具哪件就是“她”、演示（?demo=1）里升一级
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeGrowth, growthCountsText, growthNextText, normalizeGrowthRecord, growthNews, celebrationText, sampleGrowth,
  GROWTH_POLL_MS, GROWTH_COUNT_LABELS,
} from '../lib/room.mjs'
import { HANDOFF_MS } from '../room/lib/scene.mjs'
import { renderer, main, roomRenderer, read } from './harness.mjs'

const NOW = Date.parse('2026-11-07T06:00:00.000Z')
const plain = (v) => JSON.parse(JSON.stringify(v))
/** 桥插件回的样子（sampleGrowth 再加 ok） */
const body = (options = {}) => ({ ...sampleGrowth(NOW, options), ok: true })

// ───────── lib/room.mjs ─────────

test('normalizeGrowth：规整计数、进度、称号、回忆；旧桥 / 坏的 → null；再规整一遍不变', () => {
  const g = normalizeGrowth(body())
  assert.equal(g.level, 4)
  assert.equal(g.title, '陪老大一周')
  assert.deepEqual(Object.keys(g.counts), Object.keys(GROWTH_COUNT_LABELS))
  assert.deepEqual(normalizeGrowth({ ...g, ok: true }), g)
  const messy = normalizeGrowth({ ok: true, level: 2, xp: 60, nextLevelAt: 40, progress: 7, counts: { days: '3', videos: -2, draws: 1.9 }, titles: [{ id: 'x' }, { id: 'a', title: '有' }], recent: [{ text: '' }, { text: ' 一句 ', at: 'x' }] })
  assert.equal(messy.nextLevelAt, null, '下一级比现在还少：不显示「还差」')
  assert.equal(messy.progress, 1)
  assert.deepEqual([messy.counts.days, messy.counts.videos, messy.counts.draws], [3, 0, 1])
  assert.deepEqual(messy.titles, [{ id: 'a', title: '有', at: null }])
  assert.deepEqual(messy.recent, [{ at: null, from: null, text: '一句' }])
  for (const bad of [null, undefined, [], 'x', { ok: false, level: 3 }, { ok: true }, { ok: true, level: 0 }, { ok: true, level: 2.5 }]) assert.equal(normalizeGrowth(bad), null, JSON.stringify(bad))
})

test('状态条文字：不是 0 的计数按固定顺序、最多 6 项；还差多少升级', () => {
  const g = normalizeGrowth(body())
  assert.equal(growthCountsText(g.counts), '来了 11 天 · 看了 37 条 · 分享 7 次 · 日记 8 天 · 回了 27 句 · 画了 3 张')
  assert.equal(growthCountsText({ draws: 1, tastes: 2 }), '画了 1 张 · 改口味 2 次')
  assert.equal(growthCountsText({}), '')
  assert.equal(growthNextText(g), '还差 71 升级')
  assert.equal(growthNextText({ xp: 10, nextLevelAt: null }), '')
})

test('growthNews：第一次只记不庆祝；之后新等级 / 新称号才算，同一个只算一次；记录只往上合并', () => {
  const g4 = normalizeGrowth(body())
  const first = growthNews(g4, null)
  assert.equal(first.baseline, true)
  assert.equal(first.news, null)
  assert.deepEqual(first.record, { level: 4, titles: g4.titles.map((t) => t.id) })
  assert.deepEqual(growthNews(g4, first.record), { record: first.record, news: null, baseline: false }, '没变：没有新东西')
  const g5 = normalizeGrowth(body({ level: 5, extraTitle: '看满 100 条' }))
  const second = growthNews(g5, first.record)
  assert.deepEqual(second.news, { level: 5, titles: ['看满 100 条'] })
  assert.equal(second.record.level, 5)
  assert.ok(second.record.titles.includes('demo-看满 100 条'))
  assert.equal(growthNews(g5, second.record).news, null, '同一个里程碑只庆祝一次')
  // 桥那边回退了（不该发生）：不庆祝，记录也不往下改
  assert.deepEqual(growthNews(g4, second.record), { record: normalizeGrowthRecord(second.record), news: null, baseline: false })
  // 只多了称号
  const onlyTitle = growthNews(normalizeGrowth(body({ level: 5, extraTitle: '第一次画自己' })), second.record)
  assert.deepEqual(onlyTitle.news, { level: null, titles: ['第一次画自己'] })
  assert.equal(growthNews(null, first.record).news, null)
  for (const bad of [{}, { level: 0 }, { level: 'x', titles: [] }, []]) assert.equal(normalizeGrowthRecord(bad), null)
  assert.deepEqual(normalizeGrowthRecord({ level: 3, titles: ['a', 'a', 1, 'b'] }), { level: 3, titles: ['a', 'b'] })
})

test('celebrationText：她的口吻，一两句', () => {
  assert.equal(celebrationText({ level: 5, titles: [] }), '人家升到 Lv.5 啦！')
  assert.equal(celebrationText({ level: null, titles: ['第一次画自己'] }), '拿到新称号「第一次画自己」啦！')
  assert.equal(celebrationText({ level: 6, titles: ['看满 100 条'] }), '升到 Lv.6 啦，还拿到「看满 100 条」！')
  assert.equal(celebrationText({ level: null, titles: ['a', 'b', 'c'] }), '一下子拿到「b」「c」！', '最多说两个')
  assert.equal(celebrationText(null), null)
  assert.equal(celebrationText({ level: null, titles: [] }), null)
})

// ───────── 主进程 ─────────

function mainForGrowth(stored = { x: 600, y: 200, room: { x: 50, y: 60, width: 1000, height: 700 } }, argv) {
  const ui = renderer()
  const app = main(ui, argv)
  app.run(`
    stored = ${JSON.stringify(stored)}
    writes = 0
    realRead = fs.readFileSync
    fs.readFileSync = (file, ...rest) => String(file).endsWith('widget.json') ? JSON.stringify(stored) : realRead(file, ...rest)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { writes++; stored = JSON.parse(data) }
    screen = {
      on() {},
      getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1280, height: 800 } }],
      getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }),
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    }
    tray = null
    win.getPosition = () => [600, 200]
    requests = []
    readBridgeKey = () => 'k3y'
    fetch = async (url, options) => { requests.push({ url, key: options.headers['X-Desk-Fish-Key'] }); return reply() }
    floating = initialPosition()
  `)
  app.reply = (value) => app.run(`replyBody = ${JSON.stringify(value)}; reply = () => ({ ok: true, status: 200, json: async () => replyBody })`)
  app.handlers['fish:open-room']()
  app.handlers['room:ready']({}, { hasScene: true })
  return { ui, app, room: app.windows[0] }
}
const lastGrowth = (room) => plain(room.sent.filter(([ch]) => ch === 'fish:growth').at(-1)?.[1] ?? null)

test('main：第一次拿到只记进 widget.json 不庆祝；新升一级 + 新称号 → 开心一下 + 气泡，同一个只庆祝一次；房间页拿到带 celebrate 的', async () => {
  const { ui, app, room } = mainForGrowth()
  assert.equal(lastGrowth(room), null, 'ready 时先推一次（还没有）')
  app.reply(body())
  await app.run('pollGrowth()')
  assert.deepEqual(plain(app.run('requests')), [{ url: 'http://127.0.0.1:57544/desk-fish/growth', key: 'k3y' }])
  assert.deepEqual(plain(app.run('stored.growth')), { level: 4, titles: ['first-day', 'first-video', 'first-reply', 'first-share', 'week'] })
  assert.deepEqual(plain(app.run('stored.room')), { x: 50, y: 60, width: 1000, height: 700 }, '别的字段留着')
  assert.equal(app.run('fish.activity'), null, '第一次不庆祝')
  assert.ok(!app.logs.some((s) => s.includes('[growth] 庆祝')))
  assert.deepEqual(lastGrowth(room), { ...normalizeGrowth(body()), celebrate: null })
  assert.ok(app.logs.includes('[growth] Lv.4 · 陪老大一周 · 429 经验'))
  assert.equal(app.run('growthText()'), 'Lv.4「陪老大一周」 · 还差 71 升级')
  // 没变：不写、不庆祝
  const writes = app.run('writes')
  await app.run('pollGrowth()')
  assert.equal(app.run('writes'), writes)
  // 升级 + 新称号
  app.reply(body({ level: 5, extraTitle: '看满 100 条' }))
  await app.run('pollGrowth()')
  const text = '升到 Lv.5 啦，还拿到「看满 100 条」！'
  assert.ok(app.logs.includes(`[growth] 庆祝：${text}`))
  assert.ok(app.logs.includes(`[bubble] ${text}`))
  assert.equal(app.run('fish.activity'), 'happy')
  assert.equal(app.run('currentView().state'), 'happy')
  assert.equal(app.run('stored.growth.level'), 5)
  assert.ok(app.run('stored.growth.titles').includes('demo-看满 100 条'))
  assert.deepEqual(lastGrowth(room).celebrate, { text }, '房间页把状态条亮一下')
  ui.time.advance(3000)
  assert.equal(app.run('fish.activity'), 'idle', '开心 3 秒')
  assert.equal(app.run('celebrating'), null)
  // 下一轮还是 Lv.5：不再庆祝
  const count = app.logs.filter((s) => s.includes('[growth] 庆祝')).length
  await app.run('pollGrowth()')
  await app.run('pollGrowth()')
  assert.equal(app.logs.filter((s) => s.includes('[growth] 庆祝')).length, count, '同一个里程碑只庆祝一次')
  assert.equal(lastGrowth(room).celebrate, null)
})

test('main：重启后从 widget.json 读回庆祝过的，不重复庆祝；翻译时先不庆祝也不记，下一轮再说；挪窗口保存时 growth 留着', async () => {
  const seen = { level: 5, titles: ['first-day', 'first-video', 'first-reply', 'first-share', 'week', 'demo-看满 100 条'] }
  const { ui, app } = mainForGrowth({ x: 600, y: 200, mode: 'compact', growth: seen })
  assert.deepEqual(plain(app.run('growthSeen')), seen)
  app.reply(body({ level: 5, extraTitle: '看满 100 条' }))
  const writes = app.run('writes')
  await app.run('pollGrowth()')
  assert.equal(app.run('writes'), writes, '没有新东西：不写')
  assert.ok(!app.logs.some((s) => s.includes('[growth] 庆祝')))
  // 翻译中升级：先不庆祝
  app.reply(body({ level: 6 }))
  app.run('translating = true')
  await app.run('pollGrowth()')
  assert.ok(!app.logs.some((s) => s.includes('[growth] 庆祝')))
  assert.equal(app.run('stored.growth.level'), 5, '没庆祝就不记')
  app.run('translating = false')
  await app.run('pollGrowth()')
  assert.ok(app.logs.includes('[growth] 庆祝：人家升到 Lv.6 啦！'))
  assert.equal(app.run('stored.growth.level'), 6)
  // 拖动挂件保存位置：growth 跟着写，不丢；旧的 mode 不写回去
  app.run('win.getPosition = () => [640, 210]')
  app.run('savePositionSoon()')
  ui.time.advance(500)
  const saved = plain(app.run('stored'))
  assert.deepEqual({ x: saved.x, y: saved.y, growth: saved.growth }, { x: 640, y: 210, growth: { level: 6, titles: seen.titles } })
  assert.deepEqual(Object.keys(saved).sort(), ['growth', 'room', 'sound', 'x', 'y'], '房间窗口开着就带上 room 和音效开关；旧的 mode 不写回去')
})

test('main：旧桥插件 404 → 推 null、说清楚要重启 DSH（同一个错误只说一次）；5 分钟一次，smoke / capture / 演示不拉；截图多一张 room-growth', async () => {
  const { app, room } = mainForGrowth()
  app.run("reply = () => ({ ok: false, status: 404, json: async () => ({}) })")
  await app.run('pollGrowth()')
  assert.equal(lastGrowth(room), null)
  assert.ok(app.logs.some((s) => s.includes('[growth] 拿不到：HTTP 404') && s.includes('重启 DSH')))
  const before = app.logs.length
  await app.run('pollGrowth()')
  assert.ok(!app.logs.slice(before).some((s) => s.includes('拿不到')))
  assert.equal(app.run('growthText()'), null)
  assert.equal(app.run('"growth" in stored'), false, '拿不到就不记')
  app.run("reply = () => ({ ok: true, status: 200, json: async () => ({ ok: true, clock: {} }) })")
  await app.run('pollGrowth()')
  assert.ok(app.logs.some((s) => s.includes('响应不是 growth 格式')))
  assert.equal(GROWTH_POLL_MS, 300_000)
  for (const flag of ['--smoke', '--room-demo', '--capture=/tmp/x']) {
    const { app: other } = mainForGrowth(undefined, ['electron', '.', flag])
    other.run('setInterval = () => 1; growthTimer = null; startGrowthPolling()')
    assert.equal(other.run('growthTimer'), null, flag)
  }
  const source = read('main.mjs')
  assert.ok(source.includes("name: 'room-growth'"))
  assert.match(source, /window\.roomDemo\.growthBar\(true\)/)
  assert.match(read('preload.cjs'), /onGrowth: \(cb\) => on\('fish:growth', cb\)/)
})

// ───────── 房间页 ─────────

async function room(options = {}) {
  const ui = roomRenderer(options)
  await new Promise((resolve) => setTimeout(resolve, 5))
  return ui
}
const her = { closest: (sel) => (sel.includes('#actor') ? {} : null) }
const bar = { closest: (sel) => (sel === '#growth' ? {} : null) }
const elsewhere = { closest: () => null }
const shown = (ui) => ui.growth.classList.contains('show')

test('房间页：收到 growth 填状态条（等级、称号、还差多少、进度、计数、最近一条回忆），只用 textContent；null 就收起', async () => {
  const ui = await room()
  assert.equal(ui.demo().currentGrowth(), null, 'Electron 里没推之前没有')
  ui.stage.listeners.pointerover({ target: her })
  assert.equal(shown(ui), false, '没数据：悬停也不出')
  ui.send('Growth', normalizeGrowth(body()))
  assert.equal(ui.growth.hidden, false)
  const [head, barEl, counts, memory] = ui.growth.children
  assert.deepEqual(head.children.map((c) => [c.className, c.textContent]), [['g-level', 'Lv.4'], ['g-title', '「陪老大一周」'], ['g-next', '还差 71 升级']])
  assert.equal(barEl.children[0].properties['--p'], '0.645')
  assert.equal(counts.textContent, '来了 11 天 · 看了 37 条 · 分享 7 次 · 日记 8 天 · 回了 27 句 · 画了 3 张')
  assert.equal(memory.textContent, '最近：老大今天夸人家画得像，偷偷开心了一下午')
  assert.equal(ui.growth.dataset.level, '4')
  // 没称号、没回忆
  ui.send('Growth', { ...body(), title: null, recent: [] })
  assert.equal(head.children[1].textContent, '刚搬进来')
  assert.equal(memory.hidden, true)
  ui.send('Growth', null)
  assert.equal(ui.growth.hidden, true)
  assert.doesNotMatch(read('room/room.js'), /innerHTML/)
})

test('房间页：右键她出状态条 8 秒（悬停、左键都不出）；指针停在状态条上不收，离开 1.2 秒后收起；点状态条收起；右键别处不出', async () => {
  const ui = await room()
  ui.send('Growth', normalizeGrowth(body()))
  const bed = ui.demo().her()
  assert.ok(bed, '她坐在床沿，有一块命中区')
  const [x, y, w, h] = bed.rect
  const onHer = [x + w / 2, y + h / 2]
  ui.stage.listeners.pointerover({ target: elsewhere })
  assert.equal(shown(ui), false)
  assert.equal(ui.demo().hover(...onHer), 'her', '悬停在她身上：手型 + 描边')
  assert.ok(ui.stage.classList.contains('hover-her'))
  assert.equal(shown(ui), false, '悬停不再出状态条')
  assert.equal(ui.demo().rightClick(x - 5, y - 5), false, '右键别处不出')
  assert.equal(shown(ui), false)
  assert.equal(ui.demo().rightClick(...onHer), true)
  assert.equal(shown(ui), true, '右键她：状态条')
  ui.time.advance(7900)
  assert.equal(shown(ui), true)
  ui.time.advance(200)
  assert.equal(shown(ui), false, '8 秒后收起')
  ui.demo().rightClick(...onHer)
  ui.stage.listeners.pointerover({ target: bar })
  ui.time.advance(60_000)
  assert.equal(shown(ui), true, '指针停在状态条上就一直在')
  ui.stage.listeners.pointerout({ target: bar, relatedTarget: elsewhere })
  ui.time.advance(1100)
  assert.equal(shown(ui), true)
  ui.time.advance(200)
  assert.equal(shown(ui), false, '离开 1.2 秒后收起')
  ui.demo().rightClick(...onHer)
  ui.stage.listeners.click({ target: bar })
  assert.equal(shown(ui), false, '点状态条收起')
  ui.demo().click(...onHer)
  assert.equal(shown(ui), false, '左键是戳她，不出状态条')
})

test('房间页：带 celebrate 的推送 → 状态条亮 6 秒、金边；同一句只亮一次', async () => {
  const ui = await room()
  ui.send('Growth', { ...normalizeGrowth(body({ level: 5 })), celebrate: { text: '人家升到 Lv.5 啦！' } })
  assert.equal(shown(ui), true)
  assert.ok(ui.growth.classList.contains('celebrate'))
  ui.time.advance(6100)
  assert.equal(shown(ui), false)
  assert.ok(!ui.growth.classList.contains('celebrate'))
  ui.send('Growth', { ...normalizeGrowth(body({ level: 5 })), celebrate: { text: '人家升到 Lv.5 啦！' } })
  assert.equal(shown(ui), false, '房间重开时补推的同一句不再亮')
  // 截图用：一直显示 / 收起
  assert.equal(ui.demo().growthBar(true), true)
  ui.time.advance(600_000)
  assert.equal(shown(ui), true)
  assert.equal(ui.demo().growthBar(false), false)
})

test('房间页：她坐进哪件家具，那件就是“她”（.her，悬停 / 点它出状态条）；站起来就不是了', async () => {
  const ui = await room()
  const demo = ui.demo()
  const anchor = demo.scene().anchors[demo.place().anchor]
  assert.ok(demo.seated() && anchor.composite, '进场坐在床上的合成图里')
  const marked = Object.entries(ui.things()).filter(([, t]) => t.el.classList.contains('her')).map(([name]) => name)
  assert.deepEqual(marked, [anchor.component])
  demo.state('happy') // 开心：单独画出来，站在家具旁
  demo.settle()
  assert.equal(demo.seated(), false)
  assert.deepEqual(Object.values(ui.things()).filter((t) => t.el.classList.contains('her')), [])
})

test('房间页演示（?demo=1）和浏览器直接打开：用假数据；演示里睡醒升一级——开心、气泡、状态条金边，然后回 idle', async () => {
  assert.equal((await room({ fish: null })).demo().currentGrowth().level, 4, '没有 window.fish：假数据')
  const ui = await room({ search: '?demo=1' })
  assert.equal(ui.demo().currentGrowth().level, 4)
  ui.time.advance(3000)
  assert.equal(shown(ui), true, '开头亮 5 秒')
  ui.time.advance(5000)
  assert.equal(shown(ui), false)
  ui.time.advance(44_600 - 8000)
  assert.equal(ui.demo().currentGrowth().level, 5)
  assert.equal(ui.stage.dataset.state, 'happy')
  assert.equal(ui.text.textContent, '升到 Lv.5 啦，还拿到「看满 100 条」！')
  assert.ok(ui.growth.classList.contains('celebrate'))
  ui.time.advance(HANDOFF_MS + 50)
  assert.notEqual(ui.stage.dataset.state, 'happy')
})
