/**
 * 远程重启 DSH（POST /desk-fish/restart）的逻辑部分：判断能不能动手、什么时候动手、起哪个小脚本。
 *
 * 为什么要桥来做：ssh 进 Windows 的进程在另一个会话（session 0）里，
 *   ① 从那里启动的 DSH 不会出现在用户桌面上；
 *   ② 也给不了 DSH 的窗口发消息，只能 taskkill /F 硬杀，鱼正在干的活就断了。
 * 桥插件跑在 DSH 的 Desktop Host 进程里，和用户桌面同一个会话。它等 DSH 空下来，再起
 * PowerShell 小脚本 restart-dsh.ps1（-Detach：先用 Start-Process 把自己的隐藏副本起成独立进程再退出，见 ps1 开头）：给 DSH 窗口发"会话结束"消息让它正常退出（不弹确认框、Desktop Host
 * 正常收尾），等主进程退出，再把 DeepSeek Harness.exe 重新打开（窗口出现在桌面上）。
 *
 * "空下来"用 DSH 自己退出前的判断（dsh-desktop-host 的 hasDesktopActiveTasks）：所有会话的 agent 都不在
 * running、没有排队的回合/步骤、没有 running/stopping 的 job。拿不到 agents/jobs 服务时退回 dsh-bili-whale
 * 的办法：鱼的会话文件多久没写过。另外 inbox 里有没回的来信（15 分钟内的）也等。
 * 要连续两次检查都空才动手（回合之间可能有几秒空档）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { INBOX_ID_RE } from './state.js'

export const RESTART_POLL_MS = 15 * 1000
export const RESTART_MAX_WAIT_MS = 30 * 60 * 1000
export const RESTART_MAX_WAIT_LIMIT_MS = 6 * 60 * 60 * 1000
export const SESSION_IDLE_MS = 3 * 60 * 1000
export const INBOX_FRESH_MS = 15 * 60 * 1000
export const LAUNCH_RETRY_MS = 3 * 60 * 1000
export const RESTART_LOG_TAIL = 12

/**
 * DSH 有没有正在跑的活（和 Desktop Host 退出前问的一样）。
 * @returns true / false；服务拿不到或接口不对时 null（交给别的办法判断）
 */
export function desktopBusy(agents, jobs) {
  if (!agents || typeof agents.list !== 'function' || !jobs || typeof jobs.list !== 'function') return null
  try {
    const live = agents.list() ?? []
    const agentBusy = live.some((a) => a?.status === 'running' || (a?.inbox?.nextTurn?.length ?? 0) > 0 || (a?.inbox?.nextStep?.length ?? 0) > 0)
    if (agentBusy) return true
    return [undefined, ...live].some((a) => (jobs.list(a?.id) ?? []).some((j) => j?.status === 'running' || j?.status === 'stopping'))
  } catch {
    return null
  }
}

/** 鱼的会话文件：$DSH_HOME/sessions/<工作目录编码>/<sessionId>/session.v4.jsonl.zstd，有多个取最新的。 */
export function findSessionFile(dshHome, sessionId) {
  if (!sessionId) return null
  const stack = [path.join(dshHome, 'sessions')]
  let best = null
  let guard = 0
  while (stack.length && guard < 5000) {
    guard += 1
    const dir = stack.pop()
    let ents = []
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { continue }
    for (const e of ents) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) stack.push(p)
      else if (e.name === 'session.v4.jsonl.zstd' && path.basename(dir) === sessionId) {
        try {
          const mt = fs.statSync(p).mtimeMs
          if (!best || mt > best.mtimeMs) best = { file: p, mtimeMs: mt }
        } catch {}
      }
    }
  }
  return best
}

/** inbox 里 maxAgeMs 以内、还没回的来信封数（更老的当她忘了，不拦重启）。 */
export function freshInbox(dir, { now = Date.now(), maxAgeMs = INBOX_FRESH_MS } = {}) {
  let names = []
  try { names = fs.readdirSync(dir) } catch { return 0 }
  let n = 0
  for (const name of names) {
    if (!name.endsWith('.json') || !INBOX_ID_RE.test(name.slice(0, -5))) continue
    try { if (now - fs.statSync(path.join(dir, name)).mtimeMs < maxAgeMs) n += 1 } catch {}
  }
  return n
}

/**
 * 现在能不能重启。
 * @param busy desktopBusy() 的结果（null = 不知道）
 * @param sessionMtimeMs 鱼会话文件的 mtime（busy 为 null 时才看）
 * @param inboxFresh freshInbox() 的结果
 * @returns { idle: boolean, reason: null | 'tasks' | 'session' | 'inbox' }
 */
export function idleVerdict({ busy = null, sessionMtimeMs = null, inboxFresh = 0, now = Date.now(), sessionIdleMs = SESSION_IDLE_MS } = {}) {
  if (busy === true) return { idle: false, reason: 'tasks' }
  if (busy === null && Number.isFinite(sessionMtimeMs) && now - sessionMtimeMs < sessionIdleMs) return { idle: false, reason: 'session' }
  if (inboxFresh > 0) return { idle: false, reason: 'inbox' }
  return { idle: true, reason: null }
}

export const WAIT_REASON_TEXT = {
  tasks: 'DSH 里有任务在跑',
  session: '鱼的会话 3 分钟内还在写',
  inbox: '有挂件来信还没回',
  settling: '刚空下来，再确认一次',
}

/** 交给 PowerShell / 新起的 DSH 之前去掉 Desktop Host 自己的变量：带着 ELECTRON_RUN_AS_NODE 启动 exe 不会开窗口，只会当 node 跑。 */
export function cleanEnv(env = process.env) {
  const out = { ...env }
  for (const k of Object.keys(out)) {
    if (/^ELECTRON_/i.test(k) || /^NODE_(OPTIONS|CHANNEL_FD|CHANNEL_SERIALIZATION_MODE|UNIQUE_ID)$/i.test(k)) delete out[k]
  }
  return out
}

export function powershellPath(env = process.env) {
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows'
  return path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

/**
 * 起小脚本的命令。
 * - 设了 DESK_FISH_RESTART_HELPER（测试用）：用当前 node 跑那个脚本，参数同下。
 * - Windows：powershell.exe -File restart-dsh.ps1 -Detach -MainPid <主进程> -Exe <DeepSeek Harness.exe> -Log <restart.log>
 *   不能用 node 的 detached 起：那是 DETACHED_PROCESS（没有控制台），Windows PowerShell 5 会一行不跑就退出码 0（2026-11-06 实测）。
 *   普通子进程在 Desktop Host 的 job 里、DSH 退出时会被杀，所以 -Detach 让它再起一个不在 job 里的副本，自己马上退出。
 * - 其它平台：null（不支持）。
 */
export function restartCommand({ platform = process.platform, env = process.env, script, mainPid, exe, log, graceSec = 60, nodePath = process.execPath } = {}) {
  const args = ['-MainPid', String(mainPid), '-Exe', exe, '-Log', log, '-GraceSec', String(graceSec)]
  if (env.DESK_FISH_RESTART_HELPER) return { file: nodePath, args: [env.DESK_FISH_RESTART_HELPER, ...args] }
  if (platform !== 'win32') return null
  return {
    file: powershellPath(env),
    args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Detach', ...args],
  }
}

/** POST 体里的 maxWaitMin → 毫秒（1 分钟到 6 小时，默认 30 分钟）。 */
export function clampMaxWait(min) {
  const n = Number(min)
  if (!Number.isFinite(n) || n <= 0) return RESTART_MAX_WAIT_MS
  return Math.min(RESTART_MAX_WAIT_LIMIT_MS, Math.max(60 * 1000, Math.round(n * 60 * 1000)))
}

/** restart.log 最后几行（新起的 DSH 用它告诉 Mac 上一次是正常退出还是硬杀的）。 */
export function readRestartLog(file, { lines = RESTART_LOG_TAIL, maxBytes = 16 * 1024 } = {}) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const size = fs.fstatSync(fd).size
    const len = Math.min(size, maxBytes)
    const cut = size > len // 多读前面一个字节：它是换行，第一行就是完整的
    const buf = Buffer.alloc(len + (cut ? 1 : 0))
    fs.readSync(fd, buf, 0, buf.length, size - buf.length)
    const partial = cut && buf[0] !== 0x0a
    const all = buf.subarray(cut ? 1 : 0).toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
    if (partial) all.shift()
    return all.filter((l) => l.trim()).slice(-lines)
  } catch {
    return []
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd) } catch {}
  }
}

/**
 * 重启的状态机。等待用定时器轮询，时钟、定时器、检查和启动都可注入（测试用）。
 *   idle → waiting（等空下来，连续两次空才算）→ launched（小脚本已起，DSH 马上会退）
 *   waiting → gave-up（等太久）/ idle（DELETE 取消）；launching 出错 → failed。
 * launched 之后 LAUNCH_RETRY_MS 内不接新请求（DSH 应该已经在退了）；过了还活着说明小脚本没成，可以再来。
 *
 * @param check () => { idle, reason }
 * @param launch () => void（同步起子进程，抛错算失败）
 */
export function makeRestarter({
  check, launch, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout,
  pollMs = RESTART_POLL_MS, bootAt = now(),
} = {}) {
  let st = { phase: 'idle', bootAt: new Date(bootAt).toISOString() }
  let timer = null
  let settled = false // 上一次检查已经是空的

  function stopTimer() { if (timer) { clearTimer(timer); timer = null } }
  function schedule() { stopTimer(); timer = setTimer(tick, pollMs); timer?.unref?.() }

  function tick() {
    timer = null
    if (st.phase !== 'waiting') return
    const t = now()
    let v
    try { v = check() } catch (e) { v = { idle: false, reason: 'tasks', error: String(e?.message ?? e) } }
    st.checkedAt = new Date(t).toISOString()
    if (st.force || (v.idle && settled)) { fire(t); return }
    if (v.idle) { settled = true; st.waitingFor = 'settling' } else { settled = false; st.waitingFor = v.reason }
    if (t - Date.parse(st.requestedAt) >= st.maxWaitMs) {
      st = { ...st, phase: 'gave-up', endedAt: new Date(t).toISOString() }
      return
    }
    schedule()
  }

  function fire(t) {
    st = { ...st, phase: 'launching', waitingFor: null }
    try {
      launch()
      st = { ...st, phase: 'launched', launchedAt: new Date(t).toISOString() }
    } catch (e) {
      st = { ...st, phase: 'failed', error: String(e?.message ?? e), endedAt: new Date(t).toISOString() }
    }
  }

  function busyPhase(t) {
    if (st.phase === 'waiting' || st.phase === 'launching') return true
    return st.phase === 'launched' && t - Date.parse(st.launchedAt) < LAUNCH_RETRY_MS
  }

  return {
    /** 发起一次重启。已经在进行中返回 { accepted:false }。force = 不等空下来，马上动手。 */
    request({ force = false, maxWaitMs = RESTART_MAX_WAIT_MS } = {}) {
      const t = now()
      if (busyPhase(t)) return { accepted: false, state: this.snapshot() }
      settled = false
      st = { phase: 'waiting', bootAt: st.bootAt, requestedAt: new Date(t).toISOString(), force: !!force, maxWaitMs, waitingFor: null }
      tick()
      return { accepted: true, state: this.snapshot() }
    },
    /** 取消还在等的那次。返回是否真的取消了。 */
    cancel() {
      if (st.phase !== 'waiting') return false
      stopTimer()
      st = { ...st, phase: 'idle', cancelledAt: new Date(now()).toISOString(), waitingFor: null }
      return true
    },
    /** 小脚本起了但报错退出（启动器退出码不是 0、spawn 的 error 事件）：launched → failed。 */
    fail(error) {
      if (st.phase !== 'launched') return false
      st = { ...st, phase: 'failed', error: String(error), endedAt: new Date(now()).toISOString() }
      return true
    },
    snapshot() { return { ...st } },
    dispose() { stopTimer() },
  }
}
