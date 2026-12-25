/**
 * dsh-desk-fish-bridge
 *
 * 在 DSH 自己的网页服务上挂这几条路由，给 Mac 桌面挂件用（不开新端口）：
 *   GET  /desk-fish/status   鱼在干嘛 + 最近一次聊天 + 待确认方案 + DSH 端口；订阅得到 DSH 的 session/event 时
 *                            还带 fish.live（她此刻在想 / 看视频 / 画图 / 调研 / 回话……，见 lib/live.js）
 *   POST /desk-fish/say      { text } 给鱼捎一句话：先写成 $DESK_FISH_HOME/inbox/<id>.json，再往会话里
 *                            投一行只含 id 和路径的通知，鱼自己读文件、回完删文件（回复写进 聊天原文.md 的「挂件」块）。
 *                            每 60 秒最多 6 次，超了 429。
 *   GET  /desk-fish/plans    claude-task 方案列表（不含 dropped）
 *   GET  /desk-fish/chat     最近几次来回（聊天原文.md）+ 主人最近一条私信的到达时间
 *   GET  /desk-fish/life     她的生活：作息（生物钟配置算出的 sleep/morning/day/evening）、在做什么（日志/日记/聊天原文/
 *                            动态/debrief 文件里最新一条）、天气（$DESK_FISH_HOME/weather.json 配城市，Open-Meteo），见 lib/life.js
 *   GET  /desk-fish/growth   养成：从她真实做过的事数出来的等级、称号、进度、几项计数、最近的回忆（只增不减，
 *                            最高水位记在 $DESK_FISH_HOME/growth.json），见 lib/growth.js
 *   POST /desk-fish/interact { counts: { poke, lamp, phone, laptop, window } } 老大在房间里和她玩了：记进 $DESK_FISH_HOME/interact.json，
 *                            每天前 10 次计成长，每天汇总一句写进她的小本本 notebooks/房间互动.md。见 lib/interact.js
 *   GET|POST|DELETE /desk-fish/restart  远程重启 DSH：等 DSH 空下来，在用户桌面会话里起 restart-dsh.ps1，正常退出再重新打开；
 *                            GET 看进度和上一次的 restart.log，DELETE 取消还在等的那次。见 lib/restart.js
 * 不是路由：每 20 秒看一眼 $DESK_FISH_HOME/notices/，claude-task 后台调研 / 部署做完写的通知，往鱼的会话里投一行
 *                            只含 id 和路径的话，鱼自己读文件、私信老大、删文件。见 lib/notices.js
 * 每个请求：请求头 X-Desk-Fish-Key 必须等于 $DESK_FISH_HOME/bridge.key 的内容（否则 401），这是真正的防线；
 * Host 必须是回环（否则 403）只是辅助栅栏，Host 头可伪造。key 文件启动时不存在就生成。
 * 启动时顺手删掉 inbox/ 里超过 24 小时的来信、notices/ 里超过 3 天的通知。
 * 不走 DSH 的登录 cookie（挂件拿不到），所以不调 connection.requestRejection。
 * 详见 docs/bridge-api.md。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {
  deriveState, readLastLogLine, parseNight,
  listPlans, summarizePlan, keyMatches, readTextSafe,
  defaultBiliHome, clampChatLimit, readChat, readLastIncoming,
  sayMessage, writeInbox, countInbox, cleanInbox, makeRateLimiter, isLoopbackHost,
} from './state.js'
import { readLife, makeWeather } from './life.js'
import { makeGrowthReader, emptyGrowth } from './growth.js'
import { makeInteractStore, parseInteractBody } from './interact.js'
import { makeLiveWatcher, DEFAULT_FISH_SESSION } from './live.js'
import { makeWhale, newerLog } from './whale.js'
import { makeWhaleSay } from './whale-say.js'
import { makeAccess } from './access.js'
import { makeNoticeCourier, noticeMessage, cleanNotices, countNotices, NOTICE_POLL_MS } from './notices.js'
import {
  makeRestarter, restartCommand, cleanEnv, desktopBusy, findSessionFile, freshInbox, idleVerdict,
  clampMaxWait, readRestartLog, WAIT_REASON_TEXT,
} from './restart.js'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const TAG = '[desk-fish-bridge]'
const SAY_MAX = 500
const BODY_LIMIT = 16 * 1024
const SAY_ACCEPT_MS = 8000 // prompt 8 秒内没报错就当投进去了，不等鱼把话说完
const RESTART_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'restart-dsh.ps1')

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
    noticesDir: path.join(fishHome, 'notices'),
    weatherFile: path.join(fishHome, 'weather.json'),
    restartLog: path.join(fishHome, 'restart.log'),
    logFile: path.join(dshHome, 'whale-log.jsonl'),
    nightFile: path.join(dshHome, 'whale-night.json'),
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
async function promptSession(controller, { sessionId, content, signal, dshHome, requestId }) {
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

/** 等 job 最多 SAY_ACCEPT_MS：{ value } 送到了 · { error } 没送到 · { pending } 还没回音（不等鱼把话说完） */
async function accepted(job) {
  let timer
  const outcome = await Promise.race([
    job.then((value) => ({ value }), (error) => ({ error })),
    new Promise((r) => { timer = setTimeout(() => r({ pending: true }), SAY_ACCEPT_MS) }),
  ])
  clearTimeout(timer)
  return outcome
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
    try {
      const n = cleanNotices(H.noticesDir)
      if (n) console.log(`${TAG} 清掉 ${n} 条超过 3 天没人处理的 claude-task 通知：${H.noticesDir}`)
    } catch (e) {
      console.warn(`${TAG} 清理通知失败：${H.noticesDir}：${e?.message ?? e}`)
    }
    const sayLimiter = makeRateLimiter()
    // 她住在哪：bili-whale 0.x 只有一个会话，1.x 私信和刷 B 站各一个，记事的地方也不一样
    const whale = makeWhale({ dshHome: H.dshHome })
    const say = makeWhaleSay({
      whale, dshHome: H.dshHome,
      prompt: (request) => promptSession(service(ctx, 'sessionController'), { ...request, dshHome: H.dshHome }),
      controller: () => service(ctx, 'sessionController'),
      // 没有这个服务时 DSH 的 getter 会抛错；只是用来登记工作区，没有就算了
      workspaceController: () => { try { return service(ctx, 'workspaceController') } catch { return undefined } },
      cwd: () => fishWorkDir(H.dshHome),
      log: (msg) => console.warn(`${TAG} ${msg}`),
    })
    // 天气：配了 weather.json 就在后台先拉一次；之后 /life 每次只拿缓存，到点了顺手再拉（不阻塞请求）
    const weather = makeWeather({ configFile: H.weatherFile, log: (msg) => console.log(`${TAG} ${msg}`) })
    weather.current()
    // 养成：每个文件按 mtime 缓存解析结果，没变就不重读
    const growth = makeGrowthReader({
      dshHome: H.dshHome, biliHome: H.biliHome, fishHome: H.fishHome,
      workDir: () => fishWorkDir(H.dshHome), whale,
      log: (msg) => console.warn(`${TAG} ${msg}`),
    })

    // 远程重启：Desktop Host 的父进程就是 DSH 主进程，process.execPath 就是 DeepSeek Harness.exe
    const restartCmd = () => restartCommand({ script: RESTART_SCRIPT, mainPid: process.ppid, exe: process.execPath, log: H.restartLog })
    const restarter = makeRestarter({
      check: () => {
        const now = Date.now()
        // agents / jobs 没写进 inject（写了而 DSH 没有这两个服务，整个插件就起不来），用到时再取，取不到就退回看会话文件
        const optional = (name) => { try { return service(ctx, name) } catch { return undefined } }
        const busy = desktopBusy(optional('agents'), optional('jobs'))
        const mtimes = busy === null ? whale.sessionIds().map((id) => findSessionFile(H.dshHome, id)?.mtimeMs).filter(Number.isFinite) : []
        return idleVerdict({ busy, sessionMtimeMs: mtimes.length ? Math.max(...mtimes) : null, inboxFresh: freshInbox(H.inboxDir, { now }), now })
      },
      launch: () => {
        const cmd = restartCmd()
        if (!cmd) throw new Error('只有 Windows 上的 DSH 能这样重启')
        fs.mkdirSync(path.dirname(H.restartLog), { recursive: true })
        // 不用 detached（PowerShell 5 没控制台就不跑脚本）；ps1 的 -Detach 自己再起一个不在 job 里的副本。环境去掉 ELECTRON_RUN_AS_NODE 这些
        const child = spawn(cmd.file, cmd.args, { stdio: 'ignore', windowsHide: true, env: cleanEnv(process.env) })
        child.on('error', (e) => {
          console.warn(`${TAG} 重启小脚本没起来：${e?.message ?? e}`)
          restarter.fail(`小脚本没起来：${e?.message ?? e}`)
        })
        // 启动器（-Detach）只负责把真正的小脚本起起来，马上退出；退出码不是 0 就是没起成
        child.on('exit', (code) => { if (code !== 0) restarter.fail(`小脚本启动器退出码 ${code}，见 ${H.restartLog}`) })
        child.unref()
        console.log(`${TAG} 已起重启小脚本（日志 ${H.restartLog}），DSH 马上会退出再打开`)
      },
    })
    // 实时状态：只看鱼的会话（bili-whale 换会话时跟着换；1.x 有好几个，见 lib/whale.js），只放内存。
    // agents 服务拿得到时用它兜底：漏了 turn/end、agent 已经 idle 的就当这一轮结束了
    const live = makeLiveWatcher({
      sessionId: () => { const ids = whale.sessionIds(); return ids.length ? ids : [DEFAULT_FISH_SESSION] },
      agentStatus: (id) => {
        let agents
        try { agents = service(ctx, 'agents') } catch { return null }
        const status = typeof agents?.get === 'function' ? agents.get(id)?.status : null
        return typeof status === 'string' ? status : null
      },
      log: (msg) => console.log(`${TAG} ${msg}`),
    })
    // 她的会话写工作文件夹以外的地方不用每次问（用户选的，只限她的会话）。服务没写进 inject：没有它，桥的别的功能照常
    const access = makeAccess({
      sessionIds: () => whale.ownSessions(),
      presets: () => ctx.get?.('permissionPresets'),
      askEveryTime: () => fs.existsSync(path.join(H.fishHome, 'ask-every-time')),
      log: (msg) => console.log(`${TAG} ${msg}`),
    })
    const restartView = () => {
      const r = restarter.snapshot()
      return { ...r, waitingText: r.waitingFor ? WAIT_REASON_TEXT[r.waitingFor] ?? r.waitingFor : null }
    }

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
      const lastLog = newerLog(readLastLogLine(H.logFile), whale.lastLog())
      const night = parseNight(readTextSafe(H.nightFile))
      const sessionId = whale.privateSession()
      const allPlans = listPlans(H.plansDir)
      const plans = allPlans.filter((p) => p.status === 'pending').map(summarizePlan)
      const jobs = allPlans.filter((p) => p.status === 'researching' || p.status === 'deploying').map(summarizePlan)
      let liveNow = null
      try { liveNow = live.snapshot() } catch {}
      json(res, 200, {
        ok: true,
        at: new Date(now).toISOString(),
        fish: {
          name: '啾啾',
          state: deriveState({ lastLog, night, now }),
          lastLog,
          night: night ? { window: night.window, nextWakeText: night.nextWakeText, wakesToday: night.wakesToday } : null,
          sessionId,
          // 没订阅上 / 还没见过鱼的会话事件：不带这个字段，挂件走旧逻辑
          ...(liveNow ? { live: liveNow } : {}),
        },
        chat: {
          lastIncomingAt: readLastIncoming(H.biliHome),
          latest: readChat({ biliHome: H.biliHome, limit: 1 })[0] ?? null,
        },
        plans,
        jobs,
        inbox: { pending: countInbox(H.inboxDir) },
        notices: { pending: countNotices(H.noticesDir) },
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
        ...readLife({ dshHome: H.dshHome, biliHome: H.biliHome, workDir: fishWorkDir(H.dshHome), whaleEvents: whale.events(), weather: weather.current(now), now }),
      })
    })

    route('/desk-fish/growth', async (req, res) => {
      if (!onlyGet(req, res)) return
      const now = Date.now()
      let body
      try {
        body = growth.read(now)
      } catch (e) {
        // 读不到就降级：照样 200，计数全 0，reason 里说为什么
        body = emptyGrowth(`算不出来：${e?.message ?? e}`)
      }
      json(res, 200, { ok: true, at: new Date(now).toISOString(), ...body })
    })

    // 房间互动：记账 + 当日汇总记忆；成长那边下一次 /growth 会读到（interact.json 的 mtime 变了，缓存失效）
    const interact = makeInteractStore({ fishHome: H.fishHome, biliHome: H.biliHome, log: (msg) => console.warn(`${TAG} ${msg}`) })
    route('/desk-fish/interact', async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { ok: false, error: '只支持 POST' }); return }
      const raw = await readBody(req)
      if (raw === null) { json(res, 400, { ok: false, error: '请求体太大' }); return }
      let body
      try { body = JSON.parse(raw || '{}') } catch { json(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return }
      const { counts, error } = parseInteractBody(body)
      if (error) { json(res, 400, { ok: false, error }); return }
      let today
      try { today = interact.record(counts) } catch (e) { json(res, 500, { ok: false, error: '互动记不进去：' + String(e?.message ?? e) }); return }
      growth.reset?.()
      json(res, 200, { ok: true, at: new Date().toISOString(), ...today })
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

      if (!say.ready()) { json(res, 503, { ok: false, error: '鱼的会话还没建立' }); return }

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
      // DSH 的 prompt 第二个参数必须是 AbortSignal（内部直接 signal.throwIfAborted()，不传会抛 TypeError）。
      // 这里给一个永不 abort 的：挂件断开连接不该打断鱼正在说的话。
      const signal = new AbortController().signal
      const job = say.send({ text: sayMessage(letter), ownerText: text, messageId: id, signal, requestId: `desk-fish-${id}` })
      const outcome = await accepted(job)
      if (outcome.error) {
        try { fs.unlinkSync(letter.file) } catch {} // 没投进去的来信不留着，免得 status 里一直 pending
        json(res, 500, { ok: false, error: '投递失败：' + String(outcome.error?.message ?? outcome.error) })
        return
      }
      if (outcome.pending) {
        job.catch((e) => console.warn(`${TAG} 来信 #${id} 投递在后台失败：${e?.message ?? e}`))
        json(res, 200, { ok: true, sessionId: whale.privateSession(), id, pending: true })
        return
      }
      json(res, 200, { ok: true, sessionId: outcome.value, id })
    })

    route('/desk-fish/restart', async (req, res) => {
      if (req.method === 'GET') {
        json(res, 200, { ok: true, at: new Date().toISOString(), restart: restartView(), lastLog: readRestartLog(H.restartLog) })
        return
      }
      if (req.method === 'DELETE') {
        const cancelled = restarter.cancel()
        json(res, 200, { ok: true, cancelled, restart: restartView() })
        return
      }
      if (req.method !== 'POST') { json(res, 405, { ok: false, error: '只支持 GET / POST / DELETE' }); return }
      const raw = await readBody(req)
      if (raw === null) { json(res, 400, { ok: false, error: '请求体太大' }); return }
      let body
      try { body = JSON.parse(raw || '{}') } catch { json(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return }
      if (!restartCmd()) { json(res, 501, { ok: false, error: '只有 Windows 上的 DSH 能这样重启' }); return }
      const r = restarter.request({ force: body?.force === true, maxWaitMs: clampMaxWait(body?.maxWaitMin) })
      if (!r.accepted) { json(res, 409, { ok: false, error: '已经在重启了', restart: restartView() }); return }
      json(res, 202, { ok: true, restart: restartView() })
    })

    // claude-task 后台做完写的通知：投进鱼的会话（和 /say 一样只给 id 和路径；8 秒内没报错就算投进去了）
    const courier = makeNoticeCourier({
      dir: H.noticesDir,
      sessionId: () => (say.ready() ? 'ready' : null),
      log: (msg) => console.log(`${TAG} ${msg}`),
      deliver: async (_sessionId, notice) => {
        const controller = service(ctx, 'sessionController')
        if (!controller || typeof controller.prompt !== 'function') throw new Error('会话服务不可用')
        const job = say.send({
          text: noticeMessage(notice), messageId: notice.id, signal: new AbortController().signal,
          requestId: `desk-fish-notice-${notice.id}-${Math.round(notice.mtimeMs)}`,
        })
        const outcome = await accepted(job)
        if (outcome.error) throw outcome.error
        if (outcome.pending) job.catch((e) => console.warn(`${TAG} 通知 #${notice.id} 投递在后台失败：${e?.message ?? e}`))
      },
    })
    const startCourier = () => {
      const tick = () => { courier.tick().catch((e) => console.warn(`${TAG} 看通知出错：${e?.message ?? e}`)) }
      const timer = setInterval(tick, NOTICE_POLL_MS)
      if (typeof timer.unref === 'function') timer.unref()
      tick()
      return () => clearInterval(timer)
    }
    if (typeof ctx.effect === 'function') {
      try { ctx.effect(startCourier, 'desk-fish: claude-task notices') } catch (e) { console.warn(`${TAG} 起不了通知投递：${e?.message ?? e}`) }
    } else {
      disposers.push(startCourier())
    }

    // 订阅会话事件。DSH 没有 ctx.on、订阅抛错都不影响别的路由：status 就不带 live
    const subscribe = () => {
      let off = null
      try {
        if (typeof ctx.on !== 'function') throw new Error('ctx.on 不可用')
        off = ctx.on('session/event', (session, event) => { live.handle(session, event); access.handle(session, event) })
        console.log(`${TAG} 已订阅会话事件（status 带 fish.live）`)
      } catch (e) {
        live.disable()
        console.warn(`${TAG} 订阅不了会话事件，status 不带 live：${e?.message ?? e}`)
      }
      return () => { try { typeof off === 'function' && off() } catch {} }
    }
    if (typeof ctx.effect === 'function') {
      try { ctx.effect(subscribe, 'desk-fish: live status') } catch (e) {
        live.disable()
        console.warn(`${TAG} 订阅不了会话事件，status 不带 live：${e?.message ?? e}`)
      }
    } else {
      disposers.push(subscribe())
    }

    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        restarter.dispose()
        for (const d of disposers) { try { typeof d === 'function' && d() } catch {} }
      })
    }

    console.log(`${TAG} 路由已挂载：/desk-fish/status /desk-fish/say /desk-fish/plans /desk-fish/chat /desk-fish/life /desk-fish/growth /desk-fish/interact /desk-fish/restart`)
  },
}
