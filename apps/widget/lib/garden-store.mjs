// 主进程独占这份小存档。一次同步完成读、校验、改名和换内存快照，两次点击之间不会交错。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { GARDEN_VERSION, gardenAction, gardenNews, normalizeGarden, rainOnGarden, settle } from './garden.mjs'

function write(io, file, state) {
  io.mkdirSync(path.dirname(file), { recursive: true })
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    io.writeFileSync(temp, JSON.stringify(state) + '\n', { flag: 'wx', mode: 0o600, flush: true })
    io.renameSync(temp, file)
  } catch (error) {
    if (error.code !== 'EEXIST') io.rmSync(temp, { force: true })
    throw error
  }
}

function load(io, file, now) {
  let text
  try { text = io.readFileSync(file, 'utf8') }
  catch (error) {
    if (error.code === 'ENOENT') return normalizeGarden(null, now)
    throw error // 没权限读取不等于文件坏了，更不能用空存档覆盖。
  }
  let value
  try { value = JSON.parse(text) } catch { value = null }
  if (value?.version > GARDEN_VERSION) throw Error('请用更新的版本打开菜地')
  const state = normalizeGarden(value, now)
  if (!isDeepStrictEqual(value, state)) {
    // 无法解析时从空地开始。旧格式或部分字段损坏时，留底后仍保留能认出的作物和收成。
    const backup = file + '.bad-' + randomUUID()
    io.renameSync(file, backup)
    try { write(io, file, state) }
    catch (error) {
      io.renameSync(backup, file)
      throw error
    }
  }
  return state
}

export function createGardenStore({ home, memory = false, io = fs }) {
  const file = path.join(home, 'garden.json')
  let current
  function step(now, { action, rain = false, speak = false, checkpoint = false } = {}) {
    current ??= memory ? normalizeGarden(null, now) : load(io, file, now)
    let next = action === undefined ? settle(current, now) : gardenAction(current, action, now)
    if (!next) return null
    if (rain) next = rainOnGarden(next, now)
    const news = speak && gardenNews(next)
    if (news) next = news.state
    // 状态轮询最快每秒一次。只在操作、报喜、作息更新时落盘，空箱和干土无变化就不重写。
    const changed = !!(action || news || ((checkpoint || rain) && !isDeepStrictEqual(current.beds, next.beds)))
    if (changed && !memory) write(io, file, next)
    if (changed) current = next
    return { state: next, changed, text: news?.text }
  }
  return { step }
}
