// 读真人动作的曲线。桌面和灯塔画室各有自己的一份 takes.mjs，读法是同一套。
// 每一段都是同一个人一次演完的，身子、手臂、手指、眼睛和脸本来就配合得上，所以整段一起搬过来，不把各处拆开另配。
// 每个量都是「比站直时多了多少」，全是零就是站直的样子，加到姿势上就行。
const { floor, max, min } = Math

const numbers = text => new Int16Array(Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer)

// 左右翻过来时，左边的给右边。这几样除了换边还要变号，手臂本来就都按左手写，不用。
const sideways = /^(shift|hipY|hipZ|twist|bend|tiltY|tiltZ|eyeY|step.X|turn.)$/
const across = key => key.replace(/^(shrug|step|heel|turn|wrist|elbow|palm|curl|raise|brow)([LR])/, (_, part, side) => part + (side === 'L' ? 'R' : 'L'))
const ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x) }

/** 给一份 takes，得到读它的几样工具。 */
export function reader(takes) {
  const clips = Object.fromEntries(Object.entries(takes).map(([name, { seconds, rate, blinks, tracks }]) => [name, {
    seconds, blinks,
    curves: Object.entries(tracks).map(([key, [size, data]]) => ({ key, size, points: numbers(data), rate: /^eye/.test(key) ? 2 * rate : rate })),
  }]))
  const keys = [...new Set(Object.values(clips).flatMap(({ curves }) => curves.map(({ key }) => key)))]
  const mirrored = Object.fromEntries(keys.map(key => [key, [across(key), sideways.test(key) ? -1 : 1]]))
  return {
    length: name => clips[name].seconds,
    /** 这一段里手会不会离开身侧。 */
    raises: name => clips[name].curves.some(({ key, size }) => key.startsWith('raise') && size * 32767 > .4),
    /** 演到第 s 秒时，每个量比站直时多了多少，加到 out 上。flip 是左右翻过来演，only 只要名字对得上的几样。 */
    enact(name, s, { flip = false, gain = 1, only, out = {} } = {}) {
      const { seconds, curves } = clips[name]
      if (s <= 0 || s >= seconds) return out
      for (const { key: name, size, points, rate } of curves) {
        const [key, sign] = flip ? mirrored[name] : [name, 1]
        if (only && !only.test(key)) continue
        const x = min(s * rate, points.length - 3 - 1e-6), i = floor(x), u = x - i, v = 1 - u
        const a = v * v * v / 6, d = u * u * u / 6, b = (3 * u * u * u - 6 * u * u + 4) / 6, c = 1 - a - b - d
        out[key] = (out[key] ?? 0) + gain * sign * size * (a * points[i] + b * points[i + 1] + c * points[i + 2] + d * points[i + 3])
      }
      return out
    },
    /** 演到第 s 秒时眼睛闭了几成。什么时候眨、闭多久，也照真人那一次。 */
    lids(name, s) {
      let close = 0
      for (const [from, to] of clips[name].blinks) close = max(close, ease((s - from) / .09) * (1 - ease((s - to) / .17)))
      return close
    },
  }
}
