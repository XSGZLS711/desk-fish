/**
 * 挂件的 launchd 配置：登录自启的她和平常打开的应用一样快。
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const folder = new URL('../mac/launchd/', import.meta.url)
const plists = readdirSync(folder).filter(name => /\.widget(\.app)?\.plist$/.test(name))

test('开机自启的挂件不当后台任务跑，否则系统压低它的优先级，动作一卡一卡的', () => {
  assert.equal(plists.length, 2)
  for (const name of plists) {
    const xml = readFileSync(new URL(name, folder), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
    assert.match(xml, /<key>ProcessType<\/key>\s*<string>Interactive<\/string>/, name)
  }
})
