import { normalizeGrowth, growthCountsText, growthNextText, sampleGrowth, READING_MS, REPLY_MS } from '../lib/room.mjs'
import { normalizeLife, isAsleep } from '../lib/life.mjs'
import { WAKE_LINE, WAKE_PHONE_LINE, LAPTOP_SCREEN_MS, dayKey, createPokes, pokeStep, laptopText } from './lib/interact.mjs'
import { createSoundPlayer, soundGain } from './lib/sound.mjs'
import { bindRoom } from '../room3d/controller.mjs'
import { roomActivity } from '../room3d/activity.mjs'
import { chooseWalkStyle } from '../room3d/walk-style.mjs'
/*
 * 啾啾的小屋（房间窗口），也就是灯塔画室。画面、走动、镜头和点选在 prototypes/lighthouse，由 ../room3d/controller.mjs 打开。
 * 这里接主进程推来的状态、作息、成长和活动，管气泡、笔记本、成长条、音效和分享列表，再把灯和天色跟上作息。
 * 没有 window.fish 时（独立预览）她自己过日子，控制台里可以用 roomDemo.setActivity 试活动。
 * 三维画面打不开时留下提示和「重试」，不影响挂件。
 */
;(() => {
  const api = window.fish ?? null
  const query = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
  const $ = (id) => document.getElementById(id)
  const stage = $('stage'), bubbleEl = $('bubble'), bubbleText = bubbleEl.querySelector('.text')
  const growthEl = $('growth'), laptopEl = $('laptop-screen')
  const now = () => performance.now()
  const random = () => Math.random() // 不缓存引用，测试可以换
  const sound = createSoundPlayer()

  let cottage = null
  let view = { state: 'idle' }
  let readingUntil = 0 // 来了留言，这段时间算她醒着
  let readingTimer = null, bubbleTimer = null, screenTimer = null
  let life = null // 桥插件 /desk-fish/life（normalizeLife 之后）；null = 只跟状态走
  let lifeSync = null // { at, perf }：墙上时间 = life.at + 收到以后经过的时间
  let growth = null, growthParts = null, growthHover = false, growthShowUntil = 0, growthTimer = null, lastCelebrated = null
  let pokes = createPokes()
  let dark = null // 作息上一次说该不该熄灯
  let soundEnabled = true // 托盘「房间音效」
  let focused = true // 不在前台不出声

  // ───────── 状态、作息、灯和天色 ─────────
  function wallNow() { return lifeSync ? lifeSync.at + (now() - lifeSync.perf) : Date.now() }
  function asleep() { return isAsleep(life, now() < readingUntil ? 'chat' : view.state, wallNow()) }
  function refresh() {
    const sleeping = asleep(), offline = view.state === 'offline'
    stage.dataset.state = view.state === 'sleep' && !sleeping ? 'idle' : view.state
    cottage?.setEnvironment({ asleep: life || view.state === 'sleep' ? sleeping : null, offline })
    // 灯跟作息，睡觉、离线时熄。只在切换时动灯，你点过的留到下一次切换。
    if (dark !== (sleeping || offline)) {
      dark = sleeping || offline
      cottage?.setLamp(!dark)
    }
    cottage?.setSky(life?.clock?.phase === 'sleep' ? 'night' : life?.weather.kind === 'rain' ? 'rain' : 'sunset')
    describe()
    updateSound()
  }
  function updateSound() { sound.setGain(soundGain({ enabled: soundEnabled, asleep: asleep(), focused })) }
  function applyState(next) {
    const state = typeof next?.state === 'string' ? next.state : 'idle'
    view = { state: state === 'wait' ? 'idle' : state }
    refresh()
  }
  function applyLife(next) {
    life = next && typeof next === 'object' ? normalizeLife({ ...next, ok: true }) : null
    const at = life ? Date.parse(life.at) : NaN
    lifeSync = life ? { at: Number.isFinite(at) ? at : Date.now(), perf: now() } : null
    refresh()
  }
  function setReading(ms) {
    clearTimeout(readingTimer)
    readingUntil = now() + ms
    if (ms) readingTimer = setTimeout(refresh, ms)
    refresh()
  }
  function incoming() {
    hideBubble()
    setReading(READING_MS)
  }
  function reply(exchange) {
    setReading(0)
    showBubble(exchange?.fish, REPLY_MS)
  }
  function report(kind) {
    try { api?.interact?.(kind) } catch { /* 无所谓 */ }
  }

  // ───────── 气泡 ─────────
  // 挂在她头顶上，跟着她走。她不在画面里时停在正上方（位置怎么算见 room.css）。
  let crown = null
  function placeBubble() {
    bubbleEl.style.setProperty('--x', crown ? crown.x.toFixed(1) + 'px' : '')
    bubbleEl.style.setProperty('--y', crown ? crown.y.toFixed(1) + 'px' : '')
  }
  function followHer(spot) {
    crown = spot
    if (bubbleEl.classList.contains('show')) placeBubble()
  }
  function showBubble(text, ms = 4000) {
    const str = String(text ?? '').trim()
    if (!str) return
    bubbleText.textContent = str
    bubbleEl.style.setProperty('--w', bubbleEl.offsetWidth + 'px')
    bubbleEl.style.setProperty('--h', bubbleEl.offsetHeight + 'px')
    placeBubble()
    bubbleEl.classList.add('show')
    clearTimeout(bubbleTimer)
    bubbleTimer = setTimeout(hideBubble, Math.max(800, Number(ms) || 4000))
  }
  function hideBubble() {
    clearTimeout(bubbleTimer)
    bubbleEl.classList.remove('show')
  }
  bubbleEl.addEventListener('click', hideBubble)

  // ───────── 养成状态条 ─────────
  const GROWTH_LINGER_MS = 1200 // 指针离开以后再留这么久
  const GROWTH_CLICK_MS = 8000 // 右键她：显示这么久
  const GROWTH_CELEBRATE_MS = 6000
  function buildGrowthBar() {
    if (growthParts || !growthEl) return growthParts
    const make = (tag, cls, parent) => { const el = document.createElement(tag); el.className = cls; parent.appendChild(el); return el }
    const head = make('div', 'g-head', growthEl)
    growthParts = { level: make('span', 'g-level', head), title: make('span', 'g-title', head), next: make('span', 'g-next', head) }
    const bar = make('div', 'g-bar', growthEl)
    growthParts.fill = make('i', 'g-fill', bar)
    growthParts.counts = make('div', 'g-counts', growthEl)
    growthParts.memory = make('div', 'g-memory', growthEl)
    return growthParts
  }
  /** 把 growth 填进状态条（只用 textContent，桥那边来的字不当 HTML） */
  function renderGrowth() {
    if (!growthEl) return
    growthEl.hidden = !growth
    if (!growth) return
    const p = buildGrowthBar()
    p.level.textContent = `Lv.${growth.level}`
    p.title.textContent = growth.title ? `「${growth.title}」` : '刚搬进来'
    p.next.textContent = growthNextText(growth)
    p.fill.style.setProperty('--p', String(growth.progress))
    p.counts.textContent = growthCountsText(growth.counts)
    const memory = growth.recent[0]?.text ?? ''
    p.memory.textContent = memory ? `最近：${memory}` : ''
    p.memory.hidden = !memory
    growthEl.dataset.level = String(growth.level)
  }
  /** 显不显示：有数据，并且指针停在条上、或者还没到 growthShowUntil。 */
  function updateGrowthBar() {
    clearTimeout(growthTimer)
    growthTimer = null
    if (!growthEl) return
    const t = now()
    const visible = Boolean(growth) && (growthHover || t < growthShowUntil)
    growthEl.classList.toggle('show', visible)
    if (!visible) growthEl.classList.remove('celebrate')
    if (visible && !growthHover && Number.isFinite(growthShowUntil)) growthTimer = setTimeout(updateGrowthBar, Math.max(0, growthShowUntil - t) + 10)
  }
  function showGrowthFor(ms) {
    growthShowUntil = Math.max(growthShowUntil, now() + ms)
    updateGrowthBar()
  }
  function onBar(target) {
    try { return Boolean(target?.closest?.('#growth')) } catch { return false }
  }
  // 指针停在状态条上不收起，点它收起
  function onPointerOver(event) { if (onBar(event?.target)) { growthHover = true; updateGrowthBar() } }
  function onPointerOut(event) {
    if (!onBar(event?.target) || onBar(event?.relatedTarget)) return
    growthHover = false
    showGrowthFor(GROWTH_LINGER_MS)
  }
  function onStageClick(event) {
    if (!onBar(event?.target)) return
    growthHover = false
    growthShowUntil = 0
    updateGrowthBar()
  }
  stage.addEventListener('pointerover', onPointerOver)
  stage.addEventListener('pointerout', onPointerOut)
  stage.addEventListener('click', onStageClick)
  /** 主进程推来的成长（null = 没有）；带 celebrate 的（刚庆祝）亮一下，同一句只亮一次。 */
  function applyGrowth(next) {
    growth = next && typeof next === 'object' ? normalizeGrowth({ ...next, ok: true }) : null
    renderGrowth()
    const text = growth && typeof next?.celebrate?.text === 'string' ? next.celebrate.text : null
    if (text && text !== lastCelebrated) {
      lastCelebrated = text
      growthEl?.classList.add('celebrate')
      showGrowthFor(GROWTH_CELEBRATE_MS)
    }
    updateGrowthBar()
  }

  // ───────── 点选 ─────────
  function clickLamp() {
    sound.play('click')
    report('lamp')
  }
  function clickLaptop() {
    const text = laptopText({ live: life?.live ?? null, state: view.state })
    const task = laptopEl.querySelector('.task')
    task.textContent = text ?? ''
    task.hidden = !text
    laptopEl.classList.toggle('desktop', !text)
    laptopEl.classList.add('show')
    clearTimeout(screenTimer)
    screenTimer = setTimeout(() => laptopEl.classList.remove('show'), LAPTOP_SCREEN_MS)
    report('laptop')
  }
  /** 戳了她一下。返回这一下有没有把她叫醒。 */
  function pokeHer({ asleep: napping, activity }) {
    sound.play('poke')
    report('poke')
    if (['message', 'write', 'waitReply'].includes(activity)) {
      showBubble(WAKE_PHONE_LINE, 3000)
      return false
    }
    const { pokes: next, line, wake } = pokeStep(pokes, { now: now(), day: dayKey(Date.now()), asleep: napping })
    pokes = next
    showBubble(wake ? WAKE_LINE : line, wake ? 4000 : 2500)
    return wake
  }

  // ───────── 小屋画面 ─────────
  const caption = $('room3d-caption')
  const labels = {
    receive: '接过原稿', translate: '在写译稿', deliver: '递回译稿',
    message: '在看留言', write: '在写回复', waitReply: '等候回复', reply: '已写下回复',
    browse: '在挑视频', view: '在看视频', subtitles: '在读字幕', comments: '在翻评论',
    draft: '在写草稿', comment: '在写评论', share: '给你看分享',
  }
  let doing = 'idle', suspended = false
  // 左上角说她真的在忙什么。闲着、睡着和自己找事做时不写，底下的按钮看得出来。
  function describe() {
    const text = labels[doing] ?? (suspended || view.state === 'offline' ? '等候同步' : '')
    caption.textContent = text
    caption.hidden = !text
  }
  function setupCottage(packaged) {
    let ready = false
    let signals = {} // 最近的活动，挑走姿用。不读取聊天内容。
    function rememberSignals(state) {
      if (state.paused || state.jobId) return {}
      if (state.blocked) return { activity: state.activity === 'sleep' ? 'sleep' : 'idle' }
      if (document.visibilityState === 'hidden') return { activity: state.activity }
      // 主进程通常会主动清空。万一断流，仍按原来的时限失效，重复推送相同序号不续期。
      const read = state.chat?.stage === 'read' ? state.chat.id : null
      const share = state.shareId
      return {
        activity: state.activity, read, share,
        readUntil: read && read === signals.read ? signals.readUntil : now() + READING_MS,
        shareUntil: share && share === signals.share ? signals.shareUntil : now() + 30_000,
      }
    }
    const follow = api?.onRoomActivity && roomActivity(command => {
      doing = command.activity
      describe()
      cottage.setActivity(command)
    })
    function sync() {
      // 只丢弃临时的读信和分享标记。持续活动由主进程按变化推送，重新可见时未必重发。
      if (document.visibilityState === 'hidden') signals = { activity: signals.activity }
      follow?.setVisible(ready && document.visibilityState !== 'hidden')
    }
    cottage = bindRoom({
      packaged, onAbove: followHer, onLaptop: clickLaptop, onLamp: clickLamp, onPoke: pokeHer,
      onReady(on) { ready = on; sync() },
      onActivity: follow?.onActivity,
      onGrowth() {
        if (growth) showGrowthFor(GROWTH_CLICK_MS)
        return !!growth
      },
      // 平常散步交给她手上的事决定，去摸小鲸好奇，上床前困倦。
      mood() {
        const sleeping = asleep()
        const { read, readUntil, share, shareUntil } = signals
        const style = chooseWalkStyle({
          state: view.state === 'sleep' && !sleeping ? 'idle' : view.state, asleep: sleeping, hour: new Date().getHours(),
          // 桥的 sleep 也可能是白天发呆。已有作息时以作息为准。
          activity: life && signals.activity === 'sleep' ? 'idle' : signals.activity,
          chatStage: read && now() < readUntil ? 'read' : null,
          shared: !!share && now() < shareUntil,
        })
        return style === 'daily' ? null : style
      },
      guide: api && '翻译、回消息、看视频和睡觉时，她跟着真的在做的事走，忙完才听你的。戳戳她会应你，睡着时连戳三下叫醒，右键她看成长。点桌上的笔记本看她在忙什么，点「分享」翻看她发来的视频。',
    })
    if (!api) window.roomDemo = cottage
    if (follow) {
      sync()
      api.onRoomActivity(state => {
        signals = rememberSignals(state)
        suspended = !!state.paused
        cottage.setEnvironment({ suspended })
        follow.update(state)
        describe()
      })
      document.addEventListener('visibilitychange', sync)
    }
    dark = null
    refresh()
    if (query.has('activity')) cottage.setActivity({ activity: query.get('activity'), id: 1 })
    cottage.open()
  }

  // 抽屉上的标签只翻看记录，不触发家具互动。读到新记录、合上面板时，旧请求和旧按钮一同失效。
  function setupShares() {
    const entry = $('desk-shares')
    if (!entry || !api?.roomShares) return
    const panel = $('share-panel'), list = $('share-list')
    const refresh = $('share-refresh'), status = $('share-status')
    let revision = 0, opening = false

    function line(name, text) {
      const span = document.createElement('span')
      span.className = name
      span.textContent = text
      return span
    }
    function card(item, request) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.bv = item.bv
      const date = new Date(item.at).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
      button.appendChild(line('share-meta', item.channel + ' · 记录于 ' + date))
      button.appendChild(line('share-quote', item.fish))
      button.appendChild(line('share-bv', item.bv))
      const action = button.appendChild(line('share-action', '在 B 站打开 ↗'))
      button.addEventListener('keydown', event => { if (event.repeat && event.key === 'Enter') event.preventDefault() })
      button.addEventListener('click', async event => {
        if (!event.isTrusted || event.detail > 1 || opening || !panel.open || request !== revision) return
        opening = true
        let ok = false
        try { ok = await api.openShare(item.id) } catch { /* 保持在书桌，允许重试 */ }
        opening = false
        if (!panel.open || request !== revision) return
        if (ok) action.textContent = '再次打开 ↗'
        status.textContent = ok ? '' : '暂时打不开这条视频，请刷新后再试。'
      })
      return button
    }

    async function load({ offline = false } = {}) {
      if (!panel.open) return
      const request = ++revision
      refresh.disabled = !offline
      if (offline) {
        list.replaceChildren()
        status.textContent = '暂时连不上啾啾，恢复连接后会再找一次。'
        return
      }
      // 旧卡的请求序号已经失效。移出 Tab 顺序，但不强制移走当前焦点。
      for (const button of list.children) {
        button.tabIndex = -1
        button.setAttribute('aria-disabled', 'true')
      }
      status.textContent = '正在翻找分享…'
      let result
      try { result = await api.roomShares() } catch { /* 下方显示读取失败 */ }
      if (!panel.open || request !== revision) return
      refresh.disabled = false
      if (!result?.ok) {
        list.replaceChildren()
        status.textContent = '暂时读不到聊天记录，请稍后刷新。'
        return
      }
      const cards = result.items.map(item => card(item, request))
      // 等到替换列表前再看焦点。等待中改选了「收起」时，回车不能又打开原视频。
      const focused = Array.from(list.children).find(button => button === document.activeElement)?.dataset.bv
      const scroll = list.scrollTop
      list.replaceChildren(...cards)
      status.textContent = cards.length ? '' : '最近读到的记录里还没有标明分享的视频。'
      list.scrollTop = scroll
      if (focused) (cards.find(button => button.dataset.bv === focused) ?? refresh).focus()
    }

    entry.hidden = false
    entry.addEventListener('click', () => {
      if (panel.open) return
      list.replaceChildren()
      panel.showModal()
      load()
    })
    refresh.addEventListener('click', () => load())
    api.onSharesChanged(load)
    $('share-close').addEventListener('click', () => panel.close())
    document.addEventListener('visibilitychange', () => {
      if (panel.open && document.visibilityState === 'hidden') panel.close()
    })
    panel.addEventListener('close', () => {
      if (panel.open) return
      revision++
      api.closeShares()
      list.replaceChildren()
      status.textContent = ''
    })
  }

  // ───────── 接主进程 / 启动 ─────────
  function setFocused(on) { focused = Boolean(on); updateSound() }
  window.addEventListener('focus', () => setFocused(true))
  window.addEventListener('blur', () => setFocused(false))
  document.addEventListener('visibilitychange', () => setFocused(document.visibilityState !== 'hidden' && document.hasFocus?.() !== false))
  if (api) {
    api.onState?.(applyState)
    api.onBubble?.((b) => showBubble(b?.text, b?.ms))
    api.onChatIncoming?.(incoming)
    api.onChatReply?.(reply)
    api.onTranslateDone?.(() => applyState({ state: 'happy' }))
    api.onLife?.(applyLife)
    api.onGrowth?.(applyGrowth)
    api.onRoomSound?.((next) => { soundEnabled = next?.enabled !== false; updateSound() })
  } else applyGrowth(sampleGrowth(Date.now())) // 独立预览用假的成长数据

  async function start() {
    let config
    try { config = await api?.roomConfig?.() } catch { /* 按源码目录找模型 */ }
    setupShares()
    if (config?.has3d === false) $('room3d-notice').textContent = '这个版本没有带小屋的三维素材。'
    else setupCottage(config?.packaged === true)
    api?.roomReady?.()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
