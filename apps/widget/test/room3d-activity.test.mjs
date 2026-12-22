/**
 * 串起主进程、预加载脚本、房间页和立体控制器，验证翻译交接、收信、看视频和分享。
 * 文件和链接只在临时目录创建，时间可控。窗口、网络、翻译和绘制用替身，外链只记下地址。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { extractNote, mapStatus, statusLive } from '../lib/state.mjs'
import { walkFrame } from '../room3d/actor/walk.mjs'
import { clock, element, main, preloadRoom, read } from './harness.mjs'

const iso = (offset = 0) => new Date(Date.now() + offset).toISOString()
const reply = (channel = '挂件') => ({ channel, at: iso(), owner: '模拟问题', fish: '模拟回复' })
const share = () => ({ ...reply('评论分享'), bv: 'BV1Aa411111A' })
const writing = { phase: 'replying', tool: 'edit', detail: '在写回复' }

// 保留真实控制器的播放、暂停、试演、恢复和事件分发。只有舞台改为手动报告落座和动作结束。
function installPreview(room, advance) {
  const ctx = room.run('globalThis')
  const { els } = room
  ctx.document.body = element()
  ctx.window.matchMedia = () => Object.assign(element(), { matches: false })
  for (const [, id] of read('room/index.html').matchAll(/id="(room3d-[^"]+)"/g)) els[id] = element()
  els['room3d-toggle'].querySelector = () => element()
  els['room3d-controls'].querySelectorAll = () => []
  const view = els['room3d-view']
  view.replaceChildren = (...children) => { view.children = children }
  // 书桌的两个监听分别负责列表和暂停动作，同一点击应依次触发。
  for (const el of [els['desk-shares'], els['share-panel']]) el.addEventListener = (name, listener) => {
    const before = el.listeners[name]
    el.listeners[name] = event => { before?.(event); listener(event) }
  }
  els['desk-shares'].click = () => els['desk-shares'].listeners.click()
  const changes = []
  const current = () => changes.at(-1)
  let nextEvent
  const stage = {
    setLamp() {}, dispose() {}, pick: () => 'desk',
    render(seconds, _shot, playback) {
      const cmd = playback?.command ?? { activity: playback?.autonomous ? 'life' : 'demo' }
      if (cmd.activity !== current()?.activity || cmd.id !== current()?.id) changes.push({ ...cmd })
      const event = nextEvent
      nextEvent = null
      if (playback?.walk) return { ...walkFrame(playback.walk, seconds, {}), event }
      return { fps: 30, event }
    },
  }
  const source = read('room3d/controller.mjs').replace(/^export /gm, '')
  const bind = room.run('(() => {\n' + source + '\nreturn bindRoomPreview\n})()')
  ctx.bindRoomPreview = options => bind(options, async () => stage)
  async function click(id) {
    els['room3d-' + id].listeners.click({ clientX: 10, clientY: 20 })
    await room.settled()
    advance(64)
  }
  function report(phase, cmd = current()) {
    nextEvent = { ...cmd, phase }
    advance(96)
    assert.equal(nextEvent, null, '舞台应已绘制含动作回报的帧')
  }
  return { click, report, current, actions: () => changes.map(c => c.activity) }
}

// 只给本组翻译任务接入真实的文件查询与读取。让桌面目录、原稿和新旧输出都落在临时目录。
function pdfFiles(t, ctx) {
  const home = fs.mkdtempSync(join(tmpdir(), 'room-translation-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const desktop = join(home, 'Desktop')
  fs.mkdirSync(desktop)
  const input = join(home, '原稿.pdf')
  const output = join(desktop, '原稿.zh.dual.pdf')
  const sample = fs.readFileSync(new URL('../../../tests/fixtures/sample-en.pdf', import.meta.url))
  function write(file, bytes = sample, at = Date.now()) {
    fs.writeFileSync(file, bytes)
    // 留在指定毫秒内，避免秒数转浮点后向下舍入到前一毫秒。
    const seconds = (at + .25) / 1000
    fs.utimesSync(file, seconds, seconds)
    return file
  }
  write(input)
  ctx.os.homedir = () => home
  for (const name of ['existsSync', 'statSync', 'openSync', 'fstatSync', 'readSync', 'closeSync']) {
    ctx.fs[name] = fs[name]
  }
  return { home, desktop, input, output, sample, write }
}

async function setup(t, { flags = [], withShares = false, autonomous = false } = {}) {
  const time = clock(), widget = [], requests = [], opened = [], shown = []
  t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 16, 12) + time.now())
  const app = main({ time, send: channel => widget.push(channel) }, ['electron', '.', ...flags])
  const bridge = { history: [] }
  let files
  const ctx = app.run('globalThis')
  const jobs = []
  Object.assign(ctx, {
    mapStatus, statusLive, extractNote,
    shell: { showItemInFolder: path => shown.push(path), openExternal: async url => opened.push(url) },
    async fetch(url, options) {
      const path = new URL(url).pathname
      requests.push([options.method ?? 'GET', path, options.body])
      const data = path === '/desk-fish/status' ? bridge.status : { ok: true, exchanges: bridge.history }
      if (!data) throw new Error('替身断网')
      return { ok: true, json: async () => data }
    },
    async loadTranslator() {
      return { fake: false, translatePdf(path, options) {
        const job = Promise.withResolvers()
        jobs.push({ ...job, path, ...options })
        return job.promise
      } }
    },
  })
  app.run(`
    readBridgeKey = () => '测试钥匙'
    deskHidden = true
    screen.getPrimaryDisplay = () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } })
  `)
  const win = app.run('openRoom()')
  win.emit('ready-to-show')
  win.emit('show')
  const scene = JSON.parse(read('assets/room2/scene2.json'))
  scene.rigs = {} // 原画只走过渡片，不请求浏览器中的骨骼图片。
  const { room, sent, api } = preloadRoom(app, win, scene)
  function advance(ms) { time.advance(ms); room.time.advance(ms) }
  const preview = installPreview(room, advance)
  const events = channel => win.sent.filter(([name]) => name === channel).map(([, value]) => value)
  const signals = () => events('room:activity')
  async function poll(data = {}) {
    advance(1000)
    const count = requests.length
    const at = iso()
    const { tool, phase = 'watching', detail, since = at, pending = 0, latest, dm, state = 'awake' } = data ?? {}
    bridge.status = data && { ok: true, at, inbox: { pending }, chat: { lastIncomingAt: dm, latest },
      fish: { state, live: tool ? { tool, phase, at: data.at ?? at, since, detail } : null } }
    await app.run('poll()')
    await room.settled()
    assert.deepEqual(requests.slice(count), [['GET', '/desk-fish/status', undefined]], '沿用同一轮状态读取')
  }
  async function start() {
    files ??= pdfFiles(t, ctx)
    const { input, output, write } = files
    const count = jobs.length
    const task = app.handlers['fish:drop-pdf']({}, input)
    await room.settled()
    assert.equal(jobs.length, count + 1)
    const job = jobs.at(-1)
    assert.equal(job.path, input)
    return {
      progress: job.onProgress, skip: job.skipTranslation,
      finish(path = write(output)) { job.resolve({ outputPath: path }); return task },
      fail(error) { job.reject(error); return task },
    }
  }
  t.after(() => {
    assert.ok(!widget.includes('room:activity'))
    assert.deepEqual(requests.filter(([method, path, body]) =>
      method !== 'GET' || body != null || !['/desk-fish/status', '/desk-fish/chat'].includes(path)), [])
    const allowed = ['fish:scene-config', 'room:ready']
    if (withShares) allowed.push('room:shares', 'room:close-shares', 'room:open-share')
    assert.deepEqual(sent.filter(([name]) => !allowed.includes(name)), [], '不发消息或上报互动')
    assert.equal(opened.length, withShares ? 1 : 0)
    assert.equal(sent.filter(([name]) => name === 'room:open-share').length, opened.length)
    assert.doesNotMatch(JSON.stringify(signals()), /\.pdf|BV1|模拟问题|模拟回复|percent|原稿|译稿|在写回复/)
  })
  await room.settled()
  await preview.click('toggle')
  assert.equal(room.run('document.body.dataset.room3d'), 'ready')
  assert.equal(signals().length, 1, '首次就绪仅同步一次活动')
  if (!autonomous) {
    // 这批用例专查原跟随协议，仍通过页面按钮进入原来的空闲表现。
    await preview.click('life')
    assert.equal(preview.current().activity, 'idle')
  }
  return { ...preview, app, api, win, room, get files() { return files ??= pdfFiles(t, ctx) },
    opened, shown, bridge, requests, events, signals, advance, start, poll }
}

test('自主生活中拖入样本即接稿，只递回这一份，随后继续自主生活', async t => {
  const p = await setup(t, { autonomous: true })
  await p.poll()
  assert.equal(p.current().activity, 'life')
  const job = await p.start()
  const receive = p.current()
  assert.equal(receive.activity, 'receive')
  await job.finish()
  p.report('complete')
  assert.deepEqual(p.current(), { activity: 'translate', id: receive.id })
  p.report('ready')
  assert.deepEqual(p.current(), { activity: 'deliver', id: receive.id })
  p.report('complete')
  p.advance(6000)
  assert.equal(p.current().activity, 'life')
  assert.equal(p.actions().filter(action => action === 'deliver').length, 1)
  assert.deepEqual(p.shown, [p.files.output])
})

test('先做完也要等接稿结束和坐稳，主进程只给本次有效译稿一次成功信号', async t => {
  const p = await setup(t)
  const started = Date.now()
  const job = await p.start()
  const receive = p.current()
  assert.equal(receive.activity, 'receive')
  const jobId = p.signals().at(-1).jobId
  assert.ok(jobId)
  await job.finish()
  assert.equal(fs.statSync(p.files.output, { bigint: true }).mtimeMs, BigInt(started))
  p.advance(5000) // 跨过原画的「翻好了」计时器
  assert.deepEqual(p.shown, [p.files.output])
  assert.deepEqual(p.events('fish:bubble').map(b => b.text), ['翻好了'])
  assert.deepEqual(p.current(), receive)
  p.report('complete')
  assert.deepEqual(p.current(), { activity: 'translate', id: receive.id })
  p.report('complete') // 完成回报不能代替坐稳回报
  assert.equal(p.current().activity, 'translate')
  p.report('ready')
  assert.deepEqual(p.current(), { activity: 'deliver', id: receive.id })
  p.report('complete')
  p.api.roomReady({ hasScene: true })
  p.advance(5000)
  assert.deepEqual(p.actions(), ['life', 'idle', 'receive', 'translate', 'deliver', 'idle'])
  assert.deepEqual(p.signals().filter(s => s.completedId).map(s => s.completedId), [jobId])
  assert.equal(p.events('fish:translate-done').length, 1)
})

test('进度满格和旧任务回调不能代替当前任务的输出或落座', async t => {
  const p = await setup(t)
  const a = await p.start()
  p.report('complete')
  const old = p.current()
  p.report('ready')
  a.progress({ stage: 'Save PDF', percent: 100 })
  const other = p.files.write(join(p.files.home, '另一个.pdf'))
  await p.app.handlers['fish:drop-pdf']({}, other)
  assert.deepEqual(p.current(), old)
  assert.equal(p.events('fish:translate-done').length, 0)
  await a.finish()
  assert.equal(p.current().activity, 'deliver')
  const previous = p.signals().at(-1)
  assert.ok(previous.completedId)
  const b = await p.start()
  assert.equal(p.current().activity, 'receive')
  p.report('complete')
  const next = p.current()
  assert.notEqual(old.id, next.id)
  const phases = p.events('fish:writing-phase').length
  a.progress({ stage: '旧任务', percent: 50 })
  assert.equal(p.events('fish:writing-phase').length, phases)
  p.win.webContents.send('room:activity', previous)
  assert.deepEqual(p.current(), next, '旧稿的成功通知不得结束新稿')
  await b.finish()
  p.report('ready', old)
  assert.deepEqual(p.current(), next)
  p.report('ready')
  assert.deepEqual(p.current(), { activity: 'deliver', id: next.id })
  p.report('complete', { ...old, activity: 'deliver' })
  assert.equal(p.current().activity, 'deliver')
  p.report('complete')
  assert.equal(p.current().activity, 'idle')
  assert.equal(p.events('fish:translate-done').length, 2)
})

function noDelivery(p) {
  assert.ok(!p.actions().includes('deliver'))
  assert.deepEqual(p.signals().filter(s => s.completedId), [])
  assert.equal(p.events('fish:translate-done').length, 0)
  assert.ok(!p.events('fish:bubble').some(b => b.text === '翻好了'))
  assert.ok(!p.events('fish:state').some(s => s.state === 'happy'))
}

test('原稿及其软硬链接、缺失或不完整的译稿均不递稿也不报喜', async t => {
  const p = await setup(t)
  const { home, input, sample, write } = p.files
  function alias(name, link) {
    const target = join(home, name)
    // 让原稿的修改时间也足够新，确认链接确实按文件身份排除。
    link(write(input), target)
    return target
  }
  // 保留完整样本的头尾和索引，只让 startxref 指向交叉引用表第二个字节。
  const wrongOffset = sample.toString('latin1').replace(/(startxref\s+)(\d+)(?=\s+%%EOF)/,
    (_, prefix, offset) => prefix + (Number(offset) + 1))
  const candidates = [
    () => null,
    () => join(home, '已删除.pdf'),
    () => write(join(home, '空.pdf'), ''),
    () => { const dir = join(home, '目录.pdf'); fs.mkdirSync(dir); return dir },
    () => write(input),
    () => alias('硬链接.pdf', fs.linkSync),
    () => alias('软链接.pdf', fs.symlinkSync),
    () => write(join(home, '记录.log')),
    () => write(join(home, '纯文本.pdf'), 'this file contains text only'),
    () => write(join(home, '假文件头.pdf'), '普通文本\n%%EOF\n'),
    () => write(join(home, '仅有头尾.pdf'), '%PDF-1.7\nThis is plain text, with no pages or PDF objects.\n%%EOF\n'),
    () => write(join(home, '索引错位.pdf'), Buffer.from(wrongOffset, 'latin1')),
    () => write(join(home, '截断.pdf'), sample.subarray(0, sample.length - 6)),
    () => write(join(home, '旧稿.pdf'), sample, Date.now() - 60_000),
  ]
  for (const candidate of candidates) {
    const job = await p.start()
    p.report('complete')
    p.report('ready')
    assert.equal(p.current().activity, 'translate')
    const target = candidate()
    await job.finish(target)
    assert.equal(p.current().activity, 'idle', String(target))
    assert.match(p.events('fish:bubble').at(-1).text, /没有找到译稿/, String(target))
  }
  assert.deepEqual(p.shown, [])
  noDelivery(p)
})

test('读取期间路径被另一份文件替换，收起原文件且不发递稿信号', async t => {
  const p = await setup(t)
  const { home, output, write } = p.files
  const other = write(join(home, '替换件.pdf'))
  const io = p.app.run('fs')
  const closed = t.mock.method(io, 'closeSync')
  let reading
  io.readSync = (fd, ...args) => {
    const bytes = fs.readSync(fd, ...args)
    if (reading == null) {
      reading = fd
      fs.renameSync(other, output)
    }
    return bytes
  }
  const job = await p.start()
  p.report('complete')
  p.report('ready')
  await job.finish()
  assert.ok(Number.isInteger(reading))
  assert.deepEqual(closed.mock.calls.map(c => c.arguments[0]), [reading])
  assert.deepEqual(p.shown, [])
  noDelivery(p)
})

test('两种约定输出名都拒收未改写的旧稿，允许任务开始同一毫秒覆盖旧稿', async t => {
  const p = await setup(t)
  const { desktop, output, sample, write } = p.files
  for (const target of [output, join(desktop, '原稿.no_watermark.zh.dual.pdf')]) {
    // 旧文件的时间甚至与本次开始时间相同，不能只靠时间下限判成功。
    write(target)
    const old = fs.statSync(target, { bigint: true })
    assert.equal(old.mtimeMs, BigInt(Date.now()))
    const stale = await p.start()
    p.report('complete')
    p.report('ready')
    const count = p.events('fish:translate-done').length
    await stale.finish(target)
    assert.equal(p.current().activity, 'idle')
    assert.equal(p.events('fish:translate-done').length, count)
    assert.match(p.events('fish:bubble').at(-1).text, /没有找到译稿/)
    assert.equal(p.shown.length, count)

    const started = Date.now()
    const fresh = await p.start()
    write(target, sample)
    const next = fs.statSync(target, { bigint: true })
    assert.equal(next.ino, old.ino, '就地覆盖，文件号不变')
    assert.equal(next.mtimeMs, BigInt(started))
    await fresh.finish(target)
    assert.equal(p.events('fish:bubble').at(-1).text, '翻好了')
    assert.equal(p.events('fish:translate-done').length, count + 1)
    assert.equal(p.shown.at(-1), target)
    p.report('complete')
    p.report('ready')
    assert.equal(p.current().activity, 'deliver')
    p.report('complete')
  }
  assert.equal(p.actions().filter(a => a === 'deliver').length, 2)
})

test('失败和取消即使留下完整 PDF 也不报喜或递稿', async t => {
  const p = await setup(t)
  const abort = Object.assign(new Error('模拟中止'), { name: 'AbortError' })
  for (const outcome of [new Error('模拟失败'), new Error('已取消'), abort]) {
    const job = await p.start()
    p.report('complete')
    p.report('ready')
    assert.equal(p.current().activity, 'translate')
    p.files.write(p.files.output)
    await job.fail(outcome)
    assert.equal(p.current().activity, 'idle', String(outcome))
  }
  assert.deepEqual(p.shown, [])
  noDelivery(p)
})

test('离线跳过仍可展示处理文件，模块未接入也不能演接稿或递稿', async t => {
  const p = await setup(t, { flags: ['--skip-translation'] })
  const skipped = await p.start()
  assert.equal(skipped.skip, true)
  await skipped.finish()
  const { input, output } = p.files
  assert.deepEqual(p.shown, [output])
  assert.equal(p.events('fish:bubble').at(-1).text, '已跳过翻译')
  p.app.run('skipTranslation = false')
  p.advance(1)
  p.app.run('globalThis').loadTranslator = async () => ({
    fake: true, translatePdf: async () => ({ outputPath: p.files.write(output) }),
  })
  await p.app.handlers['fish:drop-pdf']({}, input)
  assert.deepEqual(p.shown, [output])
  assert.deepEqual(p.actions(), ['life', 'idle'])
  assert.ok(!p.signals().some(s => s.jobId || s.completedId))
  noDelivery(p)
})

test('回原画再进屋只续写手头的稿，旧回报失效，隐藏或休眠时交稿不会事后补演', async t => {
  const p = await setup(t)
  const a = await p.start()
  p.report('complete')
  const first = p.current()
  await p.click('toggle')
  await p.click('toggle')
  assert.equal(p.current().activity, 'translate')
  assert.notEqual(p.current().id, first.id)
  await a.finish()
  p.report('ready', first)
  assert.equal(p.current().activity, 'translate')
  p.report('ready')
  assert.equal(p.current().activity, 'deliver')
  p.report('complete')

  const b = await p.start()
  p.room.visible(false)
  p.win.close()
  p.win.emit('hide')
  await b.finish()
  p.win.show()
  p.win.emit('show')
  p.room.visible(true)
  p.advance(100)
  assert.equal(p.current().activity, 'idle')

  const c = await p.start()
  p.app.run('suspendPolling()')
  await c.finish()
  p.app.run('resumePolling()')
  p.advance(3000)
  assert.equal(p.current().activity, 'idle')
  assert.equal(p.actions().filter(action => action === 'deliver').length, 1)
  assert.equal(p.signals().filter(s => s.completedId).length, 1)
  assert.deepEqual(p.shown, Array(3).fill(p.files.output))
})

test('画画试演期间不播收到的分享，切回跟随取最新活动，真实翻译自动接手', async t => {
  const p = await setup(t)
  await p.poll({ tool: 'bili.mjs feed' })
  await p.click('replay')
  assert.equal(p.current().activity, 'demo')
  assert.match(p.room.els['room3d-caption'].textContent, /试演/)
  const latest = share()
  await p.poll({ tool: 'bili.mjs comments', latest })
  assert.ok(p.signals().at(-1).shareId)
  assert.equal(p.current().activity, 'demo')
  await p.click('replay')
  assert.equal(p.current().activity, 'comments')
  assert.match(p.room.els['room3d-caption'].textContent, /评论/)
  assert.ok(!p.actions().includes('share'))
  await p.click('replay')
  const job = await p.start()
  assert.equal(p.current().activity, 'receive')
  await p.poll({ pending: 1, latest })
  await p.poll(null)
  p.report('complete')
  p.report('ready')
  assert.equal(p.current().activity, 'translate', '远端断线不取消本机任务')
  await job.finish()
  assert.equal(p.current().activity, 'deliver')
  p.report('complete')
  await p.poll({ pending: 1, latest })
  assert.equal(p.current().activity, 'idle')
  assert.ok(!p.actions().some(action => ['message', 'share'].includes(action)))
  assert.deepEqual(p.opened, [])
})

test('按明确工具分别挑视频、看视频、读字幕、翻评论和写草稿，过期或断线收手', async t => {
  const p = await setup(t)
  await p.poll({ tool: 'bili.mjs feed' })
  const count = p.signals().length
  await p.poll({ tool: 'bili.mjs feed' })
  assert.equal(p.signals().length, count, '重复读取不重复通知小屋')
  await p.poll({ tool: 'bili.mjs watch-video' })
  await p.poll({ tool: 'bili.mjs subtitles' })
  await p.poll({ tool: 'bili.mjs comments' })
  await p.poll({ tool: 'bili.mjs reply-draft', phase: 'posting' })
  await p.poll({ tool: 'bili.mjs comment', phase: 'posting' })
  await p.poll({ tool: 'bili.mjs comments', at: iso(-30 * 60_000) })
  await p.poll({ tool: 'edit', phase: 'working', detail: '在看视频' })
  await p.poll({ tool: 'bili.mjs search' })
  await p.poll(null)
  await p.poll({ state: 'sleep' })
  assert.deepEqual(p.actions(), ['life', 'idle', 'browse', 'view', 'subtitles', 'comments', 'draft', 'comment', 'idle', 'browse', 'idle', 'sleep'])
  assert.deepEqual(p.opened, [])
})

test('新信只读一次，回复要有对应的非空记录，写入后先收手机再演新分享', async t => {
  const p = await setup(t)
  await p.poll({ tool: 'bili.mjs feed' })
  const dm = iso()
  await p.poll({ dm })
  const message = p.current()
  assert.equal(message.activity, 'message')
  await p.poll({ dm, ...writing })
  assert.deepEqual(p.current(), message, '等读信动作收尾再写')
  p.report('complete')
  assert.deepEqual(p.current(), { activity: 'write', id: message.id })
  await p.poll({ dm, latest: reply('评论') })
  assert.equal(p.current().activity, 'waitReply')
  await p.poll({ dm, latest: { ...reply('私信'), fish: '  ' } })
  assert.equal(p.current().activity, 'waitReply')
  const latest = reply('私信')
  await p.poll({ dm, latest })
  assert.deepEqual(p.current(), { activity: 'reply', id: message.id })
  assert.equal(p.room.text.textContent, latest.fish)
  await p.poll({ dm, latest })
  const video = share()
  await p.poll({ latest: video, tool: 'bili.mjs comments' })
  assert.equal(p.current().activity, 'reply')
  p.report('complete')
  assert.equal(p.current().activity, 'share')
  p.report('complete')
  await p.poll({ latest: video, tool: 'bili.mjs comments' })
  assert.deepEqual(p.actions(), ['life', 'idle', 'browse', 'message', 'write', 'waitReply', 'reply', 'share', 'comments'])
  assert.deepEqual(p.opened, [])
})

test('挂件信收到后查推荐、翻评论再回到回复，重复状态和删信不重读', async t => {
  const p = await setup(t)
  await p.poll()
  await p.poll({ pending: 1 })
  const id = p.signals().at(-1).chat.id
  p.report('complete')
  await p.poll({ pending: 1, tool: 'bili.mjs feed' })
  await p.poll({ pending: 1, tool: 'bili.mjs comments' })
  await p.poll({ pending: 1, ...writing })
  assert.equal(p.signals().at(-1).chat.id, id)
  const latest = reply()
  await p.poll({ pending: 1, latest })
  assert.equal(p.current().activity, 'reply')
  p.report('complete')
  p.api.roomReady({ hasScene: true })
  await p.poll({ latest, phase: 'replying', tool: 'pwsh', detail: '在看老大的挂件留言' })
  assert.deepEqual(p.actions(), ['life', 'idle', 'message', 'browse', 'comments', 'write', 'reply', 'idle'])
})

test('重连只建立基准，离线、等待确认或手工锁定中断动作，过期信不补演', async t => {
  const p = await setup(t)
  const old = { pending: 1, latest: share(), dm: iso() }
  await p.poll(old)
  await p.poll(old)
  await p.poll({})
  const dm = iso()
  await p.poll({ dm })
  assert.equal(p.current().activity, 'message')
  await p.poll(null)
  assert.equal(p.current().activity, 'idle')
  const unseen = { latest: share(), dm: iso() }
  await p.poll(unseen)
  await p.poll(unseen)
  await p.poll({ tool: 'approval', phase: 'waiting', latest: { ...share(), bv: 'BV1Bb422222B' } })
  assert.equal(p.current().activity, 'idle')
  p.app.handlers['fish:set-state']({}, 'translate')
  await p.poll({ tool: 'bili.mjs feed', dm: iso() })
  assert.equal(p.current().activity, 'idle')
  p.app.handlers['fish:set-state']({}, null)
  await p.poll({ tool: 'bili.mjs feed' })
  assert.deepEqual(p.actions(), ['life', 'idle', 'message', 'idle', 'browse'])
})

test('普通聊天链接、评论、草稿、缺编号和过期记录不算分享，选中书桌具体卡片才可开原片', async t => {
  const p = await setup(t, { withShares: true })
  await p.poll()
  const chat = { ...reply('私信'), fish: '分享 https://www.bilibili.com/video/BV1Cc433333C/' }
  const comment = { ...share(), channel: '评论' }
  const draft = { ...share(), channel: '私信分享草稿' }
  const missing = { ...share(), bv: null }
  for (const latest of [chat, comment, draft, missing, { ...share(), at: iso(-60_000) }]) await p.poll({ latest })
  assert.deepEqual(p.actions(), ['life', 'idle'])
  const whale = share()
  await p.poll({ latest: whale })
  assert.equal(p.current().activity, 'share')
  p.report('complete')
  await p.poll({ latest: { ...whale, fish: '改过字的同一条分享' } })
  assert.deepEqual(p.actions(), ['life', 'idle', 'share', 'idle'])
  assert.ok(p.requests.every(([, path]) => path === '/desk-fish/status'))
  const boat = { ...share(), channel: '私信分享', bv: 'BV1Bb422222B' }
  p.bridge.history = [chat, comment, whale, missing, draft, boat]
  await p.click('view')
  assert.equal(p.room.els['share-panel'].open, true)
  assert.equal(p.requests.filter(([, path]) => path === '/desk-fish/chat').length, 1)
  const items = p.room.els['share-list'].children
  assert.deepEqual(Array.from(items, item => item.dataset.bv), [whale.bv, boat.bv])
  await items[1].listeners.click({ isTrusted: false, detail: 1 })
  assert.deepEqual(p.opened, [])
  await items[1].listeners.click({ isTrusted: true, detail: 1 })
  assert.deepEqual(p.opened, ['https://www.bilibili.com/video/BV1Bb422222B/'])
})

test('等待确认前已经读完的同一封信不重读，解除等待后仍能写回复', async t => {
  const p = await setup(t)
  await p.poll()
  await p.poll({ pending: 1 })
  const letter = p.signals().at(-1).chat.id
  p.report('complete')
  await p.poll({ pending: 1, phase: 'waiting', tool: 'approval' })
  assert.equal(p.current().activity, 'idle')
  // 只是确认结束，信箱数量未增加，读到的仍是先前那一封。
  await p.poll({ pending: 1 })
  await p.poll({ pending: 1, ...writing })
  assert.equal(p.signals().at(-1).chat.id, letter)
  assert.equal(p.actions().filter(a => a === 'message').length, 1, '同一来信只读一次')
  assert.equal(p.current().activity, 'write')
  await p.poll({ pending: 1, latest: reply() })
  assert.equal(p.current().activity, 'reply')
})

test('回信时暂停，尚未开始的分享过期后不再递平板', async t => {
  const p = await setup(t)
  await p.poll()
  const dm = iso()
  await p.poll({ dm })
  await p.poll({ dm, latest: reply('私信') })
  p.report('complete')
  assert.equal(p.current().activity, 'reply')
  await p.click('play')
  const data = { latest: share(), tool: 'bili.mjs feed' }
  await p.poll(data)
  assert.ok(p.signals().at(-1).shareId, '这条分享先排在回信后面')
  // 暂停只停绘制，状态仍在刷新。演过一半的分享可以收尾，这一条从未开始。
  for (let i = 0; i < 13; i++) { p.advance(4000); await p.poll(data) }
  assert.equal(p.signals().at(-1).shareId, null)
  assert.equal(p.current().activity, 'reply')
  await p.click('play')
  p.report('complete')
  assert.ok(!p.actions().includes('share'), '过期的排队动作应已撤销')
  assert.equal(p.current().activity, 'browse')
})
