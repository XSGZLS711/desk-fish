/**
 * windows/reload-bridge.mjs 的测试：临时目录当 --home，只看补丁文件末尾追加的注释。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SCRIPT = path.resolve(HERE, '..', 'windows', 'reload-bridge.mjs')

function sandbox(t, content) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-reload-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const file = path.join(home, '.dsh', 'profiles', 'desktop', 'cordis.patch.yml')
  if (content !== null) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }
  return { home, file }
}
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
const RELOAD_LINE = /^# desk-fish reload \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

test('追加一行带时间的注释，原内容一字不动', t => {
  const orig = '- id: webserver\n  config:\n    port: 57544\n'
  const sb = sandbox(t, orig)
  const r = run(['--home', sb.home])
  assert.equal(r.status, 0, r.stderr)
  const after = fs.readFileSync(sb.file, 'utf8')
  assert.ok(after.startsWith(orig))
  const added = after.slice(orig.length)
  assert.ok(added.endsWith('\n'))
  assert.match(added.trimEnd(), RELOAD_LINE)
})

test('每次追加的注释都不一样（HMR 比内容，不比修改时间）', async t => {
  const sb = sandbox(t, 'a: 1\n')
  assert.equal(run(['--home', sb.home]).status, 0)
  await new Promise(r => setTimeout(r, 5))
  assert.equal(run(['--home', sb.home]).status, 0)
  const lines = fs.readFileSync(sb.file, 'utf8').trimEnd().split('\n').slice(1)
  assert.equal(lines.length, 2)
  assert.notEqual(lines[0], lines[1])
})

test('保留 CRLF；原文件末尾没有换行时先补一个', t => {
  const sb = sandbox(t, 'a: 1\r\nb: 2')
  assert.equal(run(['--home', sb.home]).status, 0)
  const after = fs.readFileSync(sb.file, 'utf8')
  assert.ok(after.startsWith('a: 1\r\nb: 2\r\n# desk-fish reload '))
  assert.ok(after.endsWith('\r\n'))
  assert.ok(!/[^\r]\n/.test(after))
})

test('--dry-run 不写文件；不认识的参数、找不到补丁文件都报错', t => {
  const sb = sandbox(t, 'a: 1\n')
  const dry = run(['--home', sb.home, '--dry-run'])
  assert.equal(dry.status, 0)
  assert.match(dry.stdout, /\[演练\]/)
  assert.equal(fs.readFileSync(sb.file, 'utf8'), 'a: 1\n')
  const bad = run(['--home', sb.home, '--dry'])
  assert.equal(bad.status, 2)
  assert.match(bad.stderr, /不认识的参数「--dry」/)
  assert.equal(fs.readFileSync(sb.file, 'utf8'), 'a: 1\n')
  const none = sandbox(t, null)
  const missing = run(['--home', none.home])
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /找不到 .*cordis\.patch\.yml/)
  const badProfile = run(['--home', sb.home, '--profile', '../x'])
  assert.equal(badProfile.status, 2)
})
