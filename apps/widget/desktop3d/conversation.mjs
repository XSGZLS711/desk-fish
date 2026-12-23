// 对话使用原来的手机握姿。她先把消息看完，等回复写进记录，拇指停下才抬眼笑。
import { smooth } from './motion.mjs'
import { follower } from './follow.mjs'

const ramp = (t, a, b) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d))

export function phoneReaction(p, t, writing, finished, rest) {
  const free = 1 - p.look
  // 单段试播里的自动笑容留给真正收到回复的时刻。手动轻触仍会得到回应。
  p.laugh *= p.look
  p.parted = Math.max(.87 * p.round, p.laugh, p.look * p.joy * .79)
  p.smile = Math.min(p.smile, .18 + .68 * p.look)
  if (!writing) {
    // 眼睛先移开一小段，头稍后偏过去。久候时偶尔重新读一遍，手机始终留在掌心。
    const wait = t % 8.4
    const eyes = pulse(wait, 2.23, 2.5, 3.03, 3.32) * free
    const think = pulse(wait, 2.35, 2.83, 3.1, 3.59) * free
    const reread = pulse(wait, 5.2, 5.95, 6.96, 7.7) * free
    p.gaze -= 8.4 * eyes + 3.8 * reread
    p.down *= 1 - .8 * eyes
    p.tiltX -= .112 * think
    p.tiltZ += .14 * think
    p.lift += .18 * reread
    p.intent = Math.max(p.intent, .69 * think)
    p.parted = Math.max(p.parted, .33 * think)
    p.kick *= p.look
  } else {
    p.thumbs *= 1 - smooth(rest)
    p.tapL *= 1 - smooth(rest)
    p.tapR *= 1 - smooth(rest)
    p.intent *= 1 - .58 * smooth(rest)
    if (finished < 0) return p
    const stop = ramp(finished, 0, .22)
    const eyes = pulse(finished, .12, .38, 1.64, 2.03)
    const nod = pulse(finished, .24, .77, 1.54, 2.16)
    const grin = pulse(finished, .48, .97, 1.24, 1.95)
    const laugh = pulse(finished, .79, .98, 1.21, 1.51)
    p.thumbs *= 1 - ramp(finished, .1, .56)
    p.tapL *= 1 - stop
    p.tapR *= 1 - stop
    p.intent *= 1 - stop
    p.gaze = p.gaze * (1 - eyes) + 5.8 * (eyes - nod)
    p.down *= 1 - eyes
    p.lift *= 1 - .32 * nod
    p.tiltY *= 1 - nod
    p.tiltZ -= .072 * nod
    p.look = Math.max(p.look, nod)
    p.hairTurn = Math.max(p.hairTurn, pulse(finished, .36, .91, 1.64, 2.26))
    p.notice = Math.max(p.notice, .58 * pulse(finished, .16, .46, .59, .92))
    p.flick += .57 * pulse(finished, .49, .67, .71, 1.04)
    p.smile = Math.max(p.smile, .16 + .81 * grin)
    p.joy = Math.max(p.joy, grin)
    p.parted = Math.max(p.parted, .94 * grin)
    p.laugh = Math.max(p.laugh, .92 * grin)
    p.close = Math.max(p.close * (1 - eyes), laugh)
    p.delight = Math.max(p.delight, laugh)
  }
  return p
}

// 演示用虚构状态，和自动跟随经过同一套判断。这里的时间只安排来信和工作进度。
export function conversationDemo() {
  const follow = follower()
  const start = Date.UTC(2026, 11, 16, 6, 35)
  const iso = seconds => new Date(start + seconds * 1000).toISOString()
  return [0, 5, 10, 15, 20].map(seconds => {
    const at = iso(seconds)
    const live = seconds === 10
      ? { phase: 'replying', detail: '在写回复', tool: 'edit', at, since: at }
      : { phase: 'watching', tool: 'bili.mjs feed', at, since: at }
    const chat = {
      lastIncomingAt: seconds >= 5 ? iso(5) : null,
      latest: seconds >= 15 ? { channel: '私信', at: iso(0), owner: '在看什么呀？', fish: '小鲸鱼呀！' } : null,
    }
    const json = { ok: true, at, fish: { state: 'awake', live }, chat }
    const { activity, chat: event } = follow({ json, now: Date.parse(at) })
    return [seconds, { activity, chat: event }]
  })
}
