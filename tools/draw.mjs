#!/usr/bin/env node
/**
 * draw —— 让啾啾用真正的生图模型画图，而不是自己写代码拼椭圆。
 *
 *   node draw.mjs "<画面描述>" [--out <png>] [--size 1024x1024] [--no-character] [--force] [--dry]
 *   node draw.mjs doctor
 *
 * 走 OpenAI 兼容的 POST {baseUrl}/images/generations（OpenAI、火山方舟 Seedream、智谱 CogView、
 * SiliconFlow 等都认这个接口）。配置在 $DESK_FISH_HOME/draw.json（默认 ~/.desk-fish/draw.json）：
 *   { "baseUrl": "https://api.openai.com/v1", "apiKey": "...", "model": "gpt-image-1",
 *     "size": "1024x1024", "dailyLimit": 6, "character": "<她长什么样，自动拼到每条描述前面>" }
 * 环境变量 DESK_FISH_IMAGE_BASE_URL / DESK_FISH_IMAGE_API_KEY / DESK_FISH_IMAGE_MODEL 可覆盖。
 *
 * 图片写到 $DSH_HOME/whale-work/draw/<时间>-<描述片段>.png（默认 ~/.dsh/…），
 * 最后一行 stdout 是图片完整路径，鱼直接拿去 --pic。日志：$DESK_FISH_HOME/draw.log。
 * 一天最多画 dailyLimit 张（按日志里成功的条数算），--force 才越过。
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
// Gemini（Nano Banana）：key 和 tools/gemini-edit.py 共用同一个 image-api.env（一行 GEMINI_API_KEY=...）
const ENV_FILE = path.join(BASE, 'image-api.env')
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta'
const GEMINI_MODEL = 'gemini-3.1-flash-image'
// 她的形象参考图：装到脚本旁边的 draw-ref.png（install.mjs 从 apps/widget/assets/sprites-v2/idle.png 复制）
const DEFAULT_REF = path.join(path.dirname(fileURLToPath(import.meta.url)), 'draw-ref.png')

function geminiKeyFromEnvFile() {
  if (!fs.existsSync(ENV_FILE)) return ''
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const m = line.trim().match(/^GEMINI_API_KEY=(.*)$/)
    if (m) return m[1].trim().replace(/^["']|["']$/g, '')
  }
  return ''
}

export const DEFAULT_CHARACTER =
  '啾啾：Q 版二次元小女孩，大头小身子，深蓝色长卷发，头顶一根呆毛，头两侧各有一片小鱼鳍状头饰，' +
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
  const geminiKey = String(env.GEMINI_API_KEY || '').trim() || geminiKeyFromEnvFile()
  // provider：draw.json 写了就听它的；没写时，有 OpenAI 式的 baseUrl 就当 openai，否则有 Gemini key 就当 gemini
  const explicitBase = String(env.DESK_FISH_IMAGE_BASE_URL || cfg.baseUrl || '')
  let provider = String(cfg.provider || '').trim().toLowerCase()
  if (!provider) provider = explicitBase ? 'openai' : geminiKey ? 'gemini' : 'openai'
  if (!['openai', 'gemini'].includes(provider)) die(`${CONFIG} 的 provider 只能是 openai 或 gemini：${provider}`, 2)
  const gemini = provider === 'gemini'
  const refs = (Array.isArray(cfg.refs) ? cfg.refs : [DEFAULT_REF]).map(p => path.resolve(String(p))).filter(p => fs.existsSync(p))
  const out = {
    provider,
    baseUrl: (explicitBase || (gemini ? GEMINI_BASE : '')).replace(/\/+$/, ''),
    apiKey: String(env.DESK_FISH_IMAGE_API_KEY || cfg.apiKey || '').trim() || (gemini ? geminiKey : ''),
    model: String(env.DESK_FISH_IMAGE_MODEL || cfg.model || (gemini ? GEMINI_MODEL : '')).trim(),
    size: String(cfg.size || '1024x1024'),
    aspect: String(cfg.aspect || '1:1'),
    imageSize: String(cfg.imageSize || '1K'),
    refs,
    dailyLimit: Number.isFinite(Number(cfg.dailyLimit)) ? Number(cfg.dailyLimit) : 6,
    character: typeof cfg.character === 'string' && cfg.character.trim() ? cfg.character.trim() : DEFAULT_CHARACTER,
  }
  const missing = ['baseUrl', 'apiKey', 'model'].filter(k => !out[k])
  return { cfg: out, missing }
}

export function buildPrompt(desc, character, withCharacter = true, withRef = false) {
  const d = String(desc).trim()
  if (!withCharacter) return d
  if (withRef) return `参考图里的角色就是啾啾（${character}）。保持参考图里的发型、头饰、服装、头身比和画风，画一张新的图。\n画面：${d}`
  return `${character}\n画面：${d}`
}

// ---------- 调接口 ----------
async function postJson(url, body, headers) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctl.signal,
    })
    const text = await r.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* 不是 JSON */ }
    return { status: r.status, json, text }
  } finally { clearTimeout(timer) }
}

function httpError(r) {
  const msg = r.json?.error?.message || r.json?.message || r.text.slice(0, 300)
  return new Error(`HTTP ${r.status}：${msg || '没有返回内容'}`)
}

export async function generate(cfg, prompt, size) {
  return cfg.provider === 'gemini' ? generateGemini(cfg, prompt) : generateOpenAI(cfg, prompt, size)
}

/** Gemini generateContent：参考图 + 文字 → 图（和 tools/gemini-edit.py 同一套请求） */
async function generateGemini(cfg, prompt) {
  const url = `${cfg.baseUrl}/models/${cfg.model}:generateContent`
  const parts = cfg.refs.map(p => ({
    inlineData: { mimeType: /\.jpe?g$/i.test(p) ? 'image/jpeg' : 'image/png', data: fs.readFileSync(p).toString('base64') },
  }))
  parts.push({ text: prompt })
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: cfg.aspect, imageSize: cfg.imageSize } },
  }
  const r = await postJson(url, body, { 'x-goog-api-key': cfg.apiKey })
  if (r.status < 200 || r.status >= 300) throw httpError(r)
  let said = ''
  for (const c of r.json?.candidates || []) {
    for (const p of c?.content?.parts || []) {
      if (p.inlineData?.data) return Buffer.from(p.inlineData.data, 'base64')
      if (p.text) said += p.text
    }
  }
  const block = r.json?.promptFeedback?.blockReason || r.json?.candidates?.[0]?.finishReason
  throw new Error(`没拿到图片${block ? `（${block}）` : ''}${said ? `：模型说 ${said.slice(0, 200)}` : ''}`)
}

/** OpenAI 兼容：POST /images/generations */
async function generateOpenAI(cfg, prompt, size) {
  const url = `${cfg.baseUrl}/images/generations`
  const auth = { authorization: `Bearer ${cfg.apiKey}` }
  const base = { model: cfg.model, prompt, n: 1, size }
  // 先带 response_format=b64_json（大多数兼容接口要这个才回 base64）；
  // 有的模型（gpt-image-1）不认这个参数会 400，去掉再试一次。
  let r = await postJson(url, { ...base, response_format: 'b64_json' }, auth)
  if (r.status === 400 && /response_format/i.test(r.text)) r = await postJson(url, base, auth)
  if (r.status < 200 || r.status >= 300) throw httpError(r)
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
  console.log(`${ok(fs.existsSync(CONFIG))} 配置文件 ${CONFIG}${fs.existsSync(CONFIG) ? '' : '（不存在；也可以用环境变量）'}`)
  console.log(`  provider ${cfg.provider}${cfg.provider === 'gemini' ? `（key 也认 ${ENV_FILE} 里的 GEMINI_API_KEY）` : ''}`)
  console.log(`${ok(cfg.baseUrl)} baseUrl ${cfg.baseUrl || '（没填）'}`)
  console.log(`${ok(cfg.apiKey)} apiKey ${cfg.apiKey ? '已填（不显示）' : '（没填）'}`)
  console.log(`${ok(cfg.model)} model ${cfg.model || '（没填）'}`)
  if (cfg.provider === 'gemini') console.log(`${ok(cfg.refs.length)} 形象参考图 ${cfg.refs.length ? cfg.refs.join('、') : `没有（默认找 ${DEFAULT_REF}；没有参考图就只靠文字描述）`}`)
  console.log(`  ${cfg.provider === 'gemini' ? `aspect ${cfg.aspect} · imageSize ${cfg.imageSize}` : `size ${cfg.size}`} · 一天最多 ${cfg.dailyLimit} 张 · 今天已画 ${todayCount()} 张`)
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
  if (!/^\d{2,4}x\d{2,4}$/.test(size)) die(`--size 格式不对：${size}（例：1024x1024）`, 2)
  const gemini = cfg.provider === 'gemini'
  const prompt = buildPrompt(desc, cfg.character, !has('--no-character'), gemini && cfg.refs.length > 0)
  const out = path.resolve(arg('--out', path.join(OUT_DIR, `${stamp()}-${slug(desc)}.png`)))

  if (has('--dry')) {
    console.log(gemini
      ? `[演练] POST ${cfg.baseUrl}/models/${cfg.model}:generateContent  aspect=${cfg.aspect} imageSize=${cfg.imageSize} 参考图 ${cfg.refs.length} 张`
      : `[演练] POST ${cfg.baseUrl}/images/generations  model=${cfg.model} size=${size}`)
    console.log(`[演练] prompt：\n${prompt}`)
    console.log(`[演练] 会写到：${out}`)
    return
  }
  const n = todayCount()
  if (n >= cfg.dailyLimit && !has('--force')) {
    log('limit', { desc, count: n })
    die(`今天已经画了 ${n} 张，到上限了（${cfg.dailyLimit}）。明天再画，或者 --force。`, 4)
  }
  let buf
  try { buf = await generate(cfg, prompt, size) } catch (e) {
    log('fail', { desc, error: e.message })
    return fail(`画图失败：${e.message}`, 5)
  }
  const kind = sniff(buf)
  if (!kind) { log('fail', { desc, error: '返回的不是图片' }); return fail('画图失败：返回的不是图片', 5) }
  const file = kind === 'png' ? out : out.replace(/\.png$/i, '.' + kind)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, buf)
  log('ok', { desc, file, model: cfg.model, bytes: buf.length })
  console.log(`✓ 画好了（${kind}，${(buf.length / 1024).toFixed(0)} KB，今天第 ${n + 1}/${cfg.dailyLimit} 张）`)
  console.log(file)
}

const RUN_AS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (RUN_AS_MAIN) {
  const cmd = process.argv[2]
  if (cmd === 'doctor') doctor()
  else if (!cmd || cmd === '--help' || cmd === '-h') die('用法：node draw.mjs "<画面描述>" [--out <png>] [--size WxH] [--no-character] [--force] [--dry] | doctor', 2)
  else draw().catch(e => fail(e.message, 1))
}
