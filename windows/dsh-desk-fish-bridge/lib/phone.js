/**
 * 手机页的静态路由：在 DSH 的网页服务上送 assets/phone/ 里的几个文件，手机在 tailnet 里直接打开就能看她、给她发话。
 *
 *   GET /desk-fish/phone                 assets/phone/index.html     Cache-Control: no-cache
 *   GET /desk-fish/phone/app.js          assets/phone/app.js         no-cache
 *   GET /desk-fish/phone/view.js         lib/phone-view.js（直接送这个文件，页面和测试用同一份纯函数）
 *   GET /desk-fish/phone/img/<名字>.png  assets/phone/img/<名字>.png  max-age=86400（只有 PICTURES 里的五张）
 *
 * 这几条**不查 key**（页面本身没有秘密，key 在手机的 localStorage 里、由 app.js 带在请求头里去调 API），
 * 但 Host 仍要可信（isTrustedHost：回环或自己的 tailnet），不然 403。
 * 每个路径用 register({ kind: 'exact' }) 逐个注册，表里有什么送什么：不做前缀匹配、不拼用户给的路径，目录穿越无从谈起。
 * 别的 API 路由（status / say / chat …）不变，仍要 key。见 docs/bridge-api.md「/desk-fish/phone 及静态文件」。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PICTURES } from './phone-view.js'

const LIB = path.dirname(fileURLToPath(import.meta.url))
export const PHONE_ASSETS = path.resolve(LIB, '..', 'assets', 'phone')
export const PHONE_PATH = '/desk-fish/phone'

const NO_CACHE = 'no-cache'
const IMAGE_CACHE = 'public, max-age=86400'
/** 页面只用自己的脚本、样式、图和接口；没有第三方 */
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"

/**
 * 全部静态文件：{ path, file, type, cache }。路径是写死的常量，文件名来自 PICTURES 这张表。
 * @param {string} [assetsDir] 测试时指到别的目录
 */
export function phoneFiles(assetsDir = PHONE_ASSETS) {
  return [
    { path: PHONE_PATH, file: path.join(assetsDir, 'index.html'), type: 'text/html; charset=utf-8', cache: NO_CACHE },
    { path: `${PHONE_PATH}/app.js`, file: path.join(assetsDir, 'app.js'), type: 'text/javascript; charset=utf-8', cache: NO_CACHE },
    { path: `${PHONE_PATH}/view.js`, file: path.join(LIB, 'phone-view.js'), type: 'text/javascript; charset=utf-8', cache: NO_CACHE },
    ...PICTURES.map((name) => ({
      path: `${PHONE_PATH}/img/${name}.png`, file: path.join(assetsDir, 'img', `${name}.png`), type: 'image/png', cache: IMAGE_CACHE,
    })),
  ]
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(obj))
}

/** 一个静态文件的 handler：先看 Host，再看方法，读不到文件 404；HEAD 只给头 */
export function makeFileHandler(entry, { isTrusted }) {
  return async (req, res) => {
    if (!isTrusted(req)) { sendJson(res, 403, { ok: false, error: '不受信任的来源' }); return }
    if (req.method !== 'GET' && req.method !== 'HEAD') { sendJson(res, 405, { ok: false, error: '只支持 GET' }); return }
    let body
    try { body = fs.readFileSync(entry.file) } catch { sendJson(res, 404, { ok: false, error: '文件不存在' }); return }
    const headers = {
      'Content-Type': entry.type,
      'Content-Length': body.length,
      'Cache-Control': entry.cache,
      'X-Content-Type-Options': 'nosniff',
    }
    if (entry.type.startsWith('text/html')) {
      headers['Content-Security-Policy'] = CSP
      headers['Referrer-Policy'] = 'no-referrer'
    }
    res.writeHead(200, headers)
    res.end(req.method === 'HEAD' ? undefined : body)
  }
}

/**
 * 把手机页的几条路由挂到 ctx.webServer 上。返回 dispose 列表（和 index.js 别的路由一样收进 disposers）。
 * @param {object} ctx DSH 的插件上下文（只用 ctx.webServer.register）
 * @param {{ isTrusted: (req) => boolean, assetsDir?: string }} options
 */
export function registerPhone(ctx, { isTrusted, assetsDir = PHONE_ASSETS }) {
  const disposers = []
  for (const entry of phoneFiles(assetsDir)) {
    disposers.push(ctx.webServer.register({ kind: 'exact', path: entry.path, handler: makeFileHandler(entry, { isTrusted }) }))
  }
  return disposers
}
