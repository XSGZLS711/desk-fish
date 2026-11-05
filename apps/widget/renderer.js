import { ANCHORS, WALK_MS, READING_MS, REPLY_MS, IDLE_ACTIONS, WALLPAPER_HOME, WALLPAPER_IDLE_ACTIONS, selectIdleAction, idleDelay, anchorFor, facingDirection, truncateBubble } from './lib/room.mjs'
import { SURPRISED_MS, spriteFor, spriteSources } from './lib/sprites.mjs'
import { normalizeMode, mapAnchor, mapHotspot, fishBox, walkDuration, wallpaperSpriteFor, resolveSprite, WALK_SPRITE } from './lib/wallpaper.mjs'
/*
 * 挂件渲染层：只管画和交互。所有对外动作（打开 DSH、翻译、拖窗口、菜单）都经 window.fish（preload.cjs）交给主进程。
 * 直接用浏览器打开 index.html 也能看样子：没有 window.fish 时用空实现，?state=sleep&badge=1 预览状态。
 * 人物是一张 <img id="sprite">：状态、递文件、看手机、刚收到消息、走路 → 哪张图，全在 lib/sprites.mjs 的 spriteFor；这里只负责在这些量变化时调 refreshSprite()。
 * 壁纸模式（body.wallpaper）：窗口铺满屏幕、背景透明，人物按 assets/room/anchors.json 的锚点经 lib/wallpaper.mjs 映射到屏幕坐标；
 * 图由锚点的 sprite 字段决定；指针不在人物/手机热区/输入框/气泡上时让主进程把鼠标事件穿透给桌面。
 */
;(() => {
  const STATES = ['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline']
  const CLICK_SLOP_PX = 4
  const BUBBLE_MARGIN_PX = 140 // 壁纸模式气泡中心离屏幕左右边至少这么远（max-width 260 的一半 + 一点）
  const FORM_W = 260

  const noop = () => {}
  const api = window.fish ?? {
    onState: noop,
    onWritingPhase: noop,
    onTranslateDone: noop,
    onBubble: noop,
    openDsh: () => console.log('[preview] openDsh'),
    openRoom: () => console.log('[preview] openRoom'),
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
  const whale = document.getElementById('whale')
  const bubbleEl = document.getElementById('bubble')
  const bubbleText = bubbleEl.querySelector('.text')
  const sprite = document.getElementById('sprite')
  let handoffTimer = null
  let surprisedTimer = null
  let sheetTimer = null
  let mode = 'compact'
  let currentAnchor = 'front'
  let walkTimer, idleTimer, actionTimer, readingTimer
  let reading = false
  let lastAction = null
  const phone = document.getElementById('phone')
  const hotspot = document.getElementById('phone-hotspot')
  const form = document.getElementById('chat-form')
  const input = document.getElementById('chat-input')

  // ───────── 壁纸模式：锚点、屏幕尺寸、图表 ─────────
  let wallpaper = null // { config: parseAnchorsConfig() 的结果, sprites: { 图名: 路径 } }，主进程读文件给的
  let screenOverride = null // 主进程 fish:screen 给的显示器逻辑尺寸；没有就用 window.innerWidth/Height
  let ignoringMouse = null // 最近一次告诉主进程的穿透状态，去重
  const wallpaperPreloaded = []
  function screenSize() {
    if (screenOverride) return screenOverride
    return { width: Number(window.innerWidth) || 0, height: Number(window.innerHeight) || 0 }
  }
  function homeAnchor() { return mode === 'wallpaper' ? WALLPAPER_HOME : 'front' }
  function idleActions() { return mode === 'wallpaper' ? WALLPAPER_IDLE_ACTIONS : IDLE_ACTIONS }
  function anchorNameFor(state, action = null) { return anchorFor(state, action, homeAnchor()) }
  /** 锚点名 → 壁纸里的位置；没有这个锚点就用待机位，再没有就用第一个。 */
  function wallpaperAnchor(name) {
    const anchors = wallpaper?.config?.anchors ?? {}
    return anchors[name] ?? anchors[homeAnchor()] ?? Object.values(anchors)[0] ?? null
  }
  function wallpaperPlacement(name) {
    const anchor = wallpaperAnchor(name)
    const screen = screenSize()
    if (!anchor || !(screen.width > 0) || !(screen.height > 0)) return null
    const foot = mapAnchor(anchor, wallpaper.config, screen)
    return { ...foot, box: fishBox(foot), anchor }
  }
  async function loadWallpaper() {
    if (typeof api.wallpaperConfig !== 'function') return null
    try {
      const data = await api.wallpaperConfig()
      if (data?.config?.anchors && data.sprites) {
        wallpaper = { config: data.config, sprites: data.sprites }
        // 预加载锚点会用到的图（和走路图），进壁纸模式时不闪白。
        const names = new Set([WALK_SPRITE, ...Object.values(wallpaper.config.anchors).map((a) => a.sprite).filter(Boolean)])
        for (const name of names) {
          const found = resolveSprite(name, wallpaper.sprites)
          if (found && !wallpaperPreloaded.some((img) => img.src === found.src)) { const img = document.createElement('img'); img.src = found.src; wallpaperPreloaded.push(img) }
        }
      } else if (data?.error) console.warn(`[wallpaper] ${data.error}`)
    } catch (error) { console.warn(`[wallpaper] 读不到锚点：${error?.message || error}`) }
    if (mode === 'wallpaper') layoutWallpaper()
    return wallpaper
  }
  function setIgnoreMouse(ignore) {
    if (ignoringMouse === ignore) return
    ignoringMouse = ignore
    api.setIgnoreMouse?.(ignore)
  }
  function hit(el, x, y) {
    if (!el || el.hidden || typeof el.getBoundingClientRect !== 'function') return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  /** 指针在人物、手机热区、输入框或气泡上就接鼠标事件，否则穿透给桌面。 */
  function updateMouseTarget(x, y) {
    if (mode !== 'wallpaper') return
    const active = hit(fishEl, x, y) || hit(hotspot, x, y) || hit(form, x, y) || (bubbleEl.classList.contains('show') && hit(bubbleEl, x, y))
    setIgnoreMouse(!active)
  }
  function layoutHotspot() {
    const spot = wallpaper?.config?.hotspots?.phone
    const screen = screenSize()
    if (!hotspot) return
    if (mode !== 'wallpaper' || !spot || !(screen.width > 0)) { hotspot.hidden = true; return }
    const rect = mapHotspot(spot, wallpaper.config, screen)
    hotspot.style.setProperty('--hot-x', `${rect.left}px`)
    hotspot.style.setProperty('--hot-y', `${rect.top}px`)
    hotspot.style.setProperty('--hot-w', `${rect.width}px`)
    hotspot.style.setProperty('--hot-h', `${rect.height}px`)
    hotspot.hidden = false
  }
  /** 重新按当前屏幕尺寸摆人物和热区（进壁纸模式、锚点加载完、分辨率变了）。 */
  function layoutWallpaper() {
    if (mode !== 'wallpaper') return
    placeWallpaper(currentAnchor, currentAnchor, true)
    layoutHotspot()
  }
  function placeWallpaper(from, to, instant) {
    const target = wallpaperPlacement(to)
    if (!target) { refreshSprite(); return }
    const previous = wallpaperPlacement(from) ?? target
    const moved = from !== to && (previous.x !== target.x || previous.y !== target.y)
    const ms = instant || !moved ? 0 : walkDuration(previous, target)
    const { left, top, width, height } = target.box
    const screen = screenSize()
    fishEl.style.setProperty('--x', `${left}px`)
    fishEl.style.setProperty('--y', `${top}px`)
    fishEl.style.setProperty('--fish-w', `${width}px`)
    fishEl.style.setProperty('--fish-h', `${height}px`)
    fishEl.style.setProperty('--walk-ms', `${ms}ms`)
    const restFacing = target.flip ? -1 : 1
    fishEl.style.setProperty('--facing', String(ms > 0 ? facingDirection(previous, target) : restFacing))
    // 气泡在头顶、输入框在脚边，都跟着人物；贴边时往屏幕里收。
    const bubbleX = Math.max(BUBBLE_MARGIN_PX, Math.min(screen.width - BUBBLE_MARGIN_PX, target.x))
    bubbleEl.style.setProperty('--bubble-x', `${bubbleX}px`)
    bubbleEl.style.setProperty('--bubble-y', `${Math.max(8, top - 6)}px`)
    bubbleEl.style.setProperty('--walk-ms', `${ms}ms`)
    const formX = Math.max(8, Math.min(screen.width - FORM_W - 8, target.x - FORM_W / 2))
    const formY = target.y + 48 <= screen.height ? target.y + 8 : top - 48
    form.style.setProperty('--form-x', `${formX}px`)
    form.style.setProperty('--form-y', `${formY}px`)
    body.classList.toggle('walking', ms > 0)
    if (ms > 0) walkTimer = setTimeout(() => {
      body.classList.remove('walking')
      fishEl.style.setProperty('--facing', String(restFacing))
      refreshSprite()
    }, ms)
    refreshSprite()
  }

  // ───────── 人物 sprite ─────────
  // 预加载 8 张图，换状态时不闪白；引用留在数组里，图不会被回收。
  const preloaded = spriteSources().map((src) => { const img = document.createElement('img'); img.src = src; return img })
  /** 按当前 body 上的状态、递文件、看手机、刚收到消息、走路选图，变了才换 src。壁纸模式还看所在锚点的 sprite 字段。 */
  function refreshSprite() {
    const base = {
      state: body.dataset.state,
      handoff: body.classList.contains('handoff'),
      surprised: body.classList.contains('surprised'),
      reading,
      walking: body.classList.contains('walking'),
    }
    const view = mode === 'wallpaper' && wallpaper
      ? wallpaperSpriteFor({ ...base, anchorSprite: wallpaperAnchor(currentAnchor)?.sprite }, wallpaper.sprites)
      : spriteFor(base)
    if (sprite.dataset.src !== view.src) {
      sprite.dataset.src = view.src
      sprite.dataset.sprite = view.name
      sprite.src = view.src
      // 壁纸模式的压暗叠色层用同一张图做遮罩，只盖住人物不盖透明区。
      whale?.style?.setProperty('--sprite-url', `url("${view.src}")`)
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
    const from = currentAnchor
    const changed = anchor !== currentAnchor
    currentAnchor = anchor
    clearTimeout(walkTimer)
    if (mode === 'wallpaper') { placeWallpaper(from, anchor, instant); return }
    const previous = ANCHORS[from]
    const target = ANCHORS[anchor]
    fishEl.style.setProperty('--x', `${target.x}px`)
    fishEl.style.setProperty('--y', `${target.y}px`)
    fishEl.style.setProperty('--facing', String(changed ? facingDirection(previous, target) : 1))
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
    if (mode === 'compact' || body.dataset.state !== 'idle' || reading || body.classList.contains('handoff')) return
    idleTimer = setTimeout(() => {
      const action = selectIdleAction(lastAction, Math.random, idleActions())
      lastAction = action
      performAction(action)
      actionTimer = setTimeout(() => {
        delete body.dataset.action
        moveTo(homeAnchor())
        scheduleIdle()
      }, 6500 + WALK_MS)
    }, idleDelay())
  }
  function performAction(action) {
    stopIdle()
    body.dataset.action = action
    moveTo(anchorNameFor('idle', action))
  }
  function applyMode(next) {
    mode = normalizeMode(next)
    body.dataset.mode = mode
    body.classList.toggle('room', mode === 'room')
    body.classList.toggle('compact', mode === 'compact')
    body.classList.toggle('wallpaper', mode === 'wallpaper')
    ignoringMouse = null // 主进程切模式时自己设了穿透，下一次 mousemove 重新同步
    stopIdle()
    moveTo(anchorNameFor(body.dataset.state, reading ? 'reading' : null), true)
    layoutHotspot()
    scheduleIdle()
  }
  function applyScreen(size) {
    const width = Number(size?.width)
    const height = Number(size?.height)
    screenOverride = width > 0 && height > 0 ? { width, height } : null
    layoutWallpaper()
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
    moveTo(anchorNameFor(body.dataset.state))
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
  hotspot?.addEventListener('click', openChat)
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
    const wanted = anchorNameFor(state, reading ? 'reading' : null)
    const stayPut = mode === 'wallpaper' && state === 'happy' // 壁纸模式 happy/递文件在原地换图
    if (!stayPut && (previousState !== state || !body.dataset.action) && wanted !== currentAnchor) moveTo(wanted)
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
    if (mode !== 'wallpaper') moveTo('front') // 壁纸模式在原地换图递文件
    refreshSprite()
    clearTimeout(handoffTimer)
    handoffTimer = setTimeout(() => {
      body.classList.remove('handoff')
      applyState({ state: 'idle', badge: body.classList.contains('wait') })
    }, 2600)
  }

  // ───────── 点鱼 / 拖鱼 ─────────
  // 拖动区域（-webkit-app-region: drag）收不到 mousedown/mouseup，所以鱼本身是 no-drag，
  // 自己判断：按下到松开位移 < 4px 算点击（打开独立的房间窗口；打开 DSH 在托盘里），否则就是拖窗口（主进程按光标位置挪）。
  // 壁纸模式窗口铺满屏幕不能拖，只认点击。
  let press = null
  fishEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    press = { x: e.screenX, y: e.screenY, moved: false, id: e.pointerId }
    fishEl.setPointerCapture?.(e.pointerId)
    if (mode !== 'wallpaper') api.dragStart()
  })
  fishEl.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id || mode === 'wallpaper') return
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
    if (mode !== 'wallpaper') api.dragEnd()
    if (cancelled || p.moved) return
    if (Math.hypot(e.screenX - p.x, e.screenY - p.y) < CLICK_SLOP_PX) (api.openRoom ?? api.openDsh)()
  }
  fishEl.addEventListener('pointerup', (e) => endPress(e, false))
  fishEl.addEventListener('pointercancel', (e) => endPress(e, true))

  document.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    api.showMenu()
  })
  // 壁纸模式的点击穿透：主进程默认忽略鼠标但转发 mousemove，这里按指针位置决定要不要接。
  document.addEventListener('mousemove', (e) => updateMouseTarget(e.clientX, e.clientY))
  document.addEventListener('mouseleave', () => { if (mode === 'wallpaper') setIgnoreMouse(true) })
  window.addEventListener?.('resize', () => layoutWallpaper())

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
  api.onScreen?.(applyScreen)
  api.onChatIncoming?.(incoming)
  api.onChatReply?.(reply)
  api.onOpenChat?.(openChat)
  api.onState(applyState)
  api.onWritingPhase(writingPhase)
  api.onTranslateDone(translateDone)
  api.onBubble((b) => showBubble(b?.text, b?.ms))

  // 调试口子：开发者工具里可以直接 showBubble('…') / hideBubble() / setFishState('sleep')
  window.roomDemo = { incoming, reply, action: performAction, mode: applyMode, openChat, sprite: refreshSprite, preloaded, layout: layoutWallpaper, anchor: () => currentAnchor, wallpaper: () => wallpaper }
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
    // hasFish：sprite 真的解码出来了（naturalWidth > 0）；hasRoom：房间书桌在 SVG 里；hasAnchors：anchors.json 读到了。
    // 主进程 --smoke 靠前两个判断，壁纸模式还要第三个。
    Promise.all([whenSpriteLoaded(), loadWallpaper()]).then(() => api.ready({
      hasRoom: Boolean(document.getElementById('room-desk')?.children.length),
      hasFish: Boolean(sprite && sprite.naturalWidth > 0),
      hasAnchors: Boolean(wallpaper),
    }))
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready)
  else ready()
})()
