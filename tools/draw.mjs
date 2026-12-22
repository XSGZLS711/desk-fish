#!/usr/bin/env node
/**
 * draw —— 让啾啾用真正的生图模型画图，而不是自己写代码拼椭圆。
 *
 *   node draw.mjs "<画面描述>" [--out <png>] [--size 1024x1024] [--no-character] [--force] [--dry]
 *   node draw.mjs doctor
 *
 * 三种后端（draw.json 的 provider），都尽量带上她的形象参考图（默认脚本旁边的 draw-ref.png）：
 *   gemini   POST {baseUrl}/models/{model}:generateContent，参考图放 inlineData
 *   seedream 火山方舟 POST {baseUrl}/images/generations，参考图放 image（data URL 数组）
 *   openai   OpenAI 兼容：有参考图先走 POST {baseUrl}/images/edits（multipart，image 字段），
 *            接口不支持就退回 /images/generations 纯文字，并说明参考图没送出；refMode: "none" 不送参考图
 * 配置在 $DESK_FISH_HOME/draw.json（默认 ~/.desk-fish/draw.json），字段见 docs/draw.md。
 * 环境变量 DESK_FISH_IMAGE_BASE_URL / DESK_FISH_IMAGE_API_KEY / DESK_FISH_IMAGE_MODEL 可覆盖；
 * key 也认 GEMINI_API_KEY / ARK_API_KEY（环境变量或 image-api.env 里的同名行）。
 *
 * 图片写到 $DSH_HOME/whale-work/draw/<时间>-<描述片段>.png（默认 ~/.dsh/…），
 * 最后一行 stdout 是图片完整路径，鱼直接拿去 --pic。日志：$DESK_FISH_HOME/draw.log。
 * 一天最多画 dailyLimit 张（按日志里成功的条数算），--force 才越过。
 *
 * 出处：方舟请求体照火山引擎官方 SDK（github.com/volcengine/volcengine-python-sdk，
 * volcenginesdkarkruntime/resources/images/images.py 的 images.generate）；本地参考图转 data URL、
 * 默认模型和 watermark 的处理改写自 zmengle/dsh-plugin-ark-image-gen 的 lib/ark.mjs（MIT）。
 * 「edits 不支持就退回纯文字并说明」的做法学自 wzc520pyfm/gen-ai-pose-image（澜姿），代码是自己写的。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HOME = os.homedir()
const BASE = process.env.DESK_FISH_HOME || path.join(HOME, '.desk-fish')
const DSH_HOME = process.env.DSH_HOME || path.join(HOME, '.dsh')
const CONFIG = path.join(BASE, 'draw.json')
const LOG = path.join(BASE, 'draw.log')
const OUT_DIR = path.join(DSH_HOME, 'whale-work', 'draw')
const TIMEOUT_MS = Number(process.env.DESK_FISH_IMAGE_TIMEOUT_MS) || 180_000
// key 文件：和 tools/gemini-edit.py 共用（一行 GEMINI_API_KEY=...），也认 ARK_API_KEY=...
const ENV_FILE = path.join(BASE, 'image-api.env')
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta'
const GEMINI_MODEL = 'gemini-3.1-flash-image'
// 火山方舟（豆包 Seedream）。4.0 / 4.5 / 5.0 lite 在 2026-11-24 下线，默认用 5.0 flash
const ARK_BASE = 'https://ark.cn-beijing.volces.com/api/v3'
const ARK_MODEL = 'doubao-seedream-5-0-flash-260915'
const ARK_MAX_REFS = 10   // 5.0 pro / flash 最多收 10 张参考图
const PROVIDERS = ['gemini', 'seedream', 'openai']
const REF_MODES = ['edits', 'none']
// /images/edits 回这些状态码，就当这个接口不支持带图编辑，退回纯文字
const EDITS_UNSUPPORTED = new Set([400, 404, 405, 415, 422, 501])
// 她的形象参考图：装到脚本旁边的 draw-ref.png（install.mjs 从 apps/widget/assets/sprites-v2/idle.png 复制）
const DEFAULT_REF = path.join(path.dirname(fileURLToPath(import.meta.url)), 'draw-ref.png')

function isArk(u) { try { return /(^|\.)volces\.com$/i.test(new URL(u).hostname) } catch { return false } }

function keyFromEnvFile(name) {
  if (!fs.existsSync(ENV_FILE)) return ''
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const m = line.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (m && m[1] === name) return m[2].trim().replace(/^["']|["']$/g, '')
  }
  return ''
}

export const DEFAULT_CHARACTER =
  '啾啾：Q 版二次元小女孩，大头小身子，深蓝色长卷发，头顶一根呆毛，戴白色荷叶边发箍。' +
  '她唯一的一对耳朵是头部两侧的灰蓝至深蓝色鳍耳。' +
  '脸颊两侧紧贴鬓发，不画人耳或第二对耳朵。' +
  '黑色女仆裙配白色围裙，围裙上有一只小鲸鱼图案，圆圆的大眼睛，表情可爱。干净的手绘插画风，背景简单，画面里不要出现任何文字、水印、二维码。'

// ---------- 小工具 ----------
function die(msg, code = 1) { console.error('✗ ' + msg); process.exit(code) }
// fetch 之后不能直接 process.exit（Windows 上 libuv 会 Assertion failed … async.c），只设退出码让事件循环自己收尾
function fail(msg, code) { console.error('✗ ' + msg); process.exitCode = code }
function arg(flag, def) { const i = process.argv.indexOf(flag); return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : def }
function has(flag) { return process.argv.includes(flag) }
function positional() {
  const a = process.argv.slice(2), out = []
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith('--')) { if (['--out', '--size'].includes(a[i])) i++; continue }
    out.push(a[i])
  }
  return out
}
function log(kind, data) {
  fs.mkdirSync(BASE, { recursive: true })
  fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), kind, ...data }) + '\n')
}
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
function slug(s) { return String(s).replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'draw' }
function redact(s, secret) { return secret ? String(s).split(secret).join('***') : String(s) }
// fetch 自己的报错只有一句 fetch failed，把底层原因（ECONNREFUSED、ENOTFOUND…）带上；超时说超时
function reason(e) {
  if (e?.name === 'AbortError') return `超时（${Math.ceil(TIMEOUT_MS / 1000)} 秒没回）`
  const code = e?.cause?.code || e?.cause?.errors?.[0]?.code || e?.cause?.message
  return code && !String(e.message).includes(code) ? `${e.message}（${code}）` : String(e?.message ?? e)
}
function todayCount() {
  if (!fs.existsSync(LOG)) return 0
  const day = new Date().toISOString().slice(0, 10)
  let n = 0
  for (const line of fs.readFileSync(LOG, 'utf8').split('\n')) {
    if (!line.trim()) continue
    try { const r = JSON.parse(line); if (r.kind === 'ok' && String(r.at).slice(0, 10) === day) n++ } catch { /* 坏行跳过 */ }
  }
  return n
}

export function loadConfig() {
  let cfg = {}
  if (fs.existsSync(CONFIG)) {
    try { cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8')) } catch (e) { die(`${CONFIG} 不是合法 JSON：${e.message}`, 2) }
  }
  const env = process.env
  const keys = {
    gemini: String(env.GEMINI_API_KEY || '').trim() || keyFromEnvFile('GEMINI_API_KEY'),
    seedream: String(env.ARK_API_KEY || '').trim() || keyFromEnvFile('ARK_API_KEY'),
    openai: '',
  }
  // provider：draw.json 写了就听它的。没写时：写了 baseUrl 就看地址（方舟 volces.com → seedream，别的 → openai）；
  // 没写 baseUrl 就看有哪家的 key（方舟优先，Gemini 其次）
  const explicitBase = String(env.DESK_FISH_IMAGE_BASE_URL || cfg.baseUrl || '')
  let provider = String(cfg.provider || '').trim().toLowerCase()
  if (!provider) {
    provider = explicitBase ? (isArk(explicitBase) ? 'seedream' : 'openai') : keys.seedream ? 'seedream' : keys.gemini ? 'gemini' : 'openai'
  }
  if (!PROVIDERS.includes(provider)) die(`${CONFIG} 的 provider 只能是 ${PROVIDERS.join(' / ')}：${provider}`, 2)
  const refMode = String(cfg.refMode || 'edits').trim().toLowerCase()
  if (!REF_MODES.includes(refMode)) die(`${CONFIG} 的 refMode 只能是 ${REF_MODES.join(' / ')}：${refMode}`, 2)
  const def = {
    gemini: { baseUrl: GEMINI_BASE, model: GEMINI_MODEL },
    seedream: { baseUrl: ARK_BASE, model: ARK_MODEL, size: '2048x2048' },
    openai: { baseUrl: '', model: '' },
  }[provider]
  const refs = refMode === 'none' ? []
    : (Array.isArray(cfg.refs) ? cfg.refs : [DEFAULT_REF]).map(p => path.resolve(String(p))).filter(p => fs.existsSync(p))
  const out = {
    provider,
    refMode,
    baseUrl: (explicitBase || def.baseUrl).replace(/\/+$/, ''),
    apiKey: String(env.DESK_FISH_IMAGE_API_KEY || cfg.apiKey || '').trim() || keys[provider],
    model: String(env.DESK_FISH_IMAGE_MODEL || cfg.model || def.model).trim(),
    size: String(cfg.size || def.size || '1024x1024'),
    aspect: String(cfg.aspect || '1:1'),
    imageSize: String(cfg.imageSize || '1K'),
    watermark: cfg.watermark !== false,
    refs,
    dailyLimit: Number.isFinite(Number(cfg.dailyLimit)) ? Number(cfg.dailyLimit) : 6,
    character: typeof cfg.character === 'string' && cfg.character.trim() ? cfg.character.trim() : DEFAULT_CHARACTER,
  }
  const missing = ['baseUrl', 'apiKey', 'model'].filter(k => !out[k])
  return { cfg: out, missing }
}

/** 这次打到哪个端点、送哪几张参考图；doctor、--dry 和真画共用这一份 */
export function route(cfg) {
  const b = cfg.baseUrl
  if (cfg.provider === 'gemini') return { url: `${b}/models/${cfg.model}:generateContent`, refs: cfg.refs }
  if (cfg.provider === 'seedream') return { url: `${b}/images/generations`, refs: cfg.refs.slice(0, ARK_MAX_REFS) }
  if (cfg.refs.length) return { url: `${b}/images/edits`, refs: cfg.refs, fallback: `${b}/images/generations` }
  return { url: `${b}/images/generations`, refs: [] }
}

function describeRoute(cfg, r) {
  const lines = [`参考图 ${r.refs.length} 张 → POST ${r.url}`]
  if (r.fallback) lines.push(`接口不支持 /images/edits 就退回 POST ${r.fallback}（纯文字，参考图不送）`)
  if (r.refs.length < cfg.refs.length) lines.push(`refs 有 ${cfg.refs.length} 张，方舟只收前 ${ARK_MAX_REFS} 张`)
  return lines
}

export function buildPrompt(desc, character, withCharacter = true, withRef = false) {
  const d = String(desc).trim()
  if (!withCharacter) return d
  if (withRef) {
    const first = withRef > 1 ? '，以第一张为准' : ''
    const ears = character === DEFAULT_CHARACTER ? '鳍耳的位置和比例沿用角色参考图，只保留这一对鳍耳。' : ''
    return `参考图里的角色就是啾啾（${character}）${first}。保持参考图里的发型、头饰、服装、头身比和画风，画一张新的图。${ears}\n画面：${d}`
  }
  return `${character}\n画面：${d}`
}

// ---------- 调接口 ----------
/** body 是 FormData 就发 multipart（fetch 自己带 boundary），否则发 JSON */
async function post(url, body, headers) {
  const form = body instanceof FormData
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: form ? headers : { 'content-type': 'application/json', ...headers },
      body: form ? body : JSON.stringify(body),
      signal: ctl.signal,
    })
    const text = await r.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* 不是 JSON */ }
    return { status: r.status, json, text }
  } finally { clearTimeout(timer) }
}

function httpError(r) {
  const e = r.json?.error
  const msg = (typeof e === 'string' ? e : e?.message) || r.json?.message || r.text.slice(0, 300)
  const code = typeof e?.code === 'string' && e.code && !String(msg).includes(e.code) ? ` ${e.code}` : ''   // 方舟的 ModelNotOpen 之类
  const err = new Error(`HTTP ${r.status}${code}：${msg || '没有返回内容'}`)
  err.status = r.status
  return err
}

function mimeOf(buf, file) {
  const kind = sniff(buf)
  if (kind) return kind === 'jpg' ? 'image/jpeg' : `image/${kind}`
  if (/\.jpe?g$/i.test(file)) return 'image/jpeg'
  if (/\.webp$/i.test(file)) return 'image/webp'
  return 'image/png'
}

/**
 * 真画一张。返回 { buf, sent（实际送出的参考图张数）, url（实际打的端点）, note（给人看的提醒）, editsError }。
 * prompt 跟着「这次到底带没带参考图」走：edits 退回纯文字时换成文字形象前缀。
 */
export async function generate(cfg, desc, { size = cfg.size, withCharacter = true } = {}) {
  const r = route(cfg)
  const prompt = (n) => buildPrompt(desc, cfg.character, withCharacter, n)
  const n = r.refs.length
  if (cfg.provider === 'gemini') return { buf: await generateGemini(cfg, r, prompt(n)), sent: n, url: r.url }
  if (cfg.provider === 'seedream') return { buf: await generateSeedream(cfg, r, prompt(n), size), sent: n, url: r.url }
  let note, editsError
  if (r.fallback) {
    try { return { buf: await generateEdits(cfg, r, prompt(n), size), sent: n, url: r.url } } catch (e) {
      if (!EDITS_UNSUPPORTED.has(e.status)) throw e
      note = `参考图没送出：这个接口不支持 /images/edits（HTTP ${e.status}），这张只按文字画，可能不太像。`
      editsError = e.message
    }
  }
  const url = r.fallback || r.url
  return { buf: await generateOpenAI(cfg, url, prompt(0), size), sent: 0, url, note, editsError }
}

/** Gemini generateContent：参考图 + 文字 → 图（和 tools/gemini-edit.py 同一套请求） */
async function generateGemini(cfg, r, prompt) {
  const parts = r.refs.map(p => {
    const buf = fs.readFileSync(p)
    return { inlineData: { mimeType: mimeOf(buf, p), data: buf.toString('base64') } }
  })
  parts.push({ text: prompt })
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: cfg.aspect, imageSize: cfg.imageSize } },
  }
  const res = await post(r.url, body, { 'x-goog-api-key': cfg.apiKey })
  if (res.status < 200 || res.status >= 300) throw httpError(res)
  let said = ''
  for (const c of res.json?.candidates || []) {
    for (const p of c?.content?.parts || []) {
      if (p.inlineData?.data) return Buffer.from(p.inlineData.data, 'base64')
      if (p.text) said += p.text
    }
  }
  const block = res.json?.promptFeedback?.blockReason || res.json?.candidates?.[0]?.finishReason
  throw new Error(`没拿到图片${block ? `（${block}）` : ''}${said ? `：模型说 ${said.slice(0, 200)}` : ''}`)
}

/**
 * 火山方舟 Seedream：POST /images/generations，参考图是 data:image/<小写格式>;base64,... 的数组。
 * 不发 sequential_image_generation：5.0 pro / flash 连 "disabled" 都会回 400。
 */
async function generateSeedream(cfg, r, prompt, size) {
  const body = { model: cfg.model, prompt, size, stream: false, watermark: cfg.watermark }
  if (r.refs.length) {
    body.image = r.refs.map(p => {
      const buf = fs.readFileSync(p)
      return `data:${mimeOf(buf, p)};base64,${buf.toString('base64')}`
    })
  }
  return imageFrom(await postWithFormat(r.url, body, cfg.apiKey))
}

/** OpenAI 规范的 /images/edits：multipart，一张图用 image 字段，多张用 image[]（和官方 SDK 一样）；不发 response_format */
async function generateEdits(cfg, r, prompt, size) {
  const form = new FormData()
  form.set('model', cfg.model)
  form.set('prompt', prompt)
  form.set('n', '1')
  form.set('size', size)
  const field = r.refs.length > 1 ? 'image[]' : 'image'
  for (const p of r.refs) {
    const buf = fs.readFileSync(p)
    form.append(field, new Blob([buf], { type: mimeOf(buf, p) }), path.basename(p))
  }
  const res = await post(r.url, form, { authorization: `Bearer ${cfg.apiKey}` })
  if (res.status < 200 || res.status >= 300) throw httpError(res)
  return imageFrom(res)
}

/** OpenAI 兼容：POST /images/generations，纯文字 */
async function generateOpenAI(cfg, url, prompt, size) {
  return imageFrom(await postWithFormat(url, { model: cfg.model, prompt, n: 1, size }, cfg.apiKey))
}

// 先带 response_format=b64_json（大多数兼容接口要这个才回 base64）；
// 有的模型（gpt-image-1）不认这个参数会 400，去掉再试一次。
async function postWithFormat(url, body, apiKey) {
  const auth = { authorization: `Bearer ${apiKey}` }
  let r = await post(url, { ...body, response_format: 'b64_json' }, auth)
  if (r.status === 400 && /response_format/i.test(r.text)) r = await post(url, body, auth)
  if (r.status < 200 || r.status >= 300) throw httpError(r)
  return r
}

async function imageFrom(r) {
  const item = r.json?.data?.[0]
  if (!item) throw new Error(`返回里没有 data[0]：${r.text.slice(0, 200)}`)
  if (item.b64_json) return Buffer.from(item.b64_json, 'base64')
  if (item.url) {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    try {
      const img = await fetch(item.url, { signal: ctl.signal })
      if (!img.ok) throw new Error(`下载图片失败 HTTP ${img.status}`)
      return Buffer.from(await img.arrayBuffer())
    } finally { clearTimeout(timer) }
  }
  throw new Error('返回里既没有 b64_json 也没有 url')
}

function sniff(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'png'
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'jpg'
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return null
}

// ---------- 命令 ----------
function doctor() {
  const { cfg, missing } = loadConfig()
  const ok = (b) => (b ? '✓' : '✗')
  const keyFrom = { gemini: 'GEMINI_API_KEY', seedream: 'ARK_API_KEY' }[cfg.provider]
  console.log(`${ok(fs.existsSync(CONFIG))} 配置文件 ${CONFIG}${fs.existsSync(CONFIG) ? '' : '（不存在；也可以用环境变量）'}`)
  console.log(`  provider ${cfg.provider}${keyFrom ? `（key 也认环境变量 ${keyFrom}，或 ${ENV_FILE} 里的 ${keyFrom}=）` : ''}`)
  console.log(`${ok(cfg.baseUrl)} baseUrl ${cfg.baseUrl || '（没填）'}`)
  console.log(`${ok(cfg.apiKey)} apiKey ${cfg.apiKey ? '已填（不显示）' : '（没填）'}`)
  console.log(`${ok(cfg.model)} model ${cfg.model || '（没填）'}`)
  if (cfg.refMode === 'none') console.log('  形象参考图：refMode 是 none，不送参考图，只靠文字描述')
  else console.log(`${ok(cfg.refs.length)} 形象参考图 ${cfg.refs.length ? cfg.refs.join('、') : `没有（默认找 ${DEFAULT_REF}；没有参考图就只靠文字描述）`}`)
  for (const line of describeRoute(cfg, route(cfg))) console.log(`  ${line}`)
  const shape = cfg.provider === 'gemini' ? `aspect ${cfg.aspect} · imageSize ${cfg.imageSize}`
    : `size ${cfg.size}${cfg.provider === 'seedream' ? ` · 水印${cfg.watermark ? '开' : '关'}` : ''}`
  console.log(`  ${shape} · 一天最多 ${cfg.dailyLimit} 张 · 今天已画 ${todayCount()} 张`)
  console.log(`  人设前缀：${cfg.character === DEFAULT_CHARACTER ? '默认' : '自定义'}（${cfg.character.length} 字）`)
  let writable = true
  try { fs.mkdirSync(OUT_DIR, { recursive: true }); fs.accessSync(OUT_DIR, fs.constants.W_OK) } catch { writable = false }
  console.log(`${ok(writable)} 输出目录 ${OUT_DIR}`)
  if (missing.length) { console.log(`✗ 还缺：${missing.join(', ')} —— 填进 ${CONFIG}`); process.exit(1) }
  console.log('✓ 可以画')
}

async function draw() {
  const desc = positional().join(' ').trim()
  if (!desc) die('要画什么？用法：node draw.mjs "<画面描述>" [--out <png>] [--size WxH] [--no-character] [--force] [--dry]', 2)
  if (desc.length > 800) die('描述太长了（超过 800 字），一两句话说清画面就行', 2)
  const { cfg, missing } = loadConfig()
  if (missing.length) die(`没有配置画图服务（缺 ${missing.join(', ')}）。老大还没填 ${CONFIG}，这次不配图。`, 3)
  const size = arg('--size', cfg.size)
  const sizeOk = cfg.provider === 'seedream' ? /^(\d{3,4}x\d{3,4}|[1-4]K)$/ : /^\d{2,4}x\d{2,4}$/
  if (!sizeOk.test(size)) die(`--size 格式不对：${size}（例：${cfg.provider === 'seedream' ? '2048x2048 或 2K' : '1024x1024'}）`, 2)
  const withCharacter = !has('--no-character')
  const out = path.resolve(arg('--out', path.join(OUT_DIR, `${stamp()}-${slug(desc)}.png`)))

  if (has('--dry')) {
    const r = route(cfg)
    const shape = cfg.provider === 'gemini' ? `aspect=${cfg.aspect} imageSize=${cfg.imageSize}` : `size=${size}`
    console.log(`[演练] provider ${cfg.provider}  model=${cfg.model}  ${shape}`)
    for (const line of describeRoute(cfg, r)) console.log(`[演练] ${line}`)
    console.log(`[演练] prompt：\n${buildPrompt(desc, cfg.character, withCharacter, r.refs.length)}`)
    console.log(`[演练] 会写到：${out}`)
    return
  }
  const n = todayCount()
  if (n >= cfg.dailyLimit && !has('--force')) {
    log('limit', { desc, count: n })
    die(`今天已经画了 ${n} 张，到上限了（${cfg.dailyLimit}）。明天再画，或者 --force。`, 4)
  }
  let got
  try { got = await generate(cfg, desc, { size, withCharacter }) } catch (e) {
    const msg = redact(reason(e), cfg.apiKey)
    log('fail', { desc, provider: cfg.provider, error: msg })
    return fail(`画图失败：${msg}`, 5)
  }
  const { buf, sent, url, note } = got
  const kind = sniff(buf)
  if (!kind) { log('fail', { desc, provider: cfg.provider, error: '返回的不是图片' }); return fail('画图失败：返回的不是图片', 5) }
  const file = kind === 'png' ? out : out.replace(/\.png$/i, '.' + kind)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, buf)
  log('ok', { desc, file, provider: cfg.provider, model: cfg.model, endpoint: url, refs: sent, bytes: buf.length,
    ...(note ? { note, editsError: redact(got.editsError, cfg.apiKey) } : {}) })
  if (note) console.log(`⚠ ${note}`)
  console.log(`✓ 画好了（${kind}，${(buf.length / 1024).toFixed(0)} KB，${sent ? `带参考图 ${sent} 张` : '没带参考图'}，今天第 ${n + 1}/${cfg.dailyLimit} 张）`)
  console.log(file)
}

const RUN_AS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (RUN_AS_MAIN) {
  const cmd = process.argv[2]
  if (cmd === 'doctor') doctor()
  else if (!cmd || cmd === '--help' || cmd === '-h') die('用法：node draw.mjs "<画面描述>" [--out <png>] [--size WxH] [--no-character] [--force] [--dry] | doctor', 2)
  else draw().catch(e => fail(e.message, 1))
}
