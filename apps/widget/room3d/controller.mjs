// 默认只绑定入口。主动试演时才载入三维库、人物、房间和图形上下文。
const shots = ['wide', 'side', 'close']
const labels = { desk: '查看书桌分享', lamp: '开关台灯', laptop: '查看笔记本', her: '戳戳她，右键看成长' }
const translating = activity => ['receive', 'translate', 'deliver'].includes(activity)
const quiet = activity => !activity || activity === 'idle' || activity === 'sleep'
const activities = new Set(['idle', 'sleep', 'receive', 'translate', 'deliver', 'message', 'write',
  'waitReply', 'reply', 'browse', 'view', 'comments', 'subtitles', 'draft', 'comment', 'share'])
const build = async (...args) => (await import('./stage.mjs')).createRoomStage(...args)

export function bindRoomPreview({ packaged, lampOn, onMode, onLamp, onLaptop, onActivity, onDemo,
  onPoke, onGrowth, walkStyle, startLife, createLife, onLife }, createStage = build) {
  const $ = id => document.getElementById(id)
  const toggle = $('room3d-toggle'), label = toggle.querySelector('span')
  const viewport = $('room3d-view'), tools = $('room3d-controls')
  const cameras = tools.querySelectorAll('[data-shot]')
  const play = $('room3d-play'), lamp = $('room3d-lamp')
  const replay = $('room3d-replay'), replayLabel = replay.querySelector('span')
  const walk = $('room3d-walk'), walkLabel = walk.querySelector('span')
  const life = $('room3d-life')
  const styles = $('room3d-styles')
  const auto = $('room3d-auto'), autoStyle = $('room3d-auto-style')
  const choices = ['daily', 'hurry', 'happy', 'sleepy', 'curious'].map(style =>
    ({ style, button: $('room3d-style-' + style) }))
  const loop = $('room3d-loop'), hint = $('room3d-hint')
  const shares = $('desk-shares'), panel = $('share-panel')
  const notice = $('room3d-notice')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let wanted = false, active = false, loading = false, revision = 0
  let stage = null, shot = 'wide', paused = false, seconds = 0
  let playback, demo = false, painting = false, fps = 60
  let enabled = !!startLife && !reduced.matches, routine, living = false, lifeLabel, lifeTime = 0, settling = false
  const environment = {}
  let poke, rousedUntil = 0 // 被戳的回应跟当前画面共用时钟；跟随休息时叫醒的期限
  // 首帧 onMode(true) 可能同步收到正在运行的本机译稿。断线只冻结空闲活动。
  const frozen = () => living && quiet(playback?.command.activity) && (environment.offline || environment.suspended)
  let outing, guideTimer, drag, dragged = false
  let last = 0, due = 0, frameId = 0, timer, releaseTimer, noticeTimer, hoverTimer
  const hidden = () => document.visibilityState === 'hidden'
  const blocked = () => hidden() || panel.open

  function message(text) {
    clearTimeout(noticeTimer)
    notice.textContent = text
    if (text) noticeTimer = setTimeout(() => { notice.textContent = '' }, 3800)
  }
  function controls() {
    label.textContent = wanted ? (stage ? '回原画' : '取消载入') : '立体预览'
    tools.hidden = !active || !stage
    toggle.setAttribute('aria-expanded', String(active))
    for (const b of cameras) b.setAttribute('aria-pressed', String(shot === b.dataset.shot))
    lamp.setAttribute('aria-pressed', String(lampOn))
    play.classList.toggle('paused', paused)
    play.title = paused ? '继续动作' : '暂停动作'
    play.setAttribute('aria-label', play.title)
    tools.classList.toggle('walking', !!outing)
    tools.classList.toggle('tracking', (!!outing || living) && shot !== 'wide')
    life.hidden = !!outing
    life.setAttribute('aria-pressed', String(!!enabled && !demo))
    life.title = !enabled || demo ? '让啾啾自己决定去哪儿' : playback
      ? '空闲时自主生活，点此只跟随活动' : '自主生活试演，点此切换到画鲸鱼'
    const caption = outing ? '退出走动' : '自由走动'
    walk.setAttribute('aria-pressed', String(!!outing))
    walk.title = caption
    if (walkLabel) walkLabel.textContent = caption
    styles.hidden = !outing
    auto.hidden = !outing
    auto.setAttribute('aria-pressed', String(!!outing?.auto))
    const selected = choices.find(({ style }) => style === outing?.mode.walk.style)?.button.textContent
    autoStyle.textContent = outing?.auto ? ' · ' + selected : ''
    auto.title = outing?.auto ? `自动走姿 · ${selected}（${outing.reason}）。点左侧走姿可手动固定。`
      : '切回自动走姿，根据心情、时间和目的地选择'
    auto.setAttribute('aria-label', auto.title)
    for (const { style, button } of choices) {
      button.setAttribute('aria-pressed', String(outing?.mode.walk.style === style))
    }
    loop.hidden = !outing
    loop.setAttribute('aria-pressed', String(!!outing?.loop))
    hint.textContent = !outing ? '' : paused ? '已暂停 · 点播放继续'
      : shot !== 'wide' ? '左右拖动绕看 · 再点机位复位'
      : outing.goal ? '再点地面改道 · 选侧面或近景跟拍' : '点地板或地毯，让啾啾走过去'
    replay.disabled = !!outing && !outing.goal
    replay.title = outing ? '从出发点重走' : demo ? '回到跟随' : playback || living ? '画鲸鱼试演' : '从床边重新播放'
    replay.setAttribute('aria-label', replay.title)
    if (replayLabel) replayLabel.textContent = outing ? '重走' : playback || living ? replay.title : '重播'
    viewport.children[0]?.setAttribute('aria-label', living ? '立体小屋，啾啾自主生活，侧面和近景可绕看'
      : outing ? '立体小屋，点地面自由走动，侧面和近景可左右拖动或按方向键绕看' : playback && !demo
      ? '立体小屋，跟随啾啾当前的活动' : '立体试演，啾啾从床边走到书桌前，画一只小鲸鱼')
  }
  function cancel() {
    cancelAnimationFrame(frameId)
    clearTimeout(timer)
  }
  function clearHover() {
    clearTimeout(hoverTimer)
    viewport.title = ''
    viewport.style.cursor = ''
  }
  function stopDrag(event) {
    if (!drag) return
    if (event?.pointerId != null && drag.id !== event.pointerId) return
    if (event?.type !== 'pointerup' || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 5) dragged = true
    if (viewport.hasPointerCapture?.(drag.id)) viewport.releasePointerCapture(drag.id)
    drag = null
    clearHover()
  }
  function drop() {
    cancel()
    stopDrag()
    clearHover()
    if (!stage) return
    const old = stage
    stage = null
    viewport.replaceChildren()
    old.dispose({ afterPresent: active && !hidden() })
  }
  function exit() {
    wanted = false
    revision++
    clearTimeout(releaseTimer)
    clearTimeout(guideTimer)
    message('')
    drop()
    outing = null
    routine = null
    lifeTime = 0
    settling = false
    poke = null
    rousedUntil = 0
    living = false
    lifeLabel = null
    onLife?.(null)
    if (demo) { demo = false; onDemo?.(false) }
    if (playback) playback = { command: playback.command }
    document.body.dataset.room3d = 'off'
    if (active) {
      active = false
      onMode(false)
    }
    controls()
  }
  function fail(error) {
    exit()
    document.body.dataset.room3d = 'failed'
    message('立体小屋暂时打不开，已回到原画。')
    console.warn('[立体小屋]', error?.message || error)
  }
  // 跟随中接稿、回信各有固定机位与锚点，切镜头时暂停生活时钟，不让旧活动在幕后继续。
  function selectMode(live) {
    const next = !outing && !demo && enabled && quiet(live?.command.activity) && !settling
    if (living !== next) {
      if (!outing && active && !reduced.matches && !paused) {
        viewport.animate?.([{ opacity: .55 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' })
      }
      stopDrag()
      clearHover()
      living = next
      poke = null // 自主生活和跟随各有时钟
      if (live?.motion) live.motion.at = seconds
      controls()
    }
    if (living) {
      routine ??= createLife(walkStyle)
      if (!frozen() || !routine.caption) {
        routine.step(lifeTime, { asleep: environment.asleep ?? live?.command.activity === 'sleep' })
      }
    }
    const text = !living ? null : frozen() ? '等候同步' : routine.caption
    if (text !== lifeLabel) { lifeLabel = text; onLife?.(text) }
    const mode = outing?.mode ?? (living ? routine.mode : live || undefined)
    const rested = mode === live && live?.motion && live.command.activity === 'sleep' && seconds < rousedUntil
    // 画画试演没有生活或跟随的动作状态，只说话。
    if (!mode || (!poke && !rested)) return mode
    // 动作时钟仍记在原来的 motion 上，这里只临时换掉这一帧的样子。
    return { ...mode, ...(poke && { poke }), ...(rested && { command: { activity: 'idle', id: live.command.id } }) }
  }
  function paint() {
    if (!stage || blocked() || painting) return
    painting = true
    try {
      const live = !demo && playback
      const mode = selectMode(live)
      const state = stage.render(living ? lifeTime : seconds, shot, mode)
      if (outing && state?.walk) updateWalk(state.walk)
      if (living && state?.walk) routine.observe(state.walk)
      fps = state?.fps ?? (seconds < 11 ? 60 : 30)
      if (!active) {
        active = true
        onMode(true)
      }
      if (document.body.dataset.room3d !== 'ready') document.body.dataset.room3d = 'ready'
      const event = state?.event
      // 成功画完这一帧后再回调。回调可同步推进下一阶段，无需重入绘制循环。
      if (!outing && !living && event && live && live.command.id === event.id && live.command.activity === event.activity) {
        if (quiet(event.activity) && event.phase === 'ready') settling = false
        onActivity?.(event)
      }
    } catch (error) { fail(error) } finally { painting = false }
  }

  // 走动和落座时优先保持脚步流畅，坐定后降低频率。暂停和切到后台都不积攒时间。
  function schedule() {
    const wait = due - performance.now()
    if (wait > 34) timer = setTimeout(() => { frameId = requestAnimationFrame(frame) }, wait - 16)
    else frameId = requestAnimationFrame(frame)
  }
  function frame(now) {
    if (!stage || paused || blocked() || frozen()) return
    if (now < due - 1) { schedule(); return }
    const dt = Math.max(0, Math.min((now - last) / 1000, .2))
    seconds += dt
    if (living) lifeTime += dt
    last = now
    paint()
    if (!stage || frozen()) return
    const interval = 1000 / fps
    due = (now - due >= interval ? now : due) + interval
    schedule()
  }
  function resume() {
    cancel()
    if (!stage || blocked()) return
    paint()
    controls()
    if (!stage || paused || frozen()) return
    last = due = performance.now()
    schedule()
  }

  // 连点开关时最多只载入一套。关闭之前发起的加载即使迟到也不能替换当前画面。
  async function load() {
    if (!wanted || loading || stage || blocked()) return
    const key = revision
    loading = true
    document.body.dataset.room3d = 'loading'
    controls()
    const canvas = document.createElement('canvas')
    canvas.setAttribute('role', 'img')
    viewport.replaceChildren(canvas)
    try {
      const next = await createStage(canvas, {
        packaged, onFailure: error => { if (key === revision) fail(error) },
      })
      if (key !== revision) { next.dispose(); return }
      stage = next
      stage.setLamp(lampOn)
      resume()
    } catch (error) {
      if (key === revision) fail(error)
    } finally {
      loading = false
      if (!stage) {
        canvas.remove()
        if (wanted && key !== revision) load()
      }
    }
  }
  function seek(at, camera = shot) {
    if (outing || !Number.isFinite(at) || at < 0 || !shots.includes(camera)) return false
    paused = true
    enabled = false
    seconds = at
    shot = camera
    resume()
    return true
  }
  function setEnvironment(update) {
    if (!Object.keys(update).some(key => update[key] !== environment[key])) return
    Object.assign(environment, update)
    if (living && !painting && !paused) resume()
  }
  function open(camera, at) {
    if (wanted) return
    wanted = true
    message('')
    shot = shots.includes(camera) ? camera : 'wide'
    paused = reduced.matches
    seconds = paused && !playback ? 11 : 0
    if (at != null && at !== '') seek(Number(at), shot)
    load()
  }
  // 只保存最新意图。初次进屋、读档期间、隐藏和试演时收到的状态也在下次绘制生效。
  function setActivity({ activity, id } = {}) {
    if (!activities.has(activity) || !(Number.isSafeInteger(id) || (typeof id === 'string' && id))) return false
    const previous = playback?.command
    if (previous?.activity === activity && previous.id === id) return false
    if (activity === 'deliver' && !(previous?.activity === 'translate' && previous.id === id)) return false
    playback ??= {}
    playback.command = { activity, id }
    // 等她确实收好手机或放下纸、起身站稳再交回自主活动。未上画面的任务无需收尾。
    if (!quiet(activity)) settling = false
    else if (!quiet(playback.motion?.action?.activity)) settling = true
    if (outing && translating(activity)) { follow(); return true }
    if (!demo && !outing && !painting && !paused && stage) resume()
    return true
  }
  function follow() {
    if (outing) leaveWalk(true)
    if (!demo) return
    demo = false
    seconds = playback.motion?.at ?? 0
    onDemo?.(false)
    if (!painting) resume()
  }
  // 戳她只叠加一小段回应，不改目的地，也不打断翻译和回信。睡着时连戳三下才醒。
  function pokeHer() {
    const activity = !demo && !outing && !living ? playback?.command.activity : null
    const asleep = !outing && (living ? routine.napping : activity === 'sleep' && seconds >= rousedUntil)
    const wake = onPoke?.({ asleep, activity })
    if (paused || frozen() || reduced.matches) return
    const now = living ? lifeTime : seconds
    if (wake && living) routine.rouse(now)
    else if (wake) rousedUntil = now + 30
    poke = { at: now, asleep: asleep && !wake }
    resume()
  }
  // 试走只占用一个独立时钟。正式房间沿用试演的显隐通知，过滤离开跟随期间的旧消息。
  function guide(on) {
    clearTimeout(guideTimer)
    outing.mode.guide = on
    if (on) guideTimer = setTimeout(() => {
      outing.mode.guide = false
      if (paused) paint()
    }, 3200)
  }
  function toggleWalk() {
    if (outing) return leaveWalk()
    if (translating(playback?.command.activity)) return message('啾啾正在翻译，交稿后再一起走走吧。')
    clearHover()
    message('')
    poke = null
    outing = { before: { seconds, shot, paused, demo, living },
      mode: living ? routine.take(lifeTime) : { walk: { target: null }, orbit: 0 }, loop: false, auto: true }
    chooseStyle()
    guide(true)
    if (playback && !demo) { demo = true; onDemo?.(true) }
    shot = 'wide'
    seconds = living ? lifeTime : 0
    paused = reduced.matches
    resume()
  }
  // 每段只选一次。途中来了新活动也先走完这一程，不打断落脚和转身。
  function chooseStyle() {
    if (!outing.auto) return
    const { walk } = outing.mode
    const { style, reason } = walkStyle?.(walk.target) ?? { style: 'daily', reason: '平常散步' }
    walk.style = style
    outing.reason = reason
  }
  function leaveWalk(forced = false) {
    stopDrag()
    clearHover()
    poke = null
    const before = outing.before
    guide(false)
    if (before.living) {
      lifeTime = seconds
      routine.resume(outing.mode, lifeTime)
    }
    outing = null
    seconds = before.seconds
    shot = before.shot
    paused = before.paused
    message(forced ? '收到译稿，已回到跟随。' : '')
    if (demo && !before.demo) { demo = false; onDemo?.(false) }
    if (!painting) resume()
  }
  function updateWalk(pose) {
    outing.pose = pose
    const { mode, loop, start, goal } = outing
    const target = mode.walk.target
    if (!target || pose.moving) { outing.arrived = null; return }
    if (!pose.reachable) {
      mode.walk.target = null
      outing.goal = null
      controls()
      return message('这里走不到，换一块空地吧。')
    }
    if (Math.hypot(pose.x - target.x, pose.z - target.z) > .001) return
    outing.arrived ??= seconds
    if (!loop || paused || seconds - outing.arrived < .5) return
    // 以最近一次点选时的位置为返程终点，避免在同一位置不停掉头。
    if (Math.hypot(start.x - goal.x, start.z - goal.z) >= .08) {
      mode.walk.target = target === goal ? start : goal
      chooseStyle()
      controls()
    }
  }
  function walkTo(target) {
    if (!outing.pose) return
    const { x, z, yaw } = outing.pose
    outing.start = { x, z, yaw }
    outing.goal = target
    outing.arrived = null
    outing.mode.walk.target = target
    chooseStyle()
    guide(false)
    message('')
    resume()
  }
  function replayDrawing() {
    if (outing) {
      if (!outing.goal) return
      guide(false)
      outing.mode.walk = { start: outing.start, target: outing.goal, style: outing.mode.walk.style }
      outing.mode.gesture = null
      chooseStyle()
      outing.arrived = null
      seconds = 0
      paused = false
      return resume()
    }
    if (demo) return follow()
    if (translating(playback?.command.activity)) return message('啾啾正在翻译，交稿后再试演吧。')
    if (playback) { demo = true; onDemo?.(true) }
    else enabled = false
    seconds = 0
    paused = false
    resume()
  }
  function toggleLife() {
    if (outing || blocked()) return
    if (translating(playback?.command.activity)) return message('啾啾正在翻译，交稿后再一起走走吧。')
    message('')
    enabled = demo || !enabled
    if (demo) return follow()
    if (!playback) seconds = 0
    resume()
  }
  function setLamp(on) {
    if (lampOn === on) return
    lampOn = on
    controls()
    if (!stage) return
    try { stage.setLamp(on); paint() } catch (error) { fail(error) }
  }
  function switchShot(name) {
    if (shot === name && !orbitMode()?.orbit) return
    stopDrag()
    clearHover()
    if (outing) {
      guide(name === 'wide' && !outing.goal)
      message('')
    }
    if (orbitMode()) orbitMode().orbit = 0
    shot = name
    controls()
    paint()
  }
  function togglePlayback() {
    paused = !paused
    resume()
  }
  function changeVisibility() {
    clearTimeout(releaseTimer)
    if (!wanted) return
    if (blocked()) {
      stopDrag()
      cancel()
      if (hidden()) releaseTimer = setTimeout(() => {
        if (!hidden()) return
        revision++
        drop()
        controls()
      }, 30_000)
    } else if (stage) resume()
    else load()
  }

  toggle.hidden = false
  toggle.addEventListener('click', () => { if (wanted) exit(); else open() })
  for (const b of cameras) b.addEventListener('click', () => switchShot(b.dataset.shot))
  play.addEventListener('click', togglePlayback)
  walk.addEventListener('click', toggleWalk)
  life.addEventListener('click', toggleLife)
  auto.addEventListener('click', () => {
    if (!outing || blocked()) return
    outing.auto = true
    chooseStyle()
    controls()
  })
  for (const { style, button } of choices) {
    button.addEventListener('click', () => {
      if (!outing || blocked()) return
      // 只改变下一帧采用的走姿，保留在途的脚步、目标和时钟。暂停时只更新选中项。
      outing.auto = false
      outing.mode.walk.style = style
      controls()
    })
  }
  loop.addEventListener('click', () => {
    if (!outing) return
    outing.loop = !outing.loop
    resume()
  })
  replay.addEventListener('click', replayDrawing)
  lamp.addEventListener('click', onLamp)
  $('room3d-laptop').addEventListener('click', onLaptop)
  function pick(event) {
    if (!active || !stage || blocked()) return null
    return stage.pick(event.clientX, event.clientY, !!outing)
  }
  const orbitMode = () => outing?.mode ?? (living && routine.mode)
  const canOrbit = () => orbitMode() && shot !== 'wide' && active && stage && !blocked()
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return
    dragged = false
    if (!canOrbit()) return
    clearHover()
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, angle: orbitMode().orbit }
    viewport.setPointerCapture(drag.id)
  })
  viewport.addEventListener('pointerup', stopDrag)
  viewport.addEventListener('pointercancel', stopDrag)
  viewport.addEventListener('lostpointercapture', stopDrag)
  window.addEventListener('blur', stopDrag)
  viewport.addEventListener('pointermove', event => {
    if (drag && drag.id === event.pointerId && canOrbit()) {
      const dx = event.clientX - drag.x
      if (!dragged && Math.hypot(dx, event.clientY - drag.y) < 5) return
      dragged = true
      viewport.style.cursor = 'grabbing'
      orbitMode().orbit = drag.angle - dx * 2 * Math.PI / viewport.clientWidth
      paint()
      return
    }
    // 只在指针停留时按当前骨骼求交，不在移动的每个像素重算整只啾啾。
    clearTimeout(hoverTimer)
    hoverTimer = setTimeout(() => {
      const hit = pick(event)
      viewport.title = labels[hit] || (hit ? '走到这里' : '')
      viewport.style.cursor = labels[hit] ? 'pointer' : hit ? 'crosshair' : canOrbit() ? 'grab' : ''
    }, 80)
  })
  viewport.addEventListener('pointerleave', clearHover)
  viewport.addEventListener('click', event => {
    if (dragged) { dragged = false; return }
    const target = pick(event)
    if (target === 'her') pokeHer()
    else if (target === 'desk') {
      if (shares.hidden) message('独立预览不读取聊天，回到挂件的小屋可以查看分享。')
      else shares.click()
    } else if (target === 'lamp') onLamp()
    else if (target === 'laptop') onLaptop()
    else if (outing && target) walkTo(target)
    else if (outing && !blocked()) {
      guide(shot === 'wide')
      message(shot === 'wide' ? '这里站不下，试试虚线里的空地。' : '切到全景，点地板或地毯选落点。')
      paint()
    }
  })
  viewport.addEventListener('contextmenu', event => {
    event.preventDefault()
    if (pick(event) === 'her' && !onGrowth?.()) message('还没有读到她的成长记录。')
  })
  document.addEventListener('keydown', event => {
    if (!wanted || blocked() || event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key === 'Escape') {
      if (outing) { leaveWalk(); walk.focus() } else { exit(); toggle.focus() }
      return
    }
    if (!active) return
    if (['1', '2', '3'].includes(event.key)) switchShot(shots[Number(event.key) - 1])
    if (canOrbit() && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault()
      orbitMode().orbit += event.key === 'ArrowLeft' ? -.3 : .3
      paint()
    }
    if (event.key === ' ' && event.target === document.body) { event.preventDefault(); togglePlayback() }
  })
  reduced.addEventListener('change', () => {
    if (wanted && reduced.matches) { paused = true; resume() }
  })
  window.addEventListener('resize', paint)
  document.addEventListener('visibilitychange', changeVisibility)
  shares.addEventListener('click', changeVisibility)
  panel.addEventListener('close', changeVisibility)
  window.addEventListener('pagehide', exit)
  return { open, exit, seek, setLamp, setActivity, setEnvironment, follow }
}
