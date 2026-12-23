/**
 * 在页面替身里运行真实的小屋页面和控制器。灯塔画室、聊天记录和外链用替身，
 * 载好的先后、她点中了什么与时间都由测试控制，不开窗口、不读取账号、不访问网络。
 * 画室自己怎么走、怎么让路，见 prototypes/lighthouse 里的测试。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleGrowth } from '../lib/room.mjs'
import { mapStatus } from '../lib/state.mjs'
import { roomSignals } from '../room3d/activity.mjs'
import { sampleLife } from '../lib/life.mjs'
import { chooseWalkStyle } from '../room3d/walk-style.mjs'
import { lighthouse, roomRenderer } from './harness.mjs'

const NOON = new Date(2026, 11, 17, 12)

async function visit({ independent = false, following = false, hidden = false, auto = true, start = NOON, ...options } = {}) {
  const house = lighthouse({ auto }), history = [], opened = []
  let activity
  const fish = independent ? null : {
    async roomShares() {
      history.push('read')
      return { ok: true, items: [{ id: 7, at: '2026-12-16T00:00:00Z', channel: '评论分享', bv: 'BV1Aa411111A', fish: '小鲸鱼' }] }
    },
    onSharesChanged() {},
    closeShares() { history.push('close') },
    async openShare(id) { opened.push(id); return true },
  }
  if (following) fish.onRoomActivity = callback => { activity = callback }
  const ui = roomRenderer({ fish, random: () => .5, createStage: house.create, ...options })
  const context = ui.run('globalThis')
  // 只替换本页的当地时钟，作息和计时随同一个可控时钟前进。
  context.Date = class extends Date {
    static now() { return start.getTime() + ui.time.now() }
    constructor(...args) { super(...(args.length ? args : [context.Date.now()])) }
  }
  if (hidden) ui.visible(false)
  await ui.settled()
  async function finish() { house.at.finish(); await ui.settled() }
  function life(options) { ui.send('Life', sampleLife(start.getTime() + ui.time.now(), options)) }
  function poke(asleep = false, activity = null) { return house.at.host.poke({ asleep, activity }) }
  return { ...ui, house, history, opened, activity, finish, life, poke }
}
const retry = ({ els }) => els['room3d-retry']

test('打开房间就载入灯塔画室，先接上她在忙的事再开门，载好以前只显示布置提示', async () => {
  const p = await visit({ following: true, auto: false })
  assert.equal(p.house.visits.length, 1)
  assert.equal(p.house.at.host.packaged, true)
  assert.equal(p.ready(), 1, '不等模型就报就绪')
  assert.equal(p.mode(), 'loading')
  assert.match(p.notice.textContent, /布置/)
  p.activity({ activity: 'view' })
  p.life({ phase: 'evening' })
  await p.finish()
  const { at } = p.house
  assert.equal(p.mode(), 'ready')
  assert.equal(p.notice.textContent, '')
  assert.deepEqual(p.view.children, [at.host.canvas])
  assert.equal(at.host.parent, p.view)
  assert.equal(at.current.activity, 'view', '推开门时她已经在看视频')
  assert.equal(at.calls.filter(name => name === 'open').length, 1)
  for (const name of ['perform', 'environment', 'lamp', 'sky', 'hold']) {
    assert.ok(at.calls.indexOf(name) < at.calls.indexOf('open'), name + ' 要在开门以前交过去')
  }
  assert.ok(at.calls.lastIndexOf('perform') < at.calls.indexOf('open'), '开门以后不再改口')
  assert.equal(at.held, false)
})

test('打不开时留下提示和重试，气泡与分享照常，重试成功后跟上最新活动', async () => {
  const p = await visit({ following: true, auto: false })
  p.house.at.fail()
  await p.settled()
  assert.equal(p.mode(), 'failed')
  assert.equal(p.view.children.length, 0)
  assert.equal(retry(p).hidden, false)
  p.time.advance(60_000)
  assert.match(p.notice.textContent, /打不开/, '提示不自动消失')
  assert.equal(p.house.visits.length, 1, '不自己反复重试')
  p.send('Bubble', { text: '我在呢' })
  assert.equal(p.text.textContent, '我在呢')
  p.els['desk-shares'].click()
  await p.settled()
  assert.equal(p.els['share-panel'].open, true)
  assert.deepEqual(p.history, ['read'])
  p.els['share-close'].listeners.click()
  p.time.advance(0)
  p.activity({ activity: 'view' })
  retry(p).listeners.click()
  retry(p).listeners.click()
  assert.equal(retry(p).hidden, true)
  assert.equal(p.mode(), 'loading')
  assert.equal(p.house.visits.length, 2, '连点只载入一次')
  await p.finish()
  assert.equal(p.mode(), 'ready')
  assert.equal(p.notice.textContent, '')
  const second = p.house.at
  assert.equal(second.current.activity, 'view', '应接上失败期间收到的活动')

  second.host.fail(new Error('当前画面出错'))
  assert.equal(p.mode(), 'failed')
  assert.equal(retry(p).hidden, false)
  assert.ok(second.freed)
  retry(p).listeners.click()
  await p.finish()
  second.host.fail(new Error('旧画面出错'))
  assert.equal(p.mode(), 'ready', '旧画面的错误不影响新画面')
  assert.equal(p.view.children.length, 1)
  p.windowListeners.pagehide()
  assert.deepEqual(p.house.at.freed, { afterPresent: true }, '可见画布要留出最后一次合成时间')
  assert.equal(p.mode(), 'off')
})

test('载入途中关页，迟到的画面直接回收，不再显示', async () => {
  const p = await visit({ auto: false })
  p.windowListeners.pagehide()
  await p.finish()
  const { at } = p.house
  assert.deepEqual(at.freed, { afterPresent: false }, '过期画布未展示，不必延迟回收')
  assert.deepEqual(at.calls, ['dispose'])
  assert.equal(p.view.children.length, 0)
  assert.equal(p.mode(), 'off')
})

test('没有带模型的版本说明原因，不去载入，也不给重试', async () => {
  const house = lighthouse()
  const ui = roomRenderer({ fish: { roomConfig: async () => ({ packaged: true, has3d: false }) }, createStage: house.create })
  await ui.settled()
  assert.match(ui.notice.textContent, /三维素材/)
  assert.equal(retry(ui).hidden, true)
  assert.deepEqual(house.visits, [])
  assert.equal(ui.ready(), 1)
  ui.send('Bubble', { text: '在呢' })
  ui.send('State', { state: 'sleep' })
  assert.equal(ui.text.textContent, '在呢')
})

test('窗口藏着时不载入模型，显示出来才载入', async () => {
  const p = await visit({ hidden: true })
  assert.deepEqual(p.house.visits, [])
  assert.equal(p.ready(), 1)
  p.visible(true)
  await p.settled()
  assert.equal(p.house.visits.length, 1)
  assert.equal(p.mode(), 'ready')
})

test('藏起来先停住，藏满三十秒才收回，回来重开并接上最新的活动、作息、灯和天色', async () => {
  const p = await visit({ following: true })
  p.activity({ activity: 'view' })
  const first = p.house.at
  p.visible(false)
  assert.equal(first.held, true)
  p.time.advance(29_999)
  assert.equal(first.freed, null)
  p.visible(true)
  assert.equal(first.held, false, '短暂藏一下，回来接着看')
  p.time.advance(60_000)
  assert.equal(first.freed, null)

  p.visible(false)
  p.time.advance(30_000)
  assert.deepEqual(first.freed, { afterPresent: false }, '藏着的画布立即回收')
  assert.equal(p.view.children.length, 0)
  p.life({ phase: 'sleep' })
  p.activity({ activity: 'sleep' })
  p.time.advance(3_600_000)
  assert.equal(p.house.visits.length, 1, '藏着时不重开')
  p.visible(true)
  await p.settled()
  const { at, visits } = p.house
  assert.equal(visits.length, 2)
  assert.equal(at.current.activity, 'sleep')
  assert.equal(at.environment.asleep, true)
  assert.deepEqual([at.lamps, at.skies], [[false], ['night']])
  assert.deepEqual([p.mode(), at.held], ['ready', false])
})

test('你自己挑的走姿、灯和天色，画面收回再重开还在，灯和天色留到外面下一次变化', async () => {
  const p = await visit()
  const mine = { style: 'happy', daily: false, lamps: { starLight: false, bedLight: true }, sky: 'night' }
  Object.assign(p.house.at.host.keep, mine)
  p.life({ phase: 'day', weather: 'clear' })
  p.visible(false)
  p.time.advance(30_000)
  p.visible(true)
  await p.settled()
  assert.equal(p.house.visits.length, 2)
  const { keep } = p.house.at.host
  assert.deepEqual({ ...keep }, mine, '外面没变就照你的')
  p.life({ phase: 'day', weather: 'rain' })
  assert.deepEqual([keep.sky, keep.lamps], [null, mine.lamps], '变天只换天色')
  p.life({ phase: 'sleep' })
  assert.equal(keep.lamps, null, '她睡下了，灯重新跟作息')
  assert.deepEqual([keep.style, keep.daily], ['happy', false])
})

test('载入途中藏起来，载好也先停着，藏过三十秒才载好的直接丢掉，回来再开一次', async () => {
  const p = await visit({ auto: false })
  p.visible(false)
  await p.finish()
  assert.equal(p.house.at.held, true)
  p.visible(true)
  assert.equal(p.house.at.held, false)

  const slow = await visit({ auto: false })
  slow.visible(false)
  slow.time.advance(31_000)
  await slow.finish()
  assert.deepEqual(slow.house.at.calls, ['dispose'])
  assert.equal(slow.house.visits.length, 1)
  slow.visible(true)
  await slow.settled()
  await slow.finish()
  assert.equal(slow.house.visits.length, 2)
  assert.equal(slow.mode(), 'ready')
})

test('盖着分享面板时画面停住，收起后继续，选卡才交给外链替身', async () => {
  const p = await visit()
  assert.deepEqual(p.history, [])
  p.els['desk-shares'].click()
  await p.settled()
  assert.equal(p.els['share-panel'].open, true)
  assert.equal(p.house.at.held, true)
  assert.deepEqual([p.history, p.opened], [['read'], []])
  p.time.advance(60_000)
  assert.equal(p.house.at.freed, null, '窗口还看得见，不回收画面')
  const [item] = p.els['share-list'].children
  await item.listeners.click({ isTrusted: true, detail: 1 })
  assert.deepEqual(p.opened, [7])
  p.els['share-close'].listeners.click()
  p.time.advance(0)
  assert.equal(p.house.at.held, false)
  assert.deepEqual(p.history, ['read', 'close'])
})

test('灯跟作息熄灭和点亮，只在切换时动，你按过的留到下一次切换，离线也熄', async () => {
  const p = await visit()
  const { lamps } = p.house.at
  assert.deepEqual(lamps, [true])
  p.send('State', { state: 'sleep' })
  assert.deepEqual(lamps, [true, false])
  p.send('State', { state: 'sleep' })
  p.life({ phase: 'sleep' })
  assert.deepEqual(lamps, [true, false], '同一段睡眠不再碰灯')
  p.send('ChatIncoming')
  assert.equal(lamps.at(-1), true, '来信时醒来开灯')
  p.send('ChatReply', { fish: '看到啦' })
  assert.equal(p.text.textContent, '看到啦')
  assert.equal(lamps.at(-1), false)
  p.life({ phase: 'day' })
  p.send('State', { state: 'idle' })
  assert.deepEqual(lamps, [true, false, true, false, true])
  p.send('State', { state: 'offline' })
  assert.equal(lamps.at(-1), false)
  p.send('State', { state: 'offline' })
  assert.equal(lamps.length, 6)
})

test('作息、连线和暂停如实交给画室，没有作息也没说在睡时由活动决定', async () => {
  const p = await visit({ following: true })
  const { environment } = p.house.at
  assert.deepEqual({ ...environment }, { asleep: null, offline: false })
  p.send('State', { state: 'sleep' })
  assert.equal(environment.asleep, true)
  p.life({ phase: 'day' })
  assert.equal(environment.asleep, false, '桥的休眠只表示不在醒来窗口，有作息时以作息为准')
  p.life({ phase: 'sleep' })
  assert.equal(environment.asleep, true)
  p.activity({ activity: 'idle', paused: true })
  assert.equal(environment.suspended, true)
  assert.equal(p.caption.textContent, '等候同步')
  p.activity({ activity: 'idle' })
  assert.equal(environment.suspended, false)
  assert.equal(p.caption.hidden, true)
  p.send('State', { state: 'offline' })
  assert.equal(environment.offline, true)
  assert.equal(p.caption.textContent, '等候同步')
})

test('天色跟着作息和天气，睡觉时是夜里，醒着下雨才听雨', async () => {
  const p = await visit()
  const { skies } = p.house.at
  assert.equal(skies.at(-1), 'sunset')
  for (const [options, sky] of [
    [{ phase: 'day', weather: 'rain' }, 'rain'], [{ phase: 'sleep', weather: 'rain' }, 'night'],
    [{ phase: 'sleep', weather: 'clear' }, 'night'], [{ phase: 'morning', weather: 'cloudy' }, 'sunset'],
  ]) {
    p.life(options)
    assert.equal(skies.at(-1), sky, JSON.stringify(options))
  }
})

test('系统要求减弱动态时先停在原处，中途打开这个设置也会停', async () => {
  const still = await visit({ reduced: true })
  assert.equal(still.house.at.host.still, true)
  const p = await visit()
  assert.equal(p.house.at.host.still, false)
  p.media.matches = true
  p.media.listeners.change()
  assert.equal(p.house.at.paused, true)
  p.media.matches = false
  p.house.at.paused = null
  p.media.listeners.change()
  assert.equal(p.house.at.paused, null, '关掉设置时不替你播放')
})

test('翻译、来信和看视频时说她在做什么，闲着和睡着不说', async () => {
  const p = await visit({ following: true })
  assert.equal(p.caption.hidden, true)
  p.activity({ activity: 'view' })
  assert.deepEqual([p.caption.hidden, p.caption.textContent], [false, '在看视频'])
  p.activity({ activity: 'idle', jobId: 73 })
  assert.match(p.caption.textContent, /原稿/)
  const receiving = p.house.at.current
  assert.equal(receiving.activity, 'receive')
  p.activity({ activity: 'idle', jobId: 73 })
  assert.equal(p.house.at.current, receiving, '重复任务状态不能重新接稿')
  p.house.at.report('complete')
  assert.match(p.caption.textContent, /译稿/)
  p.activity({ activity: 'sleep' })
  assert.equal(p.caption.hidden, true)
  p.activity({ activity: 'idle' })
  assert.equal(p.caption.hidden, true)
  assert.deepEqual(p.interactions, [])
})

test('离线时重新打开小屋会继续已在进行的本机翻译', async () => {
  const p = await visit({ following: true, auto: false })
  p.send('State', { state: 'offline' })
  p.activity({ activity: 'idle', jobId: 73, blocked: true })
  await p.finish()
  assert.equal(p.house.at.current.activity, 'translate', '进房前已在翻译，不再演接稿')
  assert.match(p.caption.textContent, /译稿/)
  assert.equal(p.house.at.environment.offline, true)
  assert.deepEqual(p.interactions, [])
})

test('独立预览不读取聊天，活动只认清楚的名称和编号，递稿只能接在同一份译稿后', async () => {
  const p = await visit({ independent: true, search: '?activity=view' })
  assert.equal(p.house.at.host.packaged, false)
  assert.equal(p.els['desk-shares'].hidden, true)
  assert.deepEqual(p.house.at.actions, [{ activity: 'view', id: 1 }])
  const { setActivity } = p.demo()
  const { actions } = p.house.at
  for (const bad of [undefined, {}, { activity: 'view' }, { activity: 'view', id: '' }, { activity: 'view', id: 1.5 }, { activity: '跳舞', id: 2 }]) {
    assert.equal(setActivity(bad), false, JSON.stringify(bad))
  }
  assert.equal(setActivity({ activity: 'view', id: 1 }), false, '重复的不算新活动')
  assert.equal(setActivity({ activity: 'deliver', id: 1 }), false)
  assert.equal(setActivity({ activity: 'translate', id: 'a' }), true)
  assert.equal(setActivity({ activity: 'deliver', id: 'b' }), false)
  assert.equal(setActivity({ activity: 'deliver', id: 'a' }), true)
  assert.deepEqual(actions.slice(1), [{ activity: 'translate', id: 'a' }, { activity: 'deliver', id: 'a' }])
})

test('戳她有台词并计入互动，睡着时连戳三下才叫醒，回消息时只说在回消息', async () => {
  const p = await visit({ following: true })
  assert.equal(p.poke(), false)
  assert.equal(p.text.textContent, '嘿嘿')
  p.time.advance(20_000)
  const woke = [0, 1, 2].map(() => { p.time.advance(1000); const result = p.poke(true); return [result, p.text.textContent] })
  assert.deepEqual(woke, [[false, '唔……'], [false, '唔……'], [true, '……叫我干嘛']])
  for (const activity of ['message', 'write', 'waitReply']) {
    assert.equal(p.poke(false, activity), false)
    assert.equal(p.text.textContent, '等下，在回你消息呢')
  }
  assert.deepEqual(p.interactions, Array(7).fill('poke'))
  p.time.advance(20_000)
  assert.equal(p.poke(false, 'translate'), false)
  assert.equal(p.text.textContent, '嘿嘿', '写译稿时戳她照常应一声')
})

test('气泡挂在她头顶上跟着她走，她不在画面里时回到正上方，没话说时不动', async () => {
  const p = await visit()
  const { above } = p.house.at.host, { properties } = p.bubble
  const spot = () => [properties['--x'], properties['--y']]
  above({ x: 690.24, y: 181.5 })
  assert.deepEqual(spot(), [undefined, undefined])
  p.poke()
  assert.deepEqual(spot(), ['690.2px', '181.5px'], '一开口就在她头顶，不等下一帧')
  assert.deepEqual([properties['--w'], properties['--h']], ['240px', '40px'], '量好这句话多大，长句子才不会出窗口')
  above({ x: 512, y: 200 })
  assert.deepEqual(spot(), ['512.0px', '200.0px'])
  above(null)
  assert.deepEqual(spot(), ['', ''])
  p.time.advance(3000)
  assert.equal(p.bubble.classList.contains('show'), false)
  above({ x: 300, y: 90 })
  assert.deepEqual(spot(), ['', ''])
})

test('点笔记本显示她手上的任务，按灯和点笔记本各计一次互动', async () => {
  const p = await visit()
  const { host } = p.house.at
  const screen = p.els['laptop-screen'].classList
  host.lamp()
  p.send('State', { state: 'translate' })
  host.laptop()
  assert.equal(screen.contains('show'), true)
  assert.equal(screen.contains('desktop'), false)
  assert.match(p.task.textContent, /译/)
  p.time.advance(6000)
  assert.equal(screen.contains('show'), false)
  p.send('TranslateDone')
  assert.equal(p.stage.dataset.state, 'happy')
  p.send('State', { state: 'idle' })
  host.laptop()
  assert.equal(screen.contains('desktop'), true, '闲着时是桌面')
  assert.deepEqual(p.interactions, ['lamp', 'laptop', 'laptop'])
})

test('右键她显示成长条，还没有数据时让画室说明', async () => {
  const p = await visit()
  const { host } = p.house.at
  assert.equal(host.growth(), false)
  p.send('Growth', sampleGrowth())
  assert.equal(p.growth.classList.contains('show'), false)
  assert.equal(host.growth(), true)
  assert.equal(p.growth.classList.contains('show'), true)
  p.time.advance(9000)
  assert.equal(p.growth.classList.contains('show'), false)
})

test('走姿只认明确的活动和钟点，来信赶路，看视频和有分享时好奇，睡觉和深夜困倦', () => {
  assert.equal(chooseWalkStyle(), 'daily')
  for (const hour of [23, 0, 6]) assert.equal(chooseWalkStyle({ hour }), 'sleepy')
  for (const hour of [7, 22, 24, -1, 6.5, '23']) assert.equal(chooseWalkStyle({ hour }), 'daily')
  for (const activity of ['browse', 'view', 'comments', 'subtitles']) {
    assert.equal(chooseWalkStyle({ activity, asleep: true }), 'curious')
  }
  for (const chatStage of ['write', 'wait', 'written']) {
    assert.equal(chooseWalkStyle({ chatStage, state: 'watch', activity: 'draft' }), 'daily')
  }
  assert.equal(chooseWalkStyle({ chatStage: 'read', state: 'happy', shared: true, asleep: true }), 'hurry')
  assert.equal(chooseWalkStyle({ state: 'happy', hour: 0 }), 'happy')
  for (const rest of [{ state: 'sleep' }, { activity: 'sleep' }, { asleep: true }]) {
    assert.equal(chooseWalkStyle(rest), 'sleepy')
    assert.equal(chooseWalkStyle({ ...rest, shared: true }), 'curious')
  }
})

test('闲逛的走姿跟着眼下的状态，平常交给她要去的地方决定，深夜看当地钟点', async () => {
  const p = await visit({ following: true })
  const { mood } = p.house.at.host
  assert.equal(mood(), null)
  p.send('TranslateDone')
  assert.equal(mood(), 'happy')
  p.send('State', { state: 'idle' })
  p.time.advance(11 * 3_600_000)
  assert.equal(mood(), 'sleepy', '夜里十一点')
  p.time.advance(8 * 3_600_000)
  assert.equal(mood(), null, '早上七点')
})

test('桥说休眠时仍按有效的清醒作息走，入睡后才困倦', async () => {
  const now = NOON.getTime()
  const json = { ok: true, at: new Date(now).toISOString(), fish: { state: 'sleep' } }
  const p = await visit({ following: true })
  const { mood } = p.house.at.host
  const signal = roomSignals()({ json, now })
  assert.equal(signal.activity, 'sleep')
  p.send('State', mapStatus(json, null, { now }))
  p.activity(signal)
  assert.equal(mood(), 'sleepy')
  p.life({ phase: 'day' })
  assert.equal(mood(), null)
  p.life({ phase: 'sleep' })
  assert.equal(mood(), 'sleepy')
})

test('短暂隐藏后仍记得主进程去重的持续活动，只忘掉临时的读信和分享', async () => {
  const now = NOON.getTime(), at = new Date(now).toISOString()
  const json = { ok: true, at, fish: { state: 'awake', live: { tool: 'bili.mjs watch-video', phase: 'watching', since: at, at } } }
  const p = await visit({ following: true })
  const { mood } = p.house.at.host
  const poll = roomSignals()
  const video = poll({ json, now })
  assert.equal(video.activity, 'view')
  p.send('State', mapStatus(json, null, { now }))
  p.activity(video)
  assert.equal(mood(), 'curious')
  function reopen() {
    p.visible(false)
    p.time.advance(1000)
    p.visible(true)
    return mood()
  }
  const resumed = reopen()
  assert.equal(poll({ json, now: now + 1000 }), null)
  assert.equal(resumed, 'curious')
  p.activity({ activity: 'idle', chat: { id: 2, stage: 'read' }, shareId: 5 })
  assert.equal(mood(), 'hurry')
  assert.equal(reopen(), null)
})

test('走姿不沿用被屏蔽、暂停或已过期的消息，重复通知不续期', async () => {
  const p = await visit({ following: true })
  const { mood } = p.house.at.host
  function after(snapshot) {
    p.activity({ activity: 'idle', ...snapshot })
    return mood()
  }
  const letter = { chat: { id: 1, stage: 'read' } }
  assert.equal(after({ ...letter, blocked: true }), null)
  assert.equal(after({ shareId: 1, paused: true }), null)
  for (const [notice, expected, lifetime] of [[letter, 'hurry', 60_000], [{ shareId: 2 }, 'curious', 30_000]]) {
    assert.equal(after(notice), expected)
    p.time.advance(lifetime - 1000)
    assert.equal(after(notice), expected)
    p.time.advance(1100)
    assert.equal(mood(), null)
  }
})
