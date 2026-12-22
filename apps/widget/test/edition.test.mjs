// 打包时有没有私有三维素材：齐全、全缺、只还原了一部分；以及经典原画版的包运行时不去碰三维。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MODELS, missingModels } from '../lib/models.mjs'
import { copyModels, edition } from '../scripts/dist.mjs'
import { element, main, renderer, roomRenderer } from './harness.mjs'

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-edition-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const put = ({ source }, data = source) => {
    fs.mkdirSync(path.dirname(path.join(dir, source)), { recursive: true })
    fs.writeFileSync(path.join(dir, source), data)
  }
  return { dir, put }
}

test('素材全缺时打经典原画版，齐全时打三维版，只有一部分时报错并点名', t => {
  const { dir, put } = sandbox(t)
  assert.deepEqual(edition(dir), { full: false, missing: MODELS.map(m => m.source) })
  put(MODELS[0])
  assert.throws(() => edition(dir), /不完整.*phone\.glb.*laptop\.glb.*room\.glb/)
  MODELS.slice(1).forEach(m => put(m))
  assert.deepEqual(edition(dir), { full: true, missing: [] })
  put(MODELS[3], '')
  assert.throws(() => edition(dir), /room\.glb/, '空文件也算缺')
})

test('模型复制到运行时读取的位置，少一个能查出来', t => {
  const { dir, put } = sandbox(t)
  MODELS.forEach(m => put(m))
  const app = path.join(dir, 'app')
  copyModels(app, dir)
  assert.deepEqual(missingModels(app, 'packaged'), [])
  for (const m of MODELS) assert.equal(fs.readFileSync(path.join(app, m.packaged), 'utf8'), m.source)
  fs.rmSync(path.join(app, MODELS[1].packaged))
  assert.deepEqual(missingModels(app, 'packaged'), [MODELS[1].packaged])
})

const mount = (packaged) => {
  const sent = []
  const ui = renderer()
  const app = main({ time: ui.time, send: (channel, value) => sent.push([channel, value]) }, undefined, { packaged })
  app.run('refreshTray = () => {}; win.isVisible = () => true; Menu = { buildFromTemplate: items => items }')
  return { app, desk: () => sent.filter(([channel]) => channel === 'fish:desk').map(([, value]) => value) }
}

test('经典原画版不启动三维，也不改用户选过的形象', () => {
  const { app, desk } = mount({ models: false })
  app.run('pushDesk(undefined, true)')
  assert.deepEqual(desk().map(m => m.enabled), [false])
  assert.equal(app.run('useDesk'), true)
  assert.equal(app.run('sceneConfig().has3d'), false)
  const look = app.run('buildMenu()').find(item => item.label === '桌面形象').submenu
  assert.deepEqual(Array.from(look, item => [item.checked, item.enabled]), [[false, false], [true, false]])
})

test('带模型的包照常用三维', () => {
  const { app, desk } = mount({ models: true })
  app.run('pushDesk(undefined, true)')
  assert.equal(desk().at(-1).enabled, true)
  assert.equal(desk().at(-1).packaged, true)
  assert.equal(app.run('sceneConfig().has3d'), true)
})

test('经典原画版的房间不给立体预览入口，场景照常载入', async () => {
  const sceneConfig = async () => ({ packaged: true, has3d: false })
  const ui = roomRenderer({ fish: { sceneConfig } })
  const toggle = ui.els['room3d-toggle'] = Object.assign(element(), { querySelector: () => element() })
  for (let i = 0; i < 5; i++) await ui.settled()
  assert.equal(ui.readyInfo.at(-1).hasScene, true)
  assert.equal(toggle.hidden, true)
  assert.equal(ui.run('typeof window.roomDemo'), 'object')
})
