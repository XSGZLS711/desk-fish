/**
 * 常驻挂件的状态推送、休眠与重连。用可控时钟、窗口、托盘和电源事件替身跑主进程，
 * 暂扣合盖前和开盖后的两次读取，模拟网络延迟。用翻译替身验证递稿后的姿势。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { main, renderer, roomRenderer } from './harness.mjs'
import { mapStatus, statusLive, extractNote } from '../lib/state.mjs'
import { embedDesk } from '../desktop3d/embed.mjs'

const settle = () => new Promise(setImmediate)
function report(state = 'awake', tool) {
  const at = new Date(Date.now()).toISOString()
  const live = tool && { phase: 'watching', tool, since: at, at }
  return { ok: true, at, fish: { state, live }, inbox: { pending: 0 } }
}
const events = (win, channel) => win.sent.filter(([name]) => name === channel).map(([, payload]) => payload)

function mount(t, { classic = false } = {}) {
  const ui = renderer(classic ? { deskFactory: embedDesk } : {})
  const app = main(ui)
  const power = new EventEmitter(), intervals = new Map()
  const calls = [], menus = [], opened = []
  let current, life, id = 0
  const origin = new Date(2026, 2, 1, 18, 59).getTime()
  t.mock.method(Date, 'now', () => origin + ui.time.now())
  Object.assign(app.run('globalThis'), {
    mapStatus, statusLive, extractNote, powerMonitor: power,
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [Date.now()])) } },
    setInterval(fn, ms) { intervals.set(++id, { fn, ms }); return id },
    clearInterval(key) { intervals.delete(key) },
    Menu: { buildFromTemplate(items) { menus.push(items); return items } },
    shell: { showItemInFolder() {}, openExternal: async url => opened.push(url) },
    fetch: async url => {
      const route = url.split('/').at(-1)
      calls.push(route)
      if (route === 'life' && life) return { ok: true, json: async () => life }
      if (route !== 'status') return { ok: false, status: 404 }
      const body = await current
      if (!body) throw new Error('测试断线')
      return { ok: true, json: async () => body }
    },
  })
  app.run(`
    fs.readFileSync = () => '{}'
    fs.writeFileSync = fs.mkdirSync = () => {}
    readBridgeKey = () => null
    screen.getPrimaryDisplay = () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } })
    createTray = () => { tray = { setContextMenu() {}, setToolTip() {}, isDestroyed: () => false } }
  `)
  app.appHandlers.ready()
  if (classic) app.run('useDesk = false')
  const win = app.windows[0]
  win.showInactive()
  const set = body => { current = body }
  const setLife = body => { life = body }
  const poll = body => { set(body); return app.run('poll()') }
  return { app, win, ui, time: ui.time, power, intervals, calls, menus, opened, set, setLife, poll }
}

test('状态没变时不重建托盘、不反复推送。新开的房间和重新加载的挂件都能拿到当前状态', async t => {
  const { app, win, menus, poll, calls, time } = mount(t)
  const states = target => events(target, 'fish:state')
  for (let i = 0; i < 12; i++) {
    await poll(report('sleep'))
    time.advance(5000)
  }
  assert.equal(calls.length, 12, '显示去重不能跳过读取')
  assert.equal(menus.length, 1)
  assert.equal(states(win).length, 1)
  assert.equal(states(win)[0].night, false)
  assert.equal(events(win, 'fish:desk').length, 1)
  const room = app.run('openRoom({ show: false })')
  await poll(report('sleep')) // 当地时间 19 点，只改变昼夜
  assert.equal(states(win).at(-1).night, true)
  assert.equal(states(room).length, 0)
  app.handlers['room:ready']()
  assert.equal(states(room).at(-1).state, 'sleep')
  assert.equal(states(room).at(-1).night, true)
  assert.equal(states(win).length, 2)
  app.handlers['fish:ready']()
  await settle()
  assert.equal(states(win).length, 3)
  assert.equal(states(room).length, 1)
  const pending = { ...report('sleep'), plans: [{ status: 'pending' }] }
  await poll(pending)
  assert.equal(states(win).at(-1).badge, true)
  assert.equal(states(room).at(-1).badge, true)
  assert.match(menus.at(-1)[0].label, /1 个方案待确认/)
  pending.plans.push({ status: 'pending' })
  await poll(pending)
  assert.match(menus.at(-1)[0].label, /2 个方案待确认/)
  assert.equal(states(room).length, 2, '只有数量变了，角标仍然一样')
})

test('托盘上的分享标签不变也要换到新视频，旧点击和过期点击都失效', async t => {
  const { menus, opened, poll, time } = mount(t)
  const share = async bv => {
    time.advance(1000)
    const data = report()
    data.chat = { latest: { at: data.at, bv, channel: '私信分享', fish: '测试记录' } }
    await poll(data)
    return menus.at(-1).find(item => item.label === '在 B 站打开这条分享')
  }
  await poll(report())
  const first = await share('BV1Aa411111A')
  const second = await share('BV1Bb422222B')
  first.click()
  assert.deepEqual(opened, [])
  second.click()
  assert.deepEqual(opened, ['https://www.bilibili.com/video/BV1Bb422222B/'])
  time.advance(30_000)
  second.click()
  assert.equal(opened.length, 1)
  await poll(report())
  assert.ok(!menus.at(-1).some(item => item.label === '在 B 站打开这条分享'))
})

test('休眠停止读取，开盖立即显示待机，不等前后两次请求返回。断线重连不会多开定时器', async t => {
  const { app, win, power, calls, intervals, time, set, poll, menus } = mount(t)
  const desk = () => events(win, 'fish:desk').at(-1)
  const rates = () => [...intervals.values()].map(item => item.ms).sort((a, b) => a - b)
  set(report('busy', 'bili.mjs feed'))
  app.handlers['fish:ready']()
  await settle()
  assert.equal(desk().command.activity, 'browse')
  assert.deepEqual(rates(), [1000, 60_000, 300_000])
  time.advance(1000)
  const share = report('busy', 'bili.mjs feed')
  share.chat = { latest: { at: share.at, bv: 'BV1Aa411111A', channel: '私信分享', fish: '测试记录' } }
  await poll(share)
  assert.ok(desk().command.shareId)
  const old = Promise.withResolvers(), fresh = Promise.withResolvers()
  const late = report('busy', 'bili.mjs comments')
  late.inbox.pending = 1
  const pending = poll(old.promise)
  power.emit('suspend')
  assert.equal(desk().hidden, true)
  const count = calls.length
  time.advance(4 * 3600_000)
  for (const { fn } of intervals.values()) await fn()
  assert.equal(calls.length, count)
  const first = win.sent.length
  set(fresh.promise)
  power.emit('resume')
  assert.equal(desk().enabled, true)
  assert.equal(desk().command.activity, 'idle')
  assert.equal(desk().command.shareId, null)
  assert.equal(desk().command.chat, null)
  assert.ok(!menus.at(-1).some(item => item.label === '在 B 站打开这条分享'))
  old.resolve(late)
  await pending
  await settle()
  assert.deepEqual(calls.slice(count).sort(), ['growth', 'life', 'status'])
  const resumed = win.sent.slice(first).filter(([key]) => key === 'fish:desk').map(([, value]) => value.command?.activity)
  assert.deepEqual(resumed, ['idle'], '旧请求不得重放合盖前的活动或读信')
  fresh.resolve(report('sleep'))
  await settle()
  assert.equal(desk().command.activity, 'sleep')
  assert.deepEqual(rates(), [5000, 60_000, 300_000])
  for (let i = 0; i < 10; i++) {
    await poll(null)
    assert.equal(events(win, 'fish:state').at(-1).state, 'offline')
    assert.equal(desk().command.activity, 'idle')
    assert.deepEqual(rates(), [5000, 60_000, 300_000])
    await poll(report('busy', 'bili.mjs subtitles'))
    assert.equal(desk().command.activity, 'subtitles')
    assert.equal(desk().command.chat, null)
    assert.deepEqual(rates(), [1000, 60_000, 300_000])
  }
})

test('手动隐藏挂件再合盖，恢复联网后仍保持隐藏，用户叫回时不重读旧信', async t => {
  const { app, win, power, set, time, poll } = mount(t)
  const desk = () => events(win, 'fish:desk').at(-1)
  set(report())
  app.handlers['fish:ready']()
  await settle()
  time.advance(1000)
  await poll({ ...report(), inbox: { pending: 1 } })
  assert.equal(desk().command.chat.stage, 'read')
  win.hide()
  win.emit('hide')
  assert.equal(desk().hidden, true)
  const count = events(win, 'fish:desk').length
  power.emit('suspend')
  set(report('busy', 'bili.mjs subtitles'))
  power.emit('resume')
  await settle()
  assert.equal(win.isVisible(), false)
  assert.equal(events(win, 'fish:desk').length, count)
  win.showInactive()
  win.emit('show')
  assert.equal(desk().command.activity, 'subtitles')
  assert.equal(desk().command.chat, null)
})

test('开盖后原画也立即可见，等待网络时不显示过去的平板动作', async t => {
  const { app, ui, power, set } = mount(t, { classic: true })
  set(report('busy', 'bili.mjs feed'))
  app.handlers['fish:ready']()
  await settle()
  assert.equal(ui.sprite.dataset.sprite, 'watch')
  power.emit('suspend')
  assert.ok(ui.body.classList.contains('desk-hidden'))
  const fresh = Promise.withResolvers()
  set(fresh.promise)
  power.emit('resume')
  assert.ok(!ui.body.classList.contains('desk-hidden'))
  assert.equal(ui.sprite.dataset.sprite, 'idle')
  fresh.resolve(report('sleep'))
  await settle()
  assert.equal(ui.sprite.dataset.sprite, 'sleep')
})

test('开盖时仅挂件暂时待机，小屋保留手动关灯，真正失联时才跟随离线状态', async t => {
  const { app, win, power, set, poll } = mount(t)
  set(report())
  app.handlers['fish:ready']()
  await settle()
  const room = roomRenderer({ random: () => .5 })
  await room.settled()
  const roomWin = app.run('openRoom({ show: false })')
  roomWin.webContents.send = (channel, value) => {
    if (channel === 'fish:state') room.send('State', value)
    if (channel === 'fish:life') room.send('Life', value)
  }
  app.handlers['room:ready']()
  assert.equal(room.stage.dataset.state, 'idle')
  room.els['room3d-lamp'].listeners.click()
  assert.equal(room.stage.dataset.lamp, 'off')
  power.emit('suspend')
  const fresh = Promise.withResolvers()
  set(fresh.promise)
  power.emit('resume')
  assert.equal(events(win, 'fish:desk').at(-1).command.activity, 'idle')
  assert.equal(room.stage.dataset.state, 'idle')
  fresh.resolve(report())
  await settle()
  assert.equal(room.stage.dataset.lamp, 'off')
  await poll(null)
  assert.equal(room.stage.dataset.state, 'offline')
  assert.equal(room.stage.dataset.lamp, 'off')
  await poll(report())
  assert.equal(room.stage.dataset.lamp, 'on', '断线过后回到跟随作息')
})

test('开盖后无论哪一路先返回，小屋只收到同一次恢复的作息与活动', async t => {
  const { app, power, time, set, setLife } = mount(t)
  const life = phase => ({ ok: true, at: report().at, clock: { phase } })
  set(report('busy', 'bili.mjs feed'))
  setLife(life('day'))
  app.handlers['fish:ready']()
  await settle()
  const room = app.run('openRoom({ show: false })')
  app.handlers['room:ready']()
  const received = () => events(room, 'fish:life')
  assert.equal(received().at(-1).live.tool, 'bili.mjs feed')
  for (const [first, phase, tool] of [['作息', 'evening', 'bili.mjs comments'], ['活动', 'morning', 'bili.mjs subtitles']]) {
    const count = received().length
    power.emit('suspend')
    time.advance(1000)
    const slow = Promise.withResolvers()
    set(first === '作息' ? slow.promise : report('busy', tool))
    setLife(first === '活动' ? slow.promise : life(phase))
    power.emit('resume')
    await settle()
    assert.equal(received().length, count, first + '先返回时不拼接另一路的旧结果')
    slow.resolve(first === '作息' ? report('busy', tool) : life(phase))
    await settle()
    assert.equal(received().length, count + 1)
    assert.equal(received().at(-1).clock.phase, phase)
    assert.equal(received().at(-1).live.tool, tool)
  }
})

test('原画锁定开心，递稿期间收到相同状态时仍在 2.6 秒后恢复锁定姿势', async t => {
  const { app, win, ui, time, poll } = mount(t, { classic: true })
  app.handlers['fish:set-state']({}, 'happy')
  const task = app.run("translate('/tmp/example.pdf')")
  await settle()
  app.run("resolveTranslation({ outputPath: '/tmp/translated.pdf' })")
  await task
  assert.equal(ui.sprite.dataset.sprite, 'done')
  time.advance(1000)
  await poll(report())
  time.advance(1599)
  assert.equal(ui.sprite.dataset.sprite, 'done')
  time.advance(1)
  assert.equal(ui.sprite.dataset.sprite, 'happy')
  const count = events(win, 'fish:state').length
  for (let i = 0; i < 6; i++) {
    time.advance(5000)
    await poll(report())
  }
  assert.equal(events(win, 'fish:state').length, count)
  assert.equal(ui.sprite.dataset.sprite, 'happy')
})

test('她自己找的事到点就开始、到点就收，托盘写明是自己待着，点醒后马上换动作', async t => {
  const { app, win, menus, time, poll, setLife } = mount(t)
  const desk = () => events(win, 'fish:desk').at(-1)
  const line = () => menus.at(-1).find(item => /^自己待着/.test(item.label))?.label
  // 离睡觉还有半小时，会先打个盹。
  setLife({ ok: true, at: report().at, clock: { phase: 'evening', bedAt: new Date(Date.now() + 1_800_000).toISOString() } })
  await app.run('pollLife()')
  await poll(report())
  assert.equal(line(), undefined)
  // 最多一百秒就会开始。中间不再读桥，只靠自己的定时。
  for (let i = 0; i < 101 && desk().command.activity === 'idle'; i++) { time.advance(1000); if (i % 50 === 49) await poll(report()) }
  assert.deepEqual([desk().command.activity, desk().command.cue], ['sleep', 'drowse'])
  assert.equal(line(), '自己待着：打个盹')
  app.handlers['fish:desk-touch']({ sender: {} })
  assert.equal(line(), '自己待着：打个盹', '别的窗口不能替你点她')
  app.handlers['fish:desk-touch']({ sender: win.webContents })
  assert.equal(desk().command.activity, 'wake')
  assert.equal(line(), '自己待着：抱着小鲸鱼坐一会儿')
  await poll(report('busy', 'bili.mjs feed'))
  assert.equal(desk().command.activity, 'browse')
  assert.equal(line(), undefined)
})
