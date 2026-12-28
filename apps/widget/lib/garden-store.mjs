// 主进程独占这份小存档。一次同步完成读、校验、改名和换内存快照，两次点击之间不会交错。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { GARDEN_VERSION, HOUR, WATER_MS, gardenAction, gardenNews, normalizeGarden, rainOnGarden, settle } from './garden.mjs'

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

export function createGardenStore({ home, memory = false, io = fs, steady = () => performance.now() }) {
  const file = path.join(home, 'garden.json')
  let current, saved, lastTick, raining = false
  function step(now, { action, rain, speak = false } = {}) {
    current ??= memory ? normalizeGarden(null, now) : load(io, file, now)
    saved ??= current
    const tick = steady()
    let next = settle(current, now, tick - lastTick)
    if (action !== undefined) next = gardenAction(next, action, now)
    if (!next) return null
    // 作息每分钟读一次。雨刚下时浇足，连续下雨时余水不足十一小时才续。
    const refill = rain && (!raining || next.beds.some(b => b.wetUntil - next.at < WATER_MS - HOUR))
    if (refill) next = rainOnGarden(next, now)
    const news = speak && gardenNews(next)
    if (news) next = news.state
    const dried = current.beds.some((bed, i) => bed.wetUntil && !next.beds[i].wetUntil)
    // 校时破坏了从旧时间戳重算进度的前提。只有余水平移或回拨会丢掉尚未保存的生长时，
    // 才单独记下这次校时。同一次回拨后等时钟追上，不重复写。
    const corrected = current.beds.some((b, i) => b.wetUntil && next.beds[i].wetUntil &&
      (b.wetUntil !== next.beds[i].wetUntil || (now < current.at && b.grown > saved.beds[i].grown)))
    const changed = !!(action || news || refill || dried || corrected)
    if (changed) {
      if (!memory) write(io, file, next)
      saved = next
    }
    // 不写盘的轮询也留住到目前为止的进度，防止下次回拨。需要落盘时必须写成功才换快照。
    current = next
    lastTick = tick
    if (rain !== undefined) raining = rain
    return { state: next, changed, text: news?.text }
  }
  return { step }
}
