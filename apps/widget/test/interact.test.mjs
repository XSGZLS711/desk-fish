/**
 * 小屋里的点选（docs/widget.md「戳她、台灯和笔记本」）：
 * - lib/interact.mjs：戳的计数和台词、叫醒的三下、台灯跟作息还是跟你、笔记本上的一句话
 * - lib/sound.mjs：音量规则、音效配方
 * - 主进程：托盘「房间音效」开关写 widget.json、推 fish:room-sound；room:interact 去抖后 POST /desk-fish/interact，桥不在线攒着并写 widget.json
 * 页面上的点选见 room3d-preview.test.mjs。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  POKE_LINES, POKE_TIRED_LINES, POKE_DAY_LIMIT, POKE_STREAK_MS, WAKE_TAPS, WAKE_TAP_WINDOW_MS, SLEEP_TAP_LINE,
  LAPTOP_SCREEN_MS, dayKey, createPokes, pokeStep, createLamp, lampIsOn, lampRoutine, lampPress, laptopText,
} from '../room/lib/interact.mjs'
import { SOUND_VOLUME, SOUND_NAMES, soundGain, toneSpec, createSoundPlayer } from '../room/lib/sound.mjs'
import { INTERACT_DEBOUNCE_MS, INTERACT_RETRY_MS, normalizeInteractions, addInteraction, mergeInteractions, hasInteractions } from '../lib/room.mjs'
import { renderer, main } from './harness.mjs'

const plain = (v) => JSON.parse(JSON.stringify(v))

test('pokeStep: 嘿嘿 → 痒 → 别戳啦 within a streak; a pause starts over; past 30 a day the tired lines rotate; nothing is counted twice', () => {
  const day = '2026-11-09'
  let p = createPokes()
  const lines = []
  for (let i = 0; i < 4; i++) { const r = pokeStep(p, { now: i * 1000, day }); p = r.pokes; lines.push(r.line); assert.equal(r.wake, false) }
  assert.deepEqual(lines, ['嘿嘿', '痒', '别戳啦', '别戳啦'])
  assert.equal(p.dayCount, 4)
  let r = pokeStep(p, { now: 4000 + POKE_STREAK_MS, day })
  assert.equal(r.line, POKE_LINES[0], '隔了 8 秒：重新从「嘿嘿」开始')
  p = r.pokes
  for (let i = p.dayCount; i < POKE_DAY_LIMIT; i++) p = pokeStep(p, { now: 100_000 + i * 100, day }).pokes
  assert.equal(p.dayCount, POKE_DAY_LIMIT)
  const tired = []
  for (let i = 0; i < POKE_TIRED_LINES.length + 1; i++) { r = pokeStep(p, { now: 200_000 + i * 100, day }); p = r.pokes; tired.push(r.line) }
  assert.deepEqual(tired, [...POKE_TIRED_LINES, POKE_TIRED_LINES[0]], '第 31 次起不耐烦，轮着说')
  r = pokeStep(p, { now: 300_000, day: '2026-11-10' })
  assert.equal(r.pokes.dayCount, 1, '第二天重新数')
  assert.equal(r.line, '嘿嘿')
  assert.equal(dayKey(new Date(2026, 10, 9, 23, 59).getTime()), '2026-11-09')
})

test('pokeStep asleep: the first two taps only make her stir, the third within 10 s wakes her; slow taps never add up', () => {
  let p = createPokes()
  let r = pokeStep(p, { now: 0, asleep: true })
  assert.deepEqual([r.line, r.wake], [SLEEP_TAP_LINE, false])
  r = pokeStep(r.pokes, { now: 3000, asleep: true })
  assert.deepEqual([r.line, r.wake], [SLEEP_TAP_LINE, false])
  r = pokeStep(r.pokes, { now: 6000, asleep: true })
  assert.deepEqual([r.line, r.wake], [null, true], '第三下醒了，台词到了床沿再说')
  assert.deepEqual(r.pokes.taps, [], '醒了清零')
  // 慢慢戳：每下隔 6 秒，窗口里凑不齐三下
  p = createPokes()
  for (let i = 0; i < 6; i++) { r = pokeStep(p, { now: i * 6000, asleep: true }); p = r.pokes; assert.equal(r.wake, false, `第 ${i + 1} 下`) }
  assert.equal(p.taps.length, 2)
  assert.equal(WAKE_TAPS, 3)
  assert.equal(WAKE_TAP_WINDOW_MS, 10_000)
  // 醒着戳一下，之前睡着时攒的那几下作废
  r = pokeStep(p, { now: 100_000, asleep: false })
  assert.deepEqual(r.pokes.taps, [])
})

test('lamp: follows the routine, a press overrides it until the routine switches', () => {
  let l = createLamp()
  assert.equal(lampIsOn(l), true)
  l = lampPress(l)
  assert.deepEqual([lampIsOn(l), l.user], [false, false])
  assert.equal(lampPress(l).user, null, '按回来：又跟作息了')
  l = lampRoutine(l, true)
  assert.deepEqual([lampIsOn(l), l.user], [false, null], '作息睡觉：熄灯')
  l = lampPress(l)
  assert.equal(lampIsOn(l), true)
  assert.equal(lampRoutine(l, true), l, '没变就原样，你开的灯留着')
  l = lampRoutine(l, false)
  assert.deepEqual([lampIsOn(l), l.user], [true, null])
})

test('the laptop shows her task or the desktop', () => {
  assert.equal(laptopText({ live: null, state: 'idle' }), null, '闲着：桌面')
  assert.equal(laptopText({ live: null, state: 'watch' }), '在忙呢')
  assert.equal(laptopText({ live: { phase: 'researching', detail: '在调研：帮我装个 PDF 技能' }, state: 'idle' }), '在调研：帮我装个 PDF 技能')
  assert.equal(laptopText({ live: { phase: 'drawing', detail: null }, state: 'idle' }), '在画画')
  assert.equal(laptopText({ live: { phase: 'idle', detail: null }, state: 'idle' }), null)
  assert.equal(LAPTOP_SCREEN_MS, 5000)
})

test('sound: gain is 0.3 by default, halved while she sleeps, 0 when disabled or unfocused; every sound has a recipe; the player is silent without an AudioContext', () => {
  assert.equal(soundGain(), SOUND_VOLUME)
  assert.equal(soundGain({ asleep: true }), SOUND_VOLUME / 2)
  assert.equal(soundGain({ enabled: false }), 0)
  assert.equal(soundGain({ focused: false }), 0)
  assert.equal(soundGain({ volume: 2 }), 1, '夹在 0–1')
  for (const name of SOUND_NAMES) { const spec = toneSpec(name); assert.ok(spec.tones.length, name); for (const t of spec.tones) assert.ok(t.ms > 0 && t.from > 0 && t.gain > 0) }
  assert.equal(toneSpec('click').noise.bandpassHz, 2600, '咔哒带一下噪声')
  assert.equal(toneSpec('nope'), null)
  const silent = createSoundPlayer({ AudioContextClass: null })
  assert.equal(silent.play('poke'), false)
  assert.equal(silent.hasContext(), false)
  // 假的 AudioContext：数搭了几个节点
  const made = []
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} })
  const node = (kind) => { const n = { kind, connect() {}, start() {}, stop() {}, frequency: param(), gain: param(), Q: param(), type: '', loop: false, buffer: null }; made.push(n); return n }
  class FakeContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {} }
    createGain() { return node('gain') }
    createOscillator() { return node('osc') }
    createBufferSource() { return node('source') }
    createBiquadFilter() { return node('filter') }
    createBuffer(_c, frames) { return { duration: frames / this.sampleRate, getChannelData: () => new Float32Array(frames) } }
  }
  const player = createSoundPlayer({ AudioContextClass: FakeContext })
  assert.equal(player.play('poke'), true)
  assert.equal(made.filter((n) => n.kind === 'osc').length, 2, '啾 = 两个振荡器')
  assert.equal(player.play('click'), true)
  assert.ok(made.some((n) => n.kind === 'filter'), '咔哒经过带通')
  player.setGain(0)
  assert.equal(player.play('click'), false, '静音时不出声')
  assert.equal(player.gain(), 0)
})

// ───────── 主进程 ─────────

function mainWith(stored = { x: 600, y: 200, room: { x: 50, y: 60, width: 1000, height: 700 } }) {
  const ui = renderer()
  const app = main(ui)
  app.run(`
    stored = ${JSON.stringify(stored)}
    realRead = fs.readFileSync
    fs.readFileSync = (file, ...rest) => String(file).endsWith('widget.json') ? JSON.stringify(stored) : realRead(file, ...rest)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
    screen = { on() {}, getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1280, height: 800 } }], getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }), getCursorScreenPoint: () => ({ x: 0, y: 0 }) }
    tray = null
    win.getPosition = () => [600, 200]
    win.isVisible = () => true
    requests = []
    readBridgeKey = () => 'k3y'
    replyWith = () => ({ ok: true, status: 200, json: async () => ({ ok: true, total: 3, credited: 3 }) })
    fetch = async (url, options) => { requests.push({ url, method: options.method ?? 'GET', key: options.headers['X-Desk-Fish-Key'], body: options.body ? JSON.parse(options.body) : null }); return replyWith(url) }
    floating = initialPosition()
    Menu = { buildFromTemplate: (items) => ({ items, popup() {} }) }
  `)
  app.handlers['fish:open-room']()
  app.handlers['room:ready']({})
  return { ui, app, room: app.windows[0], stored: () => plain(app.run('stored')), requests: () => plain(app.run('requests')) }
}
const menuItems = (app) => plain(app.run('buildMenu().items'))

test('main: the tray has a 「房间音效」 checkbox (on by default) that is saved in widget.json and pushed to the room; a saved false comes back on restart', () => {
  const { app, room, stored } = mainWith()
  const item = menuItems(app).find((i) => i.label === '房间音效')
  assert.deepEqual([item.type, item.checked], ['checkbox', true])
  assert.deepEqual(plain(room.sent.find(([ch]) => ch === 'fish:room-sound')[1]), { enabled: true }, '房间页 ready 时推开关')
  app.run(`buildMenu().items.find((i) => i.label === '房间音效').click({ checked: false })`)
  assert.deepEqual(stored().sound, { enabled: false })
  assert.deepEqual(plain(room.sent.filter(([ch]) => ch === 'fish:room-sound').at(-1)[1]), { enabled: false })
  assert.equal(menuItems(app).find((i) => i.label === '房间音效').checked, false)
  const again = mainWith({ x: 1, y: 2, sound: { enabled: false } })
  assert.equal(menuItems(again.app).find((i) => i.label === '房间音效').checked, false)
  assert.deepEqual(plain(again.room.sent.find(([ch]) => ch === 'fish:room-sound')[1]), { enabled: false })
})

test('main: room:interact is debounced into one POST /desk-fish/interact with the counts; when the bridge is down the counts wait in widget.json and go out later', async () => {
  const { ui, app, stored, requests } = mainWith()
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  for (let i = 0; i < 3; i++) app.handlers['room:interact']({}, 'poke')
  app.handlers['room:interact']({}, 'lamp')
  app.handlers['room:interact']({}, 'bogus')
  assert.equal(requests().length, 0, '还在去抖')
  ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  const sent = requests()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, 'http://127.0.0.1:57544/desk-fish/interact')
  assert.deepEqual([sent[0].method, sent[0].key], ['POST', 'k3y'])
  assert.deepEqual(sent[0].body.counts, { poke: 3, lamp: 1 })
  assert.equal(stored().interact, undefined, '报出去了就不留')
  // 桥不在线：留着，写进 widget.json，一分钟后再试；重启后读回来接着报
  app.run('replyWith = () => { throw Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) }')
  app.handlers['room:interact']({}, 'phone')
  ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  assert.equal(requests().length, 2)
  assert.deepEqual(stored().interact, { phone: 1 }, '没报出去的写进 widget.json')
  app.handlers['room:interact']({}, 'window')
  ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  assert.equal(requests().length, 3)
  assert.deepEqual(requests()[2].body.counts, { phone: 1, window: 1 }, '连上次没报出去的一起')
  app.run('replyWith = () => ({ ok: true, status: 200, json: async () => ({ ok: true, total: 5, credited: 5 }) })')
  ui.time.advance(INTERACT_RETRY_MS + 10)
  await settle()
  assert.equal(requests().length, 4, '一分钟后重试')
  assert.equal(stored().interact, undefined)
  const again = mainWith({ x: 1, y: 2, interact: { poke: 2, nope: 9 } })
  again.app.handlers['room:interact']({}, 'poke')
  again.ui.time.advance(INTERACT_DEBOUNCE_MS + 10)
  await settle()
  assert.deepEqual(again.requests()[0].body.counts, { poke: 3 }, '重启后读回攒着的')
  // 纯函数
  assert.deepEqual(normalizeInteractions({ poke: '2', lamp: 0, nope: 3, phone: 1.9 }), { poke: 2, phone: 1 })
  assert.deepEqual(addInteraction({}, 'poke'), { poke: 1 })
  assert.deepEqual(addInteraction({ poke: 1 }, 'nope'), { poke: 1 })
  assert.deepEqual(mergeInteractions({ poke: 1 }, { poke: 2, lamp: 1 }), { poke: 3, lamp: 1 })
  assert.equal(hasInteractions({}), false)
})

