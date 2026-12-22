/**
 * 小屋里的点选（纯函数，不碰 DOM）：戳她几下该说什么、睡着时几下才叫得醒、台灯的开关、笔记本上显示什么。
 * 测试：test/interact.test.mjs。
 */

// ───────────────────────── 戳她 ─────────────────────────
/** 两下相隔不到这么久算同一串连戳（台词「嘿嘿」→「痒」→「别戳啦」按串里第几下）。 */
export const POKE_STREAK_MS = 8_000
/** 单日超过这么多次，台词换成不耐烦的（不扣成长，只是嘴上说说）。 */
export const POKE_DAY_LIMIT = 30
export const POKE_LINES = Object.freeze(['嘿嘿', '痒', '别戳啦'])
export const POKE_TIRED_LINES = Object.freeze(['……', '够了哦', '再戳人家要生气啦', '老大手不酸吗'])
/** 正拿着手机回消息时被戳，说这句。 */
export const WAKE_PHONE_LINE = '等下，在回你消息呢'
/** 睡着时前两下的嘟囔。 */
export const SLEEP_TAP_LINE = '唔……'
/** 睡着时 WAKE_TAP_WINDOW_MS 内连戳 WAKE_TAPS 下才醒。 */
export const WAKE_TAPS = 3
export const WAKE_TAP_WINDOW_MS = 10_000
export const WAKE_LINE = '……叫我干嘛'

/** 本机日历的那一天：2026-11-09 */
export function dayKey(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ───────────────────────── 戳的计数 ─────────────────────────
export function createPokes() { return { streak: 0, lastAt: null, day: null, dayCount: 0, taps: [] } }
/**
 * 戳了一下。now 是页面的钟（毫秒，连戳 / 叫醒的间隔用它），day 是今天（dayKey(Date.now())，单日计数用；省略就按 now 算）；
 * asleep：她正睡着（前两下只嘟囔，第三下才醒）。
 * @returns {{ pokes: object, line: string|null, wake: boolean }} line 是气泡台词（null 不说话），wake 是这一下把她叫醒了
 */
export function pokeStep(p, { now, day = dayKey(now), asleep = false } = {}) {
  const next = { ...p, day, dayCount: (p.day === day ? p.dayCount : 0) + 1 }
  next.streak = p.lastAt != null && now - p.lastAt < POKE_STREAK_MS ? p.streak + 1 : 1
  next.lastAt = now
  if (asleep) {
    const taps = [...(p.taps ?? []).filter((t) => now - t < WAKE_TAP_WINDOW_MS), now]
    if (taps.length >= WAKE_TAPS) return { pokes: { ...next, taps: [] }, line: null, wake: true }
    return { pokes: { ...next, taps }, line: SLEEP_TAP_LINE, wake: false }
  }
  next.taps = []
  const line = next.dayCount > POKE_DAY_LIMIT
    ? POKE_TIRED_LINES[(next.dayCount - POKE_DAY_LIMIT - 1) % POKE_TIRED_LINES.length]
    : POKE_LINES[Math.min(POKE_LINES.length, next.streak) - 1]
  return { pokes: next, line, wake: false }
}

// ───────────────────────── 台灯 ─────────────────────────
/**
 * - routineOff：作息要不要熄灯（睡觉 / 离线）
 * - user：你点灯设的 true / false；null = 跟作息。作息一切换（她入睡 / 醒来）就清掉
 */
export function createLamp() { return { user: null, routineOff: false } }
export function lampIsOn(l) { return l.user ?? !l.routineOff }
/** 作息切换：灯回到作息定的样子，用户设的失效。没变就原样。 */
export function lampRoutine(l, routineOff) {
  if (Boolean(l.routineOff) === Boolean(routineOff)) return l
  return { ...l, routineOff: Boolean(routineOff), user: null }
}
const setUser = (l, on) => ({ ...l, user: on === !l.routineOff ? null : on })
/** 点一下台灯。 */
export function lampPress(l) { return setUser(l, !lampIsOn(l)) }

// ───────────────────────── 笔记本 ─────────────────────────
export const LAPTOP_SCREEN_MS = 5_000
/** 挂件状态 → 笔记本屏幕上的一句话（live 没有时用）。 */
export const LAPTOP_STATE_TEXT = Object.freeze({ watch: '在忙呢', translate: '在写译稿' })
/** 笔记本屏幕：她当前任务的一句话（life.live 的 detail > 挂件状态），闲着 → null（显示桌面）。 */
export function laptopText({ live = null, state = 'idle' } = {}) {
  if (live && typeof live.detail === 'string' && live.detail.trim() && live.phase !== 'idle') return live.detail.trim()
  if (live && live.phase && live.phase !== 'idle' && live.phase !== 'thinking') return `在${{ watching: '看视频', drawing: '画画', researching: '调研', posting: '发东西', replying: '回话', waiting: '等老大', working: '干活', error: '发呆（刚出错了）' }[live.phase] ?? '忙'}`
  return LAPTOP_STATE_TEXT[state] ?? null
}
