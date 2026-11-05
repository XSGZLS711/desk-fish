import {
  SCENE_FILE, WALK_SPEED, FADE_MS, HOME, READING_MS, REPLY_MS, HANDOFF_MS,
  parseScene, sceneSpriteNames, spriteCandidates, anchorHeight, heightAt, planPath, walkPosition,
  visibleOccluders, clipPolygon, isSeated, poseFor, createBehavior, behaviorStep, nextWakeAt,
} from './lib/scene.mjs'
/*
 * 独立房间场景的页面逻辑。纯网页：Electron 的房间窗口（有 window.fish，preload.cjs）和浏览器（没有 window.fish，?state=sleep&demo=1 驱动）都能开。
 *
 * - 读 ../assets/room/scene.json（fetch；fetch 不行时退到 window.fish.sceneConfig()，主进程读文件给），按它生成遮挡块、雨、灯、热气。
 * - 人物：两张 <img> 交替做 0.4 秒交叉淡入淡出；位置 = 锚点脚底 + 高度（heightPx 或 baseHeight × depth(y)）。
 * - 走动：lib/scene.mjs 的 planPath 规划（沿走廊，不穿家具），requestAnimationFrame 匀速走，高度随脚底 y 实时变，播 walk 四帧；
 *   目标是坐姿时到达先播 sit 过渡，离开坐姿时倒放。状态变化不打断正在走的路，只改目的地（从当前位置重新规划）。
 * - 行为：lib/scene.mjs 的 behaviorStep 状态机，这里只负责定时 tick、把目的地变成走动、把姿势画出来。
 * - 页面上不显示任何调试文字；开发者工具里可用 window.roomDemo。
 */
;(() => {
  const api = window.fish ?? null
  const query = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
  const DEMO = query.get('demo') === '1'
  const SCENE_URL = `../${SCENE_FILE}`
  const RAIN_DROPS = 48
  const PRELOAD_TIMEOUT_MS = 3000

  const $ = (id) => document.getElementById(id)
  const stage = $('stage')
  const actor = $('actor')
  const poses = [$('pose-a'), $('pose-b')]
  const occludersEl = $('occluders')
  const rainEl = $('rain')
  const lampEl = $('lamp')
  const steamEl = $('steam')
  const bubbleEl = $('bubble')
  const bubbleText = bubbleEl.querySelector('.text')

  const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())
  const random = () => Math.random() // 不缓存引用，测试可以换

  let scene = null
  const sprites = {} // 图名 → 真正加载到的路径
  let behavior = createBehavior(now(), random)
  let view = { state: 'idle', badge: false }
  let handoff = false
  let activePose = 0
  let currentSrc = null
  let place = { anchor: HOME, x: 0, y: 0, height: 0, facing: 1 } // 站定时在哪
  let walk = null // { path, target, startedAt, facing, raf }
  let transition = null // { timer, cancel }
  let wakeTimer = null
  let handoffTimer = null
  let bubbleTimer = null
  let reduced = false

  // ───────── 舞台缩放 ─────────
  function layout() {
    const w = scene?.width ?? 1536
    const h = scene?.height ?? 1024
    const vw = Number(window.innerWidth) || w
    const vh = Number(window.innerHeight) || h
    const scale = Math.min(vw / w, vh / h)
    const root = document.documentElement
    root.style.setProperty('--stage-w', `${w}px`)
    root.style.setProperty('--stage-h', `${h}px`)
    root.style.setProperty('--scale', String(scale))
    root.style.setProperty('--fade-ms', `${FADE_MS}ms`)
  }

  // ───────── 场景加载 ─────────
  async function fetchScene() {
    let error = null
    try {
      const response = await fetch(SCENE_URL)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return { json: await response.json(), error: null }
    } catch (err) { error = err }
    if (typeof api?.sceneConfig === 'function') {
      try {
        const data = await api.sceneConfig()
        if (data?.scene) return { json: data.scene, error: null }
        if (data?.error) error = new Error(data.error)
      } catch (err) { error = err }
    }
    return { json: null, error }
  }
  /** Electron 里主进程能列出各 sprite 目录里有什么图：先问它，预加载就不用逐个目录试（也就没有 404）。 */
  async function loadSpriteIndex() {
    if (typeof api?.sceneConfig !== 'function') return
    try {
      const data = await api.sceneConfig()
      for (const [name, rel] of Object.entries(data?.sprites ?? {})) if (typeof rel === 'string') sprites[name] = `../${rel}`
    } catch { /* 没有就逐目录试 */ }
  }
  async function loadScene() {
    const [{ json, error }] = await Promise.all([fetchScene(), loadSpriteIndex()])
    if (!json) { console.warn(`[room] 读不到 scene.json：${error?.message || error}`); return null }
    try { scene = parseScene(json) } catch (err) { console.warn(`[room] scene.json 不对：${err?.message || err}`); return null }
    layout()
    buildOccluders()
    buildAmbient()
    return scene
  }
  /** 预加载一张图：按候选目录顺序试，第一张能解码的记进 sprites。 */
  function preload(name) {
    const candidates = sprites[name] ? [sprites[name]] : spriteCandidates(name)
    return new Promise((resolve) => {
      const tryAt = (i) => {
        if (i >= candidates.length) { resolve(null); return }
        const img = document.createElement('img')
        const ok = () => { sprites[name] = candidates[i]; resolve(candidates[i]) }
        img.addEventListener('load', ok, { once: true })
        img.addEventListener('error', () => tryAt(i + 1), { once: true })
        img.src = candidates[i]
        if (img.complete && img.naturalWidth > 0) ok()
      }
      tryAt(0)
    })
  }
  function preloadAll() {
    if (!scene) return Promise.resolve()
    const names = sceneSpriteNames(scene)
    return Promise.race([Promise.all(names.map(preload)), new Promise((resolve) => setTimeout(resolve, PRELOAD_TIMEOUT_MS))])
  }
  function src(name) { return sprites[name] ?? spriteCandidates(name)[0] }

  // ───────── 遮挡块 / 环境 ─────────
  function buildOccluders() {
    occludersEl.textContent = ''
    for (const oc of scene.occluders) {
      const el = document.createElement('div')
      el.className = 'occluder'
      el.dataset.name = oc.name
      el.style.setProperty('clip-path', clipPolygon(oc.polygon, scene.width, scene.height))
      el.hidden = true
      occludersEl.appendChild(el)
    }
    updateOccluders()
  }
  function updateOccluders() {
    if (!scene) return
    const visible = new Set(visibleOccluders(scene, walk ? null : place.anchor))
    for (const el of Array.from(occludersEl.children)) el.hidden = !visible.has(el.dataset.name)
  }
  function buildAmbient() {
    const { window: win, lamp, mug } = scene.ambient
    rainEl.textContent = ''
    if (win) {
      rainEl.style.setProperty('clip-path', clipPolygon(win.polygon, scene.width, scene.height))
      const xs = win.polygon.map(([x]) => x)
      const left = Math.min(...xs), right = Math.max(...xs)
      for (let i = 0; i < RAIN_DROPS; i++) {
        const drop = document.createElement('i')
        drop.style.setProperty('left', `${left + ((right - left) * (i + random() * 0.8)) / RAIN_DROPS}px`)
        drop.style.setProperty('--len', `${40 + Math.round(random() * 50)}px`)
        drop.style.setProperty('--dur', `${(1.1 + random() * 0.9).toFixed(2)}s`)
        drop.style.setProperty('--delay', `${(-random() * 2).toFixed(2)}s`)
        rainEl.appendChild(drop)
      }
      rainEl.hidden = false
    } else rainEl.hidden = true
    if (lamp) {
      lampEl.style.setProperty('--lx', `${lamp.x}px`)
      lampEl.style.setProperty('--ly', `${lamp.y}px`)
      lampEl.style.setProperty('--r', `${lamp.radius}px`)
      lampEl.hidden = false
    } else lampEl.hidden = true
    if (mug) {
      steamEl.style.setProperty('--mx', `${mug.x}px`)
      steamEl.style.setProperty('--my', `${mug.y}px`)
      steamEl.hidden = false
    } else steamEl.hidden = true
    updateMood()
  }
  /** 灯、暗蓝层、灰度跟状态走：sleep 熄灯 + 暗蓝，offline 熄灯 + 灰度。 */
  function updateMood() {
    const state = view.state
    stage.dataset.state = state
    stage.classList.toggle('sleep', state === 'sleep')
    stage.classList.toggle('offline', state === 'offline')
    stage.classList.toggle('reduced', reduced)
    lampEl.classList.toggle('off', state === 'sleep' || state === 'offline')
  }

  // ───────── 人物 ─────────
  function setPlace(x, y, height, facing) {
    actor.style.setProperty('--x', `${x}px`)
    actor.style.setProperty('--y', `${y}px`)
    actor.style.setProperty('--h', `${height}px`)
    actor.style.setProperty('--facing', String(facing))
    bubbleEl.style.setProperty('--bx', `${x}px`)
    bubbleEl.style.setProperty('--by', `${y - height - 14}px`)
  }
  /** 换图：fade 时两张 <img> 交替淡入淡出，否则直接换当前那张的 src（走路帧、过渡帧）。 */
  function showSprite(name, { fade = true } = {}) {
    const next = src(name)
    if (next === currentSrc) return
    currentSrc = next
    actor.dataset.sprite = name
    if (fade && !reduced) {
      const incoming = poses[1 - activePose]
      incoming.src = next
      poses[activePose].classList.remove('active')
      incoming.classList.add('active')
      activePose = 1 - activePose
    } else {
      poses[activePose].src = next
    }
  }
  function currentAnchor() { return scene?.anchors?.[place.anchor] ?? null }
  function standingPose() { return poseFor({ state: view.state, handoff, anchor: currentAnchor() }) }
  /** 站定时按状态/锚点换图（走路和过渡期间不动）。 */
  function refreshPose() {
    if (!scene || walk || transition) return
    showSprite(standingPose())
  }
  /** 直接落在锚点上（进场、settle）。 */
  function placeAt(name) {
    const anchor = scene.anchors[name] ?? scene.anchors[HOME] ?? Object.values(scene.anchors)[0]
    if (!anchor) return
    // 锚点的姿势图是按它所在位置画的，站定后朝向只看锚点的 flip（走路时才按方向翻转）
    place = { anchor: name in scene.anchors ? name : HOME, x: anchor.x, y: anchor.y, height: anchorHeight(scene, anchor), facing: anchor.flip ? -1 : 1 }
    setPlace(place.x, place.y, place.height, place.facing)
    updateOccluders()
  }
  function cancelTransition() {
    if (transition) { clearTimeout(transition.timer); transition = null }
  }
  /** 按 fps 逐帧播放（不淡入淡出），播完调 done。 */
  function playFrames(frames, fps, done) {
    cancelTransition()
    if (!frames?.length || reduced) { done(); return }
    const step = 1000 / fps
    let i = 0
    const tick = () => {
      showSprite(frames[i], { fade: false })
      i++
      if (i < frames.length) transition.timer = setTimeout(tick, step)
      else { transition = null; done() }
    }
    transition = { timer: null }
    tick()
  }

  // ───────── 走动 ─────────
  function stopWalk() {
    if (!walk) return
    if (walk.raf != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(walk.raf)
    walk = null
    actor.classList.remove('walking')
  }
  function walkFrames() { return scene.animations.walk ?? null }
  function sitFrames() { return scene.animations.sit ?? null }
  /** 到了：站定在目标锚点；目标是坐姿就先播 sit 过渡再换成锚点的图。 */
  function arrive(target, { instant = false } = {}) {
    stopWalk()
    placeAt(target)
    const anchor = currentAnchor()
    const pose = standingPose()
    const sit = sitFrames()
    if (!instant && anchor && isSeated(anchor.sprite) && pose === anchor.sprite && sit) {
      playFrames(sit.frames, sit.fps, () => { showSprite(pose); applyDestination() })
    } else {
      showSprite(pose, { fade: !instant })
      applyDestination()
    }
  }
  function frame() {
    if (!walk) return
    const elapsed = now() - walk.startedAt
    const pos = walkPosition(scene, walk.path, elapsed, WALK_SPEED, walk.facing)
    walk.facing = pos.facing
    walk.x = pos.x
    walk.y = pos.y
    setPlace(pos.x, pos.y, pos.height, pos.facing)
    const anim = walkFrames()
    if (anim) showSprite(anim.frames[Math.floor((elapsed * anim.fps) / 1000) % anim.frames.length], { fade: false })
    if (pos.done) { arrive(walk.target); return }
    walk.raf = requestAnimationFrame(frame)
  }
  function beginWalk(target) {
    const from = walk ? { x: walk.x, y: walk.y } : place.anchor
    const initialFacing = walk ? walk.facing : place.facing
    let path
    try { path = planPath(scene, from, target) } catch (err) { console.warn(`[room] ${err?.message || err}`); placeAt(target); refreshPose(); return }
    stopWalk()
    if (path.length <= 0) { arrive(target); return }
    walk = { path, target, startedAt: now(), facing: initialFacing, x: path.points[0].x, y: path.points[0].y, raf: null }
    actor.classList.add('walking')
    updateOccluders()
    frame()
  }
  /** 目的地变了就动身：已经在走就从当前位置改道（不打断），坐着就先起身（倒放 sit）。 */
  function applyDestination() {
    if (!scene) return
    const target = behavior.destination in scene.anchors ? behavior.destination : HOME
    if (walk) { if (walk.target !== target) beginWalk(target); return }
    if (transition) return // 过渡播完会再调一次
    if (place.anchor === target) { refreshPose(); return }
    const anchor = currentAnchor()
    const sit = sitFrames()
    if (!reduced && anchor && isSeated(anchor.sprite) && sit && actor.dataset.sprite === anchor.sprite) {
      playFrames([...sit.frames].reverse(), sit.fps, applyDestination) // 起身后按那时的目的地走
    } else beginWalk(target)
  }
  /** 截图/演示用：立刻走完当前这段路。 */
  function settle() {
    cancelTransition()
    if (walk) arrive(walk.target, { instant: true })
    else {
      const target = behavior.destination in (scene?.anchors ?? {}) ? behavior.destination : HOME
      if (scene && place.anchor !== target) { placeAt(target); showSprite(standingPose(), { fade: false }) }
      else refreshPose()
    }
  }

  // ───────── 行为 ─────────
  function step(event) {
    behavior = behaviorStep(behavior, event, now(), random)
    clearTimeout(wakeTimer)
    const at = nextWakeAt(behavior)
    if (at != null) wakeTimer = setTimeout(() => step({ type: 'tick' }), Math.max(0, at - now()))
    applyDestination()
  }
  function applyState(next) {
    const state = typeof next?.state === 'string' ? next.state : 'idle'
    view = { state: state === 'wait' ? 'idle' : state, badge: Boolean(next?.badge) || state === 'wait' }
    if (view.state !== 'happy' && handoff) { clearTimeout(handoffTimer); handoff = false }
    updateMood()
    step({ type: 'state', state: view.state })
    refreshPose()
  }
  function incoming() {
    hideBubble()
    step({ type: 'incoming' })
  }
  function reply(exchange) {
    step({ type: 'reply' })
    showBubble(exchange?.fish, REPLY_MS)
  }
  function translateDone() {
    applyState({ state: 'happy', badge: view.badge })
    handoff = true
    clearTimeout(handoffTimer)
    handoffTimer = setTimeout(() => { handoff = false; refreshPose() }, HANDOFF_MS)
    refreshPose()
  }

  // ───────── 气泡 ─────────
  function showBubble(text, ms = 4000) {
    const str = String(text ?? '').trim()
    if (!str) return
    bubbleText.textContent = str
    bubbleEl.classList.add('show')
    clearTimeout(bubbleTimer)
    bubbleTimer = setTimeout(hideBubble, Math.max(800, Number(ms) || 4000))
  }
  function hideBubble() {
    clearTimeout(bubbleTimer)
    bubbleEl.classList.remove('show')
  }
  bubbleEl.addEventListener('click', hideBubble)

  // ───────── 演示（没有 window.fish 或 ?demo=1） ─────────
  function runDemo() {
    const script = [
      [1500, () => step({ type: 'roam', target: 'window', stayMs: 7000 })],
      [16000, incoming],
      [23000, () => reply({ fish: '收到啦！我就在房间里陪你，今天也一起慢慢来吧。' })],
      [34000, () => applyState({ state: 'sleep' })],
      [44000, () => applyState({ state: 'idle' })],
      [48000, () => step({ type: 'roam', target: 'bookshelf', stayMs: 8000 })],
      [62000, () => applyState({ state: 'watch' })],
      [74000, () => applyState({ state: 'idle' })],
    ]
    const loop = () => {
      for (const [at, fn] of script) setTimeout(fn, at)
      setTimeout(loop, 86000)
    }
    loop()
  }

  // ───────── 接主进程 / 启动 ─────────
  if (api && !DEMO) {
    api.onState?.(applyState)
    api.onBubble?.((b) => showBubble(b?.text, b?.ms))
    api.onChatIncoming?.(incoming)
    api.onChatReply?.(reply)
    api.onTranslateDone?.(translateDone)
  }
  window.addEventListener?.('resize', layout)
  try {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    reduced = Boolean(mq?.matches)
    mq?.addEventListener?.('change', (e) => { reduced = Boolean(e.matches); updateMood() })
  } catch { reduced = false }

  window.roomDemo = {
    state: (state) => applyState({ state }),
    incoming, reply: (fish) => reply(typeof fish === 'string' ? { fish } : fish), roam: (target, stayMs) => step({ type: 'roam', target, stayMs }),
    settle, bubble: showBubble, hideBubble,
    behavior: () => behavior, place: () => ({ ...place }), walking: () => Boolean(walk), sprite: () => actor.dataset.sprite, scene: () => scene,
  }
  window.showBubble = showBubble
  window.hideBubble = hideBubble

  async function ready() {
    layout()
    await loadScene()
    await preloadAll()
    if (scene) {
      placeAt(HOME)
      showSprite(standingPose(), { fade: false })
      step({ type: 'tick' })
    }
    const initialState = query.get('state')
    if (initialState && (!api || DEMO)) applyState({ state: initialState, badge: query.get('badge') === '1' })
    if (query.get('bubble')) showBubble(query.get('bubble'), 60_000)
    if (DEMO && scene) runDemo()
    api?.roomReady?.({ hasScene: Boolean(scene), hasSprites: Object.keys(sprites).length > 0, demo: DEMO })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready)
  else ready()
})()
