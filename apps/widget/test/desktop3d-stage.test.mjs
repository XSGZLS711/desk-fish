/**
 * 用可控时钟跑真正的动作时间线、灯光和舞台。图形设备和模型读取换成替身，
 * 计数绘制和各类资源的释放，另外在挂件页检查藏起、释放和出错重来时，桌面上留着的是她上一帧。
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
// seed 决定站着时什么时候换重心、手放哪，每次跑都一样。
// shift 是第几次屏幕刷新早到或晚到几毫秒，late 是刷新以后过几毫秒才轮到页面。
function stageLab(seed = 14, { shift = () => 0, late = 0 } = {}) {
  const time = clock(), window = new EventTarget(), document = new EventTarget()
  // frames 是真画的，shown 是换到画布上的，zzz 是单独挪符号的那几次。
  const frames = [], shown = [], zzz = [], woken = [], freed = [], failures = []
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
      const at = tick / .06 + shift(tick)
      return time.setTimeout(() => { woken.push(tick); fn(at) }, at + late - time.now())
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
  return { start, time, window, document, canvas, frames, shown, zzz, woken, failures, freed }
}

test('睡眠减少绘制且保持原节奏，摸头和换道具立即提速，结束后回落。看视频时每秒三十张', async () => {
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
  assert.ok(browse >= 118 && browse <= 122)
  assert.equal(shown.length - seen, browse, '醒着时每一张都是真画的')
  stage.dispose()
})

test('睡着时每秒换二十张，她只有呼吸时大半是叠出来的；抖耳朵和蹭鲸鱼时三十张，张张真画。zzz 每一张都往前飘', async () => {
  const { start, time, frames, shown, zzz, failures } = stageLab()
  const stage = await start({ initial: 'sleep' })
  let now = 0
  const spans = [[1, 3.4, 20, '只有呼吸'], [3.67, 3.8, 30, '抖耳朵'], [5, 8, 20, '抖完'], [8.55, 9.15, 30, '往鲸鱼上蹭'], [13, 20, 20, '蹭完']]
  for (const [from, to, fps, what] of spans) {
    time.advance(1000 * (from - now))
    const drawn = frames.length, seen = shown.length, moved = zzz.length
    time.advance(1000 * (to - from))
    now = to
    const pictures = shown.length - seen, real = (frames.length - drawn) / (to - from)
    assert.ok(Math.abs(pictures - fps * (to - from)) <= 1, `${what}时每秒换 ${(pictures / (to - from)).toFixed(1)} 张`)
    if (fps === 30) assert.ok(frames.length - drawn >= pictures, `${what}时要张张真画`)
    else {
      assert.ok(real > 3 && real < 7, `${what}时每秒真画 ${real.toFixed(1)} 张`)
      const path = zzz.slice(moved)
      assert.equal(path.length, pictures, 'zzz 每一张都要挪')
      assert.ok(path.every((y, i) => !i || y !== path[i - 1]))
    }
  }
  // 稍后的那一张画的是稍后的姿势，不是眼前的。
  assert.ok(frames.some(({ elapsed }, i) => i && elapsed - frames[i - 1].elapsed > .25))
  assert.deepEqual(failures, [])
  stage.dispose()
})

test('屏幕刷新有早有晚，每两张之间隔的次数也一样，换一张只醒一次', async () => {
  // 睡着时隔三次刷新换一张，查资料时隔两次。在 Mac 上，刷新十几毫秒以后才轮到页面。
  for (const [initial, gap] of [['sleep', 3], ['research', 2]]) for (const late of [0, 8, 15]) for (const order of [0, 1, 2, 3, 4]) {
    const { start, time, shown, woken } = stageLab(14, { shift: tick => tick * order % 5 - 2, late })
    const stage = await start({ initial })
    time.advance(3300)
    const ticks = shown.slice(1).map(at => Math.round((at - late) * .06))
    assert.ok(ticks.length > 60)
    assert.deepEqual(new Set(ticks.slice(1).map((tick, i) => tick - ticks[i])), new Set([gap]), `晚 ${late} 毫秒`)
    assert.ok(woken.length - ticks.length <= 1, `换了 ${ticks.length} 张，醒了 ${woken.length} 次`)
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

test('系统开了减少动态效果，隔两秒换一张站定的画面，换道具的过程不画，时间照常走', async () => {
  const { start, time, frames } = stageLab()
  const calm = { matches: true }
  const stage = await start({ initial: 'browse', calm })
  time.advance(100)
  const before = frames.length
  time.advance(20_000)
  assert.equal(frames.length - before, 10)
  assert.ok(Math.abs(frames.at(-1).elapsed - 20) < 2.1, '动作的时钟没有变慢')
  stage.change({ activity: 'sleep' })
  let last = frames.length
  time.advance(1000)
  assert.equal(frames.length, last, '收平板、抱鲸鱼的路上不画')
  time.advance(8000)
  assert.ok(frames.length > last)
  calm.matches = false
  time.advance(2000)
  last = frames.length
  time.advance(1000)
  assert.ok(frames.length - last >= 5, '关掉后恢复原来的速度')
  stage.dispose()
})

// 画布替身记下自己是第几张，still 记下抄的是哪一张。broken 里的那几次载入会失败。
function widget({ broken = [] } = {}) {
  const time = clock(), created = [], disposed = [], reset = [], ready = [], kept = []
  const warnings = []
  const embed = vm.runInNewContext(read('desktop3d/embed.mjs').replace(/^export /gm, '') + '\nembedDesk', {
    ...time, Date: { now: time.now }, console: { warn: (...words) => warnings.push(words.join(' ')) },
  })
  const canvas = () => ({ cloneNode: canvas, replaceWith() {}, width: 500, height: 556 })
  let options
  const ui = renderer({ deskFactory: given => embed({
    ...given, canvas: canvas(),
    still: { getContext: () => ({ drawImage: source => kept.push(source) }) },
    load: async () => ({
      async createStage(target, given) {
        created.push(target)
        if (broken.includes(created.length)) throw new Error('模拟载入失败')
        options = given
        return {
          change() {}, dispose: () => disposed.push(target),
          reset(command) { reset.push(command.activity); given.onPaint() },
        }
      },
    }),
  }) })
  ui.api.deskReady = ok => ready.push(ok)
  const settle = () => new Promise(setImmediate)
  const desk = activity => ui.send('fish:desk', { command: { activity } })
  const hide = () => ui.send('fish:desk', { hidden: true })
  const live = () => ui.body.classList.contains('desk')
  const stuck = () => !ui.extra.stuck.hidden
  const lose = () => options.onFailure(new Error('模拟丢失图形上下文'))
  return { ui, desk, hide, live, stuck, lose, settle, created, disposed, reset, ready, kept, warnings, time, paint: () => options.onPaint() }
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

test('在房间里待久了再回桌面，重新载入时留着的是她上一帧', async () => {
  const { desk, hide, live, stuck, created, disposed, kept, paint, time } = widget()
  const first = desk('browse')
  assert.ok(!live() && !stuck(), '头一次载入，桌上先空着')
  await first
  assert.ok(live())
  assert.deepEqual(kept, [created[0]])
  time.advance(3000)
  paint()
  assert.equal(kept.length, 1, '不必每一帧都抄')
  time.advance(8000)
  paint()
  assert.equal(kept.length, 2)
  await hide()
  time.advance(60_000)
  assert.deepEqual(disposed, [created[0]])
  const back = desk('idle')
  assert.ok(!live() && !stuck(), '三维画好以前露出来的是上一帧')
  await back
  assert.ok(live())
  assert.equal(kept.at(-1), created[1])
})

test('画面中断后自己重来，接连失败越等越久，稳住一分钟后重新算', async () => {
  const { desk, lose, live, stuck, settle, created, ready, time } = widget({ broken: [2, 3] })
  await desk('idle')
  lose()
  assert.ok(!live() && !stuck(), '有上一帧可留，不必出文字')
  assert.deepEqual(ready, [true, false])
  for (const [wait, count] of [[1000, 2], [5000, 3], [15_000, 4]]) {
    time.advance(wait - 1)
    await desk('browse')
    assert.equal(created.length, count - 1, '还没到点，来了新动作也不抢着重来')
    time.advance(1)
    await settle()
    assert.equal(created.length, count)
  }
  assert.ok(live())
  assert.equal(ready.at(-1), true)
  lose()
  time.advance(15_000)
  await settle()
  assert.equal(created.length, 4, '刚画好又断，接着往后等')
  time.advance(45_000)
  await settle()
  assert.equal(created.length, 5)
  time.advance(60_000)
  lose()
  time.advance(1000)
  await settle()
  assert.equal(created.length, 6)
})

test('一次都没画出来时用文字说明，藏起时不重试，叫回来马上再试', async () => {
  const { desk, hide, live, stuck, settle, created, warnings, time } = widget({ broken: [1, 2] })
  await desk('idle')
  assert.ok(!live() && stuck())
  assert.match(warnings[0], /1 秒后重试/)
  await hide()
  assert.ok(!stuck())
  time.advance(3600_000)
  await settle()
  assert.equal(created.length, 1)
  await desk('idle')
  assert.equal(created.length, 2)
  assert.ok(stuck())
  time.advance(5000)
  await settle()
  assert.ok(live() && !stuck())
})
