/**
 * 人物 sprite 映射：挂件的每个状态该显示 assets/sprites-v2/ 里的哪张图。
 * 纯函数，不依赖 DOM 和 Electron，test/sprites.test.mjs 直接测；renderer.js 按返回值换 <img id="sprite"> 的 src。
 *
 * 8 张图（RGBA 透明底，约 330×410）：
 *   idle.png      站着微笑——idle / offline（加灰度）
 *   sleep.png     闭眼打盹——sleep
 *   watch.png     抱着平板——watch
 *   write.png     坐在自己的小桌前写字——translate（图里自带桌子）
 *   done.png      举着打勾的译稿——translate 完成递文件（body.handoff）
 *   happy.png     举手欢呼——happy
 *   phone.png     低头看手机——看手机（body.reading）
 *   surprised.png 睁大眼睛——收到消息的第一秒（fish:chat-incoming 刚到）
 *
 * 每个姿势还可以有动画（assets/anim/<名>.webm）：有就播，没有就用这张图。名字和首尾帧约定见文件后半的 animSpec / animPlan。
 */

/** 相对 index.html 的目录。 */
export const SPRITE_DIR = 'assets/sprites-v2'
/** 全部图名（不带 .png），预加载和测试都用这个列表。 */
export const SPRITE_NAMES = Object.freeze(['idle', 'sleep', 'watch', 'write', 'done', 'happy', 'phone', 'surprised'])
/** 收到消息后保持 surprised.png 的时长，之后换 phone.png。 */
export const SURPRISED_MS = 1000

/** 状态 → 图名。wait 只是角标，底图和 idle 一样；offline 也用 idle，灰度由 CSS 加。 */
export const STATE_SPRITES = Object.freeze({
  idle: 'idle',
  sleep: 'sleep',
  watch: 'watch',
  translate: 'write',
  wait: 'idle',
  happy: 'happy',
  offline: 'idle',
})

export function spriteSrc(name) {
  if (!SPRITE_NAMES.includes(name)) throw new Error(`没有这张 sprite：${name}`)
  return `${SPRITE_DIR}/${name}.png`
}

/** 预加载顺序：先 idle（首屏），其余按列表。 */
export function spriteSources() {
  return SPRITE_NAMES.map(spriteSrc)
}

/**
 * 选图。优先级从高到低：handoff（递文件）> surprised（刚收到消息）> reading（看手机）> state。
 * @param {{ state?: string, handoff?: boolean, surprised?: boolean, reading?: boolean }} view
 * @returns {{ name: string, src: string, gray: boolean }} gray 为 true 时 CSS 加灰度（offline）
 */
export function spriteFor(view = {}) {
  const state = STATE_SPRITES[view.state] ? view.state : 'idle'
  let name
  if (view.handoff) name = 'done'
  else if (view.surprised) name = 'surprised'
  else if (view.reading) name = 'phone'
  else name = STATE_SPRITES[state]
  return { name, src: spriteSrc(name), gray: state === 'offline' }
}

// ───────────────────────── 动画（assets/anim/*.webm） ─────────────────────────
// 每个姿势可以有一段 VP9 带透明通道的 WebM（Electron 是 Chromium，能播）：有就播，没有就用上面的 PNG。
// 素材怎么做见 docs/clips.md；tools/clips/anim.mjs 也用这里的名字和首尾帧约定。
//
//   <姿势>.webm          循环：停在这个姿势时一直播；首帧 = 尾帧 = <姿势>.png
//   <姿势>-in.webm       进场：从 idle 进这个姿势时先播一次；首帧 = idle.png，尾帧 = <姿势>.png（只有 ANIM_SEGMENT_POSES）
//   <姿势>-out.webm      退场：从这个姿势回 idle 时先播一次；首帧 = <姿势>.png，尾帧 = idle.png
//   idle-<动作>.webm     小动作：闲着时隔一会儿播一次；首尾帧都是 idle.png（动作名见 IDLE_ACTIONS）
//
// 睡觉就是三段接力：sleep-in（入睡）→ sleep（循环）→ sleep-out（醒来），入睡尾帧 = 循环首帧 = 醒来首帧 = sleep.png。

/** 相对 index.html 的动画目录。 */
export const ANIM_DIR = 'assets/anim'
/**
 * 动画画布（像素）：#whale 那块 240×250 往上多留 50px（举手、跳起来不出画），按 2 倍做成 480×600。
 * box 是 #whale 在画布里的位置：姿势图按 object-fit: contain、底边居中放进 box，就是挂件上看到的样子。
 */
export const ANIM_CANVAS = Object.freeze({ width: 480, height: 600, box: Object.freeze({ x: 0, y: 100, width: 480, height: 500 }) })
/** 有进场/退场段的姿势（和 idle 之间切换时播）。其它姿势（递文件、惊讶、看手机、happy）是一下子的事，直接切。 */
export const ANIM_SEGMENT_POSES = Object.freeze(['sleep', 'watch', 'write'])
/** 闲着时偶尔来一下的动作：伸懒腰、打哈欠、女仆屈膝礼、吐泡泡、东张西望。 */
export const IDLE_ACTIONS = Object.freeze(['stretch', 'yawn', 'curtsy', 'bubbles', 'look'])
/** 闲着（idle 状态、画面停在 idle）多久来一个小动作：1–3 分钟随机。 */
export const IDLE_ACTION_DELAY_MS = Object.freeze([60_000, 180_000])
/** 动画多久还没 canplay 就当没有；一次性段播超过片长这么久还没 ended 就当播完。 */
export const ANIM_LOAD_TIMEOUT_MS = 2000
export const ANIM_STALL_MS = 2000

/**
 * 动画名 → 怎么播、首尾帧是哪个姿势。名字不认识就抛错。
 * @returns {{ name: string, kind: 'loop'|'in'|'out'|'action', loop: boolean, start: string, end: string }}
 */
export function animSpec(name) {
  const text = String(name ?? '')
  const m = /^([a-z]+)(?:-([a-z]+))?$/.exec(text)
  if (m && SPRITE_NAMES.includes(m[1])) {
    const pose = m[1]
    if (!m[2]) return { name: text, kind: 'loop', loop: true, start: pose, end: pose }
    if (ANIM_SEGMENT_POSES.includes(pose) && m[2] === 'in') return { name: text, kind: 'in', loop: false, start: 'idle', end: pose }
    if (ANIM_SEGMENT_POSES.includes(pose) && m[2] === 'out') return { name: text, kind: 'out', loop: false, start: pose, end: 'idle' }
    if (pose === 'idle' && IDLE_ACTIONS.includes(m[2])) return { name: text, kind: 'action', loop: false, start: 'idle', end: 'idle' }
  }
  throw new Error(`不认识的动画名：${text}（可以是 ${SPRITE_NAMES.join(' / ')}、${ANIM_SEGMENT_POSES.map((p) => `${p}-in / ${p}-out`).join('、')}、${IDLE_ACTIONS.map((a) => `idle-${a}`).join(' / ')}）`)
}

/** 全部合法的动画名：每个姿势的循环、进场/退场、小动作。 */
export function animNames() {
  return [
    ...SPRITE_NAMES,
    ...ANIM_SEGMENT_POSES.flatMap((p) => [`${p}-in`, `${p}-out`]),
    ...IDLE_ACTIONS.map((a) => `idle-${a}`),
  ]
}

export function animSrc(name) { return `${ANIM_DIR}/${animSpec(name).name}.webm` }

/**
 * 从画面上停着的姿势 from 换到 to 要播哪几段（按顺序；缺的段页面自己跳过）：
 * idle ↔ ANIM_SEGMENT_POSES 之间先播退场再播进场，最后是 to 的循环。
 * from 为 null（一次性段播到一半被打断、刚启动）时直接切到 to 的循环。
 */
export function animPlan(from, to) {
  const target = SPRITE_NAMES.includes(to) ? to : 'idle'
  const steps = []
  const hasSegments = (pose) => pose === 'idle' || ANIM_SEGMENT_POSES.includes(pose)
  if (from && from !== target && hasSegments(from) && hasSegments(target)) {
    if (from !== 'idle') steps.push(animSpec(`${from}-out`))
    if (target !== 'idle') steps.push(animSpec(`${target}-in`))
  }
  steps.push(animSpec(target))
  return steps
}

/** 下一个小动作等多久。 */
export function idleActionDelay(random = Math.random) {
  const [lo, hi] = IDLE_ACTION_DELAY_MS
  return lo + Math.max(0, Math.min(1, random())) * (hi - lo)
}

/** 随机挑一个小动作（跳过 skip 里的，例如没有这个文件）；都不行返回 null。 */
export function pickIdleAction(random = Math.random, skip = null) {
  const left = IDLE_ACTIONS.filter((a) => !skip?.has(`idle-${a}`))
  if (left.length === 0) return null
  return animSpec(`idle-${left[Math.min(left.length - 1, Math.floor(Math.max(0, random()) * left.length))]}`)
}

/**
 * 姿势图在动画画布里的位置（和挂件上 object-fit: contain、底边居中的效果一样）。
 * @param {number} width 姿势图原始宽 @param {number} height 原始高
 * @returns {{ x: number, y: number, width: number, height: number, scale: number }}
 */
export function poseRect(width, height, canvas = ANIM_CANVAS) {
  const { box } = canvas
  const scale = Math.min(box.width / width, box.height / height)
  const w = width * scale
  const h = height * scale
  return { x: box.x + (box.width - w) / 2, y: box.y + box.height - h, width: w, height: h, scale }
}
