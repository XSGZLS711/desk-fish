/**
 * dsh-desk-fish-bridge 的「她住在哪」：装的是哪一版 bili-whale，她现在用哪几个会话，记的事放在哪。只读，不改她的任何文件。
 * 测试：tests/bridge-whale.test.mjs。
 *
 * bili-whale 0.x：只有一个会话，id 在 $DSH_HOME/whale-session.json；做过的事记在 whale-log.jsonl 和两本日记里。
 * bili-whale 1.x：私信、刷 B 站各用各的会话，每个会话一个指针文件 $DSH_HOME/whale-session-<24 位十六进制>.json；
 *   做过的事记在 $DSH_HOME/whale-life/<指纹>/（checkpoint.json、state.json），新日记也写在那里。
 *   旧的 whale-session.json 原样留着但不再用，所以不能只看它在不在，要先认版本。
 *
 * 指针文件名和指纹的算法照 Alterssss/dsh-bili-whale v1.1.0 的 lib/scoped-delivery.js、tools/lib/life-store.mjs（MIT）。
 * 读不到、读坏了一律降级，不抛错。
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseSession, readTextSafe } from './state.js'

export const PLUGIN_NAME = 'dsh-bili-whale'
/** 版本和配置隔这么久重新看一次（升级、退回之后不用重启桥） */
export const INFO_REFRESH_MS = 3000
/** 认不出版本时，bili-whale 1.x 的心跳文件在这么久以内更新过就算在跑 1.x（它每分钟写一次） */
export const HEARTBEAT_FRESH_MS = 5 * 60 * 1000
/** 除了私信和刷 B 站，再看最近这几个会话（评论、动态任务各开各的） */
export const EXTRA_SESSIONS_MAX = 6
export const EXTRA_SESSIONS_AGE_MS = 24 * 60 * 60 * 1000
const POINTER_RE = /^whale-session-([0-9a-f]{24})\.json$/

function parseObject(text) {
  if (typeof text !== 'string') return null
  try {
    const o = JSON.parse(text.replace(/^\uFEFF/, ''))
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null
  } catch { return null }
}
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex')
const scopeKey = (parts) => sha(JSON.stringify(parts)).slice(0, 24)

/** 私信会话的指针文件名（挂件来的话也进这个会话） */
export function privatePointer(account, owner) { return `whale-session-${scopeKey([account, owner, 'private-main', 'main'])}.json` }
/** 刷 B 站会话的指针文件名 */
export function browsePointer(account, owner) { return `whale-session-${scopeKey([account, owner, 2, 'browse-main', 'main', 'main'])}.json` }
/** 长期记忆目录名 */
export function lifeFingerprint(account, owner) {
  return sha(`${account}|${owner}`.normalize('NFKC').replace(/\s+/g, ' ').trim()).slice(0, 24)
}

/**
 * bili-whale 装在哪、什么版本：$DSH_HOME/profiles/<profile>/node_modules/dsh-bili-whale，desktop 优先。
 * 找不到 → null。dir 是真实路径（link: 装的会解开 junction）。
 */
export function findPlugin(dshHome) {
  const root = path.join(dshHome, 'profiles')
  let names = []
  try { names = fs.readdirSync(root).sort() } catch { return null }
  names = [...names.filter((n) => n === 'desktop'), ...names.filter((n) => n !== 'desktop')]
  for (const name of names) {
    const dir = path.join(root, name, 'node_modules', PLUGIN_NAME)
    const pkg = parseObject(readTextSafe(path.join(dir, 'package.json')))
    if (pkg?.name !== PLUGIN_NAME || typeof pkg.version !== 'string') continue
    let real = dir
    try { real = fs.realpathSync(dir) } catch {}
    return { dir: real, version: pkg.version }
  }
  return null
}

const major = (version) => Number(/^\d+/.exec(String(version ?? ''))?.[0] ?? NaN)
const clean = (v) => String(v ?? '').trim()

/** whale-life 里的一条事件 → 她做的一件事 { kind, at, detail, note, bv? }；不算她做的事 → null。私信和私人日记不带原文。 */
export function lifeEvent(e) {
  if (!e || !Number.isFinite(e.at)) return null
  const at = e.at
  if (e.kind === 'video-read') {
    const bv = /BV[0-9A-Za-z]{10}/.exec(String(e.target ?? ''))?.[0] ?? null
    const title = clean(e.data?.title).slice(0, 60)
    const detail = title ? `看《${title}》` : bv ? `看 ${bv}` : '看视频'
    return { kind: 'watch', at, detail, note: detail, ...(bv ? { bv } : {}) }
  }
  if (e.kind === 'sent') {
    if (e.channel === 'dynamic') return { kind: 'post', at, detail: '发了一条动态', note: '发了一条动态' }
    if (e.channel === 'comment') return { kind: 'reply', at, detail: '写评论', note: '写了一条评论' }
    if (e.channel === 'dm') return { kind: 'reply', at, detail: '回私信', note: '给老大发了私信' }
    return null
  }
  if (e.kind === 'diary') return { kind: 'diary', at, detail: '写日记', note: '写了日记' }
  return null
}

const NEW_DIARY_HEAD = /^##\s+(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})（北京时间）\s*$/
/** 1.x 的日记文本 → [{ at, text }]。标题写的是北京时间，和这台电脑的时区无关。 */
export function parseLifeDiary(text) {
  const out = []
  let cur = null
  const flush = () => { if (cur) out.push({ at: cur.at, text: cur.lines.join(' ').trim() }); cur = null }
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    const m = NEW_DIARY_HEAD.exec(line)
    if (m) {
      flush()
      const at = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`)
      if (Number.isFinite(at)) cur = { at, lines: [] }
      continue
    }
    if (cur && line && !line.startsWith('<!--')) cur.lines.push(line)
  }
  flush()
  return out
}

/**
 * @param {{ dshHome: string, now?: () => number }} options
 */
export function makeWhale({ dshHome, now = Date.now }) {
  let info = null
  let checkedAt = -Infinity
  let eventCache = { sig: null, events: [] }
  const legacyFile = path.join(dshHome, 'whale-session.json')
  const pointer = (name) => parseSession(readTextSafe(path.join(dshHome, name)))

  /** { modern, version, dir, account, owner, lifeDir }；account / owner 没填是空串，lifeDir 就是 null */
  function getInfo() {
    const t = now()
    if (info && t - checkedAt < INFO_REFRESH_MS && t >= checkedAt) return info
    checkedAt = t
    const plugin = findPlugin(dshHome)
    let modern
    if (plugin) modern = major(plugin.version) >= 1
    else {
      const beat = parseObject(readTextSafe(path.join(dshHome, 'whale-scheduler.json')))?.lastTickAt
      const ms = typeof beat === 'string' ? Date.parse(beat) : Number(beat)
      modern = Number.isFinite(ms) && Math.abs(t - ms) < HEARTBEAT_FRESH_MS
    }
    const cfg = parseObject(readTextSafe(process.env.BILI_WHALE_CONFIG || path.join(dshHome, 'bili-whale.config.json')))
    const account = String(cfg?.self?.mid ?? ''), owner = String(cfg?.owner?.mid ?? '')
    info = {
      modern, version: plugin?.version ?? null, dir: plugin?.dir ?? null, account, owner,
      lifeDir: modern && account && owner ? path.join(dshHome, 'whale-life', lifeFingerprint(account, owner)) : null,
    }
    return info
  }

  const legacySession = () => parseSession(readTextSafe(legacyFile))

  /** 跟老大说话的那个会话；1.x 还没建立私信会话 → null */
  function privateSession() {
    const i = getInfo()
    if (!i.modern) return legacySession()
    return i.account && i.owner ? pointer(privatePointer(i.account, i.owner)) : null
  }

  /** 1.x 指针文件里写着的会话 id：私信、刷 B 站在前，其余按最近用过排；0.x → [] */
  function ownSessions() {
    const i = getInfo()
    if (!i.modern) return []
    const main = i.account && i.owner ? [privatePointer(i.account, i.owner), browsePointer(i.account, i.owner)] : []
    let names = []
    try { names = fs.readdirSync(dshHome) } catch {}
    const extra = []
    for (const name of names) {
      if (!POINTER_RE.test(name) || main.includes(name)) continue
      try {
        const { mtimeMs } = fs.statSync(path.join(dshHome, name))
        if (now() - mtimeMs < EXTRA_SESSIONS_AGE_MS) extra.push({ name, mtimeMs })
      } catch {}
    }
    extra.sort((a, b) => b.mtimeMs - a.mtimeMs)
    const ids = [...main, ...extra.slice(0, EXTRA_SESSIONS_MAX).map((x) => x.name)].map(pointer)
    return [...new Set(ids.filter(Boolean))]
  }

  /** 她现在用的全部会话 id：1.x 时旧会话垫底 */
  function sessionIds() {
    return [...new Set([...ownSessions(), legacySession()].filter(Boolean))]
  }

  function stateFile() {
    const dir = getInfo().lifeDir
    if (!dir) return null
    for (const name of ['checkpoint.json', 'state.json']) {
      const file = path.join(dir, name)
      try { const s = fs.statSync(file); if (s.isFile()) return { file, sig: `${file}:${s.mtimeMs}:${s.size}` } } catch {}
    }
    return null
  }

  /** 长期记忆里她做过的事，按时间从早到晚；0.x 或还没有 → [] */
  function events() {
    const f = stateFile()
    if (!f) return []
    if (eventCache.sig === f.sig) return eventCache.events
    const o = parseObject(readTextSafe(f.file))
    const list = Array.isArray(o?.state?.events) ? o.state.events : Array.isArray(o?.events) ? o.events : null
    if (!list) return eventCache.events // 正好写到一半：先用上一次的
    eventCache = { sig: f.sig, events: list.map(lifeEvent).filter(Boolean).sort((a, b) => a.at - b.at) }
    return eventCache.events
  }

  /** 最近一件事，写成 whale-log.jsonl 一行的样子 { at, kind, note }，给 status 的 lastLog 用；没有 → null */
  function lastLog() {
    const e = events().at(-1)
    return e ? { at: new Date(e.at).toISOString(), kind: e.kind, note: e.note } : null
  }

  return {
    info: getInfo, legacySession, privateSession, ownSessions, sessionIds, events, lastLog,
    /** 新日记的位置；0.x → null */
    diaryFiles() {
      const dir = getInfo().lifeDir
      return dir ? { public: path.join(dir, 'whale-diary.md'), private: path.join(dir, 'whale-diary-private.md') } : null
    },
  }
}

/** 两条 { at, kind, note } 取新的那条 */
export function newerLog(a, b) {
  if (!a || !b) return a ?? b ?? null
  return Date.parse(b.at) > Date.parse(a.at) ? b : a
}
