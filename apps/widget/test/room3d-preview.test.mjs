/**
 * 在原小屋的页面替身里运行真实的立体预览控制器。三维绘制、聊天记录和外链用替身，
 * 加载完成顺序与时间都由测试控制，不开窗口、不读取账号、不访问网络。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleGrowth } from '../lib/room.mjs'
import { mapStatus } from '../lib/state.mjs'
import { roomSignals } from '../room3d/activity.mjs'
import { sampleLife } from '../room/lib/scene.mjs'
import { performanceFrame } from '../room3d/actor/timeline.mjs'
import { walkFrame } from '../room3d/actor/walk.mjs'
import { createRoomLife } from '../room3d/life.mjs'
import { chooseWalkStyle } from '../room3d/walk-style.mjs'
import { element, read, roomRenderer } from './harness.mjs'

async function preview({ independent = false, reduced = false, following = false, search = '', start = new Date(2026, 11, 17, 12) } = {}) {
  const requests = [], freed = [], frames = [], lights = [], history = [], opened = []
  const walks = [], rendered = []
  let activity
  const sceneJson = JSON.parse(read('assets/room2/scene2.json'))
  sceneJson.rigs = {} // 原画走过渡片，不请求各处的图片骨骼。
  const fish = independent ? null : {
    sceneConfig: async () => ({ packaged: true, scene: sceneJson }),
    async roomShares() {
      history.push('read')
      return { ok: true, items: [{ id: 7, at: '2026-12-16T00:00:00Z', channel: '评论分享', bv: 'BV1Aa411111A', fish: '小鲸鱼' }] }
    },
    onSharesChanged() {},
    closeShares() { history.push('close') },
    async openShare(id) { opened.push(id); return true },
  }
  if (following) fish.onRoomActivity = callback => { activity = callback }
  const ui = roomRenderer({ search, sceneJson, fish, reduced, random: () => .5 })
  const { els, time } = ui
  const context = ui.run('globalThis')
  // 只替换本页的当地时钟，作息和动画随同一个可控时钟前进。
  context.Date = class extends Date {
    static now() { return start.getTime() + time.now() }
    constructor(...args) { super(...(args.length ? args : [context.Date.now()])) }
  }
  const { document, window } = context
  document.body = element()
  const media = Object.assign(element(), { matches: reduced })
  window.matchMedia = () => media
  const html = read('room/index.html')
  for (const [, id] of html.matchAll(/id="(room3d-[^"]+)"/g)) els[id] = element()
  const cameras = Array.from(html.matchAll(/data-shot="(\w+)"/g), ([, shot]) => Object.assign(element(), { dataset: { shot } }))
  const view = els['room3d-view'], toggle = els['room3d-toggle']
  const panel = els['share-panel'], entry = els['desk-shares']
  toggle.querySelector = () => element()
  els['room3d-controls'].querySelectorAll = () => cameras
  ui.clip.getAttribute = name => ui.clip[name]
  view.replaceChildren = (...children) => {
    view.children = children
    for (const child of children) child.remove = () => { view.children = view.children.filter(el => el !== child) }
  }
  // 原画和立体预览共用入口与原生对话框，两边注册的监听都要按顺序触发。
  for (const el of [panel, entry]) el.addEventListener = (name, listener) => {
    const previous = el.listeners[name]
    el.listeners[name] = event => { previous?.(event); listener(event) }
  }
  entry.click = () => entry.listeners.click()
  const keys = []
  const add = document.addEventListener
  document.addEventListener = (name, listener) => {
    if (name === 'keydown') keys.push(listener)
    add(name, listener)
  }
  const key = key => keys.forEach(fn => fn({ key, target: document.body, preventDefault() {} }))
  const click = (id, event) => els['room3d-' + id].listeners.click(event)
  const mode = () => document.body.dataset.room3d
  const target = { hit: null }
  function createStage(_canvas, { packaged, onFailure }) {
    const id = requests.length, loading = Promise.withResolvers()
    requests.push({
      packaged, onFailure,
      async finish() {
        loading.resolve({
          render(seconds, shot, live) {
            frames.push([seconds, shot])
            if (live?.walk) {
              const state = walkFrame(live.walk, seconds, {})
              walks.push({ ...state.walk, style: live.walk.style, orbit: live.orbit })
              rendered.push({ seconds, kind: live.autonomous ? 'life' : 'walk',
                gesture: live.gesture?.name, target: live.walk.target, pose: state.walk })
              return state
            }
            // 跟随使用真正的动作时钟。这里让互动一直持续到下个命令，画画则用控制器的默认节奏。
            if (live) {
              rendered.push({ seconds, kind: live.command.activity, id: live.command.id })
              return performanceFrame(live, seconds, { duration: () => Infinity })
            }
            rendered.push({ seconds, kind: 'drawing' })
          },
          dispose({ afterPresent = false } = {}) {
            requests[id].afterPresent = afterPresent
            freed.push(id)
          },
          setLamp: on => lights.push(on),
          pick: (_x, _y, walking) => walking || typeof target.hit !== 'object' ? target.hit : null,
        })
        await ui.settled()
      },
      async fail() { loading.reject(new Error('模拟载入失败')); await ui.settled() },
    })
    return loading.promise
  }
  context.console = { ...console, warn() {} }
  const source = read('room3d/controller.mjs').replace(/^export /gm, '')
  const bind = ui.run('(() => {\n' + source + '\nreturn bindRoomPreview\n})()')
  context.bindRoomPreview = options => bind(options, createStage)
  await ui.settled()
  return { ui, time, els, view, toggle, panel, media, cameras, requests, frames, freed, lights, history, opened,
    click, key, mode, walks, rendered, activity,
    pick(hit) { target.hit = hit; click('view', { clientX: 20, clientY: 30 }) } }
}

function until(time, rendered, condition, message, limit = 90_000) {
  const end = time.now() + limit
  while (!condition(rendered.at(-1)) && time.now() < end) time.advance(100)
  assert.ok(condition(rendered.at(-1)), message)
  return rendered.at(-1)
}

test('独立 3D 小屋醒后自行伸懒腰、到窗前、摸布偶、回床边，画画与点地仍可主动选择', async () => {
  const { time, click, pick, requests, rendered, ui, history, opened } =
    await preview({ independent: true, search: '?v=3d' })
  await requests[0].finish()
  assert.equal(rendered.at(-1).kind, 'life', '常规独立预览应自行活动')
  for (const name of ['stretch', 'window', 'plush', 'bed']) {
    const frame = until(time, rendered, f => f.gesture === name, '等不到自主动作 ' + name)
    assert.ok(!frame.pose.moving, '开始动作前应已站稳')
    if (name !== 'stretch') {
      assert.ok(frame.pose.reachable && frame.target, name + ' 需要可达的目标')
      assert.ok(Math.hypot(frame.pose.x - frame.target.x, frame.pose.z - frame.target.z) < .003)
    }
  }
  const gestures = rendered.flatMap((f, i) => f.gesture && f.gesture !== rendered[i - 1]?.gesture ? [f.gesture] : [])
  assert.deepEqual(gestures, ['stretch', 'window', 'plush', 'bed'], '首次四项按生活顺序且各开始一次')
  const destinations = gestures.slice(1).map(name => rendered.find(f => f.gesture === name).target)
  assert.equal(new Set(destinations.map(({ x, z }) => x + ':' + z)).size, 3)
  click('replay')
  assert.equal(rendered.at(-1).kind, 'drawing')
  click('life')
  assert.equal(rendered.at(-1).kind, 'life')
  const beforeWalk = rendered.at(-1).pose
  click('walk')
  const afterWalk = rendered.at(-1).pose
  assert.ok(Math.hypot(beforeWalk.x - afterWalk.x, beforeWalk.z - afterWalk.z) < .003, '接手时保留原站点')
  pick({ x: -.6, z: .85 })
  assert.equal(rendered.at(-1).kind, 'walk')
  assert.ok(rendered.at(-1).pose.moving)
  time.advance(650)
  const beforeReturn = rendered.at(-1).pose
  click('walk')
  assert.equal(rendered.at(-1).kind, 'life')
  const afterReturn = rendered.at(-1).pose
  assert.ok(Math.hypot(beforeReturn.x - afterReturn.x, beforeReturn.z - afterReturn.z) < .003, '交还时不能跳回接手前')
  assert.deepEqual([ui.interactions, history, opened], [[], [], []])
})

test('自主生活暂停及后台回收后在原时间、原落点和原动作继续', async () => {
  const { time, click, requests, rendered, ui, freed } = await preview({ independent: true, search: '?v=3d' })
  await requests[0].finish()
  assert.equal(rendered.at(-1).kind, 'life')
  until(time, rendered, f => f.gesture === 'stretch', '应先伸懒腰')
  time.advance(700)
  click('play')
  const paused = rendered.at(-1)
  const count = rendered.length
  time.advance(10_000)
  assert.equal(rendered.length, count, '暂停期间不画也不推进自主动作')
  click('play')
  assert.deepEqual(rendered.at(-1), paused)
  time.advance(100)
  const beforeHide = rendered.at(-1)
  ui.visible(false)
  time.advance(31_000)
  assert.deepEqual(freed, [0])
  assert.equal(rendered.at(-1), beforeHide, '隐藏时不能追补动作')
  ui.visible(true)
  await requests[1].finish()
  assert.deepEqual(rendered.at(-1), beforeHide, '恢复先画隐藏前的时间点')
  until(time, rendered, f => f.gesture === 'window', '恢复后应走到窗边')
  assert.equal(rendered.filter((f, i) => f.gesture === 'stretch' && rendered[i - 1]?.gesture !== f.gesture).length, 1)
})

test('挂件小屋只在空闲时自主，真实视频与译稿能接管，重复状态不重复起身', async () => {
  const { click, pick, time, requests, rendered, activity, els, ui } = await preview({ following: true })
  const noon = new Date(2026, 11, 17, 12).getTime()
  ui.send('Life', sampleLife(noon, { phase: 'sleep' }))
  activity({ activity: 'sleep' })
  click('toggle')
  await requests[0].finish()
  assert.equal(rendered.at(-1).gesture, 'bed')
  ui.send('Life', sampleLife(noon, { phase: 'day' }))
  activity({ activity: 'idle' })
  assert.equal(rendered.at(-1).kind, 'life')
  until(time, rendered, f => f.gesture === 'stretch', '醒后应自行伸懒腰', 5000)
  activity({ activity: 'view' })
  const watching = until(time, rendered, f => f.kind === 'view', '真实观看应接管', 3000)
  activity({ activity: 'view' })
  time.advance(1000)
  assert.equal(rendered.at(-1).id, watching.id, '重复观看状态不能重开动作')
  activity({ activity: 'idle' })
  until(time, rendered, f => f.kind === 'life', '观看结束后应回到自主生活', 5000)
  click('walk')
  pick({ x: -.6, z: .85 })
  assert.equal(rendered.at(-1).kind, 'walk')
  activity({ activity: 'idle', jobId: 73 })
  const receiving = until(time, rendered, f => f.kind === 'receive', '本机翻译应接管刚开启的自由走动', 3000)
  assert.equal(els['room3d-styles'].hidden, true)
  assert.match(els['room3d-caption'].textContent, /原稿/)
  activity({ activity: 'idle', jobId: 73 })
  time.advance(1000)
  assert.equal(rendered.at(-1).id, receiving.id, '重复任务状态不能重新接稿')
  assert.equal(rendered.at(-1).kind, 'receive')
})

test('离线时重新打开小屋会继续已在进行的本机翻译', async () => {
  const { ui, activity, time, click, requests, rendered, els } = await preview({ following: true })
  ui.send('State', { state: 'offline' })
  activity({ activity: 'idle', jobId: 73, blocked: true })
  click('toggle')
  await requests[0].finish()
  until(time, rendered, f => f.kind === 'translate' && f.seconds > 0, '离线不能冻结正在进行的本机任务', 1000)
  assert.match(els['room3d-caption'].textContent, /译稿/)
  assert.deepEqual(ui.interactions, [])
})

test('显式指定独立试演时刻从原画画片段起步，可随后切入自主生活', async () => {
  const { click, requests, rendered } = await preview({ independent: true, search: '?v=3d&at=6.9&shot=side' })
  await requests[0].finish()
  assert.deepEqual(rendered.at(-1), { kind: 'drawing', seconds: 6.9 })
  click('life')
  click('play')
  assert.equal(rendered.at(-1).kind, 'life')
})

test('前半天按生活顺序，之后随机来源不同会改变去处，并避开刚去过的位置', () => {
  function visit(random) {
    const routine = createRoomLife({ random, preview: true })
    const routes = []
    let previous
    for (let i = 0; i <= 3000; ++i) {
      const seconds = i / 5
      routine.step(seconds)
      const { target } = routine.mode.walk
      if (target && target !== previous) {
        assert.ok(['去窗边看看', '去找小鲸鱼', '困了，回床边', '在地毯上散步'].includes(routine.caption))
        routes.push(routine.caption)
        previous = target
      }
      routine.observe(walkFrame(routine.mode.walk, seconds, {}).walk)
    }
    return routes
  }
  const early = ['去窗边看看', '去找小鲸鱼', '困了，回床边']
  const low = visit(() => .04), high = visit(() => .93)
  for (const routes of [low, high]) {
    assert.deepEqual(routes.slice(0, 3), early)
    assert.ok(routes.length > 8, '六百秒应经历多个自主决定')
    assert.ok(routes.every((place, i) => !i || place !== routes[i - 1]), '连续决定不能重复去同一处')
  }
  assert.notDeepEqual(low.slice(3), high.slice(3), '随机选择会改变后续生活路线')
})

test('实际作息夜间留在床边，长时间不空跑，重复作息醒来只伸一次懒腰', () => {
  const routine = createRoomLife({ random: () => .5 })
  const moves = []
  let previousGesture
  for (let i = 0; i <= 1500; ++i) {
    const seconds = i / 5, asleep = seconds < 240
    routine.step(seconds, { asleep })
    const { gesture, walk } = routine.mode
    const { walk: pose } = walkFrame(walk, seconds, {})
    routine.observe(pose)
    if (asleep) {
      assert.equal(gesture?.name, 'bed')
      assert.ok(!pose.moving && !walk.target, '四分钟休息不得重新起步')
    }
    if (gesture !== previousGesture && gesture) moves.push(gesture.name)
    previousGesture = gesture
  }
  assert.deepEqual(moves.slice(0, 3), ['bed', 'stretch', 'window'])
  assert.equal(moves.filter(name => name === 'stretch').length, 1)
})

test('走姿只认明确的活动和可达落点，作息先于落点，落点先于夜间时钟', () => {
  for (const hour of [23, 0, 6]) assert.equal(chooseWalkStyle({ hour }), 'sleepy')
  for (const hour of [7, 22, 24, -1, 6.5, '23']) assert.equal(chooseWalkStyle({ hour }), 'daily')
  for (const activity of ['browse', 'view', 'comments', 'subtitles']) {
    assert.equal(chooseWalkStyle({ activity, asleep: true }), 'curious')
  }
  for (const chatStage of ['write', 'wait', 'written']) {
    assert.equal(chooseWalkStyle({ chatStage, state: 'watch', activity: 'draft' }), 'daily')
  }
  const plant = { x: -.92, z: 1.04 }
  assert.equal(chooseWalkStyle({ hour: 0, target: plant }), 'curious')
  for (const rest of [{ state: 'sleep' }, { activity: 'sleep' }, { asleep: true }]) {
    assert.equal(chooseWalkStyle({ ...rest, target: plant }), 'sleepy')
    assert.equal(chooseWalkStyle({ ...rest, shared: true }), 'curious')
  }
  for (const target of [null, { x: -1, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1.7 }]) {
    assert.equal(chooseWalkStyle({ target }), 'daily')
  }
})

test('自动走姿按当地时间和目的地选择，点当前走姿也会固定，恢复自动时重看当前目标', async () => {
  const { click, time, pick, walks, requests, els } = await preview({ start: new Date(2026, 11, 17, 22, 59, 59) })
  click('toggle')
  await requests[0].finish()
  click('walk')
  const auto = els['room3d-auto']
  const style = () => walks.at(-1).style
  assert.equal(style(), 'daily')
  pick({ x: -.92, z: 1.04 })
  assert.equal(style(), 'curious')
  assert.equal(auto.attributes['aria-pressed'], 'true')
  assert.match(auto.title, /绿植/)
  click('style-curious')
  assert.equal(auto.attributes['aria-pressed'], 'false')
  time.advance(1100)
  const bed = { x: 1.1, z: 1.4 }
  pick(bed)
  assert.equal(style(), 'curious')
  click('auto')
  time.advance(100)
  assert.equal(style(), 'sleepy')
  assert.equal(walks.at(-1).target, bed)
  assert.match(auto.title, /床/)
  pick({ x: -.6, z: .85 })
  assert.equal(style(), 'sleepy')
  assert.match(auto.title, /夜/)
  click('style-daily')
  click('replay')
  assert.equal(style(), 'daily')
  click('walk')
  assert.equal(auto.hidden, true)
  click('walk')
  assert.equal(auto.attributes['aria-pressed'], 'true')
  assert.equal(style(), 'sleepy')
})

test('自动走姿只在下一程采纳新活动，往返、重走和改点都能选，翻译仍接管', async () => {
  const { click, time, pick, walks, requests, activity, ui, history, opened, els } = await preview({ following: true })
  click('toggle')
  await requests[0].finish()
  click('walk')
  click('loop')
  const start = walks.at(-1)
  pick({ x: -.6, z: .85 })
  time.advance(400)
  activity({ activity: 'view' })
  time.advance(600)
  assert.ok(walks.at(-1).moving && walks.at(-1).style === 'daily')
  time.advance(9000)
  assert.ok(walks.some(p => p.target?.x === start.x && p.target.z === start.z && p.moving && p.style === 'curious'))
  ui.send('State', { state: 'happy' })
  click('replay')
  assert.equal(walks.at(-1).style, 'happy')
  activity({ activity: 'view', chat: { id: 41, stage: 'read' } })
  pick({ x: 1.1, z: 1.4 })
  assert.equal(walks.at(-1).style, 'hurry')
  activity({ activity: 'idle', jobId: 42 })
  const stopped = walks.length
  time.advance(18_000)
  assert.equal(walks.length, stopped)
  assert.match(els['room3d-caption'].textContent, /写译稿/)
  assert.deepEqual([ui.interactions, history, opened], [[], [], []])
})

test('自动走姿收到桥的休眠状态后仍按有效的清醒作息去绿植旁，入睡后再走会困倦', async () => {
  const now = new Date(2026, 11, 17, 12).getTime()
  const json = { ok: true, at: new Date(now).toISOString(), fish: { state: 'sleep' } }
  const { click, requests, pick, activity, ui, walks } = await preview({ following: true })
  click('toggle')
  await requests[0].finish()
  const signal = roomSignals()({ json, now })
  assert.equal(signal.activity, 'sleep')
  ui.send('State', mapStatus(json, null, { now }))
  activity(signal)
  ui.send('Life', sampleLife(now, { phase: 'day' }))
  click('walk')
  pick({ x: -.92, z: 1.04 })
  assert.equal(walks.at(-1).style, 'curious')
  ui.send('Life', sampleLife(now, { phase: 'sleep' }))
  click('replay')
  assert.equal(walks.at(-1).style, 'sleepy')
})

test('自动走姿短暂隐藏后保留主进程去重的持续活动，清除临时读信和分享', async () => {
  const now = new Date(2026, 11, 17, 12).getTime(), at = new Date(now).toISOString()
  const json = { ok: true, at, fish: { state: 'awake', live: { tool: 'bili.mjs watch-video', phase: 'watching', since: at, at } } }
  const { click, requests, pick, activity, ui, walks, time } = await preview({ following: true })
  click('toggle')
  await requests[0].finish()
  const poll = roomSignals()
  const video = poll({ json, now })
  assert.equal(video.activity, 'view')
  ui.send('State', mapStatus(json, null, { now }))
  activity(video)
  click('walk')
  pick({ x: -.6, z: .85 })
  assert.equal(walks.at(-1).style, 'curious')
  function reopen() {
    ui.visible(false)
    time.advance(1000)
    ui.visible(true)
    click('replay')
    return walks.at(-1).style
  }
  const resumed = reopen()
  assert.equal(poll({ json, now: now + 1000 }), null)
  assert.equal(resumed, 'curious')
  activity({ activity: 'idle', chat: { id: 2, stage: 'read' }, shareId: 5 })
  click('replay')
  assert.equal(walks.at(-1).style, 'hurry')
  assert.equal(reopen(), 'daily')
})

test('自动走姿不沿用被屏蔽、暂停或已过期的消息，重复通知不续期', async () => {
  const { click, time, pick, walks, requests, activity, ui } = await preview({ following: true })
  click('toggle')
  await requests[0].finish()
  click('walk')
  pick({ x: -.6, z: .85 })
  function replay(snapshot) {
    activity({ activity: 'idle', ...snapshot })
    click('replay')
    return walks.at(-1).style
  }
  ui.send('Life', sampleLife(time.now(), { phase: 'sleep' }))
  assert.equal(replay({}), 'sleepy')
  ui.send('Life', sampleLife(time.now(), { phase: 'day' }))
  const letter = { chat: { id: 1, stage: 'read' } }
  assert.equal(replay({ ...letter, blocked: true }), 'daily')
  assert.equal(replay({ shareId: 1, paused: true }), 'daily')
  for (const [notice, expected, lifetime] of [[letter, 'hurry', 60_000], [{ shareId: 2 }, 'curious', 30_000]]) {
    assert.equal(replay(notice), expected)
    time.advance(lifetime - 1000)
    assert.equal(replay(notice), expected)
    time.advance(1100)
    click('replay')
    assert.equal(walks.at(-1).style, 'daily')
  }
})

test('选走姿只作用于本次走动，暂停换姿不重置路线，往返和重走保留，翻译优先', async () => {
  const { time, click, key, pick, walks, requests, frames, els, ui, activity, opened, history } =
    await preview({ following: true })
  click('toggle')
  await requests[0].finish()
  const styles = els['room3d-styles']
  const selected = () => ['daily', 'hurry', 'happy', 'sleepy', 'curious']
    .filter(name => els['room3d-style-' + name].attributes['aria-pressed'] === 'true')
  assert.ok(styles, '需要走姿选择区')
  assert.equal(styles.hidden, true)
  click('walk')
  assert.equal(styles.hidden, false)
  assert.deepEqual(selected(), ['daily'])
  click('loop')
  const start = walks.at(-1), target = { x: -.6, z: .85 }
  pick(target)
  click('style-hurry')
  time.advance(500)
  assert.ok(walks.at(-1).moving && walks.at(-1).style === 'hurry')
  click('play')
  key('2')
  key('ArrowRight')
  const held = frames.at(-1), before = walks.at(-1), count = walks.length
  for (const name of ['curious', 'sleepy', 'daily', 'happy']) {
    click('style-' + name)
    assert.deepEqual(selected(), [name])
  }
  time.advance(2000)
  assert.deepEqual(frames.at(-1), held)
  assert.equal(walks.length, count)
  ui.visible(false)
  time.advance(31_000)
  ui.visible(true)
  await requests[1].finish()
  assert.deepEqual(frames.at(-1), held)
  click('play')
  assert.deepEqual(walks.at(-1), { ...before, style: 'happy' })
  time.advance(12_000)
  const route = walks.slice(count)
  assert.ok(route.every(p => p.style === 'happy' && p.orbit === before.orbit))
  for (const goal of [target, start]) {
    assert.ok(route.some(p => !p.moving && Math.hypot(p.x - goal.x, p.z - goal.z) < .001))
  }
  click('replay')
  assert.ok(walks.at(-1).style === 'happy' && walks.at(-1).moving)
  click('walk')
  click('walk')
  assert.deepEqual(selected(), ['daily'])
  click('style-hurry')
  pick(target)
  activity({ activity: 'idle', jobId: 42 })
  assert.equal(styles.hidden, true)
  const stopped = walks.length
  time.advance(18_000)
  assert.equal(walks.length, stopped)
  assert.match(els['room3d-caption'].textContent, /写译稿/)
  assert.deepEqual([ui.interactions, history, opened], [[], [], []])
})

test('从暂停的试演进入走动，拖动只绕看，暂停与后台恢复不改落点，退出还原原帧', async () => {
  const { ui, time, click, key, requests, view, frames, walks, freed, pick, mode } =
    await preview({ independent: true, search: '?v=3d&shot=close&at=12' })
  await requests[0].finish()
  const before = frames.at(-1), goal = { x: -.65, z: .85 }
  assert.deepEqual(before, [12, 'close'])
  click('walk')
  assert.deepEqual(frames.at(-1), [0, 'wide'])
  pick(goal)
  time.advance(700)
  assert.ok(walks.at(-1).moving)
  click('play')
  key('2')
  let held
  view.clientWidth = 500
  view.setPointerCapture = id => { held = id }
  view.hasPointerCapture = id => held === id
  view.releasePointerCapture = () => { held = null }
  const pointer = { button: 0, isPrimary: true, pointerId: 1, clientX: 20, clientY: 40 }
  view.listeners.pointerdown(pointer)
  view.listeners.pointermove({ ...pointer, clientX: 130 })
  view.listeners.pointerup(pointer)
  pick({ x: 1, z: 1.45 }) // 浏览器在拖动结束后仍然发出的点击
  assert.ok(Math.abs(walks.at(-1).orbit) > .1)
  assert.equal(walks.at(-1).target, goal)
  key('2')
  assert.equal(walks.at(-1).orbit, 0)
  key('3')
  key('ArrowRight')
  const paused = walks.at(-1), count = frames.length
  assert.ok(paused.orbit > 0)
  time.advance(2000)
  ui.visible(false)
  time.advance(31_000)
  assert.equal(frames.length, count)
  assert.deepEqual(freed, [0])
  ui.visible(true)
  await requests[1].finish()
  assert.deepEqual(walks.at(-1), paused)
  assert.deepEqual(frames.at(-1), frames[count - 1])
  click('play')
  time.advance(8000)
  assert.ok(!walks.at(-1).moving && Math.abs(walks.at(-1).x - goal.x) < .001)
  key('Escape')
  const restored = frames.length
  time.advance(5000)
  assert.equal(mode(), 'ready')
  assert.equal(frames.length, restored)
  assert.deepEqual(frames.at(-1), before)
  key('Escape')
  assert.equal(mode(), 'off')
})

test('单击只走一趟，开启往返才轮流到两端，关闭后重走仍从原出发点开始', async () => {
  const { time, click, pick, walks, requests, frames, els } = await preview()
  click('toggle')
  await requests[0].finish()
  click('walk')
  const start = walks.at(-1), goal = { x: -.6, z: .85 }
  const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < .001
  pick(null)
  assert.ok(els['room3d-replay'].disabled && !walks.at(-1).moving)
  pick(goal)
  time.advance(8000)
  assert.ok(near(walks.at(-1), goal) && !walks.at(-1).moving)
  click('loop')
  time.advance(20_000)
  const stops = []
  for (const p of walks) if (p.target && !p.moving && (!stops.length || !near(stops.at(-1), p))) stops.push(p)
  assert.ok(stops.length >= 4)
  for (const [i, stop] of stops.entries()) assert.ok(near(stop, i % 2 ? start : goal))
  click('loop')
  click('replay')
  assert.equal(frames.at(-1)[0], 0)
  assert.ok(near(walks.at(-1), start) && walks.at(-1).moving)
  time.advance(8000)
  assert.ok(near(walks.at(-1), goal) && !walks.at(-1).moving)
})

test('自由走动仍可点灯，翻译任务一到便停止往返，交稿前不能抢回走动', async () => {
  const { click, requests, pick, activity, walks, lights, time, els } = await preview({ following: true })
  click('toggle')
  await requests[0].finish()
  click('walk')
  click('loop')
  pick({ x: -.5, z: .9 })
  time.advance(500)
  const on = lights.at(-1)
  pick('lamp')
  assert.equal(lights.at(-1), !on)
  assert.ok(walks.at(-1).moving)
  activity({ activity: 'idle', jobId: 1 })
  assert.match(els['room3d-caption'].textContent, /接过原稿/)
  const count = walks.length
  click('walk')
  time.advance(18_000)
  assert.match(els['room3d-caption'].textContent, /写译稿/)
  activity({ activity: 'idle', completedId: 1 })
  assert.match(els['room3d-caption'].textContent, /递回译稿/)
  click('walk')
  time.advance(5000)
  assert.equal(walks.length, count)
  click('walk')
  assert.ok(walks.length > count && !walks.at(-1).target)
})

test('正式小屋需点选才载入，首帧到达才让原画退场，回去时按最新目的地落座', async () => {
  const { ui, toggle, view, mode, click, requests, frames, freed, key, cameras } = await preview({ search: '?v=3d' })
  assert.equal(toggle.hidden, false)
  assert.equal(requests.length, 0)
  assert.deepEqual(cameras.map(b => b.dataset.shot), ['wide', 'side', 'close'])
  const room = ui.demo()
  room.go('rug')
  ui.clip.fire('canplay')
  assert.equal(ui.clip.paused, false)
  click('toggle')
  assert.equal(requests[0].packaged, true)
  assert.equal(mode(), 'loading')
  assert.equal(ui.clip.paused, false)
  await requests[0].finish()
  assert.equal(mode(), 'ready')
  assert.deepEqual(frames, [[0, 'wide']])
  assert.equal(ui.clip.paused, true)
  assert.equal(ui.clip.src, '')
  assert.equal(room.clipping(), null)
  const count = ui.clip.sources.length
  room.go('window')
  ui.time.advance(2400)
  click('play')
  const [at] = frames.at(-1)
  assert.ok(at > 2 && at < 2.5)
  cameras[1].listeners.click()
  key('3')
  assert.deepEqual(frames.slice(-2), [[at, 'side'], [at, 'close']])
  assert.deepEqual(cameras.map(b => b.attributes['aria-pressed']), ['false', 'false', 'true'])
  room.go('desk')
  const paused = frames.length
  ui.time.advance(60_000)
  assert.equal(frames.length, paused)
  assert.equal(ui.clip.sources.length, count)
  key('Escape')
  assert.equal(toggle.focused, true)
  assert.equal(mode(), 'off')
  assert.equal(view.children.length, 0)
  assert.deepEqual(freed, [0])
  assert.equal(requests[0].afterPresent, true, '可见画布要留出最后一次合成时间')
  assert.equal(room.place().anchor, 'desk')
  assert.equal(room.seated(), true)
  assert.equal(room.clipping(), null)
})

test('连点进退时串行加载，旧请求和旧图形错误不能覆盖新画面，失败可退回再开', async () => {
  const { click, requests, freed, frames, mode, view, els, time, ui } = await preview()
  click('toggle')
  click('toggle')
  click('toggle')
  assert.equal(requests.length, 1)
  await requests[0].finish()
  assert.deepEqual(freed, [0])
  assert.equal(requests[0].afterPresent, false, '过期画布未展示，不必延迟回收')
  assert.equal(requests.length, 2)
  assert.deepEqual(frames, [])
  await requests[1].finish()
  requests[0].onFailure(new Error('旧画面出错'))
  assert.equal(mode(), 'ready')
  assert.equal(view.children.length, 1)
  requests[1].onFailure(new Error('当前画面出错'))
  assert.equal(mode(), 'failed')
  assert.match(els['room3d-notice'].textContent, /原画/)
  assert.deepEqual(freed, [0, 1])
  const count = frames.length
  time.advance(4000)
  assert.equal(frames.length, count)
  assert.equal(els['room3d-notice'].textContent, '')
  click('toggle')
  await requests[2].fail()
  assert.equal(mode(), 'failed')
  assert.equal(view.children.length, 0)
  click('toggle')
  await requests[3].finish()
  assert.equal(mode(), 'ready')
  ui.windowListeners.pagehide()
  assert.deepEqual(freed, [0, 1, 3])
})

function cadence(time, frames, fps, seconds = 3) {
  const count = frames.length, at = frames.at(-1)[0]
  time.advance(seconds * 1000)
  const drawn = frames.length - count
  assert.ok(Math.abs(drawn - fps * seconds) <= 2, seconds + ' 秒应按每秒 ' + fps + ' 帧绘制，实绘 ' + drawn)
  assert.ok(Math.abs(frames.at(-1)[0] - at - seconds) < 1 / fps + .02, '降频不能改变表演的时间')
}

test('走动每秒六十帧，坐定画画降到三十帧，隐藏停画，持续隐藏回收，恢复保留时间和镜头', async () => {
  const { ui, time, click, key, requests, frames, freed } = await preview()
  click('toggle')
  await requests[0].finish()
  cadence(time, frames, 60)
  time.advance(9000)
  cadence(time, frames, 30)
  key('2')
  const last = frames.at(-1)
  const count = frames.length
  ui.visible(false)
  time.advance(29_999)
  assert.equal(frames.length, count)
  assert.deepEqual(freed, [])
  ui.visible(true)
  assert.deepEqual(frames.at(-1), last)
  time.advance(200)
  assert.deepEqual(freed, [])
  assert.ok(frames.at(-1)[0] > last[0] && frames.at(-1)[0] < last[0] + .3)
  const before = frames.length
  ui.visible(false)
  time.advance(3_600_000)
  assert.equal(frames.length, before)
  assert.deepEqual(freed, [0])
  assert.equal(requests[0].afterPresent, false, '持续隐藏的画布到时立即回收')
  ui.visible(true)
  await requests[1].finish()
  assert.deepEqual(frames.at(-1), frames[before - 1])
  assert.equal(frames.at(-1)[1], 'side')
  click('replay')
  assert.deepEqual(frames.at(-1), [0, 'side'])
  click('toggle')
  assert.deepEqual(freed, [0, 1])
  assert.equal(requests[1].afterPresent, true)
})

test('跟随按睡眠、空闲、互动和赶路调速，暂停与隐藏时不补演，试演结束沿用跟随时钟', async () => {
  const { ui, time, click, requests, frames } = await preview({ independent: true })
  const control = ui.demo().three
  control.setActivity({ activity: 'sleep', id: 1 })
  click('toggle')
  await requests[0].finish()
  time.advance(1000)
  cadence(time, frames, 6)
  control.setActivity({ activity: 'idle', id: 2 })
  time.advance(1000)
  cadence(time, frames, 12)
  click('play')
  const count = frames.length
  control.setActivity({ activity: 'write', id: 3 })
  time.advance(10_000)
  assert.equal(frames.length, count)
  click('play')
  assert.deepEqual(frames.at(-1), frames[count - 1])
  time.advance(1000)
  cadence(time, frames, 30)
  const last = frames.at(-1)
  click('replay')
  assert.equal(frames.at(-1)[0], 0)
  cadence(time, frames, 60)
  click('replay')
  assert.deepEqual(frames.at(-1), last)
  ui.visible(false)
  const hiddenAt = frames.length
  control.setActivity({ activity: 'receive', id: 4 })
  time.advance(20_000)
  assert.equal(frames.length, hiddenAt)
  ui.visible(true)
  assert.deepEqual(frames.at(-1), last)
  cadence(time, frames, 60)
})

test('掉帧时按经过时间迈步，长卡顿限制单步跳跃，恢复顺畅后不追补漏帧', async () => {
  const { time, click, requests, frames } = await preview()
  let delay = 100
  time.requestAnimationFrame = fn => time.setTimeout(() => fn(time.now()), delay)
  click('toggle')
  await requests[0].finish()
  time.advance(900)
  assert.equal(frames.length, 10)
  assert.ok(Math.abs(frames.at(-1)[0] - .9) < .001)
  delay = 500
  time.advance(100)
  const count = frames.length, at = frames.at(-1)[0]
  time.advance(1000)
  assert.equal(frames.length, count + 2)
  assert.ok(Math.abs(frames.at(-1)[0] - at - .4) < .001)
  delay = 16
  time.advance(500)
  cadence(time, frames, 60)
})

test('桌面点选沿用原分享框，打开后暂停，选卡才交给外链替身，台灯、任务与消息照常更新', async () => {
  const { ui, time, els, click, key, mode, pick, panel, requests, frames, lights, history, opened } = await preview()
  click('toggle')
  await requests[0].finish()
  assert.deepEqual(history, [])
  const wasOn = ui.demo().lamp().on
  pick('lamp')
  assert.equal(ui.demo().lamp().on, !wasOn)
  assert.equal(lights.at(-1), !wasOn)
  click('lamp')
  assert.equal(lights.at(-1), wasOn)
  ui.send('ChatReply', { fish: '回来啦' })
  assert.equal(ui.text.textContent, '回来啦')
  ui.send('State', { state: 'translate' })
  pick('laptop')
  assert.equal(els['laptop-screen'].classList.contains('show'), true)
  assert.match(ui.screenParts.task.textContent, /译/)
  ui.send('TranslateDone')
  assert.equal(ui.stage.dataset.state, 'happy')
  pick('desk')
  await ui.settled()
  assert.equal(panel.open, true)
  assert.deepEqual(history, ['read'])
  assert.deepEqual(opened, [])
  const count = frames.length
  key('Escape')
  time.advance(60_000)
  assert.equal(mode(), 'ready')
  assert.equal(frames.length, count)
  const [item] = els['share-list'].children
  await item.listeners.click({ isTrusted: true, detail: 1 })
  assert.deepEqual(opened, [7])
  els['share-close'].listeners.click()
  time.advance(0)
  assert.deepEqual(history, ['read', 'close'])
  assert.deepEqual(frames.at(-1), frames[count - 1])
  time.advance(200)
  assert.ok(frames.at(-1)[0] > frames[count - 1][0])
  assert.deepEqual(ui.interactions, [])
})

async function waitingLamp() {
  const page = await preview()
  const room = page.ui.demo()
  page.ui.send('State', { state: 'sleep' })
  room.settle()
  assert.equal(room.tap('lamp'), 'story')
  assert.equal(room.lamp().story.phase, 'waiting')
  return { ...page, room }
}

for (const phase of ['等她起床', '按灯计时中', '按灯片播放中']) {
  test('原画睡眠开灯后' + phase + '进入预览，再次进退不会让她卡在书桌', async () => {
    const { room, ui, click, requests, time } = await waitingLamp()
    if (phase !== '等她起床') {
      time.advance(room.lamp().story.at - time.now())
      if (phase === '按灯计时中') {
        room.settle() // 跳过起床和走路片，走无视频的定时按灯路径。
      } else {
        for (const target of ['bed', 'desk']) {
          assert.equal(room.clipping().to, target)
          ui.clip.fire('canplay')
          ui.clip.fire('ended')
          time.advance(600)
        }
        ui.clip.fire('canplay')
        assert.equal(room.clipping().file, room.scene().lamp.toOff)
        assert.equal(room.clipping().phase, 'playing')
      }
      time.advance(250)
      assert.equal(room.errand().target, 'desk')
      assert.equal(room.place().anchor, 'desk')
    }
    assert.equal(room.lamp().on, true)
    const destinations = []
    for (let i = 0; i < 2; ++i) {
      click('toggle')
      await requests[i].finish()
      time.advance(i === 0 ? 50_000 : 100)
      destinations.push(room.behavior().destination)
      click('toggle')
      time.advance(100)
    }
    assert.equal(room.lamp().on, true)
    assert.equal(room.place().anchor, 'sleep')
    assert.deepEqual(destinations, ['sleep', 'sleep'], '原画的差事在预览中也不能继续赶路')
    ui.send('State', { state: 'idle' })
    time.advance(101_000)
    assert.equal(room.errand(), null)
    assert.equal(room.lamp().story, null)
    ui.send('Life', sampleLife(time.now(), { phase: 'day', kind: 'watch' }))
    room.settle()
    assert.equal(room.place().anchor, 'phone', '重新跟随看视频的作息')
  })
}

test('睡着后原画开灯，立体预览里关灯，跨过原候灯时间回去仍然熄灯', async () => {
  const { room, click, requests, time, lights } = await waitingLamp()
  click('toggle')
  await requests[0].finish()
  assert.equal(lights.at(-1), true)
  click('lamp')
  assert.equal(lights.at(-1), false)
  time.advance(50_000)
  click('toggle')
  time.advance(1000)
  assert.equal(room.lamp().on, false)
  assert.equal(room.lamp().story, null)
  assert.equal(room.errand(), null)
  assert.equal(room.place().anchor, 'sleep')
})

test('独立预览遵守减少动态效果，允许主动选帧，点桌面不读取聊天', async () => {
  const { ui, requests, frames, pick, els, panel, time } = await preview({ independent: true, reduced: true, search: '?v=3d&shot=close' })
  await requests[0].finish()
  assert.equal(requests[0].packaged, false)
  time.advance(60_000)
  assert.equal(frames.length, 1)
  const [at, shot] = frames[0]
  assert.ok(at >= 10)
  assert.equal(shot, 'close')
  const control = ui.demo().three
  assert.equal(control.seek(-1, 'side'), false)
  assert.equal(control.seek(2, 'invalid'), false)
  assert.equal(control.seek(6.9, 'side'), true)
  time.advance(4000)
  assert.deepEqual(frames.slice(1), [[6.9, 'side']])
  pick('desk')
  assert.equal(panel.open, false)
  assert.match(els['room3d-notice'].textContent, /不读取聊天/)
})

test('自主生活里戳她有台词和回应并计入互动，睡着连戳三下才醒，待三十秒后接着睡', async () => {
  const page = await preview({ following: true })
  const { ui, time, rendered, click, requests, activity, pick } = page
  click('toggle')
  await requests[0].finish()
  activity({ activity: 'idle' })
  time.advance(2000)
  pick('her')
  assert.equal(ui.text.textContent, '嘿嘿')
  assert.deepEqual(ui.interactions, ['poke'])
  activity({ activity: 'sleep' })
  const nap = until(time, rendered, f => f.gesture === 'bed', '应回床边打盹')
  time.advance(6000)
  pick('her')
  time.advance(1000)
  pick('her')
  assert.equal(ui.text.textContent, '唔……')
  time.advance(1000)
  assert.equal(rendered.at(-1).gesture, 'bed', '前两下叫不醒')
  pick('her')
  assert.equal(ui.text.textContent, '……叫我干嘛')
  until(time, rendered, f => f.gesture === 'stretch', '第三下应醒来伸懒腰', 3000)
  const from = rendered.length
  time.advance(15_000)
  assert.ok(rendered.slice(from).every(f => f.gesture !== 'bed' && !f.pose.moving), '醒来后先留在床边')
  until(time, rendered, f => f.gesture === 'bed', '作息仍在休息，应接着睡', 25_000)
  assert.ok(Math.hypot(rendered.at(-1).pose.x - nap.pose.x, rendered.at(-1).pose.z - nap.pose.z) < .003)
  assert.equal(ui.interactions.length, 4)
})

test('只跟随活动时也能叫醒，回信时戳她只说在回消息，翻译和画画不被打断', async () => {
  const { ui, time, rendered, click, requests, activity, pick } = await preview({ following: true })
  click('toggle')
  await requests[0].finish()
  click('life')
  activity({ activity: 'sleep' })
  time.advance(2000)
  assert.equal(rendered.at(-1).kind, 'sleep')
  for (let i = 0; i < 3; i++) { pick('her'); time.advance(500) }
  assert.equal(rendered.at(-1).kind, 'idle', '叫醒后先睁眼站着')
  time.advance(32_000)
  assert.equal(rendered.at(-1).kind, 'sleep')
  activity({ activity: 'idle', chat: { id: 5, stage: 'write' } })
  time.advance(2000)
  assert.equal(rendered.at(-1).kind, 'write')
  pick('her')
  assert.equal(ui.text.textContent, '等下，在回你消息呢')
  time.advance(200)
  assert.equal(rendered.at(-1).kind, 'write')
  activity({ activity: 'idle', jobId: 9 })
  time.advance(2000)
  const { kind, id } = rendered.at(-1)
  pick('her')
  time.advance(200)
  assert.deepEqual([rendered.at(-1).kind, rendered.at(-1).id], [kind, id])
  activity({ activity: 'idle' })
  time.advance(2000)
  click('replay')
  time.advance(200)
  assert.equal(rendered.at(-1).kind, 'drawing')
  pick('her')
  time.advance(200)
  assert.equal(rendered.at(-1).kind, 'drawing')
})

test('右键她显示成长条，没有数据时说明，右键别处不出现', async () => {
  const { ui, time, els, click, requests, pick } = await preview()
  click('toggle')
  await requests[0].finish()
  const menu = () => els['room3d-view'].listeners.contextmenu({ clientX: 20, clientY: 30, preventDefault() {} })
  pick(null)
  menu()
  assert.equal(els['room3d-notice'].textContent, '')
  pick('her')
  menu()
  assert.match(els['room3d-notice'].textContent, /成长记录/)
  ui.send('Growth', sampleGrowth())
  pick(null)
  menu()
  assert.equal(ui.growth.classList.contains('show'), false)
  pick('her')
  menu()
  assert.equal(ui.growth.classList.contains('show'), true)
  time.advance(9000)
  assert.equal(ui.growth.classList.contains('show'), false)
})
