// 用真实岛面、菜箱和加载器跑面板。只替换按钮、焦点、时钟和主进程，检查无推送、重试、迟到和关屋回收。
import test from 'node:test'
import assert from 'node:assert/strict'
import { glb, T } from '../motion/model-test.mjs'
import { element } from '../../../apps/widget/test/harness.mjs'
import { HOUR, normalizeGarden, gardenAction } from '../../../apps/widget/lib/garden.mjs'

const { createGarden } = await import('../garden/index.mjs')
const model = id => 'prototypes/lighthouse/studio/models/' + id + '.glb'
const clock = new Date(2026, 9, 8, 8).getTime()
async function page(t, { host = {}, trial = false, missing = false } = {}) {
  const old = globalThis.document
  const hud = element(), entry = element()
  hud.querySelector = () => entry
  const doc = { createElement() {
    const e = element()
    e.contains = button => button?.parent === e
    e.querySelector = selector => {
      const cmd = selector === 'button' ? e.innerHTML.match(/data-cmd="([^"]+)"/)?.[1] : selector.split('"')[1]
      if (!cmd || !e.innerHTML.includes('data-cmd="' + cmd + '"')) return null
      return { dataset: { cmd }, parent: e, focus() { doc.activeElement = this }, closest() { return this } }
    }
    return e
  } }
  globalThis.document = doc
  if (trial) globalThis.__trial = true
  const off = new AbortController()
  const scene = new T.Scene(), island = (await glb(model('coast'))).scene.getObjectByName('coast_Island')
  scene.add(island)
  let now = clock, requests = 0, disposed = 0
  const garden = createGarden({
    scene, hud, host, signal: off.signal, island, now: () => now,
    assets(id) { requests++; return missing && id === 'garden-corn' ? null : model(id) },
    loader: { async parseAsync(path) {
      const result = await glb(path)
      const mesh = result.scene.getObjectByProperty('isMesh', true)
      mesh.material.map.addEventListener('dispose', () => disposed++)
      return result
    } },
  })
  t.after(() => {
    off.abort()
    garden.dispose()
    globalThis.document = old
    if (trial) delete globalThis.__trial
  })
  const [root, note] = hud.children
  function click(cmd) {
    const target = root.querySelector('[data-cmd="' + cmd + '"]')
    assert.ok(target, cmd + ' 按钮存在')
    target.focus()
    return root.listeners.click({ target })
  }
  function frame(h = 0, mode = 'garden', dt = .02) {
    now = clock + h * HOUR
    garden.frame(dt, { mode, shell: mode !== 'home' }, { sunset: 0, rain: 1, night: 0 })
  }
  return {
    root, note, entry, scene, garden, click, frame, off,
    focus: () => doc.activeElement?.dataset.cmd,
    requests: () => requests, disposed: () => disposed, restore: () => { missing = false },
  }
}

test('首次进入才加载，缺一件时能用键盘重试，不动屋里，回来不重载，关闭连未种的作物一起释放', async t => {
  const p = await page(t, { missing: true, trial: true })
  const { root, garden, scene, entry } = p
  p.frame(0, 'home')
  p.frame(0, 'island')
  assert.equal(p.requests(), 0)
  garden.open(true, true)
  assert.match(root.innerHTML, /正在布置/)
  assert.equal(await garden.trial.ready(), false)
  assert.equal(p.requests(), 13)
  assert.equal(p.disposed(), 12)
  assert.match(root.innerHTML, /重试/)
  assert.equal(p.focus(), 'retry')
  p.frame(0, 'home')
  assert.ok(root.hidden && !scene.getObjectByName('灯塔菜地'))
  p.restore()
  garden.open(true, true)
  await p.click('retry')
  p.frame()
  assert.equal(entry.attributes['aria-pressed'], 'true')
  assert.equal(p.focus(), 'bed-0')
  assert.equal(p.requests(), 26)
  assert.ok(scene.getObjectByName('灯塔菜地')?.visible)
  p.frame(0, 'home')
  assert.equal(scene.getObjectByName('灯塔菜地'), undefined)
  assert.equal(entry.attributes['aria-pressed'], 'false')
  garden.open(true, true)
  p.frame()
  assert.equal(p.focus(), 'bed-0')
  assert.equal(p.requests(), 26)
  p.off.abort()
  garden.dispose()
  assert.equal(p.disposed(), 25)
  assert.equal(scene.getObjectByName('灯塔菜地'), undefined)
})

test('无宿主的样屋在内存播种、浇水、采收、记账，点两次才铲掉。试听雨景不会自动浇水', async t => {
  const p = await page(t, { trial: true })
  const { root, garden, click, frame } = p
  const g = garden.trial
  garden.open(true, true)
  assert.ok(await g.ready())
  frame()
  assert.equal(g.positions().length, 3)
  assert.ok(g.positions().every(a => a.length === 3 && Math.hypot(a[0], a[2]) > 3.5))
  await click('bed-1')
  assert.equal(root.innerHTML.match(/data-cmd="plant-/g).length, 7)
  for (const [tag] of root.innerHTML.matchAll(/<button[^>]*>/g)) assert.match(tag, /aria-label="[^"]+"/)
  await click('plant-daikon')
  assert.match(root.innerHTML, /刚播种.*土干了/)
  frame(2)
  assert.equal(g.state().beds[1].grown, 0)
  await click('primary')
  assert.ok(garden.pouring)
  frame(4)
  assert.match(root.innerHTML, /半大.*土湿润.*2 小时/)
  frame(6)
  assert.match(root.innerHTML, /已成熟/)
  await click('bed-1')
  assert.match(p.note.textContent, /白萝卜/)
  await click('ledger')
  assert.match(root.innerHTML, /白萝卜 × 1.*2026-10-08/)
  await click('bed-1')
  await click('plant-corn')
  await click('clear')
  assert.equal(g.state().beds[1].crop, 'corn')
  assert.equal(p.focus(), 'cancel')
  await click('cancel')
  assert.equal(g.state().beds[1].crop, 'corn')
  await click('clear')
  await click('confirm')
  assert.equal(g.state().beds[1].crop, null)
  g.set(0, 'strawberry', .75, true)
  g.setBed(2, { crop: 'tomato', progress: 1, wet: false })
  assert.equal(g.state().beds[0].grown, 12 * HOUR)
  assert.equal(g.state().beds[2].grown, 24 * HOUR)
  g.water(0)
  await click('bed-2')
  assert.equal(g.state().beds[2].grown, 16 * HOUR)
  assert.equal(g.state().harvest.tomato.count, 1)
})

test('普通房间没有审查接口，单次推送后按时间自行显示成熟，拒绝和连点都不在本地先记收成', async t => {
  const actions = [], pending = Promise.withResolvers()
  const host = { gardenAction(action) { actions.push(action); return pending.promise } }
  const { frame, root, garden, click, note } = await page(t, { host })
  assert.equal(garden.trial, undefined)
  const dry = gardenAction(normalizeGarden(null, clock), { type: 'plant', index: 0, crop: 'daikon' }, clock)
  garden.sync(gardenAction(dry, { type: 'water', index: 0 }, clock))
  await garden.open(true, true)
  frame()
  await click('bed-0')
  frame(2)
  assert.match(root.innerHTML, /半大/)
  frame(4)
  assert.match(root.innerHTML, /已成熟/)
  const picking = click('bed-0')
  click('bed-0')
  assert.deepEqual(actions, [{ type: 'harvest', index: 0 }])
  pending.resolve({ ok: false, error: '存盘遇到问题' })
  await picking
  assert.equal(note.textContent, '存盘遇到问题')
  assert.match(root.innerHTML, /已成熟/)
  await click('ledger')
  assert.match(root.innerHTML, /白萝卜 × 0/)
})
