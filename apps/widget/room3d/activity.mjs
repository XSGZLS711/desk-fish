// 小屋和桌边共用同一次状态读取与判定规则。两处的显隐独立，不能让被隐藏的挂件
// 把小屋刚看到的来信也丢掉。动作只带序号，不带正文、路径、视频号或进度。
import { follower } from '../desktop3d/follow.mjs'

const watching = new Set(['browse', 'view', 'subtitles', 'comments', 'draft', 'comment'])

export function roomSignals() {
  const follow = follower()
  let previous
  return ({ json, now, paused = false, jobId = null, completedId = null, force = false }) => {
    const event = follow({ json, now, paused: paused || !!jobId })
    const observed = watching.has(event.activity) ? event.activity : event.asleep ? 'sleep' : 'idle'
    const blocked = event.interrupt || event.cancelShare
    const chat = blocked ? null : event.chat
    const state = {
      paused, jobId: paused ? null : jobId, activity: paused ? 'idle' : observed, blocked,
      chat: chat ? { id: chat.id, stage: chat.stage } : null,
      shareId: blocked ? null : event.share?.id ?? null,
    }
    const key = JSON.stringify(state)
    if (!force && !completedId && key === previous) return null
    previous = key
    // 成功只随任务结束发一次。重新加载页面只会拿到当前状态。
    if (completedId && !paused) state.completedId = completedId
    return state
  }
}

// 页面只负责衔接真实进度和动作回报。动作编号独立于任务编号，离开再回来、
// 加载失败重试或换新稿后，即使迟到的回报指向同一份文件也不会再递一次。
export function roomActivity(send) {
  let state = { activity: 'idle' }
  let visible = false, active = false, sequence = 0, current
  let paper, conversation, invitation
  let lastRead = 0, seenChat = 0, seenShare = 0

  function play(activity, id) {
    if (current?.activity === activity && (id == null || id === current.id)) return
    current = { activity, id: id ?? ++sequence }
    send(current)
  }
  function clearSocial() {
    conversation = invitation = null
    if (state.chat) seenChat = Math.max(seenChat, state.chat.id)
    if (state.shareId) seenShare = state.shareId
  }
  function show() {
    if (!active) return play('idle')
    if (paper) {
      if (paper.ready && paper.done) paper.phase = 'deliver'
      return play(paper.phase, paper.id)
    }
    if (conversation) {
      const { id, reading, stage } = conversation
      const activity = reading || stage === 'read' ? 'message'
        : stage === 'written' ? 'reply' : stage === 'write' ? 'write' : 'waitReply'
      return play(activity, id)
    }
    if (invitation) return play('share', invitation.id)
    play(state.activity)
  }
  function sync() {
    const starting = !active
    active = visible && !state.paused
    if (!active) {
      paper = null
      clearSocial()
      return show()
    }
    if (state.jobId && state.jobId !== paper?.job) {
      // 进房前已在翻译的任务直接续写，不再演接稿。
      paper = { id: ++sequence, job: state.jobId, phase: starting ? 'translate' : 'receive' }
    } else if (paper && !state.jobId && !paper.done) {
      if (state.completedId === paper.job) paper.done = true
      else paper = null
    }
    if (paper || state.blocked) {
      clearSocial()
      return show()
    }
    const chat = state.chat
    // 等待确认会暂时收起手机。记下读完的信，仍接收同一封信后续的写入和回信。
    const alreadyRead = chat?.stage === 'read' && chat.id <= lastRead
    if (chat && !alreadyRead && chat.id > seenChat && chat.id !== conversation?.chatId) {
      conversation = { chatId: chat.id, id: ++sequence, reading: chat.stage === 'read', stage: chat.stage }
      invitation = null
    } else if (chat && chat.id === conversation?.chatId) {
      conversation.stage = chat.stage
    } else if (!chat && conversation?.stage !== 'written') {
      // 查视频时先把手机放下。已经写进记录的回复等她抬眼，再接下个动作。
      conversation = null
    }
    if (state.shareId && state.shareId !== seenShare) {
      seenShare = state.shareId
      invitation = { id: ++sequence, started: false }
    } else if (!state.shareId && !invitation?.started) {
      // 排在回信后或暂停时收到的分享会过期，已拿起平板的才允许自然收尾。
      invitation = null
    }
    show()
  }
  function onActivity({ id, activity, phase }) {
    if (!active || current?.id !== id || current.activity !== activity) return
    if (activity === 'translate' && phase === 'ready') paper.ready = true
    else if (activity === 'share' && phase === 'ready') invitation.started = true
    else if (phase !== 'complete') return
    else if (activity === 'receive') paper.phase = 'translate'
    else if (activity === 'deliver') paper = null
    else if (activity === 'message') {
      lastRead = conversation.chatId
      conversation.reading = false
    } else if (activity === 'reply') {
      seenChat = conversation.chatId
      conversation = null
    } else if (activity === 'share') invitation = null
    else return
    show()
  }
  return {
    update(next) {
      // 晚到的旧成功信号不能结束手里新接的稿子。
      if (paper && next.completedId && next.completedId !== paper.job) return
      state = next
      sync()
    },
    setVisible(value) {
      visible = value
      sync()
    },
    onActivity,
  }
}
