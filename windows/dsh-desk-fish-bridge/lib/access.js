/**
 * dsh-desk-fish-bridge 的「她的会话不用每次问」：bili-whale 1.x 新开的会话只能写自己的工作文件夹，
 * 写聊天原文、发私信都会停下来等人在 DSH 窗口里点「允许一次」。用户 2026-12-25 选了「一直放行，只限她的会话」。
 * 测试：tests/bridge-access.test.mjs。
 *
 * 只认 bili-whale 自己的指针文件里写着的会话（见 whale.js 的 ownSessions），不按工作文件夹认；
 * DSH 的默认权限、用户自己开的会话都不碰。放行就是 DSH 的 danger-full-access，和她升级前的旧会话一样：
 * 能改这个 Windows 账户能改的任何文件。
 *
 * 不想放行了：建一个空文件 ~/.desk-fish/ask-every-time，之后的新会话就照 DSH 的默认来；已经放开的会话要在 DSH 里改回去。
 *
 * DSH 0.2.1-rc.5 的规矩（读的是装好的代码）：
 *   - 指针文件在 session/created 时还没写好，到 turn/start 才认得出来；工具每次执行都现读权限，这时切赶得上。
 *   - session/event 的监听器里不能往会话里写，要等这一条发完，所以推迟到微任务里再切。
 */
export const FULL_ACCESS = 'danger-full-access'
const TRIES = 3
const RETRY_MS = 50

/**
 * @param {object} options
 * @param {() => string[]} options.sessionIds 她自己的会话 id
 * @param {() => { set(session: object, name: string): void }|undefined} options.presets DSH 的 permissionPresets 服务，没有就 undefined
 * @param {() => boolean} [options.askEveryTime] true 就不放行
 * @param {(msg: string) => void} [options.log]
 */
export function makeAccess({ sessionIds, presets, askEveryTime = () => false, log = () => {}, retryMs = RETRY_MS }) {
  const seen = new Set() // 放过行的会话：每个只切一次，用户在 DSH 里手动改回去也不会马上又被切掉（DSH 重启后会重新切）

  function open(session, left) {
    try {
      const service = presets()
      if (typeof service?.set !== 'function') throw new Error('DSH 里没有 permissionPresets')
      service.set(session, FULL_ACCESS)
      log(`她的会话 ${session.id} 已放行，写文件不再每次问`)
    } catch (e) {
      if (left > 1) { setTimeout(open, retryMs, session, left - 1).unref?.(); return }
      seen.delete(session.id) // 下一轮再试
      log(`没能给她的会话 ${session.id} 放行，写工作文件夹以外的地方仍要在 DSH 里点允许：${e?.message ?? e}`)
    }
  }

  return {
    /** session/event 的监听器；绝不往 DSH 里抛错。返回这一条是不是要放行 */
    handle(session, event) {
      try {
        const id = session?.id
        if (event?.type !== 'turn/start' || typeof id !== 'string' || seen.has(id)) return false
        if (!sessionIds().includes(id) || askEveryTime()) return false
        seen.add(id)
        queueMicrotask(() => open(session, TRIES))
        return true
      } catch {
        return false
      }
    },
  }
}
