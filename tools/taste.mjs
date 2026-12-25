#!/usr/bin/env node
/**
 * taste —— 啾啾自己调口味：改 bili-whale 配置里的 preferences.like，只改这一个字段。
 *
 *   node taste.mjs show                                  现在的口味；标出哪 6 个在当搜索词、24 小时里还能改几处
 *   node taste.mjs change --add "X" [--at N] --drop "Y" --why "理由" [--dry]
 *                                                        一次可以加、删、挪：--add 新词（--at 插到第 N 位），
 *                                                        --add 已有的词再带 --at 就是挪到第 N 位；--add / --drop 可以给多个
 *   node taste.mjs log [--n 10]                          以前改过什么，新的在前
 *   node taste.mjs revert [步数] [--why "…"]             撤回最近几步（默认 1）
 *
 * 规矩：
 *   - 滚动 24 小时最多改 3 处（加、删、挪各算一处）。撤回本身不算，被撤回的那几处照算，免得改了撤、撤了改。
 *   - 必须写理由（至少 4 个字）。每条 1–20 字，最多 30 条；去重不分全半角、大小写、空格。
 *   - 写之前重读文件，只把 preferences.like 那一段原文换掉，其它字节原样不动；tmp + rename 原子写。
 *   - 改前把整份配置备份到 $DESK_FISH_HOME/taste-backups/，留最近 10 份。
 *   - 每次改动记一行到 $DESK_FISH_HOME/taste-log.jsonl：at、改了什么、理由、改前、改后。
 *
 * bili-whale 0.4.6 怎么用这一栏（tools/commands/feed.mjs）：前 6 个各取一个搜索词去 B 站搜，去重后
 * 第 1、3、5 个词按热度（click）、第 2、4、6 个按最新（pubdate）；其余的只用来给标题打分；dislike 读了但不过滤。
 * bili-whale 1.x 换了规则：整条拿去搜（不切词），去重后前 6 个，都按最新；dislike 会过滤标题。show 按装着的版本说。
 * feed 每次都是新进程现读配置，所以改完下次醒来就生效，不用重启 DSH。
 * 已知限制：bili-whale 设置页点「保存」会把整份配置写回去。老大开着设置页时我改了口味，他一保存就盖掉了；
 * 这时 show 会提示「被别处改过」，revert 也会拒绝，重新 change 一次就行。
 *
 * 配置文件：$BILI_WHALE_CONFIG，没设就是 $DSH_HOME/bili-whale.config.json（DSH_HOME 默认 ~/.dsh），和 bili-whale 一样。
 * 退出码：0 成功 · 1 写失败等意外 · 2 用法或参数不对 · 3 配置找不到或读不懂 · 4 超过 24 小时上限 · 5 撤不了（口味被别处改过）
 *
 * 出处（都是 MIT）：
 *   - 「她自己改口味、必须写理由、一天最多 3 条、jsonl 留痕」的做法改写自 nullifyi/dsh-bili-pod
 *     tools/commands/taste.mjs（Copyright (c) 2026 ALTERSSSS, nullifyi）。
 *   - partsOf / searchKeywordOf 照搬 Alterssss/dsh-bili-whale v0.4.6 tools/commands/feed.mjs
 *     （Copyright (c) 2026 ALTERSSSS），show 才能和 feed 算出一样的搜索词。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HOME = os.homedir()
const BASE = process.env.DESK_FISH_HOME || path.join(HOME, '.desk-fish')
const DSH_HOME = process.env.DSH_HOME || path.join(HOME, '.dsh')
const CONFIG = process.env.BILI_WHALE_CONFIG || path.join(DSH_HOME, 'bili-whale.config.json')
const LOG = path.join(BASE, 'taste-log.jsonl')
const BACKUPS = path.join(BASE, 'taste-backups')

export const LIMIT_24H = 3
export const WINDOW_MS = 24 * 60 * 60 * 1000
export const MAX_ITEMS = 30
export const MAX_ITEM_CHARS = 20
export const MIN_WHY_CHARS = 4
export const MAX_WHY_CHARS = 200
export const KEEP_BACKUPS = 10
export const SEARCH_SLOTS = 6
/** 装着的 bili-whale 是不是 1.x：看 $DSH_HOME/profiles/<profile>/node_modules/dsh-bili-whale/package.json，desktop 优先；找不到当 0.x */
export function whaleIsModern(dshHome = DSH_HOME) {
  const root = path.join(dshHome, 'profiles')
  let names = []
  try { names = fs.readdirSync(root).sort((a, b) => (b === 'desktop') - (a === 'desktop')) } catch {}
  for (const name of names) {
    try {
      const { version } = JSON.parse(fs.readFileSync(path.join(root, name, 'node_modules', 'dsh-bili-whale', 'package.json'), 'utf8'))
      return parseInt(version, 10) >= 1
    } catch {}
  }
  return false
}
/** bili-whale 0.4.6 lib/config.mjs 的 DEFAULTS.preferences.like：配置里没写这一栏时 feed 用的就是它 */
export const WHALE_DEFAULT_LIKE = Object.freeze(['AI 工具与插件', '鬼畜与怀旧向剪辑', '猫咪', 'Live2D/模型'])
const BACKUP_RE = /^bili-whale\.config-\d{8}-\d{6}-\d{3}\.json$/

class TasteError extends Error {
  constructor(msg, code) { super(msg); this.exitCode = code }
}
const fail = (msg, code = 2) => { throw new TasteError(msg, code) }

// ---------- 小工具 ----------
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s)
const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const chars = (s) => [...String(s)].length
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
function pad2(n) { return String(n).padStart(2, '0') }
function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}`
}
/** ISO → 本机时间「11-07 21:03」 */
function when(iso) {
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : String(iso)
}

/** 去重用的键：全半角统一（NFKC）、不分大小写、去掉空白。「ＡＩ 工具」和「ai工具」是同一个 */
export function keyOf(s) { return String(s).normalize('NFKC').toLowerCase().replace(/\s+/gu, '') }

/** 整理一条口味：去首尾空白、连续空白并成一个；空的、带换行或控制字符的报错 */
export function tidyItem(raw) {
  const s = String(raw ?? '')
  if (/[\u0000-\u001f\u007f]/.test(s)) fail('口味里不能有换行或控制字符')
  const item = s.replace(/\s+/gu, ' ').trim()
  if (!item) fail('词是空的')
  return item
}
/** 新加的一条：在 tidyItem 之外再管长度、要有字（删、挪已有的不管长度，老大写的长条目也能删） */
export function checkItem(raw) {
  const item = tidyItem(raw)
  const n = chars(item)
  if (n > MAX_ITEM_CHARS) fail(`「${item}」太长了（${n} 字），一条最多 ${MAX_ITEM_CHARS} 字`)
  if (!/[\p{L}\p{N}]/u.test(item)) fail(`「${item}」里没有字`)
  return item
}

// ---------- bili-whale 0.4.6 feed.mjs 的搜索词（照搬，MIT，见文件头） ----------
const JOIN_WORDS = /[\s·,，、/]+|与|和|及|向|的|类/
export function partsOf(p) {
  return [...new Set(String(p).split(JOIN_WORDS).map((x) => x.trim()).filter((x) => x.length >= 2))]
}
export function searchKeywordOf(p) {
  const parts = partsOf(p)
  if (parts.length > 1) return parts[0]
  if (parts.length === 1 && parts[0].length < 4) return parts[0]
  const grams = []
  const all = String(p)
  for (let i = 0; i + 2 <= all.length; i += 1) {
    const bg = all.slice(i, i + 2)
    if (/^[一-龥]{2}$/.test(bg)) grams.push(bg)
  }
  return grams[grams.length - 1] ?? String(p)
}
/** bili-whale 1.1.0 tools/lib/feed-preferences.mjs 的 preferenceSearch（照搬，MIT）：整条拿去搜 */
export function preferenceSearch(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').slice(0, 100)
}

/**
 * 口味 → 每一条在 feed 里怎么用：
 *   { pos, item, keyword, order: 'click' | 'pubdate' }   当搜索词（order 按去重后的词序交替，和 feed 一样）
 *   { pos, item, keyword, sameAs: pos }                  前 6 个里，和前面某条切出来的搜索词一样，不再单独搜
 *   { pos, item, scoreOnly: true }                       第 7 个起，只给标题打分
 * modern（bili-whale 1.x）：整条当搜索词，去重后才数前 6 个，都按最新。
 */
export function searchPlan(like, { modern = false } = {}) {
  const first = new Map()
  let k = 0
  return like.map((item, i) => {
    const pos = i + 1
    if (modern ? k >= SEARCH_SLOTS : i >= SEARCH_SLOTS) return { pos, item, scoreOnly: true }
    const keyword = modern ? preferenceSearch(item) : searchKeywordOf(item)
    if (first.has(keyword)) return { pos, item, keyword, sameAs: first.get(keyword) }
    first.set(keyword, pos)
    return { pos, item, keyword, order: k++ % 2 === 0 && !modern ? 'click' : 'pubdate' }
  })
}
const ORDER_TEXT = { click: '按热度', pubdate: '按最新' }
function planLine(p) {
  if (p.scoreOnly) return `  ${String(p.pos).padStart(2)}. ${p.item}（只给标题打分）`
  if (p.sameAs) return `  ${String(p.pos).padStart(2)}. ${p.item} → 搜「${p.keyword}」，和第 ${p.sameAs} 个重了，不再单独搜`
  return `  ${String(p.pos).padStart(2)}. ${p.item} → 搜「${p.keyword}」，${ORDER_TEXT[p.order]}`
}
function keywordsText(like) {
  return searchPlan(like, { modern: whaleIsModern() }).filter((p) => p.order).map((p) => `${p.keyword}（${ORDER_TEXT[p.order].slice(1)}）`).join(' · ') || '（没有）'
}

// ---------- 改口味（纯函数） ----------
function clampPos(n, max) { return Math.min(max, Math.max(1, n)) }

/**
 * 按顺序执行 ops：[{ op: 'add', item, at? } | { op: 'drop', item }]。
 * 返回 { after, changes }，changes 里每条是 { op: 'add', item, to } / { op: 'drop', item, from } / { op: 'move', item, from, to }。
 * 位置都从 1 数，是做那一步时的位置。不合规矩就抛 TasteError（退出码 2）。
 */
export function applyOps(like, ops) {
  const list = [...like]
  const changes = []
  const touched = new Set()
  for (const op of ops) {
    const item = tidyItem(op.item)
    const key = keyOf(item)
    if (touched.has(key)) fail(`「${item}」一次只能动一下`)
    touched.add(key)
    const at = list.findIndex((x) => keyOf(x) === key)
    if (op.op === 'drop') {
      if (at < 0) fail(`口味里没有「${item}」，删不了`)
      const [old] = list.splice(at, 1)
      changes.push({ op: 'drop', item: old, from: at + 1 })
    } else if (at >= 0) {
      if (op.at == null) fail(`「${list[at]}」已经有了（第 ${at + 1} 位）；想挪位置就加 --at`)
      const [old] = list.splice(at, 1)
      const to = clampPos(op.at, list.length + 1)
      if (to === at + 1) fail(`「${old}」本来就在第 ${to} 位`)
      list.splice(to - 1, 0, old)
      changes.push({ op: 'move', item: old, from: at + 1, to })
    } else {
      checkItem(item)
      const to = op.at == null ? list.length + 1 : clampPos(op.at, list.length + 1)
      list.splice(to - 1, 0, item)
      changes.push({ op: 'add', item, to })
    }
  }
  if (!list.length) fail('口味不能删空，至少留一个')
  if (list.length > MAX_ITEMS && list.length > like.length) fail(`口味最多 ${MAX_ITEMS} 个（现在 ${like.length} 个），先删一个再加`)
  return { after: list, changes }
}

export function describe(changes) {
  return changes.map((c) => (c.op === 'add' ? `加「${c.item}」（第 ${c.to} 位）`
    : c.op === 'drop' ? `删「${c.item}」`
      : `把「${c.item}」从第 ${c.from} 位挪到第 ${c.to} 位`)).join('；')
}

// ---------- 只换 preferences.like 那一段原文 ----------
function skipWs(s, i) { while (i < s.length && ' \t\n\r'.includes(s[i])) i++; return i }
function scanString(s, i) {
  for (i++; i < s.length; i++) {
    if (s[i] === '\\') i++
    else if (s[i] === '"') return i + 1
  }
  throw new Error('字符串没闭合')
}
function scanValue(s, i) {
  i = skipWs(s, i)
  const c = s[i]
  if (c === '"') return scanString(s, i)
  if (c === '{' || c === '[') {
    const close = c === '{' ? '}' : ']'
    i = skipWs(s, i + 1)
    if (s[i] === close) return i + 1
    for (;;) {
      if (c === '{') { i = scanString(s, skipWs(s, i)); i = skipWs(s, i) + 1 }
      i = skipWs(s, scanValue(s, i))
      if (s[i] === ',') { i++; continue }
      if (s[i] === close) return i + 1
      throw new Error('JSON 结构不对')
    }
  }
  while (i < s.length && !',]} \t\n\r'.includes(s[i])) i++
  return i
}
/** 对象 s[i]=='{' 的成员：[{ key, keyStart, valueStart, valueEnd }] */
function members(s, i) {
  const out = []
  i = skipWs(s, i + 1)
  if (s[i] === '}') return out
  for (;;) {
    const keyStart = skipWs(s, i)
    const keyEnd = scanString(s, keyStart)
    const valueStart = skipWs(s, skipWs(s, keyEnd) + 1)
    const valueEnd = scanValue(s, valueStart)
    out.push({ key: JSON.parse(s.slice(keyStart, keyEnd)), keyStart, valueStart, valueEnd })
    i = skipWs(s, valueEnd)
    if (s[i] !== ',') return out
    i++
  }
}
/** 在 JSON 原文里找 preferences.like 的值的位置；没有这一栏返回 null。重复的键取最后一个，和 JSON.parse 一样 */
export function findLikeSpan(text) {
  const start = skipWs(text, text.charCodeAt(0) === 0xfeff ? 1 : 0)
  if (text[start] !== '{') return null
  const prefs = members(text, start).filter((m) => m.key === 'preferences').pop()
  if (!prefs || text[prefs.valueStart] !== '{') return null
  const like = members(text, prefs.valueStart).filter((m) => m.key === 'like').pop()
  return like ? { start: like.valueStart, end: like.valueEnd, keyStart: like.keyStart } : null
}
/**
 * 把 list 写回配置原文：有 preferences.like 就只换那一段（缩进、换行照原样），别的字节一个不动；
 * 没有这一栏才整份重新序列化（缩进、换行符、BOM、末尾换行照原样）。写回后自检：解析出来必须和"原配置只换了 like"一样。
 */
export function rewriteLike(raw, list) {
  const obj = JSON.parse(stripBom(raw))
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const unit = /\n([ \t]+)\S/.exec(raw)?.[1] ?? '  '
  const span = findLikeSpan(raw)
  let out
  if (span) {
    const old = raw.slice(span.start, span.end)
    const items = list.map((x) => JSON.stringify(x))
    let arr
    if (old.includes('\n') || (/^\[\s*\]$/.test(old) && raw.includes('\n'))) {
      const lineStart = raw.lastIndexOf('\n', span.keyStart) + 1
      const keyIndent = /^[ \t]*/.exec(raw.slice(lineStart))[0]
      const elemIndent = /\n([ \t]*)[^\s\]]/.exec(old)?.[1] ?? keyIndent + unit
      const closeIndent = /\n([ \t]*)\]$/.exec(old)?.[1] ?? keyIndent
      arr = items.length ? `[${eol}${items.map((x) => elemIndent + x).join(',' + eol)}${eol}${closeIndent}]` : '[]'
    } else {
      arr = `[${items.join(/,\s/.test(old) || !old.includes(',') ? ', ' : ',')}]`
    }
    out = raw.slice(0, span.start) + arr + raw.slice(span.end)
  } else {
    const next = { ...obj, preferences: { ...(obj.preferences ?? {}), like: list } }
    out = JSON.stringify(next, null, raw.includes('\n') ? unit : 0)
    if (eol === '\r\n') out = out.replace(/\n/g, '\r\n')
    out = (raw.charCodeAt(0) === 0xfeff ? '﻿' : '') + out + (/\n$/.test(raw) ? eol : '')
  }
  const expect = { ...obj, preferences: { ...(obj.preferences ?? {}), like: list } }
  if (JSON.stringify(JSON.parse(stripBom(out))) !== JSON.stringify(expect)) throw new Error('写回去的配置自检没通过，没动文件')
  return out
}

// ---------- 读写配置 ----------
function readConfig() {
  let raw
  try { raw = fs.readFileSync(CONFIG, 'utf8') } catch (e) {
    fail(e.code === 'ENOENT' ? `找不到 bili-whale 的配置 ${CONFIG}（DSH_HOME 对吗？）` : `读不了 ${CONFIG}：${e.message}`, 3)
  }
  let obj
  try { obj = JSON.parse(stripBom(raw)) } catch (e) { fail(`${CONFIG} 不是合法 JSON：${e.message}`, 3) }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fail(`${CONFIG} 最外层不是对象`, 3)
  const prefs = obj.preferences
  if (prefs !== undefined && (!prefs || typeof prefs !== 'object' || Array.isArray(prefs))) fail('配置里的 preferences 不是对象，不敢动', 3)
  const like = prefs?.like
  if (like === undefined) return { raw, like: [...WHALE_DEFAULT_LIKE], fromDefault: true, bom: raw.charCodeAt(0) === 0xfeff }
  if (!Array.isArray(like) || like.some((x) => typeof x !== 'string')) fail('配置里的 preferences.like 不是字符串数组，不敢动', 3)
  return { raw, like, fromDefault: false, bom: raw.charCodeAt(0) === 0xfeff, dislike: Array.isArray(prefs?.dislike) ? prefs.dislike : null }
}

function backup(raw) {
  fs.mkdirSync(BACKUPS, { recursive: true })
  let name
  for (;;) {
    name = `bili-whale.config-${stamp()}.json`
    try { fs.writeFileSync(path.join(BACKUPS, name), raw, { flag: 'wx' }); break } catch (e) {
      if (e.code !== 'EEXIST') throw e
      sleep(2)
    }
  }
  const all = fs.readdirSync(BACKUPS).filter((f) => BACKUP_RE.test(f)).sort()
  for (const f of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) fs.rmSync(path.join(BACKUPS, f), { force: true })
  return name
}

function atomicWrite(file, text) {
  let mode
  try { mode = fs.statSync(file).mode & 0o777 } catch { /* 没有就用默认 */ }
  const tmp = `${file}.taste-${process.pid}-${crypto.randomBytes(3).toString('hex')}.tmp`
  fs.writeFileSync(tmp, text, mode ? { mode } : undefined)
  try {
    // Windows 上 DSH 正在读这个文件时 rename 可能 EPERM / EBUSY，等一下再试
    for (let n = 0; ; n++) {
      try { fs.renameSync(tmp, file); return } catch (e) {
        if (n >= 9 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
        sleep(100)
      }
    }
  } finally { fs.rmSync(tmp, { force: true }) }
}

/**
 * 读 → 算 → 写：每次都从刚读到的文件算；写之前再读一遍，期间被别人改过就从头再来（最多 3 次）。
 * compute(like) 返回新的 like（可以抛 TasteError）。返回 { before, after, backup, result }。
 */
function commit(compute) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const snap = readConfig()
    const result = compute(snap.like)
    let text
    try { text = rewriteLike(snap.raw, result.after) } catch (e) { fail(e.message, 1) }
    let now
    try { now = fs.readFileSync(CONFIG, 'utf8') } catch (e) { fail(`读不了 ${CONFIG}：${e.message}`, 3) }
    if (now !== snap.raw) continue
    const name = backup(snap.raw)
    try { atomicWrite(CONFIG, text) } catch (e) { fail(`写配置失败：${e.message}（没改成；备份在 ${path.join(BACKUPS, name)}）`, 1) }
    return { before: snap.like, after: result.after, backup: name, result }
  }
  return fail('配置一直在被别处改，等一会儿再试', 1)
}

// ---------- 日志 ----------
function readLog() {
  let text
  try { text = fs.readFileSync(LOG, 'utf8') } catch { return [] }
  const out = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    try { const r = JSON.parse(line); if (r && typeof r === 'object') out.push(r) } catch { /* 坏行跳过 */ }
  }
  return out
}
function appendLog(row) {
  fs.mkdirSync(BASE, { recursive: true })
  fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n')
}
const changeCount = (r) => (Array.isArray(r.changes) ? r.changes.length : 1)
/** 滚动 24 小时里改了几处（只算 change；被撤回的照算），以及这些记录（旧的在前） */
export function usage24h(rows, now = Date.now()) {
  const recent = rows.filter((r) => r.kind === 'change' && Date.parse(r.at) > now - WINDOW_MS)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return { used: recent.reduce((n, r) => n + changeCount(r), 0), recent }
}
/** 还在生效的改动（没被撤回的 change），旧的在前 */
export function effective(rows) {
  const reverted = new Set(rows.filter((r) => r.kind === 'revert').flatMap((r) => (Array.isArray(r.reverts) ? r.reverts : [])))
  return rows.filter((r) => r.kind === 'change' && r.id && !reverted.has(r.id))
}
const newId = () => crypto.randomBytes(3).toString('hex')

// ---------- 命令 ----------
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
function checkWhy(raw) {
  const why = String(raw ?? '').replace(/\s+/gu, ' ').trim()
  if (!why) fail('要写理由：--why "这几轮看下来的真实原因"')
  if (chars(why) < MIN_WHY_CHARS) fail(`理由太短了，至少 ${MIN_WHY_CHARS} 个字，说清为什么`)
  if (chars(why) > MAX_WHY_CHARS) fail(`理由太长了，${MAX_WHY_CHARS} 字以内`)
  return why
}

function cmdShow(args) {
  parseFlags(args)
  const snap = readConfig()
  const rows = readLog()
  const { used } = usage24h(rows)
  const modern = whaleIsModern()
  const lines = [`我的口味（preferences.like，${snap.like.length} 个；前 ${SEARCH_SLOTS} 个当搜索词，后面的只给标题打分）：`]
  if (snap.fromDefault) lines.push('  （配置里没写这一栏，bili-whale 在用它自带的默认值）')
  lines.push(...searchPlan(snap.like, { modern }).map(planLine))
  if (snap.dislike?.length) lines.push(`不爱看：${snap.dislike.join('、')}（${modern ? 'feed 会按它筛掉标题；这一栏归老大管，我不改' : 'bili-whale 0.4.6 不按它过滤，不用管'}）`)
  lines.push(`24 小时内改了 ${used} 处，还能改 ${Math.max(0, LIMIT_24H - used)} 处。`)
  const last = effective(rows).pop()
  if (last && Array.isArray(last.after) && !sameList(last.after, snap.like)) {
    lines.push(`注意：${when(last.at)} 我改完之后，口味又被别处改过（多半是设置页保存），那次之前的撤不回了。`)
  }
  if (snap.bom) lines.push(`注意：${CONFIG} 开头有 BOM，bili-whale 可能读不了这份配置，跟老大说一声。`)
  console.log(lines.join('\n'))
}

function cmdChange(args) {
  const ops = []
  let why, dry = false
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    const val = () => { if (args[i + 1] === undefined) fail(`${a} 后面要跟值`); return args[++i] }
    if (a === '--add') ops.push({ op: 'add', item: val() })
    else if (a === '--drop') ops.push({ op: 'drop', item: val() })
    else if (a === '--at') {
      const v = val()
      const last = ops[ops.length - 1]
      if (!last || last.op !== 'add' || last.at != null) fail('--at 要紧跟在一个 --add 后面')
      if (!/^\d+$/.test(v) || Number(v) < 1) fail(`--at 要一个从 1 开始的位置：${v}`)
      last.at = Number(v)
    } else if (a === '--why') why = val()
    else if (a === '--dry') dry = true
    else fail(`不认识 ${a}`)
  }
  if (!ops.length) fail('要改什么？用法：change --add "X" [--at N] --drop "Y" --why "理由"')
  if (ops.length > LIMIT_24H) fail(`一次最多改 ${LIMIT_24H} 处，这次给了 ${ops.length} 处`)
  why = checkWhy(why)
  const rows = readLog()
  const { used, recent } = usage24h(rows)
  if (used + ops.length > LIMIT_24H) {
    let over = used + ops.length - LIMIT_24H
    let freeAt = null
    for (const r of recent) { over -= changeCount(r); if (over <= 0) { freeAt = Date.parse(r.at) + WINDOW_MS; break } }
    fail(`24 小时内最多改 ${LIMIT_24H} 处：已经改了 ${used} 处，这次要改 ${ops.length} 处。${freeAt ? `${when(new Date(freeAt).toISOString())} 之后再来。` : ''}`, 4)
  }
  if (dry) {
    const snap = readConfig()
    const { after, changes } = applyOps(snap.like, ops)
    console.log(`[演练] 会${describe(changes)}（没写文件）\n  改完前 ${SEARCH_SLOTS} 个搜索词：${keywordsText(after)}`)
    return
  }
  const done = commit((like) => applyOps(like, ops))
  const id = newId()
  appendLog({ kind: 'change', id, changes: done.result.changes, why, before: done.before, after: done.after, backup: done.backup })
  console.log([
    `✓ 口味改好了（#${id}）：${describe(done.result.changes)}`,
    `  理由：${why}`,
    `  现在前 ${SEARCH_SLOTS} 个搜索词：${keywordsText(done.after)}`,
    `  24 小时内还能改 ${Math.max(0, LIMIT_24H - used - ops.length)} 处。下次醒来就按新口味搜，不用重启；改错了跑 revert。`,
  ].join('\n'))
}

function cmdLog(args) {
  const f = parseFlags(args, { valued: ['--n'] })
  const n = f['--n'] === undefined ? 10 : Number(f['--n'])
  if (!Number.isInteger(n) || n < 1) fail(`--n 要一个正整数：${f['--n']}`)
  const rows = readLog()
  if (!rows.length) { console.log('还没改过口味。'); return }
  const live = new Set(effective(rows).map((r) => r.id))
  const lines = [`口味改动（最近 ${Math.min(n, rows.length)} 次，新的在前）：`]
  for (const r of rows.slice(-n).reverse()) {
    if (r.kind === 'revert') lines.push(`  ${when(r.at)}  #${r.id ?? '?'}  撤回 ${(r.reverts ?? []).map((x) => '#' + x).join('、')}${r.why ? ` —— ${r.why}` : ''}`)
    else if (r.kind === 'change') lines.push(`  ${when(r.at)}  #${r.id ?? '?'}  ${describe(r.changes ?? [])} —— ${r.why ?? ''}${live.has(r.id) ? '' : '（已撤回）'}`)
  }
  lines.push(`24 小时内改了 ${usage24h(rows).used} 处（上限 ${LIMIT_24H}）。`)
  console.log(lines.join('\n'))
}

function cmdRevert(args) {
  const f = parseFlags(args, { valued: ['--why'] })
  if (f._.length > 1) fail('用法：revert [步数] [--why "…"]')
  const steps = f._.length ? Number(f._[0]) : 1
  if (!Number.isInteger(steps) || steps < 1) fail(`步数要一个正整数：${f._[0]}`)
  const why = f['--why'] === undefined ? '' : String(f['--why']).replace(/\s+/gu, ' ').trim().slice(0, MAX_WHY_CHARS)
  const live = effective(readLog())
  if (!live.length) fail('没有能撤回的改动')
  if (steps > live.length) fail(`只有 ${live.length} 步能撤`)
  const picked = live.slice(-steps)
  for (let i = 1; i < picked.length; i++) {
    if (!sameList(picked[i - 1].after, picked[i].before)) {
      fail(`${when(picked[i].at)} 那次之前口味被别处改过，最多只能撤 ${picked.length - i} 步`, 5)
    }
  }
  const newest = picked[picked.length - 1]
  const target = picked[0].before
  if (!Array.isArray(target) || !target.every((x) => typeof x === 'string')) fail('日志里那次的「改前」坏了，撤不了', 1)
  const done = commit((like) => {
    if (!sameList(like, newest.after)) fail(`${when(newest.at)} 我改完之后，口味又被别处改过（多半是设置页保存），撤不了；想改就重新 change`, 5)
    return { after: target }
  })
  const id = newId()
  appendLog({ kind: 'revert', id, reverts: picked.map((r) => r.id), why, before: done.before, after: done.after, backup: done.backup })
  console.log([
    `✓ 撤回了 ${steps} 步（${picked.map((r) => `#${r.id} ${when(r.at)}`).join('、')}），口味回到那之前。`,
    `  现在前 ${SEARCH_SLOTS} 个搜索词：${keywordsText(done.after)}`,
  ].join('\n'))
}

const HELP = `用法：node taste.mjs <命令>
  show                                                    现在的口味，哪 6 个在当搜索词，24 小时还能改几处
  change --add "X" [--at N] --drop "Y" --why "理由" [--dry]   加 / 删 / 挪（已有的词 --add 带 --at 就是挪）
  log [--n 10]                                            以前改过什么
  revert [步数] [--why "…"]                               撤回最近几步
规矩：24 小时最多改 ${LIMIT_24H} 处，必须写理由；只改 preferences.like。`

const RUN_AS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (RUN_AS_MAIN) {
  const [cmd, ...rest] = process.argv.slice(2)
  const table = { show: cmdShow, change: cmdChange, log: cmdLog, revert: cmdRevert }
  if (!cmd || cmd === '--help' || cmd === '-h') { console.log(HELP); process.exit(cmd ? 0 : 2) }
  if (!table[cmd]) { console.error(`✗ 不认识的命令：${cmd}\n${HELP}`); process.exit(2) }
  try { table[cmd](rest) } catch (e) {
    console.error('✗ ' + e.message)
    process.exit(e instanceof TasteError ? e.exitCode : 1)
  }
}
