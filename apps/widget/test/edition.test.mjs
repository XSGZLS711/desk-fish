// 打包时私有三维素材缺一个都不给打；灯塔房间的代码带得全不全；没有素材的公开检出跑起来会说清楚。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODELS, missingModels } from '../lib/models.mjs'
import { checkModels, copyModels, lighthouseFiles } from '../scripts/dist.mjs'
import { main, read, renderer } from './harness.mjs'

const repo = fileURLToPath(new URL('../../../', import.meta.url))

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-edition-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const put = ({ source }, data = source) => {
    fs.mkdirSync(path.dirname(path.join(dir, source)), { recursive: true })
    fs.writeFileSync(path.join(dir, source), data)
  }
  return { dir, put }
}

test('素材缺一个都不给打包，并点名缺了哪些', t => {
  const { dir, put } = sandbox(t)
  assert.throws(() => checkModels(dir), /不完整.*jiujiu-h35\.glb.*phone\.glb.*bay\.glb.*oak\.jpg/)
  MODELS.slice(1).forEach(m => put(m))
  assert.throws(() => checkModels(dir), /缺少 docs\/blender\/tripo\/standing\/jiujiu-h35\.glb。/)
  put(MODELS[0])
  checkModels(dir)
  put(MODELS[3], '')
  assert.throws(() => checkModels(dir), /缺少 prototypes\/lighthouse\/studio\/models\/bay\.glb。/, '空文件也算缺')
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

// 顺着每个文件里的相对引用再走一遍。少带一个，装好的应用就打不开房间。
test('灯塔房间进包后，每个模块引用的文件都在包里或在挂件里', () => {
  const files = lighthouseFiles()
  const packaged = new Map(files.map(file => [file.packaged, file.source]))
  assert.equal(packaged.size, files.length)
  assert.ok(packaged.has('lighthouse/main.mjs') && packaged.has('lighthouse/controls.css'))
  const models = new Set(MODELS.map(m => m.packaged))
  const imports = JSON.parse(read('room/index.html').match(/<script type="importmap">(.*?)<\/script>/)[1]).imports
  for (const [target, source] of packaged) {
    assert.doesNotMatch(target, /\.test\.mjs$|\.py$|evidence|verify/, '测试和造型脚本不进包')
    if (!target.endsWith('.mjs')) continue
    const code = fs.readFileSync(path.join(repo, source), 'utf8').replace(/\/\/ 测量区开始[\s\S]*?\/\/ 测量区结束/, '')
    const uses = /(?:^|;)\s*(?:import\s*(?:[\w$*{},\s]+?\s*from\s*)?|export\s*(?:\*[\w\s]*|\{[^}]*\})\s*from\s*|.*\bimport\(\s*)['"]([^'"]+)['"]/gm
    for (const [, name] of code.matchAll(uses)) {
      if (name.startsWith('.')) {
        const file = path.posix.join(path.posix.dirname(target), name)
        assert.ok(packaged.has(file) || models.has(file), `${target} 引用的 ${name} 没有进包`)
        continue
      }
      // 三维库和 @desk/ 开头的骨架代码归挂件，由房间页的导入表指过去。
      const [key, to] = Object.entries(imports).find(([key]) => key === name || (key.endsWith('/') && name.startsWith(key))) ?? []
      assert.ok(key, `${target} 引用了导入表里没有的 ${name}`)
      const file = path.join(repo, 'apps/widget/room', to, name.slice(key.length))
      assert.ok(fs.existsSync(file), `${target} 引用的 ${name} 不在挂件里`)
    }
  }
})

test('没有素材的检出也能跑，菜单说明缺什么，房间页也知道', () => {
  for (const models of [false, true]) {
    const app = main(renderer(), undefined, { models })
    app.run('refreshTray = () => {}; win.isVisible = () => true; Menu = { buildFromTemplate: items => items }')
    assert.equal(app.handlers['fish:room-config']().has3d, models)
    app.handlers['fish:desk-ready']({ sender: app.run('win.webContents') }, false)
    const labels = () => Array.from(app.run('buildMenu()'), item => item.label)
    assert.ok(labels().includes(models ? '三维画面中断了，正在重试' : '没有三维素材，见 docs/ASSETS.md'))
    app.handlers['fish:desk-ready']({ sender: app.run('win.webContents') }, true)
    assert.ok(!labels().some(label => /三维/.test(label)))
  }
})
