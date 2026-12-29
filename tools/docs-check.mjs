#!/usr/bin/env node
/**
 * 查入口文档：AGENTS.md、STATUS.md 各不超过 150 行，里面的本地链接和 #标题 都要对得上。
 * npm run check 会跑它。只认 Git 里登记的文件，本机多出来的不算；私有素材按 assets.manifest.json 认。
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DOCS = ['AGENTS.md', 'STATUS.md']
export const MAX_LINES = 150

const withoutCode = text => text.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '')

/** 标题 → GitHub 的 #锚点，重名的依次加 -1、-2 */
export function anchors(text) {
  const seen = new Map()
  return new Set([...withoutCode(text).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)].map(([, title]) => {
    const slug = title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-')
    const n = seen.get(slug) ?? 0
    seen.set(slug, n + 1)
    return n ? `${slug}-${n}` : slug
  }))
}

/** 查一份文档，返回问题列表。files 是认得的文件（相对仓库根，用 / 分隔），read 读其中一份。 */
export function checkDoc(name, { files, read, max = MAX_LINES }) {
  if (!files.has(name)) return [`${name}：文件不在 Git 里`]
  const text = read(name)
  const lines = text.replace(/\n$/, '').split('\n').length
  const problems = lines > max ? [`${name}：${lines} 行，超过 ${max} 行，先精简再加新内容`] : []
  const body = withoutCode(text).replace(/`[^`\n]*`/g, '')
  for (const [, raw] of body.matchAll(/\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)) {
    if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(raw)) continue
    const [file, hash] = raw.split('#').map(decodeURIComponent)
    const target = file ? path.posix.join(path.posix.dirname(name), file).replace(/\/$/, '') : name
    const isDir = [...files].some(f => f.startsWith(`${target}/`))
    if (!files.has(target) && !isDir) problems.push(`${name}：链接 ${raw} 找不到文件`)
    else if (hash && target.endsWith('.md') && !anchors(read(target)).has(hash)) problems.push(`${name}：链接 ${raw} 找不到这个标题`)
  }
  return problems
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const read = name => fs.readFileSync(path.join(root, name), 'utf8')
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0')
  const files = new Set([...tracked.filter(f => f && fs.existsSync(path.join(root, f))), ...JSON.parse(read('assets.manifest.json')).map(f => f.path)])
  const problems = DOCS.flatMap(name => checkDoc(name, { files, read }))
  for (const p of problems) console.error(p)
  process.exitCode = problems.length ? 1 : 0
}
