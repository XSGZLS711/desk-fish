/**
 * 正式挂件中使用本地虚构的桥状态、可控时钟、窗口和绘制替身。
 * 检查同一次读取如何驱动三维、原画及小屋，验证切换、不重复读信和完整结果动作。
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

test('同一次读取只向挂件发动作，保留房间入口和原画切换，重启记得选择', async () => {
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
  const select = menu.find(item => item.label === '桌面形象').submenu
  select[1].click()
  assert.equal(desk().enabled, false)
  assert.equal(app.run('stored.appearance'), 'classic')
  app.run('useDesk = true; initialPosition()')
  assert.equal(app.run('useDesk'), false)
  await poll(snapshot(9000, 'awake', 'working', 'web_search'))
  select[0].click()
  assert.equal(desk().command.activity, 'research')
  assert.equal(app.run('stored.appearance'), undefined)
  assert.deepEqual([app.run('stored.x'), app.run('stored.y')], [75, 16])
  assert.equal(calls.length, 2)
})

test('写完后清掉信封，三维窗口、原画和打开小屋时均不会重读或撤掉回复', async () => {
  for (const mode of ['useDesk = true', 'useDesk = false', 'deskHidden = true']) {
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
    const message = desk.update({ enabled: true, json: snapshot(ms, state), now: ms })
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
        const update = desk.update({ enabled: true, ...options })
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

test('加载时只取最新动作，减少动态或绘制失败显示原画，手动切回仍可用', async () => {
  let listener, change, failed, resolveStage
  const shown = [], commands = [], ready = []
  const api = { onDesk: l => { listener = l }, deskReady: ok => ready.push(ok) }
  const reduced = { matches: false, addEventListener: (_, f) => { change = f } }
  const canvas = { getBoundingClientRect: () => ({ top: 30, height: 278 }), cloneNode: () => canvas, replaceWith() {} }
  const stage = { reset: c => commands.push(c), change: c => commands.push(c) }
  let first = true
  const desk = embedDesk({ canvas, api, reduced, visible: value => shown.push(value), load: async () => ({
    createStage: (_, o) => {
      failed = o.onFailure
      if (!first) return stage
      first = false
      return new Promise(resolve => { resolveStage = resolve })
    },
  }) })
  const send = activity => listener({ enabled: true, command: { activity } })
  const start = send('idle')
  await new Promise(setImmediate)
  await send('sleep')
  assert.deepEqual(shown, [])
  resolveStage(stage)
  await start
  assert.equal(commands[0].activity, 'sleep')
  assert.ok(desk.onHead(116))
  assert.equal(desk.onHead(236), false)
  desk.touch()
  assert.equal(commands.at(-1).look, true)
  reduced.matches = true
  change()
  assert.equal(desk.active, false)
  assert.equal(commands.at(-1).paused, true)
  reduced.matches = false
  change()
  assert.equal(desk.active, true)
  failed(new Error('模拟丢失图形上下文'))
  assert.equal(desk.active, false)
  assert.equal(ready.at(-1), false)
  await listener({ enabled: false })
  await send('diary')
  assert.equal(commands.at(-1).activity, 'diary')
  assert.equal(ready.at(-1), true)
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
