import { REPLY_MS, truncateBubble } from './lib/room.mjs'
import { createBubble } from './lib/bubble.mjs'
import { embedDesk } from './desktop3d/embed.mjs'
/*
 * 挂件渲染层：只管画和交互。所有对外动作（打开房间、翻译、拖窗口、菜单）都经 window.fish（preload.cjs）交给主进程。
 * 只有紧凑模式：250×310 的透明小窗里只有她（状态、气泡、说话）；点她打开独立的房间窗口（room/index.html）。
 * 人物只有三维这一种，由 desktop3d/embed.mjs 画在 <canvas id="desk">。载入和出错重来时，<canvas id="still"> 留着她上一帧。
 */
;(() => {
  const STATES = ['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline']
  const CLICK_SLOP_PX = 4
  const api = window.fish

  const body = document.body
  const fishEl = document.getElementById('fish')
  const form = document.getElementById('chat-form')
  const input = document.getElementById('chat-input')

  // ───────── 三维画面 ─────────
  let deskHidden = false
  const desk = embedDesk({
    canvas: document.getElementById('desk'), still: document.getElementById('still'), api,
    reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)'),
    visible({ showing, hidden, stuck }) {
      deskHidden = hidden
      body.classList.toggle('desk', showing)
      if (showing) body.classList.add('drawn')
      document.getElementById('stuck').hidden = !stuck
      restOverlay()
    },
  })
  // 窗口藏起或系统休眠时，角标的循环动画也停下。
  function restOverlay() { body.classList.toggle('desk-hidden', Boolean(deskHidden || document.hidden)) }
  document.addEventListener('visibilitychange', restOverlay)

  // ───────── 气泡 ─────────
  // 她等你的那句话露着时，她缩小一点，把头顶让出来（字越多缩得越多，见 fish.css），感叹号也收起来。
  const bubbleEl = document.getElementById('bubble')
  const bubble = createBubble(bubbleEl, {
    answer: api.answer, asking: on => body.classList.toggle('asking', on),
    place: kind => { if (kind === 'ask') body.style.setProperty('--ask', bubbleEl.offsetHeight) },
  })

  // ───────── 说话 ─────────
  function reply(exchange) { bubble.say(truncateBubble(exchange?.fish), REPLY_MS) }
  function openChat() {
    form.hidden = false
    input.focus()
  }
  function closeChat() { form.hidden = true }
  document.getElementById('chat-close').addEventListener('click', closeChat)
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); closeChat() }
    if (event.key === 'Enter' && event.isComposing) event.preventDefault()
  })
  let sending = false
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const text = input.value.trim()
    if (!text || sending) return
    sending = true
    form.querySelector('[type="submit"]').disabled = true
    try {
      const result = await api.say(text)
      if (!result?.ok) throw new Error(result?.error || '发送失败')
      input.value = ''
      closeChat()
      // The main process emits fish:chat-incoming immediately after a successful POST.
    } catch (error) { bubble.say(error?.message || '发送失败', REPLY_MS) }
    finally { sending = false; form.querySelector('[type="submit"]').disabled = false }
  })

  // ───────── 状态 ─────────
  // 她在做什么由三维画面演，这里只管断线变灰、断线插头和「!」角标。
  function applyState(view) {
    const state = STATES.includes(view?.state) ? view.state : 'idle'
    body.dataset.state = state === 'wait' ? 'idle' : state
    body.classList.toggle('offline', state === 'offline')
    body.classList.toggle('wait', Boolean(view?.badge) || state === 'wait')
    bubble.wait(view?.ask, state !== 'sleep')
  }

  // ───────── 点鱼 / 拖鱼 ─────────
  // 拖动区域（-webkit-app-region: drag）收不到 mousedown/mouseup，所以鱼本身是 no-drag，
  // 自己判断：按下到松开位移 < 4px 算点击（打开独立的房间窗口；打开 DSH 在托盘里），否则就是拖窗口（主进程按光标位置挪）。
  let press = null
  fishEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    press = {
      x: e.screenX, y: e.screenY, moved: false, id: e.pointerId, last: e,
      badge: Boolean(e.target?.closest?.('.badge')), head: desk.onHead(e.clientY),
    }
    fishEl.setPointerCapture?.(e.pointerId)
    api.dragStart()
  })
  fishEl.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return
    if (!press.moved && Math.hypot(e.screenX - press.x, e.screenY - press.y) >= CLICK_SLOP_PX) {
      press.moved = true
      fishEl.classList.add('dragging')
      desk.grab()
    }
    if (!press.moved) return
    api.dragMove()
    // 拖得快慢决定她吊着晃多大。
    const seconds = (e.timeStamp - press.last.timeStamp) / 1000
    if (seconds > .004) {
      desk.carry((e.screenX - press.last.screenX) / seconds, (e.screenY - press.last.screenY) / seconds)
      press.last = e
    }
  })
  function endPress(e, cancelled) {
    if (!press || e.pointerId !== press.id) return
    const p = press
    press = null
    fishEl.classList.remove('dragging')
    api.dragEnd()
    if (p.moved) desk.drop()
    if (cancelled || p.moved) return
    if (Math.hypot(e.screenX - p.x, e.screenY - p.y) >= CLICK_SLOP_PX) return
    if (p.badge && bubble.repeat()) return
    if (p.head) desk.touch()
    else api.openRoom()
  }
  fishEl.addEventListener('pointerup', (e) => endPress(e, false))
  fishEl.addEventListener('pointercancel', (e) => endPress(e, true))

  document.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    api.showMenu()
  })

  // ───────── 拖 PDF 进来 ─────────
  let dragDepth = 0
  function hasFiles(e) {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files')
  }
  document.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepth++
    body.classList.add('drop-hover')
  })
  document.addEventListener('dragover', (e) => {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = hasFiles(e) ? 'copy' : 'none'
  })
  document.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) body.classList.remove('drop-hover')
  })
  document.addEventListener('drop', (e) => {
    e.preventDefault()
    dragDepth = 0
    body.classList.remove('drop-hover')
    const files = Array.from(e.dataTransfer?.files ?? [])
    if (files.length === 0) return
    const pdf = files.find((f) => /\.pdf$/i.test(f.name))
    if (!pdf) {
      bubble.say('把 PDF 交给我就好啦')
      return
    }
    const filePath = api.pathForFile(pdf)
    if (!filePath) {
      bubble.say('拿不到这个文件的路径')
      return
    }
    if (files.length > 1) bubble.say('一次翻一份，先写这一份')
    api.dropPdf(filePath)
  })

  // ───────── 接主进程 ─────────
  api.onChatIncoming(bubble.rest)
  api.onChatReply(reply)
  api.onOpenChat(openChat)
  // 她会看鼠标，被来回摸头也认得出。
  api.onPointer(desk.point)
  api.onState(applyState)
  api.onBubble((b) => bubble.say(b?.text, b?.ms))

  // 调试口子：开发者工具里可以直接 showBubble('…') / hideBubble() / setFishState('sleep')
  window.showBubble = bubble.say
  window.hideBubble = bubble.rest
  window.setFishState = (s) => api.setState(s)

  api.ready()
})()
