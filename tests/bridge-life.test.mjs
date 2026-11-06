/**
 * 桥插件「她的生活」的测试：lib/life.js 的纯函数（作息、在做什么的解析规则、天气）+ GET /desk-fish/life 路由（假 DSH ctx）。
 * 日志/日记样本取自 Windows 上她的真实记录（rpid 抹掉了一部分）。时间都按本机时区构造，CI 在哪个时区都能过。
 * 全部放在临时目录里（DESK_FISH_HOME / DSH_HOME / BILI_AI_HOME），天气接口用假 fetch，不联网。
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
const L = await import(path.join(LIB, 'life.js'))
const plugin = (await import(path.join(LIB, 'index.js'))).default

const local = (y, mo, d, h = 0, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s).getTime()
const iso = (...a) => new Date(local(...a)).toISOString()
const MIN = 60 * 1000

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-life-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

// 真实配置的样子（Windows 记事本存的，带 BOM）
const CONFIG = '﻿' + JSON.stringify({
  owner: { name: '老大' },
  night: { windows: [{ start: '8:00', end: '12:00', wakes: 3 }, { start: '13:30', end: '17:00', wakes: 3 }, { start: '18:00', end: '20:00', wakes: 3 }, { start: '21:00', end: '23:00', wakes: 2 }], skipChance: 0.2 },
}, null, 2)

// ───────── 作息 ─────────

test('parseClockText / parseSchedule：H:MM、BOM、坏窗口跳过、按开始排序；没有窗口 → null', () => {
  assert.equal(L.parseClockText('8:00'), 480)
  assert.equal(L.parseClockText(' 13:30 '), 810)
  assert.equal(L.parseClockText('24:00'), 1440)
  for (const bad of ['24:01', '8:60', '8', '', null, 'x:00', '25:00']) assert.equal(L.parseClockText(bad), null, String(bad))
  assert.equal(L.minutesText(810), '13:30')
  assert.deepEqual(L.parseSchedule(CONFIG), { windows: [{ start: 480, end: 720 }, { start: 810, end: 1020 }, { start: 1080, end: 1200 }, { start: 1260, end: 1380 }], source: 'config' })
  const messy = JSON.stringify({ night: { windows: [{ start: '21:00', end: '23:00' }, { start: '23:30', end: '1:00' }, { start: 'x', end: '9:00' }, { start: '7:30', end: '11:00' }] } })
  assert.deepEqual(L.parseSchedule(messy).windows, [{ start: 450, end: 660 }, { start: 1260, end: 1380 }], '跨午夜和坏的跳过，按开始排序')
  for (const bad of [null, '', '{坏', '[]', '{}', JSON.stringify({ night: {} }), JSON.stringify({ night: { windows: [{ start: '9:00', end: '8:00' }] } })]) assert.equal(L.parseSchedule(bad), null, String(bad))
})

test('lifeClock：按配置的窗口切 sleep / morning / day / evening，边界含起点不含终点', () => {
  const schedule = L.parseSchedule(CONFIG)
  const table = [
    [[2026, 11, 6, 0, 30], 'sleep'],
    [[2026, 11, 6, 7, 59], 'sleep'],
    [[2026, 11, 6, 8, 0], 'morning'],
    [[2026, 11, 6, 11, 59], 'morning'],
    [[2026, 11, 6, 12, 0], 'day'],
    [[2026, 11, 6, 12, 45], 'day'], // 两个醒来窗口之间：醒着，只是不刷 B 站
    [[2026, 11, 6, 17, 59], 'day'],
    [[2026, 11, 6, 18, 0], 'evening'],
    [[2026, 11, 6, 22, 59], 'evening'],
    [[2026, 11, 6, 23, 0], 'sleep'],
    [[2026, 11, 6, 23, 59], 'sleep'],
  ]
  for (const [at, phase] of table) assert.equal(L.lifeClock({ schedule, now: local(...at) }).phase, phase, at.join('-'))
  const noon = L.lifeClock({ schedule, now: local(2026, 11, 6, 12, 0) })
  assert.deepEqual(noon, { phase: 'day', wakeAt: iso(2026, 11, 6, 8), bedAt: iso(2026, 11, 6, 23), wakeText: '8:00', bedText: '23:00', source: 'config' })
  const early = L.lifeClock({ schedule, now: local(2026, 11, 6, 6, 0) })
  assert.equal(early.wakeAt, iso(2026, 11, 6, 8), '天亮前：今天的起床时间')
  const late = L.lifeClock({ schedule, now: local(2026, 11, 6, 23, 30) })
  assert.equal(late.wakeAt, iso(2026, 11, 7, 8), '过了睡觉时间：明天的起床时间')
  assert.equal(late.bedAt, iso(2026, 11, 7, 23))
})

test('lifeClock：没有配置用固定作息（8:00–23:00，和现在的配置一样）；早窗口提前结束、睡得早也切得对', () => {
  const def = L.lifeClock({ now: local(2026, 11, 6, 9, 0) })
  assert.equal(def.source, 'default')
  assert.equal(def.phase, 'morning')
  assert.equal(def.wakeText, '8:00')
  assert.equal(def.bedText, '23:00')
  const early = { windows: [{ start: 360, end: 540 }, { start: 600, end: 1020 }] } // 6:00–9:00、10:00–17:00
  assert.equal(L.lifeClock({ schedule: early, now: local(2026, 11, 6, 8, 59) }).phase, 'morning')
  assert.equal(L.lifeClock({ schedule: early, now: local(2026, 11, 6, 9, 0) }).phase, 'day', '第一个窗口结束早上就结束')
  assert.equal(L.lifeClock({ schedule: early, now: local(2026, 11, 6, 16, 59) }).phase, 'day', '17:00 就睡：没有晚上')
  assert.equal(L.lifeClock({ schedule: early, now: local(2026, 11, 6, 17, 0) }).phase, 'sleep')
  const long = { windows: [{ start: 420, end: 900 }] } // 7:00–15:00：早上最晚到 12:00
  assert.equal(L.lifeClock({ schedule: long, now: local(2026, 11, 6, 12, 0) }).phase, 'day')
})

// ───────── 在做什么：解析规则 ─────────

test('classifyText：真实日志/日记原文 → 发动态 / 回评论 / 看视频 / 写日记 / 发呆（表）', () => {
  const table = [
    ['21:30 生物钟；ffmpeg 恢复；分享培根（审核中，已私信链接）；公开日记已发配图；fav 被闸门挡', 'post'],
    ['发了一条动态，配图是小鲸鱼', 'post'],
    ['11-06 09:44；搜缺氧更新，分享 BV1KVxv6rEhQ（rpid=319321759825）；feed 三天没好货', 'reply'],
    ['14:30 觉：逛热门/排行，看 MC 建筑 BV1o1xC6DEAa；自评 rpid=319142837921 state=17；日记补', 'reply'],
    ['16:28 下午；搜戴森球蓝图；收藏 +1；挂件来信已回', 'reply'],
    ['10:06 补一句：缺氧那条十几分钟还没进公开列表，链接已经私信给你，不重发。', 'reply'],
    ['09:57；搜 AI 实测，看 Zhan丨 Zhanbench（无字幕，抽帧+弹幕）；没叼，留候补', 'watch'],
    ['19:53 生物钟；ffmpeg 红，只读不发；看培根/光影饥荒/DroidDeck，三类达标，没分享', 'watch'],
    ['22:45；额度满只看；大力士石球（无字幕、抽帧与通知都被本地预算拦）；公开日记没发成', 'watch'],
    ['18:26 又醒。11-03 白鸦日报中午看过了，分享还卡着。', 'watch'],
    ['22:59；本地读取预算耗尽，deps 红；只写日记不看不发', 'diary'],
    ['今晚的日记写完了，本子也备份了', 'diary'],
    ['22:37 这一轮掷到不看。今天看了 11-03 白鸦日报（4:42），分享还卡审核；晚上不硬翻。', 'idle'],
    ['22:59 这一觉，体检第一条就红了：按规矩只看不发——可这回连「读」都被拦住，那就只能歇。', 'idle'],
    ['今天不想动，躺着', 'idle'],
    ['10:51 第三觉：日报未出；不重复', null],
    ['', null],
    [null, null],
  ]
  for (const [text, kind] of table) assert.equal(L.classifyText(text), kind, String(text))
})

test('logEvent：skip / blocked 的醒来算发呆，其它按 note 分类，看不出来也算发呆；detail 去掉开头时间', () => {
  const at = '2026-11-05T23:50:35.274Z'
  assert.deepEqual(L.logEvent({ at, kind: 'morning', note: '10:48；搜智能家居，看张超人 4000 全屋智能（9:58）；没叼' }),
    { kind: 'watch', at: Date.parse(at), detail: '搜智能家居，看张超人 4000 全屋智能（9:58）；没叼', source: 'log' })
  assert.equal(L.logEvent({ at, kind: 'night-skip', note: '16:42 觉：他回来=补记反馈；分享仍 17；不硬看' }).kind, 'idle')
  assert.equal(L.logEvent({ at, kind: 'night-skip', note: '21:30 分享 BV1xx 并发了动态' }).kind, 'idle', 'skip 以 kind 为准')
  assert.equal(L.logEvent({ at, kind: 'blocked', note: '看 BV1xx' }).kind, 'idle')
  assert.equal(L.logEvent({ at, kind: 'night', note: '体检通过' }).kind, 'idle')
  assert.equal(L.logEvent({ at, kind: 'night', note: '11-05 10:00 看了一条' }).detail, '看了一条')
  assert.equal(Array.from(L.logEvent({ at, kind: 'night', note: '看' + '长'.repeat(80) }).detail).length, 41, '截到 40 字 + …')
  assert.equal(L.logEvent(null), null)
  assert.equal(L.logEvent({ at: '不是时间', kind: 'night' }), null)
})

test('chatEvents：只算她回了话的块，时间取她回的那个时间（跨午夜算第二天），detail 只有渠道', () => {
  const text = [
    '# 聊天原文',
    '### 2026-11-02 14:50 / 14:56 · 评论（BV1R6pE6TE4j）',
    '老大原话：@lucian的小跟班 看看人家的小鱼还会画图',
    '人家原话：看到啦——可爱得有点惨。',
    '发送状态：rpid=…；thread 已见，公开。',
    '### 2026-11-04 18:58 · 私信',
    '老大原话：是的，你也学学画画',
    '人家原话：行吧，人家不问了，先自己画了一张试试',
    '### 2026-11-05 23:58 / 00:03 · 挂件',
    '老大原话：睡了吗',
    '人家原话：还没～',
    '### 2026-11-06 09:00 · 私信',
    '老大原话：在吗（还没回）',
    '### 坏标题',
    '人家原话：这块不算',
    '### 2026-11-31 10:00 · 私信',
    '人家原话：日期不存在',
    '### 2026-10-29 20:22 / 21:01 · 回复（BV1UAn36aEX3）',
    '人家原话：太好了',
  ].join('\n')
  assert.deepEqual(L.chatEvents(text), [
    { kind: 'reply', at: local(2026, 11, 2, 14, 56), detail: '回评论', source: 'chat' },
    { kind: 'reply', at: local(2026, 11, 4, 18, 58), detail: '回私信', source: 'chat' },
    { kind: 'reply', at: local(2026, 11, 6, 0, 3), detail: '回挂件', source: 'chat' },
    { kind: 'reply', at: local(2026, 10, 29, 21, 1), detail: '回复', source: 'chat' },
  ])
  assert.deepEqual(L.chatEvents(''), [])
  assert.deepEqual(L.chatEvents(null), [])
})

test('diaryEvents：日期跟着 ## 标题走，时间取标题（HH:MM）或段落开头；kind 按原文，看不出来算写日记', () => {
  const text = [
    '# 啾啾的日记',
    '残缺的一段 10:00 没有日期上下文，跳过',
    '## 2026-11-05（周四）· 给老大的信（22:59）',
    '',
    '这一觉，体检第一条就红了：那就只能歇。',
    '',
    '今天醒了九次。',
    '## 2026-11-06（周五）· 给老大的信',
    '09:44 醒来，预算回来了。搜「缺氧 更新」倒是捞到热的。',
    '这条叼给你了（rpid=319321759825），测试版的消息趁热。',
    '10:06 补一句：链接已经私信给你，不重发。',
    '| 2026-11-06 | BV1xx | 标题 | 10:30 想法 |',
    '## 偏好校准（2026-11-06）',
    '- 缺氧的更新解读，他要的是改了什么。',
    '25:00 不是时间',
  ].join('\n')
  const events = L.diaryEvents(text, { source: 'diary' })
  assert.deepEqual(events.map((e) => [new Date(e.at).getTime(), e.kind]), [
    [local(2026, 11, 5, 22, 59), 'idle'],
    [local(2026, 11, 6, 9, 44), 'watch'],
    [local(2026, 11, 6, 10, 6), 'reply'],
  ])
  assert.equal(events[0].detail, '这一觉，体检第一条就红了：那就只能歇。')
  assert.equal(events[1].detail, '醒来，预算回来了。搜「缺氧 更新」倒是捞到热的。', '去掉开头的时间')
  assert.ok(events.every((e) => e.source === 'diary'))
  assert.equal(L.diaryEvents('## 2026-11-06\n10:00 今天的事都记下来', { source: 'x' })[0].kind, 'diary', '看不出来就是写日记')
  assert.deepEqual(L.diaryEvents(''), [])
})

test('dynamicEvents / debriefEvent：发过的动态、正在看的视频（最新的 debrief 文件）', () => {
  const dyn = JSON.stringify({ entries: [{ at: '2026-11-04T09:07:12.773Z', preview: '搬家啦！' }, { at: '坏的' }, { at: '2026-11-04T10:35:42.217Z', preview: '' }] })
  assert.deepEqual(L.dynamicEvents('﻿' + dyn), [
    { kind: 'post', at: Date.parse('2026-11-04T09:07:12.773Z'), detail: '搬家啦！', source: 'dynamic' },
    { kind: 'post', at: Date.parse('2026-11-04T10:35:42.217Z'), detail: '发了一条动态', source: 'dynamic' },
  ])
  assert.deepEqual(L.dynamicEvents('{坏'), [])
  assert.deepEqual(L.dynamicEvents(null), [])
  const files = [
    { name: 'deep-BV17sxY6xEWK.txt', mtimeMs: 100 },
    { name: 'screen3-BV1Jc411p7oQ.txt', mtimeMs: 300 },
    { name: 'today-dynamic.txt', mtimeMs: 900 },
    { name: 'fish-grid.png', mtimeMs: 999 },
    { name: 'frames-BV1R6pE6TE4j.txt', mtimeMs: 200 },
  ]
  assert.deepEqual(L.debriefEvent(files), { kind: 'watch', at: 300, detail: '看 BV1Jc411p7oQ', source: 'whale-work' })
  assert.equal(L.debriefEvent([]), null)
  assert.equal(L.debriefEvent(null), null)
})

test('latestActivity：取最新一条；超过 20 分钟算发呆（记着上一件）；未来的丢掉；什么都没有 → 发呆', () => {
  const now = local(2026, 11, 6, 11, 0)
  const ev = (kind, minutesAgo, detail = kind) => ({ kind, at: now - minutesAgo * MIN, detail, source: 's' })
  assert.deepEqual(L.latestActivity([ev('watch', 12), ev('reply', 5, '回私信'), ev('diary', 30)], { now }),
    { kind: 'reply', since: new Date(now - 5 * MIN).toISOString(), detail: '回私信', source: 's' })
  assert.deepEqual(L.latestActivity([ev('watch', 25)], { now }),
    { kind: 'idle', since: new Date(now - 25 * MIN).toISOString(), detail: '上一件：看视频', source: 's' })
  assert.equal(L.latestActivity([ev('watch', 20)], { now }).kind, 'watch', '刚好 20 分钟还算')
  assert.equal(L.latestActivity([ev('idle', 50, '掷到不看')], { now }).detail, '掷到不看')
  assert.equal(L.latestActivity([ev('post', -10), ev('watch', 3)], { now }).kind, 'watch', '十分钟后的事件当成解析错了')
  assert.equal(L.latestActivity([ev('post', -4), ev('watch', 3)], { now }).kind, 'post', '几分钟的时钟差可以容忍')
  assert.equal(L.latestActivity([ev('watch', 3), ev('diary', 3)], { now }).kind, 'diary', '同一时刻取后来的')
  assert.equal(L.latestActivity([{ kind: 'dance', at: now }, null, { kind: 'watch', at: NaN }], { now }).kind, 'idle')
  assert.deepEqual(L.latestActivity([], { now }), { kind: 'idle', since: null, detail: null, source: null })
  assert.equal(L.latestActivity([ev('watch', 30)], { now, freshMs: 60 * MIN }).kind, 'watch', 'freshMs 可调')
})

// ───────── 天气 ─────────

test('weatherKind / parseWeatherConfig', () => {
  const table = [[0, 'clear'], [1, 'clear'], [2, 'cloudy'], [3, 'cloudy'], [45, 'cloudy'], [48, 'cloudy'], [51, 'rain'], [61, 'rain'], [67, 'rain'], [71, 'rain'], [80, 'rain'], [95, 'rain'], [99, 'rain'], [4, 'unknown'], [100, 'unknown'], [-1, 'unknown'], [null, 'unknown'], ['x', 'unknown'], [1.5, 'unknown']]
  for (const [code, kind] of table) assert.equal(L.weatherKind(code), kind, String(code))
  assert.deepEqual(L.parseWeatherConfig('﻿{"city":" Shanghai "}'), { city: 'Shanghai', latitude: null, longitude: null, refreshMs: 30 * MIN })
  assert.deepEqual(L.parseWeatherConfig('{"city":"上海","latitude":31.23,"longitude":121.47,"refreshMinutes":5}'), { city: '上海', latitude: 31.23, longitude: 121.47, refreshMs: 10 * MIN }, '最少 10 分钟')
  assert.deepEqual(L.parseWeatherConfig('{"latitude":0,"longitude":0}'), { city: null, latitude: 0, longitude: 0, refreshMs: 30 * MIN })
  for (const bad of [null, '', '{坏', '[]', '{}', '{"city":"  "}', '{"latitude":91,"longitude":0}', '{"latitude":1}']) assert.equal(L.parseWeatherConfig(bad), null, String(bad))
})

/** 假 Open-Meteo：geocoding 和 forecast 两个接口，记下请求过的 URL */
function fakeMeteo({ code = 61, found = true, fail = false } = {}) {
  const urls = []
  const fetchImpl = async (url) => {
    urls.push(String(url))
    if (fail) throw new Error('getaddrinfo ENOTFOUND api.open-meteo.com')
    if (String(url).startsWith(L.GEOCODE_URL)) return { ok: true, status: 200, json: async () => ({ results: found ? [{ name: '上海', latitude: 31.23, longitude: 121.47 }] : [] }) }
    return { ok: true, status: 200, json: async () => ({ current: { time: '2026-11-06T10:00', weather_code: code } }) }
  }
  return { fetchImpl, urls }
}

test('makeWeather：没配置 → unknown；配了城市先查经纬度再查天气，缓存 30 分钟，改城市立刻重查', async (t) => {
  const dir = tmpdir(t)
  const configFile = path.join(dir, 'weather.json')
  let now = local(2026, 11, 6, 10, 0)
  const meteo = fakeMeteo({ code: 61 })
  const logs = []
  const w = L.makeWeather({ configFile, fetchImpl: meteo.fetchImpl, clock: () => now, log: (m) => logs.push(m) })
  assert.deepEqual(w.current(), { kind: 'unknown', updatedAt: null, city: null, reason: '没配置城市（weather.json）' })
  assert.equal(meteo.urls.length, 0, '没配置不联网')

  fs.writeFileSync(configFile, JSON.stringify({ city: '上海' }))
  assert.deepEqual(w.current(), { kind: 'unknown', updatedAt: null, city: '上海', reason: '还没拉到' }, '第一次不等网络')
  await w.settled()
  assert.deepEqual(w.current(), { kind: 'rain', updatedAt: new Date(now).toISOString(), city: '上海' })
  assert.ok(meteo.urls[0].startsWith(`${L.GEOCODE_URL}?name=${encodeURIComponent('上海')}`))
  assert.ok(meteo.urls[1].startsWith(`${L.FORECAST_URL}?latitude=31.23&longitude=121.47&current=weather_code`))
  assert.ok(logs.some((m) => m.includes('上海 rain')))

  now += 29 * MIN
  w.current()
  await w.settled()
  assert.equal(meteo.urls.length, 2, '30 分钟内不重拉')
  now += 2 * MIN
  w.current()
  await w.settled()
  assert.equal(meteo.urls.length, 3, '到点只查天气，经纬度用缓存')

  fs.writeFileSync(configFile, JSON.stringify({ latitude: 39.9, longitude: 116.4 }))
  assert.equal(w.current().kind, 'unknown', '换了地方，旧城市的天气不算数')
})

test('makeWeather：拉不到 → unknown 带原因；之前拉到过的 3 小时内照用；找不到城市给中文提示；5 分钟后重试', async (t) => {
  const dir = tmpdir(t)
  const configFile = path.join(dir, 'weather.json')
  fs.writeFileSync(configFile, JSON.stringify({ city: '上海', latitude: 31.23, longitude: 121.47 }))
  let now = local(2026, 11, 6, 10, 0)
  let fail = false
  const urls = []
  const fetchImpl = async (url) => {
    urls.push(url)
    if (fail) throw new Error('getaddrinfo ENOTFOUND api.open-meteo.com')
    return { ok: true, json: async () => ({ current: { weather_code: 0 } }) }
  }
  const w = L.makeWeather({ configFile, fetchImpl, clock: () => now })
  w.current(); await w.settled()
  assert.equal(w.current().kind, 'clear')
  assert.ok(!urls[0].startsWith(L.GEOCODE_URL), '填了经纬度就不查城市')
  fail = true
  now += 31 * MIN
  w.current(); await w.settled()
  assert.equal(w.current().kind, 'clear', '拉失败但上次的还新鲜')
  now += 3 * 60 * MIN
  const stale = w.current()
  await w.settled()
  assert.equal(stale.kind, 'unknown')
  assert.match(stale.reason, /ENOTFOUND/)
  const before = urls.length
  now += 4 * MIN
  w.current(); await w.settled()
  assert.equal(urls.length, before, '失败后 5 分钟内不重试')
  now += 2 * MIN
  w.current(); await w.settled()
  assert.equal(urls.length, before + 1)

  const missing = L.makeWeather({ configFile: path.join(dir, 'nowhere.json'), fetchImpl })
  assert.equal(missing.current().reason, '没配置城市（weather.json）')
  const notFound = fakeMeteo({ found: false })
  const city = path.join(dir, 'city.json')
  fs.writeFileSync(city, JSON.stringify({ city: '不存在的城' }))
  const nf = L.makeWeather({ configFile: city, fetchImpl: notFound.fetchImpl })
  nf.current(); await nf.settled()
  assert.match(nf.current().reason, /找不到城市「不存在的城」/)
  const weird = L.makeWeather({ configFile: city, fetchImpl: fakeMeteo({ code: 'x' }).fetchImpl })
  fs.writeFileSync(city, JSON.stringify({ city: '上海' }))
  weird.current(); await weird.settled()
  assert.match(weird.current().reason, /weather_code/)
})

// ───────── 读盘汇总 + 路由 ─────────

/** 在 dir 下摆一套她的文件：配置、日志、日记、聊天原文、动态、debrief */
function seedFiles(dir, now) {
  const dsh = path.join(dir, 'dsh'), bili = path.join(dir, 'bili'), work = path.join(dsh, 'whale-work')
  fs.mkdirSync(path.join(bili, 'notebooks'), { recursive: true })
  fs.mkdirSync(work, { recursive: true })
  fs.writeFileSync(path.join(dsh, 'bili-whale.config.json'), CONFIG)
  const log = (minutesAgo, kind, note) => JSON.stringify({ at: new Date(now - minutesAgo * MIN).toISOString(), kind, target: null, note })
  fs.writeFileSync(path.join(dsh, 'whale-log.jsonl'), [log(90, 'night-skip', '掷到不看'), log(8, 'morning', '搜缺氧更新，分享 BV1KVxv6rEhQ'), ''].join('\n'))
  const old = new Date(now - 60 * MIN)
  fs.writeFileSync(path.join(dsh, 'whale-diary.md'), '## 2026-11-06\n09:00 看了一条\n')
  fs.utimesSync(path.join(dsh, 'whale-diary.md'), old, old)
  fs.writeFileSync(path.join(bili, 'notebooks', '聊天原文.md'), '### 2026-11-01 10:00 · 私信\n人家原话：在\n')
  fs.writeFileSync(path.join(bili, 'dynamic-log.json'), JSON.stringify({ entries: [{ at: new Date(now - 3 * 60 * MIN).toISOString(), preview: '搬家啦' }] }))
  return { dsh, bili, work }
}

test('readLife：读盘汇总；最新的来源变了，activity 跟着变', (t) => {
  const dir = tmpdir(t)
  const now = local(2026, 11, 6, 10, 0)
  const { dsh, bili, work } = seedFiles(dir, now)
  const life = L.readLife({ dshHome: dsh, biliHome: bili, workDir: work, now })
  assert.equal(life.clock.phase, 'morning')
  assert.equal(life.clock.source, 'config')
  assert.deepEqual(life.activity, { kind: 'reply', since: new Date(now - 8 * MIN).toISOString(), detail: '搜缺氧更新，分享 BV1KVxv6rEhQ', source: 'log' })
  assert.equal(life.weather.kind, 'unknown')
  // 她又开始看下一条：debrief 文件比日志新
  const f = path.join(work, 'deep-BV1Zz411x7ab.txt')
  fs.writeFileSync(f, '字幕…')
  const fresh = new Date(now - 2 * MIN)
  fs.utimesSync(f, fresh, fresh)
  assert.deepEqual(L.readLife({ dshHome: dsh, biliHome: bili, workDir: work, now }).activity, { kind: 'watch', since: fresh.toISOString(), detail: '看 BV1Zz411x7ab', source: 'whale-work' })
  // 一个小时后什么都没动：发呆
  assert.equal(L.readLife({ dshHome: dsh, biliHome: bili, workDir: work, now: now + 60 * MIN }).activity.kind, 'idle')
  // 文件全没有：固定作息 + 发呆，不抛错
  const empty = L.readLife({ dshHome: path.join(dir, 'nope'), biliHome: path.join(dir, 'nope2'), now })
  assert.equal(empty.clock.source, 'default')
  assert.deepEqual(empty.activity, { kind: 'idle', since: null, detail: null, source: null })
})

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

test('GET /desk-fish/life：和别的路由一样要 key、只认回环、只支持 GET；返回 clock / activity / weather', async (t) => {
  const { routes, H, logs } = mount(t)
  assert.ok(routes['/desk-fish/life'], '路由挂上了')
  assert.ok(logs.some((s) => s.includes('/desk-fish/life')), '启动日志里列出来')
  assert.equal((await call(routes, { url: '/desk-fish/life' })).status, 401)
  assert.equal((await call(routes, { url: '/desk-fish/life', key: 'wrong' })).status, 401)
  assert.equal((await call(routes, { url: '/desk-fish/life', key: H.key, host: '10.0.0.9:57544' })).status, 403)
  assert.equal((await call(routes, { url: '/desk-fish/life', key: H.key, method: 'POST' })).status, 405)

  const empty = await call(routes, { url: '/desk-fish/life', key: H.key })
  assert.equal(empty.status, 200)
  assert.equal(empty.headers['Cache-Control'], 'no-store')
  assert.deepEqual(Object.keys(empty.body), ['ok', 'at', 'clock', 'activity', 'weather'])
  assert.equal(empty.body.ok, true)
  assert.ok(Math.abs(Date.parse(empty.body.at) - Date.now()) < 10_000)
  assert.ok(L.PHASES.includes(empty.body.clock.phase))
  assert.equal(empty.body.clock.source, 'default', '没有生物钟配置用固定作息')
  assert.deepEqual(empty.body.activity, { kind: 'idle', since: null, detail: null, source: null })
  assert.deepEqual(empty.body.weather, { kind: 'unknown', updatedAt: null, city: null, reason: '没配置城市（weather.json）' })

  // 摆上她的文件（用真实的现在算时间）
  const now = Date.now()
  seedFiles(path.dirname(H.dsh), now)
  const full = await call(routes, { url: '/desk-fish/life?x=1', key: H.key })
  assert.equal(full.body.clock.source, 'config')
  assert.equal(full.body.clock.wakeText, '8:00')
  assert.equal(full.body.activity.kind, 'reply')
  assert.equal(full.body.activity.source, 'log')
})

test('GET /desk-fish/life：配了 weather.json 就在后台拉，请求只拿缓存（不等网络）；接口挂了也是 200', async (t) => {
  const urls = []
  let fail = false
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(String(url))
    if (fail) throw new Error('断网')
    return { ok: true, status: 200, json: async () => ({ current: { weather_code: 3 } }) }
  })
  const { routes, H, logs } = mount(t)
  assert.equal(urls.length, 0, '没配置时启动不联网')
  // 配置文件每次都重读：插件已经在跑，写上就生效，不用重启 DSH
  fs.writeFileSync(path.join(H.fish, 'weather.json'), JSON.stringify({ city: '上海', latitude: 31.23, longitude: 121.47 }))
  const first = await call(routes, { url: '/desk-fish/life', key: H.key })
  assert.deepEqual(first.body.weather, { kind: 'unknown', updatedAt: null, city: '上海', reason: '还没拉到' })
  await new Promise((r) => setTimeout(r, 10))
  const second = await call(routes, { url: '/desk-fish/life', key: H.key })
  assert.equal(second.body.weather.kind, 'cloudy')
  assert.ok(Date.parse(second.body.weather.updatedAt) > 0)
  assert.equal(urls.length, 1, '缓存里有就不再拉')
  assert.ok(logs.some((s) => s.includes('[desk-fish-bridge] 天气：上海 cloudy')))
  fail = true
  const third = await call(routes, { url: '/desk-fish/life', key: H.key })
  assert.equal(third.status, 200)
  assert.equal(third.body.weather.kind, 'cloudy', '没到刷新时间，照旧')
})
