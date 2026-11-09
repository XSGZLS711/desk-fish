/**
 * mac/phone-link.mjs 的测试：读临时目录里的 bridge.key，打印带 key 的手机页链接和提醒；--host 换地址；
 * --copy 走 pbcopy（PATH 里放一个假的 pbcopy，把 stdin 写进文件）；没有 key、参数不对的退出码。
 * 子进程异步 spawn。不碰家目录。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CLI = path.resolve(HERE, '..', 'mac', 'phone-link.mjs')
const KEY = 'test-key-123_abc'

function tmpdir(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'phone-link-test-')))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

function run(t, args = [], { key = KEY, env = {} } = {}) {
  const home = tmpdir(t)
  if (key !== null) fs.writeFileSync(path.join(home, 'bridge.key'), key + '\n')
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], { env: { ...process.env, DESK_FISH_HOME: home, ...env } })
    let out = '', err = ''
    child.stdout.on('data', (c) => { out += c })
    child.stderr.on('data', (c) => { err += c })
    child.on('close', (code) => resolve({ code, out, err, home }))
  })
}

test('phone-link：打印默认地址的链接（key 在 # 后面），提醒打到 stderr', async (t) => {
  const r = await run(t)
  assert.equal(r.code, 0, r.err)
  assert.equal(r.out.trim(), `http://100.79.219.19:57544/desk-fish/phone#k=${KEY}`)
  assert.match(r.err, /这个链接里有 key，别发到聊天软件；用 AirDrop \/ 备忘录同步到手机，打开一次后可以删/)
  assert.ok(!r.err.includes(KEY), '提醒里不带 key')
})

test('phone-link --host：IP、MagicDNS 名、带 http:// 和末尾 /、没写端口补 57544；key 里的特殊字符会编码', async (t) => {
  assert.equal((await run(t, ['--host', '100.64.0.7:57544'])).out.trim(), `http://100.64.0.7:57544/desk-fish/phone#k=${KEY}`)
  assert.equal((await run(t, ['--host', 'lushan-laptop'])).out.trim(), `http://lushan-laptop:57544/desk-fish/phone#k=${KEY}`)
  assert.equal((await run(t, ['--host', 'http://lushan-laptop.tail1234.ts.net:8080/'])).out.trim(), `http://lushan-laptop.tail1234.ts.net:8080/desk-fish/phone#k=${KEY}`)
  const odd = await run(t, [], { key: 'a b&c=d' })
  assert.equal(odd.out.trim(), 'http://100.79.219.19:57544/desk-fish/phone#k=a%20b%26c%3Dd')
})

test('phone-link：读不到 key → 退出码 1 并说去哪拿；参数不对 → 2；--help → 0', async (t) => {
  const missing = await run(t, [], { key: null })
  assert.equal(missing.code, 1)
  assert.match(missing.err, /读不到 .*bridge\.key/)
  assert.equal(missing.out, '')
  const empty = await run(t, [], { key: '   ' })
  assert.equal(empty.code, 1, '空 key 也算读不到')
  const bad = await run(t, ['--nope'])
  assert.equal(bad.code, 2)
  assert.match(bad.err, /不认识的参数「--nope」/)
  const noValue = await run(t, ['--host'])
  assert.equal(noValue.code, 2)
  const help = await run(t, ['--help'])
  assert.equal(help.code, 0)
  assert.match(help.out, /用法/)
})

test('phone-link --copy：经 pbcopy 复制（假 pbcopy 把 stdin 写进文件），stdout 不打印链接；pbcopy 不在 → 1 并把链接打出来', { skip: process.platform === 'win32' }, async (t) => {
  const bin = tmpdir(t)
  const dump = path.join(bin, 'clipboard.txt')
  fs.writeFileSync(path.join(bin, 'pbcopy'), `#!/bin/sh\ncat > "${dump}"\n`, { mode: 0o755 })
  const r = await run(t, ['--copy'], { env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` } })
  assert.equal(r.code, 0, r.err)
  assert.equal(fs.readFileSync(dump, 'utf8'), `http://100.79.219.19:57544/desk-fish/phone#k=${KEY}`)
  assert.match(r.out, /已复制到剪贴板/)
  assert.ok(!r.out.includes(KEY), 'stdout 不再打印链接')
  assert.match(r.err, /别发到聊天软件/)

  const none = await run(t, ['--copy'], { env: { PATH: tmpdir(t) } })
  assert.equal(none.code, 1)
  assert.match(none.err, /复制失败/)
  assert.ok(none.err.includes(`#k=${KEY}`), '复制不了就把链接打出来')
})
