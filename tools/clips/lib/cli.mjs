/** anim.mjs / fake.mjs 共用的命令行小工具：解析参数、报错、工作目录。 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

export const CLIPS_TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const WORK_DIR = path.join(CLIPS_TOOL_DIR, 'work')
export const REPO_ROOT = path.resolve(CLIPS_TOOL_DIR, '..', '..')
export const WIDGET_DIR = path.join(REPO_ROOT, 'apps', 'widget')

/** 用 node:util 的 parseArgs；不认识的选项报中文错。 */
export function parse(argv, options) {
  try {
    return parseArgs({ args: argv, options, allowPositionals: true, strict: true })
  } catch (err) {
    const m = /Unknown option '([^']+)'/.exec(err.message)
    throw new Error(m ? `不认识的选项 ${m[1]}` : `参数不对：${err.message}`)
  }
}

/** 选项值转数字，并检查范围。 */
export function number(value, name, { min = -Infinity, max = Infinity, fallback } = {}) {
  if (value == null) return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} 要是 ${min}~${max} 之间的数：${value}`)
  return n
}

/** 相对仓库根目录的路径（打印用，短一点）。 */
export function rel(file) {
  const r = path.relative(process.cwd(), file)
  return r && !r.startsWith('..') ? r : file
}

/** 跑 main，出错打印一行中文、退出码 1。 */
export function runMain(tag, main) {
  Promise.resolve().then(() => main(process.argv.slice(2))).then((code) => { process.exitCode = code ?? 0 }, (err) => {
    console.error(`[${tag}] ${err?.message || err}`)
    if (process.env.DESK_FISH_DEBUG) console.error(err?.stack)
    process.exitCode = 1
  })
}

export const say = (tag) => (...parts) => console.log(`[${tag}] ${parts.join(' ')}`)
export const fmt = (n, digits = 3) => (Number.isFinite(n) ? n.toFixed(digits) : String(n))
