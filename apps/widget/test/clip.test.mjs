import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import {
  SCENE_FILE, SCENE_DIR, FADE_MS, CLIP_FADE_MS, CLIP_LOAD_TIMEOUT_MS, CLIP_STALL_MS, ANY,
  parseScene, transitionFor, sceneClips, clipSrc, missingClips, restingAt, nextSeatAction, standPoint, sampleLife,
} from '../room/lib/scene.mjs'
import { here, read, roomRenderer, video, CLASSIC_SCENE } from './harness.mjs'

// 过渡片：scene2.json 的 transitions + 房间页的 <video id="clip">；页面测试用 harness 的 video() 替身手动触发事件，clipping 的 file 核对实际文件。
const raw2 = () => JSON.parse(read(CLASSIC_SCENE)) // 旧的整套场景，见 harness 的 CLASSIC_SCENE
const exists = (p) => existsSync(path.join(here, p))
const BED_TO_DESK = { from: 'bed', to: 'desk', clip: 'clips/bed-to-desk.webm', ms: 6000, holdFrom: true, via: 'phone' }
const withTransitions = (...transitions) => ({ ...raw2(), transitions })
const scene2 = parseScene(withTransitions(BED_TO_DESK, { from: ANY, to: 'sleep', clip: 'clips/any-to-sleep.webm', ms: 4000 }, { from: 'desk', to: ANY, clip: 'clips/desk-to-any.webm', ms: 5000, holdFrom: false }))

// ───────── 场景格式 ─────────

test('clips: committed scene2.json has a transitions array, every clip it names exists, clips/ is in the repo', () => {
  const committed = parseScene(raw2())
  assert.ok(Array.isArray(raw2().transitions), 'scene2.json 有 transitions 字段')
  assert.ok(Array.isArray(committed.transitions))
  assert.deepEqual(missingClips(committed, exists), [], '登记的过渡片都在 assets/room2/ 下')
  assert.ok(exists(`${SCENE_DIR}/clips/.gitkeep`), 'assets/room2/clips/ 目录进了仓库')
  const noField = raw2()
  delete noField.transitions
  assert.deepEqual(parseScene(noField).transitions, [], '省略 = 没有过渡片')
  // 规范化：holdFrom 默认 true、via 原样留着、comment 去掉
  const parsed = parseScene(withTransitions({ ...BED_TO_DESK, holdFrom: undefined, comment: '起身 → 看手机 → 去电脑' }))
  assert.deepEqual(parsed.transitions, [{ from: 'bed', to: 'desk', clip: 'clips/bed-to-desk.webm', ms: 6000, holdFrom: true, via: 'phone' }])
  assert.equal(parseScene(withTransitions({ ...BED_TO_DESK, holdFrom: false })).transitions[0].holdFrom, false)
  assert.deepEqual(sceneClips(scene2), ['clips/bed-to-desk.webm', 'clips/any-to-sleep.webm', 'clips/desk-to-any.webm'])
  assert.equal(clipSrc('clips/bed-to-desk.webm'), '../assets/room2/clips/bed-to-desk.webm')
  assert.deepEqual(missingClips(scene2, (p) => p !== 'assets/room2/clips/desk-to-any.webm'), ['clips/desk-to-any.webm'])
})

test('clips: parseScene rejects bad transitions with Chinese messages', () => {
  const bad = (transitions, pattern) => assert.throws(() => parseScene({ ...raw2(), transitions }), pattern)
  bad({ from: 'bed' }, /transitions 要是数组/)
  bad([null], /过渡 0 不是对象/)
  bad([{ ...BED_TO_DESK, from: undefined }], /过渡 0 缺 from（锚点名、<锚点>\.stand 或 \*）/)
  bad([{ ...BED_TO_DESK, to: '' }], /过渡 0 缺 to/)
  bad([{ ...BED_TO_DESK, from: 'attic' }], /过渡 0 的 from 引用了不存在的锚点 "attic"/)
  bad([{ ...BED_TO_DESK, to: 'sofa' }], /过渡 0 的 to 引用了不存在的锚点 "sofa"/)
  bad([{ ...BED_TO_DESK, from: '*', to: '*' }], /from 和 to 不能都是 \*/)
  bad([{ ...BED_TO_DESK, to: 'bed' }], /过渡 0 的 from 和 to 相同："bed"/)
  bad([{ ...BED_TO_DESK, clip: undefined }], /过渡 0（bed → desk）缺 clip/)
  for (const clip of ['clips/bed-to-desk.mp4', '../bed.webm', 'clips/../../x.webm', '/tmp/x.webm', 'file:///tmp/x.webm', 'https://x/y.webm']) {
    bad([{ ...BED_TO_DESK, clip }], /clip 要是 assets\/room2 下的 \.webm 相对路径/)
  }
  bad([{ ...BED_TO_DESK, ms: 0 }], /过渡 0（bed → desk）的 ms 要是正数/)
  bad([{ ...BED_TO_DESK, ms: 'long' }], /的 ms 要是数字/)
  bad([{ ...BED_TO_DESK, holdFrom: 'yes' }], /holdFrom 要是 true\/false/)
  bad([{ ...BED_TO_DESK, via: 3 }], /via 要是非空字符串/)
  bad([BED_TO_DESK, { ...BED_TO_DESK, clip: 'clips/other.webm' }], /过渡 bed → desk 重复登记/)
  bad([BED_TO_DESK, { ...BED_TO_DESK, from: 'sleep', ms: -1 }], /过渡 1（sleep → desk）的 ms 要是正数/)
})

test('clips: transitionFor prefers exact over wildcards, skips failed clips; nextSeatAction picks clip only when she rests at from', () => {
  assert.equal(transitionFor(scene2, 'bed', 'desk').clip, 'clips/bed-to-desk.webm')
  assert.equal(transitionFor(scene2, 'bed', 'sleep').clip, 'clips/any-to-sleep.webm', 'from 是 *')
  assert.equal(transitionFor(scene2, 'desk', 'rug').clip, 'clips/desk-to-any.webm', 'to 是 *')
  assert.equal(transitionFor(scene2, 'desk', 'sleep').clip, 'clips/any-to-sleep.webm', '* → sleep 比 desk → * 优先')
  assert.equal(transitionFor(scene2, 'bed', 'rug'), null)
  assert.equal(transitionFor(scene2, 'bed', 'bed'), null)
  assert.equal(transitionFor(scene2, 'bed', 'desk', new Set(['clips/bed-to-desk.webm'])), null, '失败过的片不再用')
  const exactFirst = parseScene(withTransitions({ from: '*', to: 'desk', clip: 'clips/any-to-desk.webm', ms: 3000 }, BED_TO_DESK))
  assert.equal(transitionFor(exactFirst, 'bed', 'desk').clip, 'clips/bed-to-desk.webm', '精确匹配不看登记顺序')
  assert.equal(transitionFor(exactFirst, 'bed', 'desk', ['clips/bed-to-desk.webm']).clip, 'clips/any-to-desk.webm', '精确的失败了退到通配')

  assert.ok(restingAt(scene2, { anchor: 'bed', seated: true }))
  assert.ok(!restingAt(scene2, { anchor: 'bed', seated: false }), '合成图锚点站着不算定格')
  assert.ok(restingAt(scene2, { anchor: 'window', seated: false }))
  assert.ok(!restingAt(scene2, { anchor: 'attic', seated: false }))

  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: true }, 'desk'), 'clip', '登记了：不起身不走，直接播片')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: true }, 'sleep'), 'clip', '同站位换姿势也可以用片代替交叉淡入淡出')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: true }, 'rug'), 'unseat', '没登记：原流程')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: true }, 'phone'), 'swap')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: false }, 'desk'), 'walk', '已经站起来了，首帧对不上：原流程')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: true }, 'desk', { hold: true }), 'unseat', 'happy/递文件不播片')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: true }, 'desk', { clips: false }), 'unseat', '减少动态效果 / settle')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: true }, 'desk', { skip: new Set(['clips/bed-to-desk.webm']) }), 'unseat', '片子坏了')
  assert.equal(nextSeatAction(scene2, { anchor: 'desk', seated: true }, 'desk'), 'none')
  assert.equal(nextSeatAction(scene2, { anchor: 'desk', seated: true }, 'window'), 'clip', 'desk → *')
  assert.equal(nextSeatAction(parseScene(raw2()), { anchor: 'bed', seated: true }, 'desk'), 'unseat', '提交的场景还没登记片子：行为不变')
})

// ───────── 房间页 ─────────

async function page(options = {}) {
  const ui = roomRenderer({ sceneJson: withTransitions(BED_TO_DESK), ...options })
  await new Promise((resolve) => setTimeout(resolve, 5))
  return ui
}
const walkUntilStopped = (ui) => { for (let guard = 0; ui.demo().walking() && guard < 400; guard++) ui.time.advance(50) }
const shown = (ui, name) => ui.things()[name].shown
const clipping = (ui) => { const c = ui.demo().clipping(); return c ? { ...c } : null } // vm 里的对象换成本 realm 的，deepEqual 才比得了
const failed = (ui) => [...ui.demo().failedClips()]
const SRC = '../assets/room2/clips/bed-to-desk.webm'

test('room page clips: a registered transition plays the video over the room, then lands on the static composite without walking', async () => {
  const ui = await page()
  assert.equal(ui.demo().clipping(), null)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sit.png', '进场一步到位，不播片')
  assert.deepEqual(ui.clip.sources, [], '还没登记要播的片就不加载')
  ui.send('State', { state: 'watch' })
  // 加载中：底下保持 from 的画面，视频还透明
  assert.deepEqual(clipping(ui), { from: 'bed', to: 'desk', clip: 'clips/bed-to-desk.webm', file: 'clips/bed-to-desk.webm', target: 'desk', phase: 'loading' })
  assert.equal(ui.clip.src, SRC)
  assert.ok(ui.clip.muted)
  assert.ok(!ui.clip.classList.contains('show'))
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sit.png')
  assert.ok(ui.demo().seated() && ui.actor.classList.contains('away'))
  assert.ok(!ui.demo().walking(), '不起身、不走')
  assert.ok(ui.stage.classList.contains('clip-cut'), '底下换图不做过渡')
  assert.equal(ui.stage.dataset.clip, 'clips/bed-to-desk.webm')
  ui.time.advance(500)
  ui.clip.fire('canplay')
  assert.equal(ui.demo().clipping().phase, 'playing')
  assert.equal(ui.clip.plays, 1)
  assert.ok(ui.clip.classList.contains('show') && ui.clip.classList.contains('fade'), '150ms 淡入')
  ui.clip.fire('canplay') // 播放中再来一次 canplay 不会重播
  assert.equal(ui.clip.plays, 1)
  ui.time.advance(3000)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sit.png', 'holdFrom：播放期间底下还是 from')
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-empty.png')
  ui.clip.fire('ended')
  // 尾帧：底下已经是 to 的静态画面，视频开始淡出
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-empty.png')
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-sit.png')
  assert.equal(ui.things().desk.el.children.filter((img) => img.classList.contains('active')).length, 1, '直接换 src，不交叉淡入淡出')
  assert.ok(ui.demo().seated() && ui.actor.classList.contains('away'))
  assert.equal(ui.demo().place().anchor, 'desk')
  assert.deepEqual([ui.demo().place().x, ui.demo().place().y], [standPoint(scene2, 'desk').x, standPoint(scene2, 'desk').y])
  assert.ok(!ui.clip.classList.contains('show'), '淡出')
  assert.equal(ui.demo().clipping().phase, 'ending')
  ui.time.advance(CLIP_FADE_MS)
  assert.equal(ui.demo().clipping(), null)
  assert.ok(!ui.stage.classList.contains('clip-cut'))
  assert.equal(ui.stage.dataset.clip, undefined)
  assert.ok(ui.clip.paused)
  ui.time.advance(10_000)
  assert.ok(!ui.demo().walking(), '到了就不动')
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-sit.png')
})

test('room page clips: unregistered transitions keep the old unseat → walk → seat flow and never touch the video', async () => {
  const ui = await page()
  ui.send('State', { state: 'sleep' })
  assert.equal(ui.demo().clipping(), null)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sleep.png', '床上换姿势照旧交叉淡入淡出')
  ui.send('State', { state: 'idle' })
  ui.time.advance(FADE_MS * 2) // sleep 的淡入做完才换回 bed-sit，再淡 0.4 秒
  ui.demo().roam('rug', 60_000)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-empty.png', '起身')
  ui.time.advance(FADE_MS + 20)
  assert.ok(ui.demo().walking())
  walkUntilStopped(ui)
  ui.time.advance(600)
  assert.equal(shown(ui, 'rug'), '../assets/room2/rug-read.png')
  assert.deepEqual(ui.clip.sources, [])
  assert.equal(ui.clip.plays, 0)
  // 页面上没有 <video>：登记了也走原流程
  const bare = await page({ withClip: false })
  bare.send('State', { state: 'watch' })
  assert.equal(bare.demo().clipping(), null)
  assert.equal(bare.things().bed.shown, '../assets/room2/bed-empty.png')
  assert.equal(bare.demo().clip('bed', 'desk'), false)
})

test('room page clips: a state change mid-clip waits for the clip to end, then continues to the latest destination', async () => {
  const back = { from: 'desk', to: 'bed', clip: 'clips/desk-to-bed.webm', ms: 5000 }
  const ui = await page({ sceneJson: withTransitions(BED_TO_DESK, back) })
  ui.send('State', { state: 'watch' })
  ui.clip.fire('canplay')
  ui.send('State', { state: 'idle' }) // 播到一半又不看了
  ui.send('ChatIncoming', {})
  assert.equal(ui.demo().clipping().clip, 'clips/bed-to-desk.webm', '不打断')
  assert.equal(ui.demo().behavior().destination, 'phone')
  assert.ok(!ui.demo().walking())
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sit.png')
  ui.clip.fire('ended')
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-sit.png', '先播完到桌前')
  ui.time.advance(CLIP_FADE_MS)
  // 桌 → 床：没登记 desk → phone，走原流程
  assert.equal(ui.demo().clipping(), null)
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-empty.png', '按最新目的地起身')
  ui.time.advance(FADE_MS + 20)
  assert.ok(ui.demo().walking())
  walkUntilStopped(ui)
  ui.time.advance(600)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-phone.png')
  // 再去书桌又能播片；中途改成回床：播完接着播 desk → bed
  ui.send('ChatReply', { fish: '收到' })
  ui.time.advance(FADE_MS * 2)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sit.png')
  ui.send('State', { state: 'watch' })
  ui.clip.fire('canplay')
  ui.send('State', { state: 'idle' })
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS)
  assert.equal(ui.demo().clipping()?.clip, 'clips/desk-to-bed.webm', '接着播回床的片')
  assert.equal(ui.clip.src, '../assets/room2/clips/desk-to-bed.webm')
  ui.clip.fire('canplay')
  ui.clip.fire('ended')
  ui.time.advance(CLIP_FADE_MS)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sit.png')
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-empty.png')
  assert.equal(ui.demo().place().anchor, 'bed')
  assert.equal(ui.clip.plays, 3)
})

test('room page clips: load errors, no canplay within 2 s and a rejected play() fall back to walking and are not retried', async () => {
  // error 事件
  const a = await page()
  a.send('State', { state: 'watch' })
  a.clip.fire('error')
  assert.equal(a.demo().clipping(), null)
  assert.deepEqual(failed(a), ['clips/bed-to-desk.webm'])
  assert.ok(!a.stage.classList.contains('clip-cut'))
  assert.equal(a.things().bed.shown, '../assets/room2/bed-empty.png', '原流程：先起身')
  a.time.advance(FADE_MS + 20)
  assert.ok(a.demo().walking())
  walkUntilStopped(a)
  a.time.advance(600)
  assert.equal(a.things().desk.shown, '../assets/room2/desk-sit.png')
  // 回床再去书桌：失败过的片不再试
  a.send('State', { state: 'idle' })
  a.demo().settle()
  a.send('State', { state: 'watch' })
  assert.equal(a.demo().clipping(), null)
  assert.equal(a.clip.sources.length, 1)
  // 2 秒内没 canplay
  const b = await page()
  b.send('State', { state: 'watch' })
  b.time.advance(CLIP_LOAD_TIMEOUT_MS - 1)
  assert.equal(b.demo().clipping().phase, 'loading')
  b.time.advance(1)
  assert.equal(b.demo().clipping(), null)
  assert.equal(b.things().bed.shown, '../assets/room2/bed-empty.png')
  b.clip.fire('canplay') // 迟到的 canplay 不管
  assert.equal(b.clip.plays, 0)
  assert.ok(!b.clip.classList.contains('show'))
  // play() 被拒
  const c = await page()
  c.clip.playRejects = true
  c.send('State', { state: 'watch' })
  c.clip.fire('canplay')
  await c.settled()
  assert.equal(c.demo().clipping(), null)
  assert.ok(!c.clip.classList.contains('show'))
  assert.deepEqual(failed(c), ['clips/bed-to-desk.webm'])
  assert.equal(c.things().bed.shown, '../assets/room2/bed-empty.png')
  // 播到一半出错：直接到目标画面
  const d = await page()
  d.send('State', { state: 'watch' })
  d.clip.fire('canplay')
  d.clip.fire('error')
  assert.equal(d.things().desk.shown, '../assets/room2/desk-sit.png')
  d.time.advance(CLIP_FADE_MS)
  assert.equal(d.demo().clipping(), null)
  // 卡住了：片长 + 2 秒还没 ended 就当播完
  const e = await page()
  e.send('State', { state: 'watch' })
  e.clip.fire('canplay')
  e.time.advance(BED_TO_DESK.ms + CLIP_STALL_MS - 1)
  assert.equal(e.demo().clipping().phase, 'playing')
  e.time.advance(1)
  assert.equal(e.things().desk.shown, '../assets/room2/desk-sit.png')
})

test('room page clips: reduced motion skips the video; settle() lands a playing clip at once; holdFrom false switches underneath after the fade-in', async () => {
  const calm = await page({ reduced: true })
  calm.send('State', { state: 'watch' })
  assert.equal(calm.demo().clipping(), null)
  assert.ok(calm.demo().walking(), '减少动态效果：直接走')
  assert.deepEqual(calm.clip.sources, [])
  calm.time.advance(12_000)
  assert.equal(calm.things().desk.shown, '../assets/room2/desk-sit.png')

  const ui = await page()
  ui.send('State', { state: 'watch' })
  ui.clip.fire('canplay')
  ui.time.advance(1000)
  ui.demo().settle()
  assert.equal(ui.demo().clipping(), null)
  assert.ok(!ui.clip.classList.contains('show'))
  assert.ok(!ui.stage.classList.contains('clip-cut'))
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-empty.png')
  assert.ok(ui.demo().seated())
  // settle 后的后续动作也一步到位，不播片
  ui.send('State', { state: 'idle' })
  ui.demo().settle()
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png')
  assert.equal(ui.clip.plays, 1)

  const swap = await page({ sceneJson: withTransitions({ ...BED_TO_DESK, holdFrom: false }) })
  swap.send('State', { state: 'watch' })
  swap.clip.fire('canplay')
  assert.equal(swap.things().bed.shown, '../assets/room2/bed-sit.png')
  swap.time.advance(CLIP_FADE_MS)
  assert.equal(swap.things().desk.shown, '../assets/room2/desk-sit.png', '淡入完底下就换成 to')
  assert.equal(swap.things().bed.shown, '../assets/room2/bed-empty.png')
  assert.equal(swap.demo().clipping().phase, 'playing')
  swap.clip.fire('ended')
  swap.time.advance(CLIP_FADE_MS)
  assert.equal(swap.demo().clipping(), null)
  assert.equal(swap.things().desk.shown, '../assets/room2/desk-sit.png')
})

test('room page clips: roomDemo.clip(from, to) puts her at from and plays the registered clip; plain anchors work as from/to', async () => {
  const toWindow = { from: 'desk', to: 'window', clip: 'clips/desk-to-window.webm', ms: 4000 }
  const ui = await page({ sceneJson: withTransitions(BED_TO_DESK, toWindow) })
  assert.equal(ui.demo().clip('bed', 'rug'), false, '没登记')
  assert.equal(ui.demo().clip('bed', 'attic'), false)
  assert.equal(ui.demo().clipping(), null)
  assert.equal(ui.demo().clip('desk', 'window'), true)
  assert.equal(ui.demo().place().anchor, 'desk', '先一步到 from 的静态画面')
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-empty.png')
  assert.equal(ui.clip.src, '../assets/room2/clips/desk-to-window.webm')
  ui.clip.fire('canplay')
  ui.clip.fire('ended')
  // 到普通锚点：人物出现在锚点上，显示锚点的图
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-empty.png')
  assert.ok(!ui.demo().seated() && !ui.actor.classList.contains('away'))
  assert.equal(ui.actor.dataset.sprite, scene2.anchors.window.sprite)
  assert.equal(ui.demo().place().anchor, 'window')
  ui.time.advance(CLIP_FADE_MS + 5000)
  assert.equal(ui.demo().place().anchor, 'window', '播完留在 to')
  assert.ok(!ui.demo().walking())
  // 从普通锚点出发、正在播时再调：先把当前这段一步到位
  assert.equal(ui.demo().clip('bed', 'desk'), true)
  ui.clip.fire('canplay')
  assert.equal(ui.demo().clip('bed', 'desk'), true)
  assert.equal(ui.demo().clipping().phase, 'loading')
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png')
})

test('room page clips: no clips while the lamp is off (sleep/offline/asleep by life) — the dimmed desk would not match the clip frames', async () => {
  const toSleep = { from: 'bed', to: 'sleep', clip: 'clips/bed-to-sleep.webm', ms: 4000 }
  const ui = await page({ sceneJson: withTransitions(BED_TO_DESK, toSleep) })
  ui.send('State', { state: 'sleep' })
  assert.ok(ui.stage.classList.contains('lamp-off'))
  assert.equal(ui.demo().clipping(), null, '熄灯：不播 bed → sleep')
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sleep.png', '照旧交叉淡入淡出')
  assert.equal(ui.demo().clip('bed', 'desk'), false, '调试钩子也不播')
  assert.equal(ui.demo().clipping(), null)
  ui.send('State', { state: 'offline' })
  ui.time.advance(FADE_MS * 2)
  ui.demo().roam('desk', 60_000)
  assert.equal(ui.demo().clipping(), null, 'offline 也熄灯')
  assert.deepEqual(ui.clip.sources, [])
  // 开灯后照常播
  ui.send('State', { state: 'idle' })
  ui.demo().settle()
  assert.ok(!ui.stage.classList.contains('lamp-off'))
  ui.send('State', { state: 'watch' })
  assert.equal(ui.demo().clipping()?.clip, 'clips/bed-to-desk.webm')
})

test('room page clips: coexists with life — a life-driven move to a registered destination plays the clip, others walk as before', async () => {
  let lifeCb = null
  const ui = roomRenderer({ sceneJson: withTransitions(BED_TO_DESK), fish: { onLife: (cb) => { lifeCb = cb } } })
  await new Promise((resolve) => setTimeout(resolve, 5))
  // 白天在发动态 → 书桌：登记了 bed → desk，播片
  lifeCb(sampleLife(Date.now(), { phase: 'day', kind: 'post' }))
  assert.equal(ui.demo().behavior().destination, 'desk')
  assert.equal(ui.demo().clipping()?.clip, 'clips/bed-to-desk.webm')
  assert.ok(!ui.demo().walking())
  // 播片期间目的地又变（出门去地毯）：不打断，播完按最新目的地走原流程
  lifeCb(sampleLife(Date.now(), { phase: 'day', kind: 'idle' }))
  ui.demo().roam('rug', 600_000)
  assert.equal(ui.demo().behavior().destination, 'rug')
  assert.equal(ui.demo().clipping()?.clip, 'clips/bed-to-desk.webm', '不打断')
  ui.clip.fire('canplay')
  ui.clip.fire('ended')
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  ui.time.advance(CLIP_FADE_MS)
  assert.equal(ui.demo().clipping(), null)
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-empty.png', '没登记 desk → rug：起身')
  ui.time.advance(FADE_MS + 20)
  assert.ok(ui.demo().walking())
  walkUntilStopped(ui)
  ui.time.advance(FADE_MS + 600)
  assert.equal(ui.things().rug.shown, '../assets/room2/rug-read.png')
  assert.equal(ui.clip.plays, 1)
})

test('room page clips: index.html has a full-stage muted <video id="clip"> above the furniture and under the bubble; CSS fades it', () => {
  const html = read('room/index.html')
  const tag = html.match(/<video id="clip"[^>]*>/)?.[0]
  assert.ok(tag, '有 <video id="clip">')
  for (const attr of ['preload="auto"', 'muted', 'playsinline']) assert.ok(tag.includes(attr), attr)
  const order = ['<div id="things"', '<div id="actor"', '<video id="clip"', '<div id="night"', '<div id="bubble"'].map((t) => html.indexOf(t))
  assert.ok(order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1])))
  assert.match(html, /media-src 'self'/)
  const css = read('room/room.css')
  for (const token of ['#clip {', 'object-fit: fill', 'z-index: 1900', '#clip.show { opacity: 1; }', 'transition: opacity var(--clip-fade-ms)', '#stage.clip-cut .thing .layer', '#stage.v2.clip-cut:not(.clip-alpha) #sky', '#stage.v2.clip-cut:not(.clip-alpha) #rain', '#stage.v2 #actor.hidden']) assert.ok(css.includes(token), `room.css 缺 ${token}`)
  assert.equal(CLIP_FADE_MS, 150)
  assert.equal(CLIP_LOAD_TIMEOUT_MS, 2000)
  // 视频在所有物件（z 最多 10 + 1024）之上、台灯/暗蓝层/气泡（2001+）之下
  assert.ok(1900 > 10 + 1024 && 1900 < 2001)
  assert.equal(typeof video().play().then, 'function', 'harness 的 video 替身 play() 返回 promise')
})

// ───────── 坐下 / 起身 / 换姿势的局部片（<锚点>.stand、rect） ─────────

const BED_RECT = [1000, 360, 500, 600] // 只盖床那一块，不碰书桌
const POSTURE = [
  { from: 'bed.stand', to: 'bed', clip: 'clips/bed.stand-to-bed.webm', ms: 3000, rect: BED_RECT },
  { from: 'bed', to: 'bed.stand', clip: 'clips/bed-to-bed.stand.webm', ms: 3000, rect: BED_RECT },
  { from: 'bed', to: 'sleep', clip: 'clips/bed-to-sleep.webm', ms: 4000, rect: BED_RECT },
  { from: 'sleep', to: 'bed', clip: 'clips/sleep-to-bed.webm', ms: 4000, rect: BED_RECT },
  { from: 'window.stand', to: 'window', clip: 'clips/window.stand-to-window.webm', ms: 3000, rect: [640, 260, 320, 420] },
  { from: 'window', to: 'window.stand', clip: 'clips/window-to-window.stand.webm', ms: 3000, rect: [640, 260, 320, 420] },
  { from: 'desk.stand', to: 'desk', clip: 'clips/desk.stand-to-desk.webm', ms: 3000, rect: [300, 180, 460, 480] },
]
async function posturePage() {
  const ui = roomRenderer({ sceneJson: withTransitions(...POSTURE) })
  await new Promise((resolve) => setTimeout(resolve, 5))
  return ui
}
const playThrough = (ui) => { ui.clip.fire('canplay'); ui.clip.fire('ended'); ui.time.advance(CLIP_FADE_MS) }

test('posture clips: scene parsing — <anchor>.stand ends and rect; seatClip / unseatClip find the direct clip or the first step via a sibling on the same stand point', async () => {
  const { seatClip, unseatClip, rectsOverlap, poseRef, standPose } = await import('../room/lib/scene.mjs')
  const sc = parseScene(withTransitions(...POSTURE))
  assert.deepEqual(sc.transitions[0].rect, BED_RECT)
  assert.deepEqual(poseRef('bed.stand'), { anchor: 'bed', stand: true })
  assert.equal(standPose('desk'), 'desk.stand')
  assert.throws(() => parseScene(withTransitions({ from: 'attic.stand', to: 'bed', clip: 'clips/x.webm', ms: 1 })), /不存在的锚点 "attic\.stand"/)
  assert.throws(() => parseScene(withTransitions({ from: 'spot.stand', to: 'bed', clip: 'clips/x.webm', ms: 1 })), /不存在的锚点 "spot\.stand"/)
  assert.throws(() => parseScene(withTransitions({ from: 'bed.stand', to: 'bed', clip: 'clips/x.webm', ms: 1, rect: [0, 0, 0, 10] })), /rect 要是 \[x, y, 宽, 高\]/)
  // 坐下：bed 直接有；sleep 没有直接的，先坐进 bed（因为登记了 bed → sleep）；phone 两样都没有
  assert.deepEqual(seatClip(sc, 'bed'), { transition: sc.transitions[0], to: 'bed' })
  assert.deepEqual(seatClip(sc, 'sleep'), { transition: sc.transitions[0], to: 'bed' })
  assert.equal(seatClip(sc, 'phone'), null)
  assert.equal(seatClip(sc, 'rug'), null)
  assert.equal(seatClip(sc, 'bed', new Set(['clips/bed.stand-to-bed.webm'])), null, '失败过的片不用')
  // 起身：bed 直接有；sleep 先换回 bed（sleep → bed）
  assert.deepEqual(unseatClip(sc, 'bed'), { transition: sc.transitions[1], to: null })
  assert.deepEqual(unseatClip(sc, 'sleep'), { transition: sc.transitions[3], to: 'bed' })
  assert.deepEqual(unseatClip(sc, 'window'), { transition: sc.transitions[5], to: null })
  assert.equal(unseatClip(sc, 'desk'), null, '只登记了坐下，没登记起身')
  assert.ok(rectsOverlap([0, 0, 10, 10], [5, 5, 10, 10]) && !rectsOverlap([0, 0, 10, 10], [10, 0, 5, 5]))
})

test('posture clips: getting off the bed plays the stand-up clip over just the bed (rect), then she walks; at the desk she turns to the front and plays the sit-down clip', async () => {
  const ui = await posturePage()
  ui.send('State', { state: 'watch' })
  assert.equal(clipping(ui).clip, 'clips/bed-to-bed.stand.webm', '起身播片，不是淡入淡出')
  assert.deepEqual(['--cx', '--cy', '--cw', '--ch'].map((k) => ui.clip.properties[k]), [`${(1000 / 1536) * 100}%`, `${(360 / 1024) * 100}%`, `${(500 / 1536) * 100}%`, `${(600 / 1024) * 100}%`], '视频只盖床那一块')
  assert.ok(ui.demo().seated(), '播放期间底下还坐着')
  ui.clip.fire('canplay')
  ui.clip.fire('ended')
  // 尾帧：底下换成站在床边（家具空了），视频淡出
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-empty.png')
  assert.ok(!ui.demo().seated() && !ui.actor.classList.contains('away'))
  assert.equal(ui.actor.dataset.sprite, 'sit-1', '站在床边')
  assert.deepEqual([ui.demo().place().x, ui.demo().place().y], [standPoint(scene2, 'bed').x, standPoint(scene2, 'bed').y])
  ui.time.advance(CLIP_FADE_MS)
  assert.ok(ui.demo().walking(), '片子播完接着走，不再淡入淡出')
  walkUntilStopped(ui)
  // 到书桌：走路帧是侧身的，先淡成正面站姿（0.4 秒），再播坐下的片
  assert.notEqual(ui.actor.dataset.sprite, 'sit-4')
  assert.equal(ui.demo().clipping(), null)
  ui.time.advance(FADE_MS + 20)
  assert.equal(clipping(ui)?.clip, 'clips/desk.stand-to-desk.webm')
  playThrough(ui)
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-sit.png')
  assert.ok(ui.demo().seated())
})

test('posture clips: going to sleep from the desk — walk to the bed, sit down via bed.stand → bed, then bed → sleep plays even with the lamp off (rect clear of the desk)', async () => {
  const ui = await posturePage()
  ui.send('State', { state: 'watch' })
  playThrough(ui) // 起身
  walkUntilStopped(ui)
  ui.time.advance(FADE_MS + 20)
  playThrough(ui) // 坐到书桌前
  assert.equal(shown(ui, 'desk'), '../assets/room2/desk-sit.png')
  ui.send('State', { state: 'sleep' })
  assert.ok(ui.stage.classList.contains('lamp-off'))
  assert.equal(ui.demo().clipping(), null, '书桌没有起身的片：照旧淡出合成图')
  ui.time.advance(FADE_MS + 20)
  walkUntilStopped(ui)
  ui.time.advance(FADE_MS + 20)
  assert.equal(clipping(ui)?.clip, 'clips/bed.stand-to-bed.webm', '先坐上床沿')
  playThrough(ui)
  assert.equal(clipping(ui)?.clip, 'clips/bed-to-sleep.webm', '接着躺下，熄着灯也播')
  playThrough(ui)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sleep.png')
  // 醒来：sleep → bed
  ui.send('State', { state: 'idle' })
  assert.equal(clipping(ui)?.clip, 'clips/sleep-to-bed.webm')
  playThrough(ui)
  assert.equal(shown(ui, 'bed'), '../assets/room2/bed-sit.png')
})

test('posture clips: the window — arrive, turn to the front, play the turn-to-the-window clip; leaving plays it back first; a clip over the desk is skipped while the lamp is off', async () => {
  const ui = await posturePage()
  ui.send('State', { state: 'idle' })
  ui.demo().roam('window', 600_000)
  playThrough(ui) // 起身
  walkUntilStopped(ui)
  ui.time.advance(FADE_MS + 20)
  assert.equal(clipping(ui)?.clip, 'clips/window.stand-to-window.webm')
  playThrough(ui)
  assert.equal(ui.actor.dataset.sprite, 'stand-back-up', '背对看窗外')
  ui.demo().roam('front', 600_000)
  assert.equal(clipping(ui)?.clip, 'clips/window-to-window.stand.webm', '先转回来')
  ui.clip.fire('canplay')
  ui.clip.fire('ended')
  assert.equal(ui.actor.dataset.sprite, 'sit-1', '转回正面站着')
  ui.time.advance(CLIP_FADE_MS)
  assert.ok(ui.demo().walking())
  // 熄灯（offline）：和书桌重叠的片不播，走原流程
  const dark = await posturePage()
  dark.send('State', { state: 'offline' })
  dark.demo().roam('desk', 600_000)
  assert.equal(clipping(dark)?.clip, 'clips/bed-to-bed.stand.webm', '只盖床的片熄灯也播')
  playThrough(dark)
  walkUntilStopped(dark)
  dark.time.advance(FADE_MS + 600)
  assert.ok(!dark.demo().failedClips().includes('clips/desk.stand-to-desk.webm'))
  assert.ok(!dark.clip.sources.some((s) => s.includes('desk.stand-to-desk')), '没去加载')
  assert.equal(dark.things().desk.shown, '../assets/room2/desk-sit.png', '照旧坐下帧 + 淡入')
})

// ───────── 原地循环片（loops） ─────────

const RUG_POSE = { image: 'poses/rug', rect: [558, 460, 406, 440] }
const RUG_LOOP = { clip: 'clips/rug-loop.webm', ms: 5000, rect: [490, 426, 506, 506] }

test('loops: scene parsing — loops.<anchor> = { clip, ms, rect }; bad entries are named; sceneClips lists loop clips too', async () => {
  const { LOOP_GAP_MS } = await import('../room/lib/scene.mjs')
  const sc = parseScene({ ...raw2(), poses: { rug: RUG_POSE }, loops: { rug: RUG_LOOP, comment: '说明' } })
  assert.deepEqual({ ...sc.loops.rug }, { anchor: 'rug', ...RUG_LOOP })
  assert.deepEqual(Object.keys(sc.loops), ['rug'])
  assert.deepEqual(parseScene(raw2()).loops, {}, '省略 = 没有循环片')
  assert.ok(sceneClips(sc).includes('clips/rug-loop.webm'))
  assert.throws(() => parseScene({ ...raw2(), loops: { attic: RUG_LOOP } }), /loops\.attic 不是锚点/)
  assert.throws(() => parseScene({ ...raw2(), loops: { rug: { ...RUG_LOOP, clip: '../x.webm' } } }), /loops\.rug 的 clip/)
  assert.throws(() => parseScene({ ...raw2(), loops: { rug: { ...RUG_LOOP, ms: 0 } } }), /loops\.rug\.ms/)
  assert.throws(() => parseScene({ ...raw2(), loops: { rug: { ...RUG_LOOP, rect: [0, 0, 0, 1] } } }), /loops\.rug 的 rect/)
  assert.ok(LOOP_GAP_MS[0] > 0 && LOOP_GAP_MS[1] > LOOP_GAP_MS[0])
})

test('loops: sitting still in a pose with a loop plays it now and then; leaving cancels it; a scheduled loop never fires mid-walk', async () => {
  const { LOOP_GAP_MS } = await import('../room/lib/scene.mjs')
  const ui = await page({ sceneJson: { ...raw2(), transitions: [], poses: { rug: RUG_POSE }, loops: { rug: RUG_LOOP } }, random: () => 0.5 })
  ui.demo().roam('rug', 600_000)
  ui.time.advance(FADE_MS + 1500) // 先从床上起身（淡出合成图），再走
  walkUntilStopped(ui)
  ui.time.advance(FADE_MS * 4)
  assert.equal(ui.demo().place().anchor, 'rug')
  assert.ok(ui.demo().seated(), '坐进了地毯的姿势图')
  assert.equal(shown(ui, 'pose-rug'), '../assets/room2/poses/rug.png')
  assert.deepEqual({ ...ui.demo().nextLoop() }, { anchor: 'rug' }, '排上了下一次循环')
  assert.equal(clipping(ui), null)
  ui.time.advance(LOOP_GAP_MS[0] - 100)
  assert.equal(clipping(ui), null, '最短间隔之前不播')
  for (let t = 0; t < LOOP_GAP_MS[1] && !clipping(ui); t += 100) ui.time.advance(100)
  assert.equal(ui.clip.src, '../assets/room2/clips/rug-loop.webm')
  assert.deepEqual(clipping(ui), { from: 'rug', to: 'rug', clip: 'clips/rug-loop.webm', file: 'clips/rug-loop.webm', target: 'rug', phase: 'loading' })
  playThrough(ui)
  assert.equal(clipping(ui), null)
  assert.equal(ui.demo().place().anchor, 'rug', '播完还在原地')
  assert.ok(ui.demo().seated())
  assert.deepEqual({ ...ui.demo().nextLoop() }, { anchor: 'rug' }, '播完再排下一次')
  // 手动马上来一遍
  assert.equal(ui.demo().loop(), true)
  playThrough(ui)
  // 要走了：不再排，排着的那次到点也不播
  ui.demo().roam('window', 600_000)
  assert.equal(ui.demo().nextLoop(), null, '目的地变了：不再排')
  ui.time.advance(LOOP_GAP_MS[1] + 10)
  assert.equal(clipping(ui), null, '走开了就不播')
  walkUntilStopped(ui)
  assert.equal(ui.demo().nextLoop(), null, '窗边没有循环片')
  assert.equal(ui.demo().loop(), false)
})

test('hub: no direct clip between two seats — plays the clip back to the bed (HOME), then the bed → target clip', async () => {
  const sceneJson = {
    ...raw2(),
    transitions: [
      { from: 'rug', to: 'bed', clip: 'clips/rug-to-bed.webm', ms: 4000, rect: [520, 230, 960, 720] },
      { from: 'bed', to: 'desk', clip: 'clips/bed-to-desk.webm', ms: 4000, rect: [230, 164, 1250, 702] },
    ],
  }
  const ui = await page({ sceneJson, random: () => 0.5 })
  ui.demo().roam('rug', 600_000)
  ui.time.advance(FADE_MS + 1500)
  walkUntilStopped(ui)
  ui.time.advance(FADE_MS * 4)
  assert.equal(ui.demo().place().anchor, 'rug')
  assert.ok(ui.demo().seated())
  ui.demo().roam('desk', 600_000)
  assert.deepEqual(clipping(ui), { from: 'rug', to: 'bed', clip: 'clips/rug-to-bed.webm', file: 'clips/rug-to-bed.webm', target: 'bed', phase: 'loading' }, '先回床沿')
  playThrough(ui)
  assert.deepEqual(clipping(ui), { from: 'bed', to: 'desk', clip: 'clips/bed-to-desk.webm', file: 'clips/bed-to-desk.webm', target: 'desk', phase: 'loading' }, '接着去书桌')
  playThrough(ui)
  assert.equal(ui.demo().place().anchor, 'desk')
  assert.ok(!ui.demo().walking(), '全程没走路')
})
