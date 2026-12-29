import * as T from '../spike3d/vendor/three.module.js'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { company } from './attention.mjs'
import { depthFirst } from './depth-first.mjs'
import { liven } from './face.mjs'
import { lightDesk } from './lighting.mjs'
import { paintPortrait } from './portrait.mjs'
import { seated } from './pose.mjs'
import { player } from './player.mjs'
import { inbetween } from './inbetween.mjs'
import { steadyEdges } from './steady-edges.mjs'
import { deskView, fit } from './view.mjs'
import { weld } from './weld.mjs'

// 描边和原模型共用几何体和骨架。只销毁一次，连同贴图、骨骼纹理和光源投影一起回收。
function disposeScene(scene) {
  const resources = new Set()
  scene.traverse(node => {
    if (node.isLight) resources.add(node)
    if (node.geometry) resources.add(node.geometry)
    if (node.skeleton) resources.add(node.skeleton)
    if (!node.material) return
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (resources.has(material)) continue
      resources.add(material)
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value)
    }
  })
  for (const resource of resources) {
    resource.dispose()
    if (resource.isTexture) resource.image?.close?.()
  }
}

// 系统开了「减少动态效果」时，隔这么久换一张站定的画面，换道具的过程不画。
const STILL_EVERY = 2000

// 预览和正式挂件共用骨骼、道具、时间线和绘制。窗口只负责输入和状态。
export async function createStage(canvas, {
  initial, packaged = false, deferred = false, calm, onPaint, onPlaying, onFailure,
}) {
  const models = packaged ? new URL('./models/', import.meta.url) : new URL('../../../docs/blender/tripo/', import.meta.url)
  const modelFile = new URL('standing/jiujiu-h35.glb', models)
  const props = new URL('props/', models)
  let show = player(initial), her = company()
  let paused = deferred, disposed = false, needsSize = true
  const three = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' })
  three.localClippingEnabled = true
  three.setClearColor(0x000000, 0)
  const scene = new T.Scene(), camera = deskView()
  // 描边是翻过来的壳，只露一圈边，不挡别的。
  const edges = steadyEdges(three), twice = depthFirst(three, scene, camera, mesh => mesh.material.side !== T.BackSide)
  const render = () => edges.draw(twice)
  function size() {
    const width = canvas.clientWidth, height = canvas.clientHeight
    three.setPixelRatio(Math.min(devicePixelRatio, 2))
    three.setSize(width, height, false)
    fit(camera, width, height)
    needsSize = false
  }
  let pose, tint, face, lighting, sheets
  let last = 0, lastMask = -1, next = 0, elapsed = 0, due = 0, timer
  let frames = 0, started = 0
  // 摆好从此刻起 ahead 秒后的她，画到画布上。bare 时不画身边的漫画符号。
  function draw(ahead = 0, bare) {
    const state = her.dress(show.frame(ahead))
    if (bare) state.marks = []
    tint(state)
    pose(show.clock + ahead, state)
    face(state)
    lighting(camera)
    render()
  }
  function paint() {
    if (needsSize) {
      size()
      sheets.forget()
    }
    const still = calm?.matches || her.carried ? 0 : show.still
    if (still) {
      sheets.plan(show.clock, still, ahead => draw(ahead, true))
      pose.emblems(show.frame())
      edges.draw(() => sheets.show(show.clock, camera))
    } else {
      sheets.forget()
      draw()
    }
    if (onPaint && (elapsed - lastMask > (show.moving ? .06 : .24) || lastMask < 0)) {
      onPaint()
      lastMask = elapsed
    }
  }
  // 用实际间隔推进整条时间线，卡顿或切到后台时不追赶积压帧。
  function advance(ms) {
    if (ms <= last) return
    let span = Math.min((ms - last) / 1000, calm?.matches ? STILL_EVERY / 1000 : .25)
    elapsed += span
    for (; span > 0; span -= .25) {
      const step = Math.min(span, .25)
      show.advance(step)
      if (calm?.matches) continue
      her.advance(step, show.free, show.lull)
      show.steady(her.absorbed)
      // 站着时被摸有自己的反应。手上有事时抬眼看你一下，和点一下一样。
      if (her.engaged) show.hush()
      else if (her.stroked && !show.free) show.touch()
    }
    last = ms
  }
  function schedule() {
    const wait = due - performance.now()
    // 等到临近下一张才请求屏幕刷新，免得每秒空跑几十次。
    if (wait > 12) timer = setTimeout(() => { next = requestAnimationFrame(frame) }, wait - 12)
    else next = requestAnimationFrame(frame)
  }
  function frame(ms) {
    if (paused || document.hidden || disposed) return
    // 屏幕刷新的时刻会早晚差两毫秒。早到的那次也要画，跳过它就得再等一次刷新，画面会顿一下。
    if (ms < due - 5) { schedule(); return }
    try {
      advance(ms)
      if (!calm?.matches || !show.moving) paint()
    } catch (error) { fail(error); return }
    if (!started) started = ms
    if (++frames === 60) onPlaying?.(Math.round(59000 / (ms - started)))
    due = ms + (calm?.matches ? STILL_EVERY : 1000 / Math.max(show.fps, her.fps))
    schedule()
  }
  function cancel() {
    clearTimeout(timer)
    cancelAnimationFrame(next)
  }
  function resume() {
    cancel()
    if (paused || document.hidden || disposed) return
    last = due = performance.now()
    schedule()
  }
  function change(data) {
    if (disposed) return
    // 新动作从收到指令这一刻开始。不能让上一段低帧率时的等待吞掉摸头的起手。
    if (!paused && !document.hidden) advance(performance.now())
    if ('activity' in data) show.request(data)
    if (data.look && !paused) show.touch()
    if (data.grab && !paused) { her.grab(); show.hush() }
    if (data.drop) her.drop()
    if ('paused' in data) paused = data.paused
    resume()
  }
  function dispose() {
    if (disposed) return
    disposed = true
    cancel()
    window.removeEventListener('resize', resize)
    document.removeEventListener('visibilitychange', resume)
    canvas.removeEventListener('webglcontextlost', fail)
    lighting?.dispose()
    sheets?.dispose()
    edges.dispose()
    disposeScene(scene)
    three.dispose()
    if (!three.getContext().isContextLost()) three.forceContextLoss()
  }
  function fail(error) {
    if (disposed) return
    dispose()
    onFailure(error)
  }
  function resize() {
    needsSize = true
    lastMask = -1
    if (paused || document.hidden) return
    try { paint() } catch (error) { fail(error) }
  }
  function reset(command) {
    if (disposed) return
    show = player(command.activity)
    her = company()
    sheets.forget()
    if (command.chat || command.shareId || command.finish) show.request({ ...command, cue: null })
    paused = false
    paint()
    resume()
  }
  try {
    const loader = new GLTFLoader()
    const [model, phone, laptop] = await Promise.all([
      loader.loadAsync(modelFile.href),
      loader.loadAsync(new URL('phone.glb', props).href),
      loader.loadAsync(new URL('laptop.glb', props).href),
    ])
    if (three.getContext().isContextLost()) throw new Error('加载期间图形上下文丢失')
    scene.add(model.scene)
    pose = seated(model, { phone: phone.scene, laptop: laptop.scene })
    tint = paintPortrait(model.scene)
    face = liven(model.scene, { drift: pose.drift })
    weld(model.scene)
    lighting = lightDesk(three, scene, model.scene)
    sheets = inbetween(three, model.scene.getObjectByName('漫画符号'))
    canvas.addEventListener('webglcontextlost', fail, { once: true })
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', resume)
    // 正式挂件在加载后以最新动作 reset，已经切走时一次也不用画。
    if (!deferred) { paint(); resume() }
  } catch (error) {
    dispose()
    throw error
  }
  return {
    change, reset, dispose,
    // 鼠标离两眼正中多远，和拖着走的快慢。只记下来，等下一张再画，不为它们多画。
    point: at => her.point(at), carry: (x, y) => her.carry(x, y),
    get sleeping() { return show.frame().sleep },
  }
}
