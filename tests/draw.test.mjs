/**
 * tools/draw.mjs 的测试。不联网、不花钱：
 * - 每个用例一个临时目录当 DESK_FISH_HOME / DSH_HOME。
 * - 本机起一个假的 OpenAI 兼容接口（node:http），按用例返回 b64_json、url、或错误。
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
const DRAW = path.resolve(HERE, '..', 'tools', 'draw.mjs')
// 1×1 的 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

function fakeServer(t, handler) {
  const calls = []
  const srv = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      const call = { url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null }
      calls.push(call)
      handler(call, res)
    })
  })
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      t.after(() => srv.close())
      resolve({ base: `http://127.0.0.1:${srv.address().port}/v1`, calls })
    })
  })
}
const okB64 = (call, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }] })) }

function sandbox(t, cfg) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-draw-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const fish = path.join(home, '.desk-fish'), dsh = path.join(home, '.dsh')
  fs.mkdirSync(fish, { recursive: true })
  if (cfg) fs.writeFileSync(path.join(fish, 'draw.json'), JSON.stringify(cfg))
  const env = { ...process.env, DESK_FISH_HOME: fish, DSH_HOME: dsh }
  for (const k of Object.keys(env)) if (k.startsWith('DESK_FISH_IMAGE_')) delete env[k]
  return {
    home, fish, dsh, env,
    outDir: path.join(dsh, 'whale-work', 'draw'),
    log: () => fs.existsSync(path.join(fish, 'draw.log')) ? fs.readFileSync(path.join(fish, 'draw.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [],
  }
}
// 假接口跑在本进程里，所以子进程必须异步等（spawnSync 会把事件循环卡住，假接口答不了话 → 死锁）
function run(sb, args) {
  return new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [DRAW, ...args], { env: sb.env })
    let out = '', err = ''
    c.stdout.on('data', (d) => { out += d })
    c.stderr.on('data', (d) => { err += d })
    c.on('error', reject)
    c.on('close', (code) => resolve({ code, out, err, lastLine: out.trim().split('\n').pop() }))
  })
}

test('没配置 → 退出码 3，提示没有画图服务，不写文件', async (t) => {
  const sb = sandbox(t, null)
  const r = await run(sb, ['她在床上看书'])
  assert.equal(r.code, 3)
  assert.match(r.err, /没有配置画图服务/)
  assert.ok(!fs.existsSync(sb.outDir))
})

test('没有描述 → 退出码 2，打印用法', async (t) => {
  const sb = sandbox(t, { baseUrl: 'http://127.0.0.1:1', apiKey: 'k', model: 'm' })
  assert.equal((await run(sb, [])).code, 2)
  assert.match((await run(sb, ['--dry'])).err, /要画什么/)
})

test('b64_json：写 png 到 whale-work/draw，最后一行是路径，日志记 ok，带 Bearer 和人设前缀', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, { baseUrl: base, apiKey: 'sk-test', model: 'm1', size: '512x512' })
  const r = await run(sb, ['她趴在书桌上睡着了'])
  assert.equal(r.code, 0, r.err)
  assert.ok(r.lastLine.startsWith(sb.outDir), r.lastLine)
  assert.ok(r.lastLine.endsWith('.png'))
  assert.deepEqual(fs.readFileSync(r.lastLine), PNG)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/v1/images/generations')
  assert.equal(calls[0].auth, 'Bearer sk-test')
  assert.equal(calls[0].body.model, 'm1')
  assert.equal(calls[0].body.size, '512x512')
  assert.equal(calls[0].body.response_format, 'b64_json')
  assert.match(calls[0].body.prompt, /^啾啾：/)
  assert.match(calls[0].body.prompt, /画面：她趴在书桌上睡着了$/)
  const log = sb.log()
  assert.equal(log.length, 1)
  assert.equal(log[0].kind, 'ok')
  assert.equal(log[0].file, r.lastLine)
})

test('--no-character 不加前缀；自定义 character 生效', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, { baseUrl: base, apiKey: 'k', model: 'm', character: '一只方脸鲸鱼' })
  assert.equal((await run(sb, ['在游泳', '--no-character'])).code, 0)
  assert.equal(calls[0].body.prompt, '在游泳')
  assert.equal((await run(sb, ['在游泳'])).code, 0)
  assert.equal(calls[1].body.prompt, '一只方脸鲸鱼\n画面：在游泳')
})

test('接口不认 response_format（400）→ 去掉再试一次', async (t) => {
  const { base, calls } = await fakeServer(t, (call, res) => {
    if (call.body.response_format) { res.statusCode = 400; res.end(JSON.stringify({ error: { message: "Unknown parameter: 'response_format'" } })); return }
    okB64(call, res)
  })
  const sb = sandbox(t, { baseUrl: base, apiKey: 'k', model: 'gpt-image-1' })
  const r = await run(sb, ['在跳舞'])
  assert.equal(r.code, 0, r.err)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].body.response_format, undefined)
})

test('返回 url → 下载下来；jpg 按内容改后缀', async (t) => {
  let base
  const srv = await fakeServer(t, (call, res) => {
    if (call.url === '/v1/images/generations') { res.end(JSON.stringify({ data: [{ url: `${base}/img.jpg` }] })); return }
    res.setHeader('content-type', 'image/jpeg'); res.end(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0]))
  })
  base = srv.base
  const sb = sandbox(t, { baseUrl: base, apiKey: 'k', model: 'm' })
  const r = await run(sb, ['在吃饭'])
  assert.equal(r.code, 0, r.err)
  assert.ok(r.lastLine.endsWith('.jpg'), r.lastLine)
  assert.ok(fs.existsSync(r.lastLine))
})

test('接口报错 → 退出码 5，带状态码和消息，日志记 fail，不写文件', async (t) => {
  const { base } = await fakeServer(t, (call, res) => { res.statusCode = 429; res.end(JSON.stringify({ error: { message: 'rate limited' } })) })
  const sb = sandbox(t, { baseUrl: base, apiKey: 'k', model: 'm' })
  const r = await run(sb, ['在发呆'])
  assert.equal(r.code, 5)
  assert.match(r.err, /HTTP 429/)
  assert.match(r.err, /rate limited/)
  assert.equal(sb.log()[0].kind, 'fail')
  assert.ok(!fs.existsSync(sb.outDir) || fs.readdirSync(sb.outDir).length === 0)
})

test('一天上限：到了 dailyLimit 就拒绝（退出码 4），--force 放行', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, { baseUrl: base, apiKey: 'k', model: 'm', dailyLimit: 2 })
  assert.equal((await run(sb, ['一'])).code, 0)
  assert.equal((await run(sb, ['二'])).code, 0)
  const r = await run(sb, ['三'])
  assert.equal(r.code, 4)
  assert.match(r.err, /上限/)
  assert.equal(calls.length, 2)
  assert.equal((await run(sb, ['三', '--force'])).code, 0)
  assert.equal(calls.length, 3)
})

test('--dry 不联网、不写文件，打印 prompt 和目标路径', async (t) => {
  const sb = sandbox(t, { baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'k', model: 'm' })
  const r = await run(sb, ['在看雨', '--dry'])
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /演练/)
  assert.match(r.out, /画面：在看雨/)
  assert.ok(!fs.existsSync(sb.outDir))
  assert.equal(sb.log().length, 0)
})

test('环境变量覆盖配置文件；--out 指定输出', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, { baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'wrong', model: 'wrong' })
  Object.assign(sb.env, { DESK_FISH_IMAGE_BASE_URL: base + '/', DESK_FISH_IMAGE_API_KEY: 'env-key', DESK_FISH_IMAGE_MODEL: 'env-model' })
  const out = path.join(sb.home, 'pic.png')
  const r = await run(sb, ['在喝茶', '--out', out])
  assert.equal(r.code, 0, r.err)
  assert.equal(r.lastLine, out)
  assert.equal(calls[0].auth, 'Bearer env-key')
  assert.equal(calls[0].body.model, 'env-model')
})

test('doctor：没填就退出码 1 并列出缺项，不打印 key；填全了退出码 0', async (t) => {
  const a = sandbox(t, null)
  const ra = await run(a, ['doctor'])
  assert.equal(ra.code, 1)
  assert.match(ra.out, /还缺：baseUrl, apiKey, model/)
  const b = sandbox(t, { baseUrl: 'http://x/v1', apiKey: 'sk-secret-123', model: 'm' })
  const rb = await run(b, ['doctor'])
  assert.equal(rb.code, 0, rb.out)
  assert.match(rb.out, /可以画/)
  assert.ok(!rb.out.includes('sk-secret-123'))
})

// ---------- Gemini（Nano Banana） ----------
function geminiOk(call, res) {
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '画好了' }, { inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }] } }] }))
}

test('gemini：key 从 image-api.env 读，带参考图 inlineData 和文字，x-goog-api-key，写 png', async (t) => {
  const { base, calls } = await fakeServer(t, geminiOk)
  const sb = sandbox(t, null)
  fs.writeFileSync(path.join(sb.fish, 'image-api.env'), '# key\nGEMINI_API_KEY="g-key-1"\n')
  const ref = path.join(sb.home, 'ref.png'); fs.writeFileSync(ref, PNG)
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ provider: 'gemini', baseUrl: base, refs: [ref], aspect: '4:3', imageSize: '2K' }))
  const r = await run(sb, ['她在床上打滚'])
  assert.equal(r.code, 0, r.err)
  assert.ok(r.lastLine.endsWith('.png'))
  assert.deepEqual(fs.readFileSync(r.lastLine), PNG)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/v1/models/gemini-3.1-flash-image:generateContent')
  assert.equal(calls[0].auth, undefined)
  const body = calls[0].body
  assert.equal(body.generationConfig.imageConfig.aspectRatio, '4:3')
  assert.equal(body.generationConfig.imageConfig.imageSize, '2K')
  assert.deepEqual(body.generationConfig.responseModalities, ['IMAGE'])
  const parts = body.contents[0].parts
  assert.equal(parts.length, 2)
  assert.equal(parts[0].inlineData.mimeType, 'image/png')
  assert.equal(parts[0].inlineData.data, PNG.toString('base64'))
  assert.match(parts[1].text, /^参考图里的角色就是啾啾/)
  assert.match(parts[1].text, /画面：她在床上打滚$/)
  assert.equal(sb.log()[0].kind, 'ok')
})

test('gemini：请求头带 x-goog-api-key；没有参考图就用纯文字前缀', async (t) => {
  const seen = []
  const srv = http.createServer((req, res) => { seen.push(req.headers['x-goog-api-key']); let b = ''; req.on('data', c => { b += c }); req.on('end', () => { seen.push(JSON.parse(b).contents[0].parts); geminiOk(null, res) }) })
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); t.after(() => srv.close())
  const sb = sandbox(t, { provider: 'gemini', apiKey: 'g-key-2', baseUrl: `http://127.0.0.1:${srv.address().port}`, refs: [] })
  const r = await run(sb, ['在数星星'])
  assert.equal(r.code, 0, r.err)
  assert.equal(seen[0], 'g-key-2')
  assert.equal(seen[1].length, 1)
  assert.match(seen[1][0].text, /^啾啾：/)
})

test('gemini：没拿到图片（被拦 / 只回文字）→ 退出码 5，带原因', async (t) => {
  const { base } = await fakeServer(t, (call, res) => { res.end(JSON.stringify({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: '不能画' }] } }] })) })
  const sb = sandbox(t, { provider: 'gemini', apiKey: 'k', baseUrl: base, refs: [] })
  const r = await run(sb, ['在发呆'])
  assert.equal(r.code, 5)
  assert.match(r.err, /没拿到图片（SAFETY）/)
  assert.match(r.err, /不能画/)
})

test('provider 自动判断：只有 image-api.env → gemini；有 baseUrl 没 provider → openai；doctor 不漏 key', async (t) => {
  const a = sandbox(t, null)
  fs.writeFileSync(path.join(a.fish, 'image-api.env'), 'GEMINI_API_KEY=secret-g\n')
  const ra = await run(a, ['doctor'])
  assert.equal(ra.code, 0, ra.out)
  assert.match(ra.out, /provider gemini/)
  assert.match(ra.out, /generativelanguage\.googleapis\.com/)
  assert.match(ra.out, /model gemini-3\.1-flash-image/)
  assert.ok(!ra.out.includes('secret-g'))
  const b = sandbox(t, { baseUrl: 'http://x/v1', apiKey: 'k', model: 'm' })
  fs.writeFileSync(path.join(b.fish, 'image-api.env'), 'GEMINI_API_KEY=secret-g\n')
  const rb = await run(b, ['doctor'])
  assert.match(rb.out, /provider openai/)
  const c = sandbox(t, { provider: 'nope' })
  assert.equal((await run(c, ['doctor'])).code, 2)
})
