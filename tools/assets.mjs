// 离线工具。清单只记录可恢复资源的路径、长度与摘要，绝不执行资源中的代码。
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const root = process.cwd()
const list = 'assets.manifest.json'
const metadata = new Set(['.git', '.gitattributes', '.gitignore', 'README.md'])
const allowed = [
  /^apps\/widget\/(assets\/room2\/rigs\/[^/]+\.(png|json)|room3d\/scene\/room\.glb)$/,
  /^docs\/(blender\/.+\.(glb|blend|png|webp|jpg|mp4)|blender\/.+\/blender_assets\.cats\.txt|img\/jiujiu-.+\.(png|mp4))$/,
  /^prototypes\/lighthouse\/(studio\/models\/[^/]+\.(glb|json)|studio\/pigment\/[^/]+\.png|art\/[^/]+\.jpg|motion\/studio\/greeting\.json|reflection-data\.mjs)$/,
]

function validate(files) {
  if (!Array.isArray(files) || !files.length) throw Error('空清单或格式错误')
  const seen = new Set()
  for (const { path, bytes, sha256 } of files) {
    if (typeof path !== 'string' || path.split('/').some(p =>
      !/^[\w-][\w.-]*$/.test(p) || p.endsWith('.') || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p)) ||
      !allowed.some(rule => rule.test(path))) throw Error('禁止的资源路径 ' + path)
    if (seen.has(path.toLowerCase())) throw Error('重复路径 ' + path)
    seen.add(path.toLowerCase())
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || typeof sha256 !== 'string' ||
        !/^[0-9a-f]{64}$/.test(sha256)) throw Error('长度或摘要格式错误 ' + path)
  }
  return files
}

// 逐级检查，连断开的链接也拒绝。要求检查、还原期间没有其他进程修改目录。
function inspect(file) {
  const parent = dirname(file)
  if (parent !== file) {
    const dir = inspect(parent)
    if (!dir) return
    if (!dir.isDirectory()) throw Error('上级路径不是目录 ' + parent)
  }
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat && !stat.isFile() && !stat.isDirectory()) throw Error('拒绝链接或特殊文件 ' + file)
  return stat
}

function digest(data) {
  return createHash('sha256').update(data).digest('hex')
}

function generate(source) {
  const files = []
  function walk(dir) {
    for (const name of readdirSync(join(source, dir)).sort()) {
      if ((!dir && metadata.has(name)) || name === '.DS_Store') continue
      const path = dir ? dir + '/' + name : name
      const file = join(source, path)
      if (inspect(file).isDirectory()) walk(path)
      else {
        const data = readFileSync(file)
        files.push({ path, bytes: data.length, sha256: digest(data) })
      }
    }
  }
  walk('')
  console.log(JSON.stringify(validate(files), null, 2))
}

function readChecked(base, entry, optional = false) {
  const file = join(base, entry.path)
  const stat = inspect(file)
  if (!stat && optional) return
  if (!stat?.isFile()) throw Error('缺少文件 ' + entry.path)
  if (stat.size !== entry.bytes) throw Error('长度不符 ' + entry.path)
  const data = readFileSync(file)
  if (digest(data) !== entry.sha256) throw Error('摘要不符 ' + entry.path)
  return data
}

function checkIgnored(files) {
  const input = files.map(f => f.path + '\0').join('')
  const git = (...args) => execFileSync('git', args, { input, encoding: 'utf8' })
  if (git('rev-parse', '--show-prefix').trim() || git('check-ignore', '-z', '--stdin') !== input)
    throw Error('请在公开仓库根目录执行，确保清单中所有资源已被 Git 忽略且未跟踪')
}

function main(command, sourceArg, ...extra) {
  if (extra.length || !['check', 'manifest', 'restore', 'verify'].includes(command) ||
      (command === 'check' && sourceArg) || (['manifest', 'restore'].includes(command) && !sourceArg))
    throw Error('用法 node tools/assets.mjs check | manifest 私库 | verify [目录] | restore 私库')
  const source = resolve(sourceArg || root)
  if (!inspect(source)?.isDirectory()) throw Error('资源目录无效')
  if (command === 'manifest') return generate(source)
  if (!inspect(join(root, list))?.isFile()) throw Error('找不到 ' + list)
  const files = validate(JSON.parse(readFileSync(list, 'utf8')))
  if (command === 'check' || command === 'restore') checkIgnored(files)
  if (command !== 'check') for (const entry of files) readChecked(source, entry)
  if (command === 'restore') {
    const missing = files.filter(entry => !readChecked(root, entry, true))
    for (const entry of missing) {
      const data = readChecked(source, entry)
      const file = join(root, entry.path)
      inspect(file)
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
      writeFileSync(file, data, { flag: 'wx', mode: 0o600 })
      readChecked(root, entry)
    }
    console.log('新增文件 ' + missing.length)
  }
  console.log(command + ' 通过，共 ' + files.length + ' 项')
}

try {
  main(...process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
