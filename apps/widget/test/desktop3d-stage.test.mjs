/**
 * 用可控时钟跑真正的动作时间线、灯光和舞台。图形设备和模型读取换成替身，
 * 计数绘制和各类资源的释放，另外在挂件页检查隐藏时原画视频不会接管播放。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import * as three from '../spike3d/vendor/three.module.js'
import { inbetween } from '../desktop3d/inbetween.mjs'
import { lightDesk } from '../desktop3d/lighting.mjs'
import { marks } from '../desktop3d/marks.mjs'
import { player } from '../desktop3d/player.mjs'
import { weld } from '../desktop3d/weld.mjs'
import { clock, read, renderer } from './harness.mjs'

// 只替换图形设备、输入素材和骨骼摆放。两个网格故意共用几何体和贴图，模拟模型与描边。
// seed 决定站着时什么时候换重心、手放哪，每次跑都一样。shift 是第几次屏幕刷新早到或晚到几毫秒。
function stageLab(seed = 14, shift = () => 0) {
  const time = clock(), window = new EventTarget(), document = new EventTarget()
  // frames 是真画的，shown 是换到画布上的，zzz 是单独挪符号的那几次。
  const frames = [], shown = [], zzz = [], freed = [], failures = []
  const canvas = Object.assign(new EventTarget(), { clientWidth: 240, clientHeight: 280 })
  const track = (value, name) => value.addEventListener('dispose', () => freed.push(name))
  class GLTFLoader {
    async loadAsync(url) {
      const scene = new three.Group()
      if (url.endsWith('jiujiu-h35.glb')) {
        const map = new three.Texture({ close: () => freed.push('像素') })
        const tablet = new three.Mesh(undefined, new three.MeshBasicMaterial({ map }))
        tablet.name = 'Tablet'
        track(tablet.geometry, '几何体')
        track(tablet.material, '材质')
        track(map, '贴图')
        scene.add(tablet, tablet.clone())
      }
      return { scene }
    }
  }
  class WebGLRenderer {
    shadowMap = {}
    getRenderTarget() { return this.target }
    setRenderTarget(target) { this.target = target }
    setClearColor() {}
    setSize() {}
    setPixelRatio() {}
    setOpaqueSort() {}
    getDrawingBufferSize(size) { return size.set(480, 560) }
    copyFramebufferToTexture() { assert.equal(this.zzz, false, 'zzz 收进画里会有重影') }
    render(scene) {
      this.zzz = scene.getObjectByName('漫画符号')?.visible
      // 换到画布上的每一张，连叠出来的也算。
      if (!this.target && shown.at(-1) !== time.now()) shown.push(time.now())
      if (!this.target || this.observed) return
      this.observed = true
      track(this.target, '深度缓冲')
      track(scene.overrideMaterial, '深度材质')
    }
    getContext() { return { isContextLost: () => this.lost } }
    forceContextLoss() { this.lost = true; freed.push('绘制上下文') }
    dispose() { freed.push('绘制器') }
  }
  const source = read('desktop3d/stage.mjs').replace(/^import .*$/gm, '').replace(/^export /gm, '')
    .replaceAll('import.meta.url', JSON.stringify(import.meta.url))
  const create = vm.runInNewContext(source + '\ncreateStage', {
    ...time, URL, window, document, devicePixelRatio: 2, performance: { now: time.now },
    requestAnimationFrame(fn) {
      let tick = Math.floor(time.now() * .06)
      while (tick / .06 + shift(tick) <= time.now()) tick++
      return time.setTimeout(() => fn(time.now()), tick / .06 + shift(tick) - time.now())
    },
    T: { ...three, WebGLRenderer }, GLTFLoader, inbetween, lightDesk, weld,
    player: initial => { let n = 0; return player(initial, { random: () => n++ === 1 ? (seed + .5) / 1000 : .5 }) },
    paintPortrait: () => () => {},
    seated({ scene }) {
      const emblems = marks(scene, { Head: scene })
      const pose = (elapsed, state) => { frames.push({ elapsed, pose: state }); emblems(state) }
      pose.emblems = state => { zzz.push(state.marks[0]?.y); emblems(state) }
      return pose
    },
  })
  const start = options => create(canvas, { initial: 'sleep', onFailure: error => failures.push(error), ...options })
  return { start, time, window, document, canvas, frames, shown, zzz, failures, freed }
}

test('睡眠和浏览减少绘制且保持原节奏，摸头和换道具立即提速，结束后回落', async () => {
  const { start, time, frames, shown } = stageLab()
  const stage = await start({ deferred: true })
  time.advance(2000)
  assert.equal(frames.length, 0, '挂件只用最终动作画首帧')
  const count = ms => {
    const before = frames.length
    time.advance(ms)
    return frames.length - before
  }
  stage.reset({ activity: 'sleep' })
  const sleep = count(60_000)
  assert.ok(sleep > 400 && sleep < 560, `睡眠期间平均每秒真画八次左右，这一分钟画了 ${sleep} 次`)
  assert.ok(Math.abs(frames.at(-1).elapsed - 60) < .4, '降帧不能放慢呼吸')
  stage.change({ look: true })
  assert.ok(count(150) >= 4)
  assert.ok(frames.at(-1).pose.snuggle > 0, '摸头时抱紧鲸鱼')
  time.advance(3000)
  assert.ok(count(1000) <= 8, '摸完回落')
  stage.change({ activity: 'browse' })
  assert.ok(count(500) >= 14, '拿起平板期间维持流畅')
  time.advance(5000)
  const seen = shown.length, browse = count(4000)
  assert.ok(browse >= 58 && browse <= 62)
  assert.equal(shown.length - seen, browse, '醒着时每一张都是真画的')
  stage.dispose()
})

test('睡着时每秒换三十张，她只有呼吸时大半是叠出来的，抖耳朵和蹭鲸鱼时张张真画，zzz 每一张都往前飘', async () => {
  const { start, time, frames, shown, zzz } = stageLab()
  const stage = await start({ initial: 'sleep' })
  let now = 0
  const spans = [[1, 3.4, 'calm', '只有呼吸'], [3.67, 3.83, 'fast', '抖耳朵'], [5, 8.2, 'calm', '抖完'], [8.5, 9.1, 'fast', '往鲸鱼上蹭'], [13, 20, 'calm', '蹭完']]
  for (const [from, to, pace, what] of spans) {
    time.advance(1000 * (from - now))
    const drawn = frames.length, seen = shown.length, moved = zzz.length
    time.advance(1000 * (to - from))
    now = to
    const rate = list => list / (to - from), real = rate(frames.length - drawn)
    assert.ok(Math.abs(rate(shown.length - seen) - 30) < 2.2, `${what}时每秒换 ${rate(shown.length - seen).toFixed(1)} 张`)
    if (pace === 'fast') assert.ok(frames.length - drawn >= shown.length - seen, `${what}时要张张真画`)
    else {
      assert.ok(real > 2.9 && real < 7, `${what}时每秒真画 ${real.toFixed(1)} 张`)
      const path = zzz.slice(moved)
      assert.equal(path.length, shown.length - seen, 'zzz 每一张都要挪')
      assert.ok(path.every((y, i) => !i || y !== path[i - 1]))
    }
  }
  // 稍后的那一张画的是稍后的姿势，不是眼前的。
  assert.ok(frames.some(({ elapsed }, i) => i && elapsed - frames[i - 1].elapsed > .3))
  stage.dispose()
})

test('屏幕刷新早晚差两毫秒，画面照样隔两次刷新换一张，不会一张多停、一张少停', async () => {
  for (const order of [0, 1, 2, 3, 4]) for (const start of [0, 3, 8, 13]) {
    const lab = stageLab(14, tick => tick * order % 5 - 2)
    lab.time.advance(start)
    const stage = await lab.start({ initial: 'sleep' })
    lab.time.advance(8000)
    const ticks = lab.shown.slice(2).map(at => Math.round(at * .06))
    assert.ok(ticks.length > 230)
    assert.deepEqual(new Set(ticks.slice(1).map((tick, i) => tick - ticks[i])), new Set([2]))
    stage.dispose()
  }
})

test('站着时轻轻地摇每秒十二帧，挪重心二十帧，换手三十帧，手一放好就回落', async () => {
  const pace = async (seed, spans) => {
    const { start, time, frames } = stageLab(seed), stage = await start({ initial: 'idle' })
    let now = 0
    for (const [from, to, fps, what] of spans) {
      time.advance(1000 * (from - now))
      const before = frames.length
      time.advance(1000 * (to - from))
      now = to
      const drawn = (frames.length - before) / (to - from)
      assert.ok(Math.abs(drawn - fps) < 1.2, `${what}，每秒画了 ${drawn.toFixed(1)} 帧`)
    }
    stage.dispose()
  }
  // 第 12.3 秒叠手，第 21.2 秒放下来。
  await pace(14, [[4, 12, 12, '手垂着轻轻地摇'], [12.6, 14.1, 30, '手叠上去'], [14.6, 20.8, 12, '叠着手轻轻地摇'], [21.5, 23, 30, '手放下来']])
  // 第 10.5 秒只挪重心，手不动。
  await pace(28, [[10.7, 12, 20, '只挪重心'], [12.4, 22, 12, '挪完回落']])
})

test('页面隐藏、暂停或已销毁时不绘制，恢复后不追赶数小时的帧，图形资源只释放一次', async () => {
  const { start, time, window, document, canvas, frames, shown, freed, failures } = stageLab()
  const stage = await start()
  const visible = value => {
    document.hidden = !value
    document.dispatchEvent(new Event('visibilitychange'))
  }
  time.advance(500)
  const before = shown.length
  visible(false)
  window.dispatchEvent(new Event('resize'))
  time.advance(3 * 3600_000)
  assert.equal(shown.length, before)
  stage.change({ paused: true })
  visible(true)
  time.advance(500)
  assert.equal(shown.length, before)
  stage.change({ paused: false })
  time.advance(20)
  assert.equal(shown.length, before + 1)
  assert.ok(frames.at(-1).elapsed < 1)
  stage.dispose()
  stage.dispose()
  window.dispatchEvent(new Event('resize'))
  visible(true)
  canvas.dispatchEvent(new Event('webglcontextlost'))
  time.advance(5000)
  assert.equal(shown.length, before + 1)
  assert.deepEqual(failures, [])
  assert.deepEqual(freed.sort(), ['几何体', '材质', '贴图', '像素', '深度缓冲', '深度材质', '绘制器', '绘制上下文'].sort())
})

function widget() {
  const time = clock(), created = [], disposed = [], reset = []
  const embed = vm.runInNewContext(read('desktop3d/embed.mjs').replace(/^export /gm, '') + '\nembedDesk', { ...time, console })
  const canvas = () => ({ cloneNode: canvas, replaceWith() {} })
  const ui = renderer({ withClip: true, deskFactory: options => embed({
    ...options, canvas: canvas(),
    load: async () => ({
      createStage(target) {
        created.push(target)
        return { change() {}, reset: command => reset.push(command.activity), dispose: () => disposed.push(target) }
      },
    }),
  }) })
  const desk = activity => ui.send('fish:desk', { enabled: true, command: { activity } })
  const hide = () => ui.send('fish:desk', { enabled: false, hidden: true })
  const classic = () => ui.send('fish:desk', { enabled: false })
  return { ui, clip: ui.extra.anim, desk, hide, classic, created, disposed, reset, time }
}

test('短暂隐藏反复复用舞台，持续隐藏后按时释放，回来仅加载最新动作', async () => {
  const { desk, hide, created, disposed, reset, time } = widget()
  await desk('sleep')
  for (let i = 0; i < 30; i++) {
    await hide()
    time.advance(1000)
    await desk('idle')
    time.advance(100)
  }
  time.advance(31_000)
  assert.equal(created.length, 1)
  assert.equal(disposed.length, 0, '回来后旧计时器不能释放正在用的舞台')
  await hide()
  time.advance(29_999)
  assert.equal(disposed.length, 0)
  await hide()
  time.advance(1)
  assert.deepEqual(disposed, [created[0]])
  await desk('comments')
  assert.equal(created.length, 2)
  assert.notEqual(created[0], created[1])
  assert.equal(reset.at(-1), 'comments')
})

test('经典原画隐藏或切回三维都要停播，迟到的视频事件和状态更新不得重启播放', async () => {
  const { ui, clip, desk, hide, classic } = widget()
  ui.send('fish:state', { state: 'sleep' })
  clip.fire('canplay')
  clip.fire('playing')
  assert.equal(clip.paused, false)
  await hide()
  const before = clip.sources.length
  assert.equal(clip.paused, true)
  assert.equal(clip.src, '')
  clip.fire('canplay')
  clip.fire('playing')
  ui.send('fish:state', { state: 'watch' })
  ui.time.advance(600_000)
  assert.equal(clip.plays, 1)
  assert.equal(clip.sources.length, before)
  await classic()
  assert.match(clip.src, /watch\.webm$/)
  clip.fire('canplay')
  clip.fire('playing')
  await desk('browse')
  assert.equal(clip.paused, true)
  assert.equal(clip.src, '')
  ui.send('fish:state', { state: 'sleep' })
  assert.equal(clip.sources.length, before + 1)
  await classic()
  assert.match(clip.src, /sleep\.webm$/)
})
