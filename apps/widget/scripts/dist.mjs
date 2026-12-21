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
 * 动画素材跟着 assets/ 整个进包：挂件动画 assets/anim/*.webm、房间过渡片 assets/room2/clips/*.webm（tools/clips/ 做出来的，见 docs/clips.md）。
 * 误放进 assets/ 的源视频（mp4/mov）和没编完的 *.part.webm 不进包；打完核对包里的 .webm 一个不少。
 *
 * @electron/packager 只在这里按需 import：CI 不装依赖，只对本文件 `node --check`。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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
/** 进包的动画目录（相对 apps/widget）：挂件动画、房间过渡片。 */
const MEDIA_DIRS = ['assets/anim', 'assets/room2/clips']
const MODELS = ['standing/jiujiu-h35.glb', 'props/phone.glb', 'props/laptop.glb']

// 只带运行时使用的三个模型。源工程、绕拍和试验模型不进应用。
export function copyDeskModels(buildPath, source = path.join(REPO_ROOT, 'docs/blender/tripo')) {
  for (const file of MODELS) {
    const target = path.join(buildPath, 'desktop3d/models', file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(source, file), target)
  }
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

/** 只复制翻译模块需要的文件：.mjs 和 .py，跳过 __pycache__、测试之类 */
function copyTranslator() {
  if (!fs.existsSync(path.join(TRANSLATE_SRC, 'index.mjs'))) fail(`找不到翻译模块：${TRANSLATE_SRC}（请在 desk-fish 仓库里跑）`)
  fs.rmSync(TRANSLATE_DST, { recursive: true, force: true })
  fs.mkdirSync(TRANSLATE_DST, { recursive: true })
  const copied = []
  for (const entry of fs.readdirSync(TRANSLATE_SRC, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(mjs|py)$/.test(entry.name) || /\.test\.mjs$/.test(entry.name)) continue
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

/** 房间的骨架、镜头和物件与应用一起发放。模型源工程留在工作区。 */
export function room3dFiles(root = WIDGET_DIR) {
  const dir = path.join(root, 'room3d')
  return fs.readdirSync(dir, { recursive: true })
    .filter(name => /\.(mjs|js|css|glb|json|webp|png|jpg)$/i.test(name) && !name.endsWith('.test.mjs'))
    .map(name => path.join('room3d', name))
    .sort()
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
  copyTranslator()
  const packager = await loadPackager()
  const media = mediaFiles()
  const room = room3dFiles()
  for (const file of ['controller.mjs', 'stage.mjs', 'controls.css', 'actor/index.mjs', 'scene/index.mjs', 'scene/room.glb']) {
    if (!room.includes(path.join('room3d', file))) fail(`立体小屋缺少 ${file}`)
  }
  const count = (dir) => media.filter((f) => f.startsWith(`${dir}/`)).length
  console.log(`[dist] 动画：挂件 ${count('assets/anim')} 段、房间过渡片 ${count('assets/room2/clips')} 段${media.length ? '' : '（还没有，挂件和房间都用静态图）'}`)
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
    afterCopy: [({ buildPath }) => copyDeskModels(buildPath)],
    arch,
    icon,
    overwrite: true,
    asar: false, // 翻译模块要 spawn 包里的 babeldoc_events.py，文件得真实存在于磁盘上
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
    for (const file of room) {
      const dest = path.join(runtime, file)
      if (!fs.existsSync(dest) || !fs.readFileSync(dest).equals(fs.readFileSync(path.join(WIDGET_DIR, file)))) fail(`立体小屋文件不一致：${file}`)
    }
    console.log(`[dist] 立体小屋已核对 ${room.length} 个运行文件`)
    for (const file of MODELS) {
      const dest = path.join(app, 'Contents/Resources/app/desktop3d/models', file)
      if (!fs.existsSync(dest) || !fs.statSync(dest).size) fail(`包里少了模型：${file}`)
    }
    console.log('[dist] 啾啾、手机和小电脑已装入应用')
  }
  console.log('[dist] 试跑：open dist/*/啾啾.app；装成登录自启：bash mac/install-widget.sh')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((err) => fail(`打包失败：${err?.stack || err?.message || err}`))
