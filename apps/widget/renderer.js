import { READING_MS, REPLY_MS, truncateBubble } from './lib/room.mjs'
import { createTablet, TABLET_LABELS } from './lib/tablet.mjs'
import { embedDesk } from './desktop3d/embed.mjs'
import { SURPRISED_MS, ANIM_LOAD_TIMEOUT_MS, ANIM_STALL_MS, spriteFor, spriteSrc, spriteSources, animSpec, animSrc, animPlan, idleActionDelay, pickIdleAction } from './lib/sprites.mjs'
/*
 * 挂件渲染层：只管画和交互。所有对外动作（打开 DSH、翻译、拖窗口、菜单）都经 window.fish（preload.cjs）交给主进程。
 * 直接用浏览器打开 index.html 也能看样子：没有 window.fish 时用空实现，?state=sleep&badge=1 预览状态。
 * 只有紧凑模式：250×310 的透明小窗里只有她（状态、气泡、说话）；点她打开独立的房间窗口（room/index.html）。
 * 人物是一张 <img id="sprite">：状态、递文件、看手机、刚收到消息 → 哪张图，全在 lib/sprites.mjs 的 spriteFor；这里只负责在这些量变化时调 refreshSprite()。
 * 上面盖一个 <video id="anim">：这个姿势有 assets/anim/<名>.webm 就播（进场/退场/循环/小动作，见 lib/sprites.mjs 的 animPlan），没有就是 sprite。
 */
;(() => {
  const STATES = ['idle', 'sleep', 'watch', 'translate', 'wait', 'happy', 'offline']
  const CLICK_SLOP_PX = 4

  const noop = () => {}
  // 普通浏览器会把 id="fish" 的元素挂到 window.fish，不能拿它当 Electron 接口。
  const connected = typeof window.fish?.onState === 'function'
  const api = connected ? window.fish : {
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
  const bubbleEl = document.getElementById('bubble')
  const bubbleText = bubbleEl.querySelector('.text')
  const sprite = document.getElementById('sprite')
  let handoffTimer = null
  let afterHandoff = 'idle'
  let surprisedTimer = null
  let sheetTimer = null
  let readingTimer
  let reading = false
  let tabletAction = null
  let tabletBubble = false
  const form = document.getElementById('chat-form')
  const input = document.getElementById('chat-input')

  // ───────── 人物 sprite ─────────
  // 预加载 8 张图，换状态时不闪白；引用留在数组里，图不会被回收。
  const preloaded = spriteSources().map((src) => { const img = document.createElement('img'); img.src = src; img.decode?.().catch(() => {}); return img })
  /** 按当前 body 上的状态、递文件、看手机、刚收到消息选姿势，交给 goPose（有动画播动画，没有换 sprite）。 */
  function refreshSprite() {
    if (desk?.active || desk?.hidden || document.hidden) return
    const view = spriteFor({
      state: body.dataset.state,
      handoff: body.classList.contains('handoff'),
      surprised: body.classList.contains('surprised'),
      reading,
    })
    sprite.classList.toggle('gray', view.gray)
    animEl?.classList.toggle('gray', view.gray)
    // 来信、递文件和翻译仍有优先权。它们结束时取最近的状态，不恢复过时的动作。
    const action = view.name === 'watch' ? tabletAction : null
    if (tablet) {
      if (tabletBubble && canvas.dataset.action !== action) hideBubble()
      canvas.dataset.action = action ?? ''
      tablet.set(action)
      if (action) {
        clearTimeout(idleTimer)
        idleTimer = null
        stopAnim()
        queue = []
        wantPose = restPose = null
        setSprite('watch')
        return
      }
    }
    goPose(view.name)
    scheduleIdleAction()
  }
  function setSprite(name) {
    const src = spriteSrc(name)
    if (sprite.dataset.src === src) return
    sprite.dataset.src = src
    sprite.dataset.sprite = name
    sprite.src = src
  }

  // ───────── 动画（assets/anim/<名>.webm，有就播，没有就用 sprite） ─────────
  // 每段的首帧就是它开头那个姿势的 PNG：先把 sprite 换成那张（预加载过，不闪），视频真的出画面（playing）了再显示视频、藏 sprite，
  // 接缝看不出来；一次性段播完停在尾帧，sprite 换成尾帧的姿势再接下一段。没有文件、加载失败的名字这次会话里不再试（不会刷错误）。
  // 页面上没有 #anim（测试替身）或减少动态效果时只用 sprite。
  const animEl = document.getElementById('anim')
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null
  // 拼接坐姿只留在浏览器试验页。正常挂件沿用原画，收到活动也不切到试作。
  const canvas = connected ? null : document.getElementById('tablet')
  const defaultTitle = fishEl.title
  const deskCanvas = connected ? document.getElementById('desk') : null
  const desk = deskCanvas && api.onDesk && embedDesk({
    canvas: deskCanvas, api, reduced: reducedMotion,
    visible(active) {
      body.classList.toggle('desk', active)
      fishEl.title = active ? '摸摸头 · 点身体打开房间 · 拖我挪位置 · 拖入 PDF 翻译' : defaultTitle
      resetAnimation()
    },
  })
  const tablet = canvas && createTablet(canvas, reducedMotion, (visible) => {
    canvas.hidden = !visible
    body.classList.toggle('tablet', visible)
    fishEl.title = visible ? '点平板问我在做什么 · 点身体打开房间 · 拖我挪位置' : defaultTitle
  })
  const missingAnims = new Set()
  let wantPose = null // spriteFor 选出来、要停住的姿势
  let restPose = null // 画面上现在停着的姿势（sprite 或循环段）；一次性段正在播是 null
  let queue = [] // 还没播的段
  let current = null // { spec, phase: 'loading' | 'starting' | 'playing', timer }
  let idleTimer = null
  const animEnabled = () => Boolean(animEl) && !reducedMotion?.matches && !desk?.active && !desk?.hidden && !document.hidden

  // 窗口隐藏、系统休眠或三维接管时停掉循环视频和闲时动作。恢复时只按最新状态选姿势。
  function resetAnimation() {
    body.classList.toggle('desk-hidden', Boolean(desk?.hidden || document.hidden))
    clearTimeout(idleTimer)
    idleTimer = null
    stopAnim()
    queue = []
    wantPose = restPose = null
    if (!animEnabled() && animEl?.src) {
      animEl.removeAttribute('src')
      animEl.load()
    }
    refreshSprite()
  }

  /** 换姿势：没动画就直接换图；有动画按 animPlan 排段（一次性段播到一半被打断就直接切）。 */
  function goPose(name) {
    if (name === wantPose) return
    const from = restPose // 一次性段正在播时是 null：不播退场/进场，直接切
    wantPose = name
    clearTimeout(idleTimer)
    idleTimer = null
    if (!animEnabled()) { stopAnim(); queue = []; setSprite(name); restPose = name; return }
    queue = animPlan(from, name)
    nextSegment()
  }
  function stopAnim() {
    if (current) clearTimeout(current.timer)
    current = null
    body.classList.remove('anim')
    if (animEl && !animEl.paused) { try { animEl.pause() } catch { /* 无所谓 */ } }
  }
  /** 播队列里下一段；缺文件的一次性段跳过，缺文件的循环段就停在它的姿势图上。 */
  function nextSegment() {
    stopAnim()
    for (let spec = queue.shift(); spec; spec = queue.shift()) {
      if (!missingAnims.has(spec.name)) { startSegment(spec); return }
      if (spec.loop) { rest(spec.end); return }
    }
  }
  function rest(pose) {
    setSprite(pose)
    restPose = pose
    scheduleIdleAction()
  }
  function startSegment(spec) {
    setSprite(spec.start) // 首帧那张姿势图先顶上
    restPose = spec.start
    current = { spec, phase: 'loading', timer: setTimeout(() => animFailed(spec), ANIM_LOAD_TIMEOUT_MS) }
    animEl.loop = spec.loop
    animEl.muted = true
    animEl.dataset.anim = spec.name
    animEl.src = animSrc(spec.name)
    animEl.load?.()
  }
  function onAnimCanPlay() {
    if (current?.phase !== 'loading') return
    clearTimeout(current.timer)
    current.phase = 'starting'
    const spec = current.spec
    let started
    try { started = animEl.play() } catch (err) { started = Promise.reject(err) }
    Promise.resolve(started).catch(() => { if (current?.spec === spec && current.phase === 'starting') animFailed(spec) })
  }
  function onAnimPlaying() {
    if (current?.phase !== 'starting') return
    current.phase = 'playing'
    body.classList.add('anim') // 首帧和 sprite 一样，这一下看不出来
    const spec = current.spec
    if (spec.loop) { restPose = spec.end; scheduleIdleAction(); return }
    restPose = null
    const ms = Number.isFinite(animEl.duration) && animEl.duration > 0 ? animEl.duration * 1000 : 10_000
    current.timer = setTimeout(() => endSegment(spec), ms + ANIM_STALL_MS) // 卡住了就当播完
  }
  /** 一次性段播完：停在尾帧，sprite 换成尾帧的姿势，接下一段。 */
  function endSegment(spec) {
    if (current?.spec !== spec || spec.loop) return
    current.phase = 'ended'
    setSprite(spec.end)
    restPose = spec.end
    nextSegment()
  }
  function animFailed(spec) {
    missingAnims.add(spec.name)
    if (current?.spec !== spec) return
    if (current.phase === 'playing') {
      if (!spec.loop) { endSegment(spec); return } // 播到一半坏了：当播完
      stopAnim()
      rest(spec.end)
      return
    }
    stopAnim()
    if (spec.loop) rest(spec.end)
    else nextSegment()
  }
  /** 闲着（idle 状态、画面停在 idle）时隔 1–3 分钟来一个小动作；都没有文件就不排了。 */
  function scheduleIdleAction() {
    if (idleTimer || !animEnabled() || wantPose !== 'idle' || restPose !== 'idle' || body.dataset.state !== 'idle') return
    if (!pickIdleAction(Math.random, missingAnims)) return
    idleTimer = setTimeout(() => {
      idleTimer = null
      if (wantPose !== 'idle' || restPose !== 'idle' || body.dataset.state !== 'idle') return
      playIdleAction(pickIdleAction(Math.random, missingAnims)?.name)
    }, idleActionDelay(Math.random))
  }
  /** 马上来一个小动作（开发者工具里 roomDemo.idleAction('stretch') 也走这里）。 */
  function playIdleAction(name) {
    if (!name || !animEnabled() || wantPose !== 'idle') return false
    const spec = animSpec(name.startsWith('idle-') ? name : `idle-${name}`)
    clearTimeout(idleTimer)
    idleTimer = null
    queue = [spec, animSpec('idle')]
    nextSegment()
    return true
  }
  if (animEl) {
    animEl.addEventListener('canplay', onAnimCanPlay)
    animEl.addEventListener('playing', onAnimPlaying)
    animEl.addEventListener('ended', () => { if (current) endSegment(current.spec) })
    animEl.addEventListener('error', () => { if (current) animFailed(current.spec) })
  }
  // 减少动态效果的开关变了：按当前姿势重来一遍（开了就停动画、只用 sprite）
  reducedMotion?.addEventListener?.('change', resetAnimation)
  document.addEventListener('visibilitychange', resetAnimation)
  /** 首屏的 idle.png 加载完（或出错、或等了 3 秒）再向主进程报 ready，smoke 的 hasFish 才有意义。 */
  function whenSpriteLoaded() {
    if (sprite.complete && sprite.naturalWidth > 0) return Promise.resolve()
    return new Promise((resolve) => {
      sprite.addEventListener('load', resolve, { once: true })
      sprite.addEventListener('error', resolve, { once: true })
      setTimeout(resolve, 3000)
    })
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
  }
  function incoming() {
    hideBubble()
    clearTimeout(handoffTimer)
    body.classList.remove('handoff')
    reading = true
    body.classList.add('reading')
    // 第一秒是 surprised.png，之后换 phone.png。
    body.classList.add('surprised')
    clearTimeout(surprisedTimer)
    surprisedTimer = setTimeout(stopSurprise, SURPRISED_MS)
    clearTimeout(readingTimer)
    readingTimer = setTimeout(stopReading, READING_MS)
    refreshSprite()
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
    // 递稿期间主进程推来的姿势仍然有效，尤其是调试锁定的「开心」。相同状态不会反复推送。
    if (body.classList.contains('handoff')) afterHandoff = state
    tabletAction = tablet && state === 'watch' && Object.hasOwn(TABLET_LABELS, view?.tablet) ? view.tablet : null
    if (state !== 'happy') {
      clearTimeout(handoffTimer)
      body.classList.remove('handoff')
    }
    if (state !== 'translate' || previousState !== 'translate') {
      clearTimeout(sheetTimer)
      body.classList.remove('new-sheet')
    }
    refreshSprite()
  }

  // ───────── 气泡 ─────────
  let bubbleTimer = null
  function showBubble(text, ms = 4000, localTablet = false) {
    const str = String(text ?? '').trim()
    if (!str) return
    tabletBubble = localTablet
    bubbleText.textContent = str
    bubbleEl.title = str
    bubbleEl.classList.add('show')
    clearTimeout(bubbleTimer)
    bubbleTimer = setTimeout(hideBubble, Math.max(800, Number(ms) || 4000))
  }
  function hideBubble() {
    tabletBubble = false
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
    afterHandoff = 'idle'
    body.classList.add('handoff') // done.png：举着打勾的译稿递出去
    refreshSprite()
    clearTimeout(handoffTimer)
    handoffTimer = setTimeout(() => {
      body.classList.remove('handoff')
      applyState({ state: afterHandoff, badge: body.classList.contains('wait') })
    }, 2600)
  }

  // ───────── 点鱼 / 拖鱼 ─────────
  // 拖动区域（-webkit-app-region: drag）收不到 mousedown/mouseup，所以鱼本身是 no-drag，
  // 自己判断：按下到松开位移 < 4px 算点击（打开独立的房间窗口；打开 DSH 在托盘里），否则就是拖窗口（主进程按光标位置挪）。
  let press = null
  fishEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    press = { x: e.screenX, y: e.screenY, moved: false, id: e.pointerId, head: desk?.onHead(e.clientY), tablet: tablet?.hit(e.clientX, e.clientY) }
    fishEl.setPointerCapture?.(e.pointerId)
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
    if (Math.hypot(e.screenX - p.x, e.screenY - p.y) >= CLICK_SLOP_PX) return
    if (p.head) {
      desk.touch()
      api.deskTouch?.()
    } else if (p.tablet) {
      const label = tablet.poke(e.clientX)
      // 只做本地回应，不覆盖她刚发来的话，也不触发留言、发帖等操作。
      if (label && (tabletBubble || !bubbleEl.classList.contains('show'))) showBubble(label, 1800, true)
    } else (api.openRoom ?? api.openDsh)()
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
  api.onChatIncoming?.(incoming)
  api.onChatReply?.(reply)
  api.onOpenChat?.(openChat)
  api.onState(applyState)
  api.onWritingPhase(writingPhase)
  api.onTranslateDone(translateDone)
  api.onBubble((b) => showBubble(b?.text, b?.ms))

  // 调试口子：开发者工具里可以直接 showBubble('…') / hideBubble() / setFishState('sleep')
  window.roomDemo = {
    incoming, reply, openChat, sprite: refreshSprite, preloaded, idleAction: playIdleAction,
    anim: () => ({ want: wantPose, rest: restPose, playing: current ? { name: current.spec.name, phase: current.phase } : null, queue: queue.map((q) => q.name), missing: [...missingAnims] }),
  }
  window.showBubble = showBubble
  window.hideBubble = hideBubble
  window.setFishState = (s) => api.setState(s)

  function ready() {
    if (!connected) {
      const q = new URLSearchParams(location.search)
      window.roomDemo.tablet = (action) => applyState({ state: 'watch', tablet: action })
      applyState({ state: q.get('state') || (q.has('tablet') ? 'watch' : 'idle'), tablet: q.get('tablet'), badge: q.get('badge') === '1' })
      if (q.get('bubble')) showBubble(q.get('bubble'), 60_000)
      if (q.get('done') === '1') translateDone()
    }
    refreshSprite()
    // hasFish：sprite 真的解码出来了（naturalWidth > 0），主进程 --smoke 靠它判断。
    whenSpriteLoaded().then(() => api.ready({
      hasFish: Boolean(sprite && sprite.naturalWidth > 0),
      ...(desk && !reducedMotion?.matches ? { expectsDesk: true } : {}),
    }))
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready)
  else ready()
})()
