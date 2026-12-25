/**
 * 她有事等你时：说什么（lib/ask.mjs）、怎么挂在头顶（lib/bubble.mjs）、点了去哪儿（主进程）。
 * 从桥的会话事件替身一路走到两个窗口上的字。不连 Windows，不打开真的网页，不写真的 widget.json。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { events } from '../../../tests/fixtures/dsh-session-events.mjs'
import { reduceLive, liveView } from '../../../windows/dsh-desk-fish-bridge/lib/live.js'
import { askOf } from '../lib/ask.mjs'
import { mapStatus, statusLive, extractNote } from '../lib/state.mjs'
import { main, renderer, roomRenderer } from './harness.mjs'

const START = Date.UTC(2026, 11, 25, 5)
const fold = list => list.reduce((state, event) => reduceLive(state, event), null)
/** 桥那边正在等批准的 live。old：Windows 上还是没有 want 的桥。 */
function asking(call, { old = false } = {}) {
  const e = events(START)
  const { want, ...rest } = liveView(fold([e.turnStart(), call(e), e.approvalAsked('a1', 'x', 'c1')]))
  return { ...rest, ...(!old && { want }) }
}
const status = ({ live, plans = [], state = 'sleep' } = {}) => ({ ok: true, at: new Date(START + 60_000).toISOString(), fish: { state, live }, plans, inbox: { pending: 0 } })
const waiting = asking(e => e.toolCall('c1', 'edit', { file_path: 'C:\\Users\\x\\.bili-ai\\notebooks\\聊天原文.md' }))
const plans = briefs => briefs.map((brief, i) => ({ id: 'p' + i, status: 'pending', brief }))

test('等你批准时说清想做什么、去哪儿点，不把工具名念给你听', () => {
  const reply = e => e.toolCall('c1', 'edit', { file_path: 'C:\\Users\\x\\.bili-ai\\notebooks\\聊天原文.md' })
  const says = [
    [reply, '老大，我想给你回话，等你点头～', '老大，我想改一个文件，等你点头～'],
    [e => e.toolCall('c1', 'edit', { file_path: 'C:\\x\\老大.md' }), '老大，我想改 老大.md，等你点头～', '老大，我想改一个文件，等你点头～'],
    [e => e.toolCall('c1', 'write', { file_path: 'C:\\x\\日记.md' }), '老大，我想写 日记.md，等你点头～', '老大，我想写一个文件，等你点头～'],
    [e => e.pwsh('c1', 'node bili.mjs dm "晚安"'), '老大，我想给你发私信，等你点头～', '老大，我想给你发私信，等你点头～'],
    [e => e.pwsh('c1', 'git status'), '老大，我想跑 git，等你点头～', '老大，我想跑一条命令，等你点头～'],
    [e => e.toolCall('c1', 'web_search', { query: '番茄钟' }), '老大，我想去网上查：番茄钟，等你点头～', '老大，我想上网查点东西，等你点头～'],
  ]
  for (const [call, now, before] of says) {
    assert.equal(askOf(asking(call)).text, now)
    assert.equal(askOf(asking(call, { old: true })).text, before, '桥还没更新时照工具名说')
  }
  const ask = askOf(waiting)
  assert.equal(ask.go, '去 DSH 点「允许一次」')
  assert.match(ask.how, /「待审批」/)
  assert.equal(ask.stay, true)
  // 没见过的工具也说得通，不露出它的名字。
  assert.equal(askOf({ ...waiting, want: undefined, tool: 'brand_new_tool' }).text, '老大，我想做一件事，等你点头～')
  const e = events(START)
  const question = askOf(liveView(fold([e.turnStart(), e.toolCall('q', 'ask_user_question', { questions: [] })])))
  assert.match(question.text, /想问你/)
  assert.match(question.how, /「待回答」/)
})

test('方案说得出是哪一份，知道了就不再说。等你批准的事排在前面', () => {
  const [plan] = plans(['找一个番茄钟插件 https://github.com/x/y'])
  assert.equal(askOf(null, [plan]).text, '「找一个番茄钟插件」我查好啦，装不装听你的～')
  assert.match(askOf(null, plans(['词典', '天气'])).text, /^「词典」等\s2\s个方案我查好啦/)
  assert.match(askOf(null, plans(['词典', '天气']), ['p0']).text, /^「天气」我查好啦/)
  assert.equal(askOf(null, [plan], ['p0']), null)
  assert.equal(askOf(null, [{ ...plan, status: 'applied' }]), null)
  assert.match(askOf(null, [{ status: 'pending' }]).text, /^那个方案我查好啦/)
  assert.equal(askOf(waiting, [plan]).stay, true)
})

test('等你批准的那句一直挂着，别的话说完再换回来。你点了头立刻收起来', () => {
  const ui = renderer()
  const on = name => ui.body.classList.contains(name)
  const shown = () => ui.bubble.classList.contains('show')
  const ask = askOf(waiting)
  ui.send('fish:state', { state: 'idle', badge: true, ask })
  assert.equal(ui.text.textContent, ask.text)
  assert.equal(ui.go.textContent, ask.go)
  assert.ok(shown() && !ui.go.hidden && on('asking'))
  ui.time.advance(3 * 3600_000)
  assert.ok(shown(), '等多久都挂着')
  ui.send('ChatReply', { fish: '收到啦' })
  assert.equal(ui.text.textContent, '收到啦')
  assert.ok(ui.go.hidden && on('asking'), '插一句话时不忽大忽小')
  ui.time.advance(8000)
  assert.equal(ui.text.textContent, ask.text)
  assert.ok(!ui.go.hidden)
  ui.send('fish:state', { state: 'watch', badge: false })
  assert.ok(!shown() && !on('asking') && !on('wait'))
})

test('点字收起，点感叹号再说。点按钮去 DSH，告诉你怎么找，过一会儿换回来', () => {
  const ui = renderer()
  const shown = () => ui.bubble.classList.contains('show')
  const ask = askOf(waiting), state = { state: 'idle', badge: true, ask }
  function tap(target) {
    const at = { button: 0, pointerId: 1, screenX: 9, screenY: 9, clientY: 9, target }
    ui.fish.listeners.pointerdown(at)
    ui.fish.listeners.pointerup(at)
  }
  const badge = { closest: name => name === '.badge' ? badge : null }
  ui.send('fish:state', state)
  ui.bubble.listeners.click({ target: ui.text })
  assert.ok(!shown() && !ui.body.classList.contains('asking') && ui.body.classList.contains('wait'))
  ui.send('fish:state', { ...state, night: true })
  assert.ok(!shown(), '收起来以后，状态再推一次也不冒出来')
  tap(badge)
  assert.ok(shown())
  assert.equal(ui.text.textContent, ask.text)
  assert.ok(!ui.api.rooms, '点感叹号不打开房间')

  ui.bubble.listeners.click({ target: ui.go })
  assert.deepEqual(ui.answers, [false, true])
  assert.equal(ui.text.textContent, ask.how)
  ui.time.advance(29_000)
  assert.equal(ui.text.textContent, ask.how)
  ui.time.advance(1000)
  assert.equal(ui.text.textContent, ask.text)
  ui.bubble.listeners.click({ target: ui.go })
  ui.send('fish:state', { state: 'watch', badge: false })
  assert.ok(!shown(), '在 DSH 里点过了，怎么找也不用再说')
  // 下一次等批准是另一件事，上次收起来的不算。
  ui.send('fish:state', { ...state, ask: { ...ask, id: 'later' } })
  assert.ok(shown())
  ui.send('fish:state', { state: 'idle', badge: false })
  tap(badge)
  assert.equal(ui.api.rooms, 1, '没有话要说时，感叹号的位置照旧是她身上')
})

test('方案的事睡着时不说，醒了说一遍就收，不反复提。点感叹号随时再说', () => {
  const ui = renderer()
  const shown = () => ui.bubble.classList.contains('show')
  const ask = askOf(null, plans(['词典']))
  ui.send('fish:state', { state: 'sleep', badge: true, ask })
  assert.ok(!shown() && ui.body.classList.contains('wait'))
  ui.send('fish:state', { state: 'watch', badge: true, ask })
  assert.match(ui.text.textContent, /「词典」/)
  ui.time.advance(12_000)
  assert.ok(!shown())
  ui.send('fish:state', { state: 'sleep', badge: true, ask })
  ui.send('fish:state', { state: 'idle', badge: true, ask })
  assert.ok(!shown())
  const at = { button: 0, pointerId: 1, screenX: 9, screenY: 9, target: { closest: () => true } }
  ui.fish.listeners.pointerdown(at)
  ui.fish.listeners.pointerup(at)
  assert.ok(shown())
})

/** 真的主进程，状态照给的回。 */
function mount(t, saved = '{}') {
  const ui = renderer(), app = main(ui)
  const opened = [], menus = [], written = []
  let body
  t.mock.method(Date, 'now', () => START + 60_000 + ui.time.now())
  Object.assign(app.run('globalThis'), {
    mapStatus, statusLive, extractNote, powerMonitor: { on() {} },
    Menu: { buildFromTemplate(items) { menus.push(items); return items } },
    shell: { openExternal: async url => opened.push(url) },
    fetch: async () => ({ ok: true, json: async () => body }),
    save: text => written.push(JSON.parse(text)),
  })
  app.run(`
    readBridgeKey = () => null
    fs.readFileSync = () => ${JSON.stringify(saved)}
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, text) => save(text)
    screen.getPrimaryDisplay = () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } })
    createTray = () => { tray = { setContextMenu() {}, setToolTip() {}, isDestroyed: () => false } }
  `)
  app.appHandlers.ready()
  const poll = json => { body = json; return app.run('poll()') }
  const labels = () => menus.at(-1).map(item => item.label).filter(Boolean)
  return { app, ui, poll, opened, menus, labels, written, click: go => app.handlers['fish:answer']({}, go) }
}

test('等你批准时按钮和托盘那一行都打开 DSH，点字只是收起来。过一夜还在等', async t => {
  const { ui, poll, opened, menus, labels, click, written } = mount(t)
  const json = status({ live: waiting })
  await poll(json)
  assert.equal(ui.text.textContent, '老大，我想给你回话，等你点头～')
  click(false)
  assert.deepEqual(opened, [])
  click(true)
  assert.deepEqual(opened, ['http://127.0.0.1:57544/'])
  const line = menus.at(-1).find(item => /我想给你回话/.test(item.label))
  line.click()
  assert.equal(opened.length, 2)
  assert.ok(!labels().some(label => /在等你批准（/.test(label)))
  json.at = new Date(START + 10 * 3600_000).toISOString()
  await poll(json)
  assert.ok(ui.body.classList.contains('wait'))
  await poll(status())
  assert.ok(!ui.body.classList.contains('wait') && !ui.bubble.classList.contains('show'))
  assert.equal(written.filter(saved => saved.readPlans).length, 0)
})

test('方案点过就算知道了：打开输入框，感叹号不再为它亮，重开也记得，托盘还数着。来了新方案再亮', async t => {
  const { ui, poll, labels, click, written } = mount(t)
  const on = () => ui.body.classList.contains('wait')
  await poll(status({ state: 'awake', plans: plans(['词典']) }))
  assert.ok(on())
  click(true)
  assert.equal(ui.form.hidden, false)
  assert.ok(!on())
  assert.deepEqual(written.at(-1).readPlans, ['p0'])
  await poll(status({ state: 'awake', plans: plans(['词典']) }))
  assert.ok(!on())
  assert.match(labels()[0], /1 个方案待确认/)
  await poll(status({ state: 'awake', plans: plans(['词典', '天气']) }))
  assert.ok(on())
  assert.match(ui.text.textContent, /「天气」/)
  click(false)
  assert.deepEqual(written.at(-1).readPlans, ['p0', 'p1'])

  const again = mount(t, '{"readPlans":["p0"]}')
  await again.poll(status({ state: 'awake', plans: plans(['词典']) }))
  assert.ok(!again.ui.body.classList.contains('wait'))
})

test('房间里也挂着等你批准的那句，点按钮一样去 DSH。方案的事留给桌面说', () => {
  const room = roomRenderer()
  const shown = () => room.bubble.classList.contains('show')
  room.send('State', { state: 'idle', badge: true, ask: askOf(null, plans(['词典'])) })
  assert.ok(!shown())
  const ask = askOf(waiting)
  room.send('State', { state: 'idle', badge: true, ask })
  assert.equal(room.text.textContent, ask.text)
  room.time.advance(3600_000)
  assert.ok(shown())
  room.bubble.listeners.click({ target: room.go })
  assert.deepEqual(room.answers, [true])
  assert.equal(room.text.textContent, ask.how)
  room.send('State', { state: 'watch', badge: false })
  assert.ok(!shown())
})
