/**
 * tools/backup.mjs 的测试。不碰真家目录：每个用例一个临时 home，里面造 .bili-ai / .dsh / .desk-fish 三处目录和假文件
 * （含中文文件名、含各种秘密、含不该带的目录），用 spawnSync 跑 node tools/backup.mjs，环境变量指到临时目录。
 * 不联网；send 用 tests/fixtures/fake-tailscale.mjs 顶替 tailscale；系统有 unzip 就顺便用它核对包能不能被别人读。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  shouldExclude, redactJson, redactJsonText, findSecret, crc32, writeZip, readZip, plan, checkZip, safeParts, fmtBytes, prune,
  rawUnits, sessionIds, scanRaw, unitParts,
  MANIFEST, README, KEEP_DEFAULT,
} from '../tools/backup.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TOOL = path.resolve(HERE, '..', 'tools', 'backup.mjs')
const FAKE_TS = path.join(HERE, 'fixtures', 'fake-tailscale.mjs')
const CHAT = fs.readFileSync(path.join(HERE, 'fixtures', 'chat-notebook.md'), 'utf8')
const WIN = process.platform === 'win32'
const UNZIP_V = spawnSync('unzip', ['-v'], { encoding: 'utf8' })
const HAS_UNZIP = UNZIP_V.status === 0
// macOS 自带的 unzip 没编 UNICODE_SUPPORT，-l 会把非 ASCII 名字打成 ?；那种机器上中文名只靠自己的读取器核对
const UNZIP_UNICODE = HAS_UNZIP && /UNICODE_SUPPORT/.test(UNZIP_V.stdout)

/** 每一个都不许出现在包里、也不许出现在任何输出里 */
const SECRETS = {
  sessdata: 'SECRET-SESSDATA-VALUE-abcdef1234567890',
  jct: '0123456789abcdef0123456789abcdef',
  refresh: 'REFRESH-TOKEN-VALUE-0077',
  cookie: 'COOKIE-VALUE-xyz-0001',
  buvid: 'BUVID-VALUE-0002',
  bridge: 'BRIDGE-KEY-VALUE-0003',
  claude: 'sk-ant-oat01-FAKEFAKEFAKEFAKEFAKEFAKEFAKE',
  ark: 'ARK-KEY-VALUE-0004',
  draw: 'DRAW-KEY-VALUE-0005',
  weather: 'WEATHER-KEY-VALUE-0006',
  weburl: 'WEBURL-TOKEN-VALUE-0007',
  note: 'sk-abcdefghijklmnopqrstuvwxyz0123456789',
}
const PERSONA = '# 啾啾\n我是啾啾，老大养的鱼。\n'
// 照 bili-whale 设置页写出来的样子：2 空格缩进、凭据和口味、作息混在一份里
const CONFIG = `{
  "persona": { "name": "啾啾", "ownerTitle": "老大" },
  "auth": { "cookie": "${SECRETS.cookie}", "SESSDATA": "${SECRETS.sessdata}", "bili_jct": "${SECRETS.jct}", "buvid3": "${SECRETS.buvid}" },
  "preferences": { "like": ["AI 工具与插件", "猫咪"], "dislike": ["带货"] },
  "night": { "windows": [{ "start": "08:00", "end": "12:00", "wakes": 1 }], "skipChance": 0.3 },
  "owner": { "mid": "12345" }
}
`
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0x0d]), crypto.randomBytes(300)])

/** 打包后应该在包里的（不含 manifest.json、说明.txt） */
const EXPECTED = [
  'bili-ai/persona.md', 'bili-ai/quota.json', 'bili-ai/dynamic-log.json', 'bili-ai/dm-await-state.json', 'bili-ai/device.json',
  'bili-ai/notebooks/聊天原文.md', 'bili-ai/notebooks/聊天原文-归档/2026-10.md', 'bili-ai/notebooks/老大.md', 'bili-ai/notebooks/一定要记住.md', 'bili-ai/notebooks/图.png',
  'dsh/whale-diary.md', 'dsh/whale-diary-private.md', 'dsh/whale-log.jsonl', 'dsh/whale-night.json', 'dsh/whale-session.json', 'dsh/bili-whale.config.json',
  'dsh/whale-work/2026-11/BV1-debrief.txt', 'dsh/whale-work/notes.md', 'dsh/shots/subs/BV1-debrief.txt',
  'desk-fish/growth.json', 'desk-fish/growth-seen.json', 'desk-fish/plans/20261105-a1.json', 'desk-fish/draw.log', 'desk-fish/taste-log.jsonl',
  'desk-fish/taste-backups/bili-whale.config-20261107-120000-000.json', 'desk-fish/recall.log', 'desk-fish/weather.json',
]
const REDACTED_PATHS = ['dsh/bili-whale.config.json', 'desk-fish/taste-backups/bili-whale.config-20261107-120000-000.json', 'desk-fish/weather.json']
/** zip 里的路径 → 沙箱里的原文件 */
const srcOf = (sb, zp) => {
  const [top, ...rest] = zp.split('/')
  return path.join({ 'bili-ai': sb.B, dsh: sb.D, 'desk-fish': sb.F }[top], ...rest)
}

function sandbox(t, { bili = true, dsh = true, fish = true } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-backup-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const B = path.join(home, '.bili-ai'), D = path.join(home, '.dsh'), F = path.join(home, '.desk-fish')
  const put = (p, body) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body) }
  if (bili) {
    put(path.join(B, 'persona.md'), PERSONA)
    put(path.join(B, 'notebooks', '聊天原文.md'), CHAT)
    put(path.join(B, 'notebooks', '聊天原文-归档', '2026-10.md'), '# 聊天原文 · 2026-10\n\n### 2026-10-12 20:00 · 私信\n老大原话：今天看了什么\n人家原话：看了一条教程。\n')
    put(path.join(B, 'notebooks', '老大.md'), '# 老大\n- 喜欢 DSH。\n')
    put(path.join(B, 'notebooks', '一定要记住.md'), '# 一定要记住\n- 方案号 20261104-ab12：老大说装。\n')
    put(path.join(B, 'notebooks', '图.png'), PNG)
    put(path.join(B, 'notebooks', '随手记.md'), `老大顺手贴了个 key 让我记着：${SECRETS.note}\n`)
    put(path.join(B, 'quota.json'), '{"day":"2026-11-09","used":3,"left":9}\n')
    put(path.join(B, 'dynamic-log.json'), '[{"at":"2026-11-08","text":"发了条动态"}]\n')
    put(path.join(B, 'dm-await-state.json'), '{"lastIncoming":1762600000}\n')
    put(path.join(B, 'device.json'), '{"id":"dev-1"}\n')
    put(path.join(B, 'credentials.json'), `{"SESSDATA":"${SECRETS.sessdata}","bili_jct":"${SECRETS.jct}","refresh_token":"${SECRETS.refresh}"}\n`)
  }
  if (dsh) {
    put(path.join(D, 'whale-diary.md'), '# 啾啾的日记\n\n## 2026-11-06（周五）· 给老大的信\n09:44 醒来。\n')
    put(path.join(D, 'whale-diary-private.md'), '# 私密日记\n\n## 2026-11-06\n今天老大没回。\n')
    put(path.join(D, 'whale-log.jsonl'), '{"at":"2026-11-08T10:00:00Z","kind":"night","note":"看了一条"}\n')
    put(path.join(D, 'whale-night.json'), '{"wakesToday":3}\n')
    put(path.join(D, 'whale-session.json'), '{"sessionId":"bili-whale"}\n')
    put(path.join(D, 'bili-whale.config.json'), CONFIG)
    put(path.join(D, 'whale-work', '2026-11', 'BV1-debrief.txt'), 'debrief 文字\n')
    put(path.join(D, 'whale-work', '2026-11', 'cover.jpg'), PNG)
    put(path.join(D, 'whale-work', 'notes.md'), '# 工作笔记\n')
    put(path.join(D, 'shots', 'subs', 'BV1-debrief.txt'), '字幕\n')
    put(path.join(D, 'shots', 'BV1.png'), PNG)
    put(path.join(D, 'plugins', 'dsh-bili-whale', 'index.js'), 'module.exports = {}\n')
    put(path.join(D, 'sessions', 'a.db'), PNG)
    put(path.join(D, 'web-url.txt'), `http://127.0.0.1:57544/?token=${SECRETS.weburl}\n`)
  }
  if (fish) {
    put(path.join(F, 'growth.json'), '{"level":2,"title":"见习鱼"}\n')
    put(path.join(F, 'growth-seen.json'), '{"version":1,"videos":{},"diaryDays":{}}\n')
    put(path.join(F, 'plans', '20261105-a1.json'), '{"id":"20261105-a1","status":"pending"}\n')
    put(path.join(F, 'draw.log'), '2026-11-08 画了一张\n')
    put(path.join(F, 'taste-log.jsonl'), '{"at":"2026-11-07T12:00:00Z","kind":"change"}\n')
    put(path.join(F, 'taste-backups', 'bili-whale.config-20261107-120000-000.json'), CONFIG)
    put(path.join(F, 'recall.log'), '2026-11-08 find 老大 3\n')
    put(path.join(F, 'weather.json'), `{"city":"上海","apiKey":"${SECRETS.weather}"}\n`)
    put(path.join(F, 'bridge.key'), SECRETS.bridge)
    put(path.join(F, 'claude.env'), `CLAUDE_CODE_OAUTH_TOKEN=${SECRETS.claude}\n`)
    put(path.join(F, 'image-api.env'), `ARK_API_KEY=${SECRETS.ark}\n`)
    put(path.join(F, 'draw.json'), `{"provider":"seedream","apiKey":"${SECRETS.draw}"}\n`)
    put(path.join(F, 'inbox', '1.json'), '{"text":"在吗"}\n')
    put(path.join(F, 'notices', '2.json'), '{"id":"x"}\n')
    put(path.join(F, 'apps', '1', 'x', 'node_modules', 'a.js'), 'x\n')
    put(path.join(F, 'jobs', 'z.log'), 'job\n')
    put(path.join(F, 'tools', 'claude-task.mjs'), '// tool\n')
    put(path.join(F, 'claude-task.log'), 'log\n')
  }
  const env = { ...process.env, DSH_HOME: D, BILI_AI_HOME: B, DESK_FISH_HOME: F }
  for (const k of ['BILI_HOME', 'TAILSCALE_BIN', 'FAKE_TAILSCALE_LOG', 'FAKE_TAILSCALE_EXIT']) delete env[k]
  return {
    home, B, D, F, env,
    backups: () => (fs.existsSync(path.join(F, 'backups')) ? fs.readdirSync(path.join(F, 'backups')).sort() : []),
    zips: () => (fs.existsSync(path.join(F, 'backups')) ? fs.readdirSync(path.join(F, 'backups')).filter((f) => f.endsWith('.zip')).sort() : []),
  }
}
function run(sb, ...args) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: sb.env })
  if (r.error) throw r.error
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr }
}
/** 一棵树里每个文件的内容和修改时间（跳过 skip 目录），用来比"原文件没动" */
function snapshot(root, skip = null) {
  const out = {}
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name)
      if (skip && p === skip) continue
      if (d.isDirectory()) walk(p)
      else out[path.relative(root, p)] = { body: fs.readFileSync(p).toString('base64'), mtime: fs.statSync(p).mtimeMs }
    }
  }
  if (fs.existsSync(root)) walk(root)
  return out
}
function assertNoSecrets(text, where) {
  for (const [k, v] of Object.entries(SECRETS)) assert.ok(!text.includes(v), `${where} 里出现了秘密 ${k}`)
}
function packOne(sb) {
  const r = run(sb, 'pack')
  assert.equal(r.code, 0, r.all)
  const zips = sb.zips()
  assert.equal(zips.length, 1)
  return { r, zip: path.join(sb.F, 'backups', zips[0]), buf: fs.readFileSync(path.join(sb.F, 'backups', zips[0])) }
}
const names = (entries) => entries.filter((e) => !e.isDir).map((e) => e.name).sort()

// ---------- 纯函数 ----------

test('shouldExclude：点名的凭据文件和名字像凭据的都不带，正常文件放行', () => {
  for (const f of ['credentials.json', 'bridge.key', 'claude.env', 'image-api.env', 'draw.json', 'notebooks/my-token.txt', 'Cookies.md', 'x/secret-notes.md', 'password.json', 'a/b.KEY']) {
    assert.ok(shouldExclude(f), `${f} 该排除`)
  }
  for (const f of ['persona.md', 'notebooks/聊天原文.md', 'notebooks/聊天原文-归档/2026-10.md', 'bili-whale.config.json', 'preferences-like.json', 'whale-work/2026-11/x.txt', 'environment.md']) {
    assert.equal(shouldExclude(f), null, `${f} 不该排除`)
  }
  assert.match(shouldExclude('credentials.json'), /cookie/)
  assert.match(shouldExclude('x.env'), /文件名像凭据/)
})

test('redactJson：递归删掉键名像凭据的字段、记键路径；preferences.like、night.windows、persona 不受影响', () => {
  const { value, keys } = redactJson({
    persona: { name: '啾啾' },
    auth: { cookie: 'c', SESSDATA: 's', bili_jct: 'j', buvid3: 'b', mid: '1' },
    preferences: { like: ['猫咪'], dislike: [] },
    night: { windows: [{ start: '08:00' }] },
    list: [{ ok: 1 }, { apiKey: 'k', name: 'n' }],
    needs_secrets: [{ name: 'OPENAI_API_KEY', why: '画图' }],
    api_key: 'x', credentialsFile: 'y', refresh_token: 'z', secretWord: 'w', password: 'p',
  })
  assert.deepEqual(keys, ['auth.cookie', 'auth.SESSDATA', 'auth.bili_jct', 'auth.buvid3', 'list[1].apiKey', 'api_key', 'credentialsFile', 'refresh_token', 'secretWord', 'password'])
  assert.deepEqual(value, {
    persona: { name: '啾啾' }, auth: { mid: '1' }, preferences: { like: ['猫咪'], dislike: [] },
    night: { windows: [{ start: '08:00' }] }, list: [{ ok: 1 }, { name: 'n' }],
    needs_secrets: [{ name: 'OPENAI_API_KEY', why: '画图' }],
  })
  assert.deepEqual(redactJson([1, 'a', null]), { value: [1, 'a', null], keys: [] })
  assert.deepEqual(redactJson('str'), { value: 'str', keys: [] })
})

test('redactJsonText：没删到键就原字节不动；删了照原来的缩进、CRLF、BOM 重写；不是 JSON 返回 null', () => {
  const clean = Buffer.from('{"a": 1,\n    "b": [1, 2]}\n')
  const r0 = redactJsonText(clean)
  assert.equal(r0.data, clean, '没删键时要返回同一个 Buffer')
  assert.deepEqual(r0.keys, [])
  const dirty = Buffer.from('\ufeff{\r\n    "name": "x",\r\n    "token": "t"\r\n}\r\n')
  const r1 = redactJsonText(dirty)
  assert.deepEqual(r1.keys, ['token'])
  assert.equal(r1.data.toString('utf8'), '\ufeff{\r\n    "name": "x"\r\n}\r\n')
  assert.equal(redactJsonText(Buffer.from('{"cookie":"c","x":1}')).data.toString(), '{"x":1}')
  assert.equal(redactJsonText(Buffer.from('not json {')), null)
})

test('findSecret：SESSDATA / bili_jct 的值、sk- / AIza / ghp_ 开头的长串算凭据；普通文字和短串不算', () => {
  assert.equal(findSecret('SESSDATA=abcdef1234567890%2Cxyz*31'), 'SESSDATA 的值')
  assert.equal(findSecret('"bili_jct": "0123456789abcdef0123456789abcdef"'), 'bili_jct 的值')
  assert.equal(findSecret(`key: ${SECRETS.note}`), 'sk- 开头的 key')
  assert.equal(findSecret('AIzaSyA1234567890abcdefghijklmnopqrstuv'), 'AIza 开头的 Google key')
  assert.equal(findSecret('ghp_abcdefghijklmnopqrstuvwxyz0123456789'), 'gh?_ 开头的 GitHub token')
  assert.equal(findSecret(CHAT), null)
  assert.equal(findSecret(PERSONA), null)
  assert.equal(findSecret('聊到 SESSDATA 这个词但没有值'), null)
  assert.equal(findSecret('sk-short'), null)
  assert.equal(findSecret('老大说 token 快用完了'), null)
})

test('crc32 / fmtBytes', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926)
  assert.equal(crc32(Buffer.alloc(0)), 0)
  assert.equal(crc32(Buffer.from('b'), crc32(Buffer.from('a'))), crc32(Buffer.from('ab')), '可以分段算')
  assert.equal(fmtBytes(0), '0 B')
  assert.equal(fmtBytes(1536), '1.5 KB')
  assert.equal(fmtBytes(10 * 1024 * 1024), '10 MB')
  assert.equal(fmtBytes(3 * 1024 ** 3), '3.0 GB')
})

test('writeZip / readZip 往返：中文名、空文件、压不小的用 store、CRC 校验；改一个字节 read() 就抛', (t) => {
  const big = Buffer.from('老大原话：今天看了什么\n人家原话：看了一条教程。\n'.repeat(200))
  const bin = crypto.randomBytes(4096)
  const mtime = new Date(2026, 10, 9, 4, 30, 12)
  const zip = writeZip([
    { name: 'manifest.json', data: '{"version":1}', mtime },
    { name: '说明.txt', data: Buffer.from('这是谁的备份\n'), mtime },
    { name: 'bili-ai/notebooks/聊天原文-归档/2026-10.md', data: big, mtime },
    { name: 'bin.dat', data: bin, mtime },
    { name: 'empty.txt', data: Buffer.alloc(0), mtime },
  ])
  const entries = readZip(zip)
  assert.deepEqual(entries.map((e) => e.name), ['manifest.json', '说明.txt', 'bili-ai/notebooks/聊天原文-归档/2026-10.md', 'bin.dat', 'empty.txt'])
  const by = Object.fromEntries(entries.map((e) => [e.name, e]))
  assert.equal(by['manifest.json'].read().toString(), '{"version":1}')
  assert.equal(by['说明.txt'].read().toString(), '这是谁的备份\n')
  assert.ok(by['bili-ai/notebooks/聊天原文-归档/2026-10.md'].read().equals(big))
  assert.equal(by['bili-ai/notebooks/聊天原文-归档/2026-10.md'].method, 8)
  assert.ok(by['bili-ai/notebooks/聊天原文-归档/2026-10.md'].compressedSize < big.length / 4, '重复文本该压得很小')
  assert.ok(by['bin.dat'].read().equals(bin))
  assert.equal(by['bin.dat'].method, 0, '随机字节压不小，用 store')
  assert.equal(by['empty.txt'].read().length, 0)
  assert.equal(by['说明.txt'].mtime.getTime(), mtime.getTime(), 'DOS 时间精确到 2 秒')
  assert.equal(by['说明.txt'].size, Buffer.byteLength('这是谁的备份\n'))
  // 改一个字节：在 bin.dat 的数据里（store，改哪都破 CRC）
  const at = zip.indexOf(Buffer.from('bin.dat')) + 'bin.dat'.length + 5
  const bad = Buffer.from(zip)
  bad[at] ^= 0xff
  assert.throws(() => readZip(bad).find((e) => e.name === 'bin.dat').read(), /CRC 不对/)
  // 改压缩数据里的一个字节：解压失败或 CRC 不对，总之抛
  const at2 = zip.indexOf(Buffer.from('2026-10.md')) + '2026-10.md'.length + 10
  const bad2 = Buffer.from(zip)
  bad2[at2] ^= 0xff
  assert.throws(() => readZip(bad2).find((e) => e.name.endsWith('2026-10.md')).read(), /CRC 不对|解压失败|长度不对/)
  assert.throws(() => readZip(Buffer.from('nope')), /不是 zip/)
  assert.throws(() => readZip(Buffer.alloc(100)), /不是 zip/)
  assert.throws(() => writeZip([{ name: '', data: 'x' }]), /条目名不对/)
  if (HAS_UNZIP) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-zip-'))
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    const file = path.join(dir, 'rt.zip')
    fs.writeFileSync(file, zip)
    const tt = spawnSync('unzip', ['-t', file], { encoding: 'utf8' })
    assert.equal(tt.status, 0, tt.stdout + tt.stderr)
    assert.match(tt.stdout, /No errors detected/)
  } else t.diagnostic('没有 unzip，跳过 unzip -t')
})

test('safeParts：拒绝 ..、绝对路径、反斜杠、空段', () => {
  assert.deepEqual(safeParts('bili-ai/notebooks/聊天原文.md'), ['bili-ai', 'notebooks', '聊天原文.md'])
  for (const bad of ['../x', 'a/../b', '/abs/x', 'a\\b', 'a//b', '', 'a/./b', 'C:/x']) assert.throws(() => safeParts(bad), /不安全的路径/, bad)
})

test('checkZip：没清单、清单多了、包里多了、sha256 对不上都算问题', () => {
  const file = { path: 'dsh/whale-diary.md', source: 'dsh', size: 3, mtime: '2026-11-09T00:00:00.000Z', sha256: crypto.createHash('sha256').update('abc').digest('hex') }
  const manifest = (files) => ({ name: MANIFEST, data: JSON.stringify({ version: 1, files, redacted: [], excluded: [], totals: {} }) })
  assert.deepEqual(checkZip(readZip(writeZip([{ name: 'x.txt', data: 'x' }]))).problems, [{ path: MANIFEST, what: '包里没有清单' }])
  const good = checkZip(readZip(writeZip([manifest([file]), { name: README, data: '说明' }, { name: 'dsh/whale-diary.md', data: 'abc' }])))
  assert.ok(good.ok, JSON.stringify(good.problems))
  assert.deepEqual(checkZip(readZip(writeZip([manifest([file])]))).problems, [{ path: 'dsh/whale-diary.md', what: '清单里有，包里没有' }])
  assert.deepEqual(checkZip(readZip(writeZip([manifest([]), { name: 'dsh/extra.md', data: 'e' }]))).problems, [{ path: 'dsh/extra.md', what: '包里有，清单里没有' }])
  assert.deepEqual(checkZip(readZip(writeZip([manifest([file]), { name: 'dsh/whale-diary.md', data: 'abd' }]))).problems, [{ path: 'dsh/whale-diary.md', what: 'sha256 和清单不一致' }])
  assert.deepEqual(checkZip(readZip(writeZip([manifest([file]), { name: 'dsh/whale-diary.md', data: 'abcd' }]))).problems, [{ path: 'dsh/whale-diary.md', what: '大小不对（4 ≠ 清单 3）' }])
  assert.deepEqual(checkZip(readZip(writeZip([{ name: MANIFEST, data: '{"version":2}' }]))).problems, [{ path: MANIFEST, what: '清单格式不认识（version 2）' }])
})

test('plan：按白名单找文件、点名的凭据和名字像凭据的进 excluded、内容像凭据的整个不带、JSON 脱敏只动有秘密的', (t) => {
  const sb = sandbox(t)
  const p = plan({ dsh: sb.D, biliAi: sb.B, deskFish: sb.F })
  assert.deepEqual(p.sources.map((s) => [s.dir, s.exists]), [['bili-ai', true], ['dsh', true], ['desk-fish', true]])
  assert.deepEqual(p.files.map((f) => f.path).sort(), [...EXPECTED].sort())
  assert.deepEqual(p.excluded.map((e) => e.path).sort(), ['bili-ai/credentials.json', 'bili-ai/notebooks/随手记.md', 'desk-fish/bridge.key', 'desk-fish/claude.env', 'desk-fish/draw.json', 'desk-fish/image-api.env'])
  assert.equal(p.excluded.find((e) => e.path === 'bili-ai/notebooks/随手记.md').reason, '内容里有sk- 开头的 key，整个文件不带')
  assert.deepEqual(p.redacted.map((r) => r.path).sort(), [...REDACTED_PATHS].sort())
  assert.deepEqual(p.redacted.find((r) => r.path === 'dsh/bili-whale.config.json').keys, ['auth.cookie', 'auth.SESSDATA', 'auth.bili_jct', 'auth.buvid3'])
  assert.deepEqual(p.redacted.find((r) => r.path === 'desk-fish/weather.json').keys, ['apiKey'])
  for (const f of p.files) {
    const orig = fs.readFileSync(srcOf(sb, f.path))
    if (REDACTED_PATHS.includes(f.path)) { assert.equal(f.redacted, true); assert.notEqual(f.sha256, crypto.createHash('sha256').update(orig).digest('hex')) }
    else { assert.ok(f.data.equals(orig), `${f.path} 该原样`); assert.equal(f.sha256, crypto.createHash('sha256').update(orig).digest('hex')) }
    assert.equal(f.size, f.data.length)
    assert.equal(f.from, srcOf(sb, f.path))
  }
  assert.equal(p.totals.files, EXPECTED.length)
  const cfg = JSON.parse(p.files.find((f) => f.path === 'dsh/bili-whale.config.json').data.toString())
  assert.deepEqual(cfg.preferences.like, ['AI 工具与插件', '猫咪'])
  assert.deepEqual(cfg.night.windows, [{ start: '08:00', end: '12:00', wakes: 1 }])
  assert.equal(cfg.persona.name, '啾啾')
  assert.deepEqual(cfg.auth, {})
  // 只有一处存在也行；一处都没有 exists 全 false
  const half = plan({ dsh: sb.D, biliAi: path.join(sb.home, 'nope'), deskFish: path.join(sb.home, 'nope2') })
  assert.deepEqual(half.sources.map((s) => s.exists), [false, true, false])
  assert.ok(half.files.every((f) => f.path.startsWith('dsh/')))
})

test('prune：只删 啾啾-*.zip，留最新 N 份，别的文件不动', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-prune-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const f of ['啾啾-20260101-0000.zip', '啾啾-20260102-0000.zip', '啾啾-20260103-0000.zip', '啾啾-20260103-000512.zip', 'keep-me.zip', 'notes.txt']) fs.writeFileSync(path.join(dir, f), 'x')
  assert.deepEqual(prune(dir, 2), ['啾啾-20260101-0000.zip', '啾啾-20260102-0000.zip'])
  assert.deepEqual(fs.readdirSync(dir).sort(), ['keep-me.zip', 'notes.txt', '啾啾-20260103-0000.zip', '啾啾-20260103-000512.zip'].sort())
  assert.deepEqual(prune(dir, 5), [])
})

// ---------- 命令行 ----------

test('pack：产出 啾啾-日期-时间.zip；自己的读取器和 unzip 都能读，中文名原样；manifest 齐全；输出只给路径和键名', (t) => {
  const sb = sandbox(t)
  const before = snapshot(sb.home)
  const { r, zip, buf } = packOne(sb)
  assert.match(path.basename(zip), /^啾啾-\d{8}-\d{4}\.zip$/)
  assert.match(r.out, new RegExp(`^✓ 打包好了：${EXPECTED.length} 个文件，[\\d.]+ KB，zip [\\d.]+ KB → `))
  assert.match(r.out, /脱敏（删掉的键）：\n\s+dsh\/bili-whale\.config\.json：auth\.cookie、auth\.SESSDATA、auth\.bili_jct、auth\.buvid3/)
  assert.match(r.out, /没带：\n(.*\n)*\s+bili-ai\/credentials\.json —— B 站 cookie 在里面/)
  assert.match(r.out, /bili-ai\/notebooks\/随手记\.md —— 内容里有sk- 开头的 key/)
  assert.match(r.out, /desk-fish\/bridge\.key —— 桥的钥匙/)
  assert.doesNotMatch(r.out, /旧备份/)
  assertNoSecrets(r.all, 'pack 的输出')
  // 原文件一个字节没动（backups/ 是新建的）
  assert.deepEqual(snapshot(sb.home, path.join(sb.F, 'backups')), before)
  assert.deepEqual(sb.backups(), [path.basename(zip)], '没留临时文件')
  // 自己的读取器
  const entries = readZip(buf)
  assert.deepEqual(names(entries), [MANIFEST, README, ...EXPECTED].sort())
  const chat = entries.find((e) => e.name === 'bili-ai/notebooks/聊天原文.md')
  assert.equal(chat.read().toString('utf8'), CHAT)
  assert.ok(entries.find((e) => e.name === 'bili-ai/notebooks/图.png').read().equals(PNG), '二进制原样')
  const m = JSON.parse(entries.find((e) => e.name === MANIFEST).read().toString())
  assert.equal(m.version, 1)
  assert.equal(m.fish, '啾啾')
  assert.equal(m.host, os.hostname())
  assert.equal(m.platform, process.platform)
  assert.ok(Date.now() - Date.parse(m.createdAt) < 60_000)
  assert.deepEqual(m.homes, { dsh: sb.D, biliAi: sb.B, deskFish: sb.F })
  assert.deepEqual(m.totals, { files: EXPECTED.length, bytes: m.files.reduce((n, f) => n + f.size, 0) })
  assert.deepEqual(Object.keys(m.files[0]).sort(), ['from', 'mtime', 'path', 'sha256', 'size', 'source'])
  assert.ok(m.files.every((f) => ['biliAi', 'dsh', 'deskFish'].includes(f.source) && /^\d{4}-\d\d-\d\dT/.test(f.mtime)))
  const readme = entries.find((e) => e.name === README).read().toString('utf8')
  assert.match(readme, /^啾啾的人生备份\n/)
  assert.match(readme, new RegExp(`从哪台机器：${os.hostname()}`))
  assert.match(readme, /故意没带：/)
  assert.match(readme, /bili-ai\/credentials\.json —— B 站 cookie 在里面/)
  assert.match(readme, /restore <这个 zip> --go/)
  if (HAS_UNZIP) {
    const tt = spawnSync('unzip', ['-t', zip], { encoding: 'utf8' })
    assert.equal(tt.status, 0, tt.stdout + tt.stderr)
    assert.match(tt.stdout, /No errors detected/)
    // Debian 的 unzip 在 UTF-8 locale 下会把 UTF-8 名字再转一次码；C locale 原字节输出，正好是 UTF-8
    const ll = spawnSync('unzip', ['-l', zip], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', LANG: 'C' } })
    assert.equal(ll.status, 0, ll.stdout + ll.stderr)
    const names = UNZIP_UNICODE
      ? ['bili-ai/notebooks/聊天原文.md', 'bili-ai/notebooks/聊天原文-归档/2026-10.md', '说明.txt', 'manifest.json']
      : ['manifest.json', 'bili-ai/persona.md']
    if (!UNZIP_UNICODE) t.diagnostic('这台机器的 unzip 没编 UNICODE_SUPPORT（macOS 自带的那个），unzip -l 只核对 ASCII 名字')
    for (const n of names) assert.ok(ll.stdout.includes(n), `unzip -l 里该有 ${n}\n${ll.stdout}`)
  } else t.diagnostic('没有 unzip，跳过 unzip -t / -l')
})

test('pack：包里 grep 不到任何秘密；凭据文件不在包里且在 excluded；配置脱敏、记了键路径、preferences.like 还在；sha256 和原文件一致', (t) => {
  const sb = sandbox(t)
  const { buf } = packOne(sb)
  const entries = readZip(buf)
  const all = buf.toString('latin1') + buf.toString('utf8') + entries.filter((e) => !e.isDir).map((e) => e.read().toString('utf8')).join('\n')
  assertNoSecrets(all, 'zip')
  const got = names(entries)
  for (const n of ['bili-ai/credentials.json', 'desk-fish/bridge.key', 'desk-fish/claude.env', 'desk-fish/image-api.env', 'desk-fish/draw.json', 'bili-ai/notebooks/随手记.md', 'dsh/web-url.txt', 'dsh/whale-work/2026-11/cover.jpg', 'dsh/shots/BV1.png', 'dsh/plugins/dsh-bili-whale/index.js', 'desk-fish/inbox/1.json', 'desk-fish/apps/1/x/node_modules/a.js', 'desk-fish/claude-task.log', 'desk-fish/tools/claude-task.mjs']) {
    assert.ok(!got.includes(n), `${n} 不该在包里`)
  }
  const m = JSON.parse(entries.find((e) => e.name === MANIFEST).read().toString())
  assert.deepEqual(m.excluded.map((e) => e.path).sort(), ['bili-ai/credentials.json', 'bili-ai/notebooks/随手记.md', 'desk-fish/bridge.key', 'desk-fish/claude.env', 'desk-fish/draw.json', 'desk-fish/image-api.env'])
  assert.ok(m.excluded.every((e) => typeof e.reason === 'string' && e.reason.length > 0))
  assert.deepEqual(m.redacted, [
    { path: 'dsh/bili-whale.config.json', keys: ['auth.cookie', 'auth.SESSDATA', 'auth.bili_jct', 'auth.buvid3'] },
    { path: 'desk-fish/taste-backups/bili-whale.config-20261107-120000-000.json', keys: ['auth.cookie', 'auth.SESSDATA', 'auth.bili_jct', 'auth.buvid3'] },
    { path: 'desk-fish/weather.json', keys: ['apiKey'] },
  ])
  const cfg = JSON.parse(entries.find((e) => e.name === 'dsh/bili-whale.config.json').read().toString())
  assert.deepEqual(cfg.preferences.like, ['AI 工具与插件', '猫咪'])
  assert.deepEqual(cfg.night.windows, [{ start: '08:00', end: '12:00', wakes: 1 }])
  assert.equal(cfg.persona.name, '啾啾')
  assert.deepEqual(cfg.auth, {})
  assert.deepEqual(JSON.parse(entries.find((e) => e.name === 'desk-fish/weather.json').read().toString()), { city: '上海' })
  for (const f of m.files) {
    const packed = entries.find((e) => e.name === f.path).read()
    assert.equal(crypto.createHash('sha256').update(packed).digest('hex'), f.sha256, `${f.path} 清单的 sha256 要对得上包里的内容`)
    if (REDACTED_PATHS.includes(f.path)) { assert.equal(f.redacted, true); assert.equal(f.originalSize, fs.statSync(srcOf(sb, f.path)).size) }
    else assert.equal(f.sha256, crypto.createHash('sha256').update(fs.readFileSync(srcOf(sb, f.path))).digest('hex'), `${f.path} 的 sha256 要和原文件一致`)
  }
})

test('list / verify：列路径和大小；verify 通过；改一个字节后 verify 退出码 1 并指出是哪个文件', (t) => {
  const sb = sandbox(t)
  const { zip, buf } = packOne(sb)
  const l = run(sb, 'list', zip)
  assert.equal(l.code, 0, l.all)
  assert.match(l.out, new RegExp(`^${path.basename(zip).replace(/[.]/g, '\\.')}：${EXPECTED.length + 2} 个条目，解开 [\\d.]+ KB\\n`))
  assert.match(l.out, /\n\s+[\d.]+ (B|KB)  bili-ai\/notebooks\/聊天原文\.md\n/)
  assert.match(l.out, /\n\s+[\d.]+ (B|KB)  说明\.txt\n/)
  assertNoSecrets(l.all, 'list 的输出')
  const v = run(sb, 'verify', zip)
  assert.equal(v.code, 0, v.all)
  assert.match(v.out, new RegExp(`^✓ .*校验通过：${EXPECTED.length + 2} 个条目 CRC 都对，${EXPECTED.length} 个文件 sha256 和清单一致`))
  // 改 persona.md 数据里的一个字节
  const bad = Buffer.from(buf)
  const at = bad.indexOf(Buffer.from('bili-ai/persona.md')) + 'bili-ai/persona.md'.length + 3
  bad[at] ^= 0x55
  const badZip = path.join(sb.home, 'bad.zip')
  fs.writeFileSync(badZip, bad)
  const bv = run(sb, 'verify', badZip)
  assert.equal(bv.code, 1, bv.all)
  assert.match(bv.err, /没通过校验（1 处不对/)
  assert.match(bv.err, /✗ bili-ai\/persona\.md：(CRC 不对|解压失败，数据坏了|长度不对)/)
  // 坏的包不给恢复
  const br = run(sb, 'restore', badZip, '--go', '--home', path.join(sb.home, 'r'))
  assert.equal(br.code, 1, br.all)
  assert.match(br.err, /没通过校验，不恢复/)
  assert.ok(!fs.existsSync(path.join(sb.home, 'r')))
  // 改清单那一段
  const bad2 = Buffer.from(buf)
  bad2[30 + MANIFEST.length + 4] ^= 0xff
  fs.writeFileSync(badZip, bad2)
  const bv2 = run(sb, 'verify', badZip)
  assert.equal(bv2.code, 1, bv2.all)
  assert.match(bv2.err, /manifest\.json/)
  // 不是 zip
  fs.writeFileSync(badZip, 'hello')
  assert.equal(run(sb, 'verify', badZip).code, 1)
  assert.equal(run(sb, 'list', path.join(sb.home, 'missing.zip')).code, 2)
})

test('restore：不带 --go 不写任何文件；--go --home 全部恢复、内容一致；再跑一次全部跳过、什么都没动；原文件始终没动', (t) => {
  const sb = sandbox(t)
  const before = snapshot(sb.home)
  const { zip } = packOne(sb)
  const target = path.join(sb.home, 'new-machine')
  const dry = run(sb, 'restore', zip, '--home', target)
  assert.equal(dry.code, 0, dry.all)
  assert.match(dry.out, /^\[演练\] 啾啾-.*恢复到 .*new-machine 下的 \.bili-ai \/ \.dsh \/ \.desk-fish：\n/)
  assert.match(dry.out, new RegExp(`会写 ${EXPECTED.length} 个文件，跳过 0 个已有的。加 --go 才真写`))
  assert.match(dry.out, /\n  \+ .*new-machine[\\/]\.bili-ai[\\/]notebooks[\\/]聊天原文\.md  [\d.]+ KB\n/)
  assert.ok(!fs.existsSync(target), '演练不能写文件')
  const go = run(sb, 'restore', zip, '--go', '--home', target)
  assert.equal(go.code, 0, go.all)
  assert.match(go.out, new RegExp(`✓ 写了 ${EXPECTED.length} 个文件，跳过 0 个已有的。`))
  assert.match(go.out, /恢复完要补做：\n.*重新扫码 \/ 填 cookie/)
  assert.match(go.out, /bridge\.key 没带：在 Windows 上重新生成，再抄到 Mac/)
  assertNoSecrets(go.all, 'restore 的输出')
  for (const zp of EXPECTED) {
    const [top, ...rest] = zp.split('/')
    const dest = path.join(target, { 'bili-ai': '.bili-ai', dsh: '.dsh', 'desk-fish': '.desk-fish' }[top], ...rest)
    assert.ok(fs.existsSync(dest), `${zp} 该恢复出来`)
    if (!REDACTED_PATHS.includes(zp)) assert.ok(fs.readFileSync(dest).equals(fs.readFileSync(srcOf(sb, zp))), `${zp} 内容要一致`)
  }
  const cfg = JSON.parse(fs.readFileSync(path.join(target, '.dsh', 'bili-whale.config.json'), 'utf8'))
  assert.deepEqual(cfg.preferences.like, ['AI 工具与插件', '猫咪'])
  assert.deepEqual(cfg.auth, {})
  assert.ok(!fs.existsSync(path.join(target, '.bili-ai', 'credentials.json')))
  assert.ok(!fs.existsSync(path.join(target, '.desk-fish', 'bridge.key')))
  assert.ok(!fs.existsSync(path.join(target, 'manifest.json')) && !fs.existsSync(path.join(target, '说明.txt')), '清单和说明不进 home')
  // 时间戳照包里的
  const mt = fs.statSync(path.join(target, '.bili-ai', 'persona.md')).mtime.getTime()
  assert.ok(Math.abs(mt - fs.statSync(path.join(sb.B, 'persona.md')).mtime.getTime()) < 2500, '修改时间照原来的（DOS 时间 2 秒精度）')
  // 再跑一次：全部跳过、恢复出来的那些一个字节一个时间戳都没变
  fs.writeFileSync(path.join(target, '.dsh', 'whale-diary.md'), '新机器上她又写了一篇\n')
  const after1 = snapshot(target)
  const again = run(sb, 'restore', zip, '--go', '--home', target)
  assert.equal(again.code, 0, again.all)
  assert.match(again.out, new RegExp(`✓ 写了 0 个文件，跳过 ${EXPECTED.length} 个已有的。`))
  assert.match(again.out, /\n  = .*whale-diary\.md  已有，跳过\n/)
  assert.deepEqual(snapshot(target), after1, '已有的文件一个都不能动')
  assert.equal(fs.readFileSync(path.join(target, '.dsh', 'whale-diary.md'), 'utf8'), '新机器上她又写了一篇\n')
  // 原机器这边从头到尾没动
  assert.deepEqual(snapshot(sb.home, path.join(sb.F, 'backups')), { ...before, ...Object.fromEntries(Object.entries(snapshot(sb.home, path.join(sb.F, 'backups'))).filter(([k]) => k.startsWith('new-machine'))) })
  // 不带 --home：目标就是三处来源，全都已有 → 全部跳过
  const same = run(sb, 'restore', zip, '--go')
  assert.equal(same.code, 0, same.all)
  assert.match(same.out, new RegExp(`✓ 写了 0 个文件，跳过 ${EXPECTED.length} 个已有的。`))
  assert.deepEqual(snapshot(sb.home, path.join(sb.F, 'backups')), { ...before, ...Object.fromEntries(Object.entries(snapshot(sb.home, path.join(sb.F, 'backups'))).filter(([k]) => k.startsWith('new-machine'))) })
  // 部分已有：只补缺的
  const partial = path.join(sb.home, 'partial')
  fs.mkdirSync(path.join(partial, '.dsh'), { recursive: true })
  fs.writeFileSync(path.join(partial, '.dsh', 'whale-diary.md'), '我自己的\n')
  const pr = run(sb, 'restore', zip, '--go', '--home', partial)
  assert.equal(pr.code, 0, pr.all)
  assert.match(pr.out, new RegExp(`✓ 写了 ${EXPECTED.length - 1} 个文件，跳过 1 个已有的。`))
  assert.equal(fs.readFileSync(path.join(partial, '.dsh', 'whale-diary.md'), 'utf8'), '我自己的\n')
})

test('restore --into：原样解到一个目录，连 manifest.json 和 说明.txt 一起；--home 和 --into 不能同时给', (t) => {
  const sb = sandbox(t)
  const { zip } = packOne(sb)
  const into = path.join(sb.home, 'unpacked')
  const r = run(sb, 'restore', zip, '--go', '--into', into)
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, new RegExp(`原样解到 .*unpacked：\\n(.*\\n)*✓ 写了 ${EXPECTED.length + 2} 个文件，跳过 0 个已有的。`))
  assert.doesNotMatch(r.out, /恢复完要补做/)
  assert.ok(fs.existsSync(path.join(into, MANIFEST)))
  assert.match(fs.readFileSync(path.join(into, README), 'utf8'), /^啾啾的人生备份\n/)
  assert.equal(fs.readFileSync(path.join(into, 'bili-ai', 'notebooks', '聊天原文.md'), 'utf8'), CHAT)
  assert.ok(fs.readFileSync(path.join(into, 'bili-ai', 'notebooks', '图.png')).equals(PNG))
  assert.equal(run(sb, 'restore', zip, '--home', 'a', '--into', 'b').code, 2)
  assert.equal(run(sb, 'restore').code, 2)
  assert.equal(run(sb, 'restore', zip, '--force').code, 2)
})

test('restore：包里有不安全的路径（../）就拒绝，什么都不写', (t) => {
  const sb = sandbox(t)
  const file = { path: '../evil.txt', source: 'dsh', size: 4, mtime: '2026-11-09T00:00:00.000Z', sha256: crypto.createHash('sha256').update('evil').digest('hex') }
  const zip = path.join(sb.home, 'evil.zip')
  fs.writeFileSync(zip, writeZip([
    { name: MANIFEST, data: JSON.stringify({ version: 1, createdAt: '2026-11-09T00:00:00.000Z', host: 'x', files: [file], redacted: [], excluded: [], totals: {} }) },
    { name: '../evil.txt', data: 'evil' },
  ]))
  const r = run(sb, 'restore', zip, '--go', '--home', path.join(sb.home, 'r'))
  assert.equal(r.code, 1, r.all)
  assert.match(r.err, /不安全的路径：\.\.\/evil\.txt/)
  assert.ok(!fs.existsSync(path.join(sb.home, 'evil.txt')) && !fs.existsSync(path.join(sb.home, 'r')))
})

test('pack --keep 2 只留两份、别的文件不动；--out 目录 / --out x.zip；同一分钟再打不覆盖', (t) => {
  const sb = sandbox(t)
  const dir = path.join(sb.F, 'backups')
  fs.mkdirSync(dir, { recursive: true })
  for (const f of ['啾啾-20260101-0000.zip', '啾啾-20260102-0000.zip', '啾啾-20260103-0000.zip']) fs.writeFileSync(path.join(dir, f), 'old')
  fs.writeFileSync(path.join(dir, 'keep-me.txt'), '别的文件不动')
  const r = run(sb, 'pack', '--keep', '2')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /旧备份：删了 2 份，这个目录里留着最新 2 份/)
  const zips = sb.zips()
  assert.equal(zips.length, 2)
  assert.equal(zips[0], '啾啾-20260103-0000.zip')
  assert.match(zips[1], /^啾啾-\d{8}-\d{4}\.zip$/)
  assert.ok(fs.existsSync(path.join(dir, 'keep-me.txt')))
  // 同一分钟再打一份：名字加秒数，不覆盖上一份
  const r2 = run(sb, 'pack', '--keep', '5')
  assert.equal(r2.code, 0, r2.all)
  assert.equal(sb.zips().length, 3)
  assert.ok(sb.zips().some((f) => /^啾啾-\d{8}-\d{6}\.zip$/.test(f)))
  // --out 目录
  const out = path.join(sb.home, 'out-dir')
  const r3 = run(sb, 'pack', '--out', out)
  assert.equal(r3.code, 0, r3.all)
  assert.match(fs.readdirSync(out)[0], /^啾啾-\d{8}-\d{4}\.zip$/)
  // --out 具体文件：就写那个文件，不清理别的
  const file = path.join(sb.home, 'mine.zip')
  const r4 = run(sb, 'pack', '--out', file, '--keep', '1')
  assert.equal(r4.code, 0, r4.all)
  assert.ok(fs.existsSync(file))
  assert.equal(readZip(fs.readFileSync(file)).length, EXPECTED.length + 2)
  assert.equal(sb.zips().length, 3, '--out 指到文件时不动 backups/')
  assert.equal(run(sb, 'pack', '--keep', '0').code, 2)
  assert.equal(run(sb, 'pack', 'extra').code, 2)
})

test('doctor：三处在不在、会带多少、会排除 / 脱敏什么、已有几份；不写任何东西；输出没有秘密值', (t) => {
  const sb = sandbox(t)
  const before = snapshot(sb.home)
  const r = run(sb, 'doctor')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /^来源：\n/)
  assert.match(r.out, new RegExp(`  ✓ .*\\.bili-ai  10 个文件`))
  assert.match(r.out, new RegExp(`  ✓ .*\\.dsh  9 个文件`))
  assert.match(r.out, new RegExp(`  ✓ .*\\.desk-fish  8 个文件`))
  assert.match(r.out, new RegExp(`\\n会带：${EXPECTED.length} 个文件，[\\d.]+ KB\\n`))
  assert.match(r.out, /会脱敏（删掉的键）：\n\s+dsh\/bili-whale\.config\.json：auth\.cookie、auth\.SESSDATA、auth\.bili_jct、auth\.buvid3\n/)
  assert.match(r.out, /\s+desk-fish\/weather\.json：apiKey\n/)
  assert.match(r.out, /不带：\n(.*\n)*\s+bili-ai\/credentials\.json —— B 站 cookie 在里面\n/)
  assert.match(r.out, /desk-fish\/claude\.env —— Claude 登录令牌/)
  assert.match(r.out, /备份目录 .*backups：还没有备份\n/)
  assert.match(r.out, /tailscale：/)
  assertNoSecrets(r.all, 'doctor 的输出')
  assert.deepEqual(snapshot(sb.home), before, 'doctor 不能写东西')
  packOne(sb)
  const r2 = run(sb, 'doctor')
  assert.match(r2.out, /备份目录 .*backups：1 份，最新 啾啾-\d{8}-\d{4}\.zip，\d{4}-\d\d-\d\d \d\d:\d\d，[\d.]+ KB\n/)
  assert.equal(run(sb, 'doctor', 'x').code, 2)
})

test('只有一处存在也能打，输出提醒另两处不在；一处都没有时 pack 和 doctor 退出码 3', (t) => {
  const half = sandbox(t, { bili: false, fish: false })
  const r = run(half, 'pack')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /✓ 打包好了：9 个文件/)
  assert.match(r.out, /注意：.*\.bili-ai 不存在，这一处是空的\n/)
  assert.match(r.out, /注意：.*\.desk-fish 不存在，这一处是空的\n/)
  assert.ok(fs.existsSync(path.join(half.F, 'backups')), 'backups 目录会建出来')
  const d = run(half, 'doctor')
  assert.equal(d.code, 0, d.all)
  assert.match(d.out, /✗ .*\.bili-ai  不存在（BILI_AI_HOME 对吗？）/)
  const none = sandbox(t, { bili: false, dsh: false, fish: false })
  const p = run(none, 'pack')
  assert.equal(p.code, 3, p.all)
  assert.match(p.err, /✗ 三处目录一个都不在：.*（BILI_AI_HOME \/ DSH_HOME \/ DESK_FISH_HOME 对吗？）/)
  assert.ok(!fs.existsSync(none.F), '什么都没写')
  const dd = run(none, 'doctor')
  assert.equal(dd.code, 3, dd.all)
  assert.match(dd.out, /✗ .*\.dsh  不存在/)
})

test('send：用 TAILSCALE_BIN 指的假 tailscale，参数是 file cp <zip> <设备名>:；latest 取最新；找不到 tailscale 退出码 1', (t) => {
  const sb = sandbox(t)
  const log = path.join(sb.home, 'tailscale.log')
  sb.env.TAILSCALE_BIN = FAKE_TS
  sb.env.FAKE_TAILSCALE_LOG = log
  const dir = path.join(sb.F, 'backups')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, '啾啾-20260101-0000.zip'), 'old')
  const { zip } = (() => { const r = run(sb, 'pack'); assert.equal(r.code, 0, r.all); const z = sb.zips(); return { zip: path.join(dir, z[z.length - 1]) } })()
  const r = run(sb, 'send', 'latest', '--to', 'lucian-mac')
  assert.equal(r.code, 0, r.all)
  assert.match(r.out, /→ .*fake-tailscale\.mjs file cp .*啾啾-\d{8}-\d{4}\.zip lucian-mac:\n/)
  assert.match(r.out, /✓ 已发给 lucian-mac。到那台机器上跑 tailscale file get ~\/Downloads 收下/)
  const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual(calls(), [['file', 'cp', zip, 'lucian-mac:']])
  assert.equal(run(sb, 'send', zip, '--to', 'lucian-mac').code, 0)
  assert.equal(calls().length, 2)
  // pack --send 顺手发
  const ps = run(sb, 'pack', '--send', 'lucian-mac')
  assert.equal(ps.code, 0, ps.all)
  assert.match(ps.out, /✓ 打包好了(.*\n)*✓ 已发给 lucian-mac/)
  assert.equal(calls().length, 3)
  assert.equal(calls()[2][2], path.join(dir, sb.zips().pop()))
  // 参数不对
  assert.equal(run(sb, 'send', 'latest').code, 2)
  assert.equal(run(sb, 'send', 'latest', '--to', 'mac mini').code, 2)
  assert.equal(run(sb, 'send', path.join(sb.home, 'nope.zip'), '--to', 'lucian-mac').code, 2)
  // 对方不在线之类：tailscale 退出码非 0 → 1
  sb.env.FAKE_TAILSCALE_EXIT = '1'
  const fail1 = run(sb, 'send', 'latest', '--to', 'lucian-mac')
  assert.equal(fail1.code, 1, fail1.all)
  assert.match(fail1.err, /tailscale file cp 退出码 1/)
  delete sb.env.FAKE_TAILSCALE_EXIT
  // 没有 tailscale。指到一个不存在的路径，不能只清 PATH：装了 Tailscale 的 Windows 上会找到固定位置的真程序、真的发出去
  sb.env.TAILSCALE_BIN = path.join(sb.home, 'no-tailscale')
  const nf = run(sb, 'send', 'latest', '--to', 'lucian-mac')
  assert.equal(nf.code, 1, nf.all)
  assert.match(nf.err, /找不到 tailscale/)
  // backups 里没有东西
  const empty = sandbox(t)
  empty.env.TAILSCALE_BIN = FAKE_TS
  assert.equal(run(empty, 'send', 'latest', '--to', 'lucian-mac').code, 2)
})

test('schedule：非 Windows 退出码 2 并打印会在 Windows 上跑的 schtasks 命令；--at 格式不对退出码 2', (t) => {
  const sb = sandbox(t)
  const r = run(sb, 'schedule', '--keep', '7')
  if (WIN) {
    assert.equal(r.code, 0, r.all)
    assert.match(r.out, /\[演练\] 会跑：\n  schtasks \/Create \/F \/SC DAILY \/ST 04:30 \/TN desk-fish-backup \/TR /)
  } else {
    assert.equal(r.code, 2, r.all)
    assert.match(r.err, /schedule 只在 Windows 上建计划任务/)
    assert.match(r.err, /schtasks \/Create \/F \/SC DAILY \/ST 04:30 \/TN desk-fish-backup \/TR "\\".*node[^"]*\\" \\".*backup\.mjs\\" pack --keep 7"/)
  }
  const at = run(sb, 'schedule', '--at', '23:15')
  assert.match(at.all, /\/ST 23:15 /)
  assert.match(at.all, new RegExp(`pack --keep ${KEEP_DEFAULT}"`))
  assert.equal(run(sb, 'schedule', '--at', '25:00').code, 2)
  assert.equal(run(sb, 'schedule', '--at', '4:30').code, 2)
  assert.equal(run(sb, 'schedule', 'now').code, 2)
  assert.ok(!fs.existsSync(path.join(sb.F, 'backups')), 'schedule 不打包')
})

test('没有命令打印用法、不认识的命令退出码 2、--help 退出码 0', (t) => {
  const sb = sandbox(t)
  const none = run(sb)
  assert.equal(none.code, 2)
  assert.match(none.out, /用法：node backup\.mjs/)
  const bad = run(sb, 'eat')
  assert.equal(bad.code, 2)
  assert.match(bad.err, /不认识的命令：eat/)
  assert.equal(run(sb, '--help').code, 0)
  assert.equal(run(sb, 'verify').code, 2)
  assert.equal(run(sb, 'pack', '--out').code, 2)
})

// ---------- 原样带、成套的：长期记忆、她的会话、附件、插件本体 ----------

const FP = 'a1b2c3d4e5f6a7b8c9d0e1f2'
const SCOPE = '0123456789abcdef01234567'
const NEW_SESSION = '7b0c1a52-1111-4222-8333-444455556666'
const CWD = '--C-Users-x-.dsh-whale-work--'
const HAS_ZSTD = typeof zlib.zstdCompressSync === 'function'
/** 会话文件是一帧接一帧追加的 zstd，照样子做 */
const zst = (...lines) => Buffer.concat(lines.map((l) => (HAS_ZSTD ? zlib.zstdCompressSync(Buffer.from(l + '\n')) : Buffer.from(l + '\n'))))
/** 在 sandbox 上加 bili-whale 1.x 和 DSH 的那些目录 */
function withWhale(sb, { session = zst('{"type":"header"}', '{"text":"老大：在吗"}') } = {}) {
  const put = (rel, body) => { const p = path.join(sb.D, ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body) }
  // tokenHash 的键名会撞上脱敏规则，但 checkpoint 有摘要，少一个键 1.x 就拒绝读写
  put(`whale-life/${FP}/state.json`, '{"version":1,"revision":7,"settings":{"cognition":{"jobs":[{"id":"j","tokenHash":"abc"}]}}}\n')
  put(`whale-life/${FP}/checkpoint.json`, '{"schema":1,"digest":"d","state":{"revision":7,"settings":{"cognition":{"jobs":[{"id":"j","tokenHash":"abc"}]}}}}\n')
  put(`whale-life/${FP}/archive/1.json`, '{"version":1,"events":[]}\n')
  put(`whale-life/${FP}/frames/BV1/f01.jpg`, PNG)
  put(`whale-life/${FP}/search.sqlite`, 'index')
  put(`whale-life/${FP}/state.json.x.tmp`, '{')
  put('whale-session.json', '{"id":"bili-whale","startedAt":1}\n')
  put(`whale-session-${SCOPE}.json`, `{"id":"${NEW_SESSION}","sessionRole":"private-main"}\n`)
  put('whale-delivery.json', '{"requests":[]}\n')
  put('whale-scheduler.json', '{"ok":true}\n')
  put('whale-listen.json', '{"on":true}\n')
  put(`sessions/${CWD}/bili-whale/session.v4.jsonl.zstd`, session)
  put(`sessions/${CWD}/${NEW_SESSION}/session.v4.jsonl.zstd`, session)
  put(`sessions/${CWD}/someone-else/session.v4.jsonl.zstd`, session)
  put('attachments/v1/ab/cd', PNG)
  put('profiles/desktop/node_modules/dsh-bili-whale/package.json', '{"name":"dsh-bili-whale","version":"0.4.6"}\n')
  put('profiles/desktop/node_modules/dsh-bili-whale/lib/credentials.js', '// 名字像凭据，其实是代码\n')
  put('profiles/desktop/node_modules/dsh-bili-whale/node_modules/dep/index.js', '// 依赖不带\n')
  put('profiles/desktop/node_modules/other/index.js', '// 别的插件不带\n')
  return sb
}
const LIFE = ['state.json', 'checkpoint.json', 'archive/1.json', 'frames/BV1/f01.jpg'].map((f) => `whale-life/${FP}/${f}`)
const HERS = [`sessions/${CWD}/bili-whale/session.v4.jsonl.zstd`, `sessions/${CWD}/${NEW_SESSION}/session.v4.jsonl.zstd`]

test('长期记忆、她的会话、附件原样带：一个字节都不改；别人的会话、索引、临时文件不带', (t) => {
  const sb = withWhale(sandbox(t))
  const { r, buf } = packOne(sb)
  const entries = readZip(buf)
  const by = new Map(entries.map((e) => [e.name, e]))
  for (const rel of [...LIFE, ...HERS, 'attachments/v1/ab/cd', `whale-session-${SCOPE}.json`, 'whale-delivery.json', 'whale-scheduler.json', 'whale-listen.json']) {
    assert.ok(by.has(`dsh/${rel}`), `${rel} 要在包里`)
    assert.ok(by.get(`dsh/${rel}`).read().equals(fs.readFileSync(path.join(sb.D, ...rel.split('/')))), `${rel} 要和原文件一字不差`)
  }
  for (const n of by.keys()) assert.doesNotMatch(n, /someone-else|search\.sqlite|\.tmp$/)
  assert.match(r.out, /她的会话 2 个，长期记忆 1 份，附件 1 个，插件 dsh-bili-whale 0\.4\.6/)
  const m = JSON.parse(by.get(MANIFEST).read())
  assert.ok(!m.redacted.some((x) => x.path.includes('whale-life')), 'whale-life 不能脱敏')
  assert.deepEqual(m.moving, [])
})

test('rawUnits：whale-life 先读 state 再读 checkpoint；sessionIds 认得新旧两种指针和归档里的', (t) => {
  const sb = withWhale(sandbox(t))
  const life = rawUnits(sb.D).find((u) => u.unit.startsWith('whale-life/'))
  assert.deepEqual(life.files().slice(0, 2), LIFE.slice(0, 2))
  fs.mkdirSync(path.join(sb.D, 'whale-session-archive', '1-x'), { recursive: true })
  fs.writeFileSync(path.join(sb.D, 'whale-session-archive', '1-x', `whale-session-${SCOPE}.json`), '{"id":"old-one"}')
  assert.deepEqual([...sessionIds(sb.D)].sort(), [NEW_SESSION, 'bili-whale', 'old-one'].sort())
})

test('原样带的文件里有像凭据的内容：照样带，但在输出和清单里说清楚，不打印值', { skip: !HAS_ZSTD }, (t) => {
  // 藏在第二帧：zstdDecompressSync 一次只解一帧，要确认后面的帧也扫到
  const sb = withWhale(sandbox(t), { session: zst('{"type":"header"}', `{"text":"SESSDATA=${SECRETS.sessdata}"}`) })
  const { r, buf } = packOne(sb)
  assert.match(r.out, /⚠ 原样带的文件里有像凭据的内容/)
  assert.ok(r.out.includes(`dsh/${HERS[0]} —— SESSDATA 的值`))
  assert.ok(!r.all.includes(SECRETS.sessdata))
  const m = JSON.parse(readZip(buf).find((e) => e.name === MANIFEST).read())
  assert.deepEqual(m.sensitive.map((x) => x.path).sort(), HERS.map((x) => `dsh/${x}`).sort())
  assert.equal(scanRaw('a.jsonl.zstd', zst('{"a":1}', '{"b":2}')), null)
  assert.match(scanRaw('a.jsonl.zstd', Buffer.from('not zstd at all')), /没法检查/)
})

test('插件本体：连 credentials.js 一起带、依赖和别的插件不带；恢复只放到 restored/，不写回 DSH', (t) => {
  const sb = withWhale(sandbox(t))
  const { zip, buf } = packOne(sb)
  const plugin = names(readZip(buf)).filter((n) => n.startsWith('whale-plugin/'))
  assert.deepEqual(plugin, ['whale-plugin/desktop/dsh-bili-whale-0.4.6/lib/credentials.js', 'whale-plugin/desktop/dsh-bili-whale-0.4.6/package.json'])
  const to = path.join(sb.home, 'new')
  const r = run(sb, 'restore', zip, '--go', '--home', to)
  assert.equal(r.code, 0, r.all)
  assert.ok(fs.existsSync(path.join(to, '.desk-fish', 'restored', ...plugin[0].split('/'))))
  assert.ok(!fs.existsSync(path.join(to, '.dsh', 'profiles')))
  for (const rel of [...LIFE, ...HERS]) assert.ok(fs.readFileSync(path.join(to, '.dsh', ...rel.split('/'))).equals(fs.readFileSync(path.join(sb.D, ...rel.split('/')))), rel)
})

test('restore：长期记忆和会话按整份来，已有一份就整份跳过，不把新旧拼在一起；不留临时目录', (t) => {
  const sb = withWhale(sandbox(t))
  const { zip } = packOne(sb)
  const to = path.join(sb.home, 'new')
  const mine = path.join(to, '.dsh', 'whale-life', FP)
  fs.mkdirSync(mine, { recursive: true })
  fs.writeFileSync(path.join(mine, 'state.json'), '{"revision":99}')
  const r = run(sb, 'restore', zip, '--go', '--home', to)
  assert.equal(r.code, 0, r.all)
  assert.deepEqual(fs.readdirSync(mine), ['state.json'], '只有 state.json 的那份不能被补上旧的 checkpoint')
  assert.match(r.out, /已有这一份，整份跳过/)
  assert.deepEqual(fs.readdirSync(path.join(to, '.dsh', 'sessions', CWD)).sort(), [NEW_SESSION, 'bili-whale'].sort())
  assert.equal(unitParts(['dsh', 'whale-life', FP, 'state.json']), 3)
  assert.equal(unitParts(['dsh', 'whale-diary.md']), 0)
})

test('缓存不带；persona 的旧副本和她画的画带上，whale-work 里别的图不带', (t) => {
  const sb = sandbox(t)
  fs.mkdirSync(path.join(sb.D, 'whale-work', 'draw'))
  fs.writeFileSync(path.join(sb.D, 'whale-work', 'draw', '小鱼.png'), PNG)
  fs.writeFileSync(path.join(sb.B, 'api-cache.json'), '{"a":1}')
  fs.writeFileSync(path.join(sb.B, 'persona.md.bak-20261106'), '旧人设')
  const list = names(readZip(packOne(sb).buf))
  assert.ok(!list.includes('bili-ai/api-cache.json'))
  assert.ok(list.includes('bili-ai/persona.md.bak-20261106'))
  assert.ok(list.includes('dsh/whale-work/draw/小鱼.png'))
  assert.ok(!list.includes('dsh/whale-work/2026-11/cover.jpg'))
})

test('从带符号链接的路径跑也真的干活，不是什么都不做就退出码 0', { skip: WIN }, (t) => {
  const sb = sandbox(t)
  const link = path.join(sb.home, 'link')
  fs.symlinkSync(path.dirname(TOOL), link)
  const r = spawnSync(process.execPath, [path.join(link, 'backup.mjs'), 'verify', path.join(sb.home, 'nope.zip')], { encoding: 'utf8', env: sb.env })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /找不到/)
})

test('doctor 也列出自己起名的备份', (t) => {
  const sb = sandbox(t)
  const named = path.join(sb.F, 'backups', 'before-upgrade.zip')
  assert.equal(run(sb, 'pack', '--out', named).code, 0)
  assert.match(run(sb, 'doctor').out, /另有自己起名的 1 份（不会自动清理）：before-upgrade\.zip/)
})
