import { normalizeGrowth, growthCountsText, growthNextText, growthNews, celebrationText, sampleGrowth } from '../lib/room.mjs'
import {
  WALK_SPEED, FADE_MS, HOME, READING_MS, REPLY_MS, HANDOFF_MS, CLIP_FADE_MS, CLIP_LOAD_TIMEOUT_MS, CLIP_STALL_MS, LOOP_GAP_MS,
  transitionFor, clipSrc,
  SCENE_FILE, SCENE_DIR, parseScene, sceneSpriteNames, sceneComponentImages, spriteCandidates, componentSrc, backdropSrc, anchorHeight, heightAt, planPath, walkMotion,
  WALK_STEP_PX, SPOT, withSpot, randomSpot, behaviorState, seatClip, unseatClip, rectsOverlap,
  standPoint, zIndexFor, componentImages, nextSeatAction, standingSprite, roamTargets,
  clipPolygon, isSeated, poseFor, poseHole, createBehavior, behaviorStep, nextWakeAt,
  normalizeLife, lifeTarget, lifeWakeAt, lifeAmbience, destinationWithLife, sampleLife, MORNING_SIT_MS, IDLE_ROTATE_MS,
  WAKE, WAKE_LOOP_GAP_MS, wakeDestination, sceneClipEntries, restingAt,
} from './lib/scene.mjs'
import {
  WAKE_LINE, WAKE_PHONE_LINE, PHONE_LINES, PHONE_SCREEN_MS, LAPTOP_SCREEN_MS, LAMP_LINES, LAMP_DESK_LINE, LAMP_GRUMBLE_LINE, LAMP_PRESS_FALLBACK_MS,
  hotspotAt, polygonBox, inRect, maskHit, alphaMask, pickLine, createPokes, pokeStep, reactionPlan, pickAction, dayKey,
  createLamp, lampIsOn, lampRoutine, lampUserToggle, lampPress, lampTick, lampStoryDone, lampNextAt,
  wakeErrand, lampErrand, errandStep, errandArrive, errandAdvance, phoneScreen, laptopText,
  lampTintValues, clipTintAt,
} from './lib/interact.mjs'
import { createSoundPlayer, soundGain } from './lib/sound.mjs'
import { createPuppet, loadRig, mixTint, NO_TINT } from './lib/puppet.mjs'
import { createMotion, restFrame } from './lib/motion.mjs'
import { bindRoomPreview } from '../room3d/controller.mjs'
import { roomActivity } from '../room3d/activity.mjs'
import { explainWalkStyle } from '../room3d/walk-style.mjs'
import { createRoomLife } from '../room3d/life.mjs'
/*
 * 独立房间场景的页面逻辑。纯网页：Electron 的房间窗口（有 window.fish，preload.cjs）和浏览器（没有 window.fish，?state=sleep&demo=1 驱动）都能开。
 *
 * 读 ../assets/room2/scene2.json（组件化场景）；fetch 不行时退到 window.fish.sceneConfig()。
 * - 层次：壳子 <img> → 一组“物件”（每件家具一个 .thing，里面两张 <img> 交替做 0.4 秒交叉淡入淡出；她是 #actor），按底边 y 排 z-index，
 *   flat 的地毯垫底 → 环境层（窗外雨在家具后面，台灯光晕在上面）→ 气泡。她到了带 composite 的锚点：走到站位 → 播 sit-1..4 → 淡入合成图、隐藏人物；
 *   离开时先淡出合成图换回空家具、在站位淡入站姿，再走（lib/scene.mjs 的 nextSeatAction 决定下一步）。
 * - 走动：planPath 规划（场景有 floor 时在地板多边形里寻路、拐弯是圆弧、直线路线随机弯一点；没有就沿走廊），
 *   requestAnimationFrame 按 walkMotion 走：起步加速、到站减速，远处走得慢；走路四帧按走过的距离换（脚步和位移对得上），
 *   身体随步子上下起伏、微微摆动，转身时 --facing 有个短过渡，脚下有影子。
 *   普通坐姿锚点到达先播 sit 过渡、离开倒放。状态变化不打断正在走的路，只改目的地（从当前位置重新规划）。
 * - 自由走动（有 floor）：闲着时多半去地板上随便一个点（锚点 spot，坐标由 randomSpot 挑）站一会儿，逛完多半接着逛下一处，
 *   其余时候去地毯、窗边、书架、床上歇着。作息说她在发呆时也是这样自己逛（lifeTarget 返回 FREE）。
 * - 过渡片（v2）：scene2.json 的 transitions 登记了 A → B 的整间房视频时，nextSeatAction 返回 'clip'：#clip 淡入（150ms）播放，
 *   ended 时底下切成 B 的静态画面，再淡出；播放期间不接新动作，播完按最新目的地继续。减少动态效果、settle()、视频出错或 2 秒没 canplay 时走原流程。
 * - 原地循环片（scene2.json 的 loops）：她定格在有循环片的姿势图上、目的地就是这里时，隔 LOOP_GAP_MS（随机）播一遍原地的小动作
 *   （首帧 = 尾帧 = 姿势图，走的还是过渡片那套播放层）；目的地一变、开始走、熄灯盖着书桌时不播。
 * - 睡着时来消息（wake，2026-11-09）：不起床趴着玩手机，而是在床上睁眼拿床头柜上的手机躺着看、打字（循环片几乎不停）；
 *   回完话气泡那几秒后放回手机接着睡（wake → sleep 是「拿手机」倒放）；拿着手机看够 WAKE_READ_MS 后 life.live 说要用电脑，
 *   就放回手机经床沿去书桌（wakeDestination）。躺着看手机时不开灯。
 * - 行为：behaviorStep 状态机，这里只负责定时 tick、把目的地变成走动、把姿势画出来。
 * - 她的生活（fish:life，主进程每 60 秒推一次桥插件 /desk-fish/life）：每走一步状态机后用 destinationWithLife 改目的地
 *   （作息睡觉 → 床上睡、早上先坐床沿再去书桌、发动态/回评论/写日记 → 书桌、看视频 → 趴床玩手机、发呆 → 地毯/窗边轮换），
 *   灯和窗外跟 lifeAmbience 走（睡了熄灯、下雨才有雨丝、晴天窗外提亮）。watch/translate/看手机/happy/offline 短期覆盖它。
 *   没收到 life（旧桥插件）时一切照旧。
 * - 养成（fish:growth，主进程每 5 分钟推一次桥插件 /desk-fish/growth）：右键她（站着的人物，或她坐进去的那件家具）时舞台底部出一条状态条：
 *   等级、称号、进度、几项计数、最近一条回忆；推来的带 celebrate（刚升级 / 拿到称号）时亮 6 秒、金边弹两下。开心和气泡由主进程推（fish:state / fish:bubble）。
 *   没有 window.fish（浏览器直接打开）或 ?demo=1 时用 sampleGrowth 的假数据，演示里还会升一次级。
 * - 鼠标互动（2026-11-09，docs/room-interaction-plan.md；纯逻辑在 lib/interact.mjs）：命中按她当前姿势图的不透明像素（canvas 取透明通道，取不到退回矩形）。
 *   悬停 = 手型光标 + 1 像素柔光描边；左键 = 戳：播这一处的反应片（scene2.json 的 reactions，正放到高点停半秒再倒放、随机变速 / 只播前半），
 *   没登记就播原地循环顶着，气泡「嘿嘿」→「痒」→「别戳啦」（单日超 30 次换不耐烦的）；躺着看手机时重播循环 +「等下，在回你消息呢」。
 *   走路 / 过渡片播放中点她不理会；反应片播放中再点完全忽略。睡着时 10 秒内连戳 3 下才醒：前两下翻身，第三下坐到床沿（差事 wakeErrand）播 bed-stretch、「……叫我干嘛」、坐 30 秒躺回去。
 *   家具（scene2.json 的 hotspots）：台灯开 / 关（她醒着看一眼；在书桌干活时被关灯伸手按回来，用 scene2.json 的 lamp 片；睡着时被开灯 20~60 秒后起来演「开灯干嘛」，
 *   10 分钟内再开只翻身「……」；她在别处时灯保持你设的到下一次作息切换）、床头柜手机亮 5 秒（时间 + 老大最近一条消息前 20 字）、
 *   笔记本屏幕放大 5 秒（她当前任务一句话 / 桌面）、窗户切换雨声（只在下雨时）。音效 Web Audio 现场合成（lib/sound.mjs），托盘开关 fish:room-sound。
 *   每次互动经 window.fish.interact(kind) 报给主进程，由它去抖后上报桥插件（成长 + 当日汇总记忆）。
 * - 页面上不显示任何调试文字；开发者工具里可用 window.roomDemo。
 */
;(() => {
  const api = window.fish ?? null
  const query = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
  const DEMO = query.get('demo') === '1'
  // ?scene=scene2-xxx.json：换一份场景预览（只认 assets/room2/ 下 scene2*.json；Electron 拿不到时照旧退到 window.fish.sceneConfig()）
  const SCENE_OVERRIDE = /^scene2[\w-]*\.json$/.test(query.get('scene') ?? '') ? query.get('scene') : null
  const SCENE_URL = `../${SCENE_OVERRIDE ? `${SCENE_DIR}/${SCENE_OVERRIDE}` : SCENE_FILE}`
  const RAIN_DROPS = 48
  const PRELOAD_TIMEOUT_MS = 3000

  const $ = (id) => document.getElementById(id)
  const stage = $('stage')
  const bg = $('bg')
  const thingsEl = $('things')
  const actor = $('actor')
  const poses = [$('pose-a'), $('pose-b')]
  const rainEl = $('rain')
  const lampEl = $('lamp')
  const tintClipEl = $('lamp-tint-clip') // 走到书桌 / 离开书桌的过渡片灯灭时的色调（feColorMatrix，按播放进度改 values）
  const lampOffEl = $('lampoff') // 灯灭时盖在底图上的那一片（scene2.json 的 ambient.lamp.off）；没有就只收光晕
  const steamEl = $('steam')
  const bubbleEl = $('bubble')
  const clipEl = $('clip') // 过渡片 <video>；没有就不播片
  const bubbleText = bubbleEl.querySelector('.text')
  const growthEl = $('growth') // 养成状态条；没有就不显示
  const phoneScreenEl = $('phone-screen') // 床头柜手机亮屏（没有就不显示）
  const laptopScreenEl = $('laptop-screen') // 笔记本屏幕放大

  const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())
  const random = () => Math.random() // 不缓存引用，测试可以换

  let scene = null
  let packaged = false
  let has3d = true
  let preview = null, previewing = false
  const sprites = {} // 图名 → 真正加载到的路径
  const natural = {} // 组件图名 → { width, height }（算气泡位置用）
  const things = {} // v2：组件名 → { el, layers: [img, img], active, image }
  let behavior = createBehavior(now(), random)
  let view = { state: 'idle', badge: false }
  let handoff = false
  let activePose = 0
  let currentSrc = null
  let place = { anchor: HOME, x: 0, y: 0, height: 0, facing: 1 } // 站定时在哪
  let walk = null // { path, target, startedAt, startFacing, facing, raf }
  let spotFor = 0 // 已经给 behavior.spotId 的第几次空地挑过坐标
  let transition = null // { timer, cancel }
  let seated = false // v2：合成图正显示着（她“在家具里”，#actor 隐藏）
  let instant = false // settle()/进场：所有过渡一步到位
  let wakeTimer = null
  let handoffTimer = null
  let bubbleTimer = null
  let reduced = false
  let loopTimer = null // { anchor, timer }：下一次在这个锚点播原地循环片
  let hideHer = false // 带透明通道的片子播着：底下不画她（姿势图换成空的、人物隐藏），她只在片子里
  let keptPose = null // 片子的框盖不住整张姿势图时留着的那件姿势图组件（挖掉了片子盖着的那块），播完还原
  let playing = null // 正在播的过渡片：{ transition, target, phase: 'loading'|'playing'|'ending', switched, timer }
  const failedClips = new Set() // 加载/播放失败过的 clip，这次会话里不再试
  let life = null // 桥插件 /desk-fish/life（normalizeLife 之后）；null = 照旧只跟状态走
  let lifeSync = null // { at, perf }：墙上时间 = life.at + 收到以后经过的时间（Mac 睡醒后靠下一次推送校准）
  let lifeTimer = null
  let skyEl = null
  let growth = null // 桥插件 /desk-fish/growth（normalizeGrowth 之后的）；null = 不显示状态条
  let growthParts = null // 状态条里的几个元素（第一次有数据时建）
  let growthHover = false // 指针正停在她 / 状态条上
  let growthShowUntil = 0 // 不悬停时显示到什么时候（now() 的钟）；Infinity = 一直显示（截图）
  let growthTimer = null
  let lastCelebrated = null
  // 鼠标互动
  let pokes = createPokes()
  let lamp = createLamp()
  let lampTimer = null // 「开灯干嘛」等她醒的定时
  let lampPending = null // 她正播着别的片时被关了灯：{ done, want }，这段播完再伸手去按（resumeLampPress）
  let errand = null // 临时压过作息的差事（叫醒后坐一会、起床按灯）
  let forcedGo = null // 调试：托盘菜单让她直接去的锚点（压过作息、状态和出去逛，差事还是先办），null = 她自己定
  let errandTimer = null
  let hover = null // 指针停在哪：'her' | 'lamp' | 'phone' | 'laptop' | 'window' | null
  const masks = {} // 姿势图名 → { width, height, alpha } | false（取不到像素：退回矩形）
  const lastAction = {} // 锚点 → 上一次播的小动作名（不连播同一段）
  let lastOwnerMessage = null // 主进程推的老大最近一条消息（fish:chat-latest）
  let soundEnabled = true // 托盘「房间音效」（fish:room-sound）
  let rainSound = false // 点窗户切开的雨声
  let focused = true // 房间窗口在不在前台（不在前台不出声）
  let screenTimer = null
  const sound = createSoundPlayer()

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
    root.style.setProperty('--clip-fade-ms', `${CLIP_FADE_MS}ms`)
  }

  // ───────── 场景加载 ─────────
  async function fetchScene() {
    let error = null
    try {
      if (typeof fetch !== 'function') throw new Error('没有 fetch')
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
      packaged = data?.packaged === true
      has3d = data?.has3d !== false
      for (const [name, rel] of Object.entries(data?.sprites ?? {})) if (typeof rel === 'string') sprites[name] = `../${rel}`
    } catch { /* 没有就逐目录试 */ }
  }
  async function loadScene() {
    const [{ json, error }] = await Promise.all([fetchScene(), loadSpriteIndex()])
    if (!json) { console.warn(`[room] 读不到 scene.json：${error?.message || error}`); return null }
    try { scene = parseScene(json) } catch (err) { console.warn(`[room] scene.json 不对：${err?.message || err}`); return null }
    layout()
    stage.classList.toggle('v2', scene.version === 2)
    if (bg) bg.src = backdropSrc(scene)
    behavior = createBehavior(now(), random, roamTargets(scene))
    buildThings()
    buildAmbient()
    loadRigs()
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
  /** 预加载一张组件图（空家具/合成图），记下原始尺寸。 */
  function preloadComponent(name) {
    return new Promise((resolve) => {
      const img = document.createElement('img')
      const ok = () => { natural[name] = { width: img.naturalWidth || 0, height: img.naturalHeight || 0 }; resolve(name) }
      img.addEventListener('load', ok, { once: true })
      img.addEventListener('error', () => resolve(null), { once: true })
      img.src = componentSrc(name)
      if (img.complete && img.naturalWidth > 0) ok()
    })
  }
  function preloadAll() {
    if (!scene) return Promise.resolve()
    const names = sceneSpriteNames(scene)
    const jobs = [...names.map(preload), ...sceneComponentImages(scene).map(preloadComponent)]
    return Promise.race([Promise.all(jobs), new Promise((resolve) => setTimeout(resolve, PRELOAD_TIMEOUT_MS))])
  }
  function src(name) { return sprites[name] ?? spriteCandidates(name)[0] }

  // ───────── 家具组件（v2） ─────────
  function buildThings() {
    if (thingsEl) thingsEl.textContent = ''
    for (const key of Object.keys(things)) delete things[key]
    if (!thingsEl) return
    for (const c of scene.components) {
      const el = document.createElement('div')
      el.className = 'thing'
      el.dataset.name = c.name
      el.style.setProperty('--x', `${c.x}px`)
      el.style.setProperty('--y', `${c.y}px`)
      el.style.setProperty('--z', String(zIndexFor(c)))
      const layers = [0, 1].map(() => {
        const img = document.createElement('img')
        img.className = 'layer'
        img.alt = ''
        img.draggable = false
        el.appendChild(img)
        return img
      })
      layers[0].src = componentSrc(c.image)
      layers[0].style.setProperty('--s', String(c.scale))
      layers[0].classList.add('active')
      things[c.name] = { el, layers, active: 0, image: c.image }
      thingsEl.appendChild(el)
    }
  }
  /** 组件换图：fade 时两张 <img> 交替淡入淡出（空家具 ↔ 合成图、合成图 ↔ 合成图），否则直接换。 */
  function setThing(name, { image, scale }, fade) {
    const thing = things[name]
    if (!thing || thing.image === image) return
    thing.image = image
    thing.el.dataset.image = image
    if (fade) {
      const incoming = thing.layers[1 - thing.active]
      incoming.src = componentSrc(image)
      incoming.style.setProperty('--s', String(scale))
      thing.layers[thing.active].classList.remove('active')
      incoming.classList.add('active')
      thing.active = 1 - thing.active
    } else {
      const current = thing.layers[thing.active]
      current.src = componentSrc(image)
      current.style.setProperty('--s', String(scale))
    }
  }
  function renderThings(fade) {
    if (!scene) return
    const images = componentImages(scene, seated && (!hideHer || keptPose) ? place.anchor : null, { lampOff: lampOff() })
    for (const [name, view] of Object.entries(images)) {
      setThing(name, view, fade)
      // 灯灭版的姿势图自己就是灯灭的样子，CSS 不再给它上压暗的滤镜（room.css 的 data-lamp-pose）
      if (things[name]) things[name].el.dataset.lampPose = view.dark ? 'off' : 'on'
    }
    markHer()
    syncLive()
  }
  /** 她坐进哪件家具，那件就是“她”：悬停 / 点它出状态条（.thing.her 的当前那张图开 pointer-events）。 */
  function markHer() {
    const herThing = seated ? currentAnchor()?.component ?? null : null
    for (const [name, thing] of Object.entries(things)) thing.el.classList.toggle('her', name === herThing)
  }
  /** 坐进合成图时气泡放在合成图顶上（她的头在家具图里），否则在人物头顶。 */
  function placeBubble() {
    const anchor = currentAnchor()
    const comp = seated && anchor?.composite ? scene.components.find((c) => c.name === anchor.component) : null
    if (comp) {
      const h = (natural[anchor.composite]?.height || 400) * anchor.compositeScale
      bubbleEl.style.setProperty('--bx', `${comp.x}px`)
      bubbleEl.style.setProperty('--by', `${Math.round(comp.y - h * 0.92)}px`)
    }
  }

  // ───────── 环境 ─────────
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
    if (lampOffEl) {
      const off = lamp?.off
      if (off) {
        const [ox, oy, ow, oh] = off.rect
        lampOffEl.style.setProperty('--ox', `${ox}px`)
        lampOffEl.style.setProperty('--oy', `${oy}px`)
        lampOffEl.style.setProperty('--ow', `${ow}px`)
        lampOffEl.style.setProperty('--oh', `${oh}px`)
        lampOffEl.src = componentSrc(off.image)
        lampOffEl.hidden = false
      } else lampOffEl.hidden = true
    }
    if (mug) {
      steamEl.style.setProperty('--mx', `${mug.x}px`)
      steamEl.style.setProperty('--my', `${mug.y}px`)
      steamEl.hidden = false
    } else steamEl.hidden = true
    buildScreens()
    updateMood()
  }
  /** 手机 / 笔记本的亮屏卡片放在各自点击区域的上方（scene2.json 的 hotspots）。 */
  function buildScreens() {
    const spots = scene.hotspots ?? {}
    for (const [el, name] of [[phoneScreenEl, 'phone'], [laptopScreenEl, 'laptop']]) {
      if (!el) continue
      const h = spots[name]
      if (!h) { el.hidden = true; continue }
      const [x, y, w, hh] = polygonBox(h.polygon)
      el.style.setProperty('--sx', `${Math.round(x + w / 2)}px`)
      el.style.setProperty('--sy', `${Math.round(y)}px`) // 顶边（手机卡片浮在上方）
      el.style.setProperty('--sb', `${Math.round(y + hh)}px`) // 底边（笔记本在舞台顶上，卡片放下方）
      el.hidden = false
      el.classList.remove('show')
    }
  }
  /** 灯、暗蓝层、灰度跟状态走：sleep 熄灯 + 暗蓝，offline 熄灯 + 灰度。有 life 时睡不睡看作息，窗外看天气（lifeAmbience）。 */
  function updateMood() {
    const state = view.state
    const mood = life ? lifeAmbience(life, lifeState(), lifeOptions()) : { asleep: state === 'sleep', rain: null, sky: null }
    stage.dataset.state = state === 'sleep' && !mood.asleep ? 'idle' : state
    stage.classList.toggle('sleep', mood.asleep)
    stage.classList.toggle('offline', state === 'offline')
    stage.classList.toggle('reduced', reduced)
    // 灯：作息定的（睡觉 / 离线熄灯）+ 用户点的；作息一切换用户设的就失效（lampRoutine）
    lamp = lampRoutine(lamp, mood.asleep || state === 'offline')
    preview?.setEnvironment({ asleep: life || state === 'sleep' ? mood.asleep : null, offline: state === 'offline' })
    applyLamp()
    updateWeather(mood)
    updateSound(mood)
  }
  function applyLamp() {
    const off = !lampIsOn(lamp)
    const changed = stage.dataset.lamp != null && stage.dataset.lamp !== (off ? 'off' : 'on')
    lampEl.classList.toggle('off', off)
    stage.classList.toggle('lamp-off', off) // v2：台灯熄了，书桌组件压暗一点
    stage.dataset.lamp = off ? 'off' : 'on'
    preview?.setLamp(!off)
    if (changed) {
      // 姿势图有灯灭版的地方（书桌），原地播着的片子（循环 / 被戳）是按开始时的灯挑的那一份：灯变了就收掉、回到姿势图，
      // 不然片子播完才换样子，她身上会跳一下。按灯的片自己带着亮灭的变化，不收；没登记灯灭版的场景照旧不打断（片子跟着滤镜暗下来）
      const t = playing?.transition
      if (t && playing.phase === 'playing' && t.from === t.to && t.cueMs == null && scene?.poses?.[t.from]?.off) finishClip()
      renderThings(!playing && !instant) // 姿势图换成灯亮 / 灯灭的那一张
    }
    syncLampTimer()
  }
  /** 音量：托盘关了 / 窗口不在前台 → 0；她睡着的时段减半。窗外不下雨了雨声也停。 */
  function updateSound(mood) {
    sound.setGain(soundGain({ enabled: soundEnabled, asleep: Boolean(mood?.asleep), focused }))
    if (rainSound && mood && mood.rain === false) { rainSound = false; sound.rain(false) }
  }

  // ───────── 她的生活 ─────────
  function wallNow() { return lifeSync ? lifeSync.at + (now() - lifeSync.perf) : Date.now() }
  /** lifeTarget 要的短期状态：看手机等回复算 chat；睡着时被叫醒、躺在床上看手机不算（还熄着灯，手机屏幕亮着就够了）。 */
  function lifeState() { return behavior.reading && !(behavior.wokeUp && behavior.destination === WAKE) ? 'chat' : view.state }
  function lifeOptions() { return { now: wallNow(), anchors: scene ? Object.keys(scene.anchors) : null } }
  /** 主进程推来的 life（null = 没有）。 */
  function applyLife(next) {
    life = next && typeof next === 'object' ? normalizeLife({ ...next, ok: true }) : null
    const at = life ? Date.parse(life.at) : NaN
    lifeSync = life ? { at: Number.isFinite(at) ? at : Date.now(), perf: now() } : null
    step({ type: 'tick' })
  }
  /** 早上坐够了、发呆该换地方时再走一步（作息、在做什么的变化靠每分钟的推送）。 */
  function scheduleLife() {
    clearTimeout(lifeTimer)
    lifeTimer = null
    const at = life ? lifeWakeAt(life, lifeState(), lifeOptions()) : null
    if (at != null && Number.isFinite(at)) lifeTimer = setTimeout(() => step({ type: 'tick' }), Math.max(0, at - wallNow()) + 50)
  }
  /** 窗外：rain=false 关掉雨丝；sky 'day'/'night' 用一张提亮的壳子图按窗户多边形裁出来盖上（只在要用时建）。 */
  function updateWeather(mood) {
    stage.dataset.rain = mood.rain === false ? 'off' : 'on'
    stage.classList.toggle('no-rain', mood.rain === false)
    if (mood.sky && !skyEl) buildSky()
    stage.dataset.sky = mood.sky ?? ''
  }
  function buildSky() {
    const win = scene?.ambient?.sky ?? scene?.ambient?.window // 窗玻璃（不含窗帘）；旧场景没有就用雨的范围
    if (!win) return
    skyEl = document.createElement('div')
    skyEl.id = 'sky'
    skyEl.style.setProperty('clip-path', clipPolygon(win.polygon, scene.width, scene.height))
    skyEl.style.setProperty('background-image', `url("${backdropSrc(scene)}")`)
    stage.appendChild(skyEl)
  }

  // ───────── 人物 ─────────
  function setPlace(x, y, height, facing) {
    actor.style.setProperty('--x', `${x}px`)
    actor.style.setProperty('--y', `${y}px`)
    actor.style.setProperty('--h', `${height}px`)
    actor.style.setProperty('--facing', String(facing))
    bubbleEl.style.setProperty('--bx', `${x}px`)
    bubbleEl.style.setProperty('--by', `${y - height - 14}px`)
    actor.style.setProperty('--z', String(zIndexFor({ y })))
  }
  /** v2：人物显示/隐藏（坐进合成图时隐藏；#actor 的 opacity 过渡和组件的交叉淡入淡出同时进行）。 */
  function setAway(away) {
    seated = away
    syncLive()
    actor.classList.toggle('away', away)
    markHer()
    if (away) placeBubble()
    else setPlace(place.x, place.y, place.height, place.facing)
  }
  /** 换图：fade 时两张 <img> 交替淡入淡出，否则直接换当前那张的 src（走路帧、过渡帧）。 */
  function showSprite(name, { fade = true } = {}) {
    const next = src(name)
    if (next === currentSrc) return
    currentSrc = next
    actor.dataset.sprite = name
    if (fade && !reduced && !instant && !seated) {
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
  function standingPose() {
    const anchor = currentAnchor()
    return poseFor({ state: view.state, handoff, anchor: anchor?.sprite ? anchor : { sprite: standingSprite(scene) } })
  }
  /** happy / 递文件期间她要单独画出来（原地换表情），不坐进合成图。 */
  function holding() { return handoff || view.state === 'happy' }
  /** 站定时按状态/锚点换图（走路和过渡期间不动）。 */
  function refreshPose() {
    if (!scene || walk || transition || playing || seated) return // 坐在合成图里时人物是隐藏的；播片时由片子收尾
    showSprite(standingPose())
  }
  /** 直接落在锚点上（进场、settle、走到了）。keepFacing：空地（spot）上沿用走过来时的朝向。 */
  function placeAt(name, keepFacing = place.facing) {
    const anchor = scene.anchors[name] ?? scene.anchors[HOME] ?? Object.values(scene.anchors)[0]
    if (!anchor) return
    // 锚点的姿势图是按它所在位置画的，站定后朝向只看锚点的 flip（走路时才按方向翻转）
    const resolved = name in scene.anchors ? name : HOME
    const at = standPoint(scene, resolved) ?? { x: anchor.x, y: anchor.y }
    // 合成图锚点站在支路末端，高度按那里的 depth；普通锚点照 heightPx / depth
    const height = anchor.composite ? heightAt(scene, at.y) : anchorHeight(scene, anchor)
    place = { anchor: resolved, x: at.x, y: at.y, height, facing: anchor.spot ? keepFacing : anchor.flip ? -1 : 1 }
    setPlace(place.x, place.y, place.height, place.facing)
    if (seated) placeBubble()
  }
  function cancelTransition() {
    if (transition) { clearTimeout(transition.timer); transition = null }
  }
  /** 按 fps 逐帧播放（不淡入淡出），播完调 done。 */
  function playFrames(frames, fps, done) {
    cancelTransition()
    if (!frames?.length || reduced || instant) { done(); return }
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
    actor.style.setProperty('--bob', '0')
    actor.style.setProperty('--tilt', '0')
  }
  function walkFrames() { return scene.animations.walk ?? null }
  function sitFrames() { return scene.animations.sit ?? null }
  /** 到了：站定在目标锚点；目标是坐姿就先播 sit 过渡再换成锚点的图。 */
  function arrive(target) {
    const facing = walk?.facing ?? place.facing
    stopWalk()
    placeAt(target, facing)
    const anchor = currentAnchor()
    if (anchor?.composite) { applyDestination(); return } // 坐下、淡入合成图由 nextSeatAction 安排
    const pose = standingPose()
    // 普通锚点（窗边、书架、床前）登记了“站 → 摆姿势”的片：先转成正面站姿，再播片
    const plan = anchor && !anchor.spot && pose === anchor.sprite && !holding() && clipsEnabled() ? seatClip(scene, target, blockedClips()) : null
    if (plan) { standThen(() => startClip(plan.transition, plan.to)); return }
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
    const pos = walkMotion(scene, walk.path, elapsed, { speed: WALK_SPEED, initialFacing: walk.startFacing })
    walk.facing = pos.facing
    walk.x = pos.x
    walk.y = pos.y
    setPlace(pos.x, pos.y, pos.height, pos.facing)
    // 走过的距离换帧：一帧 WALK_STEP_PX（“最近处”的像素，walkMotion 已按近大远小换算），两帧一步，每步身体起伏一次
    const steps = pos.travelled / WALK_STEP_PX
    const anim = walkFrames()
    if (anim) showSprite(anim.frames[Math.floor(steps) % anim.frames.length], { fade: false })
    const sway = reduced ? 0 : pos.pace // 减少动态效果：不起伏
    actor.style.setProperty('--bob', (Math.abs(Math.sin((Math.PI * steps) / 2)) * pos.height * 0.014 * sway).toFixed(2))
    actor.style.setProperty('--tilt', (Math.sin((Math.PI * steps) / 4) * 1.4 * sway).toFixed(2))
    if (pos.done) { arrive(walk.target); return }
    walk.raf = requestAnimationFrame(frame)
  }
  function beginWalk(target) {
    // 站在空地上时 spot 可能已经挪到下一个点了：从她真正站的地方出发
    const from = walk ? { x: walk.x, y: walk.y } : place.anchor === SPOT ? { x: place.x, y: place.y } : place.anchor
    const initialFacing = walk ? walk.facing : place.facing
    let path
    try { path = planPath(scene, from, target, random) } catch (err) { console.warn(`[room] ${err?.message || err}`); placeAt(target); refreshPose(); return }
    stopWalk()
    if (path.length <= 0 || instant) { arrive(target); return } // settle()：直接落位
    const end = path.points[path.points.length - 1]
    walk = { path, target, goal: { x: end.x, y: end.y }, startedAt: now(), startFacing: initialFacing, facing: initialFacing, x: path.points[0].x, y: path.points[0].y, raf: null }
    actor.classList.add('walking')
    frame()
  }
  /** 目的地变了就动身：已经在走就从当前位置改道（不打断），坐着就先起身（倒放 sit）。 */
  /** 目的地是空地（spot）、又是新的一次（spotId 变了）：挑个地板上的点，把 spot 挪过去。 */
  function assignSpot() {
    if (behavior.destination !== SPOT || !scene?.anchors?.[SPOT] || behavior.spotId === spotFor) return
    spotFor = behavior.spotId
    const here = walk ? { x: walk.x, y: walk.y } : { x: place.x, y: place.y }
    const p = randomSpot(scene, random, here)
    if (p) scene = withSpot(scene, p)
  }
  function applyDestination() {
    if (!scene || previewing) return
    assignSpot()
    const target = behavior.destination in scene.anchors ? behavior.destination : HOME
    if (walk) {
      // 换了目的地，或者正往空地走时又挑了下一块空地（spot 挪了）：从当前位置改道
      const goal = standPoint(scene, target)
      if (walk.target !== target || (goal && Math.hypot(goal.x - walk.goal.x, goal.y - walk.goal.y) > 1)) beginWalk(target)
      return
    }
    if (transition || playing) return // 过渡/过渡片播完会再调一次
    advanceComposite(target)
  }
  /** 从普通坐姿锚点起身（倒放 sit）再走；站着就直接走。 */
  function leaveAndWalk(target) {
    const anchor = currentAnchor()
    // 普通锚点上摆着姿势（坐着看书、背对看窗外……）、登记了“起身”的片：播片站起来，再走
    if (anchor && !anchor.composite && !anchor.spot && actor.dataset.sprite === anchor.sprite && clipsEnabled()) {
      const plan = unseatClip(scene, place.anchor, blockedClips())
      if (plan) { startClip(plan.transition, plan.to ?? place.anchor, { stand: !plan.to }); return }
    }
    const sit = sitFrames()
    if (!reduced && !instant && anchor && !anchor.composite && isSeated(anchor.sprite) && sit && actor.dataset.sprite === anchor.sprite) {
      playFrames([...sit.frames].reverse(), sit.fps, applyDestination) // 起身后按那时的目的地走
    } else beginWalk(target)
  }
  /** 等 ms 毫秒再接着安排（交叉淡入淡出期间算过渡，不接新动作）；instant 时立刻。 */
  function after(ms, done) {
    cancelTransition()
    if (instant || reduced) { done(); return }
    transition = { timer: setTimeout(() => { transition = null; done() }, ms) }
  }
  /** v2：按 nextSeatAction 一步步来，每步做完再调 applyDestination。 */
  function advanceComposite(target) {
    let action = nextSeatAction(scene, { anchor: place.anchor, seated }, target, { hold: holding(), clips: clipsEnabled(), skip: blockedClips() })
    // 从一块空地去下一块空地：锚点名一样（都是 spot），但坐标换了，要走过去
    const spot = scene.anchors[SPOT]
    if (target === SPOT && place.anchor === SPOT && !seated && spot && Math.hypot(spot.x - place.x, spot.y - place.y) > 1) action = 'walk'
    const fade = !instant && !reduced
    const posture = clipsEnabled() && !holding()
    // 没有直达片、但能经过床沿（HOME）接上两段片：先播去床沿那段，播完 applyDestination 再接下一段（首尾帧片子都以床沿为中心）
    if (action !== 'clip' && posture && seated && place.anchor !== target && place.anchor !== HOME && target !== HOME) {
      const toHome = transitionFor(scene, place.anchor, HOME, blockedClips())
      if (toHome && transitionFor(scene, HOME, target, blockedClips())) { cancelLoop(); startClip(toHome, HOME); return }
    }
    if (action === 'clip') {
      startClip(transitionFor(scene, place.anchor, target, blockedClips()), target)
    } else if (action === 'unseat' && posture && unseatClip(scene, place.anchor, blockedClips())) {
      // 登记了起身的片（或者先换姿势再起身的第一段）
      const plan = unseatClip(scene, place.anchor, blockedClips())
      startClip(plan.transition, plan.to ?? place.anchor, { stand: !plan.to })
    } else if (action === 'seat' && posture && seatClip(scene, target, blockedClips())) {
      // 登记了坐下的片：先转成正面站姿（走路帧是侧身的，片子首帧是正面站着），再播
      if (place.anchor !== target) placeAt(target)
      const plan = seatClip(scene, target, blockedClips())
      standThen(() => startClip(plan.transition, plan.to))
    } else if (action === 'unseat') {
      // 合成图淡出换回空家具，同时在站位淡入站姿（或 happy/done）
      showSprite(standingPose(), { fade: false })
      setAway(false)
      renderThings(fade)
      after(FADE_MS, applyDestination)
    } else if (action === 'walk') {
      leaveAndWalk(target)
    } else if (action === 'seat') {
      if (place.anchor !== target) placeAt(target)
      const sit = sitFrames()
      const seat = () => { setAway(true); renderThings(fade); after(FADE_MS, applyDestination) }
      if (sit && actor.dataset.sprite !== sit.frames[sit.frames.length - 1]) playFrames(sit.frames, sit.fps, seat)
      else seat()
    } else if (action === 'swap') {
      placeAt(target)
      renderThings(fade)
      placeBubble()
      after(FADE_MS, applyDestination)
    } else {
      if (place.anchor !== target) placeAt(target)
      refreshPose()
      scheduleLoop()
      syncLive()
      checkErrand()
      return
    }
    cancelLoop()
  }
  /** 截图/演示用：立刻走完当前这段路。 */
  function settle() {
    cancelTransition()
    instant = true
    try {
      if (playing) finishClip() // 正在播的过渡片一步到位（直接是目标的静态画面）
      if (walk) arrive(walk.target)
      else applyDestination()
    } finally { instant = false }
  }

  // ───────── 代码动的她（scene2.json 的 rigs，2026-11-14） ─────────
  /*
   * 登记了骨骼的锚点：她坐定（合成图显示着、没在走 / 过渡 / 播片）时，在那件姿势图组件里叠一块 canvas，由 puppet.mjs 一直画着：
   * 呼吸、东张西望、头发慢半拍、眨眼……画面就是姿势图本身（canvas 里先画挖掉她的姿势图，再画变形的她），所以切进切出看不出接缝。
   * 要播片（走开、按灯、动作片）时：片子还在加载那一会儿先把她缓回静止姿势（REST_MS），片子淡入时再撤掉 canvas——片子首帧就是静止的姿势图。
   * 灯灭的色调在这里按帧渐变（原来书桌那块是 SVG 滤镜，一下子变）。WebGL 用不了、骨骼载不进来：照旧用姿势图 + 循环片。
   */
  const LIVE_MARGIN = 48
  const REST_MS = 220
  const LAMP_TINT = [0.5, 0, 0, 0, 0, 0, 0.58, 0, 0, 0, 0, 0, 0.82, 0, 0, 0, 0, 0, 1, 0] // 和 index.html 的 #lamp-off-tint 一样
  const rigs = {} // 锚点 → { rig, images } | false（载不进来）
  let live = null // { anchor, thing, canvas, puppet, motion, raf, last, resting, restFrom, tintK }
  /** 载各处的骨骼；载不进来隔 2、4 秒再试，三次都不行就这一处照旧用片子。 */
  function loadRigs() {
    for (const [anchor, name] of Object.entries(scene?.rigs ?? {})) {
      if (anchor in rigs) continue
      rigs[anchor] = null
      const attempt = (n) => loadRig('../assets/room2/', name).then((r) => { rigs[anchor] = r; syncLive() }).catch((err) => {
        if (n < 2) { setTimeout(() => attempt(n + 1), 2000 * (n + 1)); return }
        rigs[anchor] = false
        console.warn(`[room] 骨骼 ${name} 载不进来：${err?.message || err}`)
      })
      attempt(0)
    }
  }
  /** 这一处现在该不该由代码画她。片子加载中（还没盖上来）也算：那会儿她在缓回静止。 */
  function liveWanted() {
    if (previewing || !scene || reduced || !seated || walk || transition || hideHer) return false
    if (playing && !(playing.phase === 'loading' && playing.transition.from === place.anchor)) return false
    return Boolean(rigs[place.anchor]) && Boolean(things[`pose-${place.anchor}`])
  }
  function rigFor(anchor) { return rigs[anchor] || null }
  function startLive() {
    const r = rigFor(place.anchor)
    const thing = things[`pose-${place.anchor}`]
    if (!r || !thing) return
    const canvas = document.createElement('canvas')
    canvas.className = 'live'
    let puppet
    try { puppet = createPuppet(canvas, r.rig, r.images, { margin: LIVE_MARGIN }) } catch (err) {
      rigs[place.anchor] = false
      console.warn(`[room] 代码动画起不来（${err?.message || err}），照旧用片子`)
      return
    }
    const [x, y, w, h] = r.rig.rect
    // .thing 的原点是姿势图底边中点
    canvas.style.left = `${-w / 2 - LIVE_MARGIN}px`
    canvas.style.top = `${-h - LIVE_MARGIN}px`
    canvas.style.width = `${w + LIVE_MARGIN * 2}px`
    canvas.style.height = `${h + LIVE_MARGIN * 2}px`
    void x; void y
    thing.el.appendChild(canvas)
    live = { anchor: place.anchor, thing, canvas, puppet, motion: createMotion(r.rig.motion ?? {}), raf: 0, last: now(), resting: false, restFrom: 0, tintK: liveTintTarget(place.anchor), offK: liveOffTarget(r.rig) }
    puppet.draw({ tint: liveTint(live.tintK), offK: live.offK })
    thing.el.classList.add('live')
    const tick = () => {
      if (!live) return
      const t = now()
      const dt = Math.min(0.05, (t - live.last) / 1000)
      live.last = t
      let frame = live.motion.step(dt)
      if (live.resting) frame = restFrame(frame, Math.max(0, 1 - (t - live.restFrom) / REST_MS))
      const goal = liveTintTarget(live.anchor)
      live.tintK += Math.sign(goal - live.tintK) * Math.min(Math.abs(goal - live.tintK), dt / 0.3)
      frame.tint = liveTint(live.tintK)
      // 有灯灭版姿势图的（书桌）：开关灯时桌面椅子 0.3 秒渐变过去，不再一下子换图
      const offGoal = liveOffTarget(rigFor(live.anchor)?.rig)
      live.offK += Math.sign(offGoal - live.offK) * Math.min(Math.abs(offGoal - live.offK), dt / 0.3)
      frame.offK = live.offK
      live.puppet.draw(frame)
      live.raf = requestAnimationFrame(tick)
    }
    live.raf = requestAnimationFrame(tick)
  }
  function stopLive() {
    if (!live) return
    cancelAnimationFrame(live.raf)
    live.thing.el.classList.remove('live')
    live.canvas.remove()
    live = null
  }
  /** 灯灭时压暗她的那几处（和 CSS 的 --lamp-off-her 一致：只有书桌前、而且姿势图没有自带灯灭版的时候）。 */
  function liveTintTarget(anchor) {
    if (!lampOff()) return 0
    const lampAnchor = scene?.lamp?.anchor ?? 'desk'
    return anchor === lampAnchor && !scene?.poses?.[anchor]?.off ? 1 : 0
  }
  function liveOffTarget(rig) { return rig?.off && lampOff() ? 1 : 0 }
  function liveTint(k) { return k ? mixTint(NO_TINT, LAMP_TINT, k) : NO_TINT }
  /** 按现在的情形开 / 关代码画的她；要播片了先缓回静止。 */
  function syncLive() {
    const want = liveWanted()
    if (live && (!want || live.anchor !== place.anchor)) stopLive()
    else if (live && want && playing && !live.resting) { live.resting = true; live.restFrom = now() }
    else if (live && want && !playing && live.resting) live.resting = false
    if (!live && want && !playing) startLive()
  }
  /** 被戳：骨骼登记了 poke 动作就用它（不播片）。 */
  function livePoke() {
    if (!live || live.resting) return false
    return live.motion.play('poke')
  }

  // ───────── 过渡片（v2） ─────────
  /** 熄灯时（sleep/offline/作息睡觉）书桌组件被 CSS 压暗，片子是亮着灯画的。 */
  function lampOff() { return stage.classList.contains('lamp-off') }
  /** 能不能播过渡片：有 <video>、不是减少动态效果、不是 settle()/进场的一步到位。熄灯时哪些片不能播见 blockedClips。 */
  function clipsEnabled() { return !previewing && Boolean(clipEl) && scene?.version === 2 && !reduced && !instant }
  /** 书桌组件在舞台上的框 [x, y, 宽, 高]（熄灯时被压暗的那一块）。 */
  function deskRect() {
    const c = scene?.components?.find((o) => o.name === 'desk')
    const n = c ? natural[things[c.name]?.image ?? c.image] ?? natural[c.image] : null
    if (!c || !n?.width) return null
    const w = n.width * c.scale, h = n.height * c.scale
    return [c.x - w / 2, c.y - h, w, h]
  }
  /**
   * 这次不能用的片：加载/播放失败过的；熄灯时还有整间房的片、和书桌重叠的局部片（片子里书桌是亮的，底下被压暗了，接缝对不上）。
   * 只盖床那一块的局部片（坐床沿 → 睡觉）熄灯也照播，上面还盖着暗蓝层。
   */
  function blockedClips() {
    if (!lampOff()) return failedClips
    const desk = deskRect()
    const out = new Set(failedClips)
    // 带透明通道的片子只有她，书桌是底下实时画的（压暗照样生效），熄灯也能播
    for (const t of sceneClipEntries(scene)) if (!t.alpha && (!t.rect || !desk || rectsOverlap(t.rect, desk))) out.add(t.clip)
    return out
  }
  /** 能不能在当前锚点播原地的片（循环 / 小动作 / 反应）：坐在姿势图里、目的地就是这里、没在走 / 过渡 / 播片。 */
  function idleHere() {
    if (!scene || !seated || walk || transition || playing || !clipsEnabled()) return false
    const target = behavior.destination in scene.anchors ? behavior.destination : HOME
    return target === place.anchor
  }
  /**
   * 这一处闲着时该播哪段：登记了小动作（actions）就在里面随机轮换、不连播同一段；没有就播原地循环（loops）。
   * 这次不能播的片（熄灯盖着书桌、失败过）跳过；都没有 → null。pick 为 false 时只看有没有（排时间用），不挑、不记。
   */
  function loopHere({ pick = true } = {}) {
    if (!idleHere()) return null
    const blocked = blockedClips()
    const acts = (scene.actions?.[place.anchor] ?? []).filter((a) => !blocked.has(a.clip))
    if (acts.length) {
      if (!pick) return acts[0]
      const a = pickAction(acts, lastAction[place.anchor] ?? null, random)
      lastAction[place.anchor] = a.name
      return a
    }
    if (rigFor(place.anchor)) return null // 代码在动她，不用循环片
    const l = scene.loops?.[place.anchor]
    return l && !blocked.has(l.clip) ? l : null
  }
  /** 按名字播这一处的某段小动作（叫醒后的 bed-stretch）；没登记 / 现在不能播 → false。 */
  function playActionNamed(name) {
    const a = (scene?.actions?.[place.anchor] ?? []).find((x) => x.name === name)
    if (!a || !idleHere() || blockedClips().has(a.clip)) return false
    lastAction[place.anchor] = a.name
    return startClip({ from: place.anchor, to: place.anchor, clip: a.clip, off: a.off, ms: a.ms, rect: a.rect, holdFrom: true, loop: true, alpha: a.alpha === true }, place.anchor)
  }
  /** 定格在姿势图上以后排下一次原地循环（同一个锚点已经排着就不重排，免得频繁的 applyDestination 一直往后推）。 */
  function scheduleLoop() {
    if (!loopHere({ pick: false })) { cancelLoop(); return }
    if (loopTimer?.anchor === place.anchor) return
    cancelLoop()
    const [g0, g1] = place.anchor === WAKE ? WAKE_LOOP_GAP_MS : LOOP_GAP_MS // 拿着手机时一直在看、打字
    const gap = g0 + random() * (g1 - g0)
    const anchor = place.anchor
    loopTimer = { anchor, timer: setTimeout(() => { loopTimer = null; playLoop() }, gap) }
  }
  function cancelLoop() { if (loopTimer) { clearTimeout(loopTimer.timer); loopTimer = null } }
  /** 播一遍当前锚点的原地循环片；播完 applyDestination 会再排下一次。 */
  function playLoop() {
    const l = loopHere()
    if (!l) return false
    return startClip({ from: place.anchor, to: place.anchor, clip: l.clip, off: l.off, ms: l.ms, rect: l.rect, holdFrom: true, loop: true, alpha: l.alpha === true }, place.anchor)
  }
  /** 先换成正面站姿（淡入，0.4 秒）再做 next；已经是站姿就直接做。中途目的地变了就交回 applyDestination。 */
  function standThen(next) {
    const stand = standingSprite(scene)
    if (actor.dataset.sprite === stand || reduced || instant) { next(); return }
    const at = place.anchor
    showSprite(stand)
    after(FADE_MS, () => { if (place.anchor === at && !walk && !playing) next(); else applyDestination() })
  }
  /** 舞台上的 clip-cut：家具、人物的淡入淡出全部关掉（片子盖着的时候底下要一步换好）。 */
  function cut(on) { stage.classList.toggle('clip-cut', on) }
  /** 片子盖着时把底下换成 target 的静态画面：站到 target、坐进合成图（或站着显示锚点的图），家具不淡入淡出。 */
  function switchUnderClip() {
    if (!playing || playing.switched) return
    playing.switched = true
    hideHer = false
    releasePose()
    actor.classList.remove('hidden')
    const target = playing.target
    placeAt(target)
    const anchor = scene.anchors[target]
    if (playing.stand) { setAway(false); showSprite(standingSprite(scene), { fade: false }) } // 起身的片：站在站位上，家具空了
    else if (anchor?.composite) setAway(true)
    else { setAway(false); showSprite(standingPose(), { fade: false }) }
    renderThings(false)
  }
  /** 底下刚换的图解码完再淡出视频（最多等 300ms），不然淡出时可能露出半张空图。 */
  function whenDecoded(done) {
    const imgs = [...Object.values(things).map((t) => t.layers[t.active]), poses[activePose]]
    const jobs = imgs.map((img) => (typeof img?.decode === 'function' ? img.decode().catch(() => {}) : null)).filter(Boolean)
    if (!jobs.length) { done(); return }
    let called = false
    const once = () => { if (!called) { called = true; done() } }
    Promise.all(jobs).then(once)
    setTimeout(once, 300)
  }
  function clearClipTimer() {
    if (!playing) return
    if (playing.timer != null) { clearTimeout(playing.timer); playing.timer = null }
    for (const t of playing.extraTimers ?? []) clearTimeout(t)
    playing.extraTimers = []
  }
  /**
   * 播一段过渡片：底下保持 from 的画面 → 等 canplay（最多 CLIP_LOAD_TIMEOUT_MS）→ 视频淡入并播放 → ended 时底下换成 target → 视频淡出 → 按最新目的地继续。
   * 返回是否开始了（没 <video>、片子失败过就 false，调用方走原流程）。
   */
  function startClip(t, target, { stand = false } = {}) {
    if (previewing || !t || !clipEl) return false
    // 灯灭着、这段登记了灯灭版（off）就播灯灭版：片子里她身边的桌面、椅子已经是灯灭的样子，不上滤镜（ownLight）。灯灭版坏过就退回灯亮版 + 滤镜
    const dark = lampOff() && t.off && !failedClips.has(t.off)
    const file = dark ? t.off : t.clip
    const ownLight = Boolean(dark) || t.ownLight === true
    if (failedClips.has(file)) return false
    cancelTransition()
    cut(true)
    renderThings(false) // 所有家具显示 from 的画面（本来就是；保险起见不淡入淡出地对齐一次）
    playing = { transition: t, file, ownLight, target, stand, phase: 'loading', switched: false, timer: null, extraTimers: [], onDone: t.onDone ?? null }
    syncLive() // 代码画的她先缓回静止姿势，片子淡入时再撤
    stage.dataset.clip = file
    stage.dataset.clipKind = t.reaction ? 'reaction' : t.loop ? 'loop' : 'transition'
    // 坐在书桌前原地播的片（循环、被戳、按灯）带着她身边那圈亮桌面：灯灭时跟姿势图一样压暗（CSS 的 --lamp-off-her）；走动的片子只有她，不压
    const lampAnchor = scene.lamp?.anchor ?? 'desk'
    // 走到书桌 / 离开书桌的过渡片：片尾 / 片头渐变成那张带着亮桌面的姿势图，灯灭时得跟着渐渐压暗（'ramp'，色调按播放进度算，见 tintClip）
    const touchesDesk = t.alpha === true && t.from !== t.to && !t.reaction && !t.loop && (t.from === lampAnchor || t.to === lampAnchor)
    stage.dataset.clipDesk = ownLight ? '0' : t.from === t.to && t.from === lampAnchor ? '1' : touchesDesk ? 'ramp' : '0'
    playing.tint = touchesDesk && !ownLight ? { from: t.from, to: t.to, anchor: lampAnchor } : null
    tintClip(0)
    stage.classList.toggle('clip-alpha', t.alpha === true)
    // 局部片子（rect）只盖她动的那一块；整间房的片铺满舞台
    const [rx, ry, rw, rh] = t.rect ?? [0, 0, scene.width, scene.height]
    clipEl.style?.setProperty?.('--cx', `${(rx / scene.width) * 100}%`)
    clipEl.style?.setProperty?.('--cy', `${(ry / scene.height) * 100}%`)
    clipEl.style?.setProperty?.('--cw', `${(rw / scene.width) * 100}%`)
    clipEl.style?.setProperty?.('--ch', `${(rh / scene.height) * 100}%`)
    clipEl.classList.remove('show')
    clipEl.muted = true
    clipEl.src = clipSrc(file)
    clipEl.load?.()
    playing.timer = setTimeout(() => clipFailed('2 秒内没 canplay'), CLIP_LOAD_TIMEOUT_MS)
    return true
  }
  function onClipCanPlay() {
    if (!playing || playing.phase !== 'loading') return
    clearClipTimer()
    playing.phase = 'playing'
    const current = playing
    syncLive()
    clipEl.classList.add('fade', 'show') // 150ms 淡入（首帧和底下一致，看不出来）
    let started
    try { started = clipEl.play() } catch (err) { started = Promise.reject(err) }
    Promise.resolve(started).catch((err) => { if (playing === current) clipFailed(`play() 失败：${err?.message || err}`) })
    // holdFrom: false：淡入完底下就换成 target（片子中途出问题直接露出 target）
    if (!current.transition.holdFrom) setTimeout(() => { if (playing === current && !current.switched) switchUnderClip() }, CLIP_FADE_MS)
    // 带透明通道的片子：淡入完（首帧和底下的姿势图一模一样，叠着看不出来）就把底下的她藏起来，不然她动起来会看到底下还留着一个静止的她
    if (current.transition.alpha) setTimeout(() => { if (playing === current && !current.switched) hideUnder() }, CLIP_FADE_MS)
    // 片长 + 余量还没 ended 就当播完（卡住的片不能把她困住）
    current.timer = setTimeout(() => { if (playing === current) finishClip() }, current.transition.ms + CLIP_STALL_MS)
    // 片子里的「时刻」：按灯的那一帧（lamp.toggleMs）切灯；按墙上时间算，不靠 timeupdate
    if (Number.isFinite(current.transition.cueMs) && typeof current.transition.onCue === 'function') {
      current.extraTimers.push(setTimeout(() => { if (playing === current) current.transition.onCue() }, current.transition.cueMs / (current.transition.reaction?.speed ?? 1)))
    }
    if (current.transition.reaction) runReaction(current)
    // 灯灭时的色调跟着播放进度走（按墙上时间算，和按灯那一刻一样不靠 timeupdate）
    if (current.tint && tintClipEl) {
      const startedAt = now()
      const tick = () => {
        if (playing !== current || current.phase !== 'playing') return
        tintClip(now() - startedAt)
        requestAnimationFrame(tick)
      }
      tick()
    }
  }
  /** 把过渡片的色调设成播到 elapsedMs 时该有的样子（只有 playing.tint 的片子用；CSS 只在 lamp-off 时套这个滤镜）。 */
  function tintClip(elapsedMs) {
    if (!tintClipEl || !playing?.tint) return
    const k = clipTintAt(elapsedMs, playing.transition.ms, playing.tint)
    if (k === playing.tintK) return
    playing.tintK = k
    tintClipEl.setAttribute('values', lampTintValues(k))
  }
  /**
   * 反应片是导入时烘好的「姿势 → 高点 → 倒回姿势」一整段（tools/clips/room.mjs kf-import --as reaction）。播法（lib/interact.mjs 的 reactionPlan）：
   * 按 speed 正放到 end 毫秒处停 holdMs，再接着往下放到片尾、靠 ended 收尾；只播一半时停完先跳到镜像位置（片长 − end，那一帧和停住的这帧一样）。
   * 不一格格把 currentTime 往回拨：VP9 只有开头一个关键帧，每次往回 seek 都要从头重解，机器一慢画面就定住、最后啪一下跳回首帧（2026-11-10 录屏见到）。
   * 卡住的兜底还是 ms + CLIP_STALL_MS。
   */
  function runReaction(current) {
    const { speed, end, holdMs, half } = current.transition.reaction
    try { clipEl.playbackRate = speed } catch { /* 替身没有也行 */ }
    const seek = (ms) => { try { clipEl.currentTime = Math.max(0, ms) / 1000 } catch { /* 无所谓 */ } }
    current.extraTimers.push(setTimeout(() => {
      if (playing !== current) return
      try { clipEl.pause?.() } catch { /* 无所谓 */ }
      // 定时器和视频时钟差不多同步时就不 seek（seek 要从关键帧重解）；差得多（替身、掉帧）才对齐到高点
      if (!(Math.abs(Number(clipEl.currentTime) * 1000 - end) < 40)) seek(end)
      current.extraTimers.push(setTimeout(() => {
        if (playing !== current) return
        if (half) seek(Math.max(end, (current.transition.clipMs ?? end * 2) - end))
        let resumed
        try { resumed = clipEl.play() } catch (err) { resumed = Promise.reject(err) }
        Promise.resolve(resumed).catch(() => { if (playing === current) finishClip() })
      }, holdMs))
    }, end / speed))
  }
  /** 带透明通道的片子播着时：底下的姿势图换成空的、人物藏起来（她只在片子里）。播完 switchUnderClip 再画到目标位置。 */
  function hideUnder() {
    hideHer = true
    actor.classList.add('hidden')
    keepPoseOutside(playing?.transition?.rect ?? null)
    renderThings(false)
  }
  /** 片子的框盖不住整张姿势图：姿势图留着，只把片子盖着的那块挖掉（lib/scene.mjs 的 poseHole）；盖得住就照旧整张藏。 */
  function keepPoseOutside(clipRect) {
    const hole = poseHole(scene?.poses?.[place.anchor]?.rect ?? null, clipRect)
    const thing = hole ? things[`pose-${place.anchor}`] : null
    if (!thing) return
    keptPose = thing
    const { x1, y1, x2, y2, w, h } = hole
    const path = `polygon(evenodd, 0 0, ${w}px 0, ${w}px ${h}px, 0 ${h}px, 0 0, ${x1}px ${y1}px, ${x1}px ${y2}px, ${x2}px ${y2}px, ${x2}px ${y1}px, ${x1}px ${y1}px)`
    for (const layer of thing.layers) layer.style?.setProperty?.('clip-path', path)
  }
  function releasePose() {
    if (!keptPose) return
    for (const layer of keptPose.layers) layer.style?.removeProperty?.('clip-path')
    keptPose = null
  }
  function onClipEnded() { if (playing && playing.phase === 'playing') finishClip() }
  function onClipError() {
    if (!playing) return
    if (playing.phase === 'loading') clipFailed('视频加载失败')
    else if (playing.phase === 'playing') { failedClips.add(playing.file); finishClip() } // 播到一半坏了：直接到目标画面
  }
  /** 加载失败：记下这段片、收起视频，走原流程（起身 → 走路 → 坐下）。 */
  function clipFailed(reason) {
    if (!playing) return
    console.warn(`[room] 过渡片 ${playing.file} 用不了（${reason}），改走原流程`)
    failedClips.add(playing.file)
    clearClipTimer()
    const failedDone = playing.onDone
    playing = null
    delete stage.dataset.clip
    delete stage.dataset.clipKind
    delete stage.dataset.clipDesk
    stage.classList.remove('clip-alpha')
    if (typeof failedDone === 'function') failedDone()
    if (hideHer) { hideHer = false; releasePose(); actor.classList.remove('hidden'); renderThings(false) }
    clipEl.classList.remove('fade', 'show')
    try { clipEl.pause?.() } catch { /* 无所谓 */ }
    cut(false)
    if (!resumeLampPress()) applyDestination()
    syncLive()
  }
  /** 播完（或 settle()）：底下换成 target，视频淡出，再按最新目的地继续。instant 时一步到位。 */
  function finishClip() {
    if (!playing || playing.phase === 'ending') return
    clearClipTimer()
    const current = playing
    current.phase = 'ending'
    tintClip(current.transition.ms) // 片尾该有的色调（到书桌：压满，和底下换上的姿势图一样）
    switchUnderClip()
    const done = () => {
      if (playing !== current) return
      playing = null
      delete stage.dataset.clip
      delete stage.dataset.clipKind
      delete stage.dataset.clipDesk
      stage.classList.remove('clip-alpha')
      try { clipEl.pause?.(); clipEl.playbackRate = 1 } catch { /* 无所谓 */ }
      cut(false)
      if (typeof current.onDone === 'function') current.onDone()
      if (!resumeLampPress()) applyDestination()
      syncLive()
    }
    if (instant) { clipEl.classList.remove('fade', 'show'); done(); return }
    whenDecoded(() => {
      if (playing !== current) return
      clipEl.classList.add('fade')
      clipEl.classList.remove('show') // 尾帧和底下一致，150ms 淡出
      current.timer = setTimeout(done, CLIP_FADE_MS)
    })
  }
  /** 调试：把她直接放到 from 的静态画面，再播 from → to 的片；播完留在 to（idle 时按“出去逛”待 10 分钟）。 */
  function demoClip(from, to) {
    if (!scene?.anchors?.[from] || !scene.anchors[to]) { console.warn(`[room] 没有这个锚点：${from} / ${to}`); return false }
    const t = transitionFor(scene, from, to)
    if (!t) { console.warn(`[room] 没登记 ${from} → ${to} 的过渡片（scene2.json 的 transitions）`); return false }
    if (!clipEl) { console.warn('[room] 页面上没有 #clip'); return false }
    if (lampOff() && !t.off) { console.warn('[room] 熄灯时这段没有灯灭版（书桌被压暗，首尾帧对不上）；先 roomDemo.life(null) / roomDemo.state(\'idle\') 开灯'); return false }
    if (playing || walk || transition) settle()
    instant = true
    try {
      stopWalk()
      placeAt(from)
      const anchor = scene.anchors[from]
      setAway(Boolean(anchor.composite))
      if (!anchor.composite) showSprite(standingPose(), { fade: false })
      renderThings(false)
    } finally { instant = false }
    failedClips.delete(t.clip) // 手动试的时候再给一次机会
    if (t.off) failedClips.delete(t.off)
    const started = startClip(t, to)
    step({ type: 'roam', target: to, stayMs: 600_000 }) // 播片期间 applyDestination 不动；播完留在 to
    return started
  }
  if (clipEl) {
    clipEl.addEventListener('canplay', onClipCanPlay)
    clipEl.addEventListener('ended', onClipEnded)
    clipEl.addEventListener('error', onClipError)
  }

  // ───────── 行为 ─────────
  function step(event) {
    // 桥插件的 sleep 只是“不在醒来窗口里”：作息说她醒着在发呆时按 idle 走（behaviorState），她才会出门逛
    const effective = behaviorState(view.state, life, lifeOptions())
    if (behavior.state !== effective) behavior = behaviorStep(behavior, { type: 'state', state: effective }, now(), random)
    if (event?.type === 'state') event = { ...event, state: effective }
    behavior = behaviorStep(behavior, event, now(), random)
    behavior = destinationWithLife(behavior, life, lifeOptions()) // 没有 life 时原样
    behavior = wakeDestination(behavior, life, { at: now(), ...lifeOptions() }) // 睡着时来消息：床上拿手机看
    // 差事（被叫醒坐一会、起床按灯）压过作息：目的地按差事这一步
    if (forcedGo && scene?.anchors?.[forcedGo] && behavior.destination !== forcedGo) behavior = { ...behavior, destination: forcedGo }
    const chore = errandStep(errand)
    if (chore && scene?.anchors?.[chore.target] && behavior.destination !== chore.target) behavior = { ...behavior, destination: chore.target }
    clearTimeout(wakeTimer)
    const at = nextWakeAt(behavior, now())
    if (at != null) wakeTimer = setTimeout(() => step({ type: 'tick' }), Math.max(0, at - now()))
    scheduleLife()
    updateMood()
    applyDestination()
  }
  /** 调试：直接让她去某个锚点并留在那儿（托盘「调试 → 房间：去窗边 / 去看书……」、roomDemo.go）；null 或场景里没有的名字 = 交还给作息。 */
  function forceGo(target) {
    forcedGo = typeof target === 'string' && scene?.anchors?.[target] ? target : null
    step({ type: 'tick' })
    return forcedGo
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
    cancelErrand() // 来消息了：先顾消息，差事作罢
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
    handoffTimer = setTimeout(() => { handoff = false; applyDestination(); refreshPose() }, HANDOFF_MS)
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

  // ───────── 养成状态条 ─────────
  const GROWTH_LINGER_MS = 1200 // 指针离开她以后再留这么久
  const GROWTH_CLICK_MS = 8000 // 点她：显示这么久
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
  /** 显不显示：有数据，并且指针在她身上、或者还没到 growthShowUntil。 */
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
  // 状态条本身：指针停在上面不收起；点它收起。她身上的悬停 / 左键 / 右键在下面「鼠标互动」里
  function onPointerOver(event) { if (onBar(event?.target)) { growthHover = true; updateGrowthBar() } }
  function onPointerOut(event) {
    if (!onBar(event?.target) || onBar(event?.relatedTarget)) return
    growthHover = false
    showGrowthFor(GROWTH_LINGER_MS)
  }
  function onStageClick(event) {
    if (onBar(event?.target)) { growthHover = false; growthShowUntil = 0; updateGrowthBar(); return } // 点状态条收起
    const p = stagePoint(event)
    if (p) clickAt(p.x, p.y)
  }
  stage.addEventListener?.('pointerover', onPointerOver)
  stage.addEventListener?.('pointerout', onPointerOut)
  stage.addEventListener?.('click', onStageClick)

  // ───────── 鼠标互动（lib/interact.mjs） ─────────
  /** 事件的坐标 → 舞台坐标（舞台用 transform: scale 缩放，按它在页面上的框换算）；拿不到框（替身）→ null。 */
  function stagePoint(event) {
    if (previewing || !scene || typeof stage.getBoundingClientRect !== 'function') return null
    const box = stage.getBoundingClientRect()
    if (!box?.width || !box?.height || !Number.isFinite(event?.clientX)) return null
    return { x: ((event.clientX - box.left) / box.width) * scene.width, y: ((event.clientY - box.top) / box.height) * scene.height }
  }
  /** 一张姿势图的透明通道（canvas 取像素，按需建、建一次）；取不到（没有 canvas、跨域被拒）→ false，命中退回矩形。 */
  function maskFor(image) {
    if (image in masks) return masks[image]
    masks[image] = false
    try {
      const thing = Object.values(things).find((t) => t.image === image) ?? null // 这张图正显示在哪件组件里（src 是绝对地址，按组件记的图名找）
      const img = thing ? thing.layers[thing.active] : null
      const width = img?.naturalWidth || 0, height = img?.naturalHeight || 0
      const canvas = document.createElement('canvas')
      if (!img || !width || !height || typeof canvas.getContext !== 'function') return false
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(img, 0, 0)
      masks[image] = alphaMask(width, height, ctx.getImageData(0, 0, width, height).data)
    } catch (err) {
      console.warn(`[room] 取不到 ${image} 的像素（${err?.message || err}），点她按矩形判断`)
    }
    return masks[image]
  }
  /** 她现在铺在舞台上的框 [x, y, 宽, 高] 和那张图的名字；走路 / 过渡片播放中 → null（点她不理会）。 */
  function herBox() {
    if (!scene || walk) return null
    if (playing && stage.dataset.clipKind === 'transition') return null
    const anchor = currentAnchor()
    if (seated && anchor?.pose) return { rect: scene.poses[place.anchor].rect, image: anchor.composite }
    if (seated && anchor?.composite) {
      const comp = scene.components.find((c) => c.name === anchor.component)
      const n = comp ? natural[anchor.composite] : null
      if (!comp || !n?.width) return null
      const w = n.width * anchor.compositeScale, h = (n.height || 400) * anchor.compositeScale
      return { rect: [comp.x - w / 2, comp.y - h, w, h], image: null }
    }
    if (!seated && !actor.classList.contains('hidden')) return { rect: [place.x - place.height * 0.3, place.y - place.height, place.height * 0.6, place.height], image: null }
    return null
  }
  /** 点 (x, y) 在不在她身上：按姿势图的不透明像素，取不到像素按矩形。 */
  function herAt(x, y) {
    const box = herBox()
    if (!box || !inRect(box.rect, x, y)) return false
    return maskHit(box.image ? maskFor(box.image) : null, box.rect, x, y)
  }
  /** 指针下面是什么：'her' | 家具名 | null。手机在她手里（躺着看手机）时床头柜上没有手机可点。 */
  function targetAt(x, y) {
    if (herAt(x, y)) return 'her'
    const spot = hotspotAt(scene, x, y)
    if (spot === 'phone' && place.anchor === WAKE) return null
    return spot
  }
  function setHover(next) {
    if (hover === next) return
    hover = next
    stage.classList.toggle('hover-her', next === 'her')
    stage.classList.toggle('hover-spot', Boolean(next) && next !== 'her')
    if (next) stage.dataset.hover = next
    else delete stage.dataset.hover
  }
  function hoverAt(x, y) { setHover(scene ? targetAt(x, y) : null) }
  function onPointerMove(event) {
    const p = stagePoint(event)
    if (p) hoverAt(p.x, p.y)
  }
  function onPointerLeave() { setHover(null) }
  function onContextMenu(event) {
    const p = stagePoint(event)
    if (!p) return
    event.preventDefault?.()
    rightClickAt(p.x, p.y)
  }
  stage.addEventListener?.('pointermove', onPointerMove)
  stage.addEventListener?.('pointerleave', onPointerLeave)
  stage.addEventListener?.('contextmenu', onContextMenu)
  /** 左键：戳她 / 点家具。返回做了什么（调试和测试看）。 */
  function clickAt(x, y) {
    const what = targetAt(x, y)
    if (what === 'her') return pokeHer()
    if (what === 'lamp') return clickLamp()
    if (what === 'phone') return clickPhone()
    if (what === 'laptop') return clickLaptop()
    if (what === 'window') return clickWindow()
    return null
  }
  /** 右键她：成长条。 */
  function rightClickAt(x, y) {
    if (targetAt(x, y) !== 'her') return false
    showGrowthFor(GROWTH_CLICK_MS)
    return true
  }
  /** 互动报给主进程（它去抖后上报桥插件：成长 + 当日汇总记忆）。 */
  function report(kind) {
    if (previewing) return
    try { api?.interact?.(kind) } catch { /* 无所谓 */ }
  }

  // 试演只替换画面。作息、气泡和书桌仍由原页面接收，不另开轮询或补演已结束的活动。
  function showPreview(on) {
    if (previewing === on) return
    previewing = on
    if (on) {
      setHover(null)
      cancelLoop()
      stopLive()
      // 先撤下等待开灯、起身和按到一半的原画剧情，再停掉它们的过渡。
      // 否则关掉过渡的计时器后，差事会留在「已经到桌前」而永远等不到按灯回调。
      cancelErrand()
      lampPending = null
      lamp = lampStoryDone(lamp)
      if (playing?.onDone === advanceErrand) playing.onDone = null
      step({ type: 'tick' }) // 按真实作息重算目的地，保留灯光选择并清除旧的候灯计时器
      settle()
      if (clipEl?.getAttribute?.('src')) {
        clipEl.pause()
        clipEl.removeAttribute('src')
        clipEl.load()
      }
    } else {
      settle()
      scheduleLoop()
      syncLive()
    }
  }

  function setupPreview() {
    if (!$('room3d-toggle') || DEMO || !has3d) return
    const caption = $('room3d-caption')
    const labels = {
      idle: '跟随啾啾', sleep: '休息中', receive: '接过原稿', translate: '在写译稿', deliver: '递回译稿',
      message: '在看留言', write: '在写回复', waitReply: '等候回复', reply: '已写下回复',
      browse: '在挑视频', view: '在看视频', subtitles: '在读字幕', comments: '在翻评论',
      draft: '在写草稿', comment: '在写评论', share: '给你看分享',
    }
    let demo = !api?.onRoomActivity, current = 'idle', lifeLabel
    // 试走时跟随动画会停在 idle。单独接收最新活动，不读取聊天内容。
    let signals = {}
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
    function describe() {
      caption.textContent = lifeLabel || (demo ? '画画试演' : labels[current])
    }
    const follow = api?.onRoomActivity && roomActivity(command => {
      current = command.activity
      describe()
      preview.setActivity(command)
    })
    function sync() {
      // 只丢弃临时的读信和分享标记。持续活动由主进程按变化推送，重新可见时未必重发。
      if (document.visibilityState === 'hidden') signals = { activity: signals.activity }
      follow?.setVisible(previewing && !demo && document.visibilityState !== 'hidden')
      describe()
    }
    preview = bindRoomPreview({
      packaged, lampOn: lampIsOn(lamp), onLaptop: clickLaptop,
      startLife: !!follow || (!api && query.get('v') === '3d' && !query.has('at')),
      createLife: walkStyle => createRoomLife({ walkStyle, random, preview: !follow }),
      onLife(text) { lifeLabel = text && !follow ? '试演 · ' + text : text; describe() },
      walkStyle(target) {
        const { asleep } = lifeAmbience(life, lifeState(), lifeOptions())
        const state = view.state === 'sleep' && !asleep ? 'idle' : view.state
        const { read, readUntil, share, shareUntil } = signals
        // 桥的 sleep 也可能是白天发呆。已有作息时和原画一样，以 lifeAmbience 为准。
        const activity = life && signals.activity === 'sleep' ? 'idle' : signals.activity
        return explainWalkStyle({
          state, asleep, hour: new Date().getHours(), target, activity,
          chatStage: read && now() < readUntil ? 'read' : null,
          shared: !!share && now() < shareUntil,
        })
      },
      onMode(on) { showPreview(on); sync() },
      onDemo(on) { demo = on; sync() },
      onActivity: follow?.onActivity,
      onPoke({ asleep, activity }) {
        sound.play('poke')
        // 立体小屋里戳她也计入成长。家具点选仍不计。
        try { api?.interact?.('poke') } catch { /* 无所谓 */ }
        if (['message', 'write', 'waitReply'].includes(activity)) {
          showBubble(WAKE_PHONE_LINE, 3000)
          return false
        }
        const { pokes: next, line, wake } = pokeStep(pokes, { now: now(), day: dayKey(Date.now()), asleep })
        pokes = next
        showBubble(wake ? WAKE_LINE : line, wake ? 4000 : 2500)
        return wake
      },
      onGrowth() {
        if (growth) showGrowthFor(GROWTH_CLICK_MS)
        return !!growth
      },
      onLamp: () => {
        // 记住手动开关，试演里的啾啾不触发原画的起床和按灯剧情。
        lamp = lampPress(lamp)
        applyLamp()
        sound.play('click')
      },
    })
    if (follow) {
      sync()
      api.onRoomActivity(state => {
        signals = rememberSignals(state)
        preview.setEnvironment({ suspended: !!state.paused })
        if (demo && previewing && state.jobId && !state.paused) preview.follow()
        follow.update(state)
      })
      document.addEventListener('visibilitychange', sync)
    }
    if (!api) {
      window.roomDemo.three = preview
      if (query.get('v') === '3d') preview.open(query.get('shot') ?? (query.has('at') ? 'wide' : 'side'), query.get('at'))
    }
  }

  // 抽屉上的标签只翻看记录，不触发家具互动。读到新记录、合上面板时，旧请求和旧按钮一同失效。
  function setupShares() {
    const entry = $('desk-shares')
    if (!entry || !api?.roomShares || DEMO) return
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

  function sleeping() { return place.anchor === 'sleep' && seated && !walk }
  /**
   * 播这一处的反应：登记了反应片（reactions）就按 reactionPlan 播（倒放回来、变速、只播一半），没有就播原地循环顶着。
   * 正在播片 / 在走 → false。
   */
  function playReactionHere() {
    if (!idleHere()) return false
    if (livePoke()) return true
    const r = scene.reactions?.[place.anchor]
    if (r && !blockedClips().has(r.clip)) {
      const plan = reactionPlan(r, random)
      return startClip({ from: place.anchor, to: place.anchor, clip: r.clip, off: r.off, ms: plan.totalMs, clipMs: r.ms, rect: r.rect, holdFrom: true, loop: true, alpha: r.alpha === true, reaction: plan }, place.anchor)
    }
    return playLoop()
  }
  /**
   * 戳她：反应片播放中再点完全忽略（不计数、不换台词、不重播）；走路 / 过渡片中也不理会。
   * 例外是她睡着时：翻身那段播着的几下也算数（不重播），不然 10 秒内连戳 3 下永远凑不齐；第三下把片子收掉、坐起来。
   */
  function pokeHer() {
    const asleep = sleeping()
    const busyClip = playing && stage.dataset.clipKind !== 'transition'
    if (walk || transition || (playing && !(asleep && busyClip))) return 'ignored'
    const t = now()
    if (place.anchor === WAKE && seated) {
      sound.play('poke')
      showBubble(WAKE_PHONE_LINE, 3000)
      playLoop()
      report('poke')
      return 'phone-busy'
    }
    const { pokes: next, line, wake } = pokeStep(pokes, { now: t, day: dayKey(Date.now()), asleep })
    pokes = next
    sound.play('poke')
    report('poke')
    if (wake) {
      if (playing) finishClip() // 翻身翻到一半：先收回姿势图，再坐起来
      startErrand(wakeErrand(t))
      return 'wake'
    }
    if (line) showBubble(line, 2500)
    if (!playing) playReactionHere()
    return asleep ? 'stir' : 'poke'
  }
  // ── 台灯 ──
  function syncLampTimer() {
    clearTimeout(lampTimer)
    lampTimer = null
    const at = lampNextAt(lamp)
    if (at == null) return
    lampTimer = setTimeout(() => {
      const r = lampTick(lamp, now())
      lamp = r.lamp
      if (r.start) startErrand(lampErrand(now(), scene.lamp?.anchor ?? 'desk'))
    }, Math.max(0, at - now()))
  }
  /** 她坐在灯那张桌前，或者正往那儿坐（进书桌的片、书桌前的循环 / 被戳片播着）；正起身离开、在走路都不算。 */
  function atLampSeat() {
    const a = scene?.lamp?.anchor ?? 'desk'
    if (walk) return false
    if (playing) return playing.target === a && !playing.stand
    return place.anchor === a && seated
  }
  function clickLamp() {
    lampPending = null // 你又点了一下：之前排着的「这段播完再去按」作废，按这一下重新算
    const r = lampUserToggle(lamp, { now: now(), sleeping: sleeping(), atDesk: atLampSeat(), random })
    lamp = r.lamp
    applyLamp()
    sound.play('click')
    report('lamp')
    if (r.reaction === 'glance') { showBubble(pickLine(LAMP_LINES[r.on ? 'on' : 'off'], random), 2500); playReactionHere() }
    else if (r.reaction === 'press-back') { showBubble(LAMP_DESK_LINE, 2500); pressLamp(null, { want: true }) }
    else if (r.reaction === 'grumble') { showBubble(LAMP_GRUMBLE_LINE, 2000); playReactionHere() }
    return r.reaction ?? 'toggled'
  }
  /**
   * 她伸手按一下灯：有按灯的片（scene2.json 的 lamp）就播，在 toggleMs 那一刻切灯；没有就等一下再切。播完 / 切完调 done。
   * want：要按成亮（true）/ 灭（false）；到按的那一刻灯已经是这样了（你自己又点了一下）就不再按。null = 不管现在怎样都翻一下。
   * 她正播着别的片（书桌前的循环 / 被戳，或者正坐进书桌）：记下来，等这段播完再伸手（resumeLampPress）——不然按灯的片没法播，灯只能自己亮回来。
   */
  function pressLamp(done = null, { want = null } = {}) {
    const press = () => { if (want != null && lampIsOn(lamp) === want) return; lamp = lampPress(lamp); applyLamp(); sound.play('click') }
    const l = scene?.lamp
    if (playing && atLampSeat() && clipsEnabled()) { lampPending = { done, want }; return true }
    if (l && place.anchor === l.anchor && seated && !walk && !transition && !playing && clipsEnabled() && !blockedClips().has(l.clip)) {
      // 片子里按下去那一刻前后各是一种样子：灯灭着按用 off（先灭后亮），灯亮着按用 toOff（先亮后灭）；没登记 / 坏过就用灯亮版 + 滤镜
      const baked = lampOff() ? l.off : l.toOff
      const useBaked = Boolean(baked) && !failedClips.has(baked)
      const started = startClip({ from: l.anchor, to: l.anchor, clip: useBaked ? baked : l.clip, ownLight: useBaked, ms: l.ms, rect: l.rect, holdFrom: true, loop: true, alpha: l.alpha === true, cueMs: l.toggleMs, onCue: press, onDone: done }, l.anchor)
      if (started) return true
    }
    cancelTransition()
    transition = { timer: setTimeout(() => { transition = null; press(); if (done) done(); else applyDestination() }, LAMP_PRESS_FALLBACK_MS) }
    return false
  }
  /** 片子播完了：排着的「去按灯」现在办，办了返回 true。灯已经是要的样子、她不在那张桌前了（去了别处 / 睡了）、一步到位时都作废。 */
  function resumeLampPress() {
    const p = lampPending
    lampPending = null
    if (!p || instant) return false
    if (p.want != null && lampIsOn(lamp) === p.want) return false
    if (place.anchor !== (scene?.lamp?.anchor ?? 'desk') || !seated || walk || playing) return false
    pressLamp(p.done, { want: p.want })
    return true
  }
  // ── 手机、笔记本、窗户 ──
  function showScreen(el, ms) {
    if (!el || el.hidden) return false
    el.classList.add('show')
    clearTimeout(screenTimer)
    screenTimer = setTimeout(() => el.classList.remove('show'), ms)
    return true
  }
  function clickPhone() {
    const { time, text } = phoneScreen(Date.now(), lastOwnerMessage?.owner ?? null)
    if (phoneScreenEl) {
      const t = phoneScreenEl.querySelector?.('.time'), m = phoneScreenEl.querySelector?.('.msg')
      if (t) t.textContent = time
      if (m) { m.textContent = text ?? ''; m.hidden = !text }
      if (laptopScreenEl) laptopScreenEl.classList.remove('show')
      showScreen(phoneScreenEl, PHONE_SCREEN_MS)
    }
    sound.play('ding')
    report('phone')
    if (!sleeping()) { showBubble(pickLine(PHONE_LINES, random), 2500); playReactionHere() }
    return 'phone'
  }
  function clickLaptop() {
    const text = laptopText({ live: life?.live ?? null, state: view.state })
    if (laptopScreenEl) {
      const task = laptopScreenEl.querySelector?.('.task')
      if (task) { task.textContent = text ?? ''; task.hidden = !text }
      laptopScreenEl.classList.toggle('desktop', !text)
      if (phoneScreenEl) phoneScreenEl.classList.remove('show')
      showScreen(laptopScreenEl, LAPTOP_SCREEN_MS)
    }
    report('laptop')
    return text ? 'laptop-task' : 'laptop-desktop'
  }
  function clickWindow() {
    if (stage.dataset.rain === 'off') return 'no-rain' // 不下雨：没有雨声可切
    rainSound = !rainSound
    rainSound = sound.rain(rainSound) || (rainSound && !sound.hasContext())
    stage.classList.toggle('rain-sound', rainSound)
    report('window')
    return rainSound ? 'rain-on' : 'rain-off'
  }
  // ── 差事 ──
  function startErrand(e) {
    clearTimeout(errandTimer)
    errandTimer = null
    errand = e
    step({ type: 'tick' })
  }
  function cancelErrand() {
    if (!errand) return
    clearTimeout(errandTimer)
    errandTimer = null
    const wasLamp = errand.kind === 'lamp'
    errand = null
    if (wasLamp) lamp = lampStoryDone(lamp)
  }
  function advanceErrand() {
    clearTimeout(errandTimer)
    errandTimer = null
    errand = errandAdvance(errand)
    if (!errand) lamp = lampStoryDone(lamp)
    step({ type: 'tick' })
  }
  /** 定格下来以后看差事：到了这一步的目的地就办事（说一句 / 小动作 / 按灯 / 坐一会），办完下一步。 */
  function checkErrand() {
    const chore = errandStep(errand)
    if (!chore || errand.arrivedAt != null) return
    if (place.anchor !== chore.target || !restingAt(scene, { anchor: place.anchor, seated }) || walk || transition || playing) return
    errand = errandArrive(errand, now())
    if (chore.line) showBubble(chore.line, 4000)
    if (chore.lamp) { pressLamp(advanceErrand); return }
    if (chore.action) playActionNamed(chore.action) // 没登记就跳过
    if (chore.stayMs > 0) { errandTimer = setTimeout(advanceErrand, chore.stayMs); return }
    advanceErrand()
  }
  // ── 音效开关、前台 ──
  function applyRoomSound(next) {
    soundEnabled = next == null ? true : Boolean(typeof next === 'object' ? next.enabled : next)
    updateSound(life ? lifeAmbience(life, lifeState(), lifeOptions()) : { asleep: view.state === 'sleep', rain: null })
  }
  function setFocused(on) {
    focused = Boolean(on)
    updateSound(life ? lifeAmbience(life, lifeState(), lifeOptions()) : { asleep: view.state === 'sleep', rain: null })
  }
  window.addEventListener?.('focus', () => setFocused(true))
  window.addEventListener?.('blur', () => setFocused(false))
  document.addEventListener?.('visibilitychange', () => setFocused(document.visibilityState !== 'hidden' && (typeof document.hasFocus !== 'function' || document.hasFocus())))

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

  // ───────── 演示（没有 window.fish 或 ?demo=1） ─────────
  // 养成的假数据：Lv.4 起，每演示一轮升一级（第一轮还拿到「看满 100 条」）；庆祝用和主进程一样的 growthNews / celebrationText。
  let demoLevel = 4
  let demoRecord = null
  function demoGrowth() {
    const next = sampleGrowth(Date.now(), { level: demoLevel })
    demoRecord = growthNews(next, null).record
    applyGrowth(next)
  }
  function demoCelebrate() {
    demoLevel += 1
    const next = sampleGrowth(Date.now(), { level: demoLevel, extraTitle: demoLevel === 5 ? '看满 100 条' : null })
    const { record, news } = growthNews(next, demoRecord)
    demoRecord = record
    const text = celebrationText(news)
    applyGrowth(text ? { ...next, celebrate: { text } } : next)
    if (!text) return
    applyState({ state: 'happy', badge: view.badge })
    showBubble(text, 3000)
    setTimeout(() => { if (view.state === 'happy') applyState({ state: 'idle' }) }, HANDOFF_MS)
  }
  function runDemo() {
    const script = [
      [1500, () => step({ type: 'roam', target: 'window', stayMs: 7000 })],
      [2500, () => showGrowthFor(5000)], // 状态条先亮 5 秒
      [44600, demoCelebrate], // 睡醒升一级：开心一下 + 气泡 + 状态条金边
      [16000, incoming],
      [23000, () => reply({ fish: '收到啦！我就在房间里陪你，今天也一起慢慢来吧。' })],
      [34000, () => applyState({ state: 'sleep' })],
      [44000, () => applyState({ state: 'idle' })],
      [48000, () => step({ type: 'roam', target: 'bookshelf', stayMs: 8000 })],
      [62000, () => applyState({ state: 'watch' })],
      [74000, () => applyState({ state: 'idle' })],
      [80000, () => step({ type: 'roam', target: 'rug', stayMs: 8000 })],
    ]
    script.push(...dayDemo(98000))
    const loop = () => {
      for (const [at, fn] of script) setTimeout(fn, at)
      setTimeout(loop, 98000 + DAY_DEMO_MS)
    }
    loop()
  }
  /**
   * 演示「按一天作息走一遍」（接在上面那段后面）：夜里下雨在床上睡、熄灯 → 起床坐床沿、窗外亮，坐一会去书桌 →
   * 趴床看视频 → 地毯发呆 → 下雨了去窗边 → 晚上回评论 → 睡觉；最后把 life 交回（null），回到只跟状态走。
   * 用 sampleLife 造数据，走的是和真实推送一样的路（applyLife → lifeTarget）。
   */
  const DAY_DEMO_MS = 98000
  function dayDemo(offset) {
    const live = (options, say) => () => { applyLife(sampleLife(Date.now(), options)); if (say) showBubble(say, 3000) }
    return [
      [0, () => { applyState({ state: 'idle' }); live({ phase: 'sleep', weather: 'rain' })() }],
      [12000, live({ phase: 'morning', weather: 'clear', wakeAgoMs: MORNING_SIT_MS - 8000 }, '早呀～天晴了')], // 坐 8 秒就去书桌
      [34000, live({ phase: 'day', kind: 'watch', weather: 'clear' })],
      // 发呆时她自己逛（FREE）；演示里指定去地毯、窗边，好看出来
      [48000, () => { live({ phase: 'day', kind: 'idle', weather: 'cloudy' })(); step({ type: 'roam', target: 'rug', stayMs: 12000 }) }],
      [60000, () => { live({ phase: 'day', kind: 'idle', weather: 'rain', sinceAgoMs: IDLE_ROTATE_MS }, '下雨啦')(); step({ type: 'roam', target: 'window', stayMs: 14000 }) }],
      [74000, live({ phase: 'evening', kind: 'reply', weather: 'rain' })],
      [86000, live({ phase: 'sleep', weather: 'rain' }, '晚安')],
      [DAY_DEMO_MS - 500, () => applyLife(null)],
    ].map(([at, fn]) => [offset + at, fn])
  }

  // ───────── 接主进程 / 启动 ─────────
  if (api && !DEMO) {
    api.onState?.(applyState)
    api.onBubble?.((b) => showBubble(b?.text, b?.ms))
    api.onChatIncoming?.(incoming)
    api.onChatReply?.(reply)
    api.onTranslateDone?.(translateDone)
    api.onLife?.(applyLife)
    api.onGrowth?.(applyGrowth)
    api.onChatLatest?.((latest) => { lastOwnerMessage = latest && typeof latest === 'object' ? latest : null })
    api.onRoomSound?.(applyRoomSound)
    api.onRoomGo?.((p) => forceGo(p?.target ?? null))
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
    /** 去地板上随便一个点逛逛（没有 floor 的场景没有 spot，什么也不做） */
    wander: (stayMs) => step({ type: 'roam', target: SPOT, stayMs }),
    /** 直接让她去某个锚点并留在那儿，压过作息（和托盘「调试 → 房间：去…」同一条路）；go(null) 交还给作息 */
    go: forceGo, going: () => forcedGo,
    settle, bubble: showBubble, hideBubble,
    behavior: () => behavior, place: () => ({ ...place }), walking: () => Boolean(walk), sprite: () => actor.dataset.sprite, scene: () => scene,
    seated: () => seated, things: () => Object.fromEntries(Object.entries(things).map(([name, t]) => [name, t.image])),
    clip: demoClip, clipping: () => (playing ? { from: playing.transition.from, to: playing.transition.to, clip: playing.transition.clip, file: playing.file, target: playing.target, phase: playing.phase } : null),
    failedClips: () => [...failedClips],
    /** 马上在当前锚点播一遍原地循环片（要坐在有 loops 的姿势图里、开着灯）；返回是否开始了 */
    loop: playLoop, nextLoop: () => (loopTimer ? { anchor: loopTimer.anchor } : null),
    life: (next) => applyLife(next ?? null), sampleLife: (options) => applyLife(sampleLife(Date.now(), options)),
    lifeTarget: () => (life ? lifeTarget(life, lifeState(), lifeOptions()) : null), currentLife: () => life, wallNow,
    growth: (next) => applyGrowth(next ?? null), currentGrowth: () => growth, celebrate: demoCelebrate,
    /** 截图用：true 一直显示状态条，false 收起 */
    growthBar: (on) => { growthHover = false; growthShowUntil = on ? Infinity : 0; updateGrowthBar(); return Boolean(growthEl?.classList.contains('show')) },
    growthVisible: () => Boolean(growthEl?.classList.contains('show')),
    // 鼠标互动（坐标是舞台像素）：click 左键、rightClick 右键、hover 悬停；poke 直接戳她、tap 点某件家具；lamp / pokes / errand 看状态
    click: clickAt, rightClick: rightClickAt, hover: (x, y) => { hoverAt(x, y); return hover }, hovering: () => hover,
    her: () => herBox(), at: targetAt, poke: pokeHer, tap: (name) => ({ lamp: clickLamp, phone: clickPhone, laptop: clickLaptop, window: clickWindow })[name]?.() ?? null,
    lamp: () => ({ ...lamp, on: lampIsOn(lamp) }), pokes: () => ({ ...pokes }), errand: () => (errand ? { kind: errand.kind, index: errand.index, target: errandStep(errand)?.target ?? null } : null),
    sound: (enabled) => { if (enabled != null) applyRoomSound(enabled); return { enabled: soundEnabled, gain: sound.gain(), rain: rainSound } },
    chatLatest: (latest) => { lastOwnerMessage = latest ?? null }, focused: setFocused,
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
      // 进场直接坐在床上（姿势图），不播过渡；CSS 的淡入淡出也关掉，不然站着的人物会淡出 0.4 秒，在她身上叠一个半透明的影子
      cut(true)
      instant = true
      try { step({ type: 'tick' }) } finally { instant = false }
      void actor.offsetWidth // 先让样式落定（透明度直接到位），再把过渡还回去
      setTimeout(() => { if (!playing) cut(false) }, 60)
      scheduleLoop() // 进场是一步到位（不播片），坐定以后才排第一次小动作
    }
    const initialState = query.get('state')
    if (initialState && (!api || DEMO)) applyState({ state: initialState, badge: query.get('badge') === '1' })
    if (query.get('bubble')) showBubble(query.get('bubble'), 60_000)
    if (!api || DEMO) demoGrowth() // 浏览器直接打开 / 演示：假的成长数据
    if (DEMO && scene) runDemo()
    if (scene) setupShares()
    if (scene) setupPreview()
    api?.roomReady?.({ hasScene: Boolean(scene), hasSprites: Object.keys(sprites).length > 0, demo: DEMO, scene: scene ? `v${scene.version}` : null })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready)
  else ready()
})()
