// 灯塔房间的开关。窗口可见时才载入三维库、模型和图形上下文，藏起来半分钟后放掉，回来再重新打开。
// 画面、走动、镜头和点选都在 prototypes/lighthouse 里，这里只递进作息、活动、灯和天色，再把她做到哪一步传出来。
const activities = new Set(['idle', 'sleep', 'receive', 'translate', 'deliver', 'message', 'write',
  'waitReply', 'reply', 'browse', 'view', 'comments', 'subtitles', 'draft', 'comment', 'share'])
const RELEASE_MS = 30_000

// 灯塔房间和模型在仓库里跟挂件分开放，打包时由 scripts/dist.mjs 收进应用。
const inRepo = { room: '../../../prototypes/lighthouse/', models: '../../../docs/blender/tripo/' }
const inApp = { room: '../lighthouse/', models: '../desktop3d/models/' }
const shared = { actor: 'standing/jiujiu-h35.glb', phone: 'props/phone.glb' }
const locate = file => new URL(file, import.meta.url).href

function stylesheet(href) {
  if (document.querySelector(`link[href="${href}"]`)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  return new Promise((resolve, reject) => {
    link.onload = resolve
    link.onerror = () => { link.remove(); reject(Error('没有读到房间的样式')) }
    document.head.appendChild(link)
  })
}

async function build({ packaged, ...host }) {
  const from = packaged ? inApp : inRepo
  const model = async name => {
    const file = shared[name] ? from.models + shared[name] : `${from.room}studio/models/${name}.glb`
    const response = await fetch(locate(file))
    if (!response.ok) throw Error('没有读到模型 ' + name)
    return response.arrayBuffer()
  }
  const [{ start }, { GLTFLoader }, { createSocial }] = await Promise.all([
    import(locate(from.room + 'main.mjs')), import('../spike3d/vendor/GLTFLoader.js'),
    import('./social.mjs'), stylesheet(locate(from.room + 'controls.css')),
  ])
  const { scene } = await new GLTFLoader().parseAsync(await model('phone'), '')
  const phone = scene.getObjectByName('Phone')
  return start(model, { ...host, social: (rig, pack) => createSocial({ rig, phone, pack }) })
}

export function bindRoom({ packaged, onReady, onActivity, onAbove, onPoke, onGrowth, onLamp, onLaptop, mood, guide, gardenAction, gardenQuiet }, create = build) {
  const $ = id => document.getElementById(id)
  const viewport = $('room3d-view'), notice = $('room3d-notice'), retry = $('room3d-retry')
  const shares = $('desk-shares'), panel = $('share-panel')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const environment = {}
  // 你在画室里自己挑的走姿、自主生活、灯和天色，平板和手机放在哪，桌上的译稿写到哪。画面收回再重开时交还给它，灯和天色只留到外面下一次变化。
  const keep = {}
  let wanted = false, loading = false, revision = 0, releaseTimer
  let stage = null, command = null, lit = true, sky = null
  let garden = null
  const hidden = () => document.visibilityState === 'hidden'
  const blocked = () => hidden() || panel.open

  function drop() {
    if (!stage) return
    const old = stage
    stage = null
    viewport.replaceChildren()
    old.dispose({ afterPresent: !hidden() })
    onReady(false)
  }
  function exit() {
    wanted = false
    revision++
    clearTimeout(releaseTimer)
    notice.textContent = ''
    drop()
    document.body.dataset.room3d = 'off'
  }
  function fail(error) {
    exit()
    document.body.dataset.room3d = 'failed'
    notice.textContent = '小屋暂时打不开。'
    retry.hidden = false
    console.warn('[小屋]', error?.message || error)
  }

  // 连点开关时最多只载入一套。关闭之前发起的加载即使迟到也不能替换当前画面。
  async function load() {
    if (!wanted || loading || stage || blocked()) return
    const key = revision
    loading = true
    document.body.dataset.room3d = 'loading'
    notice.textContent = '正在布置小屋…'
    const canvas = document.createElement('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', '啾啾的灯塔画室，拖动旋转，滚轮缩放，点地板走动')
    viewport.replaceChildren(canvas)
    try {
      const next = await create({
        packaged, canvas, parent: viewport, guide, mood, still: reduced.matches, gardenAction, gardenQuiet,
        report: event => onActivity?.(event),
        above: onAbove, poke: onPoke, growth: onGrowth, laptop: onLaptop, lamp: onLamp, keep,
        fail: error => { if (key === revision) fail(error) },
      })
      if (key !== revision) { next.dispose(); return }
      stage = next
      if (garden) stage.setGarden(garden)
      stage.setEnvironment(environment)
      stage.setLamp(lit)
      if (sky) stage.setSky(sky)
      if (command) stage.perform(command)
      // 先接上跟随，眼下的活动会同步交过来。推开门时她已经在忙了。
      onReady(true)
      stage.hold(blocked())
      stage.open()
      document.body.dataset.room3d = 'ready'
      notice.textContent = ''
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
  function open() {
    if (wanted) return
    wanted = true
    retry.hidden = true
    load()
  }
  function changeVisibility() {
    clearTimeout(releaseTimer)
    if (!wanted) return
    stage?.hold(blocked())
    if (!blocked()) load()
    else if (hidden()) releaseTimer = setTimeout(() => {
      if (!hidden()) return
      revision++
      drop()
    }, RELEASE_MS)
  }

  // 只保存最新意图。初次进屋、读模型和隐藏期间收到的状态，等画面回来再生效。
  function setActivity({ activity, id } = {}) {
    if (!activities.has(activity) || !(Number.isSafeInteger(id) || (typeof id === 'string' && id))) return false
    if (command?.activity === activity && command.id === id) return false
    if (activity === 'deliver' && !(command?.activity === 'translate' && command.id === id)) return false
    command = { activity, id }
    stage?.perform(command)
    return true
  }
  function setEnvironment(update) {
    Object.assign(environment, update)
    stage?.setEnvironment(update)
  }
  function setGarden(next) {
    garden = next
    stage?.setGarden(next)
  }
  function setLamp(on) {
    lit = on
    keep.lamps = null
    stage?.setLamp(on)
  }
  function setSky(name) {
    if (name === sky) return
    sky = name
    keep.sky = null
    stage?.setSky(name)
  }

  retry.addEventListener('click', open)
  reduced.addEventListener('change', () => { if (reduced.matches) stage?.pause(true) })
  document.addEventListener('visibilitychange', changeVisibility)
  shares.addEventListener('click', changeVisibility)
  panel.addEventListener('close', changeVisibility)
  window.addEventListener('pagehide', exit)
  return { open, exit, setActivity, setEnvironment, setLamp, setSky, setGarden }
}
