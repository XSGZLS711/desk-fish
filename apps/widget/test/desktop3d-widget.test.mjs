/**
 * 正式挂件中使用本地虚构的桥状态、可控时钟、窗口和绘制替身。
 * 检查同一次读取如何驱动三维和小屋，验证不重复读信和完整结果动作。
 * 鼠标的位置和拖动用虚构的指针事件，看它们怎么传到画面里。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { main, renderer } from './harness.mjs'
import { mapStatus, statusLive, extractNote } from '../lib/state.mjs'
import { widgetDesk } from '../desktop3d/widget.mjs'
import { player } from '../desktop3d/player.mjs'
import { embedDesk } from '../desktop3d/embed.mjs'

const iso = ms => new Date(Date.UTC(2026, 4, 1) + ms).toISOString()
function snapshot(ms, state = 'awake', phase = 'idle', tool, detail) {
  const at = iso(ms)
  return { ok: true, at, fish: { state, live: { phase, tool, detail, since: at, at } }, inbox: { pending: 0 } }
}
function mount() {
  const ui = renderer()
  const app = main(ui)
  const calls = [], sent = [], room = []
  Object.assign(app.run('globalThis'), { mapStatus, statusLive, extractNote, sent, room, calls })
  app.run(`
    readBridgeKey = () => '本地替身'
    win.webContents.send = (channel, value) => { sent.push([channel, value]); dispatch(channel, value) }
    win.isVisible = () => true
    roomWin = { isDestroyed: () => false, webContents: { send: (channel) => room.push(channel) } }
    roomReady = true
    let sample
    fetch = async url => { calls.push(url); return { ok: true, json: async () => sample } }
    Menu = { buildFromTemplate: items => items }
    let stored = { x: 75, y: 16 }
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_, data) => { stored = JSON.parse(data) }
    fs.readFileSync = () => JSON.stringify(stored)
    screen.getAllDisplays = () => [{ workArea: { x: 0, y: 0, width: 800, height: 600 } }]
    floating = initialPosition()
  `)
  const poll = sample => app.run('sample = ' + JSON.stringify(sample) + '; poll()')
  const events = name => sent.filter(([channel]) => channel === name).map(([, value]) => value)
  return { app, ui, calls, sent, room, events, poll }
}

test('同一次读取只向挂件发动作，保留房间入口', async () => {
  const { app, events, poll, calls, room } = mount()
  const data = snapshot(5000, 'busy', 'watching', 'bili.mjs comments', '仅供测试的标题')
  data.chat = { latest: { owner: '甲的留言', fish: '乙的回复', at: iso(0), channel: '挂件' } }
  await poll(data)
  assert.equal(calls.length, 1)
  assert.ok(calls[0].endsWith('/desk-fish/status'))
  const desk = () => events('fish:desk').at(-1)
  assert.equal(desk().command.activity, 'comments')
  assert.doesNotMatch(JSON.stringify(desk()), /甲|乙|标题|bili|挂件|本地替身/)
  assert.ok(room.includes('fish:state') && !room.includes('fish:desk'))
  const menu = app.run('buildMenu()')
  for (const label of ['打开房间','跟她说话…','翻译 PDF…']) assert.ok(menu.some(item => item.label === label))
  await poll(snapshot(9000, 'awake', 'working', 'web_search'))
  assert.equal(desk().command.activity, 'research')
  assert.equal(calls.length, 2)
})

test('写完后清掉信封，窗口显示和藏起时均不会重读或撤掉回复', async () => {
  for (const mode of ['deskHidden = false', 'deskHidden = true']) {
    const { app, poll, events } = mount()
    app.run(mode)
    await poll(snapshot(0))
    const sample = (t, kind, reply, count = 1) => {
      const data = snapshot(t, 'awake', kind ? 'replying' : 'thinking', 'pwsh', kind)
      data.inbox.pending = count
      if (reply) data.chat = { latest: { at: iso(0), owner: '甲', fish: '乙', channel: '挂件' } }
      return data
    }
    await poll(sample(1000, null, false))
    await poll(sample(2000, '在写回复', false))
    await poll(sample(3000, null, true))
    await poll(sample(4000, '在看老大的挂件留言', true))
    await poll(sample(5000, '在看老大的挂件留言', true, 0))
    assert.equal(events('fish:chat-incoming').length, 1)
    assert.equal(events('fish:chat-reply').length, 1)
    await poll(sample(6000, '在看老大的挂件留言', true))
    assert.equal(events('fish:chat-incoming').length, 2, '下一封仍能收到')
  }
})

test('自动读取只有一个计时器，繁忙时加快，空闲后恢复', async () => {
  const { app, poll } = mount()
  app.run(`
    intervals = new Map()
    setInterval = (fn, ms) => { intervals.set(ms, fn); return ms }
    clearInterval = id => intervals.delete(id)
    setPollInterval()
  `)
  for (const [phase, ms] of [['idle',5000], ['thinking',1000], ['watching',1000], ['idle',5000]]) {
    await poll(snapshot(ms, 'awake', phase))
    assert.deepEqual(Array.from(app.run('intervals.keys()')), [ms])
  }
})

test('入睡提示仅发一次，五秒后仍在揉眼，抱稳鲸鱼后闭眼', () => {
  const desk = widgetDesk(), show = player('idle')
  function step(ms, state) {
    const message = desk.update({ json: snapshot(ms, state), now: ms })
    if (message) show.request(message.command)
    return message
  }
  step(0, 'awake')
  assert.equal(step(5000, 'sleep').command.cue, 'drowse')
  for (let frame = 0; frame < 360; frame++) {
    if (frame === 150) assert.equal(step(10000, 'sleep'), null)
    show.advance(1/30)
    if (frame === 180) assert.equal(show.activity, 'drowse')
  }
  assert.equal(show.frame().close, 1)
})

test('短翻译也要放稳笔再递稿，庆祝要举起两只手，收尾跟随最新活动', () => {
  for (const from of ['sleep', 'browse', 'research']) {
    for (const delivering of [false, true]) {
      const desk = widgetDesk(), show = player(from)
      const push = options => {
        const update = desk.update(options)
        if (update) show.request(update.command)
      }
      if (delivering) {
        push({ activity: 'translate' })
        for (let i = 0; i < 21; ++i) show.advance(1 / 30)
      }
      push({ activity: 'happy', delivering })
      let full = 0
      for (let i = 0; i < 16 * 30; ++i) {
        if (i === (delivering ? 78 : 90)) push({ activity: 'idle', json: snapshot(3000) })
        if (i === 120) push({ json: snapshot(4000, 'awake', 'watching', 'bili.mjs subtitles') })
        show.advance(1 / 30)
        const p = show.frame()
        if (!show.moving && (delivering ? p.script?.forward > .99 : p.cheerL > .9 && p.cheerR > .9)) full++
      }
      assert.ok(full > 10, from + ' 收尾动作需要停留')
      assert.equal(show.activity, 'subtitles')
    }
  }
})

test('递稿时摸头会暂停手上的动作，回复触碰后把纸递完再收桌', () => {
  const show = player('translate')
  show.request({ activity: 'deliver', interrupt: true, finish: true })
  let delivered = false
  for (let i = 0; i < 12 * 30; i++) {
    if (i === 60) show.touch()
    if (i === 78) show.request({ activity: 'idle' })
    show.advance(1 / 30)
    if (!show.moving && show.frame().script?.forward > .99) delivered = true
  }
  assert.ok(delivered)
  assert.equal(show.activity, 'idle')
})

test('明确标为分享的记录才给出打开视频入口，连接断开后旧菜单点击无效', async () => {
  const { app, poll } = mount()
  app.run('opened = []; shell.openExternal = async url => opened.push(url)')
  const lookup = () => app.run("buildMenu().find(x => x.label === '在 B 站打开这条分享')")
  await poll(snapshot(0))
  const video = { at: iso(1000), bv: 'BV1Aa411111A', channel: '评论', fish: '给你看看' }
  await poll({ ...snapshot(2000), chat: { latest: video } })
  assert.equal(lookup(), undefined)
  video.channel = '私信分享'
  await poll({ ...snapshot(3000), chat: { latest: video } })
  assert.equal(app.run('opened.length'), 0)
  const old = lookup()
  old.click()
  assert.equal(app.run('opened[0]'), 'https://www.bilibili.com/video/BV1Aa411111A/')
  await poll(null)
  assert.equal(lookup(), undefined)
  old.click()
  assert.equal(app.run('opened.length'), 1)
})

test('加载时只取最新动作，点头部只让她回应', async () => {
  let listener, resolveStage
  const commands = [], shown = []
  const api = { onDesk: l => { listener = l }, deskReady() {} }
  const canvas = { getBoundingClientRect: () => ({ top: 0, height: 310 }) }
  const stage = { reset: c => commands.push(c), change: c => commands.push(c) }
  const desk = embedDesk({ canvas, api, visible: view => shown.push(view.showing), load: async () => ({
    createStage: () => new Promise(resolve => { resolveStage = resolve }),
  }) })
  const send = activity => listener({ command: { activity } })
  const start = send('idle')
  await new Promise(setImmediate)
  await send('sleep')
  assert.deepEqual(shown, [])
  assert.equal(desk.onHead(116), false, '还没画出来时点哪儿都进房间')
  resolveStage(stage)
  await start
  assert.deepEqual(shown, [true])
  assert.equal(commands.length, 1)
  assert.equal(commands[0].activity, 'sleep')
  assert.ok(desk.onHead(116))
  assert.equal(desk.onHead(236), false)
  desk.touch()
  assert.equal(commands.at(-1).look, true)
  listener({ hidden: true })
  assert.equal(commands.at(-1).paused, true)
  await send('diary')
  assert.equal(commands.at(-1).activity, 'diary')
})

// 画面替身，记下鼠标的事是怎么告诉它的。canvas 是画布在页面上的位置和大小。
function touchable({ left = 0, top = 0, width = 250, height = 310 } = {}) {
  const told = []
  const ui = renderer({ deskFactory: given => embedDesk({
    ...given, canvas: { getBoundingClientRect: () => ({ left, top, width, height }), cloneNode() {}, replaceWith() {} },
    load: async () => ({ createStage: async () => ({
      reset() {}, dispose() {}, point: at => told.push(['point', at]), carry: (x, y) => told.push(['carry', x, y]),
      change(data) { for (const key of ['grab', 'drop', 'look']) if (data[key]) told.push([key]) },
    }) }),
  }) })
  const show = () => ui.send('fish:desk', { command: { activity: 'idle' } })
  const event = (name, x, y, ms = 0) => ui.fish.listeners[name]({ button: 0, pointerId: 1, screenX: x, screenY: y, clientX: x, clientY: y, timeStamp: ms })
  return { ui, told, show, event }
}

test('鼠标在哪儿从两眼正中算起，她缩小时跟着换算。画面没好或看不到鼠标时不乱说', async () => {
  const { ui, told, show } = touchable()
  ui.send('fish:pointer', { x: 10, y: 10 })
  assert.deepEqual(told, [])
  await show()
  ui.send('fish:pointer', { x: 107, y: 145 })
  ui.send('fish:pointer', { x: 207, y: 45 })
  ui.send('fish:pointer', null)
  assert.deepEqual(told, [['point', { x: 0, y: 0 }], ['point', { x: 100, y: -100 }], ['point', null]])
  // 气泡有话时她缩到一半，两眼正中也跟着挪。
  const small = touchable({ left: 62.5, top: 155, width: 125, height: 155 })
  await small.show()
  small.ui.send('fish:pointer', { x: 62.5 + 53.5 + 20, y: 155 + 72.5 - 30 })
  assert.deepEqual(small.told, [['point', { x: 40, y: -60 }]])
})

test('按住拖动才算把她拎起来，她知道走得多快，松手就放下。只是点一下不算', async () => {
  const { ui, told, show, event } = touchable()
  await show()
  event('pointerdown', 100, 100)
  event('pointermove', 102, 100, 10)
  event('pointerup', 102, 100, 20)
  assert.deepEqual(told, [['look']], '点在头上只是打招呼')
  told.length = 0
  event('pointerdown', 100, 100, 1000)
  event('pointermove', 110, 100, 1020)
  event('pointermove', 130, 90, 1070)
  // 同一时刻来的两条消息不能算出无穷快。
  event('pointermove', 131, 90, 1070)
  event('pointerup', 131, 90, 1100)
  assert.deepEqual(told, [['grab'], ['carry', 500, 0], ['carry', 400, -200], ['drop']])
  assert.equal(ui.api.rooms ?? 0, 0, '拖完不进房间')
  told.length = 0
  event('pointerdown', 100, 100, 2000)
  event('pointermove', 140, 100, 2040)
  event('pointercancel', 140, 100, 2050)
  assert.deepEqual(told.map(([name]) => name), ['grab', 'carry', 'drop'], '系统打断了拖动也要放下')
})

test('拎着的时候画面藏起来了，松手不去找已经收走的画面', async () => {
  const { ui, told, show, event } = touchable()
  await show()
  event('pointerdown', 100, 100)
  event('pointermove', 140, 100, 40)
  await ui.send('fish:desk', { hidden: true })
  event('pointermove', 180, 100, 80)
  event('pointerup', 180, 100, 90)
  ui.send('fish:pointer', { x: 107, y: 145 })
  assert.deepEqual(told, [['grab'], ['carry', 1000, 0]])
})

test('真实流程中只有翻译成功才进入递稿，失败和下一份翻译都能中断旧动作', async () => {
  const { app, events } = mount()
  const last = () => events('fish:desk').at(-1).command
  const first = app.run("translate('/tmp/one.pdf')")
  await new Promise(setImmediate)
  assert.equal(last().activity, 'translate')
  app.run("resolveTranslation({ outputPath: '/tmp/one-ok.pdf' })")
  await first
  assert.equal(last().activity, 'deliver')
  assert.equal(last().finish, true)
  const second = app.run("translate('/tmp/two.pdf')")
  await new Promise(setImmediate)
  assert.equal(last().activity, 'translate')
  app.run("rejectTranslation(new Error('测试失败'))")
  await second
  assert.equal(last().activity, 'idle')
  assert.ok(!last().finish)
})
