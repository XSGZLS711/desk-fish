/**
 * tools/docs-check.mjs：入口文档的行数和本地链接。
 * 用内存里的假仓库，不读真文件、不跑 git。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { checkDoc } from '../tools/docs-check.mjs'

const repo = docs => ({ files: new Set(Object.keys(docs)), read: name => docs[name] })

test('刚好 150 行能过，151 行报出来', () => {
  assert.deepEqual(checkDoc('STATUS.md', repo({ 'STATUS.md': '行\n'.repeat(150) })), [])
  assert.match(checkDoc('STATUS.md', repo({ 'STATUS.md': '行\n'.repeat(151) }))[0], /151 行/)
})

test('文件、文件夹、中文标题、重名标题都认得', () => {
  const text = '[a](docs/a.md) [b](docs/) [c](docs/a.md#3-为什么要转发) [d](docs/a.md#同名-1) [e](#本页) [f](https://example.com/x)\n## 本页\n'
  assert.deepEqual(checkDoc('AGENTS.md', repo({ 'AGENTS.md': text, 'docs/a.md': '## 3. 为什么要转发\n## 同名\n## 同名\n' })), [])
})

test('文件没了、标题改了都要报', () => {
  const problems = checkDoc('AGENTS.md', repo({ 'AGENTS.md': '[a](docs/没了.md) [b](docs/a.md#旧标题)', 'docs/a.md': '# 新标题\n' }))
  assert.equal(problems.length, 2)
  assert.match(problems[0], /找不到文件/)
  assert.match(problems[1], /找不到这个标题/)
})

test('代码块和行内代码里的写法不当链接，代码块里的 # 不当标题', () => {
  assert.deepEqual(checkDoc('AGENTS.md', repo({ 'AGENTS.md': '`[a](没有.md)`\n```sh\n[b](没有.md)\n```\n' })), [])
  assert.equal(checkDoc('AGENTS.md', repo({ 'AGENTS.md': '[a](#注释)\n```sh\n# 注释\n```\n' })).length, 1)
})

test('入口文件不见了要报', () => {
  assert.match(checkDoc('STATUS.md', repo({}))[0], /不在 Git 里/)
})
