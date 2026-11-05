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
      /^\/package-lock\.json$/,
      /\.md$/,
      /\.test\.mjs$/,
      /(^|\/)__pycache__(\/|$)/,
      /\.pyc$/,
      /(^|\/)\.DS_Store$/,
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
  }
  console.log('[dist] 试跑：open dist/*/啾啾.app；装成登录自启：bash mac/install-widget.sh')
}

main().catch((err) => fail(`打包失败：${err?.stack || err?.message || err}`))
