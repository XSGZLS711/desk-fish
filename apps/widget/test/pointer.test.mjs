/**
 * 她怎么留意鼠标（lib/pointer.mjs）：在她附近才说给画面听，停着不动就看得少，藏起来、合上盖子就不看。
 * 时钟手动推进，光标、窗口和电源事件都是替身，不读真的鼠标。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { watchPointer } from '../lib/pointer.mjs'
import { clock, main, renderer } from './harness.mjs'

function lab(x, y) {
  const time = clock(), cursor = { x, y }, heard = []
  let looks = 0
  const pointer = watchPointer({
    cursor: () => { looks++; return { ...cursor } }, box: () => ({ x: 1000, y: 400, width: 250, height: 310 }), tell: at => heard.push(at), ...time,
  })
  // 过 ms 毫秒，看了几次。
  const looked = ms => { const before = looks; time.advance(ms); return looks - before }
  const move = (x, y) => Object.assign(cursor, { x, y })
  return { pointer, time, heard, looked, move }
}

test('说的是鼠标离窗口左上角多远，窗口外面也算，停着不动不重复说', () => {
  const { pointer, heard, looked, move } = lab(1107, 545)
  pointer.start()
  assert.deepEqual(heard, [{ x: 107, y: 145 }])
  looked(3000)
  assert.equal(heard.length, 1)
  move(900, 380)
  looked(200)
  assert.deepEqual(heard.slice(1), [{ x: -100, y: -20 }])
})

test('在她身边动着时每秒看二十几次，停久了只偶尔看一眼，再动起来半秒内就跟上', () => {
  const { pointer, heard, looked, move } = lab(1100, 500)
  pointer.start()
  let count = 0
  for (let i = 1; i <= 30; i++) { move(1100 + i, 500); count += looked(100 / 3) }
  assert.ok(count > 20 && count < 30, `一秒看了 ${count} 次`)
  looked(15_000)
  count = looked(10_000)
  assert.ok(count > 10 && count <= 20, `停了很久，十秒还看了 ${count} 次`)
  move(1160, 520)
  looked(500)
  assert.deepEqual(heard.at(-1), { x: 160, y: 120 })
})

test('走远了只说一次看不到了，远处怎么动都不打扰她，回来接着说', () => {
  const { pointer, heard, looked, move } = lab(1100, 500)
  pointer.start()
  for (let i = 0; i < 20; i++) { move(3000 + 10 * i, 500); looked(200) }
  assert.deepEqual(heard.slice(1), [null])
  move(1000, 400)
  looked(200)
  assert.deepEqual(heard.slice(2), [{ x: 0, y: 0 }])
})

test('不看了以后一次也不再读光标。重复叫开始不会多看一份，再开始时马上说在哪儿', () => {
  const { pointer, heard, looked } = lab(1100, 500)
  pointer.start()
  pointer.start()
  assert.ok(looked(1000) < 30)
  pointer.stop()
  pointer.stop()
  assert.deepEqual(heard, [{ x: 100, y: 100 }, null])
  assert.equal(looked(60_000), 0)
  pointer.start()
  assert.deepEqual(heard.at(-1), { x: 100, y: 100 })
})

test('挂件画面好了才看鼠标，藏起来、合上盖子和退出时都不看，叫回来接着看', () => {
  const ui = renderer(), app = main(ui), power = new EventEmitter()
  ui.cursor = { x: 60, y: 90 }
  let looks = 0
  Object.assign(app.run('globalThis'), {
    powerMonitor: power, seen: () => { looks++ }, setInterval: () => 1, clearInterval() {}, fetch: async () => ({ ok: false, status: 404 }),
  })
  app.run(`
    { const { getCursorScreenPoint } = screen; screen.getCursorScreenPoint = () => { seen(); return getCursorScreenPoint() } }
    rendererReady = false
    fs.readFileSync = () => '{}'
    fs.writeFileSync = fs.mkdirSync = () => {}
    readBridgeKey = () => null
    screen.getPrimaryDisplay = () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } })
    Menu = { buildFromTemplate: items => items }
    createTray = () => { tray = { setContextMenu() {}, setToolTip() {}, isDestroyed: () => false } }
  `)
  app.appHandlers.ready()
  const win = app.windows[0], watching = () => { looks = 0; ui.time.advance(2000); return looks > 0 }
  const heard = () => win.sent.filter(([channel]) => channel === 'fish:pointer').map(([, at]) => at)
  assert.equal(watching(), false, '画面还没好')
  app.handlers['fish:ready']()
  assert.ok(watching())
  const { x, y } = win.getBounds()
  assert.deepEqual({ ...heard()[0] }, { x: 60 - x, y: 90 - y })
  win.emit('hide')
  assert.equal(watching(), false, '藏起来了')
  assert.equal(heard().at(-1), null)
  power.emit('suspend')
  win.emit('show')
  assert.equal(watching(), false, '合着盖子')
  power.emit('resume')
  assert.ok(watching())
  app.appHandlers['before-quit']()
  assert.equal(watching(), false, '正在退出')
})
