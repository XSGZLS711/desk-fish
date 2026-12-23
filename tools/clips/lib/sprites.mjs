/**
 * 旧 2D 挂件的 8 张姿势图和动画：名字、首尾帧、画布。挂件在 2026-12-23 改成只用三维，不再读这些；
 * 图和两段动画留在 docs/img/classic/ 作资料，tools/clips/ 按这里的约定处理片子。
 *
 * 每个姿势可以有一段 VP9 带透明通道的 WebM：
 *   <姿势>.webm          循环；首帧 = 尾帧 = <姿势>.png
 *   <姿势>-in.webm       从 idle 进这个姿势；首帧 = idle.png，尾帧 = <姿势>.png（只有 ANIM_SEGMENT_POSES）
 *   <姿势>-out.webm      从这个姿势回 idle；首帧 = <姿势>.png，尾帧 = idle.png
 *   idle-<动作>.webm     小动作；首尾帧都是 idle.png（动作名见 IDLE_ACTIONS）
 */

/** 相对仓库根目录。 */
export const SPRITE_DIR = 'docs/img/classic/sprites-v2'
export const ANIM_DIR = 'docs/img/classic/anim'
/** 全部姿势图名（不带 .png）。 */
export const SPRITE_NAMES = Object.freeze(['idle', 'sleep', 'watch', 'write', 'done', 'happy', 'phone', 'surprised'])
/**
 * 动画画布（像素）：人物那块 240×250 往上多留 50px（举手、跳起来不出画），按 2 倍做成 480×600。
 * box 是人物在画布里的位置：姿势图按 object-fit: contain、底边居中放进 box。
 */
export const ANIM_CANVAS = Object.freeze({ width: 480, height: 600, box: Object.freeze({ x: 0, y: 100, width: 480, height: 500 }) })
/** 有进场/退场段的姿势。 */
export const ANIM_SEGMENT_POSES = Object.freeze(['sleep', 'watch', 'write'])
/** 小动作：伸懒腰、打哈欠、女仆屈膝礼、吐泡泡、东张西望。 */
export const IDLE_ACTIONS = Object.freeze(['stretch', 'yawn', 'curtsy', 'bubbles', 'look'])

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

/**
 * 姿势图在动画画布里的位置（object-fit: contain、底边居中）。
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
