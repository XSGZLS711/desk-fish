// 挂件和独立预览各有一个主进程。翻译期间只更新空文件的时间，不写文件名、路径或正文。
import { closeSync, fstatSync, futimesSync, mkdirSync, openSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

const marker = home => join(home, 'translation.active')
const interval = 3000

export function signalTranslation(home) {
  const file = marker(home)
  let fd
  try {
    mkdirSync(home, { recursive: true })
    // 换入本次任务自己的文件。意外退出留下的标记会自然过期。
    const tmp = file + '.' + process.pid
    fd = openSync(tmp, 'wx', 0o600)
    renameSync(tmp, file)
  } catch {
    if (fd != null) {
      closeSync(fd)
      try { unlinkSync(file + '.' + process.pid) } catch {}
    }
    return () => {}
  }
  const timer = setInterval(() => {
    const now = new Date()
    try { futimesSync(fd, now, now) } catch { /* 预览不可用不影响翻译。 */ }
  }, interval)
  timer.unref()
  return () => {
    clearInterval(timer)
    try {
      if (statSync(file).ino === fstatSync(fd).ino) unlinkSync(file)
    } catch { /* 已移走或暂不可写时，交给预览按时间判断。 */ }
    closeSync(fd)
  }
}

export function translatingNow(home, now = Date.now()) {
  try {
    const age = now - statSync(marker(home)).mtimeMs
    return age >= -1 && age < interval * 3
  } catch {
    return false
  }
}
