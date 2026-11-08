import test from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import * as room from '../lib/room.mjs'
import * as sprites from '../lib/sprites.mjs'
import {
  ANIM_DIR, ANIM_CANVAS, ANIM_SEGMENT_POSES, IDLE_ACTIONS, IDLE_ACTION_DELAY_MS, ANIM_LOAD_TIMEOUT_MS, ANIM_STALL_MS, SPRITE_NAMES, SURPRISED_MS,
  animSpec, animNames, animSrc, animPlan, idleActionDelay, pickIdleAction, poseRect,
} from '../lib/sprites.mjs'
import { clock, element, here, read, video } from './harness.mjs'

// 挂件动画：lib/sprites.mjs 的纯函数 + renderer.js 的播放（<video id="anim"> 用 harness 的 video() 替身，手动触发 canplay/playing/ended/error）。

// ───────── 纯函数 ─────────

test('anim: every name maps to assets/anim/<name>.webm with the right first/last pose', () => {
  assert.equal(ANIM_DIR, 'assets/anim')
  const names = animNames()
  assert.equal(new Set(names).size, names.length, '名字不重复')
  for (const name of names) {
    const spec = animSpec(name)
    assert.equal(spec.name, name)
    assert.equal(animSrc(name), `assets/anim/${name}.webm`)
    assert.ok(SPRITE_NAMES.includes(spec.start) && SPRITE_NAMES.includes(spec.end), `${name} 的首尾帧是现有的姿势图`)
  }
  for (const pose of SPRITE_NAMES) assert.deepEqual(animSpec(pose), { name: pose, kind: 'loop', loop: true, start: pose, end: pose })
  // 睡觉三段接力：入睡尾帧 = 循环首帧 = 醒来首帧 = sleep.png；入睡首帧、醒来尾帧都是站姿 idle.png
  assert.deepEqual(animSpec('sleep-in'), { name: 'sleep-in', kind: 'in', loop: false, start: 'idle', end: 'sleep' })
  assert.deepEqual(animSpec('sleep-out'), { name: 'sleep-out', kind: 'out', loop: false, start: 'sleep', end: 'idle' })
  assert.equal(animSpec('sleep-in').end, animSpec('sleep').start)
  assert.equal(animSpec('sleep').start, animSpec('sleep-out').start)
  assert.deepEqual(ANIM_SEGMENT_POSES, ['sleep', 'watch', 'write'])
  for (const action of IDLE_ACTIONS) assert.deepEqual(animSpec(`idle-${action}`), { name: `idle-${action}`, kind: 'action', loop: false, start: 'idle', end: 'idle' })
  for (const bad of ['', 'nope', 'done-in', 'idle-in', 'sleep-loop', 'idle-dance', 'Idle', '../idle', 'idle.webm']) {
    assert.throws(() => animSpec(bad), /不认识的动画名/, bad)
  }
})

test('anim: animPlan goes through idle with out/in segments only between idle, sleep, watch and write', () => {
  const plan = (from, to) => animPlan(from, to).map((s) => s.name)
  assert.deepEqual(plan('idle', 'sleep'), ['sleep-in', 'sleep'])
  assert.deepEqual(plan('sleep', 'idle'), ['sleep-out', 'idle'])
  assert.deepEqual(plan('sleep', 'watch'), ['sleep-out', 'watch-in', 'watch'])
  assert.deepEqual(plan('write', 'idle'), ['write-out', 'idle'])
  assert.deepEqual(plan('idle', 'idle'), ['idle'])
  assert.deepEqual(plan(null, 'sleep'), ['sleep'], '一次性段播到一半被打断：直接切')
  // 递文件、惊讶、看手机、happy 是一下子的事：不播进场/退场
  assert.deepEqual(plan('write', 'done'), ['done'])
  assert.deepEqual(plan('idle', 'surprised'), ['surprised'])
  assert.deepEqual(plan('surprised', 'phone'), ['phone'])
  assert.deepEqual(plan('phone', 'idle'), ['idle'])
  assert.deepEqual(plan('idle', 'happy'), ['happy'])
  assert.deepEqual(plan('idle', 'dancing'), ['idle'], '不认识的姿势当 idle')
})

test('anim: idle actions wait 1–3 minutes and skip missing files', () => {
  assert.deepEqual(IDLE_ACTION_DELAY_MS, [60_000, 180_000])
  assert.equal(idleActionDelay(() => 0), 60_000)
  assert.equal(idleActionDelay(() => 1), 180_000)
  assert.equal(idleActionDelay(() => 0.5), 120_000)
  assert.equal(pickIdleAction(() => 0).name, `idle-${IDLE_ACTIONS[0]}`)
  assert.equal(pickIdleAction(() => 0.9999).name, `idle-${IDLE_ACTIONS.at(-1)}`)
  const skip = new Set(IDLE_ACTIONS.slice(1).map((a) => `idle-${a}`))
  assert.equal(pickIdleAction(() => 0.7, skip).name, `idle-${IDLE_ACTIONS[0]}`)
  skip.add(`idle-${IDLE_ACTIONS[0]}`)
  assert.equal(pickIdleAction(() => 0.3, skip), null)
})

test('anim: poseRect puts a sprite where the widget shows it (contain, bottom centre of the #whale box)', () => {
  assert.deepEqual(ANIM_CANVAS, { width: 480, height: 600, box: { x: 0, y: 100, width: 480, height: 500 } })
  const idle = poseRect(328, 406)
  assert.equal(idle.height, 500)
  assert.equal(idle.y, 100)
  assert.ok(Math.abs(idle.x + idle.width / 2 - 240) < 1e-9, '水平居中')
  const wide = poseRect(1000, 500)
  assert.equal(wide.width, 480)
  assert.equal(wide.y + wide.height, 600, '贴底')
  // 画布和 CSS 对得上：#anim 高 120% = 300px，宽 240px
  assert.match(read('fish.css'), /#anim \{ height: 120%; opacity: 0; \}/)
  assert.equal(ANIM_CANVAS.width / ANIM_CANVAS.height, 240 / 300)
})

test('anim: index.html has a muted <video id="anim"> over the sprite, CSP allows local media, assets/anim/ is in the repo', () => {
  const html = read('index.html')
  assert.match(html, /<img id="sprite"[^>]*>\s*<video id="anim" muted playsinline/)
  assert.match(html, /media-src 'self'/)
  assert.ok(existsSync(path.join(here, ANIM_DIR, '.gitkeep')))
  const css = read('fish.css')
  assert.match(css, /body\.anim #anim \{ opacity: 1; \}/)
  assert.match(css, /body\.anim #sprite \{ opacity: 0; \}/)
  assert.match(css, /prefers-reduced-motion[\s\S]*#anim \{ display: none; \}/)
})

// ───────── 渲染层 ─────────

/** 在 vm 里跑 renderer.js，页面上有 <video id="anim">（video() 替身）。random 控制小动作挑哪个。 */
function widget({ reduced = false, random = () => 0 } = {}) {
  const time = clock()
  const body = element(), fish = element(), bubble = element(), text = element()
  fish.hidden = false
  bubble.hidden = false
  bubble.querySelector = () => text
  const callbacks = {}
  const api = {
    onState: (cb) => { callbacks.state = cb }, onBubble() {}, onWritingPhase() {}, onTranslateDone: (cb) => { callbacks.done = cb },
    onChatIncoming: (cb) => { callbacks.incoming = cb }, onChatReply: (cb) => { callbacks.reply = cb }, onOpenChat() {},
    ready() {}, dragStart() {}, dragMove() {}, dragEnd() {}, openRoom() {}, showMenu() {},
  }
  const els = Object.fromEntries(['chat-form', 'chat-input', 'chat-close', 'sprite'].map((id) => [id, element()]))
  els['chat-form'].querySelector = () => element()
  els.anim = video()
  els.anim.duration = 10
  let motionListener = null
  const motion = { matches: reduced, addEventListener: (_name, fn) => { motionListener = fn } }
  const context = vm.createContext({
    ...room, ...sprites, Date, Math: Object.assign(Object.create(Math), { random }), console, ...time,
    window: { fish: api, addEventListener() {}, matchMedia: () => motion },
    document: { body, readyState: 'complete', getElementById: (id) => ({ fish, bubble, ...els })[id], createElement: () => element(), addEventListener() {} },
  })
  vm.runInContext(read('renderer.js').replace(/^import .*$/gm, ''), context)
  const clip = els.anim
  const name = () => clip.src.replace(/^assets\/anim\/|\.webm$/g, '')
  let handled = 0
  return {
    time, body, clip, sprite: els.sprite, callbacks, motion,
    shown: () => (body.classList.contains('anim') ? `anim:${name()}` : `sprite:${els.sprite.dataset.sprite}`),
    name,
    state: (state, badge = false) => callbacks.state({ state, badge }),
    /** 把新设的 src 都答完：have 里的名字 canplay + playing，其它 error（没有这个文件）。返回这一轮依次加载过的名字。 */
    serve(have) {
      const loaded = []
      while (handled < clip.sources.length) {
        handled = clip.sources.length
        const n = name()
        loaded.push(n)
        if (have.has(n)) { clip.fire('canplay'); clip.fire('playing') } else clip.fire('error')
      }
      return loaded
    },
    debug: () => JSON.parse(JSON.stringify(vm.runInContext('window.roomDemo.anim()', context))),
    run: (code) => vm.runInContext(code, context),
    toggleReduced(on) { motion.matches = on; motionListener?.() },
  }
}

const ALL = new Set(animNames())

test('anim renderer: without any files every pose falls back to its sprite and each name is tried only once', () => {
  const ui = widget()
  const none = new Set()
  ui.state('idle')
  assert.deepEqual(ui.serve(none), ['idle'])
  assert.equal(ui.shown(), 'sprite:idle')
  ui.state('sleep')
  assert.deepEqual(ui.serve(none), ['sleep-in', 'sleep'], '先试入睡段，再试循环')
  assert.equal(ui.shown(), 'sprite:sleep')
  assert.equal(ui.sprite.src, 'assets/sprites-v2/sleep.png')
  ui.state('idle')
  assert.deepEqual(ui.serve(none), ['sleep-out'], 'idle 的循环已经知道没有，不再试')
  assert.equal(ui.shown(), 'sprite:idle')
  ui.state('sleep')
  assert.deepEqual(ui.serve(none), [], '都试过了：直接换图，不再碰 <video>')
  assert.equal(ui.shown(), 'sprite:sleep')
  assert.deepEqual(ui.debug().missing.sort(), ['idle', 'sleep', 'sleep-in', 'sleep-out'])
  assert.equal(ui.body.classList.contains('anim'), false)
})

test('anim renderer with the clips in the repo (idle-look, sleep): standing still is the breathing sprite, the look-around plays once every so often and goes back to the sprite', () => {
  const fs = require('node:fs')
  const have = new Set(fs.readdirSync(new URL('../assets/anim/', import.meta.url)).filter((f) => f.endsWith('.webm')).map((f) => f.replace(/\.webm$/, '')))
  assert.ok(have.has('idle-look') && !have.has('idle'), '待机不是一直循环的那段，东张西望是偶尔来一下的小动作')
  const ui = widget({ random: () => 0.99 }) // pickIdleAction 挑最后一个（look）
  ui.state('idle')
  ui.serve(have)
  assert.equal(ui.shown(), 'sprite:idle', '站着不动：静态图（CSS 呼吸）')
  ui.time.advance(IDLE_ACTION_DELAY_MS[1])
  assert.deepEqual(ui.serve(have), ['idle-look'], '过一会儿东张西望一次')
  assert.equal(ui.shown(), 'anim:idle-look')
  assert.equal(ui.clip.loop, false, '只播一次')
  ui.clip.fire('ended')
  ui.serve(have)
  assert.equal(ui.shown(), 'sprite:idle', '播完回到静态站姿')
})

test('anim renderer: a loop shows only once the video is really playing; its first frame is the same sprite underneath', () => {
  const ui = widget()
  assert.equal(ui.clip.src, 'assets/anim/idle.webm', '一启动就去找待机循环')
  ui.serve(new Set())
  ui.state('watch')
  assert.deepEqual(ui.serve(new Set(['watch'])), ['watch-in', 'watch'])
  ui.state('happy')
  ui.serve(new Set())
  ui.state('watch')
  assert.equal(ui.clip.src, 'assets/anim/watch.webm')
  assert.equal(ui.clip.loop, true)
  assert.equal(ui.clip.muted, true)
  assert.equal(ui.shown(), 'sprite:watch', '加载期间是 sprite')
  ui.clip.fire('canplay')
  assert.equal(ui.clip.plays, 2, '待机循环那次 + 这次')
  assert.equal(ui.shown(), 'sprite:watch', 'play() 了但还没出画面')
  ui.clip.fire('playing')
  assert.equal(ui.shown(), 'anim:watch')
  assert.equal(ui.sprite.dataset.sprite, 'watch', 'sprite 一直是同一个姿势垫着')
  ui.time.advance(60_000)
  assert.equal(ui.shown(), 'anim:watch', '循环一直播')
  const loads = ui.clip.sources.length
  ui.state('watch', true)
  assert.equal(ui.clip.sources.length, loads, '同一个姿势（加角标）不重来')
})

test('anim renderer: sleep is three segments — fall asleep, loop, wake up — each bridged by its first-frame sprite', () => {
  const ui = widget()
  ui.state('idle')
  ui.serve(ALL)
  assert.equal(ui.shown(), 'anim:idle')
  ui.state('sleep')
  assert.equal(ui.name(), 'sleep-in')
  assert.equal(ui.clip.loop, false)
  assert.equal(ui.shown(), 'sprite:idle', '入睡段的首帧是站姿：先用 idle.png 顶着')
  ui.serve(ALL)
  assert.equal(ui.shown(), 'anim:sleep-in')
  assert.equal(ui.debug().rest, null, '一次性段播着时画面不停在任何姿势')
  ui.clip.fire('ended')
  assert.equal(ui.name(), 'sleep')
  assert.equal(ui.shown(), 'sprite:sleep', '入睡尾帧 = sleep.png = 循环首帧')
  ui.serve(ALL)
  assert.equal(ui.shown(), 'anim:sleep')
  assert.equal(ui.clip.loop, true)
  ui.state('idle')
  assert.equal(ui.name(), 'sleep-out')
  assert.equal(ui.shown(), 'sprite:sleep', '醒来段首帧是睡姿')
  ui.serve(ALL)
  ui.clip.fire('ended')
  assert.equal(ui.shown(), 'sprite:idle')
  ui.serve(ALL)
  assert.equal(ui.shown(), 'anim:idle')
  assert.equal(ui.clip.loop, true)
})

test('anim renderer: missing segments are skipped, interrupting a one-shot cuts straight to the new pose', () => {
  const ui = widget()
  const have = new Set(['idle', 'sleep', 'watch', 'sleep-in'])
  ui.state('idle')
  ui.serve(have)
  ui.state('sleep')
  ui.serve(have)
  assert.equal(ui.shown(), 'anim:sleep-in')
  ui.state('watch') // 入睡播到一半，状态变成看视频：不播醒来、不播拿平板，直接切
  assert.deepEqual(ui.serve(have), ['watch'])
  assert.equal(ui.shown(), 'anim:watch')
  ui.state('sleep')
  assert.deepEqual(ui.serve(have), ['watch-out', 'sleep-in'], '没有 watch-out 就跳过，接着入睡段')
  assert.equal(ui.shown(), 'anim:sleep-in')
  ui.clip.fire('ended')
  ui.serve(have)
  assert.equal(ui.shown(), 'anim:sleep')
})

test('anim renderer: message, handoff and other quick poses cut without segments; gray follows offline', () => {
  const ui = widget()
  ui.state('idle')
  ui.serve(ALL)
  ui.callbacks.incoming()
  assert.deepEqual(ui.serve(ALL), ['surprised'])
  assert.equal(ui.shown(), 'anim:surprised')
  ui.time.advance(SURPRISED_MS)
  assert.deepEqual(ui.serve(ALL), ['phone'])
  ui.callbacks.reply({ fish: '好' })
  assert.deepEqual(ui.serve(ALL), ['idle'])
  ui.state('translate')
  assert.deepEqual(ui.serve(ALL), ['write-in'])
  ui.clip.fire('ended')
  assert.deepEqual(ui.serve(ALL), ['write'])
  ui.callbacks.done()
  assert.deepEqual(ui.serve(ALL), ['done'], '递文件不等写字的退场段')
  ui.time.advance(2600)
  assert.deepEqual(ui.serve(ALL), ['idle'])
  ui.state('offline')
  assert.ok(ui.clip.classList.contains('gray'))
  assert.ok(ui.sprite.classList.contains('gray'))
  ui.state('idle')
  assert.ok(!ui.clip.classList.contains('gray'))
})

test('anim renderer: load timeout and play() rejection count as missing; a stuck one-shot ends after its length + 2 s', async () => {
  const ui = widget()
  ui.state('idle')
  ui.time.advance(ANIM_LOAD_TIMEOUT_MS) // 没 canplay
  assert.equal(ui.shown(), 'sprite:idle')
  assert.deepEqual(ui.debug().missing, ['idle'])
  ui.clip.playRejects = true
  ui.state('happy')
  ui.clip.fire('canplay')
  await new Promise(setImmediate)
  assert.equal(ui.shown(), 'sprite:happy')
  assert.deepEqual(ui.debug().missing, ['idle', 'happy'])
  ui.clip.playRejects = false
  ui.state('watch')
  ui.serve(new Set(['watch']))
  assert.equal(ui.shown(), 'anim:watch')
  ui.state('sleep')
  assert.equal(ui.name(), 'watch-out')
  ui.clip.fire('canplay'); ui.clip.fire('playing')
  ui.time.advance(10_000 + ANIM_STALL_MS - 1)
  assert.equal(ui.name(), 'watch-out')
  ui.time.advance(1)
  assert.equal(ui.name(), 'sleep-in', '卡住了当播完，接下一段')
  // 循环段播着出错：退回 sprite
  ui.clip.fire('canplay'); ui.clip.fire('playing'); ui.clip.fire('ended')
  ui.clip.fire('canplay'); ui.clip.fire('playing')
  assert.equal(ui.shown(), 'anim:sleep')
  ui.clip.fire('error')
  assert.equal(ui.shown(), 'sprite:sleep')
})

test('anim renderer: idle plays a small action every 1–3 minutes, skips missing ones, never while offline or busy', () => {
  const ui = widget({ random: () => 0 })
  ui.state('idle')
  ui.serve(ALL)
  ui.time.advance(IDLE_ACTION_DELAY_MS[0] - 1)
  assert.equal(ui.name(), 'idle')
  ui.time.advance(1)
  assert.equal(ui.name(), `idle-${IDLE_ACTIONS[0]}`)
  assert.equal(ui.shown(), 'sprite:idle', '小动作首帧是站姿')
  ui.serve(ALL)
  assert.equal(ui.shown(), `anim:idle-${IDLE_ACTIONS[0]}`)
  ui.clip.fire('ended')
  assert.deepEqual(ui.serve(ALL), ['idle'], '做完回到待机循环')
  // 只有第二个动作有文件：第一个试一次没有，之后都挑第二个
  const have = new Set(['idle', `idle-${IDLE_ACTIONS[1]}`])
  const ui2 = widget({ random: () => 0 })
  ui2.state('idle')
  ui2.serve(have)
  ui2.time.advance(IDLE_ACTION_DELAY_MS[0])
  assert.deepEqual(ui2.serve(have), [`idle-${IDLE_ACTIONS[0]}`, 'idle'])
  ui2.time.advance(IDLE_ACTION_DELAY_MS[0])
  assert.deepEqual(ui2.serve(have), [`idle-${IDLE_ACTIONS[1]}`])
  // offline 也是 idle 姿势，但不做小动作；看手机时也不做
  const ui3 = widget()
  ui3.state('offline')
  ui3.serve(ALL)
  ui3.time.advance(IDLE_ACTION_DELAY_MS[1] * 2)
  assert.equal(ui3.name(), 'idle')
  ui3.state('idle')
  ui3.time.advance(IDLE_ACTION_DELAY_MS[0])
  assert.match(ui3.name(), /^idle-/, '回到 idle 重新计时')
  // 没有任何小动作文件：试完就不排了
  const ui4 = widget()
  ui4.state('idle')
  ui4.serve(new Set(['idle']))
  for (let i = 0; i < IDLE_ACTIONS.length + 2; i++) { ui4.time.advance(IDLE_ACTION_DELAY_MS[0]); ui4.serve(new Set(['idle'])) }
  assert.deepEqual(ui4.debug().missing.sort(), IDLE_ACTIONS.map((a) => `idle-${a}`).sort())
  assert.equal(ui4.run('window.roomDemo.idleAction("stretch")'), true, '开发者工具里手动来一个')
})

test('anim renderer: reduced motion never touches the video, and turning it on mid-loop goes back to the sprite', () => {
  const ui = widget({ reduced: true })
  ui.state('sleep')
  ui.state('idle')
  ui.time.advance(IDLE_ACTION_DELAY_MS[1] * 2)
  assert.equal(ui.clip.sources.length, 0)
  assert.equal(ui.shown(), 'sprite:idle')
  const live = widget()
  live.state('happy')
  live.serve(ALL)
  assert.equal(live.shown(), 'anim:happy')
  live.toggleReduced(true)
  assert.equal(live.shown(), 'sprite:happy')
  assert.ok(live.clip.paused)
  live.toggleReduced(false)
  live.serve(ALL)
  assert.equal(live.shown(), 'anim:happy')
})
