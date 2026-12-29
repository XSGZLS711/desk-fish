// 无需私有素材。用真透视相机、空的室内外分组和拒绝载入的模拟资源检查取景、转场、缺件隔离与打包清单。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MODELS, missingModels } from '../../apps/widget/lib/models.mjs'
import { checkModels, lighthouseFiles } from '../../apps/widget/scripts/dist.mjs'
import { layout } from './layout.mjs'
import './motion/alias.mjs'
const T = await import('three')
const { studioCamera } = await import('./camera.mjs')
const { loadGarden } = await import('./garden/scene.mjs')

function stage(width = 960, height = 640) {
  const cam = new T.PerspectiveCamera(48, 1, .025, 160)
  const outside = new T.Group()
  const photo = studioCamera(cam, [], [{ key: 'exterior', object: outside }], new T.Group())
  const pose = { x: .5, z: .1, age: 0, atDesk: true, busy: true }
  function advance(n = 200) {
    for (let i = 0; i < n; i++) photo.frame(1 / 60, width / height, pose, 8, height)
  }
  advance(1)
  return { cam, photo, outside, advance }
}

test('桌边进出菜地沿途只切一次塔壁，中途反向和手动绕看后也能回屋，拉远去岛外', () => {
  const { cam, photo, outside, advance } = stage()
  photo.go('desk')
  advance()
  for (const mode of ['garden', 'home']) {
    const previous = cam.position.clone()
    let shell = photo.shell, changes = 0
    photo.go(mode)
    for (let i = 0; i < 220; i++) {
      if (i === 50 && mode === 'garden') photo.adjust(.2, -.1, 1.05)
      advance(1)
      assert.ok(previous.distanceTo(cam.position) < .3)
      previous.copy(cam.position)
      if (photo.shell !== shell) changes++
      shell = photo.shell
      assert.equal(outside.visible, shell)
    }
    assert.equal(changes, 1)
    assert.equal(photo.mode, mode)
    assert.equal(photo.shell, mode === 'garden')
  }
  for (const n of [4, 55, 125]) {
    photo.go('garden')
    advance(n)
    photo.go('home')
    advance()
    assert.ok(photo.interior && !photo.shell && !photo.outside)
  }
  photo.go('garden')
  advance()
  photo.adjust(0, 0, 1.33)
  advance()
  assert.equal(photo.mode, 'island')
  assert.ok(photo.shell && photo.outside)
  photo.go('garden')
  advance()
  assert.ok(photo.shell && photo.outside)
})

test('从小横窗到竖窗，拖到极限及缩放后，三箱四角与叶尖都在两栏之间，放大不会反而缩小', () => {
  for (const [w, h] of [[320, 240], [320, 568], [390, 844], [480, 401], [640, 360], [680, 550], [960, 640], [1440, 850]]) {
    const { cam, photo, advance } = stage(w, h)
    photo.go('garden')
    advance()
    function measure() {
      const xs = []
      for (const [i, [angle, radius]] of layout.garden.entries()) {
        for (const u of [-1, 1]) for (const v of [-1, 1]) {
          for (const [x, y, z] of [[.45, [-2.31, -2.19, -2.17][i], .34], [.28, [-1.24, -1.06, -1.02][i], .17]]) {
            const p = new T.Vector3(u * x, y, radius + v * z)
              .applyAxisAngle(new T.Vector3(0, 1, 0), angle * Math.PI / 180).project(cam)
            const py = h * (1 - p.y) / 2
            const inset = Math.min(24, Math.max(10, Math.min(w, h) * .0235))
            const space = h <= 400 ? 86 : inset + (w <= 680 ? 140 : 108)
            assert.ok(Math.abs(p.x) < .94 && py >= (h <= 400 ? 47 : inset + 41) && py <= h - space,
              '越界 ' + [w, h, i, p.x, py])
            xs.push(p.x)
          }
        }
      }
      return (Math.max(...xs) - Math.min(...xs)) / 2
    }
    const normal = measure()
    photo.adjust(0, 0, .8)
    advance(90)
    const near = measure()
    assert.ok(near > normal * 1.07)
    if (h >= 550) assert.ok(normal > .56)
    for (const dx of [1, -1]) for (const dy of [1, -1]) {
      photo.adjust(dx, dy)
      advance(90)
      measure()
    }
  }
})

test('十三件菜地模型进包，屋内预检不依赖它们，运行代码随入口收进包', t => {
  const root = mkdtempSync(join(tmpdir(), 'garden-models-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const ids = ['raised-bed', 'seedling', 'daikon', 'carrot', 'cabbage', 'strawberry', 'tomato', 'corn',
    'pumpkin', 'hoe', 'watering-can', 'harvest-basket', 'scarecrow']
  const garden = MODELS.filter(m => m.garden)
  assert.equal(garden.length, ids.length)
  for (const id of ids) {
    const packaged = 'lighthouse/studio/models/garden-' + id + '.glb'
    assert.ok(garden.some(m => m.packaged === packaged && m.source === 'prototypes/' + packaged))
  }
  assert.ok(!missingModels(root, 'source', { roomOnly: true }).some(s => s.includes('garden-')))
  assert.throws(() => checkModels(root), /garden-raised-bed\.glb/)
  const files = lighthouseFiles().map(f => f.packaged)
  for (const file of ['index', 'view', 'scene', 'terrain', 'crops', 'watering', 'panel']) {
    assert.ok(files.includes('lighthouse/garden/' + file + '.mjs'))
  }
})

test('缺一件也不改变岛岸，其他已载入物件释放一次，后到的请求在关闭后同样回收', async () => {
  for (const closing of [false, true]) {
    const abort = new AbortController(), island = new T.Group()
    let freed = 0, started = 0
    const loader = {
      async parseAsync(id) {
        const scene = new T.Group()
        scene.geometry = { dispose() { freed++ } }
        started++
        if (closing) abort.abort()
        await Promise.resolve()
        // 资源只有可回收的句柄，没有画面。模拟缺贴图或坏文件。
        return { scene, id }
      },
    }
    const job = loadGarden({ assets: key => key === 'garden-raised-bed' ? null : key,
      loader, island, signal: abort.signal })
    await assert.rejects(job, /缺少菜地模型 raised-bed/)
    assert.ok(started > 0)
    assert.equal(freed, started)
    assert.equal(island.children.length, 0)
  }
})
