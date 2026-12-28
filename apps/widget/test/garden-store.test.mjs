// 用临时目录、带记录的文件操作和可控时钟检查落盘、重启、雨水和消息。窗口、桥和画室均用替身。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createGardenStore } from '../lib/garden-store.mjs'
import { HOUR, normalizeGarden } from '../lib/garden.mjs'
import { main, renderer, preloadRoom, lighthouse } from './harness.mjs'
import { mapStatus, statusLive, extractNote } from '../lib/state.mjs'

const start = new Date(2026, 4, 2, 8).getTime()
const at = hours => start + HOUR * hours
const plant = (crop = 'daikon', index = 0) => ({ type: 'plant', crop, index })
const water = { type: 'water', index: 0 }
const pick = { type: 'harvest', index: 0 }
function sandbox(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'garden-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const file = path.join(home, 'garden.json')
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'))
  return { home, file, read, files: () => fs.readdirSync(home) }
}

test('只写同目录临时文件再改名，写入或改名失败时内存、磁盘、提醒都不前进', t => {
  const { home, file, files, read } = sandbox(t)
  const events = []
  let failure
  const io = { ...fs,
    writeFileSync(temp, data, options) {
      assert.equal(path.dirname(temp), home)
      assert.match(temp, /garden\.json\..+\.tmp$/)
      assert.equal(options.flag, 'wx')
      events.push('写')
      fs.writeFileSync(temp, data, options)
      if (failure === '写') throw Error('空间用完')
    },
    renameSync(temp, to) {
      assert.equal(to, file)
      assert.ok(JSON.parse(fs.readFileSync(temp, 'utf8')).beds)
      events.push('换')
      if (failure === '换') throw Error('无法改名')
      fs.renameSync(temp, to)
    },
  }
  const { step } = createGardenStore({ home, io })
  step(start, { action: plant() })
  assert.deepEqual(events, ['写', '换'])
  const old = read()
  for (failure of ['写', '换']) {
    assert.throws(() => step(start, { action: water }), /空间用完|无法改名/)
    assert.deepEqual(files(), ['garden.json'])
    assert.deepEqual(read(), old)
    assert.deepEqual(step(start).state, old)
  }
  failure = null
  step(start, { action: water })
  failure = '换'
  assert.throws(() => step(at(4), { speak: true }), /无法改名/)
  assert.equal(read().beds[0].announced, false)
  failure = null
  assert.match(step(at(4), { speak: true }).text, /白萝卜/)
  assert.equal(createGardenStore({ home }).step(at(5), { speak: true }).text, undefined)
})

test('坏档先原样留底，能救的作物还在，未来版本和读不到的存档保持原样', t => {
  for (const text of ['{"半截', '{"version":0,"beds":[{"crop":"corn"}]}']) {
    const { home, file, files, read } = sandbox(t)
    fs.writeFileSync(file, text)
    const restored = createGardenStore({ home }).step(start).state
    const backup = files().filter(n => n.startsWith('garden.json.bad-'))
    assert.equal(backup.length, 1)
    assert.equal(fs.readFileSync(path.join(home, backup[0]), 'utf8'), text)
    assert.deepEqual(read(), restored)
    assert.equal(restored.beds[0].crop, text.includes('corn') ? 'corn' : null)
    createGardenStore({ home }).step(at(1))
    assert.equal(files().length, 2)
  }
  const { home, file, files } = sandbox(t)
  const future = '{"version":99,"data":"请保留"}'
  fs.writeFileSync(file, future)
  assert.throws(() => createGardenStore({ home }).step(start, { action: plant() }), /更新/)
  const io = { ...fs, readFileSync() { throw Error('不能读') } }
  assert.throws(() => createGardenStore({ home, io }).step(start, { rain: true }), /不能读/)
  assert.deepEqual(files(), ['garden.json'])
  assert.equal(fs.readFileSync(file, 'utf8'), future)
})

test('只在操作、报喜、变干和雨水需要补充时落盘，状态轮询不把持续的雨当成新雨', t => {
  for (const empty of [true, false]) {
    const { home, read } = sandbox(t)
    let writes = 0
    const io = { ...fs, writeFileSync(...args) { writes++; fs.writeFileSync(...args) } }
    const { step } = createGardenStore({ home, io })
    if (!empty) {
      step(start, { action: plant('pumpkin') })
      step(start, { action: water })
      assert.equal(writes, 2)
      for (let m = 1; m < 720; m++) step(start + m * 60_000, { rain: false })
      assert.equal(writes, 2)
      assert.equal(step(at(12)).state.beds[0].grown, 12 * HOUR)
      assert.equal(writes, 3)
      assert.equal(read().beds[0].wetUntil, 0)
    }
    const base = writes
    for (let m = 0; m <= 120; m++) {
      const now = at(13) + m * 60_000
      step(now, { rain: true })
      step(now + 5000)
      assert.equal(writes - base, m <= 60 ? 1 : 2, '第 ' + m + ' 分钟')
    }
    assert.deepEqual(read().beds.map(b => b.wetUntil), Array(3).fill(at(26) + 60_000))
    step(at(16), { rain: false })
    step(at(16), { rain: true })
    assert.equal(writes - base, 3)
    assert.equal(step(at(16)).state.beds[0].grown, empty ? 0 : 15 * HOUR)
  }
})

test('不写盘的两次轮询之间回拨也保留已经长出的部分，重开后从上次水算到土干', t => {
  const { home } = sandbox(t)
  const { step } = createGardenStore({ home })
  step(start, { action: plant('corn') })
  step(start, { action: water })
  assert.equal(step(at(6)).state.beds[0].grown, 6 * HOUR)
  assert.equal(step(at(4)).state.beds[0].grown, 6 * HOUR)
  assert.equal(createGardenStore({ home }).step(at(100)).state.beds[0].grown, 12 * HOUR)
})

async function windows(home, mode = '') {
  const desk = renderer()
  const app = main(desk, ['electron', '.', mode], { gardenHome: home })
  const desktop = []
  let now = start
  Object.assign(app.run('globalThis'), {
    mapStatus, statusLive, extractNote, desktop,
    Date: class extends Date { static now() { return now } },
  })
  app.run(`
    screen.getPrimaryDisplay = () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } })
    win.webContents.send = (ch, payload) => desktop.push([ch, payload])
    refreshTray = () => {}
    fetchStatus = async () => ({ json: { ok: true, fish: { state: 'awake' } } })
  `)
  const win = app.run('openRoom()')
  win.emit('ready-to-show')
  const house = lighthouse()
  const page = preloadRoom(app, win, { createStage: house.create })
  await page.room.settled()
  const reports = list => list.filter(([ch]) => ch === 'fish:bubble').map(([, b]) => b.text)
  return { app, house, win, ...page, jump: h => { now = at(h) }, reports: () => [reports(desktop), reports(win.sent)] }
}

test('房间到主进程快速连点只认一次，拒绝整份状态、别的窗口和隐藏页，不走互动', async t => {
  const { home, read } = sandbox(t)
  const { app, api, house, sent, win, jump } = await windows(home)
  assert.equal((await api.gardenAction(normalizeGarden(null, start))).ok, false)
  assert.equal(app.handlers['room:garden-action']({ sender: {} }, plant()).ok, false)
  async function twice(action) {
    const results = await Promise.all([api.gardenAction(action), api.gardenAction(action)])
    assert.deepEqual(results.map(r => r.ok), [true, false])
  }
  await twice(plant())
  await twice(water)
  assert.equal((await api.gardenAction(pick)).ok, false)
  jump(4)
  await twice(pick)
  assert.equal(read().harvest.daikon.count, 1)
  assert.equal(house.at.garden.harvest.daikon.count, 1)
  assert.equal(sent.some(([ch]) => ch === 'room:interact'), false)
  win.hide()
  assert.equal((await api.gardenAction(plant())).ok, false)
  assert.equal(read().beds[0].crop, null)
})

test('睡觉、离线、翻译和回信时不插话，空下来合成一句发给两个窗口，重启不重说', async t => {
  const { home, read } = sandbox(t)
  const { app, api, jump, reports } = await windows(home)
  await api.gardenAction(plant())
  await api.gardenAction(plant('carrot', 1))
  app.run("fetchLife = async () => ({ life: sampleLife(Date.now(), { weather: 'rain' }) })")
  await app.run('pollLife()')
  assert.deepEqual(read().beds.map(b => b.wetUntil), Array(3).fill(at(12)))
  jump(9)
  app.run('syncGarden()') // 尚未连上
  app.run("life = sampleLife(Date.now(), {phase:'sleep'})")
  await app.run('poll()')
  app.run("life = sampleLife(Date.now()); translating = true; syncGarden()")
  app.run('translating = false; phoneReading = true; syncGarden()')
  api.gardenQuiet(true)
  app.run('phoneReading = false; syncGarden()')
  assert.deepEqual(reports(), [[], []])
  api.gardenQuiet(false)
  await app.run('poll()')
  const line = '老大，白萝卜、胡萝卜都熟啦！'
  assert.deepEqual(reports(), [[line], [line]])
  assert.deepEqual(read().beds.map(b => b.announced), [true, true, false])
  jump(10)
  await app.run('poll()')
  assert.deepEqual(reports(), [[line], [line]])
  const next = await windows(home)
  next.jump(11)
  await next.app.run('poll()')
  assert.deepEqual(next.reports(), [[], []])
})

test('截图、演示、冒烟只玩内存，不读写原存档', async t => {
  for (const mode of ['--capture=fake', '--chat-demo', '--smoke']) {
    const { home, files, file } = sandbox(t)
    fs.writeFileSync(file, '保留')
    const { api, house } = await windows(home, mode)
    assert.equal((await api.gardenAction(plant())).ok, true)
    assert.equal(house.at.garden.beds[0].crop, 'daikon')
    assert.deepEqual(files(), ['garden.json'])
    assert.equal(fs.readFileSync(file, 'utf8'), '保留')
  }
})

test('菜地判断能否说话时出错不打断状态轮询，下次读取还能正确推送', async t => {
  const { home } = sandbox(t)
  const { app } = await windows(home)
  app.run("isAsleep = () => { throw Error('作息暂缺') }")
  await app.run('poll()')
  assert.ok(app.logs.some(entry => entry.includes('[菜地]') && entry.includes('作息暂缺')))
  app.run("fetchStatus = async () => ({ json: { ok: true, fish: {state:'watching'} } })")
  await app.run('poll()')
  assert.equal(app.run('fish.polled.state'), 'watch')
})

test('湿土回拨立即重开也不丢进度，校时仅在会丢进度时留一次快照', t => {
  for (const delta of [2, 8760]) {
    const { home } = sandbox(t)
    let writes = 0
    const io = { ...fs, writeFileSync(...args) { writes++; fs.writeFileSync(...args) } }
    const { step } = createGardenStore({ home, io })
    step(start, { action: plant('corn') })
    step(start, { action: water })
    step(at(6))
    assert.equal(writes, 2)
    for (let i = 0; i < 10; i++) step(at(6 - delta) + i * 1000)
    const next = createGardenStore({ home }).step(at(7 - delta)).state
    assert.equal(next.beds[0].grown, (delta === 2 ? 6 : 7) * HOUR)
    assert.equal(next.beds[0].wetUntil, delta === 2 ? at(12) : at(12 - delta))
    assert.equal(writes, 3, '同一次回拨无需逐秒写')
  }
})

test('改回正确日期后，等原气泡真正结束再报喜，不等错误的日历追上', async t => {
  const { home } = sandbox(t)
  const p = await windows(home)
  await p.api.gardenAction(plant())
  await p.api.gardenAction(water)
  p.jump(8760)
  p.app.run("bubble('原来的话', 5000)")
  p.jump(4)
  await p.app.run('poll()')
  assert.equal(p.reports()[0].length, 1)
  p.app.run('advance(5000)')
  await p.app.run('poll()')
  assert.deepEqual(p.reports()[0], ['原来的话', '老大，白萝卜可以收啦！'])
})

test('桌面显示睡眠时，即使作息是白天也留到她醒来再说', async t => {
  const { home } = sandbox(t)
  const p = await windows(home)
  await p.api.gardenAction(plant())
  await p.api.gardenAction(water)
  p.win.hide()
  p.jump(4)
  p.app.run("life = sampleLife(Date.now()); fetchStatus = async () => ({ json: { ok: true, fish: { state: 'sleep' } } })")
  await p.app.run('poll()')
  assert.equal(p.reports()[0].length, 0)
  p.app.run("fetchStatus = async () => ({ json: { ok: true, fish: { state: 'awake' } } })")
  await p.app.run('poll()')
  assert.deepEqual(p.reports()[0], ['老大，白萝卜可以收啦！'])
})

test('新挂件信和成熟在同次轮询出现，两个窗口都先读信，不等下一帧才开始避让', async t => {
  for (const shown of [false, true]) {
    const { home } = sandbox(t)
    const p = await windows(home)
    await p.api.gardenAction(plant())
    await p.api.gardenAction(water)
    if (!shown) p.win.hide()
    p.app.run(`
      let letters = 0
      fetchStatus = async () => ({ json: { ok: true, at: new Date(Date.now()).toISOString(), fish: { state: 'awake' }, inbox: { pending: letters } } })
    `)
    p.jump(4 - 5000 / HOUR)
    await p.app.run('poll()')
    p.jump(4)
    await p.app.run('letters = 1; poll()')
    const command = shown ? p.win.sent.findLast(([ch]) => ch === 'room:activity')?.[1] :
      p.app.run("desktop.findLast(([ch]) => ch === 'fish:desk')?.[1]?.command")
    assert.equal(command?.chat?.stage, 'read')
    assert.deepEqual(p.reports(), [[], []])
    p.jump(5)
    await p.app.run('letters = 0; poll()')
    assert.deepEqual(p.reports()[0], ['老大，白萝卜可以收啦！'])
  }
})

test('相同日历读数，真实过去三天会长，瞬间来回拨四次和连续浇水都不能多长', t => {
  for (const offline of [false, true]) {
    const { home, read } = sandbox(t)
    let tick = 0
    const steady = () => tick
    const { step } = createGardenStore({ home, steady })
    step(at(72), { action: plant('corn') })
    step(at(72), { action: water })
    step(start)
    for (let i = 0; i < 4; i++) {
      assert.equal(step(at(72)).state.beds[0].grown, 0)
      assert.equal(step(start, { action: water }), null)
      assert.equal(step(start).state.beds[0].wetUntil, at(12))
      assert.equal(read().beds[0].grown, 0)
    }
    tick += 72 * HOUR
    const after = offline ? createGardenStore({ home, steady }).step(at(72)) : step(at(72))
    assert.equal(after.state.beds[0].grown, 12 * HOUR)
    assert.equal(after.state.beds[0].wetUntil, 0)
  }
})
