/**
 * tools/draw.mjs 的测试。不联网、不花钱：
 * - 每个用例一个临时目录当 DESK_FISH_HOME / DSH_HOME。
 * - 本机起一个假接口（node:http），按用例返回 b64_json、url、或错误；
 *   JSON 请求体解析成 call.body，multipart（/images/edits）解析成 call.form = { fields, files }。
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
// 只有文件头的 JPG（脚本按文件头认格式）
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
const ARK_MODEL = 'doubao-seedream-5-0-flash-260915'

// multipart 用 Node 自带的 Response.formData() 解析（零依赖），整理成 { fields, files } 方便断言
async function parseForm(raw, type) {
  const fd = await new Response(raw, { headers: { 'content-type': type } }).formData()
  const fields = {}, files = []
  for (const [k, v] of fd) {
    if (typeof v === 'string') fields[k] = v
    else files.push({ field: k, name: v.name, type: v.type, bytes: Buffer.from(await v.arrayBuffer()) })
  }
  return { fields, files }
}

function fakeServer(t, handler) {
  const calls = []
  const srv = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => { chunks.push(c) })
    req.on('end', async () => {
      const raw = Buffer.concat(chunks), type = req.headers['content-type'] || ''
      const call = { url: req.url, auth: req.headers.authorization, type, body: null, form: null }
      if (type.startsWith('multipart/form-data')) call.form = await parseForm(raw, type)
      else if (raw.length) call.body = JSON.parse(raw.toString('utf8'))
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
  for (const k of Object.keys(env)) if (k.startsWith('DESK_FISH_IMAGE_') || k === 'ARK_API_KEY' || k === 'GEMINI_API_KEY') delete env[k]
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
  assert.match(calls[0].body.prompt, /唯一的一对耳朵.*鳍耳/)
  assert.doesNotMatch(calls[0].body.prompt, /耳根在眉眼之间|眼睛上沿齐平/)
  assert.match(calls[0].body.prompt, /不画人耳/)
  assert.doesNotMatch(calls[0].body.prompt, /鳍状头饰/)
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
    if (call.body?.response_format) { res.statusCode = 400; res.end(JSON.stringify({ error: { message: "Unknown parameter: 'response_format'" } })); return }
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
  assert.match(parts[1].text, /鳍耳的位置和比例沿用角色参考图，只保留这一对鳍耳/)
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

// ---------- 火山方舟 Seedream ----------
function refFile(sb, name = 'ref.png', bytes = PNG) { const p = path.join(sb.home, name); fs.writeFileSync(p, bytes); return p }

test('seedream：POST /images/generations，Bearer，image 是参考图的 data URL 数组（顺序不变），默认 5.0 flash、2048x2048、带水印', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, null)
  const ref = refFile(sb), face = refFile(sb, 'face.jpg', JPG)
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ provider: 'seedream', baseUrl: base, apiKey: 'ark-test', refs: [ref, face] }))
  const r = await run(sb, ['她在床上打滚'])
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(fs.readFileSync(r.lastLine), PNG)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/v1/images/generations')
  assert.equal(calls[0].auth, 'Bearer ark-test')
  const body = calls[0].body
  assert.equal(body.model, ARK_MODEL)
  assert.equal(body.size, '2048x2048')
  assert.equal(body.watermark, true)
  assert.equal(body.stream, false)
  assert.equal(body.response_format, 'b64_json')
  assert.deepEqual(body.image, [`data:image/png;base64,${PNG.toString('base64')}`, `data:image/jpeg;base64,${JPG.toString('base64')}`])
  assert.ok(!('sequential_image_generation' in body), '5.0 flash 不认组图参数，不能发')
  assert.match(body.prompt, /^参考图里的角色就是啾啾/)
  assert.match(body.prompt, /以第一张为准/)
  assert.match(body.prompt, /画面：她在床上打滚$/)
  assert.match(r.out, /带参考图 2 张/)
  const log = sb.log()
  assert.equal(log[0].kind, 'ok')
  assert.equal(log[0].provider, 'seedream')
  assert.equal(log[0].refs, 2)
  assert.ok(log[0].endpoint.endsWith('/images/generations'))
})

test('seedream：key 认环境变量 ARK_API_KEY；watermark: false、--size 2K 照发；没参考图就用文字前缀', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, { provider: 'seedream', baseUrl: base, watermark: false, refs: [] })
  sb.env.ARK_API_KEY = 'ark-env'
  const r = await run(sb, ['在看海', '--size', '2K'])
  assert.equal(r.code, 0, r.err)
  assert.equal(calls[0].auth, 'Bearer ark-env')
  assert.equal(calls[0].body.size, '2K')
  assert.equal(calls[0].body.watermark, false)
  assert.equal(calls[0].body.image, undefined)
  assert.match(calls[0].body.prompt, /^啾啾：/)
  assert.match(r.out, /没带参考图/)
  assert.equal((await run(sb, ['在看海', '--size', '1024'])).code, 2)
})

test('seedream：接口报错不偷偷退回，退出码 5，带方舟错误码，不回显 key', async (t) => {
  const { base, calls } = await fakeServer(t, (call, res) => {
    res.statusCode = 404
    res.end(JSON.stringify({ error: { code: 'ModelNotOpen', message: 'model not activated for key ark-secret-9', type: 'NotFound' } }))
  })
  const sb = sandbox(t, null)
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ provider: 'seedream', baseUrl: base, apiKey: 'ark-secret-9', refs: [refFile(sb)] }))
  const r = await run(sb, ['在发呆'])
  assert.equal(r.code, 5)
  assert.match(r.err, /HTTP 404 ModelNotOpen：model not activated/)
  assert.ok(!r.err.includes('ark-secret-9'))
  assert.equal(calls.length, 1)
  assert.equal(sb.log()[0].kind, 'fail')
  assert.ok(!fs.readFileSync(path.join(sb.fish, 'draw.log'), 'utf8').includes('ark-secret-9'))
  assert.ok(!fs.existsSync(sb.outDir) || fs.readdirSync(sb.outDir).length === 0)
})

// ---------- OpenAI 兼容 + 参考图：/images/edits ----------
test('openai + 一张参考图：先走 /images/edits，multipart，image 字段是图片文件，带 model/prompt/n/size，不发 response_format', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, null)
  const ref = refFile(sb)
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ baseUrl: base, apiKey: 'sk-e', model: 'gpt-image-1', size: '1024x1536', refs: [ref] }))
  const r = await run(sb, ['在弹琴'])
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(fs.readFileSync(r.lastLine), PNG)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/v1/images/edits')
  assert.equal(calls[0].auth, 'Bearer sk-e')
  assert.match(calls[0].type, /^multipart\/form-data; boundary=/)
  assert.equal(calls[0].body, null)
  const { fields, files } = calls[0].form
  assert.deepEqual(Object.keys(fields).sort(), ['model', 'n', 'prompt', 'size'])
  assert.equal(fields.model, 'gpt-image-1')
  assert.equal(fields.n, '1')
  assert.equal(fields.size, '1024x1536')
  assert.match(fields.prompt, /^参考图里的角色就是啾啾/)
  assert.match(fields.prompt, /画面：在弹琴$/)
  assert.equal(files.length, 1)
  assert.equal(files[0].field, 'image')
  assert.equal(files[0].name, 'ref.png')
  assert.equal(files[0].type, 'image/png')
  assert.deepEqual(files[0].bytes, PNG)
  assert.match(r.out, /带参考图 1 张/)
  assert.doesNotMatch(r.out, /没送出/)
  const log = sb.log()
  assert.equal(log[0].refs, 1)
  assert.ok(log[0].endpoint.endsWith('/images/edits'))
})

test('openai + 多张参考图：按 OpenAI 规范每张都用 image[]，顺序和 refs 一样，类型按文件头', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, null)
  const a = refFile(sb, 'a.png'), b = refFile(sb, 'b.jpg', JPG)
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ baseUrl: base, apiKey: 'k', model: 'm', refs: [a, b] }))
  assert.equal((await run(sb, ['在跑步'])).code, 0)
  const files = calls[0].form.files
  assert.deepEqual(files.map(f => [f.field, f.name, f.type]), [['image[]', 'a.png', 'image/png'], ['image[]', 'b.jpg', 'image/jpeg']])
  assert.deepEqual(files[1].bytes, JPG)
})

test('edits 不支持（404 / 405 / 400）→ 退回 /images/generations 纯文字，输出说清参考图没送出，路径还在最后一行', async (t) => {
  for (const status of [404, 405, 400]) {
    const { base, calls } = await fakeServer(t, (call, res) => {
      if (call.url.endsWith('/images/edits')) { res.statusCode = status; res.end(JSON.stringify({ error: { message: 'Invalid URL (POST /v1/images/edits)' } })); return }
      okB64(call, res)
    })
    const sb = sandbox(t, null)
    fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ baseUrl: base, apiKey: 'k', model: 'm', refs: [refFile(sb)] }))
    const r = await run(sb, ['在吹泡泡'])
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(calls.map(c => c.url), ['/v1/images/edits', '/v1/images/generations'])
    const body = calls[1].body
    assert.equal(body.image, undefined)
    assert.match(body.prompt, /^啾啾：/, '退回纯文字时换成文字形象前缀，不再提参考图')
    assert.doesNotMatch(body.prompt, /参考图/)
    assert.match(r.out, new RegExp(`参考图没送出.*HTTP ${status}`))
    assert.match(r.out, /没带参考图/)
    assert.ok(r.lastLine.startsWith(sb.outDir) && r.lastLine.endsWith('.png'), r.lastLine)
    const log = sb.log()
    assert.equal(log[0].kind, 'ok')
    assert.equal(log[0].refs, 0)
    assert.ok(log[0].endpoint.endsWith('/images/generations'))
    assert.match(log[0].note, /参考图没送出/)
    assert.match(log[0].editsError, /Invalid URL/)
  }
})

test('edits 回 401 / 429 不退回：退出码 5，只打一次', async (t) => {
  for (const status of [401, 429]) {
    const { base, calls } = await fakeServer(t, (call, res) => { res.statusCode = status; res.end(JSON.stringify({ error: { message: 'nope' } })) })
    const sb = sandbox(t, null)
    fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ baseUrl: base, apiKey: 'k', model: 'm', refs: [refFile(sb)] }))
    const r = await run(sb, ['在发呆'])
    assert.equal(r.code, 5)
    assert.match(r.err, new RegExp(`HTTP ${status}`))
    assert.equal(calls.length, 1)
    assert.equal(sb.log()[0].kind, 'fail')
  }
})

test('edits 退回后 generations 也失败 → 退出码 5，日志 fail', async (t) => {
  const { base, calls } = await fakeServer(t, (call, res) => {
    res.statusCode = call.url.endsWith('/images/edits') ? 404 : 500
    res.end(JSON.stringify({ error: { message: call.url.endsWith('/images/edits') ? 'not found' : 'boom' } }))
  })
  const sb = sandbox(t, null)
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ baseUrl: base, apiKey: 'k', model: 'm', refs: [refFile(sb)] }))
  const r = await run(sb, ['在发呆'])
  assert.equal(r.code, 5)
  assert.match(r.err, /HTTP 500：boom/)
  assert.equal(calls.length, 2)
  assert.equal(sb.log()[0].kind, 'fail')
})

test('refMode: "none" → 有参考图也直接走 /images/generations；refMode 写错 → 退出码 2', async (t) => {
  const { base, calls } = await fakeServer(t, okB64)
  const sb = sandbox(t, null)
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ baseUrl: base, apiKey: 'k', model: 'm', refs: [refFile(sb)], refMode: 'none' }))
  const r = await run(sb, ['在看书'])
  assert.equal(r.code, 0, r.err)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/v1/images/generations')
  assert.match(calls[0].body.prompt, /^啾啾：/)
  assert.doesNotMatch(r.out, /没送出/)
  const d = await run(sb, ['doctor'])
  assert.match(d.out, /refMode 是 none/)
  assert.match(d.out, /参考图 0 张 → POST http:\/\/127\.0\.0\.1:\d+\/v1\/images\/generations/)
  const bad = sandbox(t, { baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', refMode: 'always' })
  const rb = await run(bad, ['doctor'])
  assert.equal(rb.code, 2)
  assert.match(rb.err, /refMode 只能是 edits \/ none/)
})

test('一天上限对 edits / seedream 一样：到了就退出码 4、不打接口，--force 放行', async (t) => {
  for (const provider of ['openai', 'seedream']) {
    const { base, calls } = await fakeServer(t, okB64)
    const sb = sandbox(t, null)
    fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ provider, baseUrl: base, apiKey: 'k', model: 'm', refs: [refFile(sb)], dailyLimit: 1 }))
    assert.equal((await run(sb, ['一'])).code, 0)
    const r = await run(sb, ['二'])
    assert.equal(r.code, 4, provider)
    assert.match(r.err, /上限/)
    assert.equal(calls.length, 1)
    assert.equal((await run(sb, ['二', '--force'])).code, 0)
    assert.equal(calls.length, 2)
    assert.deepEqual(sb.log().map(l => l.kind), ['ok', 'limit', 'ok'])
  }
})

// ---------- doctor / --dry：会送几张参考图、打到哪 ----------
test('doctor / --dry：显示每种后端会送几张参考图、打到哪个端点，edits 还写退路；--dry 不联网', async (t) => {
  const cases = [
    [{ baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'k', model: 'm' }, /参考图 1 张 → POST http:\/\/127\.0\.0\.1:1\/v1\/images\/edits/],
    [{ provider: 'seedream', apiKey: 'k' }, /参考图 1 张 → POST https:\/\/ark\.cn-beijing\.volces\.com\/api\/v3\/images\/generations/],
    [{ provider: 'gemini', apiKey: 'k' }, /参考图 1 张 → POST https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.1-flash-image:generateContent/],
  ]
  for (const [cfg, line] of cases) {
    const sb = sandbox(t, null)
    fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ ...cfg, refs: [refFile(sb)] }))
    const d = await run(sb, ['doctor'])
    assert.equal(d.code, 0, d.out)
    assert.match(d.out, line)
    const dry = await run(sb, ['在看雨', '--dry'])
    assert.equal(dry.code, 0, dry.err)
    assert.match(dry.out, new RegExp('\\[演练\\] ' + line.source))
    assert.match(dry.out, /参考图里的角色就是啾啾/)
    assert.equal(sb.log().length, 0)
    if (!cfg.provider) {
      assert.match(d.out, /退回 POST http:\/\/127\.0\.0\.1:1\/v1\/images\/generations（纯文字/)
      assert.match(dry.out, /\[演练\] 接口不支持 \/images\/edits 就退回/)
    }
    if (cfg.provider === 'seedream') {
      assert.match(d.out, new RegExp(`model ${ARK_MODEL}`))
      assert.match(d.out, /size 2048x2048 · 水印开/)
    }
  }
  // 方舟最多收 10 张
  const sb = sandbox(t, null)
  const refs = Array.from({ length: 12 }, (_, i) => refFile(sb, `r${i}.png`))
  fs.writeFileSync(path.join(sb.fish, 'draw.json'), JSON.stringify({ provider: 'seedream', apiKey: 'k', refs }))
  const d = await run(sb, ['doctor'])
  assert.match(d.out, /参考图 10 张 → POST/)
  assert.match(d.out, /refs 有 12 张，方舟只收前 10 张/)
})

test('provider 自动判断：方舟 baseUrl → seedream；只有 ARK_API_KEY（环境变量或 image-api.env）→ seedream + 默认方舟地址；doctor 不漏 key', async (t) => {
  const a = sandbox(t, { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiKey: 'k', model: 'doubao-seedream-4-0-250828' })
  assert.match((await run(a, ['doctor'])).out, /provider seedream/)
  const look = sandbox(t, { baseUrl: 'https://notvolces.com/v1', apiKey: 'k', model: 'm' })
  assert.match((await run(look, ['doctor'])).out, /provider openai/)
  const b = sandbox(t, null)
  b.env.ARK_API_KEY = 'ark-secret-env'
  const rb = await run(b, ['doctor'])
  assert.equal(rb.code, 0, rb.out)
  assert.match(rb.out, /provider seedream/)
  assert.match(rb.out, /baseUrl https:\/\/ark\.cn-beijing\.volces\.com\/api\/v3/)
  assert.ok(!rb.out.includes('ark-secret-env'))
  const c = sandbox(t, null)
  fs.writeFileSync(path.join(c.fish, 'image-api.env'), 'GEMINI_API_KEY=secret-g\r\nARK_API_KEY=ark-secret-file\r\n')
  const rc = await run(c, ['doctor'])
  assert.equal(rc.code, 0, rc.out)
  assert.match(rc.out, /provider seedream/, '两家 key 都有时方舟优先（Gemini 额度用完了）')
  assert.ok(!rc.out.includes('ark-secret-file') && !rc.out.includes('secret-g'))
  const g = sandbox(t, { provider: 'gemini' })
  fs.writeFileSync(path.join(g.fish, 'image-api.env'), 'GEMINI_API_KEY=secret-g\nARK_API_KEY=ark-secret-file\n')
  assert.match((await run(g, ['doctor'])).out, /provider gemini/, 'draw.json 写了 provider 就听它的')
})
