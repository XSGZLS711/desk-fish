// 读到分享记录才邀请人看。沿用第 10 段的平板、指腹握点和翻屏方向，等待和回应用自己的时间。
import { smooth } from './motion.mjs'
import { follower, playbackCommand } from './follow.mjs'

const ramp = (t, a, b) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d))
const ready = 3.52

export function invitation(resume) {
  let answered = Infinity, fold = 7.72
  return {
    resume,
    get end() { return fold + 1.96 },
    acknowledge(t) {
      if (t >= fold || answered !== Infinity) return
      // 提早碰她也记住这一下，等屏幕转稳才笑。连点不会重新计时。
      answered = Math.max(t, ready)
      fold = answered + 1.64
      return t < ready - .3
    },
    pose(p, t) {
      const answer = t - answered
      const back = t - fold
      const interested = pulse(t, .28, .61, .83, 1.27)
      const lift = ramp(t, 1.09, 1.77) * (1 - ramp(back, 1.12, 1.89))
      const eyes = ramp(t, .95, 1.22) * (1 - ramp(back, .95, 1.51))
      // 递稳后瞥一眼屏幕角落，又抬眼等人。有人回应就从当前视线接着点头。
      const peek = pulse(t, 4.08, 4.41, 4.76, 5.14) * (1 - ramp(answer, 0, .31))
      const tip = pulse(t, 4.22, 4.64, 4.79, 5.36) * (1 - ramp(answer, 0, .44))
      const ask = pulse(t, 5.39, 5.73, 6.07, 6.54) * (1 - ramp(answer, 0, .32))
      const nod = pulse(answer, .09, .37, .44, .72)
      const happy = pulse(answer, .12, .58, .96, 1.71)
      const laugh = pulse(answer, .47, .68, .93, 1.22)
      const settle = pulse(t, 6.67, 7.28, 7.67, 8.48) * (1 - ramp(answer, 0, .32))
      // 回应先落在脸上，脚尖稍晚荡起来。没等到回应时只歪头问一下，收屏前松下来。
      p.reach = p.swipe = 0
      p.kick = .61 * pulse(answer, .31, .77, .85, 1.45)
      p.tiltX = .084 * nod - .043 * interested + .036 * tip
      p.tiltZ = -.078 * interested + .064 * pulse(t, 1.54, 2, 2.34, 2.99) - .065 * tip
        + .135 * pulse(t, 5.22, 5.84, 6.67, 7.46) * (1 - ramp(answer, 0, .5)) - .066 * happy
      p.look = lift * (1 - .29 * tip - .18 * nod)
      p.hairTurn = ramp(t, 1.21, 1.91) * (1 - ramp(back, 1.24, 1.96)) - .14 * tip - .1 * nod
      p.gaze = 6.8 * (eyes - lift) - 4.6 * peek + 2.2 * ask + 3.8 * interested
      p.down = .76 * (1 - eyes) * (1 - .49 * interested) + .72 * peek
      p.intent = .62 * pulse(t, 0, .22, .37, .71)
      p.notice = Math.max(.94 * interested, .73 * pulse(t, 1.05, 1.3, 1.48, 1.89),
        .6 * ask, .73 * pulse(answer, 0, .17, .25, .53), .23 * lift)
      p.flick = .78 * pulse(t, .46, .64, .73, 1.04) - .28 * pulse(t, .86, 1.08, 1.17, 1.48)
        + .45 * ask + .91 * pulse(answer, 0, .2, .28, .57) - .32 * laugh
      p.joy = Math.max(.34 * lift, .47 * settle, happy)
      p.round = Math.max(.82 * interested, .64 * ask)
      p.laugh = .96 * happy
      p.parted = Math.max(.87 * p.round, .81 * pulse(t, 1.58, 1.86, 2.06, 2.41),
        .51 * pulse(t, 2.42, 2.69, 2.81, 3.29), p.laugh)
      p.smile = Math.max(.13 + .23 * lift - .1 * p.round, .45 * pulse(t, .72, 1.08, 1.27, 1.78),
        .53 * settle, .98 * happy)
      p.delight = laugh
      p.close = Math.max(pulse(t, .82, .9, .94, 1.07), pulse(t, 3.48, 3.57, 3.61, 3.73),
        laugh, pulse(back, .68, .78, .82, .96))
      // 先抬到胸前，双手绕边框翻过去。画面一直朝外时帆船也保持向前。
      p.present = ramp(t, 2.04, 3.23) * (1 - ramp(back, .09, 1.32))
      p.offer = ramp(t, 2.64, ready) * (1 - ramp(back, 0, .56)) * (1 - .23 * tip - .27 * nod)
      p.cradle = (.72 + .24 * interested) * ramp(t, 0, .52) * (1 - p.present) * (1 - ramp(back, 1.24, 1.96))
      p.film = p.present * ramp(t, 2.41, 9.18)
    },
  }
}

// 演示只构造本地数据。模拟编号在主进程菜单和网页里都没有入口。
export function sharingDemo() {
  const follow = follower()
  const start = Date.UTC(2026, 11, 16, 7, 0)
  const iso = s => new Date(start + 1000 * s).toISOString()
  return [0, 5, 10, 15, 20].map(second => {
    const at = iso(second)
    const live = { phase: 'watching', tool: second === 5 ? 'bili.mjs video' : 'bili.mjs feed', at, since: at }
    const latest = second < 5 ? null : { at: iso(5), channel: '评论分享', bv: 'BV1Demo00001', fish: '看这条小船！' }
    const json = { ok: true, at, fish: { state: 'awake', live }, chat: { latest } }
    return [second, playbackCommand(follow({ json, now: Date.parse(at) }))]
  })
}
