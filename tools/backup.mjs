#!/usr/bin/env node
/**
 * backup —— 啾啾的人生能打包带走：把她散在 Windows 三处目录里的记忆打成一个 zip，能列、能校验、能恢复、能发到 Mac。
 *
 *   node backup.mjs pack [--out <目录或 .zip>] [--keep N] [--send <Tailscale 设备名>]
 *                                        打包到 $DESK_FISH_HOME/backups/啾啾-YYYYMMDD-HHMM.zip（tmp + rename），
 *                                        只留该目录里最新 N 份（默认 14）；--send 顺手 Taildrop 给 Mac
 *   node backup.mjs list <zip>           每条路径和大小
 *   node backup.mjs verify <zip>         逐条解压校 CRC，再和 manifest 的 sha256 比；不一致列出来，退出码 1
 *   node backup.mjs restore <zip> [--go] [--home <目录>] [--into <目录>]
 *                                        默认演练只打印；--go 才写，只写目标不存在的文件、永远不覆盖；
 *                                        --home 把三处恢复到 <目录>/.dsh、.bili-ai、.desk-fish 下；--into 原样解包到一个目录
 *   node backup.mjs send <zip|latest> --to <Tailscale 设备名>
 *                                        tailscale file cp <zip> <设备名>:（Mac 上 tailscale file get ~/Downloads 收）
 *   node backup.mjs schedule [--go] [--at 04:30] [--keep N]
 *                                        Windows 上建每天的计划任务（schtasks，任务名 desk-fish-backup）；默认只打印命令
 *   node backup.mjs doctor               三处目录在不在、会带多少、会排除 / 脱敏什么、已有几份备份；不写任何东西
 *
 * 带什么（白名单，只读，原文件一个字节都不改；zip 里按来源分顶层目录）：
 *   bili-ai/    $BILI_AI_HOME（也认 BILI_HOME，默认 ~/.bili-ai）：persona.md 和它的旧副本、notebooks/**、notebooks-backup/**、
 *               stickers/**、ai-share/**、tools/** 里的脚本，以及顶层其它 *.md / *.json / *.jsonl / *.mjs（缓存除外）。
 *               永远不带 credentials.json（B 站 cookie）。
 *   dsh/        $DSH_HOME（默认 ~/.dsh）：顶层的 whale-*.md / .json / .jsonl（日记、作息、会话指针；1.x 的 whale-session-*、
 *               whale-delivery、whale-scheduler 也在内）、whale-session-archive/、whale-work/**（文字和脚本；whale-work/draw/ 是她画的画，全带）、shots/subs/*.txt、
 *               bili-whale.config.json 的脱敏副本；
 *               原样带的三样：whale-life/**（bili-whale 1.x 的长期记忆和日记）、sessions/ 里**她自己的**会话（按 whale-session*.json
 *               里的 id 找，别的会话不带）、attachments/**（会话里引用的图片和附件）。
 *   desk-fish/  $DESK_FISH_HOME（默认 ~/.desk-fish）：growth.json、growth-seen.json、interact.json、plans/*.json、draw.log、taste-log.jsonl、
 *               taste-backups/*.json、recall.log、weather.json。不带 bridge.key、claude.env、image-api.env、draw.json、
 *               inbox/、notices/、apps/、jobs/、tools/、backups/ 和别的 *.log。
 *   whale-plugin/  正在用的 bili-whale 插件本体（$DSH_HOME/profiles/<名字>/node_modules/dsh-bili-whale），换版本后想退回去时用。
 *               恢复时放到 $DESK_FISH_HOME/restored/whale-plugin/，绝不写回 DSH 里（免得新旧两版的文件混在一起）。
 *   根上一个 manifest.json（版本、时间、机器、来源目录、每个文件的大小 / 修改时间 / sha256、脱敏了哪些键、排除了什么、
 *   哪些原样带的文件里有像凭据的内容）和一个给人看的 说明.txt。
 *
 * 硬规矩（白名单之上再过一遍）：
 *   - 文件名匹配 /credential|cookie|secret|token|password|\.env$|\.key$/i 的一律不带，记进 manifest 的 excluded（带原因）。
 *   - *.json 入包前脱敏：递归删掉键名匹配 /cookie|sessdata|bili_jct|buvid|token|secret|password|apikey|api_key|credential/i
 *     的字段（preferences.like、night.windows、persona 这些不受影响），删了哪些键路径记进 redacted；一个键都没删的文件
 *     原字节不动，sha256 和原文件一致。删过的会重新序列化（缩进、换行、BOM 照原样；超过 2^53 的整数会变）。
 *   - 入包前再扫一遍文本：SESSDATA= / bili_jct= 的值、sk- / AIza / ghp_ 开头的长串这类明显凭据，发现就整个文件不带、
 *     记进 excluded，不静默。
 *   - 例外是「原样带」的 whale-life、她的会话、附件：删一个键或丢一个文件它们就打不开了（1.x 的 checkpoint.json 有摘要，
 *     对不上就拒绝读写）。所以一个字节都不改，只扫描；扫到像凭据的内容就记进 manifest 的 sensitive，并在输出里大声说。
 *     会话是分帧的 zstd，逐帧解开来扫。
 *   - whale-life 的每个账号目录、每个会话目录各算「一份」：读完再核对一遍没有变过，变过就重读；恢复时也按份来，
 *     目标已有这一份就整份跳过，不会把新旧两份拼在一起。
 *   - 单个文件超过 256MB 跳过并记原因；总量超过 2GB 报错退出（不做 zip64）。
 *   - 输出里只给路径和键名，从不打印值。
 *
 * zip 是自己写的：node:zlib 的 deflateRawSync、CRC-32 查表、本地文件头 + 中央目录 + EOCD，文件名 UTF-8 并打上通用位
 * 标志第 11 位；压不小的条目改用 store。解析器从中央目录读条目，inflateRaw 后校 CRC 和长度。零依赖。
 *
 * 退出码：0 成功 · 1 意外（写失败、校验不过、tailscale 不在…） · 2 用法或参数不对（schedule 在非 Windows 上也是 2） · 3 三处来源一个都不在
 *
 * 出处（都只学做法，没抄代码）：
 *   - juicy-kinoko/dayufish（许可证不明）：「可携带的 AI 记忆包」——灵魂文件只校验不覆盖、清单带 sha256、秘密（.env、private/）不进包。
 *   - HaireXe-d/HaireXe-dsh-bili-whale（MIT）的 backup / restore：按白名单拷贝而不是整目录镜像、恢复只做拷贝不覆盖不删除。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const WIN = process.platform === 'win32'
const HOME = os.homedir()
const SELF = fileURLToPath(import.meta.url)
export const FISH = '啾啾'
export const HOMES = Object.freeze({
  dsh: process.env.DSH_HOME || path.join(HOME, '.dsh'),
  biliAi: process.env.BILI_AI_HOME || process.env.BILI_HOME || path.join(HOME, '.bili-ai'),
  deskFish: process.env.DESK_FISH_HOME || path.join(HOME, '.desk-fish'),
})
const BACKUPS = path.join(HOMES.deskFish, 'backups')
export const MAX_FILE = 256 * 1024 * 1024
export const MAX_TOTAL = 2 * 1024 * 1024 * 1024
export const KEEP_DEFAULT = 14
export const TASK_NAME = 'desk-fish-backup'
export const MANIFEST = 'manifest.json'
export const README = '说明.txt'
export const BACKUP_NAME_RE = /^啾啾-\d{8}-\d{4,6}(?:-\d+)?\.zip$/
const TAILSCALE_WIN = 'C:\\Program Files\\Tailscale\\tailscale.exe'

/** 三个来源：manifest 里的键、zip 里的顶层目录、--home 恢复时的目录名、环境变量 */
export const SOURCES = Object.freeze([
  { key: 'biliAi', dir: 'bili-ai', dot: '.bili-ai', env: 'BILI_AI_HOME' },
  { key: 'dsh', dir: 'dsh', dot: '.dsh', env: 'DSH_HOME' },
  { key: 'deskFish', dir: 'desk-fish', dot: '.desk-fish', env: 'DESK_FISH_HOME' },
])

/**
 * 白名单（相对各自 home 的路径，/ 分隔）。只按它走目录，别的目录（apps/、plugins/…）碰都不碰。
 *   { file }            就这一个文件
 *   { flat, ext }       这个目录下一层，按后缀
 *   { tree, ext? }      整棵树，按后缀（不给后缀就全要）
 *   { top: [ext] }      home 顶层，按后缀
 *   { top: RegExp }     home 顶层，按文件名
 */
export const WHITELIST = Object.freeze({
  biliAi: [
    { top: ['.md', '.json', '.jsonl', '.mjs'] }, { top: /^persona\.md\./ },
    { tree: 'notebooks' }, { tree: 'notebooks-backup' }, { tree: 'stickers' }, { tree: 'ai-share', ext: ['.json'] },
    { tree: 'tools', ext: ['.mjs', '.js', '.md', '.txt', '.json'] },
  ],
  dsh: [
    { top: /^whale-.*\.(md|json|jsonl)$/ }, { file: 'bili-whale.config.json' }, { file: 'video.json' },
    { tree: 'whale-session-archive', ext: ['.json'] },
    { tree: 'whale-work', ext: ['.txt', '.md', '.json', '.mjs', '.py'] }, { tree: 'whale-work/draw' },
    { flat: 'shots/subs', ext: ['.txt'] },
  ],
  deskFish: [
    { file: 'growth.json' }, { file: 'growth-seen.json' }, { file: 'interact.json' }, { file: 'draw.log' }, { file: 'taste-log.jsonl' }, { file: 'recall.log' }, { file: 'weather.json' },
    { flat: 'plans', ext: ['.json'] },
    { flat: 'taste-backups', ext: ['.json'] },
  ],
})
/** bili-whale 没写 whale-session.json 时用的会话 id；0.4.6 的旧对话都在这个会话里，升到 1.x 以后也一直带着 */
export const DEFAULT_SESSION = 'bili-whale'
export const PLUGIN_NAME = 'dsh-bili-whale'
/** 插件本体在 zip 里的顶层目录；恢复到 $DESK_FISH_HOME/restored/ 下面 */
export const PLUGIN_DIR = 'whale-plugin'
/** 能从别的文件重建、或者正在写一半的，不带 */
const LIFE_SKIP_RE = /(^|\/)search(\.build)?\.sqlite(-\w+)?$|\.tmp$/
const SESSION_FILE_RE = /^session(\.v\d+)?\.jsonl(\.zstd)?$/
/** 缓存：几 MB 起、每次都变、丢了会自己重建 */
export const CACHES = Object.freeze(['api-cache.json', 'feed-search-cache.json', 'upload-cache.json', 'picture-uploads.json'])
/** 点名不带的文件（就算白名单碰到也不带；在来源顶层看到也列进 excluded，让人知道故意没带） */
export const NEVER = Object.freeze({
  'credentials.json': 'B 站 cookie 在里面',
  'draw.json': '可能带画图接口的 key',
  'bridge.key': '桥的钥匙，要在本机重新生成',
  'claude.env': 'Claude 登录令牌',
  'image-api.env': '画图接口的 key',
})
export const SECRET_NAME_RE = /credential|cookie|secret|token|password|\.env$|\.key$/i
export const SECRET_KEY_RE = /cookie|sessdata|bili_jct|buvid|token|secret|password|apikey|api_key|credential/i
/** 键名撞上上面的规则、其实不是凭据：claude-task 方案里的 needs_secrets 只记「要哪个 key、干嘛用」，没有值 */
export const SAFE_KEYS = Object.freeze(['needs_secrets'])
/** 文本里一眼就是凭据的形状：发现就整个文件不带 */
export const SECRET_PATTERNS = Object.freeze([
  ['SESSDATA 的值', /\bSESSDATA["']?\s*[=:]\s*["']?[A-Za-z0-9%*_-]{16,}/i],
  ['bili_jct 的值', /\bbili_jct["']?\s*[=:]\s*["']?[0-9a-f]{32}\b/i],
  ['sk- 开头的 key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['AIza 开头的 Google key', /\bAIza[0-9A-Za-z_-]{30,}/],
  ['gh?_ 开头的 GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
])

class BackupError extends Error {
  constructor(msg, code) { super(msg); this.exitCode = code }
}
const fail = (msg, code = 2) => { throw new BackupError(msg, code) }

// ---------- 小工具 ----------
const pad2 = (n) => String(n).padStart(2, '0')
function stamp(d = new Date(), withSeconds = false) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${withSeconds ? pad2(d.getSeconds()) : ''}`
}
function when(d) {
  d = d instanceof Date ? d : new Date(d)
  return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : '?'
}
export function fmtBytes(n) {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB']
  let i = -1
  do { n /= 1024; i++ } while (n >= 1024 && i < units.length - 1)
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const isFile = (p) => { try { return fs.statSync(p).isFile() } catch { return false } }
const isDir = (p) => { try { return fs.statSync(p).isDirectory() } catch { return false } }
function listDir(dir) { try { return fs.readdirSync(dir, { withFileTypes: true }) } catch { return [] } }
/** 整棵树的文件（相对 root 的 / 路径）；软链接不跟 */
function* walkTree(root, rel) {
  for (const d of listDir(path.join(root, ...rel.split('/')))) {
    const r = `${rel}/${d.name}`
    if (d.isDirectory()) yield* walkTree(root, r)
    else if (d.isFile()) yield r
  }
}
/**
 * 删文件。不用 fs.rmSync：Windows 上的 Node 24.13 碰到路径里有中文，不报错也不删（2026-12-25 真机上遇到，unlinkSync 正常）。
 * 返回删掉了没有；本来就不在也算删掉。
 */
export function rmFile(p) {
  try { fs.unlinkSync(p); return true } catch (e) { return e.code === 'ENOENT' }
}
function rmTree(dir) {
  for (const d of listDir(dir)) { const p = path.join(dir, d.name); if (d.isDirectory()) rmTree(p); else rmFile(p) }
  try { fs.rmdirSync(dir) } catch { /* 清不掉就留着 */ }
}
/** 前 8KB 里没有 NUL 就当文本 */
export function looksText(buf) { return !buf.subarray(0, 8192).includes(0) }

// ---------- CRC-32 和 zip（自己写，见文件头） ----------
const CRC_TABLE = new Int32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c
}
export function crc32(buf, crc = 0) {
  crc = ~crc
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return ~crc >>> 0
}
function dosTime(d) {
  if (!(d instanceof Date) || !Number.isFinite(d.getTime()) || d.getFullYear() < 1980) d = new Date(1980, 0, 1)
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
  return { date, time }
}
function fromDos(date, time) {
  return new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2)
}
const SIG_LOCAL = 0x04034b50, SIG_CENTRAL = 0x02014b50, SIG_EOCD = 0x06054b50
const FLAG_UTF8 = 0x0800

/** entries: [{ name, data: Buffer|string, mtime?: Date }] → zip 的 Buffer。名字 UTF-8；压不小的用 store */
export function writeZip(entries) {
  if (entries.length >= 0xffff) throw new Error(`条目太多（${entries.length}），zip 不做 zip64`)
  const chunks = [], centrals = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8')
    if (!name.length || name.length > 0xffff) throw new Error(`条目名不对：${e.name}`)
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data ?? '')
    let method = 8, packed = zlib.deflateRawSync(data, { level: 9 })
    if (packed.length >= data.length) { method = 0; packed = data }
    const crc = crc32(data)
    const { date, time } = dosTime(e.mtime ?? new Date())
    const local = Buffer.alloc(30)
    local.writeUInt32LE(SIG_LOCAL, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(FLAG_UTF8, 6); local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12); local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(SIG_CENTRAL, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(FLAG_UTF8, 8); central.writeUInt16LE(method, 10)
    central.writeUInt16LE(time, 12); central.writeUInt16LE(date, 14); central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28)
    central.writeUInt16LE(0, 30); central.writeUInt16LE(0, 32); central.writeUInt16LE(0, 34); central.writeUInt16LE(0, 36); central.writeUInt32LE(0, 38); central.writeUInt32LE(offset, 42)
    chunks.push(local, name, packed)
    centrals.push(central, name)
    offset += 30 + name.length + packed.length
    if (offset >= 0xffffffff) throw new Error('zip 超过 4GB，不做 zip64')
  }
  const cd = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(SIG_EOCD, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...chunks, cd, eocd])
}

/**
 * 读 zip（整个 Buffer）：从中央目录列条目 → [{ name, size, compressedSize, method, crc32, mtime, isDir, read() }]。
 * read() 解压、校长度和 CRC，不对就抛。
 */
export function readZip(buf) {
  if (buf.length < 22) throw new Error('不是 zip 文件（太短）')
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是 zip 文件（找不到中央目录结尾）')
  const count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOffset = buf.readUInt32LE(eocd + 16)
  if (count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) throw new Error('这是 zip64 的包，这个工具不认')
  if (cdOffset + cdSize > eocd) throw new Error('中央目录坏了（越界）')
  const entries = []
  let p = cdOffset
  for (let i = 0; i < count; i++) {
    if (p + 46 > eocd || buf.readUInt32LE(p) !== SIG_CENTRAL) throw new Error('中央目录坏了')
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10)
    const time = buf.readUInt16LE(p + 12), date = buf.readUInt16LE(p + 14), crc = buf.readUInt32LE(p + 16)
    const csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24)
    const n = buf.readUInt16LE(p + 28), m = buf.readUInt16LE(p + 30), k = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + n).toString(flags & FLAG_UTF8 ? 'utf8' : 'latin1')
    entries.push({
      name, size: usize, compressedSize: csize, method, crc32: crc, mtime: fromDos(date, time), isDir: name.endsWith('/'),
      read() {
        if (local + 30 > buf.length || buf.readUInt32LE(local) !== SIG_LOCAL) throw new Error(`${name}：本地文件头坏了`)
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
        if (start + csize > buf.length) throw new Error(`${name}：数据越界`)
        const packed = buf.subarray(start, start + csize)
        let data
        if (method === 0) data = packed
        else if (method === 8) { try { data = zlib.inflateRawSync(packed) } catch { throw new Error(`${name}：解压失败，数据坏了`) } }
        else throw new Error(`${name}：压缩方法 ${method} 不认识`)
        if (data.length !== usize) throw new Error(`${name}：长度不对（${data.length} ≠ ${usize}）`)
        if (crc32(data) !== crc) throw new Error(`${name}：CRC 不对`)
        return data
      },
    })
    p += 46 + n + m + k
  }
  return entries
}

// ---------- 白名单、排除、脱敏（纯函数） ----------
/** 这条相对路径为什么不能带：返回原因，能带返回 null */
export function shouldExclude(rel) {
  const base = String(rel).split('/').pop()
  if (NEVER[base]) return NEVER[base]
  if (CACHES.includes(base)) return '缓存，丢了会自己重建'
  if (SECRET_NAME_RE.test(rel)) return '文件名像凭据（credential / cookie / secret / token / password / .env / .key）'
  return null
}
/** 递归删掉键名像凭据的字段：返回 { value, keys }，keys 是删掉的键路径（a.b[2].c） */
export function redactJson(value) {
  const keys = []
  const walk = (v, p) => {
    if (Array.isArray(v)) return v.map((x, i) => walk(x, `${p}[${i}]`))
    if (!v || typeof v !== 'object') return v
    const out = {}
    for (const [k, x] of Object.entries(v)) {
      const kp = p ? `${p}.${k}` : k
      if (SECRET_KEY_RE.test(k) && !SAFE_KEYS.includes(k)) { keys.push(kp); continue }
      out[k] = walk(x, kp)
    }
    return out
  }
  return { value: walk(value, ''), keys }
}
/**
 * JSON 文件脱敏：解析不了返回 null（当普通文本）；一个键都没删就原字节不动；删了就按原来的缩进、换行、BOM 重新序列化。
 * 返回 { data, keys }
 */
export function redactJsonText(buf) {
  const raw = buf.toString('utf8')
  const bom = raw.charCodeAt(0) === 0xfeff
  let obj
  try { obj = JSON.parse(bom ? raw.slice(1) : raw) } catch { return null }
  const { value, keys } = redactJson(obj)
  if (!keys.length) return { data: buf, keys }
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const unit = /\n([ \t]+)\S/.exec(raw)?.[1] ?? '  '
  let out = JSON.stringify(value, null, raw.includes('\n') ? unit : 0)
  if (eol === '\r\n') out = out.replace(/\n/g, '\r\n')
  out = (bom ? '\ufeff' : '') + out + (/\n$/.test(raw) ? eol : '')
  return { data: Buffer.from(out, 'utf8'), keys }
}
/** 文本里有没有一眼就是凭据的东西：返回形状的名字，没有返回 null。只返回名字，不返回值 */
export function findSecret(text) {
  for (const [name, re] of SECRET_PATTERNS) if (re.test(text)) return name
  return null
}
/** 按白名单在一个 home 里找候选文件（相对路径，/ 分隔，排好序） */
export function candidates(root, rules) {
  const set = new Set()
  const extOk = (name, ext) => !ext || ext.includes(path.posix.extname(name).toLowerCase())
  for (const r of rules) {
    if (r.file) { if (isFile(path.join(root, r.file))) set.add(r.file) }
    else if (r.flat) { for (const d of listDir(path.join(root, ...r.flat.split('/')))) if (d.isFile() && extOk(d.name, r.ext)) set.add(`${r.flat}/${d.name}`) }
    else if (r.tree) { for (const rel of walkTree(root, r.tree)) if (extOk(rel, r.ext)) set.add(rel) }
    else if (r.top) { for (const d of listDir(root)) if (d.isFile() && (r.top instanceof RegExp ? r.top.test(d.name) : extOk(d.name, r.top))) set.add(d.name) }
  }
  return [...set].sort()
}

/** 她用过的会话 id：whale-session.json、1.x 的 whale-session-<24 位>.json、归档里的，再加默认的 bili-whale */
export function sessionIds(dsh) {
  const ids = new Set([DEFAULT_SESSION])
  const files = listDir(dsh).filter((d) => d.isFile() && /^whale-session(-[a-f0-9]+)?\.json$/.test(d.name)).map((d) => d.name)
  if (isDir(path.join(dsh, 'whale-session-archive'))) for (const rel of walkTree(dsh, 'whale-session-archive')) if (rel.endsWith('.json')) files.push(rel)
  for (const rel of files) {
    let o
    try { o = JSON.parse(fs.readFileSync(path.join(dsh, ...rel.split('/')), 'utf8').replace(/^\ufeff/, '')) } catch { continue }
    for (const id of [o?.id, o?.rotatedFrom]) if (typeof id === 'string' && id) ids.add(id)
  }
  return ids
}
/**
 * 要原样带、而且得成套的目录（相对 DSH_HOME）：whale-life/<账号指纹>、sessions/<工作目录>/<她的会话 id>。
 * 返回 [{ unit, files() }]；files() 每次重新列，按读的先后排好：1.x 先写 checkpoint 再写 state、归档写在它们前面，
 * 所以倒过来读（state → checkpoint → 其余），中途有新提交也不会读出「投影比检查点新」这种它会拒绝的组合。
 */
export function rawUnits(dsh) {
  const units = []
  for (const d of listDir(path.join(dsh, 'whale-life'))) {
    if (!d.isDirectory()) continue
    const unit = `whale-life/${d.name}`
    const rank = (rel) => { const i = ['state.json', 'checkpoint.json'].indexOf(rel.slice(unit.length + 1)); return i < 0 ? 2 : i }
    units.push({ unit, files: () => [...walkTree(dsh, unit)].filter((rel) => !LIFE_SKIP_RE.test(rel)).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1)) })
  }
  const ids = sessionIds(dsh)
  for (const cwd of listDir(path.join(dsh, 'sessions'))) {
    if (!cwd.isDirectory()) continue
    for (const s of listDir(path.join(dsh, 'sessions', cwd.name))) {
      if (!s.isDirectory() || !ids.has(s.name)) continue
      const unit = `sessions/${cwd.name}/${s.name}`
      units.push({ unit, files: () => listDir(path.join(dsh, ...unit.split('/'))).filter((f) => f.isFile() && SESSION_FILE_RE.test(f.name)).map((f) => `${unit}/${f.name}`).sort() })
    }
  }
  return units
}
/** 读一整份，读完再核对列表、大小、修改时间都没变；变了就重读，三次都在变就用最后一次并标 moving */
function readUnit(root, files) {
  const look = () => files().map((rel) => { const st = fs.statSync(path.join(root, ...rel.split('/'))); return { rel, size: st.size, mtimeMs: st.mtimeMs, mtime: st.mtime } })
  const key = (list) => JSON.stringify(list.map((x) => [x.rel, x.size, x.mtimeMs]))
  for (let n = 1; ; n++) {
    try {
      const before = look()
      const out = before.map((x) => ({ ...x, data: x.size > MAX_FILE ? null : fs.readFileSync(path.join(root, ...x.rel.split('/'))) }))
      const same = key(before) === key(look())
      if (same || n >= 3) return { files: out, moving: !same }
    } catch (e) { if (n >= 3 || !['ENOENT', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500 * n)
  }
}
/** 在原样带的文件里找像凭据的东西（只报形状）。.zstd 逐帧解：zstdDecompressSync 只解第一帧，后面的要自己接着来 */
export function scanRaw(rel, data) {
  if (!/\.zstd$/.test(rel)) return looksText(data) ? findSecret(data.toString('utf8')) : null
  if (!zlib.zstdDecompressSync) return '没法检查的内容（这个 Node 不会解 zstd，要 22.15 以上）'
  for (let off = 0; off < data.length;) {
    let r
    let hit
    try { r = zlib.zstdDecompressSync(data.subarray(off), { info: true }); hit = findSecret(r.buffer.toString('utf8')) } catch { return '没法检查的内容（有一段 zstd 解不开）' }
    if (hit) return hit
    if (!r.engine.bytesWritten) break
    off += r.engine.bytesWritten
  }
  return null
}
/** 装在 DSH 各个 profile 里的 bili-whale 插件本体：[{ zipDir, dir, version, profile }] */
export function findPlugins(dsh) {
  const out = []
  for (const d of listDir(path.join(dsh, 'profiles'))) {
    const dir = path.join(dsh, 'profiles', d.name, 'node_modules', PLUGIN_NAME)
    let version
    try { version = String(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version) } catch { continue }
    if (!/^[\w.+-]+$/.test(version)) version = 'unknown'
    out.push({ zipDir: `${PLUGIN_DIR}/${d.name}/${PLUGIN_NAME}-${version}`, dir, version, profile: d.name })
  }
  return out
}

/**
 * 看一遍来源目录，决定带什么（只读）：
 *   { sources: [{ key, dir, dot, env, home, exists }],
 *     files: [{ path, source, from, size, mtime, sha256, data, redacted?, raw? }],   data 是要写进包的字节（脱敏后）
 *     excluded: [{ path, reason }], redacted: [{ path, keys }], sensitive: [{ path, what }], moving: [路径],
 *     plugins: [{ version, profile, … }], sessions: 她的会话份数, totals: { files, bytes } }
 */
export function plan(homes = HOMES) {
  const sources = SOURCES.map((s) => ({ ...s, home: homes[s.key], exists: isDir(homes[s.key]) }))
  const files = [], excluded = [], redacted = [], sensitive = [], moving = []
  const seen = new Set()
  const exclude = (p, reason) => { if (!seen.has(p)) { seen.add(p); excluded.push({ path: p, reason }) } }
  let total = 0
  const count = (size) => { total += size; if (total > MAX_TOTAL) fail(`要备份的东西超过 ${fmtBytes(MAX_TOTAL)}，一个 zip 装不下（不做 zip64）`, 1) }
  const tooBig = (size) => `太大（${fmtBytes(size)}，单个最多 ${fmtBytes(MAX_FILE)}）`
  const addRaw = (zp, source, from, data, mtime) => {
    count(data.length)
    files.push({ path: zp, source, from, size: data.length, mtime: mtime.toISOString(), sha256: sha256(data), data, raw: true })
  }
  for (const s of sources) {
    if (!s.exists) continue
    for (const d of listDir(s.home)) if (d.isFile()) { const why = shouldExclude(d.name); if (why) exclude(`${s.dir}/${d.name}`, why) }
    for (const rel of candidates(s.home, WHITELIST[s.key])) {
      const zp = `${s.dir}/${rel}`
      const why = shouldExclude(rel)
      if (why) { exclude(zp, why); continue }
      const from = path.join(s.home, ...rel.split('/'))
      let st
      try { st = fs.statSync(from) } catch { continue }
      if (st.size > MAX_FILE) { exclude(zp, tooBig(st.size)); continue }
      count(st.size)
      let data = fs.readFileSync(from)
      let keys = []
      if (/\.json$/i.test(rel)) {
        const r = redactJsonText(data)
        if (r) ({ data, keys } = r)
      }
      if (looksText(data)) {
        const hit = findSecret(data.toString('utf8'))
        if (hit) { exclude(zp, `内容里有${hit}，整个文件不带`); continue }
      }
      if (keys.length) redacted.push({ path: zp, keys })
      files.push({ path: zp, source: s.key, from, size: data.length, mtime: st.mtime.toISOString(), sha256: sha256(data), data, ...(keys.length ? { redacted: true, originalSize: st.size } : {}) })
    }
  }
  const dsh = sources.find((s) => s.key === 'dsh')
  let plugins = [], sessions = 0
  if (dsh.exists) {
    const units = rawUnits(dsh.home)
    if (isDir(path.join(dsh.home, 'attachments'))) units.push({ unit: 'attachments', files: () => [...walkTree(dsh.home, 'attachments')].filter((rel) => !/\.tmp$/.test(rel)).sort() })
    for (const u of units) {
      const r = readUnit(dsh.home, u.files)
      if (r.moving) moving.push(`${dsh.dir}/${u.unit}`)
      if (u.unit.startsWith('sessions/') && r.files.length) sessions++
      for (const f of r.files) {
        const zp = `${dsh.dir}/${f.rel}`
        if (!f.data) { exclude(zp, tooBig(f.size)); continue }
        addRaw(zp, 'dsh', path.join(dsh.home, ...f.rel.split('/')), f.data, f.mtime)
        const hit = scanRaw(f.rel, f.data)
        if (hit) sensitive.push({ path: zp, what: hit })
      }
    }
    plugins = findPlugins(dsh.home)
    for (const p of plugins) {
      // 插件是公开的代码，不扫也不按名字排除（它自己就有 credentials.js）；它的依赖不带
      const list = [...walkTree(path.dirname(p.dir), PLUGIN_NAME)].map((r) => r.slice(PLUGIN_NAME.length + 1)).filter((r) => !r.split('/').includes('node_modules')).sort()
      for (const rel of list) { const from = path.join(p.dir, ...rel.split('/')); addRaw(`${p.zipDir}/${rel}`, 'whalePlugin', from, fs.readFileSync(from), fs.statSync(from).mtime) }
    }
  }
  return { sources, files, excluded, redacted, sensitive, moving, plugins, sessions, totals: { files: files.length, bytes: files.reduce((n, f) => n + f.size, 0) } }
}

function buildManifest(p, homes) {
  return {
    version: 1, createdAt: new Date().toISOString(), host: os.hostname(), platform: process.platform, fish: FISH,
    homes: { dsh: homes.dsh, biliAi: homes.biliAi, deskFish: homes.deskFish },
    files: p.files.map(({ data, ...f }) => f),
    redacted: p.redacted, excluded: p.excluded, sensitive: p.sensitive, moving: p.moving, totals: p.totals,
  }
}
function readmeText(m) {
  const lines = [
    `${FISH}的人生备份`,
    '='.repeat(16),
    `这是谁的：${FISH}（dsh-bili-whale 养的 B 站 agent，desk-fish 项目）`,
    `什么时候：${when(m.createdAt)}（本机时间；ISO ${m.createdAt}）`,
    `从哪台机器：${m.host}（${m.platform}）`,
    '来源目录（zip 里的顶层目录 ← 机器上的目录）：',
    `  bili-ai/   ← ${m.homes.biliAi}`,
    `  dsh/       ← ${m.homes.dsh}`,
    `  desk-fish/ ← ${m.homes.deskFish}`,
    `  ${PLUGIN_DIR}/ ← 当时在用的 bili-whale 插件本体（公开代码，留着退回旧版用）`,
    `里面有什么：${m.totals.files} 个文件，共 ${fmtBytes(m.totals.bytes)}。每个文件的大小、修改时间、sha256 在 manifest.json。`,
    '',
    '故意没带：',
    '  - 装凭据的文件一律不带：B 站 cookie（credentials.json）、桥的钥匙（bridge.key）、各种 key（*.env、draw.json）。',
    '  - bili-whale.config.json 带的是脱敏副本：cookie / SESSDATA / bili_jct / token 这类字段删掉了，口味、作息、persona 照旧。',
    '  - 图片、视频、DSH 里和她无关的会话、别的插件、部署的项目（apps/）、临时文件（inbox/、notices/、jobs/）、别的日志。',
  ]
  if (m.sensitive.length) {
    lines.push('⚠ 这几个文件必须原样带，里面有像凭据的内容，所以这份包只放自己的机器上，别发给别人：')
    for (const x of m.sensitive) lines.push(`  ${x.path} —— ${x.what}`)
  }
  if (m.redacted.length) {
    lines.push('脱敏过的文件（删掉的键）：')
    for (const r of m.redacted) lines.push(`  ${r.path}：${r.keys.join('、')}`)
  }
  if (m.excluded.length) {
    lines.push('这次具体排除的：')
    for (const e of m.excluded) lines.push(`  ${e.path} —— ${e.reason}`)
  }
  lines.push(
    '',
    '怎么恢复（新机器装好 Node 22 和 desk-fish 之后，用仓库里的 tools/backup.mjs）：',
    '  node backup.mjs verify <这个 zip>                 先校验',
    '  node backup.mjs restore <这个 zip>                看看会写哪些文件（演练，不写）',
    '  node backup.mjs restore <这个 zip> --go           真写；只写不存在的文件，已有的一律不覆盖',
    '  node backup.mjs restore <这个 zip> --home <目录>  先恢复到别处看看（<目录>/.dsh、.bili-ai、.desk-fish）',
    '恢复后要补做：bili-whale 设置页重新扫码 / 填 cookie；在 Windows 上重新生成 bridge.key 并抄到 Mac；画图和 Claude 的 key 重新放。',
    '',
  )
  return lines.join('\n')
}

// ---------- 参数 ----------
function parseFlags(args, { valued = [], bool = [] } = {}) {
  const out = { _: [] }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (!a.startsWith('--')) { out._.push(a); continue }
    if (bool.includes(a)) { out[a] = true; continue }
    if (!valued.includes(a)) fail(`不认识 ${a}`)
    if (args[i + 1] === undefined) fail(`${a} 后面要跟值`)
    out[a] = args[++i]
  }
  return out
}
function parseKeep(v) {
  if (v === undefined) return KEEP_DEFAULT
  if (!/^\d+$/.test(v) || Number(v) < 1) fail(`--keep 要一个正整数：${v}`)
  return Number(v)
}
function readZipFile(p) {
  if (!p) fail('要给 zip 的路径')
  const abs = path.resolve(p)
  if (!isFile(abs)) fail(`找不到 ${abs}`)
  let entries
  try { entries = readZip(fs.readFileSync(abs)) } catch (e) { fail(`${abs}：${e.message}`, 1) }
  return { abs, entries }
}
function listBackups(dir = BACKUPS) {
  return listDir(dir).filter((d) => d.isFile() && BACKUP_NAME_RE.test(d.name)).map((d) => d.name).sort()
}
/** 只留最新 keep 份 啾啾-*.zip；返回真的删掉了的文件名 */
export function prune(dir, keep) {
  const all = listBackups(dir)
  return all.slice(0, Math.max(0, all.length - keep)).filter((f) => rmFile(path.join(dir, f)))
}
function resolveOut(out) {
  if (out && /\.zip$/i.test(out)) return { file: path.resolve(out), prune: false }
  const dir = out ? path.resolve(out) : BACKUPS
  const now = new Date()
  let file = path.join(dir, `${FISH}-${stamp(now)}.zip`)
  if (fs.existsSync(file)) file = path.join(dir, `${FISH}-${stamp(now, true)}.zip`)
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${FISH}-${stamp(now, true)}-${n}.zip`)
  return { file, prune: true }
}
function noSource(p) {
  return `三处目录一个都不在：${p.sources.map((s) => s.home).join('、')}（${SOURCES.map((s) => s.env).join(' / ')} 对吗？）`
}
function whatLine(p) {
  const n = (re) => p.files.filter((f) => re.test(f.path)).length
  const life = new Set(p.files.map((f) => /^dsh\/whale-life\/[^/]+/.exec(f.path)?.[0]).filter(Boolean)).size
  return `  其中：她的会话 ${p.sessions} 个，长期记忆 ${life ? `${life} 份` : '还没有（bili-whale 1.x 才有）'}，附件 ${n(/^dsh\/attachments\//)} 个，插件 ${p.plugins.map((x) => `${PLUGIN_NAME} ${x.version}`).join('、') || '没找到'}`
}
function warnLines(p, { verb = true } = {}) {
  const lines = []
  if (p.sensitive.length) {
    lines.push('  ⚠ 原样带的文件里有像凭据的内容，这份包只放自己的机器上，别发给别人：')
    for (const x of p.sensitive) lines.push(`    ${x.path} —— ${x.what}`)
  }
  if (p.moving.length) lines.push(`  ⚠ 打包时一直有人在写，可能差最后几句：${p.moving.join('、')}（等她闲下来再打一份更稳）`)
  if (p.redacted.length) {
    lines.push(verb ? '  脱敏（删掉的键）：' : '  会脱敏（删掉的键）：')
    for (const r of p.redacted) lines.push(`    ${r.path}：${r.keys.join('、')}`)
  }
  if (p.excluded.length) {
    lines.push(verb ? '  没带：' : '  不带：')
    for (const e of p.excluded) lines.push(`    ${e.path} —— ${e.reason}`)
  }
  return lines
}

// ---------- 校验（list / verify / restore 共用） ----------
/**
 * 逐条解压校 CRC，再对 manifest：清单里的每个文件都在、sha256 一致；包里多出来的也算问题。
 * 返回 { entries, manifest, problems: [{ path, what }], ok }
 */
export function checkZip(entries) {
  const problems = []
  const byName = new Map()
  const data = new Map()
  for (const e of entries) {
    if (e.isDir) continue
    byName.set(e.name, e)
    try { data.set(e.name, e.read()) } catch (err) { problems.push({ path: e.name, what: err.message.replace(`${e.name}：`, '') }) }
  }
  let manifest = null
  if (!byName.has(MANIFEST)) problems.push({ path: MANIFEST, what: '包里没有清单' })
  else if (data.has(MANIFEST)) {
    try { manifest = JSON.parse(data.get(MANIFEST).toString('utf8')) } catch { problems.push({ path: MANIFEST, what: '清单不是合法 JSON' }) }
    if (manifest && (manifest.version !== 1 || !Array.isArray(manifest.files))) { problems.push({ path: MANIFEST, what: `清单格式不认识（version ${manifest.version}）` }); manifest = null }
  }
  if (manifest) {
    const listed = new Set()
    for (const f of manifest.files) {
      listed.add(f.path)
      if (!byName.has(f.path)) { problems.push({ path: f.path, what: '清单里有，包里没有' }); continue }
      const d = data.get(f.path)
      if (!d) continue
      if (f.size !== d.length) problems.push({ path: f.path, what: `大小不对（${d.length} ≠ 清单 ${f.size}）` })
      else if (f.sha256 !== sha256(d)) problems.push({ path: f.path, what: 'sha256 和清单不一致' })
    }
    for (const name of byName.keys()) if (name !== MANIFEST && name !== README && !listed.has(name)) problems.push({ path: name, what: '包里有，清单里没有' })
  }
  return { entries, manifest, data, problems, ok: problems.length === 0 }
}
const problemsText = (problems) => problems.map((p) => `  ✗ ${p.path}：${p.what}`).join('\n')
/** zip 里的路径拆成安全的段：拒绝绝对路径、..、空段、反斜杠、冒号、控制字符 */
export function safeParts(name) {
  const parts = String(name).split('/')
  if (!parts.length || parts.some((s) => !s || s === '.' || s === '..' || /[\\:\u0000-\u001f]/.test(s))) throw new BackupError(`包里有不安全的路径：${name}`, 1)
  return parts
}

/** zip 路径属于哪一份成套的目录：返回这份占前几段，不属于返回 0 */
export function unitParts(parts) {
  if (parts[0] === 'dsh' && parts[1] === 'whale-life' && parts.length > 3) return 3
  if (parts[0] === 'dsh' && parts[1] === 'sessions' && parts.length > 4) return 4
  if (parts[0] === PLUGIN_DIR && parts.length > 3) return 3
  return 0
}

// ---------- 命令 ----------
function cmdPack(args) {
  const f = parseFlags(args, { valued: ['--out', '--keep', '--send'] })
  if (f._.length) fail(`pack 不认识这些参数：${f._.join(' ')}`)
  const keep = parseKeep(f['--keep'])
  const p = plan()
  if (!p.sources.some((s) => s.exists)) fail(noSource(p), 3)
  const target = resolveOut(f['--out'])
  const manifest = buildManifest(p, HOMES)
  const now = new Date()
  const zip = writeZip([
    { name: MANIFEST, data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n'), mtime: now },
    { name: README, data: Buffer.from(readmeText(manifest)), mtime: now },
    ...p.files.map((x) => ({ name: x.path, data: x.data, mtime: new Date(x.mtime) })),
  ])
  try {
    fs.mkdirSync(path.dirname(target.file), { recursive: true })
    const tmp = `${target.file}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`
    try { fs.writeFileSync(tmp, zip); fs.renameSync(tmp, target.file) } finally { rmFile(tmp) }
  } catch (e) { fail(`写不了 ${target.file}：${e.message}`, 1) }
  const lines = [`✓ 打包好了：${p.totals.files} 个文件，${fmtBytes(p.totals.bytes)}，zip ${fmtBytes(zip.length)} → ${target.file}`]
  lines.push(whatLine(p))
  for (const s of p.sources) if (!s.exists) lines.push(`  注意：${s.home} 不存在，这一处是空的`)
  lines.push(...warnLines(p))
  if (target.prune) {
    const gone = prune(path.dirname(target.file), keep)
    const left = listBackups(path.dirname(target.file)).length
    if (gone.length) lines.push(`  旧备份：删了 ${gone.length} 份，这个目录里留着最新 ${left} 份`)
    if (left > keep) lines.push(`  ⚠ 有 ${left - keep} 份旧备份删不掉（被占用？），这个目录里有 ${left} 份，本来只留 ${keep} 份`)
  }
  console.log(lines.join('\n'))
  if (f['--send']) sendFile(target.file, f['--send'])
}

function cmdList(args) {
  const f = parseFlags(args)
  if (f._.length !== 1) fail('用法：list <zip>')
  const { abs, entries } = readZipFile(f._[0])
  const files = entries.filter((e) => !e.isDir)
  const total = files.reduce((n, e) => n + e.size, 0)
  const lines = [`${path.basename(abs)}：${files.length} 个条目，解开 ${fmtBytes(total)}`]
  for (const e of files) lines.push(`  ${fmtBytes(e.size).padStart(8)}  ${e.name}`)
  console.log(lines.join('\n'))
}

function cmdVerify(args) {
  const f = parseFlags(args)
  if (f._.length !== 1) fail('用法：verify <zip>')
  const { abs, entries } = readZipFile(f._[0])
  const c = checkZip(entries)
  const n = entries.filter((e) => !e.isDir).length
  if (!c.ok) fail(`${path.basename(abs)} 没通过校验（${c.problems.length} 处不对，共 ${n} 个条目）：\n${problemsText(c.problems)}`, 1)
  const m = c.manifest
  console.log(`✓ ${path.basename(abs)} 校验通过：${n} 个条目 CRC 都对，${m.files.length} 个文件 sha256 和清单一致（${when(m.createdAt)} 从 ${m.host} 打的包）`)
}

function cmdRestore(args) {
  const f = parseFlags(args, { valued: ['--home', '--into'], bool: ['--go'] })
  if (f._.length !== 1) fail('用法：restore <zip> [--go] [--home <目录>] [--into <目录>]')
  if (f['--home'] && f['--into']) fail('--home 和 --into 只能选一个')
  const { abs, entries } = readZipFile(f._[0])
  const c = checkZip(entries)
  if (!c.ok) fail(`${path.basename(abs)} 没通过校验，不恢复：\n${problemsText(c.problems)}`, 1)
  const into = f['--into'] ? path.resolve(f['--into']) : null
  const homeRoot = f['--home'] ? path.resolve(f['--home']) : null
  const roots = {}
  for (const s of SOURCES) roots[s.dir] = homeRoot ? path.join(homeRoot, s.dot) : HOMES[s.key]
  roots[PLUGIN_DIR] = path.join(roots['desk-fish'], 'restored', PLUGIN_DIR)
  const items = [], unknown = []
  const units = new Map() // 成套的目录：目标 → 原来有没有。有就整份跳过
  for (const e of entries) {
    if (e.isDir) continue
    const parts = safeParts(e.name)
    let dest
    if (into) dest = path.join(into, ...parts)
    else {
      if (e.name === MANIFEST || e.name === README) continue
      if (!roots[parts[0]] || parts.length < 2) { unknown.push(e.name); continue }
      dest = path.join(roots[parts[0]], ...parts.slice(1))
    }
    const unitLen = into ? 0 : unitParts(parts)
    if (unitLen) {
      const unit = path.join(roots[parts[0]], ...parts.slice(1, unitLen))
      if (!units.has(unit)) units.set(unit, fs.existsSync(unit))
      items.push({ entry: e, dest, exists: units.get(unit), unit })
    } else items.push({ entry: e, dest, exists: fs.existsSync(dest) })
  }
  const go = Boolean(f['--go'])
  const lines = []
  const target = into ? `原样解到 ${into}` : homeRoot ? `恢复到 ${homeRoot} 下的 .bili-ai / .dsh / .desk-fish` : `恢复到 ${SOURCES.map((s) => roots[s.dir]).join('、')}`
  lines.push(`${go ? '' : '[演练] '}${path.basename(abs)}（${when(c.manifest.createdAt)} 从 ${c.manifest.host} 打的包）${target}：`)
  let written = 0, skipped = 0
  const write = (dest, it) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, c.data.get(it.entry.name), { flag: 'wx' })
    try { fs.utimesSync(dest, new Date(), it.entry.mtime) } catch { /* 时间戳设不上不要紧 */ }
  }
  // 成套的先整份写到旁边再改名，中途断了不会留下半份
  for (const [unit, existed] of units) {
    const mine = items.filter((it) => it.unit === unit)
    if (existed) { lines.push(`  = ${unit}  已有这一份，整份跳过（${mine.length} 个文件）`); skipped += mine.length; continue }
    if (go) {
      const tmp = `${unit}.restore-${crypto.randomBytes(3).toString('hex')}`
      try {
        for (const it of mine) write(path.join(tmp, path.relative(unit, it.dest)), it)
        fs.renameSync(tmp, unit)
      } catch (e) {
        rmTree(tmp)
        console.log(lines.join('\n'))
        fail(`写 ${unit} 失败：${e.message}（之前写好的 ${written} 个留着，再跑一次会接着写）`, 1)
      }
    }
    written += mine.length
    lines.push(`  + ${unit}  整份，${mine.length} 个文件，${fmtBytes(mine.reduce((n, it) => n + it.entry.size, 0))}`)
  }
  for (const it of items) {
    if (it.unit) continue
    if (it.exists) { lines.push(`  = ${it.dest}  已有，跳过`); skipped++; continue }
    if (go) {
      try { write(it.dest, it) } catch (e) {
        if (e.code === 'EEXIST') { lines.push(`  = ${it.dest}  已有，跳过`); skipped++; continue }
        console.log(lines.join('\n'))
        fail(`写 ${it.dest} 失败：${e.message}（之前写好的 ${written} 个留着，再跑一次会接着写）`, 1)
      }
    }
    written++
    lines.push(`  + ${it.dest}  ${fmtBytes(it.entry.size)}`)
  }
  for (const u of unknown) lines.push(`  ? ${u}  不认识的顶层目录，跳过`)
  if (go) lines.push(`✓ 写了 ${written} 个文件，跳过 ${skipped} 个已有的${unknown.length ? `，${unknown.length} 个不认识` : ''}。`)
  else lines.push(`会写 ${written} 个文件，跳过 ${skipped} 个已有的${unknown.length ? `，${unknown.length} 个不认识` : ''}。加 --go 才真写（只写不存在的，不覆盖）。`)
  if (go && !into) {
    lines.push(
      '恢复完要补做：',
      '  - 配置是脱敏过的：B 站 cookie 没带，去 bili-whale 设置页重新扫码 / 填 cookie。',
      '  - bridge.key 没带：在 Windows 上重新生成，再抄到 Mac 的 ~/.desk-fish/bridge.key。',
      '  - 画图的 key（image-api.env / draw.json）、Claude 登录令牌（claude.env）也要重新放。',
      `  - bili-whale 插件本体只放到了 ${roots[PLUGIN_DIR]}，没有装进 DSH；要退回旧版见 docs/backup.md「退回旧版 bili-whale」。`,
    )
  }
  console.log(lines.join('\n'))
}

function tailscaleBin() {
  if (process.env.TAILSCALE_BIN) return isFile(process.env.TAILSCALE_BIN) ? process.env.TAILSCALE_BIN : null // 指明了就只认它
  const names = WIN ? ['tailscale.exe', 'tailscale'] : ['tailscale']
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue
    for (const n of names) { const p = path.join(dir, n); if (isFile(p)) return p }
  }
  if (WIN && isFile(TAILSCALE_WIN)) return TAILSCALE_WIN
  return null
}
function runBin(bin, args) {
  const opts = { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
  if (/\.m?js$/i.test(bin)) return spawnSync(process.execPath, [bin, ...args], opts)
  if (WIN && /\.(cmd|bat)$/i.test(bin)) return spawnSync(bin, args.map((a) => `"${a}"`), { ...opts, shell: true })
  return spawnSync(bin, args, opts)
}
function sendFile(zipPath, device) {
  if (!/^[A-Za-z0-9._-]+$/.test(device)) fail(`Tailscale 设备名不对：${device}（字母、数字、. _ -）`)
  const bin = tailscaleBin()
  if (!bin) fail(`找不到 tailscale（PATH 里没有${WIN ? `，${TAILSCALE_WIN} 也没有` : ''}；装了 Tailscale 的话可以用 TAILSCALE_BIN 指定路径）`, 1)
  console.log(`→ ${bin} file cp ${zipPath} ${device}:`)
  const r = runBin(bin, ['file', 'cp', zipPath, `${device}:`])
  if (r.error) fail(`tailscale 跑不起来：${r.error.message}`, 1)
  if (r.stdout?.trim()) console.log(r.stdout.trim().replace(/^/gm, '  '))
  if (r.status !== 0) fail(`tailscale file cp 退出码 ${r.status}${r.stderr?.trim() ? '：' + r.stderr.trim() : ''}（对方设备在线吗？设备名对吗？tailscale status 看看）`, 1)
  console.log(`✓ 已发给 ${device}。到那台机器上跑 tailscale file get ~/Downloads 收下（Mac 上要 Tailscale 的 Taildrop 开着）。`)
}
function cmdSend(args) {
  const f = parseFlags(args, { valued: ['--to'] })
  if (f._.length !== 1) fail('用法：send <zip|latest> --to <Tailscale 设备名>')
  if (!f['--to']) fail('要 --to <Tailscale 设备名>（tailscale status 里的机器名）')
  let zipPath
  if (f._[0] === 'latest') {
    const all = listBackups()
    if (!all.length) fail(`${BACKUPS} 里还没有备份，先 pack`)
    zipPath = path.join(BACKUPS, all[all.length - 1])
  } else {
    zipPath = path.resolve(f._[0])
    if (!isFile(zipPath)) fail(`找不到 ${zipPath}`)
  }
  sendFile(zipPath, f['--to'])
}

const quoteArg = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)
function cmdSchedule(args) {
  const f = parseFlags(args, { valued: ['--at', '--keep'], bool: ['--go'] })
  if (f._.length) fail(`schedule 不认识这些参数：${f._.join(' ')}`)
  const at = f['--at'] ?? '04:30'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) fail(`--at 要 HH:MM（24 小时）：${at}`)
  const keep = parseKeep(f['--keep'])
  const tr = `"${process.execPath}" "${SELF}" pack --keep ${keep}`
  const argv = ['/Create', '/F', '/SC', 'DAILY', '/ST', at, '/TN', TASK_NAME, '/TR', tr]
  const cmdline = `schtasks ${argv.map(quoteArg).join(' ')}`
  if (!WIN) fail(`schedule 只在 Windows 上建计划任务（schtasks），这台是 ${process.platform}，不做。Windows 上会跑：\n  ${cmdline}\n别的系统自己用 cron / launchd 定时跑 pack。`, 2)
  if (!f['--go']) { console.log(`[演练] 会跑：\n  ${cmdline}\n每天 ${at} 打一份，留最新 ${keep} 份。加 --go 才真建。`); return }
  const r = spawnSync('schtasks', argv, { encoding: 'utf8', windowsHide: true })
  if (r.error) fail(`schtasks 跑不起来：${r.error.message}`, 1)
  if (r.status !== 0) fail(`schtasks 退出码 ${r.status}：${((r.stderr || '') + (r.stdout || '')).trim()}`, 1)
  console.log(`✓ 计划任务 ${TASK_NAME} 建好了：每天 ${at} 跑 pack --keep ${keep}。\n  查看：schtasks /Query /TN ${TASK_NAME}   删除：schtasks /Delete /F /TN ${TASK_NAME}`)
}

function cmdDoctor(args) {
  const f = parseFlags(args)
  if (f._.length) fail(`doctor 不认识这些参数：${f._.join(' ')}`)
  const p = plan()
  const lines = ['来源：']
  for (const s of p.sources) {
    const mine = p.files.filter((x) => x.source === s.key)
    lines.push(s.exists
      ? `  ✓ ${s.home}  ${mine.length} 个文件，${fmtBytes(mine.reduce((n, x) => n + x.size, 0))}`
      : `  ✗ ${s.home}  不存在（${s.env} 对吗？）`)
  }
  lines.push(`会带：${p.totals.files} 个文件，${fmtBytes(p.totals.bytes)}`, whatLine(p))
  lines.push(...warnLines(p, { verb: false }))
  const all = listBackups()
  const named = listDir(BACKUPS).filter((d) => d.isFile() && /\.zip$/i.test(d.name) && !all.includes(d.name)).map((d) => d.name).sort()
  if (!all.length) lines.push(`备份目录 ${BACKUPS}：还没有${named.length ? '按日期起名的' : ''}备份`)
  else {
    const last = all[all.length - 1]
    let extra = ''
    try { const st = fs.statSync(path.join(BACKUPS, last)); extra = `，${when(st.mtime)}，${fmtBytes(st.size)}` } catch { /* 不要紧 */ }
    lines.push(`备份目录 ${BACKUPS}：${all.length} 份，最新 ${last}${extra}`)
  }
  if (named.length) lines.push(`  另有自己起名的 ${named.length} 份（不会自动清理）：${named.join('、')}`)
  const ts = tailscaleBin()
  lines.push(`tailscale：${ts ? ts : '找不到（send 用不了；装了的话设 TAILSCALE_BIN）'}`)
  if (WIN) {
    const r = spawnSync('schtasks', ['/Query', '/TN', TASK_NAME], { encoding: 'utf8', windowsHide: true })
    lines.push(`计划任务 ${TASK_NAME}：${r.status === 0 ? '有' : '没有（schedule --go 建一个）'}`)
  }
  console.log(lines.join('\n'))
  if (!p.sources.some((s) => s.exists)) fail(noSource(p), 3)
}

const HELP = `用法：node backup.mjs <命令>
  pack [--out <目录或 .zip>] [--keep N] [--send <设备名>]   打包 ${FISH}的记忆到 backups/，只留最新 N 份（默认 ${KEEP_DEFAULT}）
  list <zip>                                              每条路径和大小
  verify <zip>                                            逐条校 CRC、对 manifest 的 sha256
  restore <zip> [--go] [--home <目录>] [--into <目录>]      默认演练；--go 才写，只写不存在的文件
  send <zip|latest> --to <Tailscale 设备名>                tailscale file cp 发过去
  schedule [--go] [--at 04:30] [--keep N]                 Windows 计划任务，每天打一份
  doctor                                                  三处目录在不在、会带什么、已有几份
规矩：只读原文件；钥匙文件不带，配置脱敏；整段对话在包里，只放自己的机器上；恢复永远不覆盖。`

// 两边都换成真实路径再比：从带符号链接的路径跑（Mac 的 /var/folders）时 argv[1] 和 import.meta.url 对不上，会什么都不做却退出码 0
const realPath = (p) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
const RUN_AS_MAIN = process.argv[1] && realPath(process.argv[1]) === realPath(SELF)
if (RUN_AS_MAIN) {
  const [cmd, ...rest] = process.argv.slice(2)
  const table = { pack: cmdPack, list: cmdList, verify: cmdVerify, restore: cmdRestore, send: cmdSend, schedule: cmdSchedule, doctor: cmdDoctor }
  if (!cmd || cmd === '--help' || cmd === '-h') { console.log(HELP); process.exit(cmd ? 0 : 2) }
  if (!table[cmd]) { console.error(`✗ 不认识的命令：${cmd}\n${HELP}`); process.exit(2) }
  try { table[cmd](rest) } catch (e) {
    console.error('✗ ' + e.message)
    process.exit(e instanceof BackupError ? e.exitCode : 1)
  }
}
