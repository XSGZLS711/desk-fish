/**
 * mac/dsh-restart.mjs 的测试：本进程里起一个假的桥（只有 /desk-fish/restart），按剧本一步步回 waiting → launched →
 * DSH 关了（503）→ 新的 bootAt，看命令打印什么、退出码对不对。
 * 子进程必须异步 spawn：spawnSync 会卡住本进程的事件循环，假桥就回不了话。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CLI = path.resolve(HERE, '..', 'mac', 'dsh-restart.mjs')
const KEY = 'test-key-123'
const OLD_BOOT = '2026-11-06T04:31:20.000Z'
const NEW_BOOT = '2026-11-06T06:01:30.000Z'

/** 假桥。script 是一串 GET 的回答（用完了重复最后一个）；回答为 'down' 时回 503。 */
async function fakeBridge(t, { post = { status: 202, body: { ok: true, restart: { phase: 'waiting', waitingFor: 'tasks', waitingText: 'DSH 里有任务在跑', bootAt: OLD_BOOT, maxWaitMs: 60_000 } } }, script = [], del } = {}) {
  const seen = []
  let i = 0
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, key: req.headers['x-desk-fish-key'], body })
      const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)) }
      if (req.headers['x-desk-fish-key'] !== KEY) return send(401, { ok: false, error: 'key 不对' })
      if (req.url !== '/desk-fish/restart') return send(404, { ok: false })
      if (req.method === 'POST') return send(post.status, post.body)
      if (req.method === 'DELETE') return send(200, del ?? { ok: true, cancelled: true, restart: { phase: 'idle' } })
      const step = script[Math.min(i, script.length - 1)]
      i += 1
      if (!step || step === 'down') return send(503, { ok: false })
      send(200, { ok: true, ...step })
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  return { url: `http://127.0.0.1:${server.address().port}`, seen }
}

function run(t, url, args = []) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-restart-cli-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  fs.writeFileSync(path.join(home, 'bridge.key'), KEY + '\n')
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      env: { ...process.env, DESK_FISH_HOME: home, DESK_FISH_DSH_URL: url, DESK_FISH_RESTART_POLL_MS: '20', DESK_FISH_RESTART_BOOT_MS: '3000' },
    })
    let out = ''
    child.stdout.on('data', (c) => { out += c })
    child.stderr.on('data', (c) => { out += c })
    child.on('close', (code) => resolve({ code, out }))
  })
}

const waiting = { restart: { phase: 'waiting', waitingFor: 'tasks', waitingText: 'DSH 里有任务在跑', bootAt: OLD_BOOT }, lastLog: [] }
const launched = { restart: { phase: 'launched', launchedAt: new Date().toISOString(), bootAt: OLD_BOOT }, lastLog: [] }
const back = { restart: { phase: 'idle', bootAt: NEW_BOOT }, lastLog: ['2026-11-06 17:01:20 exited cleanly in 6s', '2026-11-06 17:01:22 started DeepSeek Harness, pid 31337'] }

test('dsh-restart：等 → 小脚本起了 → DSH 关了 → 新的 bootAt：退出码 0，打印 restart.log', async (t) => {
  const bridge = await fakeBridge(t, { script: [waiting, waiting, launched, 'down', 'down', back] })
  const r = await run(t, bridge.url)
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /已发起：等 DSH 空下来：DSH 里有任务在跑/)
  assert.match(r.out, /小脚本已起，DSH 正在退出/)
  assert.match(r.out, /DSH 已经关了/)
  assert.match(r.out, /DSH 回来了（停了约 \d+ 秒），桥这次载入于 2026-11-06T06:01:30.000Z/)
  assert.match(r.out, /exited cleanly in 6s/)
  const post = bridge.seen.find((s) => s.method === 'POST')
  assert.deepEqual(JSON.parse(post.body), { force: false })
  assert.ok(bridge.seen.every((s) => s.key === KEY), '每个请求都带 key')
})

test('dsh-restart --force --max-wait 90：请求体带上；桥是旧版本（404）→ 退出码 1 并说明要手动重开这一次', async (t) => {
  const bridge = await fakeBridge(t, { post: { status: 202, body: { ok: true, restart: { phase: 'launched', bootAt: OLD_BOOT, launchedAt: new Date().toISOString() } } }, script: ['down', back] })
  const r = await run(t, bridge.url, ['--force', '--max-wait', '90'])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /（--force，不等）/)
  assert.deepEqual(JSON.parse(bridge.seen.find((s) => s.method === 'POST').body), { force: true, maxWaitMin: 90 })

  const old = await fakeBridge(t, { post: { status: 404, body: { ok: false } }, script: ['down'] })
  const r2 = await run(t, old.url)
  assert.equal(r2.code, 1)
  assert.match(r2.out, /旧版本/)

  // 真 DSH 对没注册的路径 POST 回 405，响应体不是桥的 JSON（2026-11-06 实测）
  const real = await fakeBridge(t, { post: { status: 405, body: 'Method Not Allowed' }, script: ['down'] })
  const r3 = await run(t, real.url)
  assert.equal(r3.code, 1)
  assert.match(r3.out, /旧版本/)
})

test('dsh-restart：放弃（gave-up）→ 退出码 2；已在进行（409）接着等', async (t) => {
  const gave = { restart: { phase: 'gave-up', waitingFor: 'tasks', waitingText: 'DSH 里有任务在跑', bootAt: OLD_BOOT }, lastLog: [] }
  const bridge = await fakeBridge(t, { script: [waiting, gave] })
  const r = await run(t, bridge.url)
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /等太久，放弃了（最后在等：DSH 里有任务在跑）/)

  const busy = await fakeBridge(t, { post: { status: 409, body: { ok: false, error: '已经在重启了', restart: waiting.restart } }, script: ['down', back] })
  const r2 = await run(t, busy.url)
  assert.equal(r2.code, 0, r2.out)
  assert.match(r2.out, /已经有一次重启在进行/)
})

test('dsh-restart --status / --cancel；读不到 key → 退出码 1', async (t) => {
  const bridge = await fakeBridge(t, { script: [back] })
  const s = await run(t, bridge.url, ['--status'])
  assert.equal(s.code, 0, s.out)
  assert.match(s.out, /桥这次载入于 2026-11-06T06:01:30.000Z/)
  assert.match(s.out, /started DeepSeek Harness, pid 31337/)
  const c = await run(t, bridge.url, ['--cancel'])
  assert.equal(c.code, 0)
  assert.match(c.out, /已取消/)
  assert.equal(bridge.seen.some((x) => x.method === 'POST'), false, '--status / --cancel 不发起重启')

  const nokey = await new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, '--status'], { env: { ...process.env, DESK_FISH_HOME: path.join(os.tmpdir(), 'no-such-desk-fish-home'), DESK_FISH_DSH_URL: bridge.url } })
    let out = ''
    child.stderr.on('data', (x) => { out += x })
    child.on('close', (code) => resolve({ code, out }))
  })
  assert.equal(nokey.code, 1)
  assert.match(nokey.out, /bridge\.key/)
})
