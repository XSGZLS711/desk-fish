#!/usr/bin/env node
/**
 * 命令行：node translate.mjs <pdf> [--skip-translation] [--output <dir>] [--ocr]
 * 进度一行刷新，最后打印输出路径。
 */
import path from 'node:path'
import { translatePdf } from './index.mjs'

const argv = process.argv.slice(2)
const file = argv.find(a => !a.startsWith('--'))
if (!file) { console.error('用法：node translate.mjs <pdf> [--skip-translation] [--output <dir>] [--ocr]'); process.exit(1) }
const skipTranslation = argv.includes('--skip-translation')
const oi = argv.indexOf('--output')
const outputDir = oi >= 0 ? argv[oi + 1] : undefined
const extraArgs = argv.includes('--ocr') ? ['--auto-enable-ocr-workaround'] : []

const ac = new AbortController()
process.on('SIGINT', () => ac.abort())

const isTTY = process.stderr.isTTY
let last = ''
function show(p) {
  const pct = p.percent == null ? '' : ` ${p.percent.toFixed(0)}%`
  const line = `${p.message}${pct}`
  if (line === last) return
  last = line
  if (isTTY) process.stderr.write('\r' + line.padEnd(60))
  else process.stderr.write(line + '\n')
}

try {
  const { outputPath } = await translatePdf(path.resolve(file), { onProgress: show, skipTranslation, outputDir, signal: ac.signal, extraArgs })
  if (isTTY) process.stderr.write('\n')
  console.log(outputPath)
} catch (e) {
  if (isTTY) process.stderr.write('\n')
  console.error('✗ ' + e.message)
  process.exit(1)
}
