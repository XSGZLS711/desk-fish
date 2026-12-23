/**
 * 把挂件打包成独立的 macOS .app（不签名、不做 dmg）。
 *
 *   npm run dist                 # 当前机器的架构（Apple Silicon 是 arm64）
 *   npm run dist -- --arch=x64   # 或 --arch=arm64
 *
 * 做两件事：
 * 1. 把 ../../packages/pdf-translate 复制到 vendor/pdf-translate（进包；main.mjs 优先从这里加载翻译模块）。
 *    BabelDOC 本身不进包，仍然在本机 ~/Projects/Large_Projects/BabelDOC 里由 `uv run` 调用。
 * 2. 调 @electron/packager 打到 dist/啾啾-darwin-<arch>/啾啾.app；Info.plist 加 LSUIElement=true（没有 Dock 图标）。
 *
 * 动画素材跟着 assets/ 整个进包：挂件动画 assets/anim/*.webm（tools/clips/ 做出来的，见 docs/clips.md）。
 * 误放进 assets/ 的源视频（mp4/mov）和没编完的 *.part.webm 不进包；打完核对包里的 .webm 一个不少。
 *
 * 三维素材在私有仓 desk-fish-assets（docs/ASSETS.md）。都在就打三维版，连同灯塔房间的代码一起放进应用并逐个核对；
 * 一个都没有就警告并打只用经典原画的版本；只有一部分多半是没还原完，直接报错，免得悄悄打出降级的包。
 *
 * @electron/packager 只在这里按需 import：CI 不装依赖，只对本文件 `node --check`。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODELS, missingModels } from '../lib/models.mjs'

const WIDGET_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = path.resolve(WIDGET_DIR, '..', '..')
const TRANSLATE_SRC = path.join(REPO_ROOT, 'packages', 'pdf-translate')
const VENDOR_DIR = path.join(WIDGET_DIR, 'vendor')
const TRANSLATE_DST = path.join(VENDOR_DIR, 'pdf-translate')
const OUT_DIR = path.join(WIDGET_DIR, 'dist')
const ICON = path.join(WIDGET_DIR, 'assets', 'icon.icns') // 仓库里暂时没有；放一个进来就会被用上
const APP_NAME = '啾啾'
const BUNDLE_ID = 'com.lucian.desk-fish.widget'
const ARCHS = ['arm64', 'x64']
/** 进包的动画目录（相对 apps/widget）。 */
const MEDIA_DIRS = ['assets/anim']
/** 灯塔房间的代码在挂件目录外面，进包后和 room/ 平级，由 room3d/controller.mjs 打开。 */
const LIGHTHOUSE = 'prototypes/lighthouse'

/** 打三维版还是经典原画版：{ full, missing }。素材只还原了一部分时抛错。 */
export function edition(root = REPO_ROOT) {
  const missing = missingModels(root, 'source')
  if (missing.length && missing.length < MODELS.length) {
    throw new Error(`三维素材不完整，缺少 ${missing.join('、')}。请按 docs/ASSETS.md 还原后再打包`)
  }
  return { full: !missing.length, missing }
}

function copyInto(buildPath, root, files) {
  for (const { source, packaged } of files) {
    const target = path.join(buildPath, packaged)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(root, source), target)
  }
}
// 只带运行时使用的模型和贴图。源工程、绕拍和试验模型不进应用。
export function copyModels(buildPath, root = REPO_ROOT) { copyInto(buildPath, root, MODELS) }

/** 灯塔房间运行时用到的公开代码：从入口顺着 import 找，测试、造型脚本和单页构建不进包。私有素材归 MODELS。 */
export function lighthouseFiles(root = REPO_ROOT) {
  const secret = new Set(MODELS.map((model) => model.source))
  const found = new Set([`${LIGHTHOUSE}/controls.css`])
  const visit = (file) => {
    if (found.has(file) || secret.has(file)) return
    found.add(file)
    const code = fs.readFileSync(path.join(root, file), 'utf8')
    for (const [, name] of code.matchAll(/^[ \t]*(?:import|export)\s+(?:[^"'`;()]{1,2400}?\s+from\s*)?["'](\.[^"']+)["']/gm)) {
      visit(path.posix.join(path.posix.dirname(file), name))
    }
  }
  visit(`${LIGHTHOUSE}/main.mjs`)
  return [...found].sort().map((source) => ({ source, packaged: source.replace(LIGHTHOUSE, 'lighthouse') }))
}

function fail(message) {
  console.error(`[dist] ${message}`)
  process.exit(1)
}

function parseArch(argv) {
  const raw = (argv.find((a) => a.startsWith('--arch=')) ?? '').slice('--arch='.length)
  if (!raw) return process.arch === 'x64' ? 'x64' : 'arm64'
  if (!ARCHS.includes(raw)) fail(`--arch 只能是 ${ARCHS.join(' 或 ')}，收到：${raw}`)
  return raw
}

/** 只复制翻译模块需要的 .mjs，跳过测试 */
function copyTranslator() {
  if (!fs.existsSync(path.join(TRANSLATE_SRC, 'index.mjs'))) fail(`找不到翻译模块：${TRANSLATE_SRC}（请在 desk-fish 仓库里跑）`)
  fs.rmSync(TRANSLATE_DST, { recursive: true, force: true })
  fs.mkdirSync(TRANSLATE_DST, { recursive: true })
  const copied = []
  for (const entry of fs.readdirSync(TRANSLATE_SRC, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.mjs$/.test(entry.name) || /\.test\.mjs$/.test(entry.name)) continue
    fs.copyFileSync(path.join(TRANSLATE_SRC, entry.name), path.join(TRANSLATE_DST, entry.name))
    copied.push(entry.name)
  }
  console.log(`[dist] 翻译模块 → vendor/pdf-translate/（${copied.join('、')}）`)
}

/** 动画目录里要进包的 .webm（没编完的 *.part.webm 不算）。 */
export function mediaFiles(root = WIDGET_DIR) {
  const out = []
  for (const dir of MEDIA_DIRS) {
    const abs = path.join(root, dir)
    if (!fs.existsSync(abs)) continue
    for (const name of fs.readdirSync(abs).sort()) if (/\.webm$/i.test(name) && !/\.part\.webm$/i.test(name)) out.push(`${dir}/${name}`)
  }
  return out
}


async function loadPackager() {
  try {
    const mod = await import('@electron/packager')
    return mod.packager
  } catch (err) {
    fail(`加载 @electron/packager 失败，请先在 apps/widget 里 npm install：${err?.message || err}`)
  }
}

async function main() {
  const arch = parseArch(process.argv.slice(2))
  let kind
  try { kind = edition() } catch (err) { fail(err.message) }
  const warnClassic = () => {
    if (!kind.full) console.warn(`[dist] 警告：没有私有三维素材，这个包只用经典原画，没有三维啾啾和灯塔房间。要打三维版请先按 docs/ASSETS.md 还原：${kind.missing.join('、')}`)
  }
  warnClassic()
  copyTranslator()
  const packager = await loadPackager()
  const media = mediaFiles()
  const room = kind.full ? lighthouseFiles() : []
  console.log(`[dist] 动画：挂件 ${media.length} 段${media.length ? '' : '（还没有，挂件用静态图）'}`)
  const icon = fs.existsSync(ICON) ? ICON : undefined
  console.log(`[dist] 图标：${icon ? path.relative(WIDGET_DIR, icon) : '没有 assets/icon.icns，用 Electron 默认图标'}`)
  console.log(`[dist] 开始打包 ${APP_NAME}.app（darwin/${arch}）…`)

  const appPaths = await packager({
    dir: WIDGET_DIR,
    out: OUT_DIR,
    name: APP_NAME,
    executableName: APP_NAME,
    appBundleId: BUNDLE_ID,
    appCategoryType: 'public.app-category.utilities',
    platform: 'darwin',
    electronZipDir: process.env.DESK_FISH_ELECTRON_ZIP_DIR,
    afterCopy: kind.full ? [({ buildPath }) => { copyModels(buildPath); copyInto(buildPath, REPO_ROOT, room) }] : [],
    arch,
    icon,
    overwrite: true,
    asar: false, // 包里的文件保持原样放在磁盘上，下面打完要逐个核对
    prune: true,
    junk: true,
    // 正则匹配的是相对 apps/widget 的路径（以 / 开头）
    ignore: [
      /^\/node_modules(\/|$)/, // 零运行时依赖，整个不进包（Electron 本体由 packager 另外放进 Frameworks/）
      /^\/test(\/|$)/,
      /^\/scripts(\/|$)/,
      /^\/dist(\/|$)/,
      /^\/spike3d\/(?!vendor(?:\/|$))/,
      /^\/desktop3d\/启动啾啾\.command$/,
      /\.blend\d*$/i,
      /^\/package-lock\.json$/,
      /\.md$/,
      /\.test\.mjs$/,
      /(^|\/)__pycache__(\/|$)/,
      /\.pyc$/,
      /(^|\/)\.DS_Store$/,
      /\.(mp4|mov|m4v|mkv)$/i, // 误放进 assets/ 的 AI 源视频（素材链的输入，只要编好的 .webm）
      /\.part\.webm$/i, // tools/clips 没编完的临时文件
    ],
    extendInfo: {
      LSUIElement: true, // 菜单栏常驻、没有 Dock 图标（main.mjs 里的 app.dock.hide() 是双保险）
      CFBundleDisplayName: APP_NAME,
      NSHumanReadableCopyright: 'desk-fish',
    },
  })

  for (const appPath of appPaths) {
    const app = path.join(appPath, `${APP_NAME}.app`)
    console.log(`[dist] 打好了：${path.relative(process.cwd(), app) || app}`)
    const vendored = path.join(app, 'Contents', 'Resources', 'app', 'vendor', 'pdf-translate', 'index.mjs')
    if (!fs.existsSync(vendored)) fail(`包里没找到翻译模块：${vendored}`)
    const missing = media.filter((f) => !fs.existsSync(path.join(app, 'Contents', 'Resources', 'app', f)))
    if (missing.length) fail(`包里少了动画：${missing.join('、')}`)
    const runtime = path.join(app, 'Contents/Resources/app')
    if (kind.full) {
      const lost = missingModels(runtime, 'packaged')
      if (lost.length) fail(`包里少了模型：${lost.join('、')}`)
      for (const { source, packaged } of room) {
        const dest = path.join(runtime, packaged)
        if (!fs.existsSync(dest) || !fs.readFileSync(dest).equals(fs.readFileSync(path.join(REPO_ROOT, source)))) fail(`灯塔房间的文件不一致：${packaged}`)
      }
      console.log(`[dist] 三维版：啾啾、手机、小电脑和灯塔房间的模型已装入应用，房间代码核对了 ${room.length} 个文件`)
    }
  }
  warnClassic()
  console.log('[dist] 试跑：open dist/*/啾啾.app；装成登录自启：bash mac/install-widget.sh')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((err) => fail(`打包失败：${err?.stack || err?.message || err}`))
