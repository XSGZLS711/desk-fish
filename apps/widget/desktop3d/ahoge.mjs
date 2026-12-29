// 头顶那根呆毛，照视频里的大肥鱼：一弯月牙，从发旋起来往她右手边弯，尖朝下。模型文件不用改，载入时弯过来。
// 单位和 portrait.mjs 一样：y 从头顶往下，200 个单位是模型里的 1。
const { atan2, cos, hypot, sin, PI } = Math

/** 弯过以后是哪块网格、绕着哪个圆心，从发根数到发梢是多少弧度，从圆心正下方算起，往她左手边转。 */
export const AHOGE = { part: '15__', x: -86, y: 143, from: .873, to: 4.363 }
// 模型上的往左绕了一大圈，圆心在这里，一圈的正中离圆心多远。弯过去以后的半径，粗细是原来的几成。
const LOOP = { x: 17, y: 109, from: .2, to: 4.79, middle: 93 }, ROUND = 100, THICK = .85

/** 把模型上那一大圈绕着圆心翻个面、收短一截。geometry 直接改。 */
export function crescent({ attributes: { position, normal }, index }) {
  for (let i = 0; i < position.count; i++) {
    const x = 200 * position.getX(i) - LOOP.x, y = LOOP.y - 701 + 200 * position.getY(i), was = (atan2(-x, -y) + 2 * PI) % (2 * PI)
    const now = AHOGE.from + (AHOGE.to - AHOGE.from) * (was - LOOP.from) / (LOOP.to - LOOP.from), far = ROUND + THICK * (hypot(x, y) - LOOP.middle)
    position.setXY(i, (AHOGE.x + far * sin(now)) / 200, (701 - AHOGE.y - far * cos(now)) / 200)
    // 朝外多少、朝梢多少不变，跟着转到新的方向上。
    const [a, b] = [normal.getX(i), normal.getY(i)], out = -a * sin(was) - b * cos(was), on = -a * cos(was) + b * sin(was)
    normal.setXY(i, out * sin(now) + on * cos(now), -out * cos(now) + on * sin(now))
  }
  // 翻了面，三角的朝向也要翻。
  for (let t = 0; t < index.count; t += 3) { const [a, b] = [index.getX(t + 1), index.getX(t + 2)]; index.setX(t + 1, b); index.setX(t + 2, a) }
  for (const changed of [position, normal, index]) changed.needsUpdate = true
}
