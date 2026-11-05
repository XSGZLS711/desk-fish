import { ANCHORS, WALK_MS, READING_MS, REPLY_MS, selectIdleAction, idleDelay, anchorFor, facingDirection, truncateBubble } from './lib/room.mjs'
import { SURPRISED_MS, spriteFor, spriteSources } from './lib/sprites.mjs'
/*
 * 挂件渲染层：只管画和交互。所有对外动作（打开 DSH、翻译、拖窗口、菜单）都经 window.fish（preload.cjs）交给主进程。
 * 直接用浏览器打开 index.html 也能看样子：没有 window.fish 时用空实现，?state=sleep&badge=1 预览状态。
 * 人物是一张 <img id="sprite">：状态、递文件、看手机、刚收到消息、走路 → 哪张图，全在 lib/sprites.mjs 的 spriteFor；这里只负责在这些量变化时调 refreshSprite()。
 */
;(() => {
  const STATES = ['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline']
  const CLICK_SLOP_PX = 4

  const noop = () => {}
  const api = window.fish ?? {
    onState: noop,
    onWritingPhase: noop,
    onTranslateDone: noop,
    onBubble: noop,
    openDsh: () => console.log('[preview] openDsh'),
    dropPdf: (p) => console.log('[preview] dropPdf', p),
    setState: noop,
    pathForFile: () => '',
    ready: noop,
    say: async () => ({ ok: false, error: '预览模式不能发送留言' }),
    showMenu: noop,
    dragStart: noop,
    dragMove: noop,
    dragEnd: noop,
  }

  const body = document.body
  const fishEl = document.getElementById('fish')
  const bubbleEl = document.getElementById('bubble')
  const bubbleText = bubbleEl.querySelector('.text')
  const sprite = document.getElementById('sprite')
  let handoffTimer = null
  let surprisedTimer = null
  let sheetTimer = null
  let mode = 'room'
  let currentAnchor = 'front'
  let walkTimer, idleTimer, actionTimer, readingTimer
  let reading = false
  let lastAction = null
  const phone = document.getElementById('phone')
  const form = document.getElementById('chat-form')
  const input = document.getElementById('chat-input')

  // ───────── 人物 sprite ─────────
  // 预加载 8 张图，换状态时不闪白；引用留在数组里，图不会被回收。
  const preloaded = spriteSources().map((src) => { const img = document.createElement('img'); img.src = src; return img })
  /** 按当前 body 上的状态、递文件、看手机、刚收到消息、走路选图，变了才换 src。 */
  function refreshSprite() {
    const view = spriteFor({
      state: body.dataset.state,
      handoff: body.classList.contains('handoff'),
      surprised: body.classList.contains('surprised'),
      reading,
      walking: body.classList.contains('walking'),
    })
    if (sprite.dataset.sprite !== view.name) {
      sprite.dataset.sprite = view.name
      sprite.src = view.src
    }
    sprite.classList.toggle('gray', view.gray)
  }
  /** 首屏的 idle.png 加载完（或出错、或等了 3 秒）再向主进程报 ready，smoke 的 hasFish 才有意义。 */
  function whenSpriteLoaded() {
    if (sprite.complete && sprite.naturalWidth > 0) return Promise.resolve()
    return new Promise((resolve) => {
      sprite.addEventListener('load', resolve, { once: true })
      sprite.addEventListener('error', resolve, { once: true })
      setTimeout(resolve, 3000)
    })
  }
  function moveTo(anchor, instant = false) {
    const previous = ANCHORS[currentAnchor]
    const target = ANCHORS[anchor]
    const changed = anchor !== currentAnchor
    currentAnchor = anchor
    fishEl.style.setProperty('--x', `${target.x}px`)
    fishEl.style.setProperty('--y', `${target.y}px`)
    fishEl.style.setProperty('--facing', String(changed ? facingDirection(previous, target) : 1))
    clearTimeout(walkTimer)
    body.classList.toggle('walking', mode === 'room' && changed && !instant)
    if (changed && !instant) walkTimer = setTimeout(() => {
      body.classList.remove('walking')
      fishEl.style.setProperty('--facing', '1')
      refreshSprite()
    }, WALK_MS)
    refreshSprite()
  }
  function stopIdle() {
    clearTimeout(idleTimer)
    clearTimeout(actionTimer)
    idleTimer = null
    actionTimer = null
    delete body.dataset.action
  }
  function scheduleIdle() {
    clearTimeout(idleTimer)
    if (mode !== 'room' || body.dataset.state !== 'idle' || reading || body.classList.contains('handoff')) return
    idleTimer = setTimeout(() => {
      const action = selectIdleAction(lastAction)
      lastAction = action
      performAction(action)
      actionTimer = setTimeout(() => {
        delete body.dataset.action
        moveTo('front')
        scheduleIdle()
      }, 6500 + WALK_MS)
    }, idleDelay())
  }
  function performAction(action) {
    stopIdle()
    body.dataset.action = action
    moveTo(anchorFor('idle', action))
  }
  function applyMode(next) {
    mode = next === 'compact' ? 'compact' : 'room'
    body.dataset.mode = mode
    body.classList.toggle('room', mode === 'room')
    body.classList.toggle('compact', mode === 'compact')
    stopIdle()
    moveTo(anchorFor(body.dataset.state, reading ? 'reading' : null), true)
    scheduleIdle()
  }
  function stopSurprise() {
    clearTimeout(surprisedTimer)
    surprisedTimer = null
    body.classList.remove('surprised')
    refreshSprite()
  }
  function stopReading() {
    clearTimeout(readingTimer)
    reading = false
    body.classList.remove('reading')
    stopSurprise()
    moveTo(anchorFor(body.dataset.state))
    scheduleIdle()
  }
  function incoming() {
    hideBubble()
    stopIdle()
    clearTimeout(handoffTimer)
    body.classList.remove('handoff')
    reading = true
    body.classList.add('reading')
    // 第一秒是 surprised.png（还在走向手机），之后换 phone.png。
    body.classList.add('surprised')
    clearTimeout(surprisedTimer)
    surprisedTimer = setTimeout(stopSurprise, SURPRISED_MS)
    moveTo('phone')
    clearTimeout(readingTimer)
    readingTimer = setTimeout(stopReading, READING_MS)
  }
  function reply(exchange) {
    stopReading()
    showBubble(truncateBubble(exchange?.fish), REPLY_MS)
  }
  function openChat() {
    form.hidden = false
    input.focus()
  }
  function closeChat() { form.hidden = true }
  phone.addEventListener('click', openChat)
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
    } catch (error) { showBubble(error?.message || '发送失败', REPLY_MS) }
    finally { sending = false; form.querySelector('[type="submit"]').disabled = false }
  })

  // ───────── 状态 ─────────
  function applyState(view) {
    const previousState = body.dataset.state
    let state = STATES.includes(view?.state) ? view.state : 'idle'
    const badge = Boolean(view?.badge) || state === 'wait'
    if (state === 'wait') state = 'idle' // wait 是角标，底下照常呼吸眨眼
    for (const s of STATES) body.classList.remove(s)
    body.classList.add(state)
    body.classList.toggle('wait', badge)
    body.dataset.state = state
    if (previousState !== state) stopIdle()
    if (state !== 'happy') {
      clearTimeout(handoffTimer)
      body.classList.remove('handoff')
    }
    if (state !== 'translate' || previousState !== 'translate') {
      clearTimeout(sheetTimer)
      body.classList.remove('new-sheet')
    }
    if (typeof view?.night === 'boolean') body.classList.toggle('night', view.night)
    if ((previousState !== state || !body.dataset.action) && anchorFor(state, reading ? 'reading' : null) !== currentAnchor) moveTo(anchorFor(state, reading ? 'reading' : null))
    if (!idleTimer || previousState !== state) scheduleIdle()
    refreshSprite()
  }

  // ───────── 气泡 ─────────
  let bubbleTimer = null
  function showBubble(text, ms = 4000) {
    const str = String(text ?? '').trim()
    if (!str) return
    bubbleText.textContent = str
    bubbleEl.title = str
    bubbleEl.classList.add('show')
    clearTimeout(bubbleTimer)
    bubbleTimer = setTimeout(hideBubble, Math.max(800, Number(ms) || 4000))
  }
  function hideBubble() {
    clearTimeout(bubbleTimer)
    bubbleEl.classList.remove('show')
  }
  bubbleEl.addEventListener('click', hideBubble)

  // Stage-only cues: no percentages, messages, counters, or progress UI.
  function writingPhase() {
    if (body.dataset.state !== 'translate') return
    clearTimeout(sheetTimer)
    body.classList.remove('new-sheet')
    void fishEl.offsetWidth // restart the brief sheet movement on a new stage
    body.classList.add('new-sheet')
    sheetTimer = setTimeout(() => body.classList.remove('new-sheet'), 550)
  }

  function translateDone() {
    if (reading) stopReading()
    applyState({ state: 'happy', badge: body.classList.contains('wait') })
    stopIdle()
    body.classList.add('handoff') // done.png：举着打勾的译稿递出去
    moveTo('front')
    refreshSprite()
    clearTimeout(handoffTimer)
    handoffTimer = setTimeout(() => {
      body.classList.remove('handoff')
      applyState({ state: 'idle', badge: body.classList.contains('wait') })
    }, 2600)
  }

  // ───────── 点鱼 / 拖鱼 ─────────
  // 拖动区域（-webkit-app-region: drag）收不到 mousedown/mouseup，所以鱼本身是 no-drag，
  // 自己判断：按下到松开位移 < 4px 算点击（打开 DSH），否则就是拖窗口（主进程按光标位置挪）。
  let press = null
  fishEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    press = { x: e.screenX, y: e.screenY, moved: false, id: e.pointerId }
    fishEl.setPointerCapture(e.pointerId)
    api.dragStart()
  })
  fishEl.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return
    if (!press.moved && Math.hypot(e.screenX - press.x, e.screenY - press.y) >= CLICK_SLOP_PX) {
      press.moved = true
      fishEl.classList.add('dragging')
    }
    if (press.moved) api.dragMove()
  })
  function endPress(e, cancelled) {
    if (!press || e.pointerId !== press.id) return
    const p = press
    press = null
    fishEl.classList.remove('dragging')
    api.dragEnd()
    if (cancelled || p.moved) return
    if (Math.hypot(e.screenX - p.x, e.screenY - p.y) < CLICK_SLOP_PX) api.openDsh()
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
      showBubble('把 PDF 交给我就好啦')
      return
    }
    const filePath = api.pathForFile(pdf)
    if (!filePath) {
      showBubble('拿不到这个文件的路径')
      return
    }
    if (files.length > 1) showBubble('一次翻一份，先写这一份')
    api.dropPdf(filePath)
  })

  // ───────── 接主进程 ─────────
  api.onMode?.(applyMode)
  api.onChatIncoming?.(incoming)
  api.onChatReply?.(reply)
  api.onOpenChat?.(openChat)
  api.onState(applyState)
  api.onWritingPhase(writingPhase)
  api.onTranslateDone(translateDone)
  api.onBubble((b) => showBubble(b?.text, b?.ms))

  // 调试口子：开发者工具里可以直接 showBubble('…') / hideBubble() / setFishState('sleep')
  window.roomDemo = { incoming, reply, action: performAction, mode: applyMode, openChat, sprite: refreshSprite, preloaded }
  window.showBubble = showBubble
  window.hideBubble = hideBubble
  window.setFishState = (s) => api.setState(s)

  function ready() {
    if (!window.fish) {
      const q = new URLSearchParams(location.search)
      applyMode(q.get('mode'))
      applyState({ state: q.get('state') || 'idle', badge: q.get('badge') === '1' })
      if (q.get('bubble')) showBubble(q.get('bubble'), 60_000)
      if (q.get('done') === '1') translateDone()
    }
    body.classList.toggle('night', new Date().getHours() < 7 || new Date().getHours() >= 19)
    refreshSprite()
    // hasFish：sprite 真的解码出来了（naturalWidth > 0）；hasRoom：房间书桌在 SVG 里。主进程 --smoke 靠这两个判断。
    whenSpriteLoaded().then(() => api.ready({
      hasRoom: Boolean(document.getElementById('room-desk')?.children.length),
      hasFish: Boolean(sprite && sprite.naturalWidth > 0),
    }))
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready)
  else ready()
})()
