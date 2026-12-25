// 用同一个时钟控制动作、布景和道具。暂停、缩放、后台挂起都不会让其中一层先走。
import { ASLEEP_AT, AWAKE_AT, inComments, motion, penTime, smooth } from './motion.mjs'
import { isDemo, isSmall, playback, sceneOf } from './routine.mjs'
import { activitiesDemo } from './activities.mjs'
import { between, passage } from './passage.mjs'
import { crossing } from './surf.mjs'
import { conversationDemo, phoneReaction } from './conversation.mjs'
import { invitation, sharingDemo } from './sharing.mjs'
import { idleMotion, idler, idlingDemo } from './idle.mjs'
import { crossingMarks, faded, marksAt } from './marks.mjs'

// 右键连播和样片用同一条时间线。每段都给收放道具留出时间，最后回到空手发呆。
const reel = [
  [5, 'drowse'], [16.6, 'sleep'], [19, 'wake'],
  [28, 'receive'], [38, 'translate'], [51.8, 'deliver'],
  [58, 'browse'], [65, 'subtitles'], [70, 'share'], [76, 'respond'],
  [81, 'message'], [88, 'reply'], [94, 'research'],
  [106, 'diary'], [122, 'draw'], [136, 'confirm'], [146, 'celebrate'], [151, 'idle'],
]

function sample(name) {
  if (name === 'activities') return activitiesDemo()
  if (name === 'conversation') return conversationDemo()
  if (name === 'sharing') return sharingDemo()
  if (name === 'idling') return idlingDemo()
  return null
}

// 等你确认时托着腮招一次手要这么久。
const ASKING = 8.3

export function player(initial, { random = Math.random } = {}) {
  // 闲着时隔一到三分钟来一个小动作。solo 是右键菜单点名要看的那一个，站稳后马上开始。
  const small = idler(random)
  let solo = isSmall(initial) ? initial : null
  if (solo) initial = 'idle'
  let demo = sample(initial)
  let cue = demo ? 1 : initial === 'showcase' ? 0 : -1, elapsedReel = 0
  let activity = demo ? demo[0][1].activity : cue === 0 ? 'idle' : initial
  let time = 0, phase = 0, touched = -Infinity, stopped = 0, exchange
  let showing, lastShare, outcome
  let previous, changed, afterWake, blend = .56, settling = 0
  let route, target, elapsed, arriving, replayOnReturn, beat, tap = Infinity, notified = false
  let leftover, parted = Infinity, returned = Infinity
  // 等你确认时问过一遍，照平常站这么多秒再问。你可能好一会儿才来，她不能一直招手。零是正在问。
  let rest = 0
  const standing = () => activity === 'idle' || rest > 0
  // 她正一心看着什么，这会儿先站稳，不换条腿，也不东张西望。
  let steady = false
  // ahead 只在睡熟以后用，看稍后的样子。
  function state(ahead = 0) {
    if (route) return route.frame(elapsed, arriving, beat)
    if (sceneOf(activity) === 'quiet') return onward()(0)
    const p = motion(time + ahead, touched, activity, stopped, phase, notified)
    if (showing && activity === 'share') showing.pose(p, time)
    if (exchange && p.phone) phoneReaction(p, time, activity === 'reply', time - exchange.finish, exchange.rest)
    if (!previous) return p
    const fraction = (settling ? blend - settling : time - changed) / blend
    // 合本换画纸时，笔座、手指各自已有缓动，把退腕留在完整的松指时间内。
    const turning = settling && previous.script?.diary && p.script?.draw
    return between(poseOf(previous, time - changed), p, smooth(fraction), turning ? fraction : undefined)
  }
  // 上一个姿势可能还在慢慢停下，那时存的是函数，按接手后的秒数取。
  function poseOf(last, seconds) { return typeof last === 'function' ? last(seconds) : last }
  // 空手的几段从此刻起 k 秒后的姿势。先记下各个时间，随后时钟归零也能接着算。
  function onward() {
    const at = time, tapped = touched, now = small.now, name = activity, from = phase, idle = standing()
    const last = previous, since = time - changed, span = blend
    return k => {
      const p = idle ? idleMotion(at, tapped, now, k) : motion(at + k, tapped, name, 0, from)
      return last ? between(poseOf(last, since + k), p, smooth((since + k) / span)) : p
    }
  }
  // 离开当前动作时从哪里接。空手时手可能正在动，顺着原来的方向再滑一小段才停，不在半空定住。
  // 庆祝时可能正跳起来，照常落地，手势随着换场淡出去。
  function leaving() {
    if (sceneOf(activity) !== 'quiet') return state()
    const pose = onward()
    return activity === 'celebrate' ? pose : seconds => pose(.18 * (1 - Math.exp(-seconds / .18)))
  }
  // 正要眨眼或正在眨。这时换姿势，眼睛会半闭着停一会儿，像没睡醒。笑眯了眼不算。
  function blinking() {
    const pose = onward()
    return [0, .18].some(k => { const p = pose(k); return p.close - p.delight > .05 })
  }
  // 漫画符号按这段活动自己的时间冒出来。先记下此刻的各个时间，换动作以后没散的几个照原来的路接着走，同时淡掉。
  function symbols() {
    const name = standing() ? 'idle' : activity, tap = time - touched, act = name === 'idle' ? small.now.act : null
    const at = sceneOf(name) === 'translate' ? penTime(time, touched, stopped) : time
    return k => marksAt(name, at + k, { tap: tap + k, act: act && { ...act, t: act.t + k } })
  }
  function part() {
    if (route) return
    leftover = symbols()
    parted = 0
  }
  function frame(ahead) {
    const p = state(ahead)
    p.marks = [...parted < .24 ? faded(leftover(parted), 1 - smooth(parted / .24)) : [],
      ...route ? crossingMarks(beat, (route.duration - elapsed) * (arriving ? 1 : -1)) : faded(symbols()(0), smooth(returned / .2))]
    if (tap >= .64) return p
    // 换场时双手还要接东西，用鳍耳回应触碰。
    const hello = smooth(tap / .16) * (1 - smooth((tap - .18) / .46))
    return { ...p, flick: p.flick + .81 * hello, smile: p.smile + .18 * hello }
  }
  function change(next, replay) {
    if (route) {
      // 退场期间只换目的地。若新活动赶在入场结束前到来，沿已经走过的路径退回水面。
      target = next
      // 还没看向浪花时，来得及换动作。已经出现的纸船要让它划完。
      if (!arriving && route.duration - elapsed > 1.06 && sceneOf(next) !== route.kind &&
        (route.kind !== 'tablet' || elapsed <= .15)) {
        beat = crossing(route.kind, sceneOf(next))
      }
      replayOnReturn = replay && !arriving && next === activity
      return
    }
    if (activity === next && !replay) return
    const last = leaving()
    part()
    if (sceneOf(activity) !== sceneOf(next)) {
      target = next
      route = passage(activity, last)
      beat = crossing(route.kind, sceneOf(next))
      elapsed = 0
      arriving = false
      replayOnReturn = false
      return
    }
    const kind = sceneOf(activity)
    small.reset()
    rest = 0
    notified = false
    blend = kind === 'translate' ? 1.3 : kind === 'quiet' ? .95 : kind === 'phone' ? .69 : .56
    settling = 0
    if (kind === 'sleep') {
      const sleeping = activity === 'sleep' || (activity === 'drowse' && time >= ASLEEP_AT)
      const continuing = !previous && sleeping && (next === 'wake' || next === 'sleep')
      phase += time
      touched = continuing ? touched - time : -Infinity
      time = 0
      previous = continuing ? null : last
    } else {
      previous = last
      phase += time
      time = stopped = 0
      touched = -Infinity
      // 桌上的笔先抬起，放好新纸再开始计时，避免接文件时漏掉开头。
      if (kind === 'translate') settling = blend
    }
    changed = time
    activity = next
  }
  function advance(dt) {
    tap += dt
    parted += dt
    returned += dt
    if (route) {
      // 小动作做到一半被叫走，马上又没事了，也先走完这一趟再回来站好。倒着退会把放下的手又举起来接着做。
      const back = sceneOf(target) === route.kind && !small.act
      elapsed += back ? -dt : dt
      if (back && elapsed <= 0) {
        route = null
        returned = 0
        small.stop()
        change(target, replayOnReturn)
        // 入场中途从回复改成读信，仍算同一次提示。按最后一次选择判断。
        if (arriving) notified = (beat === 'ring' || beat === 'chime') && target === 'message'
        time -= elapsed
      } else if (!back && elapsed >= route.duration) {
        elapsed -= route.duration
        activity = target
        small.reset()
        rest = 0
        phase = stopped = time = settling = 0
        touched = -Infinity
        previous = null
        route = passage(target)
        elapsed = route.duration - elapsed
        arriving = true
        replayOnReturn = false
      }
      return
    }
    if (settling) {
      const step = Math.min(dt, settling)
      settling -= step
      phase += step
      dt -= step
      if (!settling) previous = null
    }
    time += dt
    if (time - changed >= blend) previous = null
    if (standing()) {
      if (solo && !previous) { small.start(solo); solo = null }
      else small.advance(dt, !rest && (cue < 0 || cue >= (demo ?? reel).length), steady)
    }
    // 问和歇之间换过去时，你刚点她引出的回应接着做完。
    if (activity === 'confirm' && cue < 0 && time >= (rest || ASKING) && !blinking()) {
      const wait = rest ? 0 : 20 + 20 * random(), tapped = touched - time
      change('confirm', true)
      rest = wait
      touched = tapped
    }
    if (afterWake !== undefined && time >= AWAKE_AT) {
      change(afterWake)
      afterWake = undefined
    }
  }
  // 桥只报告进展。换道具、读完、敲完和笑完的时机由画面决定，快回复也不会跳过拿手机。
  function converse({ activity: resume, chat }) {
    // 等人回答时，已经开始演的完整回复可以演完。其它信件只记进度，避免反复响铃。
    const fresh = chat && chat.id !== exchange?.id
    if (resume === 'confirm' && (fresh || exchange?.held || exchange?.stage !== 'written')) {
      afterWake = undefined
      if (fresh) exchange = { ...chat, finish: Infinity, rest: 0, held: 'new' }
      else if (!chat) exchange = null
      else if (exchange) {
        if (chat) exchange.stage = chat.stage
        exchange.held ??= activity === 'reply' || (activity === 'message' && time >= 3.55) ? 'reply' : 'message'
      }
      change('confirm')
    } else if (fresh) {
      afterWake = undefined
      // 为这封留言查过资料后，直接回到打字。读信的提示只响一次。
      change(chat.resume ? 'reply' : 'message', true)
      if (!route) notified = true
      exchange = { ...chat, resume, finish: Infinity, rest: 0 }
    } else if (exchange) {
      exchange.resume = resume
      if (chat) exchange.stage = chat.stage
      if (!chat && (exchange.held || exchange.stage !== 'written')) {
        change(resume)
        exchange = null
      } else if (exchange.held) {
        const resumeReply = exchange.held === 'reply' && exchange.stage !== 'read'
        change(resumeReply ? 'reply' : 'message', true)
        if (exchange.held !== 'new' && route && !arriving && elapsed === 0) beat = 'rest'
        if (resumeReply && exchange.stage === 'wait') exchange.rest = 1
        exchange.held = null
      }
    } else change(resume)
  }
  function offerVideo(id, resume) {
    lastShare = id
    afterWake = undefined
    change('share', true)
    showing = invitation(resume)
  }
  function play(dt) {
    advance(dt)
    const progress = activity === 'deliver' ? penTime(time, touched, stopped) : time
    if (outcome && !route && activity === outcome.activity && progress >= outcome.duration) {
      const next = outcome.next
      outcome = null
      if (next) request(next)
    }
    if (showing && !route && time >= showing.end) {
      change(showing.resume)
      showing = null
    }
    if (!exchange || exchange.held || route) return
    if (activity === 'message' && time >= 3.55 && ['write', 'written'].includes(exchange.stage)) change('reply')
    // 写入信号消失时停指核对，等记录真正出现后再笑。再次编辑时可以接着打字。
    if (activity === 'reply' && exchange.stage !== 'written') {
      const delta = exchange.stage === 'wait' ? dt : -dt
      exchange.rest = Math.max(0, Math.min(1, exchange.rest + delta / .26))
    }
    if (activity !== 'reply' || exchange.stage !== 'written' || time < 2.27) return
    if (exchange.finish === Infinity) exchange.finish = time
    if (time - exchange.finish >= 2.26) {
      if (exchange.nextShare) offerVideo(exchange.nextShare, exchange.resume)
      else change(exchange.resume)
      exchange = null
    }
  }
  function follow(data) {
    if (data.chat || exchange) {
      converse(data)
      if (data.cancelShare && exchange) exchange.nextShare = null
      // 同一轮就读到完整回复时，画面可能还在举手机。把下一次分享接在回信的笑容后面。
      if (exchange?.stage === 'written' && data.shareId && data.shareId !== lastShare) {
        exchange.nextShare = data.shareId
      }
      showing = null
      return
    }
    // 正在递平板时继续记下最新活动。一次记录只演一遍，更新浏览状态不会把平板拽回去。
    if (data.shareId && data.shareId !== lastShare) {
      offerVideo(data.shareId, data.activity)
    } else if (showing && !data.cancelShare) {
      // 右键菜单的原片入口只留片刻。入口消失时，已经开始的点头和收屏可以演完。
      showing.resume = data.activity
    } else {
      change(data.activity)
      showing = null
    }
  }
  function request(data) {
    // 只有亲手点名才重新开始。预览启动后会把同一个选择再同步一次，不能让动作从头再来。
    if (isSmall(data.activity)) {
      if (data.manual) solo = data.activity
      data = { ...data, activity: 'idle' }
    } else solo = null
    // 正式挂件的气泡会先结束。把递稿和庆祝的时长从道具到位后算起，再接最新状态。
    // 新任务、留言、确认和手动切换随时可以打断，离线时也能把本地译稿递完。
    if (outcome && !data.finish && !data.manual && !data.chat && !data.shareId &&
        data.activity !== 'translate' && data.activity !== 'confirm') {
      outcome.next = data
      return
    }
    outcome = data.finish ? { activity: data.activity, duration: data.activity === 'deliver' ? 3.35 : 3.42 } : null
    if (data.activity === 'showcase' || isDemo(data.activity)) {
      if (!data.manual && cue !== -1) return
      demo = sample(data.activity)
      elapsedReel = 0
      cue = demo ? 1 : 0
      afterWake = undefined
      change(demo ? demo[0][1].activity : 'idle', true)
      exchange = showing = lastShare = null
      return
    }
    if (demo) lastShare = null
    demo = null
    cue = -1
    if (!data.manual && !data.interrupt && (data.chat || exchange || showing || data.shareId)) return follow(data)
    const { play, afterWake: queued } = playback(afterWake, data)
    afterWake = queued
    const replay = data.manual && play != null
    if (play !== undefined) change(play, replay)
    exchange = showing = null
  }
  function tick(dt) {
    // 从任意动作开始连播时，等手上的物件收好再计时。暂停和隐藏窗口也暂停整条时间线。
    const sequence = demo ?? reel
    if (cue < 0 || cue >= sequence.length || (elapsedReel === 0 && route)) return play(dt)
    const [at, next] = sequence[cue]
    elapsedReel += dt
    if (elapsedReel < at) return play(dt)
    const remainder = elapsedReel - at
    play(dt - remainder)
    if (demo) {
      follow(next)
      if (next.small) small.start(next.small)
    } else change(next, false)
    cue++
    play(remainder)
  }
  // 正陪你玩的时候别去做小动作。做到一半的放下，手沿原来的路收回来，下一个重新等。
  function hush() {
    if (activity !== 'idle' || route || settling) return
    if (!small.act) { small.later(); return }
    part()
    previous = leaving()
    changed = time
    blend = .92
    small.stop()
  }
  function touch() {
    if (route || settling) {
      if (tap >= .64) tap = 0
      return
    }
    if (showing) {
      if (showing.acknowledge(time)) tap = 0
      return
    }
    if (frame().look > 0 || time - touched < 2.33) return
    if (sceneOf(activity) === 'translate' || inComments(activity)) {
      stopped = time - penTime(time, touched, stopped)
    }
    // 小动作做到一半被点到，手沿原来的路收回来，同时抬头看过去。
    if (activity === 'idle') hush()
    else small.later()
    touched = time
  }
  const busy = () => route || previous || tap < .64 || time - touched < 2.33 || demo || cue >= 0
  const asleep = () => activity === 'sleep' || (activity === 'drowse' && time >= ASLEEP_AT)
  // 睡熟以后，从 a 到 b 身上最多挪几个像素（中号挂件）。蹭鲸鱼和抖耳朵比呼吸快得多，最后一项是身子自己在晃。
  const moved = (a, b, seconds) => 1.6 * Math.abs(b.breath - a.breath) + 8.8 * Math.abs(b.snuggle - a.snuggle) +
    6.9 * Math.abs(b.flick - a.flick) + .5 * seconds
  // 睡熟以后每秒换二十张。从此刻起几张以内，她身上最多只挪半个像素。
  function calm() {
    const now = state()
    let k = 0
    while (k < 6 && moved(now, state((k + 1) / 20), (k + 1) / 20) < .5) k++
    return k
  }
  return {
    frame, request, advance: tick, touch, hush,
    steady(on) { steady = on },
    // 站定以后还有几秒才接着动。正在动、正在做小动作时是零。
    get lull() { return standing() && !route ? small.lull : 0 },
    get clock() { return time + phase },
    get activity() { return activity },
    get moving() { return !!route },
    // 站着、手上没有事、也没在做小动作，眼神和表情才归她自己，见 attention.mjs。连播时照样片演。
    get free() { return standing() && !route && !small.act && !demo && cue < 0 },
    // 正在做的待机小动作。发呆和换场时为空。
    get small() { return activity === 'idle' && !route ? small.act ?? null : null },
    // 只改变采样密度。换道具、同一场景内的过渡、触碰和连播保持原来的绘制速度。
    get fps() {
      if (busy()) return 30
      if (asleep()) return calm() ? 20 : 30
      if (standing()) return small.act ? 30 : small.pace
      if (activity === 'celebrate' && time > 3.42) return 12
      return 30
    },
    // 睡着时隔多少秒真画一张就够，中间的从前后两张叠出来。零是每一张都要真画。
    get still() {
      const k = asleep() && !busy() ? calm() : 0
      return k > 1 ? k / 20 : 0
    },
  }
}
