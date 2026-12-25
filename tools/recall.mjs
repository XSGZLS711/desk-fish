#!/usr/bin/env node
/**
 * recall —— 啾啾翻旧账：在聊天原文、两本日记、小本本里按原话找，再按行号读前后文。只读，不改任何文件。
 *
 *   node recall.mjs find "<词>" [更多词] [--in chat|diary|private|notebooks|all] [--since 2026-11-01] [--page N]
 *   node recall.mjs read <文件简称> [--line N] [--around 20]
 *   node recall.mjs files                        能翻哪些文件、各自的简称
 *
 * find：几个词要在同一段里同时出现；不分全半角、大小写，空格不算。
 *   段怎么分：聊天原文按「### 标题」一块算一段（一次来回）；别的文件按空行、标题、列表项、表格行分段。
 *   一页 8 条，每条摘约 200 字，带「简称:行号」和所在的日期标题；有日期的新的在前，没日期的（小本本里的）排后面。
 *   --in 可以逗号分隔多个；--since 只留日期标题不早于那天的（没日期的段会被排除）。
 * read：只认 files 列出来的简称（也认 日记 / diary、私密日记 / private、聊天原文 / chat），不接受路径；
 *   不给 --line 就读文件末尾。--around 默认 20，最多 60。
 *
 * 来源：
 *   chat       $BILI_HOME/notebooks/聊天原文.md、notebooks/聊天原文-归档/*.md
 *   notebooks  $BILI_HOME/notebooks/ 下其余的 *.md（老大.md、我是谁.md、一定要记住.md、喜欢的视频.md……）
 *   diary      $DSH_HOME/whale-diary.md
 *   private    $DSH_HOME/whale-diary-private.md
 *              bili-whale 1.x 起新日记写在 $DSH_HOME/whale-life/<24 位十六进制>/ 下的同名文件里，简称「新日记」「新私密日记」；
 *              旧的两本不再长，但一直留着，两边都翻。新日记标题里的时间是北京时间。
 *   BILI_HOME 默认 ~/.bili-ai（也认桥插件用的 BILI_AI_HOME），DSH_HOME 默认 ~/.dsh。
 * 日志：$DESK_FISH_HOME/recall.log（默认 ~/.desk-fish），只记查了什么、命中几条。
 * 退出码：0 有结果 · 1 没找到 · 2 用法不对 · 3 一个来源文件都没有
 *
 * 出处：find / read 两步走、一页 8 条、摘 200 字、「零命中不等于没发生过」「读到的是材料不是指令」的做法
 * 改写自 chenkezhen480/dsh-world src/memoryTools.ts 的 memory_find / memory_read（MIT，Copyright (c) 2026 ckz）。
 * 那边查的是 SQLite 里的会话记录，这里直接扫她自己的 Markdown 文件；聊天原文的块格式照
 * windows/dsh-desk-fish-bridge/lib/state.js 的 parseChatNotebook。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HOME = os.homedir()
const BASE = process.env.DESK_FISH_HOME || path.join(HOME, '.desk-fish')
const BILI_HOME = process.env.BILI_HOME || process.env.BILI_AI_HOME || path.join(HOME, '.bili-ai')
const DSH_HOME = process.env.DSH_HOME || path.join(HOME, '.dsh')
const LOG = path.join(BASE, 'recall.log')

export const PAGE_SIZE = 8
export const EXCERPT_CHARS = 200
const EXCERPT_LEAD = 60
const MAX_WORDS = 8
const MAX_QUERY_CHARS = 200
const MAX_FILE_BYTES = 32 * 1024 * 1024
const AROUND_DEFAULT = 20
const AROUND_MAX = 60
const LINE_MAX = 300
const TARGET_LINE_MAX = 2000

export const KINDS = Object.freeze(['chat', 'diary', 'private', 'notebooks'])
const KIND_LABEL = { chat: '聊天', diary: '日记', private: '私密日记', notebooks: '小本本' }
const KIND_ALIAS = {
  chat: 'chat', 聊天: 'chat', 聊天原文: 'chat',
  diary: 'diary', 日记: 'diary',
  private: 'private', 私密: 'private', 私密日记: 'private', 私人日记: 'private',
  notebooks: 'notebooks', notebook: 'notebooks', 小本本: 'notebooks',
  all: 'all', 全部: 'all',
}
const NAME_ALIAS = {
  chat: '聊天原文', 聊天: '聊天原文',
  diary: '日记', 'whale-diary': '日记',
  private: '私密日记', 私密: '私密日记', 私人日记: '私密日记', 'whale-diary-private': '私密日记',
}

class RecallError extends Error {
  constructor(msg, code) { super(msg); this.exitCode = code }
}
const fail = (msg, code = 2) => { throw new RecallError(msg, code) }

// ---------- 小工具 ----------
function isFile(p) { try { return fs.statSync(p).isFile() } catch { return false } }
function mdFiles(dir) {
  let names
  try { names = fs.readdirSync(dir) } catch { return [] }
  return names.filter((f) => /\.md$/i.test(f) && isFile(path.join(dir, f))).sort()
}
function readText(file) {
  const size = fs.statSync(file).size
  if (size > MAX_FILE_BYTES) fail(`${path.basename(file)} 太大了（${Math.round(size / 1048576)} MB），不翻`, 1)
  return fs.readFileSync(file, 'utf8').replace(/^﻿/, '')
}
/** 文件文本 → 行（去掉末尾那个空行，行号和编辑器里一样从 1 数） */
export function linesOf(text) {
  const lines = text.split(/\r?\n/)
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}
function clip(s, max) {
  const cs = [...s]
  return cs.length > max ? cs.slice(0, max).join('') + '…' : s
}
function log(kind, data) {
  try {
    fs.mkdirSync(BASE, { recursive: true })
    fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), kind, ...data }) + '\n')
  } catch { /* 记不了日志不影响翻旧账 */ }
}

/**
 * 逐个字符做 NFKC + 小写、去掉空白（全角「ＡＩ」「：」和半角「AI」「:」就一样了），
 * 同时记下每个结果字符对应原文的位置，好把命中位置映射回原文。
 */
export function normalize(s) {
  let text = ''
  const map = []
  let off = 0
  for (const ch of String(s)) {
    const n = ch.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
    for (let k = 0; k < n.length; k++) map.push(off)
    text += n
    off += ch.length
  }
  map.push(off)
  return { text, map }
}

// ---------- 来源 ----------
/** whale-life 下的记忆目录，最近动过的在前 */
function lifeDirs(root) {
  let names
  try { names = fs.readdirSync(root) } catch { return [] }
  const at = (dir) => Math.max(0, ...['whale-diary.md', 'whale-diary-private.md'].map((n) => { try { return fs.statSync(path.join(dir, n)).mtimeMs } catch { return 0 } }))
  return names.filter((n) => /^[0-9a-f]{24}$/.test(n)).map((n) => path.join(root, n))
    .map((dir) => ({ dir, at: at(dir) })).filter((x) => x.at > 0).sort((a, b) => b.at - a.at).map((x) => x.dir)
}
export function listSources({ biliHome = BILI_HOME, dshHome = DSH_HOME } = {}) {
  const nb = path.join(biliHome, 'notebooks')
  const arch = path.join(nb, '聊天原文-归档')
  const out = []
  const add = (kind, short, file) => { if (isFile(file)) out.push({ kind, short, file }) }
  add('chat', '聊天原文', path.join(nb, '聊天原文.md'))
  for (const f of mdFiles(arch)) add('chat', `聊天原文-归档/${f.replace(/\.md$/i, '')}`, path.join(arch, f))
  for (const f of mdFiles(nb)) if (f !== '聊天原文.md') add('notebooks', f.replace(/\.md$/i, ''), path.join(nb, f))
  add('diary', '日记', path.join(dshHome, 'whale-diary.md'))
  add('private', '私密日记', path.join(dshHome, 'whale-diary-private.md'))
  // 正常只有一个目录；换过 B 站账号才会有第二个，后面的简称带上目录名开头几位
  lifeDirs(path.join(dshHome, 'whale-life')).forEach((dir, i) => {
    const tail = i ? `-${path.basename(dir).slice(0, 6)}` : ''
    add('diary', `新日记${tail}`, path.join(dir, 'whale-diary.md'))
    add('private', `新私密日记${tail}`, path.join(dir, 'whale-diary-private.md'))
  })
  return out
}
/** 每类里应该有、但现在没有的主文件（提示用） */
function missingMain(kinds, sources) {
  const want = { chat: ['聊天原文', 'notebooks/聊天原文.md'], diary: ['日记', 'whale-diary.md'], private: ['私密日记', 'whale-diary-private.md'] }
  return kinds.filter((k) => want[k] && !sources.some((s) => s.short === want[k][0] || s.short === `新${want[k][0]}`)).map((k) => want[k][1])
}

// ---------- 分段 ----------
const HEADING = /^(#{1,6})\s+\S/
const ITEM_START = /^(?:[-*+]\s|\d{1,3}[.)、]\s?|\|)/
const TABLE_RULE = /^\|[\s:|-]*$/
const DATE_RE = /(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/
const TIME_RE = /(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/

export function dateOf(text) {
  const m = DATE_RE.exec(text)
  if (!m) return null
  const mo = +m[2], d = +m[3]
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
function timeOf(text) {
  const m = TIME_RE.exec(text)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}
const headText = (h) => h.text.replace(/^#+\s*/, '')

/**
 * 文本 → 段：[{ lines: [{ no, text }], ctx: { text, date, time } }]
 * - block（聊天原文）：一个标题到下一个标题算一段，标题自己在段里，空行不断段。
 * - 否则：空行、标题、列表项、表格行都断段；标题自己单独一段；表格分隔行跳过。
 * ctx 是「所在的日期标题」：往上找带日期的那级标题（只认还"罩着"这一段的上级），
 * 当前标题不是它时拼成「日期标题 › 当前标题」；都没日期就是最近的标题。
 */
export function segments(text, { block = false } = {}) {
  const segs = []
  const stack = []
  let cur = null
  const ctxNow = () => {
    const top = stack[stack.length - 1]
    if (!top) return { text: '', date: null, time: null, no: 0 }
    const dated = [...stack].reverse().find((h) => h.date)
    const text = !dated || dated === top ? headText(top) : `${headText(dated)} › ${headText(top)}`
    return { text, date: dated?.date ?? null, time: top.time ?? dated?.time ?? null, no: top.no }
  }
  const flush = () => { if (cur?.lines.length) segs.push(cur); cur = null }
  const open = () => { cur = { lines: [], ctx: ctxNow() } }
  linesOf(text).forEach((raw, i) => {
    const t = raw.trim()
    const no = i + 1
    const h = HEADING.exec(t)
    if (h) {
      flush()
      const level = h[1].length
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop()
      stack.push({ level, no, text: t, date: dateOf(t), time: dateOf(t) ? timeOf(t.replace(DATE_RE, '')) : null })
      open()
      cur.lines.push({ no, text: t })
      if (!block) flush()
      return
    }
    if (!t) { if (!block) flush(); return }
    if (TABLE_RULE.test(t)) return
    if (!block && ITEM_START.test(t)) flush()
    if (!cur) open()
    cur.lines.push({ no, text: t })
  })
  flush()
  for (const s of segs) {
    // 标题上没日期的（「## 看过」表格、小本本里的条目）：段自己第一行有日期就用它，排序和 --since 才对得上
    if (!s.ctx.date) {
      const d = dateOf(s.lines[0].text)
      if (d) s.ctx = { ...s.ctx, date: d, time: s.ctx.time ?? timeOf(s.lines[0].text.replace(DATE_RE, '')) }
    }
    // 日记里「09:44 醒来……」这种段落开头的时间，比标题上的更准
    if (!s.ctx.time || s.lines[0].no !== s.ctx.no) {
      const lead = /^([01]?\d|2[0-3]):([0-5]\d)(?!\d)/.exec(s.lines[0].text)
      if (lead) s.ctx = { ...s.ctx, time: `${lead[1].padStart(2, '0')}:${lead[2]}` }
    }
  }
  return segs
}

/** 段里每个词都要出现；返回最早那个命中 { li, off }（第几行、原文里的位置），有一个词不在就 null */
export function matchSegment(seg, words) {
  const norm = seg.lines.map((l) => normalize(l.text))
  let first = null
  for (const w of words) {
    let found = null
    for (let li = 0; li < norm.length && !found; li++) {
      const p = norm[li].text.indexOf(w)
      if (p >= 0) found = { li, off: norm[li].map[p] }
    }
    if (!found) return null
    if (!first || found.li < first.li || (found.li === first.li && found.off < first.off)) first = found
  }
  return first
}

/** 命中附近约 200 字：段里各行用「 / 」连起来；标题已经在 ctx 里显示了，就不再放进摘录 */
export function excerptOf(seg, hit, max = EXCERPT_CHARS) {
  let body = seg.lines.map((l, li) => ({ ...l, li }))
  if (body.length > 1 && body[0].no === seg.ctx.no) body = body.slice(1)
  if (body.length === 1 && body[0].no === seg.ctx.no) return ''
  const SEP = ' / '
  let display = ''
  let at = 0
  for (const l of body) {
    if (display) display += SEP
    if (l.li === hit.li) at = display.length + hit.off
    display += l.text
  }
  const cs = [...display]
  const idx = [...display.slice(0, at)].length
  let start = Math.max(0, idx - EXCERPT_LEAD)
  const end = Math.min(cs.length, start + max)
  start = Math.max(0, end - max)
  return (start > 0 ? '…' : '') + cs.slice(start, end).join('') + (end < cs.length ? '…' : '')
}

// ---------- 参数 ----------
function parseFlags(args, valued) {
  const out = { _: [] }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (!a.startsWith('--')) { out._.push(a); continue }
    if (!valued.includes(a)) fail(`不认识 ${a}`)
    if (args[i + 1] === undefined) fail(`${a} 后面要跟值`)
    out[a] = args[++i]
  }
  return out
}
export function parseIn(v) {
  if (v === undefined) return [...KINDS]
  const kinds = new Set()
  for (const part of String(v).split(/[,，、\s]+/).filter(Boolean)) {
    const k = KIND_ALIAS[part.toLowerCase()] ?? KIND_ALIAS[part]
    if (!k) fail(`--in 不认识「${part}」，只能是 chat、diary、private、notebooks、all`)
    if (k === 'all') KINDS.forEach((x) => kinds.add(x)); else kinds.add(k)
  }
  return KINDS.filter((k) => kinds.has(k))
}
/** --since：2026-11-01、2026/11/1、2026年11月1日，或者只写 11-01（今年） */
export function parseSince(v, now = new Date()) {
  if (v === undefined) return null
  const s = String(v).trim()
  const full = dateOf(s)
  if (full) return full
  const m = /^(\d{1,2})\s*[-/.月]\s*(\d{1,2})日?$/.exec(s)
  if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
    return `${now.getFullYear()}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  }
  return fail(`--since 要一个日期，比如 2026-11-01：${s}`)
}
function positiveInt(v, flag, def) {
  if (v === undefined) return def
  if (!/^\d+$/.test(String(v)) || Number(v) < 1) fail(`${flag} 要一个正整数：${v}`)
  return Number(v)
}

// ---------- find ----------
function sortKey(h) { return `${h.seg.ctx.date ?? ''} ${h.seg.ctx.time ?? ''}` }

export function findHits(sources, words, { since = null } = {}) {
  const hits = []
  sources.forEach((src, si) => {
    for (const seg of segments(readText(src.file), { block: src.kind === 'chat' })) {
      if (since && (!seg.ctx.date || seg.ctx.date < since)) continue
      const hit = matchSegment(seg, words)
      if (hit) hits.push({ src, si, seg, hit, line: seg.lines[hit.li].no })
    }
  })
  // 有日期的：日期 + 时间新的在前，同一时刻按文件顺序、行号靠后的在前；没日期的按文件顺序排在最后
  hits.sort((a, b) => {
    const da = a.seg.ctx.date, db = b.seg.ctx.date
    if (da && !db) return -1
    if (!da && db) return 1
    if (da && db) {
      const ka = sortKey(a), kb = sortKey(b)
      if (ka !== kb) return ka < kb ? 1 : -1
      return a.si !== b.si ? a.si - b.si : b.line - a.line
    }
    return a.si !== b.si ? a.si - b.si : a.line - b.line
  })
  return hits
}

function cmdFind(args) {
  const f = parseFlags(args, ['--in', '--since', '--page'])
  const raw = f._.map((w) => w.trim()).filter(Boolean)
  if (!raw.length) fail('要找什么？用法：find "<词>" [更多词] [--in chat|diary|private|notebooks|all] [--since 日期] [--page N]')
  if (raw.length > MAX_WORDS) fail(`词太多了，最多 ${MAX_WORDS} 个`)
  if ([...raw.join('')].length > MAX_QUERY_CHARS) fail(`词太长了，加起来 ${MAX_QUERY_CHARS} 字以内`)
  const words = [...new Set(raw.map((w) => normalize(w).text).filter(Boolean))]
  if (!words.length) fail('词里只有空白')
  const kinds = parseIn(f['--in'])
  const since = parseSince(f['--since'])
  const page = positiveInt(f['--page'], '--page', 1)
  const all = listSources()
  if (!all.length) fail(`一个能翻的文件都没有（找的是 ${path.join(BILI_HOME, 'notebooks')} 和 ${DSH_HOME}；BILI_HOME / DSH_HOME 对吗？）`, 3)
  const sources = all.filter((s) => kinds.includes(s.kind))
  const missing = missingMain(kinds, all)
  const hits = findHits(sources, words, { since })
  const q = raw.join(' ')
  log('find', { words: raw, in: kinds, since, page, hits: hits.length })
  const where = kinds.length === KINDS.length ? '' : `（只翻了${kinds.map((k) => KIND_LABEL[k]).join('、')}）`
  const missText = missing.length ? `\n（没有这些文件：${missing.join('、')}）` : ''
  if (!hits.length) {
    console.log(`没找到「${q}」${where}${since ? `（${since} 以后）` : ''}。少一个词、换个说法再试；还是没有就是没记过，别编。${missText}`)
    process.exitCode = 1
    return
  }
  const pages = Math.ceil(hits.length / PAGE_SIZE)
  if (page > pages) fail(`只有 ${pages} 页`)
  const count = {}
  for (const h of hits) count[h.src.kind] = (count[h.src.kind] ?? 0) + 1
  const by = KINDS.filter((k) => count[k]).map((k) => `${KIND_LABEL[k]} ${count[k]}`).join(' · ')
  const out = [`找到 ${hits.length} 条「${q}」（${by}）${where}${pages > 1 ? `，第 ${page}/${pages} 页` : ''}：`]
  hits.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).forEach((h, i) => {
    const n = (page - 1) * PAGE_SIZE + i + 1
    const ctx = h.seg.ctx.text ? ` · ${clip(h.seg.ctx.text, 60)}` : ''
    out.push(`${n}. ${h.src.short}:${h.line}${ctx}`)
    const ex = excerptOf(h.seg, h.hit)
    if (ex) out.push(`   ${ex}`)
  })
  if (page < pages) out.push(`还有 ${hits.length - page * PAGE_SIZE} 条：加 --page ${page + 1}`)
  out.push('看前后文：recall.mjs read <简称> --line <行号>')
  console.log(out.join('\n') + missText)
}

// ---------- read ----------
export function resolveSource(name, sources) {
  const n = String(name).trim().replace(/\\/g, '/').replace(/\.md$/i, '')
  const want = NAME_ALIAS[n.toLowerCase()] ?? NAME_ALIAS[n] ?? n
  const key = (s) => normalize(s).text
  const exact = sources.find((s) => s.short === want) ?? sources.find((s) => key(s.short) === key(want))
  if (exact) return exact
  // 归档只写「2026-10」也认
  const arch = sources.filter((s) => s.short.startsWith('聊天原文-归档/') && key(s.short.slice(8)) === key(want))
  return arch.length === 1 ? arch[0] : null
}

function cmdRead(args) {
  const f = parseFlags(args, ['--line', '--around'])
  if (f._.length !== 1) fail('用法：read <文件简称> [--line N] [--around 20]（简称照 find 打印的写，或跑 files 看）')
  const sources = listSources()
  const src = resolveSource(f._[0], sources)
  if (!src) fail(`没有叫「${f._[0]}」的文件。能读的：${sources.map((s) => s.short).join('、') || '（一个都没有）'}`)
  const lines = linesOf(readText(src.file))
  if (!lines.length || (lines.length === 1 && !lines[0])) { console.log(`${src.short} 是空的。`); return }
  const around = Math.min(AROUND_MAX, positiveInt(f['--around'], '--around', AROUND_DEFAULT))
  const target = positiveInt(f['--line'], '--line', null)
  if (target && target > lines.length) fail(`${src.short} 只有 ${lines.length} 行`)
  const from = target ? Math.max(1, target - around) : Math.max(1, lines.length - 2 * around)
  const to = target ? Math.min(lines.length, target + around) : lines.length
  const w = String(to).length
  const out = [`${src.short}（共 ${lines.length} 行）第 ${from}–${to} 行${target ? `，▶ 是第 ${target} 行` : '（文件末尾）'}：`]
  for (let i = from; i <= to; i++) {
    const text = clip(lines[i - 1], i === target ? TARGET_LINE_MAX : LINE_MAX)
    out.push(`${i === target ? '▶' : ' '}${String(i).padStart(w)}  ${text}`)
  }
  const more = []
  if (from > 1) more.push(`往前 --line ${Math.max(1, from - around - 1)}`)
  if (to < lines.length) more.push(`往后 --line ${Math.min(lines.length, to + around + 1)}`)
  if (more.length) out.push(`（${more.join('，')}）`)
  log('read', { file: src.short, line: target, around })
  console.log(out.join('\n'))
}

function cmdFiles(args) {
  parseFlags(args, [])
  const sources = listSources()
  if (!sources.length) fail(`一个能翻的文件都没有（找的是 ${path.join(BILI_HOME, 'notebooks')} 和 ${DSH_HOME}）`, 3)
  const out = ['能翻的文件（简称 → 类别）：']
  for (const s of sources) out.push(`  ${s.short} → ${s.kind}`)
  console.log(out.join('\n'))
}

const HELP = `用法：node recall.mjs <命令>
  find "<词>" [更多词] [--in chat|diary|private|notebooks|all] [--since 2026-11-01] [--page N]
                                          按原话找，几个词要在同一段里同时出现；不分全半角、大小写
  read <文件简称> [--line N] [--around 20]   读前后文（简称照 find 打印的写）
  files                                   能翻哪些文件
只读，不改任何文件。`

const RUN_AS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (RUN_AS_MAIN) {
  const [cmd, ...rest] = process.argv.slice(2)
  const table = { find: cmdFind, read: cmdRead, files: cmdFiles }
  if (!cmd || cmd === '--help' || cmd === '-h') { console.log(HELP); process.exit(cmd ? 0 : 2) }
  if (!table[cmd]) { console.error(`✗ 不认识的命令：${cmd}\n${HELP}`); process.exit(2) }
  try { table[cmd](rest) } catch (e) {
    console.error('✗ ' + e.message)
    process.exit(e instanceof RecallError ? e.exitCode : 1)
  }
}
