/**
 * 用可控时钟跑真正的动作时间线、灯光和舞台。图形设备和模型读取换成替身，
 * 计数绘制和各类资源的释放，另外在挂件页检查隐藏时原画视频不会接管播放。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import * as three from '../spike3d/vendor/three.module.js'
import { lightDesk } from '../desktop3d/lighting.mjs'
import { player } from '../desktop3d/player.mjs'
import { weld } from '../desktop3d/weld.mjs'
import { clock, read, renderer } from './harness.mjs'

// 只替换图形设备、输入素材和骨骼摆放。两个网格故意共用几何体和贴图，模拟模型与描边。
// seed 决定站着时什么时候换重心、手放哪，每次跑都一样。
function stageLab(seed = 14) {
  const time = clock(), window = new EventTarget(), document = new EventTarget()
  const frames = [], freed = [], failures = []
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
    render(scene) {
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
    requestAnimationFrame: fn => time.requestAnimationFrame(fn),
    T: { ...three, WebGLRenderer }, GLTFLoader, lightDesk, weld,
    player: initial => { let n = 0; return player(initial, { random: () => n++ === 1 ? (seed + .5) / 1000 : .5 }) },
    paintPortrait: () => () => {},
    seated: () => (elapsed, pose) => frames.push({ elapsed, pose }),
  })
  const start = options => create(canvas, { initial: 'sleep', onFailure: error => failures.push(error), ...options })
  return { start, time, window, document, canvas, frames, failures, freed }
}

test('睡眠、发呆和浏览减少绘制且保持原节奏，摸头和换道具立即提速，结束后回落', async () => {
  const { start, time, frames } = stageLab()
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
  assert.ok(sleep >= 350 && sleep <= 370, '睡眠期间约每秒六帧')
  assert.ok(Math.abs(frames.at(-1).elapsed - 60) < .2, '降帧不能放慢呼吸')
  stage.change({ look: true })
  assert.ok(count(150) >= 4)
  assert.ok(frames.at(-1).pose.snuggle > 0, '摸头时抱紧鲸鱼')
  time.advance(3000)
  const settled = count(1000)
  assert.ok(settled >= 5 && settled <= 7)
  stage.change({ activity: 'browse' })
  assert.ok(count(500) >= 14, '拿起平板期间维持流畅')
  time.advance(5000)
  const browse = count(4000)
  assert.ok(browse >= 58 && browse <= 62)
  stage.dispose()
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
  const { start, time, window, document, canvas, frames, freed, failures } = stageLab()
  const stage = await start()
  const visible = value => {
    document.hidden = !value
    document.dispatchEvent(new Event('visibilitychange'))
  }
  time.advance(500)
  const before = frames.length
  visible(false)
  window.dispatchEvent(new Event('resize'))
  time.advance(3 * 3600_000)
  assert.equal(frames.length, before)
  stage.change({ paused: true })
  visible(true)
  time.advance(500)
  assert.equal(frames.length, before)
  stage.change({ paused: false })
  time.advance(50)
  assert.equal(frames.length, before + 1)
  assert.ok(frames.at(-1).elapsed < 1)
  stage.dispose()
  stage.dispose()
  window.dispatchEvent(new Event('resize'))
  visible(true)
  canvas.dispatchEvent(new Event('webglcontextlost'))
  time.advance(5000)
  assert.equal(frames.length, before + 1)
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
