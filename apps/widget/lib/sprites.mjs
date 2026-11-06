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
