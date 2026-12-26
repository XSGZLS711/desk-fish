// 鼠标在她的哪一边。只取光标的位置，换算成离窗口左上角多远，交给画面，让她看过来、认出你在摸她。
// 不管点了什么、停在哪个窗口里，也不记录、不往外发。

// 离窗口正中这么多像素以内才告诉她。
const REACH = 700
// 隔多少毫秒看一次：在她附近动着、不在附近或刚停下、停了好一会儿。
const BUSY = 40, CALM = 160, RESTING = 500

/**
 * @param {{ cursor: () => {x: number, y: number}, box: () => {x: number, y: number, width: number, height: number}, tell: (at: {x: number, y: number} | null) => void }} host
 *   cursor 是光标在屏幕上的位置，box 是她的窗口，tell 收到窗口里的位置，走远了、不看了时收到一次 null。
 */
export function watchPointer({ cursor, box, tell, setTimeout = globalThis.setTimeout, clearTimeout = globalThis.clearTimeout, now = Date.now }) {
  let timer = null, last = null, near = false, movedAt = 0
  function look() {
    const { x, y } = cursor(), frame = box(), at = { x: x - frame.x, y: y - frame.y }
    const moved = !last || x !== last.x || y !== last.y, was = near
    if (moved) movedAt = now()
    last = { x, y }
    near = Math.hypot(at.x - frame.width / 2, at.y - frame.height / 2) < REACH
    // 停着不动就不用再说一遍。
    if (near ? moved || !was : was) tell(near ? at : null)
    const still = now() - movedAt
    timer = setTimeout(look, near && still < 400 ? BUSY : still < 10_000 ? CALM : RESTING)
  }
  return {
    start() { if (timer === null) look() },
    stop() {
      if (timer === null) return
      clearTimeout(timer)
      timer = last = null
      if (near) tell(null)
      near = false
    },
  }
}
