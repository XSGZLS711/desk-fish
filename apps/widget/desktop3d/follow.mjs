// 每次读桥只消费一次状态。主进程自己比对原话，窗口只收到动作、阶段和本次对话的序号。
import { CHAT_CLOCK_SLACK_MS, READING_MS, replyKey, shouldShowReply } from '../lib/room.mjs'
import { recordedShare } from '../lib/shares.mjs'
import { mapStatus, statusLive } from '../lib/state.mjs'
import { deskActivity, schedule } from './routine.mjs'

const labels = { read: '收到留言', write: '正在写回复', wait: '等候回复记录', written: '已写下回复' }
const stamp = value => typeof value === 'string' ? Date.parse(value) : NaN
const minute = t => Math.floor(t / CHAT_CLOCK_SLACK_MS) * CHAT_CLOCK_SLACK_MS

// 一次翻评论可能只有五秒。只在连续思考、浏览、读写期间加快采样，休息或离线回到五秒。
export function statusInterval(live) {
  return ['thinking', 'watching', 'replying', 'posting'].includes(live?.phase) ? 1000 : 5000
}

// 标题记的是来信时间。只有整分的标题才放宽到分钟，有秒数的保留原精度。
function matches(writtenFor, from) {
  return writtenFor >= (writtenFor === minute(writtenFor) ? minute(from) : from)
}

export function follower() {
  let report = { state: 'offline' }, previous, lastPoll, listeningSince, incoming = 0, inbox, lastRead = 0
  let serial = 0, pending, chat = null, held, skippedLetter = -Infinity
  let lastLocal, suspended = false, earlyReply, awaitingRemoval = false, sleepingLetter
  const recent = new Map()
  let share = null, shareSerial = 0, blocked = false
  const shared = new Map()

  function clear() {
    if (pending?.channel === '挂件') skippedLetter = lastPoll ?? pending.at
    pending = null
    chat = null
    held = null
    earlyReply = null
  }

  function exchange(json, clock) {
    const latest = json.chat?.latest
    if (latest?.channel !== '私信' && latest?.channel !== '挂件') return
    const at = stamp(latest.at)
    if (!Number.isFinite(at) || at > clock || typeof latest.owner !== 'string' || !latest.owner.trim()) return
    // 已见过的空白回复属于当时的来信。后来补写时，不能把它配给同一分钟内下一条来信。
    const header = latest.channel + replyKey({ at: latest.at, owner: latest.owner })
    const complete = shouldShowReply(json.chat)
    const key = complete ? latest.channel + replyKey(latest) : header
    if (recent.has(key)) return
    const owner = recent.get(header)?.id
    if (complete) recent.delete(header)
    recent.set(key, { id: pending?.channel === latest.channel ? chat.id : null, clock })
    if (recent.size > 32) recent.delete(recent.keys().next().value)
    if (complete && (owner === undefined || owner === chat?.id)) return { at, channel: latest.channel }
  }

  function observe(json, now, enabled, live, sleeping) {
    if (report.state === 'offline') {
      clear()
      lastPoll = inbox = undefined
      awaitingRemoval = false
      sleepingLetter = null
      return
    }
    const at = stamp(json.at)
    const clock = Number.isFinite(at) ? at : now
    const before = lastPoll
    lastPoll = clock
    for (const [key, entry] of recent) {
      if (clock - entry.clock > 2 * READING_MS) recent.delete(key)
    }
    blocked = live?.phase === 'waiting' || live?.phase === 'error'
    const video = recordedShare(json.chat?.latest, at)
    const fresh = video && video.at > (shared.get(video.bv) ?? -Infinity)
    if (fresh) shared.set(video.bv, video.at)
    for (const [bv, seen] of shared) if (clock - seen >= CHAT_CLOCK_SLACK_MS) shared.delete(bv)
    const dm = stamp(json.chat?.lastIncomingAt)
    const count = json.inbox?.pending
    const reading = live?.phase === 'replying' && live.detail === '在看老大的挂件留言'
    const since = reading ? stamp(live.since) : NaN
    // 读私信时间的文件可能短暂缺失。只认本次连续在线期间、且仍在读信时限内的新时间。
    const newDM = dm > incoming && dm <= clock && dm >= listeningSince && clock - dm < READING_MS
    const newLetter = Number.isSafeInteger(count) && count > inbox && before >= listeningSince
    // 桥把读取、清理来信文件都标作看留言。数量减少时不再次提醒。
    const removed = Number.isSafeInteger(count) && count < inbox
    // 删信命令开始和文件数量实际下降可能相隔一次读取。已回过的那封信不再响铃。
    if (removed || newLetter || count === 0) awaitingRemoval = false
    const opened = !removed && !awaitingRemoval && since > lastRead && since >= listeningSince && since >= before - 1000 && since <= clock &&
      (count !== 0 || live.tool === 'read')
    if (dm > incoming && dm <= clock) incoming = dm
    if (Number.isSafeInteger(count) && count >= 0) inbox = count
    if (since > lastRead && since <= clock) lastRead = since

    // 启动、重连和长时间休眠后只建立基准。试播、翻译和暂停时仍记下已见过的状态。
    const gap = before == null || clock < before || clock - before >= READING_MS
    if (gap || live?.phase === 'error' || now - sleepingLetter?.started >= READING_MS) sleepingLetter = null
    // 留言已落盘时，桥可能还没收到唤醒事件。只保留连续在线期间新增的信，等她醒来。
    if (sleeping && !gap && newLetter) sleepingLetter = { at: before, observed: clock, started: now }
    if (!enabled || gap || live?.phase === 'error') {
      share = null
      listeningSince = clock
      clear()
      if (count > 0 || reading) skippedLetter = clock
      const saved = exchange(json, clock)
      if (sleepingLetter && saved?.channel === '挂件' && matches(saved.at, sleepingLetter.at)) {
        sleepingLetter = null
        awaitingRemoval = count > 0
      }
      return
    }
    if (chat?.stage === 'written' && !held) clear()
    if (newDM || newLetter || sleepingLetter || (opened && pending?.channel !== '挂件')) {
      pending = { channel: newDM ? '私信' : '挂件', at: newDM ? dm : sleepingLetter?.at ?? before,
        started: newDM ? now : sleepingLetter?.started ?? now, observed: sleepingLetter?.observed ?? clock }
      chat = { id: ++serial, stage: 'read' }
    }
    sleepingLetter = null
    let entry = exchange(json, clock)
    if (live?.phase === 'waiting') share = null
    // 读写消息优先。因暂停、重连或忙碌而跳过的记录也要消耗掉，避免事后重复翻屏。
    if (fresh && !pending && live?.phase !== 'waiting' && matches(video.at, listeningSince) &&
      (before >= listeningSince || video.at >= listeningSince)) {
      // 覆盖先醒来、再回信、最后递屏的连续动作。菜单过期和动画收尾各自计时。
      share = { id: ++shareSerial, bv: video.bv, until: now + 30_000 }
    }
    // 挂件信可能在两次轮询之间完成收取、写入和删信。只补演本轮新出现且时间相符的完整来回。
    if (!pending) {
      if (entry?.channel === '挂件' && matches(entry.at, before) && entry.at > skippedLetter &&
        (before >= listeningSince || entry.at >= listeningSince)) {
        chat = { id: ++serial, stage: 'written' }
      }
      // 两个来源独立更新。只临时保留先出现的私信回复时间，不把它套用到后来才发出的私信。
      if (entry?.channel === '私信') earlyReply = { ...entry, observed: clock }
      return
    }
    if (!entry && newDM && dm <= earlyReply?.observed) entry = earlyReply
    earlyReply = null
    // 她读了留言后可能拿起平板查资料。暂时收手机，但保留对话序号和原有超时。
    if (pending.channel === '挂件' && chat.stage === 'read' && stamp(live?.since) > pending.observed &&
        (report.tablet || (report.task && report.task !== 'confirm'))) pending.consulted = true
    const resume = pending.consulted ? { resume: true } : {}
    if (entry?.channel === pending.channel && matches(entry.at, pending.at)) {
      if (pending.channel === '挂件' && count > 0) awaitingRemoval = true
      chat = { id: serial, stage: 'written', ...resume }
      pending = null
    } else {
      const writing = live?.phase === 'replying' && live.detail === '在写回复' && stamp(live.since) >= pending.at
      if (writing && chat.stage !== 'write') chat = { id: serial, stage: 'write', ...resume }
      if (!writing && chat.stage === 'write') chat = { id: serial, stage: 'wait', ...resume }
    }
  }

  // json 缺省是本机每秒检查翻译信号，null 才表示连接失败。
  return function next({ mode = 'auto', translating = false, paused = false, manual = false, json, now = Date.now() } = {}) {
    let live
    if (json !== undefined) {
      const { state, tablet } = mapStatus(json, null, { now })
      live = statusLive(json, now)
      report = { state, tablet, task: deskActivity(live), error: live?.phase === 'error',
        resting: state === 'idle' && !live }
    }
    const result = schedule(mode, report, translating, manual ? null : previous)
    previous = result
    const enabled = !paused && !manual && result.asleep === false
    // 暂停和恢复可能都发生在两次读取之间。用本机经过的时间推算桥上的恢复时刻。
    if (enabled && suspended && lastPoll != null) listeningSince = lastPoll + Math.max(0, now - lastLocal)
    // 自然醒来要保留上次读取以来的新留言，只有用户暂停或切走时才跳过这段时间。
    suspended = paused || manual || mode !== 'auto' || translating
    if (suspended) sleepingLetter = null
    if (!enabled || (pending && now - pending.started >= READING_MS) || (held && now >= held.until)) clear()
    if (json !== undefined) {
      observe(json, now, enabled, live, !suspended && result.asleep === true)
      lastLocal = now
    }
    if (!enabled || chat || now >= share?.until) share = null
    // 在主进程按实际经过的时间保留等待中的回复。窗口被隐藏或卡顿时，旧信也会按时过期。
    const visibleChat = pending?.consulted && chat?.stage === 'read' ? null : chat
    if (visibleChat && result.activity === 'confirm') {
      if (held?.id !== chat.id) held = { id: chat.id, until: now + READING_MS }
    } else {
      held = null
      if (visibleChat) result.status = '聊天同步 · ' + labels[chat.stage]
    }
    // 在线、醒着、手上没有任何真实的事，才轮到她自己安排。
    const resting = enabled && !!report.resting && !result.activity && !visibleChat && !share
    return { ...result, resting, chat: visibleChat, share, cancelShare: blocked, interrupt: !enabled || report.error }
  }
}

// 视频编号只留在主进程的右键菜单，画面只按序号演一次。
export function playbackCommand({ activity, cue, chat, share, cancelShare, interrupt }, manual = false) {
  // 没有当前活动不能继续划屏。空手坐着仍能对触碰作出回应。
  return { activity: activity ?? 'idle', cue, chat, shareId: share?.id ?? null, cancelShare, interrupt, manual }
}
