/**
 * 桥插件「养成」的测试：lib/growth.js 的纯函数（曲线、各来源的解析、汇总、最高水位账本）、带缓存的读取器，
 * 和 GET /desk-fish/growth 路由（假 DSH ctx）。
 * 数据全是造的（格式照 Windows 上她的真实文件：whale-log.jsonl、两本日记、聊天原文和归档、quota.json、draw.log、
 * taste-log.jsonl、plans/*.json、whale-work 的 debrief 文件），放在临时目录里。时间按本机时区构造，CI 在哪个时区都能过。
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
const G = await import(path.join(LIB, 'growth.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime()
const iso = (ms) => new Date(ms).toISOString()

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-growth-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

// ───────── 曲线、称号表 ─────────

test('xpForLevel / levelFor：三角数列（L2=50、L3=150、L4=300、L5=500），边界含起点；levelFor 是反函数', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((L) => G.xpForLevel(L)), [0, 50, 150, 300, 500, 750])
  const table = [[0, 1], [49, 1], [50, 2], [149, 2], [150, 3], [299, 3], [300, 4], [499, 4], [500, 5], [-5, 1], [NaN, 1]]
  for (const [xp, level] of table) assert.equal(G.levelFor(xp), level, `xp=${xp}`)
  for (let L = 1; L <= 400; L++) {
    assert.equal(G.levelFor(G.xpForLevel(L)), L, `L=${L} 的门槛`)
    assert.equal(G.levelFor(G.xpForLevel(L + 1) - 1), L, `L=${L} 的上沿`)
  }
  assert.ok(Number.isInteger(G.levelFor(1e30)), '巨量经验也不挂')
  assert.equal(G.levelFor(100, 100), 2, 'levelStep 可调')
})

test('GROWTH 称号表：id 不重复、计数项都存在、门槛是正整数；每项计数都有经验值', () => {
  const ids = G.GROWTH.titles.map((t) => t.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const t of G.GROWTH.titles) {
    assert.ok(G.COUNT_KEYS.includes(t.count), t.id)
    assert.ok(Number.isInteger(t.need) && t.need >= 1, t.id)
    assert.ok(typeof t.title === 'string' && t.title.length <= 12, `${t.id} 的称号短`)
  }
  assert.deepEqual(Object.keys(G.GROWTH.xp).sort(), [...G.COUNT_KEYS].sort())
  for (const want of ['第一次画自己', '看满 100 条', '陪老大一个月']) assert.ok(G.GROWTH.titles.some((t) => t.title === want), want)
  assert.ok(Object.isFrozen(G.GROWTH) && Object.isFrozen(G.GROWTH.titles))
})

test('daysSince：同一天算 1 天，跨天按本机日历；没有 / 在未来 → 0', () => {
  assert.equal(G.daysSince(local(2026, 11, 7, 23, 59), local(2026, 11, 7, 0, 1)), 0, '在未来')
  assert.equal(G.daysSince(local(2026, 11, 7, 8), local(2026, 11, 7, 23)), 1)
  assert.equal(G.daysSince(local(2026, 11, 6, 23, 59), local(2026, 11, 7, 0, 1)), 2)
  assert.equal(G.daysSince(local(2026, 10, 28, 18, 59), local(2026, 11, 7, 12)), 11)
  assert.equal(G.daysSince(local(2026, 1, 1), local(2026, 12, 31)), 365)
  assert.equal(G.daysSince(null), 0)
})

test('memoryText：去掉路径、网址和开头的时间，截到 32 个字', () => {
  assert.equal(G.memoryText('21:10 存在 C:\\Users\\zhanshen\\.dsh\\shots\\a.png 里了'), '存在 … 里了')
  assert.equal(G.memoryText('看 https://www.bilibili.com/video/BV1xx 和 ~/x/y 还有 /Users/lucian/a'), '看 … 和 … 还有 …')
  assert.equal(G.memoryText('%USERPROFILE%\\.desk-fish\\inbox\\a.json 读完了'), '… 读完了')
  assert.equal(G.memoryText('  两个   空格  '), '两个 空格')
  const long = '一'.repeat(40)
  assert.equal(G.memoryText(long), '一'.repeat(32) + '…')
  assert.equal(G.memoryText('C:\\a\\b'), '', '只剩路径就是空的')
  assert.equal(G.memoryText(null), '')
})

// ───────── 各来源 ─────────

test('parseWhaleLog：最早一条的时间、note 里提到的 BV；坏行跳过', () => {
  const text = [
    JSON.stringify({ at: '2026-10-29T01:00:00.000Z', kind: 'night', note: '看 BV1Aa411111A 和 BV1Bb422222B' }),
    '{坏',
    JSON.stringify({ at: '2026-10-28T10:59:00.000Z', kind: 'night-skip', note: null }),
    '{"at":"2026-11',
  ].join('\n')
  const r = G.parseWhaleLog(text)
  assert.equal(r.firstAt, Date.parse('2026-10-28T10:59:00.000Z'), '取最早的，不是第一行')
  assert.deepEqual(r.videos.map((v) => v.id), ['BV1Aa411111A', 'BV1Bb422222B'])
  assert.deepEqual(G.parseWhaleLog(''), { firstAt: null, videos: [] })
  assert.deepEqual(G.parseWhaleLog(null), { firstAt: null, videos: [] })
})

test('parseDiary：## 标题里的日期去重（标题带（HH:MM）就用那个时间），「看过」表格里的 BV；日期不存在的跳过', () => {
  const text = [
    '# 啾啾的日记',
    '## 2026-10-28（周三）· 给老大的信',
    '今天搬进来了 BV1Zz499999Z（正文里的不算看过）',
    '## 2026-10-28 · 看过',
    '| 日期 | 视频 | 标题 | 人家的想法 |',
    '|---|---|---|---|',
    '| 2026-10-28 | BV1Aa411111A | 某个视频 | 好看 |',
    '## 偏好校准（2026-10-29 夜）',
    '## 第三次醒来（23:37）',
    '| 2026-10-29 | BV1Cc433333C | 没日期标题也接着上一个日期 | |',
    '## 2026-11-01 · 早上（08:15）',
    '## 2026-02-30 · 坏日期',
    '| 2026-02-30 | BV1Dd444444D | 坏日期下面的不算 | |',
  ].join('\n')
  const r = G.parseDiary(text)
  assert.deepEqual(r.days, [
    { id: '2026-10-28', at: local(2026, 10, 28) },
    { id: '2026-10-29', at: local(2026, 10, 29) },
    { id: '2026-11-01', at: local(2026, 11, 1, 8, 15) },
  ])
  assert.deepEqual(r.videos, [{ id: 'BV1Aa411111A', at: local(2026, 10, 28) }, { id: 'BV1Cc433333C', at: local(2026, 10, 29) }])
})

test('parseChatReplies：只算「人家原话」不空的块；她回的时刻取第二个时间（跨午夜算第二天）', () => {
  const text = [
    '# 聊天原文',
    '> 只留最近 50 次来回；更早的整段挪到 `聊天原文-归档/年-月.md`',
    '### 2026-10-28 20:03 / 20:13 · 评论（BV1Ff466666F）',
    '老大原话：在吗在吗',
    '人家原话：在的在的',
    '发送状态：rpid=1',
    '### 2026-10-29 23:50 / 00:05 · 私信',
    '老大原话：睡了吗',
    '人家原话：还没呢',
    '### 2026-10-30 10:00 · 挂件',
    '老大原话：在吗',
    '人家原话：',
    '### 2026-02-30 10:00 · 私信',
    '人家原话：坏日期',
    '### 不是标题',
    '人家原话：没有标题的块不算',
  ].join('\n')
  const r = G.parseChatReplies(text)
  assert.deepEqual(r.map((x) => [x.at, x.text]), [[local(2026, 10, 28, 20, 13), '在的在的'], [local(2026, 10, 30, 0, 5), '还没呢']])
  assert.ok(r[0].id.includes('20:03 / 20:13') && r[0].id.includes('在的在的'))
})

test('parseShares / parseDrawLog / parseTasteLog / planSkills', () => {
  const quota = JSON.stringify({ log: [
    { at: '2026-10-28T09:13:13.688Z', type: 'comment', auto: true, share: false, target: 'BV1Aa411111A' },
    { at: '2026-10-28T11:10:00.000Z', type: 'comment', auto: true, share: true, target: 'BV1Bb422222B' },
    { at: '2026-10-30T04:00:00.000Z', type: 'dm', auto: true, share: true, target: 'BV1Gg477777G' },
  ] })
  const s = G.parseShares('\uFEFF' + quota)
  assert.equal(s.shares.length, 2, 'share: true 的才算（评论 @ 和私信分享）')
  assert.deepEqual(s.videos.map((v) => v.id), ['BV1Bb422222B', 'BV1Gg477777G'], '分享过的视频算看过')
  assert.deepEqual(G.parseShares('{坏'), { shares: [], videos: [] })

  const draws = ['ok', 'fail', 'limit', 'ok'].map((kind, i) => JSON.stringify({ at: `2026-11-05T0${i}:00:00.000Z`, kind, desc: '鱼', file: `C:\\x\\${i}.png` })).join('\n') + '\n{坏'
  assert.deepEqual(G.parseDrawLog(draws).map((d) => d.at), [Date.parse('2026-11-05T00:00:00.000Z'), Date.parse('2026-11-05T03:00:00.000Z')])

  const taste = [{ kind: 'change', id: 'a1' }, { kind: 'revert', id: 'a2', reverts: ['a1'] }, { kind: 'change', id: 'a3' }].map((r) => JSON.stringify({ at: '2026-11-06T02:00:00.000Z', ...r })).join('\n')
  assert.deepEqual(G.parseTasteLog(taste).map((r) => r.id), ['a1', 'a3'], '撤回不扣，也不另算')

  const plan = { id: 'p', status: 'applied', applied_at: '2026-11-04T01:00:00.000Z', projects: [
    { name: 'PDF-Skill', kind: 'skill', result: { at: '2026-11-04T01:00:05.000Z', go: true, ok: true } },
    { name: 'mcp-x', kind: 'mcp', result: { go: true, ok: false } },
    { name: 'dry', kind: 'skill', result: { go: false, ok: true } },
    { name: 'no-at', kind: 'skill', result: { go: true, ok: true } },
  ] }
  assert.deepEqual(G.planSkills(plan), [{ id: 'pdf-skill', at: Date.parse('2026-11-04T01:00:05.000Z') }, { id: 'no-at', at: Date.parse('2026-11-04T01:00:00.000Z') }])
  assert.deepEqual(G.planSkills(null), [])
})

// ───────── 汇总和账本 ─────────

test('computeGrowth：什么都没有 → Lv.1、计数全 0、没有称号；不用写账本', () => {
  const { growth, changed } = G.computeGrowth({ firstAt: null, events: {}, memories: [] }, G.emptyLedger(), { now: local(2026, 11, 7) })
  assert.deepEqual(growth, {
    level: 1, title: null, xp: 0, nextLevelAt: 50, progress: 0, since: null,
    counts: { days: 0, videos: 0, shares: 0, diaryDays: 0, replies: 0, draws: 0, skills: 0, tastes: 0, interactions: 0 },
    titles: [], recent: [], milestones: [],
  })
  assert.equal(changed, false)
  assert.deepEqual({ ...G.emptyGrowth('读不了'), reason: '读不了' }, { ...growth, reason: '读不了' })
})

test('computeGrowth：按 id 去重；称号的时间是第 need 件事的时间、陪伴按第几天；升级时间是累计经验过线的那一刻', () => {
  const now = local(2026, 11, 7, 12)
  const collected = {
    firstAt: local(2026, 10, 28, 18, 59),
    events: {
      videos: [{ id: 'BV1', at: local(2026, 10, 28, 19) }, { id: 'BV1', at: local(2026, 10, 28, 18) }, { id: 'BV2', at: null }],
      draws: [{ id: 'd1', at: local(2026, 11, 5, 15) }],
      skills: [{ id: 's', at: local(2026, 11, 2, 9) }],
      tastes: [{ id: 't', at: local(2030, 1, 1) }], // 未来的时间夹到现在
      shares: [{ id: 's1', at: local(2026, 11, 6, 20) }],
    },
    memories: [
      { at: local(2026, 11, 6, 9), from: 'chat', text: '早' },
      { at: local(2026, 11, 7, 11), from: 'diary', text: '最新的' },
      { at: local(2031, 1, 1), from: 'diary', text: '未来的丢掉' },
    ],
  }
  const { growth, ledger, changed } = G.computeGrowth(collected, null, { now })
  assert.deepEqual(growth.counts, { days: 11, videos: 2, shares: 1, diaryDays: 0, replies: 0, draws: 1, skills: 1, tastes: 1, interactions: 0 })
  assert.equal(growth.xp, 110 + 6 + 8 + 10 + 15 + 5)
  assert.equal(growth.level, 3)
  assert.equal(growth.nextLevelAt, 300)
  assert.equal(growth.progress, 0.027, '(154 - 150) / 150')
  assert.equal(growth.since, iso(collected.firstAt))
  const at = Object.fromEntries(growth.titles.map((t) => [t.id, t.at]))
  assert.equal(at['first-day'], iso(local(2026, 10, 28)))
  assert.equal(at['first-video'], iso(local(2026, 10, 28, 18)), '同一个 BV 取最早')
  assert.equal(at.week, iso(local(2026, 11, 3)), '第 7 天的 0 点')
  assert.equal(at['first-skill'], iso(local(2026, 11, 2, 9)))
  assert.equal(at['first-draw'], iso(local(2026, 11, 5, 15)))
  assert.equal(at['first-taste'], iso(now), '未来的夹到现在')
  assert.equal(growth.title, '第一次自己改口味', '最近拿到的那个')
  assert.deepEqual(growth.titles.map((t) => t.id), ['first-day', 'first-video', 'first-skill', 'week', 'first-draw', 'first-share', 'first-taste'], '按拿到的先后')
  // 经验时间线：10-28 0 点 +10、18:00 +3、10-29 +10、10-30 +10、10-31 +10 → 43；11-01 +10 → 53 过 50
  assert.equal(ledger.earned['level:2'], iso(local(2026, 11, 1)))
  // 11-02 +10、skill +15 → 78；11-03、11-04、11-05 +30、draw +10 → 118；11-06 +10、share +8 → 136；11-07 +10 → 146；taste（夹到现在）+5 → 151 过 150
  // （BV2 没有时间，算进计数但不在时间线上，所以总经验 154 比时间线多 3）
  assert.equal(ledger.earned['level:3'], iso(now))
  assert.deepEqual(growth.milestones.map((m) => m.id), ['title:first-taste', 'level:3', 'title:first-share', 'title:first-draw', 'title:week'], '最新在前，同一时刻称号在前，最多 5 条')
  assert.deepEqual(growth.milestones[1], { id: 'level:3', kind: 'level', level: 3, title: 'Lv.3', at: iso(now) })
  assert.deepEqual(growth.recent, [{ at: iso(local(2026, 11, 7, 11)), from: 'diary', text: '最新的' }, { at: iso(local(2026, 11, 6, 9)), from: 'chat', text: '早' }])
  assert.equal(changed, true)
  assert.deepEqual(Object.keys(ledger), ['version', 'firstAt', 'counts', 'earned'])
  // 同样的数据、同一个账本：不用再写
  const again = G.computeGrowth(collected, ledger, { now: now + 60_000 })
  assert.equal(again.changed, false)
  assert.deepEqual(again.growth.titles, growth.titles, '拿到的时间不变')
})

test('computeGrowth：最高水位——来源变少（文件被删、挪去归档）也不倒退，等级和称号的时间以账本为准', () => {
  const now = local(2026, 11, 7, 12)
  const many = { firstAt: local(2026, 10, 1), events: { videos: Array.from({ length: 120 }, (_, i) => ({ id: `BV${i}`, at: local(2026, 10, 2) + i * 60_000 })) }, memories: [] }
  const first = G.computeGrowth(many, null, { now })
  assert.equal(first.growth.counts.videos, 120)
  assert.ok(first.growth.titles.some((t) => t.id === 'videos-100'))
  // debrief 文件被清掉、日志也轮换了（最早那条没了）
  const fewer = { firstAt: local(2026, 11, 1), events: { videos: [{ id: 'BV0', at: local(2026, 10, 2) }] }, memories: [] }
  const second = G.computeGrowth(fewer, first.ledger, { now: now + 1000 })
  assert.equal(second.growth.counts.videos, 120, '计数取最大值')
  assert.equal(second.growth.counts.days, first.growth.counts.days, '最早那天记在账本里')
  assert.equal(second.growth.level, first.growth.level)
  assert.deepEqual(second.growth.titles, first.growth.titles)
  assert.equal(second.changed, false)
  // 坏账本当空的
  assert.deepEqual(G.parseLedger('{坏'), G.emptyLedger())
  assert.deepEqual(G.parseLedger(JSON.stringify({ counts: { videos: -3, draws: '7', nope: 9 }, earned: { 'level:2': 'x', 'title:week': '2026-11-01T00:00:00.000Z' } })).counts.draws, 7)
  assert.deepEqual(Object.keys(G.parseLedger(JSON.stringify({ earned: { 'level:2': 'x', 'title:week': '2026-11-01T00:00:00.000Z' } })).earned), ['title:week'])
})

// ───────── 读盘 ─────────

const fmt = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const hm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/**
 * 摆一套她的文件。base 是「第一天」的 0 点（本机时区），D(第几天, 时, 分) 从它往后数。
 * 算出来：来了 11 天（看 now）、看了 5 条（BV 去重：日志、看过表格、debrief、分享）、分享 2 次、日记 3 天（含不给老大看的那本）、
 * 回了 3 句（归档 1 句 + 主文件 2 句，挪到一半的那块不重复算）、画了 2 张、装了 1 个 skill、改了 2 次口味 → 210 经验，Lv.3。
 */
function seed(dir, base) {
  const D = (day, h = 0, mi = 0) => { const d = new Date(base); d.setDate(d.getDate() + day); d.setHours(h, mi, 0, 0); return d.getTime() }
  const dsh = path.join(dir, 'dsh'), bili = path.join(dir, 'bili'), fish = path.join(dir, 'fish'), work = path.join(dsh, 'whale-work')
  const notebooks = path.join(bili, 'notebooks'), archive = path.join(notebooks, '聊天原文-归档')
  for (const d of [dsh, work, archive, path.join(fish, 'plans')]) fs.mkdirSync(d, { recursive: true })
  const w = (file, text) => fs.writeFileSync(file, text)
  w(path.join(dsh, 'whale-log.jsonl'), [
    { at: iso(D(0, 18, 59)), kind: 'night', target: null, note: `${hm(D(0, 18, 59))} 醒来：看 5 条；收藏 BV1Aa411111A；分享 BV1Bb422222B（审核中）` },
    { at: iso(D(1, 9)), kind: 'night-skip', target: null, note: '掷到不看' },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n{"at":"20')
  w(path.join(dsh, 'whale-diary.md'), [
    '# 啾啾的日记', '',
    `## ${fmt(D(0))}（周三）· 给老大的信`, '', '19:30 今天第一次搬进老大的电脑，有点紧张', '',
    `## ${fmt(D(0))} · 看过`, '', '| 日期 | 视频 | 标题 | 人家的想法 |', '|---|---|---|---|',
    `| ${fmt(D(0))} | BV1Aa411111A | 某个视频 | 好看 |`, `| ${fmt(D(0))} | BV1Cc433333C | 另一个 | 还行 |`, '',
    `## ${fmt(D(1))}（周四）· 给老大的信`, '', '21:10 老大今天夸人家了，图存在 C:\\Users\\zhanshen\\.dsh\\shots\\a.png', '',
  ].join('\n'))
  w(path.join(dsh, 'whale-diary-private.md'), ['# 啾啾的日记 · 不给老大看的那本', `## ${fmt(D(2))}`, '22:00 这句是秘密，不能出现在回忆里'].join('\n'))
  for (const [name, at] of [[`deep-BV1Cc433333C.txt`, D(0, 20)], ['watch-BV1Dd444444D.txt', D(2, 21)], ['subs-BV1Ee555555E.txt', D(2)], ['notes.txt', D(2)]]) {
    const f = path.join(work, name)
    w(f, '字幕…')
    fs.utimesSync(f, new Date(at), new Date(at))
  }
  const block = `### ${fmt(D(0))} 20:03 / 20:13 · 评论（BV1Ff466666F）\n老大原话：在吗在吗\n人家原话：在的在的\n发送状态：rpid=1\n`
  w(path.join(archive, `${fmt(D(0)).slice(0, 7)}.md`), `### ${fmt(D(0))} 19:00 / 19:05 · 私信\n老大原话：你好\n人家原话：老大好呀\n\n${block}`)
  w(path.join(notebooks, '聊天原文.md'), [
    '# 聊天原文', '> 只留最近 50 次来回', '', block,
    `### ${fmt(D(1))} 23:50 / 00:05 · 私信`, '老大原话：睡了吗', '人家原话：还没呢，在看视频', '',
    `### ${fmt(D(2))} 10:00 · 挂件`, '老大原话：在吗', '',
  ].join('\n'))
  w(path.join(bili, 'quota.json'), JSON.stringify({ log: [
    { at: iso(D(0, 17)), type: 'comment', auto: true, share: false, target: 'BV1Hh488888H' },
    { at: iso(D(0, 19, 10)), type: 'comment', auto: true, share: true, target: 'BV1Bb422222B' },
    { at: iso(D(2, 12)), type: 'dm', auto: true, share: true, target: 'BV1Gg477777G' },
  ] }, null, 2))
  w(path.join(fish, 'draw.log'), [
    { at: iso(D(8, 15)), kind: 'ok', desc: '趴在书桌上睡着', file: 'C:\\Users\\zhanshen\\.desk-fish\\draw\\1.png' },
    { at: iso(D(8, 15, 30)), kind: 'fail', desc: '再画一张', error: '超时' },
    { at: iso(D(8, 16)), kind: 'ok', desc: '在窗边', file: 'C:\\Users\\zhanshen\\.desk-fish\\draw\\2.png' },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n')
  w(path.join(fish, 'taste-log.jsonl'), [
    { at: iso(D(9, 10)), kind: 'change', id: 'c1', why: '想多看点画画' },
    { at: iso(D(9, 10, 30)), kind: 'revert', id: 'c2', reverts: ['c1'] },
    { at: iso(D(9, 11)), kind: 'change', id: 'c3', why: '还是想看' },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n')
  w(path.join(fish, 'plans', '20261104-a1.json'), JSON.stringify({ id: '20261104-a1', status: 'applied', applied_at: iso(D(7, 9)), projects: [
    { name: 'pdf-skill', kind: 'skill', result: { at: iso(D(7, 9)), go: true, ok: true } },
    { name: 'some-mcp', kind: 'mcp', result: { at: iso(D(7, 9)), go: true, ok: false } },
  ] }))
  w(path.join(fish, 'plans', '20261105-b2.json'), JSON.stringify({ id: '20261105-b2', status: 'pending', projects: [{ name: 'x', kind: 'skill' }] }))
  w(path.join(fish, 'plans', 'broken.json'), '{坏')
  return { dsh, bili, fish, work, D }
}

function reader(H) {
  return G.makeGrowthReader({ dshHome: H.dsh, biliHome: H.bili, fishHome: H.fish, workDir: () => H.work })
}

test('makeGrowthReader：读她的文件算出计数、等级、称号、回忆；不给老大看的那本只数日期不摘原话；写最高水位账本', (t) => {
  const H = seed(tmpdir(t), local(2026, 10, 28))
  const now = local(2026, 11, 7, 12)
  const g = reader(H).read(now)
  assert.deepEqual(g.counts, { days: 11, videos: 5, shares: 2, diaryDays: 3, replies: 3, draws: 2, skills: 1, tastes: 2, interactions: 0 })
  assert.equal(g.xp, 210)
  assert.equal(g.level, 3)
  assert.equal(g.nextLevelAt, 300)
  assert.equal(g.progress, 0.4)
  assert.equal(g.since, iso(H.D(0, 18, 59)))
  assert.equal(g.title, '第一次自己改口味')
  assert.deepEqual(g.titles.map((x) => x.id), ['first-day', 'first-video', 'first-diary', 'first-reply', 'first-share', 'week', 'first-skill', 'first-draw', 'first-taste'])
  assert.deepEqual(g.milestones.map((m) => m.id), ['title:first-taste', 'title:first-draw', 'title:first-skill', 'level:3', 'title:week'])
  assert.equal(g.milestones.find((m) => m.id === 'level:3').at, iso(H.D(7, 9)), '装上 skill 那一刻过 150')
  // 回忆：聊天里她的话 + 公开日记带时间的段落，最新在前；路径抹掉；秘密那本不出现
  assert.deepEqual(g.recent.map((m) => [m.from, m.text]), [
    ['chat', '还没呢，在看视频'],
    ['diary', '老大今天夸人家了，图存在 …'],
    ['chat', '在的在的'],
    ['diary', '今天第一次搬进老大的电脑，有点紧张'],
    ['chat', '老大好呀'],
  ])
  assert.ok(!JSON.stringify(g).includes('秘密'))
  assert.ok(!/zhanshen|[A-Z]:\\/.test(JSON.stringify(g)), '不带路径')
  const ledger = JSON.parse(fs.readFileSync(path.join(H.fish, 'growth.json'), 'utf8'))
  assert.deepEqual(ledger.counts, g.counts)
  assert.equal(ledger.earned['title:first-draw'], iso(H.D(8, 15)))
})

test('makeGrowthReader：按 mtime 缓存——没变的文件不重读，什么都没变直接给上次的结果；改了哪个只重读哪个', (t) => {
  const H = seed(tmpdir(t), local(2026, 10, 28))
  const now = local(2026, 11, 7, 12)
  const r = reader(H)
  const opened = []
  const realOpen = fs.openSync
  t.mock.method(fs, 'openSync', function (file, ...rest) { opened.push(String(file)); return realOpen.call(this, file, ...rest) })
  const first = r.read(now)
  assert.ok(opened.some((f) => f.endsWith('whale-diary.md')))
  assert.equal(first.counts.replies, 3)
  r.read(now) // 第一次写了账本，签名变了：再算一遍（文件都用缓存）
  opened.length = 0
  const third = r.read(now + 1000)
  assert.equal(r.read(now + 2000), third, '什么都没变：同一个结果')
  assert.deepEqual(opened, [], '一个文件都没打开')
  assert.deepEqual(third, first)
  // 她又回了一句：只重读聊天原文
  fs.appendFileSync(path.join(H.bili, 'notebooks', '聊天原文.md'), `\n### ${fmt(H.D(10))} 09:00 / 09:01 · 挂件\n老大原话：早\n人家原话：早呀老大\n`)
  const fourth = r.read(now + 3000)
  assert.equal(fourth.counts.replies, 4)
  assert.equal(fourth.recent[0].text, '早呀老大')
  assert.ok(opened.some((f) => f.endsWith('聊天原文.md')))
  assert.ok(!opened.some((f) => f.endsWith('whale-diary.md') || f.endsWith('draw.log')), '没变的不重读')
  // 第二天：日期变了要重算（来了几天 +1）
  assert.equal(r.read(local(2026, 11, 8, 9)).counts.days, 12)
})

test('makeGrowthReader：文件被清理、聊天原文挪去归档也不倒退；缺文件、坏文件都降级成 0', (t) => {
  const dir = tmpdir(t)
  const H = seed(dir, local(2026, 10, 28))
  const now = local(2026, 11, 7, 12)
  const before = reader(H).read(now)
  fs.rmSync(H.work, { recursive: true, force: true })
  fs.rmSync(path.join(H.bili, 'notebooks', '聊天原文-归档'), { recursive: true, force: true })
  fs.writeFileSync(path.join(H.fish, 'draw.log'), '')
  const after = reader(H).read(now + 60_000) // 新的读取器（DSH 重启）也一样
  assert.deepEqual(after.counts, before.counts)
  assert.equal(after.level, before.level)
  assert.deepEqual(after.titles, before.titles)
  // 什么都没有（新装）：Lv.1、全 0，不建账本
  const empty = { dsh: path.join(dir, 'x1'), bili: path.join(dir, 'x2'), fish: path.join(dir, 'x3'), work: null }
  const g = reader(empty).read(now)
  assert.equal(g.level, 1)
  assert.ok(Object.values(g.counts).every((n) => n === 0))
  assert.ok(!fs.existsSync(path.join(empty.fish, 'growth.json')))
  // 坏文件
  const bad = { dsh: path.join(dir, 'b1'), bili: path.join(dir, 'b2'), fish: path.join(dir, 'b3'), work: path.join(dir, 'b1', 'nope') }
  for (const d of [bad.dsh, path.join(bad.bili, 'notebooks'), path.join(bad.fish, 'plans')]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(bad.dsh, 'whale-log.jsonl'), '\u0000\u0001坏')
  fs.writeFileSync(path.join(bad.bili, 'quota.json'), '{坏')
  fs.writeFileSync(path.join(bad.fish, 'growth.json'), '[1,2')
  fs.writeFileSync(path.join(bad.fish, 'plans', 'a.json'), 'null')
  fs.mkdirSync(path.join(bad.bili, 'notebooks', '聊天原文.md')) // 是个目录
  assert.equal(reader(bad).read(now).level, 1)
})

// ───────── 路由 ─────────

function mount(t) {
  const home = tmpdir(t)
  const H = { fish: path.join(home, 'desk-fish'), dsh: path.join(home, 'dsh'), bili: path.join(home, 'bili') }
  fs.mkdirSync(H.dsh, { recursive: true })
  const saved = { DESK_FISH_HOME: process.env.DESK_FISH_HOME, DSH_HOME: process.env.DSH_HOME, BILI_AI_HOME: process.env.BILI_AI_HOME }
  Object.assign(process.env, { DESK_FISH_HOME: H.fish, DSH_HOME: H.dsh, BILI_AI_HOME: H.bili })
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
  const logs = []
  t.mock.method(console, 'log', (...a) => logs.push(a.join(' ')))
  t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')))
  const routes = {}
  const ctx = {
    webServer: { register(spec) { routes[spec.path] = spec; return () => {} } },
    sessionController: { prompt: async () => ({ ok: true }) },
    connection: {},
    get(name) { return this[name] },
    effect() {},
  }
  plugin.apply(ctx)
  H.key = fs.readFileSync(path.join(H.fish, 'bridge.key'), 'utf8').trim()
  return { routes, H, logs, home }
}

async function call(routes, { method = 'GET', url, key, host = '127.0.0.1:57544' }) {
  const req = Readable.from([])
  req.method = method
  req.url = url
  req.headers = { host, ...(key !== undefined ? { 'x-desk-fish-key': key } : {}) }
  const res = { headersSent: false, status: 0, chunks: [] }
  res.writeHead = (code, headers) => { res.status = code; res.headers = headers; res.headersSent = true }
  res.end = (s) => { if (s !== undefined) res.chunks.push(String(s)) }
  await routes[url.split('?')[0]].handler(req, res)
  const text = res.chunks.join('')
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers }
}

test('GET /desk-fish/growth：和别的路由一样要 key、只认回环、只支持 GET；什么都没有也是 200（Lv.1）', async (t) => {
  const { routes, H, logs } = mount(t)
  assert.ok(routes['/desk-fish/growth'], '路由挂上了')
  assert.ok(logs.some((s) => s.includes('/desk-fish/growth')), '启动日志里列出来')
  assert.equal((await call(routes, { url: '/desk-fish/growth' })).status, 401)
  assert.equal((await call(routes, { url: '/desk-fish/growth', key: 'wrong' })).status, 401)
  assert.equal((await call(routes, { url: '/desk-fish/growth', key: H.key, host: '10.0.0.9:57544' })).status, 403)
  assert.equal((await call(routes, { url: '/desk-fish/growth', key: H.key, method: 'POST' })).status, 405)
  const empty = await call(routes, { url: '/desk-fish/growth', key: H.key })
  assert.equal(empty.status, 200)
  assert.equal(empty.headers['Cache-Control'], 'no-store')
  assert.deepEqual(Object.keys(empty.body), ['ok', 'at', 'level', 'title', 'xp', 'nextLevelAt', 'progress', 'since', 'counts', 'titles', 'recent', 'milestones'])
  assert.equal(empty.body.ok, true)
  assert.equal(empty.body.level, 1)
  assert.deepEqual(empty.body.titles, [])
})

test('GET /desk-fish/growth：摆上她的文件（鱼工作目录按 bili-whale 的规则找）→ 等级、称号、计数；账本写进 DESK_FISH_HOME', async (t) => {
  const { routes, H } = mount(t)
  // 「第一天」= 10 天前的 0 点，今天就是第 11 天
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const base = new Date(today); base.setDate(base.getDate() - 10)
  const S = seed(path.join(path.dirname(H.dsh), 'seed'), base.getTime())
  for (const [from, to] of [[S.dsh, H.dsh], [S.bili, H.bili], [S.fish, H.fish]]) fs.cpSync(from, to, { recursive: true, preserveTimestamps: true })
  const r = await call(routes, { url: '/desk-fish/growth', key: H.key })
  assert.equal(r.status, 200)
  assert.equal(r.body.counts.days, 11)
  assert.equal(r.body.counts.videos, 5, 'debrief 文件在 $DSH_HOME/whale-work')
  assert.equal(r.body.level, 3)
  assert.ok(r.body.titles.some((x) => x.title === '第一次画自己'))
  assert.ok(fs.existsSync(path.join(H.fish, 'growth.json')))
  const again = await call(routes, { url: '/desk-fish/growth', key: H.key })
  assert.deepEqual({ ...again.body, at: null }, { ...r.body, at: null })
})
