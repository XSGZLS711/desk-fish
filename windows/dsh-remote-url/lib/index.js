/**
 * dsh-remote-url
 *
 * DSH 的网页登录靠一个随进程生成的 token（URL 里的 ?token=...），桌面版不把它展示出来。
 * 这个插件在 DSH 启动后把 connection.authenticatedUrl(网页根地址) 写进
 *   $DSH_HOME/web-url.txt   （权限 0600）
 * 文件内容形如：http://127.0.0.1:57544/?token=XXXX
 * 从别的机器访问时，把 127.0.0.1 换成能到达本机的地址即可；首次打开会换成 cookie，
 * 之后不再需要 token。
 *
 * 不开任何网络接口，不改任何配置，只写这一个文件。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const OUT = path.join(DSH_HOME, 'web-url.txt')
const RETRY_MS = 2000
const MAX_TRIES = 30

function origin(ctx) {
  const ws = ctx.webServer
  if (ws && typeof ws.getOrigin === 'function') {
    const o = ws.getOrigin()
    if (o && !/:0$/.test(o)) return o
  }
  if (ws && ws.port && ws.port !== 0) return `${ws.protocol || 'http:'}//127.0.0.1:${ws.port}`
  return undefined
}

function writeUrl(ctx) {
  const base = origin(ctx)
  const conn = (typeof ctx.get === 'function' && ctx.get('connection')) || ctx.connection
  if (!base || !conn || typeof conn.authenticatedUrl !== 'function') return false
  const url = conn.authenticatedUrl(base)
  fs.mkdirSync(DSH_HOME, { recursive: true })
  const tmp = OUT + '.tmp'
  fs.writeFileSync(tmp, url + '\n', { mode: 0o600 })
  fs.renameSync(tmp, OUT)
  console.log(`[dsh-remote-url] 登录地址已写入 ${OUT}`)
  return true
}

export default {
  name: 'dsh-remote-url',
  inject: ['webServer', 'connection'],
  apply(ctx) {
    let tries = 0
    let timer = null
    const tick = () => {
      tries++
      let done = false
      try { done = writeUrl(ctx) } catch (e) { console.warn('[dsh-remote-url] 写入失败：' + (e && e.message)) }
      if (!done && tries < MAX_TRIES) timer = setTimeout(tick, RETRY_MS)
      else if (!done) console.warn('[dsh-remote-url] 放弃：webServer 或 connection 一直没就绪')
    }
    tick()
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => { if (timer) clearTimeout(timer) })
    }
  },
}
