// 她往哪儿看。眼睛先到，头慢半拍跟上，盯着一处时眼珠隔一两秒轻轻跳一下。节奏照现成的做法：
// - 头怎么起步、怎么收住：pixi-live2d-display 的 FocusController（MIT，见 LICENSE-pixi-live2d-display.txt）。
// - 眼珠隔多久跳一下：AIRI 的 randomSaccadeInterval（MIT，见 LICENSE-airi.txt）。
const { abs, exp, hypot, max, min, sqrt } = Math
const clamp = (x, a, b) => min(b, max(a, x))

// 平时她的脸朝着画面左边一点，和你差这么多弧度。角度都从正对着你算起，往画面右边、往下为正。
export const REST = -.2
// 头转到头是多少弧度。
const TURN = .5
// 眼睛看到了，头隔多久才动身。
const LAG = .08

// 每行是概率和这一档从第几毫秒开始，每档宽 400 毫秒。
const saccades = [[.075, 800], [.185, 1200], [.31, 1600], [.45, 2000], [.575, 2400], [.625, 2800], [.665, 3200], [.695, 3600], [.715, 4000], [1, 4400]]
export function nextSaccade(random) {
  const r = random()
  return ((saccades.find(([p]) => r <= p) ?? saccades.at(-1))[1] + 400 * random()) / 1000
}

// 有最高速度，起步要加速，快到时提前收住。x、y 的 1 是头能转的最大角度。
function follower() {
  const SPEED = 40 / 7.5, ACCELERATE = 1 / 150
  return {
    x: 0, y: 0, vx: 0, vy: 0,
    to(tx, ty, h, pace) {
      const dx = tx - this.x, dy = ty - this.y, d = hypot(dx, dy)
      if (d < .002) { this.vx = this.vy = 0; return }
      const top = SPEED * pace * h, most = top * ACCELERATE * h * 1000
      let ax = top * dx / d - this.vx, ay = top * dy / d - this.vy
      const a = hypot(ax, ay)
      if (a > most) { ax *= most / a; ay *= most / a }
      this.vx += ax
      this.vy += ay
      const v = hypot(this.vx, this.vy), limit = .5 * (sqrt(most * most + 8 * most * d) - most)
      if (v > limit) { this.vx *= limit / v; this.vy *= limit / v }
      this.x += this.vx
      this.y += this.vy
    },
  }
}

// 眼睛转这么多弧度，眼珠画偏多少。看你的时候要准，看别处时夸张一点，小小的挂件上才看得清。
export const aside = a => 22 * a + 62 * a * abs(a)

export function gazer(random) {
  const head = follower(), eye = { x: 0, y: 0, vx: 0, vy: 0 }
  let hop = { x: 0, y: 0, at: 1 }
  return {
    // 在看什么。share 是头跟着转几成，剩下的归眼睛。pace 是头转得多快，since 是从什么时候开始看的。
    at: { kind: 'rest', yaw: REST, pitch: 0, share: 1, pace: .45, since: 0 },
    head: { yaw: 0, pitch: 0 }, eye,
    // 刚换地方看，先稳稳地看上半秒。
    settle(t) { hop = { x: 0, y: 0, at: t + .5 } },
    // extra 是头此刻还带着多少平时站法里的转动，眼睛要把它补回来。
    step(t, h, extra = { yaw: 0, pitch: 0 }) {
      const { at } = this
      if (t > hop.at) {
        const wait = nextSaccade(random)
        hop = { x: .055 * (2 * random() - 1), y: .035 * (2 * random() - 1), at: t + wait }
      }
      if (!at.since || t - at.since > LAG) {
        head.to(clamp(at.share * (at.yaw - REST), -.44, .74) / TURN, clamp(.55 * at.pitch, -.3, .32) / TURN, h, at.pace)
      }
      const yaw = head.x * TURN, pitch = head.y * TURN, k = 1 - exp(-h / .02), { x, y } = eye
      eye.x += (clamp(aside(at.yaw + hop.x - (yaw + extra.yaw + REST)), -13, 13) - x) * k
      eye.y += (clamp(40 * (at.pitch + hop.y - pitch - extra.pitch), -9, 10) - y) * k
      eye.vx = (eye.x - x) / h
      eye.vy = (eye.y - y) / h
      this.head = { yaw, pitch }
    },
    // 头和眼珠在画面上每秒走几个像素。
    get speed() { return .19 * (abs(eye.vx) + abs(eye.vy)) },
    turning(h) { return 45 * TURN * (abs(head.vx) + abs(head.vy)) / h },
  }
}
