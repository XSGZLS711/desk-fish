/*
 * 挂件渲染层：只管画和交互。所有对外动作（打开 DSH、翻译、拖窗口、菜单）都经 window.fish（preload.cjs）交给主进程。
 * 直接用浏览器打开 index.html 也能看样子：没有 window.fish 时用空实现，?state=sleep&badge=1 预览状态。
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
    showMenu: noop,
    dragStart: noop,
    dragMove: noop,
    dragEnd: noop,
  }

  const body = document.body
  const fishEl = document.getElementById('fish')
  const bubbleEl = document.getElementById('bubble')
  const bubbleText = bubbleEl.querySelector('.text')
  let handoffTimer = null
  let sheetTimer = null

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
    if (state !== 'happy') {
      clearTimeout(handoffTimer)
      body.classList.remove('handoff')
    }
    if (state !== 'translate' || previousState !== 'translate') {
      clearTimeout(sheetTimer)
      body.classList.remove('new-sheet')
    }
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
    applyState({ state: 'happy', badge: body.classList.contains('wait') })
    body.classList.add('handoff')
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
  api.onState(applyState)
  api.onWritingPhase(writingPhase)
  api.onTranslateDone(translateDone)
  api.onBubble((b) => showBubble(b?.text, b?.ms))

  // 调试口子：开发者工具里可以直接 showBubble('…') / hideBubble() / setFishState('sleep')
  window.showBubble = showBubble
  window.hideBubble = hideBubble
  window.setFishState = (s) => api.setState(s)

  document.addEventListener('DOMContentLoaded', () => {
    if (!window.fish) {
      const q = new URLSearchParams(location.search)
      applyState({ state: q.get('state') || 'idle', badge: q.get('badge') === '1' })
      if (q.get('bubble')) showBubble(q.get('bubble'), 60_000)
      if (q.get('done') === '1') translateDone()
    }
    api.ready({ hasFish: Boolean(document.querySelector('#whale .face') && document.querySelector('#whale .body')) })
  })
})()
