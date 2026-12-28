// 菜地的钟只往前走。时间戳和累计湿土时间都用整数毫秒，房间、主进程和单页共用这一套规则。
import { dayKey } from '../room/lib/interact.mjs'

export const HOUR = 3_600_000
export const WATER_MS = 12 * HOUR
export const BED_COUNT = 3
export const GARDEN_VERSION = 1
export const CROPS = Object.freeze({
  daikon:     { name: '白萝卜', hours: 4 },
  cabbage:    { name: '卷心菜', hours: 8 },
  carrot:     { name: '胡萝卜', hours: 8 },
  strawberry: { name: '草莓', hours: 16, again: 8 },
  tomato:     { name: '番茄', hours: 24, again: 8 },
  corn:       { name: '玉米', hours: 36 },
  pumpkin:    { name: '南瓜', hours: 48 },
})
export const GARDEN_MODELS = Object.freeze([
  'raised-bed', 'seedling', ...Object.keys(CROPS), 'watering-can', 'hoe', 'harvest-basket', 'scarecrow',
])

const known = id => typeof id === 'string' && Object.hasOwn(CROPS, id)
const stamp = n => Number.isSafeInteger(n) && n >= 0 && n <= 253402214400000
const empty = () => ({ crop: null, grown: 0, wetUntil: 0, announced: false })
const duration = id => CROPS[id].hours * HOUR

function normalBed(value, at) {
  const bed = empty()
  if (stamp(value?.wetUntil) && value.wetUntil > at) bed.wetUntil = Math.min(at + WATER_MS, value.wetUntil)
  if (known(value?.crop)) {
    bed.crop = value.crop
    const limit = duration(value.crop)
    if (Number.isFinite(value.grown)) bed.grown = Math.max(0, Math.min(limit, Math.floor(value.grown)))
    bed.announced = bed.grown === limit && value.announced === true
  }
  return bed
}

function record(value) {
  const count = Number.isSafeInteger(value?.count) && value.count > 0 ? value.count : 0
  const day = value?.firstDay
  const valid = typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day)
  return { count, firstDay: count && valid ? day : null }
}

export function normalizeGarden(value, now = 0) {
  const at = stamp(value?.at) ? value.at : stamp(now) ? now : 0
  const beds = Array.from({ length: BED_COUNT }, (_, i) => normalBed(value?.beds?.[i], at))
  const harvest = Object.fromEntries(Object.keys(CROPS).map(id => [id, record(value?.harvest?.[id])]))
  return { version: GARDEN_VERSION, at, beds, harvest }
}

// 只取 [上次结算, 现在] 和湿润时段的交集。回拨时连湿土的截止点也不动，追上以后不会重复生长。
export function settle(state, now) {
  const next = normalizeGarden(state, now)
  if (!stamp(now) || now <= next.at) return next
  for (const bed of next.beds) {
    if (!bed.wetUntil) continue
    const elapsed = Math.min(now, bed.wetUntil) - next.at
    if (bed.crop) bed.grown = Math.min(duration(bed.crop), bed.grown + elapsed)
    if (bed.wetUntil <= now) bed.wetUntil = 0
  }
  next.at = now
  return next
}

// 雨从主进程这次确实读到它时算起。上次关掉应用到现在的天气未知，不拿眼前的雨补过去的干旱。
export function rainOnGarden(state, now) {
  const next = settle(state, now)
  for (const bed of next.beds) bed.wetUntil = next.at + WATER_MS
  return next
}

export function bedInfo(bed, at) {
  const wet = bed.wetUntil > at
  if (!bed.crop) return { stage: 'empty', wet }
  const { name } = CROPS[bed.crop]
  const remaining = duration(bed.crop) - bed.grown
  const progress = bed.grown / duration(bed.crop)
  const stage = !remaining ? 'ripe' : progress < .1 ? 'seed' : progress < .5 ? 'seedling' : 'growing'
  return { name, wet, remaining, progress, stage }
}

// 页面只提一个动作。铲掉时必须带回二次确认时看见的品种。非法、重复或过期的动作一律返回 null。
export function gardenAction(state, action, now) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) return null
  const { type, index, crop, confirm } = action
  if (!Number.isInteger(index) || index < 0 || index >= BED_COUNT) return null
  const fields = Object.keys(action)
  if (!fields.includes('type') || !fields.includes('index')) return null
  const extra = type === 'plant' ? 'crop' : type === 'clear' ? 'confirm' : null
  if (fields.length !== (extra ? 3 : 2) || (extra && !fields.includes(extra))) return null
  const next = settle(state, now)
  const bed = next.beds[index]
  const info = bedInfo(bed, next.at)
  if (type === 'plant' && !bed.crop && known(crop)) {
    next.beds[index] = { ...empty(), crop }
  } else if (type === 'water' && bed.crop && !info.wet && info.remaining > 0) {
    bed.wetUntil = next.at + WATER_MS
  } else if (type === 'harvest' && info.stage === 'ripe') {
    const entry = next.harvest[bed.crop]
    entry.count = Math.min(Number.MAX_SAFE_INTEGER, entry.count + 1)
    entry.firstDay ??= dayKey(next.at)
    const again = CROPS[bed.crop].again
    if (again) {
      bed.grown -= again * HOUR
      bed.announced = false
    } else next.beds[index] = empty()
  } else if (type === 'clear' && bed.crop && confirm === bed.crop) {
    next.beds[index] = empty()
  } else return null
  return next
}

// 调用方只在她能说话时取走提醒。先持久化返回的标记，再发两个窗口共用的那一句。
export function gardenNews(state) {
  const names = new Set()
  const beds = state.beds.map(bed => {
    if (!bed.crop || bed.announced || bed.grown !== duration(bed.crop)) return bed
    names.add(CROPS[bed.crop].name)
    return { ...bed, announced: true }
  })
  if (!names.size) return null
  const list = [...names].join('、')
  const text = '老大，' + list + (names.size > 1 ? '都熟啦！' : list === '番茄' ? '红啦！' : '可以收啦！')
  return { state: { ...state, beds }, text }
}
