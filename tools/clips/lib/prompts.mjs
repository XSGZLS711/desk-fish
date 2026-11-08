/**
 * 从 tools/clips/prompts/*.md 拼出一段给视频模型的提示词：「通用规则」+ 用到的姿势/锚点描述 + 这一段。
 * md 的约定：每段一个 `## 标题`；房间的段标题是 `A → B`（也认 `A -> B`），挂件的是动画名；「锚点」「姿势」两段是 `- 名：描述` 的列表。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const PROMPTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prompts')

/** `## 标题` → 正文（去掉首尾空行）。 */
export function sections(md) {
  const out = new Map()
  let title = null, lines = []
  const flush = () => { if (title != null) out.set(title, lines.join('\n').trim()) }
  for (const line of String(md).split('\n')) {
    const m = /^##\s+(.+?)\s*$/.exec(line)
    if (m) { flush(); title = m[1].replace(/\s*->\s*/, ' → '); lines = [] } else if (title != null) lines.push(line)
  }
  flush()
  return out
}

/** `- 名：描述` 列表 → Map。 */
export function listItems(body = '') {
  const out = new Map()
  for (const line of body.split('\n')) {
    const m = /^-\s*([\w.-]+)\s*[：:]\s*(.+)$/.exec(line.trim())
    if (m) out.set(m[1], m[2].trim())
  }
  return out
}

function fill(text, values) { return text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all) }

/** 段落里 `>` 开头的行是给人看的备注：拆出来，不进提示词。 */
export function splitNotes(body = '') {
  const notes = [], lines = []
  for (const line of body.split('\n')) {
    const m = /^>\s?(.*)$/.exec(line)
    if (m) notes.push(m[1].replace(/^备注[：:]\s*/, '').trim())
    else lines.push(line)
  }
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), notes: notes.filter(Boolean) }
}

function load(name) { return sections(fs.readFileSync(path.join(PROMPTS_DIR, name), 'utf8')) }

/**
 * 房间过渡片 A → B 的提示词。
 * @returns {{ text: string, custom: boolean, notes: string[] }} custom：md 里有这一对的专门一段（否则用「其它组合」）；notes：段里给人看的备注
 */
export function roomPrompt(from, to, md = null) {
  const s = md ? sections(md) : load('room.md')
  const anchors = new Map([...listItems(s.get('锚点')), ...listItems(s.get('站位'))]) // 站位：<锚点>.stand
  const A = anchors.get(from) ?? `她在 ${from}`, B = anchors.get(to) ?? `她在 ${to}`
  const key = `${from} → ${to}`
  const raw = s.get(key) ?? s.get('其它组合')
  if (!raw) throw new Error('prompts/room.md 里没有「其它组合」这一段')
  const { text: body, notes } = splitNotes(raw)
  const text = [`# 房间过渡片：${key}`, '', s.get('通用规则') ?? '', '', `首帧图：first.png（${A}）`, `尾帧图：last.png（${B}）`, '', fill(body, { A, B })].join('\n')
  return { text: `${text.trim()}\n`, custom: s.has(key), notes }
}

/**
 * 挂件动画的提示词（spec 来自 sprites.mjs 的 animSpec）。
 * @returns {{ text: string, notes: string[] }}
 */
export function animPrompt(spec, md = null) {
  const s = md ? sections(md) : load('widget.md')
  if (!s.get(spec.name)) throw new Error(`prompts/widget.md 里没有「${spec.name}」这一段`)
  const { text: body, notes } = splitNotes(s.get(spec.name))
  const poses = listItems(s.get('姿势'))
  const start = poses.get(spec.start) ?? spec.start, end = poses.get(spec.end) ?? spec.end
  const frames = spec.start === spec.end ? [`首帧图 = 尾帧图：first.png / last.png（${start}）`] : [`首帧图：first.png（${start}）`, `尾帧图：last.png（${end}）`]
  const text = [`# 挂件动画：${spec.name}`, '', s.get('通用规则') ?? '', '', ...frames, '', fill(body, { start, end })].join('\n')
  return { text: `${text.trim()}\n`, notes }
}
