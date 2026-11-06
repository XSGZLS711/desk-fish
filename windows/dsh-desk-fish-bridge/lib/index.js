/**
 * dsh-desk-fish-bridge
 *
 * 在 DSH 自己的网页服务上挂四条路由，给 Mac 桌面挂件用（不开新端口）：
 *   GET  /desk-fish/status   鱼在干嘛 + 最近一次聊天 + 待确认方案 + DSH 端口
 *   POST /desk-fish/say      { text } 给鱼捎一句话：先写成 $DESK_FISH_HOME/inbox/<id>.json，再往会话里
 *                            投一行只含 id 和路径的通知，鱼自己读文件、回完删文件（回复写进 聊天原文.md 的「挂件」块）。
 *                            每 60 秒最多 6 次，超了 429。
 *   GET  /desk-fish/plans    claude-task 方案列表（不含 dropped）
 *   GET  /desk-fish/chat     最近几次来回（聊天原文.md）+ 主人最近一条私信的到达时间
 *   GET  /desk-fish/life     她的生活：作息（生物钟配置算出的 sleep/morning/day/evening）、在做什么（日志/日记/聊天原文/
 *                            动态/debrief 文件里最新一条）、天气（$DESK_FISH_HOME/weather.json 配城市，Open-Meteo），见 lib/life.js
 * 每个请求：请求头 X-Desk-Fish-Key 必须等于 $DESK_FISH_HOME/bridge.key 的内容（否则 401），这是真正的防线；
 * Host 必须是回环（否则 403）只是辅助栅栏，Host 头可伪造。key 文件启动时不存在就生成。
 * 启动时顺手删掉 inbox/ 里超过 24 小时的来信。
 * 不走 DSH 的登录 cookie（挂件拿不到），所以不调 connection.requestRejection。
 * 详见 docs/bridge-api.md。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {
  deriveState, readLastLogLine, parseNight, parseSession,
  listPlans, summarizePlan, keyMatches, readTextSafe,
  defaultBiliHome, clampChatLimit, readChat, readLastIncoming,
  sayMessage, writeInbox, countInbox, cleanInbox, makeRateLimiter, isLoopbackHost,
} from './state.js'
import { readLife, makeWeather } from './life.js'

const TAG = '[desk-fish-bridge]'
const SAY_MAX = 500
const BODY_LIMIT = 16 * 1024
const SAY_ACCEPT_MS = 8000 // prompt 8 秒内没报错就当投进去了，不等鱼把话说完

function homes() {
  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const fishHome = process.env.DESK_FISH_HOME || path.join(os.homedir(), '.desk-fish')
  return {
    dshHome,
    fishHome,
    biliHome: defaultBiliHome(),
    keyFile: path.join(fishHome, 'bridge.key'),
    plansDir: path.join(fishHome, 'plans'),
    inboxDir: path.join(fishHome, 'inbox'),
    weatherFile: path.join(fishHome, 'weather.json'),
    logFile: path.join(dshHome, 'whale-log.jsonl'),
    nightFile: path.join(dshHome, 'whale-night.json'),
    sessionFile: path.join(dshHome, 'whale-session.json'),
  }
}

/** key 文件不存在就生成 32 字节随机 base64url，0600。返回 'exists' | 'created'。 */
function ensureKey(keyFile) {
  if (fs.existsSync(keyFile)) return 'exists'
  fs.mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 })
  try {
    fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('base64url') + '\n', { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if (e.code === 'EEXIST') return 'exists'
    throw e
  }
  try { fs.chmodSync(keyFile, 0o600) } catch {}
  return 'created'
}

/** 辅助栅栏：Host 头可伪造，挡的是浏览器/DNS rebinding，不是人。真正的防线是 key。 */
function isLoopbackReq(req) {
  return isLoopbackHost(req.headers?.host)
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(obj))
}

/** 读请求体；超过 limit 不断开连接，读完返回 null（好回 400）。 */
function readBody(req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    let size = 0
    let over = false
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > limit) { over = true; chunks.length = 0; return }
      if (!over) chunks.push(c)
    })
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/**
 * 鱼的会话工作目录，和 dsh-bili-whale 的 resolveWorkDir 一致：
 * bili-whale.config.json 的 home（已存在目录的绝对路径）优先，否则 $DSH_HOME/whale-work。
 * 都不存在返回 null（不替它建目录）。
 */
function fishWorkDir(dshHome) {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(dshHome, 'bili-whale.config.json'), 'utf8'))
    if (typeof cfg?.home === 'string' && path.isAbsolute(cfg.home) && fs.statSync(cfg.home).isDirectory()) return fs.realpathSync(cfg.home)
  } catch {}
  const dir = path.join(dshHome, 'whale-work')
  try { if (fs.statSync(dir).isDirectory()) return dir } catch {}
  return null
}

/**
 * 投进鱼的会话。DSH 重启后、bili-whale 第一次投递前，会话还没载入控制器，prompt 会报
 * session "<id>" not found —— 这时照 bili-whale 的做法先 create({sessionId,cwd})（已有会话会被复用）再投一次。
 */
async function deliver(controller, { sessionId, content, signal, dshHome, requestId }) {
  // 和 dsh-bili-whale 一样带 mode:'queue' + requestId：不带 mode 时 DSH 走 agent.followup（追加到进行中的回合），
  // 鱼空闲时就抛 "prompt rejected"（session/agent-busy）；queue 模式会排队开新回合。
  const request = { sessionId, content, mode: 'queue', requestId }
  try {
    return await controller.prompt(request, signal)
  } catch (e) {
    if (!/not found/i.test(String(e?.message ?? e)) || typeof controller.create !== 'function') throw withReason(e)
    const cwd = fishWorkDir(dshHome)
    if (!cwd) throw withReason(e)
    await controller.create({ sessionId, cwd })
    try { return await controller.prompt(request, signal) } catch (e2) { throw withReason(e2) }
  }
}

/** DSH 的 RemoteError 把真正原因放在 data.reason（比如 "prompt rejected" 下面的 agent 状态），拼进 message 方便排错 */
function withReason(e) {
  const reason = e?.data?.reason ?? e?.reason
  if (reason && e && typeof e === 'object' && !String(e.message ?? '').includes(String(reason))) {
    try { e.message = `${e.message}（${reason}）` } catch {}
  }
  return e
}

function service(ctx, name) {
  try { return (typeof ctx.get === 'function' && ctx.get(name)) || ctx[name] } catch { return ctx[name] }
}

function dshPort(ctx) {
  const ws = service(ctx, 'webServer')
  if (ws && Number.isFinite(ws.port) && ws.port > 0) return ws.port
  try {
    const o = ws && typeof ws.getOrigin === 'function' ? ws.getOrigin() : ''
    const p = Number(new URL(o).port)
    if (p > 0) return p
  } catch {}
  return null
}

export default {
  name: 'dsh-desk-fish-bridge',
  inject: ['webServer', 'sessionController', 'connection'],
  apply(ctx) {
    const H = homes()

    try {
      const r = ensureKey(H.keyFile)
      console.log(`${TAG} ${r === 'created' ? '已生成' : '使用'} key 文件：${H.keyFile}`)
    } catch (e) {
      console.warn(`${TAG} key 文件生成失败（所有请求都会 401）：${H.keyFile}：${e?.message ?? e}`)
    }

    try {
      const n = cleanInbox(H.inboxDir)
      if (n) console.log(`${TAG} 清掉 ${n} 封超过 24 小时的来信：${H.inboxDir}`)
    } catch (e) {
      console.warn(`${TAG} 清理来信失败：${H.inboxDir}：${e?.message ?? e}`)
    }
    const sayLimiter = makeRateLimiter()
    // 天气：配了 weather.json 就在后台先拉一次；之后 /life 每次只拿缓存，到点了顺手再拉（不阻塞请求）
    const weather = makeWeather({ configFile: H.weatherFile, log: (msg) => console.log(`${TAG} ${msg}`) })
    weather.current()

    const disposers = []
    function route(pathname, handler) {
      disposers.push(ctx.webServer.register({
        kind: 'exact',
        path: pathname,
        handler: async (req, res) => {
          try {
            if (!isLoopbackReq(req)) { json(res, 403, { ok: false, error: '不受信任的来源' }); return }
            const key = readTextSafe(H.keyFile)
            if (!keyMatches(key, req.headers['x-desk-fish-key'])) { json(res, 401, { ok: false, error: 'key 不对' }); return }
            await handler(req, res)
          } catch (err) {
            try {
              if (!res.headersSent) json(res, 500, { ok: false, error: String(err?.message ?? err) })
              else res.end()
            } catch {}
          }
        },
      }))
    }

    function onlyGet(req, res) {
      if (req.method === 'GET') return true
      json(res, 405, { ok: false, error: '只支持 GET' })
      return false
    }

    route('/desk-fish/status', async (req, res) => {
      if (!onlyGet(req, res)) return
      const now = Date.now()
      const lastLog = readLastLogLine(H.logFile)
      const night = parseNight(readTextSafe(H.nightFile))
      const sessionId = parseSession(readTextSafe(H.sessionFile))
      const plans = listPlans(H.plansDir).filter((p) => p.status === 'pending').map(summarizePlan)
      json(res, 200, {
        ok: true,
        at: new Date(now).toISOString(),
        fish: {
          name: '啾啾',
          state: deriveState({ lastLog, night, now }),
          lastLog,
          night: night ? { window: night.window, nextWakeText: night.nextWakeText, wakesToday: night.wakesToday } : null,
          sessionId,
        },
        chat: {
          lastIncomingAt: readLastIncoming(H.biliHome),
          latest: readChat({ biliHome: H.biliHome, limit: 1 })[0] ?? null,
        },
        plans,
        inbox: { pending: countInbox(H.inboxDir) },
        dsh: { port: dshPort(ctx) },
      })
    })

    route('/desk-fish/chat', async (req, res) => {
      if (!onlyGet(req, res)) return
      let limit
      try { limit = new URL(req.url ?? '', 'http://127.0.0.1').searchParams.get('limit') } catch {}
      json(res, 200, {
        ok: true,
        lastIncomingAt: readLastIncoming(H.biliHome),
        exchanges: readChat({ biliHome: H.biliHome, limit: clampChatLimit(limit) }),
      })
    })

    route('/desk-fish/life', async (req, res) => {
      if (!onlyGet(req, res)) return
      const now = Date.now()
      json(res, 200, {
        ok: true,
        at: new Date(now).toISOString(),
        ...readLife({ dshHome: H.dshHome, biliHome: H.biliHome, workDir: fishWorkDir(H.dshHome), weather: weather.current(now), now }),
      })
    })

    route('/desk-fish/plans', async (req, res) => {
      if (!onlyGet(req, res)) return
      json(res, 200, { ok: true, plans: listPlans(H.plansDir) })
    })

    route('/desk-fish/say', async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { ok: false, error: '只支持 POST' }); return }
      const raw = await readBody(req)
      if (raw === null) { json(res, 400, { ok: false, error: '请求体太大' }); return }
      let body
      try { body = JSON.parse(raw || '{}') } catch { json(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return }
      const text = typeof body?.text === 'string' ? body.text.trim() : ''
      if (!text) { json(res, 400, { ok: false, error: '话不能为空' }); return }
      if ([...text].length > SAY_MAX) { json(res, 400, { ok: false, error: `话太长了（最多 ${SAY_MAX} 字）` }); return }
      // 请求体合法才计数：每 60 秒最多 6 次（内存计数，DSH 重启归零）
      if (!sayLimiter.hit()) { json(res, 429, { ok: false, error: '说太快了，等一下' }); return }

      const sessionId = parseSession(readTextSafe(H.sessionFile))
      if (!sessionId) { json(res, 503, { ok: false, error: '鱼的会话还没建立' }); return }

      const controller = service(ctx, 'sessionController')
      if (!controller || typeof controller.prompt !== 'function') {
        json(res, 500, { ok: false, error: '会话服务不可用' }); return
      }
      // 原话落盘到 inbox/<id>.json，投进会话的只有 id 和路径：
      // 鱼读到这个文件才认"挂件来的话"，B 站上照抄一行前缀冒充不了。
      let letter
      try {
        letter = writeInbox(H.inboxDir, text)
      } catch (e) {
        json(res, 500, { ok: false, error: '来信写不进 inbox：' + String(e?.message ?? e) }); return
      }
      const { id } = letter
      const content = [{ type: 'text', text: sayMessage(letter) }]
      // DSH 的 prompt 第二个参数必须是 AbortSignal（内部直接 signal.throwIfAborted()，不传会抛 TypeError）。
      // 这里给一个永不 abort 的：挂件断开连接不该打断鱼正在说的话。
      const signal = new AbortController().signal
      const job = deliver(controller, { sessionId, content, signal, dshHome: H.dshHome, requestId: `desk-fish-${id}` })
      let timer
      const outcome = await Promise.race([
        job.then(() => ({ done: true }), (error) => ({ error })),
        new Promise((r) => { timer = setTimeout(() => r({ pending: true }), SAY_ACCEPT_MS) }),
      ])
      clearTimeout(timer)
      if (outcome.error) {
        try { fs.unlinkSync(letter.file) } catch {} // 没投进去的来信不留着，免得 status 里一直 pending
        json(res, 500, { ok: false, error: '投递失败：' + String(outcome.error?.message ?? outcome.error) })
        return
      }
      if (outcome.pending) {
        job.catch((e) => console.warn(`${TAG} 来信 #${id} 投递在后台失败：${e?.message ?? e}`))
        json(res, 200, { ok: true, sessionId, id, pending: true })
        return
      }
      json(res, 200, { ok: true, sessionId, id })
    })

    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        for (const d of disposers) { try { typeof d === 'function' && d() } catch {} }
      })
    }

    console.log(`${TAG} 路由已挂载：/desk-fish/status /desk-fish/say /desk-fish/plans /desk-fish/chat /desk-fish/life`)
  },
}
