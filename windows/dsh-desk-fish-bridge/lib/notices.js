/**
 * claude-task 的通知：$DESK_FISH_HOME/notices/<方案号>-<research|deploy>.json。
 *
 * claude-task 的调研 / 部署在后台跑（要好几分钟），做完写一个通知文件：
 *   { "id": "20261108-a1b2-deploy", "plan": "20261108-a1b2", "kind": "deploy", "ok": true, "at": "...", "text": "给老大的话" }
 * 桥每隔一会儿看一眼这个目录，见到新的就往鱼的会话里投一行（和挂件来信一样，只给 id 和路径，不给内容）：
 *   （claude-task 通知 #<id>：请先用现有的读文件办法读取 <完整路径>，核对后按 persona 里「claude-task 做完时」那节处理，处理完删掉这个文件。）
 * 鱼读到文件（且 id 对得上）才认，私信老大，然后删掉文件。B 站上照抄这行字冒充不了：陌生人写不进她电脑上的 notices/。
 *
 * 同一个文件只投一次（按 文件名 + 修改时间 记在内存里；claude-task 重写了文件就再投）。投递失败下次再试。
 * 每次只投一封，免得一下子塞好几轮对话。桥启动时删掉超过 3 天还没人处理的。
 */
import fs from 'node:fs'
import path from 'node:path'

export const NOTICE_ID_RE = /^[A-Za-z0-9_-]{1,64}-(research|deploy)$/
export const NOTICE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000
export const NOTICE_POLL_MS = 20 * 1000

export function noticeMessage({ id, file }) {
  return `（claude-task 通知 #${id}：请先用现有的读文件办法读取 ${file}，核对后按 persona 里「claude-task 做完时」那节处理，处理完删掉这个文件。）`
}

/** 目录里合格的通知，旧的在前：文件名对、内容是 JSON 且 id 和文件名一致。.tmp 之类的半成品不算 */
export function listNotices(dir) {
  let names
  try { names = fs.readdirSync(dir) } catch { return [] }
  const out = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const id = name.slice(0, -'.json'.length)
    if (!NOTICE_ID_RE.test(id)) continue
    const file = path.join(dir, name)
    let st, body
    try { st = fs.statSync(file); body = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { continue }
    if (!st.isFile() || body?.id !== id) continue
    out.push({ id, file, mtimeMs: st.mtimeMs, at: typeof body.at === 'string' ? body.at : null })
  }
  return out.sort((a, b) => a.mtimeMs - b.mtimeMs)
}

export function countNotices(dir) { return listNotices(dir).length }

/** 删掉超过 maxAge 的（按文件里的 at，没有就看 mtime）；返回删了几个 */
export function cleanNotices(dir, { now = Date.now(), maxAgeMs = NOTICE_MAX_AGE_MS } = {}) {
  let n = 0
  for (const x of listNotices(dir)) {
    const t = Date.parse(x.at ?? '') || x.mtimeMs
    if (now - t > maxAgeMs) { try { fs.unlinkSync(x.file); n++ } catch {} }
  }
  return n
}

/**
 * 投递员。tick() 投一封还没投过的（投出去返回它的 id，没有可投的 / 失败返回 null）。
 * deliver(sessionId, notice) 由插件提供，抛错算失败。sessionId() 取不到（鱼的会话还没建立）就先不投。
 */
export function makeNoticeCourier({ dir, sessionId, deliver, log = () => {} }) {
  const sent = new Map()
  let busy = false
  return {
    async tick() {
      if (busy) return null
      busy = true
      try {
        const sid = sessionId()
        if (!sid) return null
        for (const n of listNotices(dir)) {
          if (sent.get(n.id) === n.mtimeMs) continue
          try {
            await deliver(sid, n)
          } catch (e) {
            log(`claude-task 通知 #${n.id} 投递失败，下次再试：${e?.message ?? e}`)
            return null
          }
          sent.set(n.id, n.mtimeMs)
          log(`已把 claude-task 通知 #${n.id} 投进鱼的会话`)
          return n.id
        }
        return null
      } finally {
        busy = false
      }
    },
  }
}
