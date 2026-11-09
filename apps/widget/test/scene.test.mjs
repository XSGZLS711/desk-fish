import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {
  SCENE_FILE, WALK_SPEED, HOME, ROAM_TARGETS, ROAM_DELAY_MS, ROAM_STAY_MS, READING_MS, REPLY_MS, HANDOFF_MS, FADE_MS,
  parseScene, sceneSpriteNames, spriteCandidates, missingSprites, depth, heightAt, anchorHeight, onWalkGraph, planPath,
  walkDurationMs, walkPosition, clipPolygon, isSeated, poseFor,
  createBehavior, behaviorStep, destinationFor, nextWakeAt, roamDelay, roamStay, roamTargets,
  SCENE_DIR, DEFAULT_ANIMATIONS, Z_FLAT, Z_BASE, sceneComponentImages, missingComponentImages, componentSrc, backdropSrc,
  standPoint, zIndexFor, thingOrder, componentImages, nextSeatAction, standingSprite,
  SPOT, WALK_RAMP_MS, WANDER_STAY_MS, FLOOR_CLEARANCE, onFloor, pointInPolygon, planFloorPath, randomSpot, withSpot, roundCorners,
  walkDistanceAt, walkSpeedAt, walkMotion,
} from '../room/lib/scene.mjs'
import { here, read, renderer, main, roomRenderer, CLASSIC_SCENE } from './harness.mjs'

// 房间场景只有一种：组件化的 assets/room2/scene2.json。前半测纯函数，后面是房间页（room/room.js 在替身里跑）和主进程。
const raw2 = () => JSON.parse(read(CLASSIC_SCENE)) // 旧的整套场景，见 harness 的 CLASSIC_SCENE
const scene2 = parseScene(raw2())
// 没有 floor 的同一个场景：走廊寻路、出门只去那几个地方（旧场景的行为，代码还留着）
const corridor2 = parseScene((() => { const j = raw2(); delete j.floor; return j })())
const at = (p) => [p.x, p.y]
const exists = (p) => existsSync(path.join(here, p))
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} ≠ ${b}`)
const polylineLength = (pts) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0)

// ───────── 近大远小 ─────────

test('depth is far at floorFar, near at floorNear, linear in between and clamped outside', () => {
  const { floorFar, floorNear, far, near } = scene2.depth
  close(depth(scene2, floorFar), far)
  close(depth(scene2, floorNear), near)
  close(depth(scene2, (floorFar + floorNear) / 2), (far + near) / 2)
  close(depth(scene2, floorFar - 500), far, '上面夹住')
  close(depth(scene2, floorNear + 500), near, '下面夹住')
  close(heightAt(scene2, floorNear), scene2.baseHeight)
  assert.ok(heightAt(scene2, 620) < heightAt(scene2, 900), '远处比近处小')
  assert.equal(anchorHeight(scene2, { y: 700, heightPx: 310 }), 310, 'heightPx 优先')
  close(anchorHeight(scene2, scene2.anchors.window), scene2.baseHeight * depth(scene2, scene2.anchors.window.y), '没写 heightPx 按 depth')
  assert.ok(anchorHeight(scene2, scene2.anchors.front) < heightAt(scene2, scene2.anchors.front.y), '坐着抱膝比站着矮')
  assert.ok(anchorHeight(scene2, scene2.anchors.bookshelf) < heightAt(scene2, scene2.anchors.bookshelf.y), '坐着看书比站着矮')
})

// ───────── 路径规划 / 走动插值 ─────────

test('planPath from a point mid-walk projects onto the nearest corridor segment and continues from there', () => {
  const [a, b] = [corridor2.walk.corridor[1], corridor2.walk.corridor[2]]
  const mid = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }
  // 正好站在走廊上：第一个点就是自己
  const onCorridor = planPath(corridor2, mid, 'desk')
  assert.deepEqual(at(onCorridor.points[0]), [mid.x, mid.y])
  assert.ok([a, b].some(([x, y]) => onCorridor.points[1].x === x && onCorridor.points[1].y === y), '下一个点是这段走廊的端点')
  close(onCorridor.length, polylineLength(onCorridor.points))
  // 离走廊一点：先走到投影点再上路，长度加上这段
  const offAt = { x: mid.x, y: mid.y + 40 }
  const off = planPath(corridor2, offAt, 'bookshelf')
  assert.deepEqual(at(off.points[0]), [offAt.x, offAt.y])
  assert.ok(onWalkGraph(corridor2, at(off.points[1])), '第二个点是走廊上的投影点')
  for (const p of off.points.slice(1)) assert.ok(onWalkGraph(corridor2, at(p)))
  close(off.length, polylineLength(off.points))
  assert.deepEqual(at(off.points.at(-1)), at(standPoint(corridor2, 'bookshelf')))
  assert.throws(() => planPath(corridor2, 'bed', 'attic'), /没有这个锚点/)
  assert.throws(() => planPath(corridor2, { x: 'a' }, 'bed'), /出发点 x 要是数字/)
})

test('walkPosition moves at WALK_SPEED, scales height by depth and faces the horizontal direction of travel', () => {
  const route = planPath(corridor2, 'bed', 'desk')
  const total = polylineLength(route.points)
  const start = walkPosition(corridor2, route, 0)
  assert.deepEqual([start.x, start.y, start.done, start.progress], [...at(standPoint(corridor2, 'bed')), false, 0])
  close(start.height, heightAt(corridor2, start.y))
  const after1s = walkPosition(corridor2, route, 1000)
  close(after1s.progress * total, WALK_SPEED, '1 秒走 180 像素')
  close(after1s.height, heightAt(corridor2, after1s.y), '高度随脚底 y')
  const ms = walkDurationMs(route.length)
  close(ms, (route.length / WALK_SPEED) * 1000)
  assert.equal(walkPosition(corridor2, route, ms / 2).facing, -1, '书桌在床左边：往左走')
  const end = walkPosition(corridor2, route, ms + 1)
  assert.deepEqual([end.x, end.y, end.done, end.progress], [...at(standPoint(corridor2, 'desk')), true, 1])
  assert.equal(end.height, heightAt(corridor2, end.y))
  const back = planPath(corridor2, 'desk', 'bed')
  assert.equal(walkPosition(corridor2, back, walkDurationMs(back.length) / 2).facing, 1, '回床：往右走')
  // 竖直的第一段沿用 initialFacing
  const [top, bottom] = [corridor2.walk.corridor[0], corridor2.walk.corridor[1]]
  assert.equal(top[0], bottom[0], '走廊第一段是竖直的')
  const up = planPath(corridor2, { x: top[0], y: (top[1] + bottom[1]) / 2 }, 'rug')
  assert.equal(walkPosition(corridor2, up, 10, WALK_SPEED, -1).facing, -1)
  // 原地：立刻 done
  assert.equal(walkPosition(corridor2, planPath(corridor2, 'bed', 'bed'), 0).done, true)
  assert.equal(walkDurationMs(0), 0)
})

test('clipPolygon turns a polygon into a percentage clip-path (rain stays inside the window)', () => {
  assert.equal(clipPolygon([[0, 0], [768, 0], [768, 512]], 1536, 1024), 'polygon(0% 0%, 50% 0%, 50% 50%)')
  assert.equal(clipPolygon([[1, 3]], 3, 7), 'polygon(33.33% 42.86%)')
})

// ───────── 姿势 ─────────

test('poseFor: handoff > happy > anchor sprite > state image; seated poses are sit-* and hug-*', () => {
  assert.equal(poseFor({ state: 'idle', anchor: scene2.anchors.bookshelf }), 'sit-read')
  assert.equal(poseFor({ state: 'sleep', anchor: { sprite: 'lie-sleep' } }), 'lie-sleep')
  assert.equal(poseFor({ state: 'happy', anchor: scene2.anchors.bookshelf }), 'happy')
  assert.equal(poseFor({ state: 'idle', handoff: true, anchor: scene2.anchors.window }), 'done')
  assert.equal(poseFor({ state: 'sleep', anchor: null }), 'sleep')
  assert.equal(poseFor({ state: 'translate' }), 'write')
  assert.equal(poseFor({ state: 'nope' }), 'idle')
  assert.equal(poseFor(), 'idle')
  for (const name of ['sit-edge', 'sit-back', 'sit-read', 'hug-knees', 'sit-phone']) assert.ok(isSeated(name), name)
  for (const name of ['lie-sleep', 'lie-phone', 'stand-back-up', 'walk-1', 'sit', undefined]) assert.ok(!isSeated(name), String(name))
  assert.deepEqual(spriteCandidates('sit-edge'), ['../assets/sprites-room2/sit-edge.png', '../assets/sprites-anim/sit-edge.png', '../assets/sprites-v2/sit-edge.png', '../assets/sprites-room/sit-edge.png'])
})

// ───────── 行为状态机 ─────────

test('behaviour: state → destination, happy stays put, sleep/desk cancel roaming', () => {
  const rnd = () => 0 // 最短间隔
  let b = createBehavior(0, rnd)
  assert.equal(b.destination, HOME)
  assert.equal(b.nextRoamAt, ROAM_DELAY_MS[0])
  b = behaviorStep(b, { type: 'state', state: 'sleep' }, 1000, rnd)
  assert.equal(b.destination, 'sleep')
  b = behaviorStep(b, { type: 'state', state: 'watch' }, 2000, rnd)
  assert.equal(b.destination, 'desk')
  b = behaviorStep(b, { type: 'state', state: 'translate' }, 3000, rnd)
  assert.equal(b.destination, 'desk')
  b = behaviorStep(b, { type: 'state', state: 'happy' }, 4000, rnd)
  assert.equal(b.destination, 'desk', 'happy 原地不动')
  b = behaviorStep(b, { type: 'state', state: 'idle' }, 5000, rnd)
  assert.equal(b.destination, HOME)
  assert.equal(b.nextRoamAt, 5000 + ROAM_DELAY_MS[0], '刚回到 idle 重新计时，不会马上出门')
  b = behaviorStep(b, { type: 'state', state: 'offline' }, 6000, rnd)
  assert.equal(b.destination, HOME)
  b = behaviorStep(b, { type: 'state', state: 'wait' }, 7000, rnd)
  assert.equal(b.destination, HOME, 'wait 只是角标')
  assert.equal(destinationFor({ state: 'happy' }), HOME, '没有上一个目的地时回床')
})

test('behaviour: a message sends her to the phone, the reply sends her back, reading times out after a minute', () => {
  const rnd = () => 0.5
  let b = createBehavior(0, rnd)
  b = behaviorStep(b, { type: 'state', state: 'watch' }, 0, rnd)
  b = behaviorStep(b, { type: 'incoming' }, 1000, rnd)
  assert.equal(b.destination, 'phone')
  assert.equal(b.readingUntil, 1000 + READING_MS)
  b = behaviorStep(b, { type: 'state', state: 'watch', badge: true }, 5000, rnd)
  assert.equal(b.destination, 'phone', '轮询不打断看手机')
  b = behaviorStep(b, { type: 'reply' }, 9000, rnd)
  assert.equal(b.reading, false)
  assert.equal(b.destination, 'desk', '回复到了回原来的位置')
  assert.equal(b.replyUntil, 9000 + REPLY_MS)
  assert.equal(nextWakeAt(b), 9000 + REPLY_MS)
  b = behaviorStep(b, { type: 'tick' }, 9000 + REPLY_MS, rnd)
  assert.equal(b.replyUntil, null)
  // 超时：一分钟没回复就放下手机
  b = behaviorStep(b, { type: 'state', state: 'idle' }, 20_000, rnd)
  b = behaviorStep(b, { type: 'incoming' }, 21_000, rnd)
  assert.equal(nextWakeAt(b), 21_000 + READING_MS)
  b = behaviorStep(b, { type: 'tick' }, 21_000 + READING_MS - 1, rnd)
  assert.equal(b.destination, 'phone')
  b = behaviorStep(b, { type: 'tick' }, 21_000 + READING_MS, rnd)
  assert.equal(b.destination, HOME)
  assert.equal(b.reading, false)
  // 看手机期间不出门，睡觉也要等看完
  b = behaviorStep(b, { type: 'incoming' }, 100_000, rnd)
  b = behaviorStep(b, { type: 'state', state: 'sleep' }, 100_500, rnd)
  assert.equal(b.destination, 'phone')
  b = behaviorStep(b, { type: 'reply' }, 101_000, rnd)
  assert.equal(b.destination, 'sleep')
})

test('behaviour: idle roaming every 2–5 minutes to front/window/bookshelf/rug for 1–2 minutes, then back to bed, never twice in a row', () => {
  const picks = []
  let seed = 0
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  let b = createBehavior(0, rnd, roamTargets(corridor2))
  assert.ok(b.nextRoamAt >= ROAM_DELAY_MS[0] && b.nextRoamAt <= ROAM_DELAY_MS[1])
  assert.equal(nextWakeAt(b), b.nextRoamAt)
  let now = 0
  for (let i = 0; i < 12; i++) {
    now = nextWakeAt(b)
    b = behaviorStep(b, { type: 'tick' }, now, rnd)
    assert.ok(ROAM_TARGETS.includes(b.roam), `出门去 ${b.roam}`)
    assert.equal(b.destination, b.roam)
    assert.ok(b.roamUntil - now >= ROAM_STAY_MS[0] && b.roamUntil - now <= ROAM_STAY_MS[1], '待 1–2 分钟')
    picks.push(b.roam)
    const tooEarly = behaviorStep(b, { type: 'tick' }, b.roamUntil - 1, rnd)
    assert.equal(tooEarly.destination, b.roam, '没到时间不回')
    now = b.roamUntil
    b = behaviorStep(b, { type: 'tick' }, now, rnd)
    assert.equal(b.destination, HOME, '时间到回床')
    assert.ok(b.nextRoamAt - now >= ROAM_DELAY_MS[0] && b.nextRoamAt - now <= ROAM_DELAY_MS[1], '下次 2–5 分钟后')
  }
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i], picks[i - 1])
  assert.ok(new Set(picks).size >= 3, '至少去过三个地方')
  // 出门时来了消息：先看手机，之后不再接着逛
  b = behaviorStep(b, { type: 'tick' }, nextWakeAt(b), rnd)
  assert.ok(b.roam)
  b = behaviorStep(b, { type: 'incoming' }, nextWakeAt(b) - 10, rnd)
  assert.equal(b.roam, null)
  assert.equal(b.destination, 'phone')
  // 演示/截图：指定去哪、待多久
  b = behaviorStep(b, { type: 'reply' }, 1e6, rnd)
  b = behaviorStep(b, { type: 'roam', target: 'window', stayMs: 5000 }, 1e6, rnd)
  assert.equal(b.destination, 'window')
  assert.equal(b.roamUntil, 1e6 + 5000)
  b = behaviorStep(b, { type: 'roam', target: null }, 1e6 + 1, rnd)
  assert.equal(b.destination, HOME)
  // 睡着了就不出门
  b = behaviorStep(b, { type: 'state', state: 'sleep' }, 2e6, rnd)
  assert.equal(nextWakeAt(b), null)
  for (const r of [0, 1]) {
    assert.ok(roamDelay(() => r) === ROAM_DELAY_MS[r] && roamStay(() => r) === ROAM_STAY_MS[r])
  }
})

// ───────── 主进程 ─────────

function mainWithRoom(ui, argv) {
  const app = main(ui, argv)
  app.run(`
    stored = { x: 600, y: 200, mode: 'compact', room: { x: 50, y: 60, width: 1000, height: 700 } }
    realRead = fs.readFileSync
    fs.readFileSync = (file, ...rest) => String(file).endsWith('widget.json') ? JSON.stringify(stored) : realRead(file, ...rest)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
    screen = {
      on() {},
      getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }],
      getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }),
      getDisplayMatching: () => ({ workArea: { x: 0, y: 25, width: 1280, height: 807 } }),
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    }
    win.getPosition = () => [600, 200]
    tray = null
  `)
  return app
}

test('main: clicking her opens the room window, which remembers its bounds and only hides on close', () => {
  const ui = renderer(), app = mainWithRoom(ui)
  app.run('floating = initialPosition()')
  assert.deepEqual(JSON.parse(JSON.stringify(app.run('roomBounds'))), { x: 50, y: 60, width: 1000, height: 700 })
  assert.equal(app.windows.length, 0)
  app.handlers['fish:open-room']()
  assert.equal(app.windows.length, 1)
  const room = app.windows[0]
  assert.deepEqual(room.bounds, { x: 50, y: 60, width: 1000, height: 700 }, '用记住的大小位置')
  assert.equal(room.options.frame, undefined, '普通窗口，有标题栏')
  assert.equal(room.options.transparent, undefined)
  assert.ok(!('resizable' in room.options) || room.options.resizable !== false, '可缩放')
  assert.equal(room.options.title, '啾啾的房间')
  assert.ok(room.loaded.file.endsWith(path.join('room', 'index.html')))
  assert.equal(room.loaded.options, undefined)
  assert.ok(room.options.webPreferences.preload.endsWith('preload.cjs'), '同一个 preload')
  assert.equal(room.options.webPreferences.contextIsolation, true)
  room.emit('ready-to-show')
  assert.equal(room.visible, true)
  // 关闭只是隐藏
  const event = room.close()
  assert.equal(event.prevented, true)
  assert.equal(room.visible, false)
  assert.equal(room.destroyed, false)
  app.handlers['fish:open-room']()
  assert.equal(app.windows.length, 1, '再开不新建')
  assert.equal(room.visible, true)
  // 大小位置存进 widget.json 的 room 字段
  room.setBounds({ x: 10, y: 20, width: 800, height: 500 })
  room.emit('resize')
  ui.time.advance(500)
  assert.deepEqual(JSON.parse(JSON.stringify(app.run('stored'))), { x: 600, y: 200, room: { x: 10, y: 20, width: 800, height: 500 } }, '旧文件里的 mode 不再写回去')
  // 退出时才真的关
  app.appHandlers['before-quit']()
  assert.equal(room.close().prevented, false)
  assert.equal(room.destroyed, true)
  assert.equal(app.run('roomWin'), null)
  // 记住的位置不在任何屏幕上：放主屏中间
  app.run('roomBounds = { x: 9000, y: 9000, width: 500, height: 400 }')
  assert.deepEqual(JSON.parse(JSON.stringify(app.run('initialRoomBounds()'))), { x: 160, y: 109, width: 960, height: 640 })
})

test('main: 房间显示时挂件藏起来，关房间再出来；手动显示过就不再替用户做主', () => {
  const ui = renderer(), app = mainWithRoom(ui)
  app.run(`
    win.visible = true
    win.isVisible = () => win.visible
    win.hide = () => { win.visible = false }
    win.showInactive = () => { win.visible = true }
  `)
  app.handlers['fish:open-room']()
  const room = app.windows[0]
  room.emit('show')
  assert.equal(app.run('win.visible'), false, '房间一显示，挂件藏起来')
  assert.equal(app.run('hiddenForRoom'), true)
  room.emit('hide')
  assert.equal(app.run('win.visible'), true, '房间藏起来（关闭就是藏），挂件回来')
  assert.equal(app.run('hiddenForRoom'), false)
  // 房间开着时用户在托盘里手动显示了挂件：关房间不再动它
  room.emit('show')
  assert.equal(app.run('win.visible'), false)
  app.run('toggleWindow()')
  assert.equal(app.run('win.visible'), true)
  assert.equal(app.run('hiddenForRoom'), false)
  room.emit('hide')
  assert.equal(app.run('win.visible'), true)
  // 用户本来就把挂件藏着：开房间、关房间都不碰它
  app.run('win.visible = false')
  room.emit('show')
  assert.equal(app.run('hiddenForRoom'), false)
  room.emit('hide')
  assert.equal(app.run('win.visible'), false, '不是房间藏的，不替用户显示')
  // 真关掉（退出时）也按藏起来算
  app.run('win.visible = true')
  room.emit('show')
  assert.equal(app.run('win.visible'), false)
  app.appHandlers['before-quit']()
  room.close()
  assert.equal(app.run('win.visible'), true)
})

test('main: send() reaches both windows after room:ready, scene-config serves the validated scene, tray has 打开房间', async () => {
  const ui = renderer(), app = mainWithRoom(ui)
  app.handlers['fish:open-room']()
  const room = app.windows[0]
  app.run("bubble('你好', 1000)")
  assert.equal(ui.text.textContent, '你好', '挂件窗口收到')
  assert.deepEqual(room.sent, [], '房间页还没 ready 不发')
  app.handlers['room:ready']({}, { hasScene: true, hasSprites: true })
  assert.ok(app.logs.some((s) => s.includes('[room] 房间页就绪')))
  assert.ok(room.sent.some(([ch]) => ch === 'fish:state'), 'ready 后立刻推一次状态')
  app.run("bubble('再来', 1000)")
  const plain = (v) => JSON.parse(JSON.stringify(v)) // vm 那边的对象原型不同，比内容
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:bubble', { text: '再来', ms: 1000 }])
  app.run("chatIncoming({ demo: true })")
  assert.ok(room.sent.some(([ch]) => ch === 'fish:chat-incoming'))
  assert.ok(ui.body.classList.contains('reading'), '挂件也收到')
  app.run("chatReply({ fish: '收到' })")
  assert.deepEqual(plain(room.sent.at(-1)), ['fish:chat-reply', { fish: '收到' }])
  for (const channel of ['fish:writing-phase', 'fish:translate-done']) { app.run(`send('${channel}', { stage: 'x' })`); assert.equal(room.sent.at(-1)[0], channel) }
  const config = await app.handlers['fish:scene-config']()
  assert.equal(config.scene.width, 1536)
  assert.equal(config.scene.version, 2, '给 scene2.json')
  assert.equal(config.scene.anchors.bed.composite, 'poses/bed', '提交的场景：床沿是首尾帧片子的姿势图')
  assert.equal(config.error, null)
  assert.equal(config.sprites['sit-edge'], 'assets/sprites-room2/sit-edge.png')
  assert.equal(config.sprites['walk-1'], 'assets/sprites-anim/walk-1.png')
  assert.equal(config.sprites.happy, 'assets/sprites-v2/happy.png')
  app.run("fs.readFileSync = () => '{ nope'")
  const broken = await app.handlers['fish:scene-config']()
  assert.equal(broken.scene, null)
  assert.match(broken.error, /读 assets\/room2\/scene2\.json 失败/)
  const source = read('main.mjs')
  assert.match(source, /label: .*打开房间/)
  assert.match(source, /'打开 DSH', click: openDsh/)
  assert.match(source, /ROOM_SHOTS/)
  for (const name of ['room-bed', 'room-desk', 'room-sleep', 'room-phone', 'room-reply', 'room-walking', 'room-rug']) assert.ok(source.includes(`'${name}'`), name)
  assert.match(source, /window\.roomDemo\.roam\(/, 'room-rug 让她去地毯')
})

test('main: --smoke also opens a hidden room window and waits for room:ready with hasScene; --room-demo loads ?demo=1', async () => {
  const ui = renderer(), app = mainWithRoom(ui, ['electron', '.', '--smoke'])
  app.run('loadTranslator = async () => ({ fake: true })')
  const ready = app.onceHandlers['fish:ready']({}, { hasFish: true })
  await new Promise(setImmediate)
  assert.equal(app.windows.length, 1)
  assert.equal(app.windows[0].options.show, false)
  app.windows[0].emit('ready-to-show')
  assert.equal(app.windows[0].visible, false, 'smoke 时房间窗口不显示')
  assert.deepEqual(app.exits, [])
  app.handlers['room:ready']({}, { hasScene: true, hasSprites: true, scene: 'v2' })
  await ready
  assert.deepEqual(app.exits, [0])
  assert.ok(app.logs.includes('smoke ok'))
  assert.ok(app.logs.some((s) => s.includes('房间=有')))
  // 房间页读不到 scene.json：smoke 失败
  const bad = renderer(), badApp = mainWithRoom(bad, ['electron', '.', '--smoke'])
  const badReady = badApp.onceHandlers['fish:ready']({}, { hasFish: true })
  await new Promise(setImmediate)
  badApp.handlers['room:ready']({}, { hasScene: false })
  await badReady
  assert.deepEqual(badApp.exits, [1])
  assert.ok(badApp.logs.some((s) => s.includes('smoke fail') && s.includes('scene2.json')))
  // 挂件 sprite 没加载出来：失败
  const noFish = renderer(), noFishApp = mainWithRoom(noFish, ['electron', '.', '--smoke'])
  await noFishApp.onceHandlers['fish:ready']({}, { hasFish: false })
  assert.deepEqual(noFishApp.exits, [1])
  assert.ok(noFishApp.logs.some((s) => s.includes('smoke fail') && s.includes('sprite')))
  assert.equal(noFishApp.windows.length, 0, '没画出鱼就不开房间')
  // 房间页报的场景格式不是 v2：也算失败
  const old = renderer(), oldApp = mainWithRoom(old, ['electron', '.', '--smoke'])
  const oldReady = oldApp.onceHandlers['fish:ready']({}, { hasFish: true })
  await new Promise(setImmediate)
  oldApp.handlers['room:ready']({}, { hasScene: true, scene: 'v1' })
  await oldReady
  assert.deepEqual(oldApp.exits, [1])
  assert.ok(oldApp.logs.some((s) => s.includes('smoke fail') && s.includes('v1')))
  // --room-demo
  const demoUi = renderer(), demo = mainWithRoom(demoUi, ['electron', '.', '--room-demo'])
  demo.run("openRoom({ demo: true })")
  assert.deepEqual(JSON.parse(JSON.stringify(demo.windows[0].loaded.options)), { query: { demo: '1' } })
  demo.run('rendererReady = true; pollTimer = null; startPolling()')
  assert.equal(demo.run('pollTimer'), null, '演示时不轮询')
})

test('preload exposes openRoom, sceneConfig and roomReady; room page files exist and keep the layer order', () => {
  let api
  vm.runInNewContext(read('preload.cjs'), {
    require: () => ({ contextBridge: { exposeInMainWorld: (_name, value) => { api = value } }, ipcRenderer: { on() {}, removeListener() {}, send() {}, invoke() {} } }),
  })
  for (const method of ['openRoom', 'sceneConfig', 'roomReady']) assert.equal(typeof api[method], 'function', method)
  const preload = read('preload.cjs')
  assert.match(preload, /openRoom: \(\) => ipcRenderer\.send\('fish:open-room'\)/)
  assert.match(preload, /roomReady: \(info\) => ipcRenderer\.send\('room:ready', info \?\? \{\}\)/)
  const html = read('room/index.html')
  const order = ['<img id="bg"', '<div id="things"', '<div id="actor"', '<div id="ambient"', '<div id="night"', '<div id="bubble"']
  const positions = order.map((token) => html.indexOf(token))
  assert.ok(positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1])), '壳子 → 家具组件 → 人物 → 环境 → 暗蓝层 → 气泡')
  assert.match(html, /<img id="bg" src="\.\.\/assets\/room2\/shell\.png"/, '先显示壳子')
  assert.doesNotMatch(html, /occluders/)
  assert.match(preload, /sceneConfig: \(\) => ipcRenderer\.invoke\('fish:scene-config'\)/)
  assert.match(html, /<script src="room\.js" type="module">/)
  assert.doesNotMatch(html.replace(/<!--[\s\S]*?-->/g, ''), /debug|调试/i, '页面上没有调试文字（注释不算）')
  const css = read('room/room.css')
  for (const token of ['.thing .layer', 'scale(var(--s, 1))', '#stage.v2 #actor.away', '#stage.lamp-off .thing[data-name="desk"]', 'z-index: var(--z', 'transform: translate(-50%, -50%) scale(var(--scale))', 'object-position: 50% 100%', 'clip-path', 'prefers-reduced-motion', 'grayscale(1)', 'radial-gradient', '#rain i', '#steam i', 'opacity var(--fade-ms)']) assert.ok(css.includes(token), `room.css 缺 ${token}`)
  assert.equal(FADE_MS, 400)
  assert.match(read('room/room.js'), /requestAnimationFrame/)
  assert.match(read('renderer.js'), /api\.openRoom/)
})

// ───────────────────────── scene2.json、组件和合成图 ─────────────────────────

test('v2: scene2.json parses, every component/composite image and sprite exists, anchors reference real components', () => {
  assert.equal(scene2.version, 2)
  assert.equal(SCENE_FILE, 'assets/room2/scene2.json')
  assert.equal(scene2.shell, 'shell.png')
  assert.ok(exists(`${SCENE_DIR}/${scene2.shell}`), '壳子在仓库里')
  assert.equal(backdropSrc(scene2), '../assets/room2/shell.png')
  assert.deepEqual(scene2.components.map((c) => c.name).sort(), ['bed', 'desk', 'rug'])
  assert.deepEqual(sceneComponentImages(scene2).sort(), ['bed-empty', 'bed-phone', 'bed-sit', 'bed-sleep', 'desk-empty', 'desk-sit', 'rug-empty', 'rug-read'])
  assert.deepEqual(missingComponentImages(scene2, exists), [], '空家具和合成图都在 assets/room2/')
  assert.deepEqual(missingSprites(scene2, exists), [], '普通锚点的 sprite、走路/坐下帧、状态图都找得到')
  assert.equal(componentSrc('bed-sit'), '../assets/room2/bed-sit.png')
  assert.deepEqual(Object.keys(scene2.anchors).sort(), ['bed', 'bookshelf', 'desk', 'front', 'phone', 'rug', 'sleep', 'spot', 'window'], '有 floor：多一个自由走动用的 spot')
  for (const [name, a] of Object.entries(scene2.anchors)) {
    if (a.spot) continue
    if (a.composite) {
      assert.ok(scene2.components.some((c) => c.name === a.component), `${name} 引用的组件 ${a.component} 存在`)
      assert.ok(a.compositeScale > 0)
      assert.equal(a.sprite, undefined)
    } else assert.ok(a.sprite, `${name} 没有合成图就要有 sprite`)
  }
  const bedJson = raw2().anchors.bed
  assert.deepEqual({ ...scene2.anchors.bed }, { x: bedJson.x, y: bedJson.y, flat: false, component: 'bed', composite: 'bed-sit', compositeScale: bedJson.compositeScale })
  assert.deepEqual(['bed', 'sleep', 'phone'].map((n) => scene2.anchors[n].composite), ['bed-sit', 'bed-sleep', 'bed-phone'])
  assert.equal(scene2.anchors.desk.composite, 'desk-sit')
  assert.equal(scene2.anchors.rug.composite, 'rug-read')
  assert.equal(scene2.anchors.rug.flat, true)
  assert.deepEqual(roamTargets(scene2), ['front', 'window', 'bookshelf', 'rug', SPOT])
  assert.deepEqual(roamTargets(corridor2), ['front', 'window', 'bookshelf', 'rug'], '没有 floor：没有 spot')
  assert.deepEqual(scene2.animations, JSON.parse(JSON.stringify(DEFAULT_ANIMATIONS)), '没写 animations 时用 walk-1..4 / sit-1..4')
  assert.equal(standingSprite(scene2), 'sit-1', 'sit 第一帧是站姿')
  assert.ok(scene2.ambient.window && scene2.ambient.lamp && !scene2.ambient.mug)
  assert.ok(!('occluders' in scene2) && !('image' in scene2), '没有旧版的遮挡多边形和背景画')
  assert.ok(!('comment' in scene2.components[0]) && !('comment' in scene2.anchors.bed), 'comment 字段被去掉')
})

test('v2 (no floor): corridor and spurs are connected; composite anchors stop at the spur end and never walk into the furniture', () => {
  for (const [name, spur] of Object.entries(corridor2.walk.spurs)) assert.ok(corridor2.walk.corridor.some(([x, y]) => x === spur[0][0] && y === spur[0][1]), `${name} 的支路接在走廊上`)
  const names = Object.keys(corridor2.anchors)
  for (const from of names) for (const to of names) {
    const r = planPath(corridor2, from, to)
    assert.deepEqual(at(r.points[0]), at(standPoint(corridor2, from)), `${from}→${to} 从站位出发`)
    assert.deepEqual(at(r.points.at(-1)), at(standPoint(corridor2, to)), `${from}→${to} 停在站位`)
    close(r.length, polylineLength(r.points))
    for (const p of r.points) assert.ok(onWalkGraph(corridor2, at(p)), `${from}→${to} 经过 ${p.x},${p.y}`)
  }
  const spurEnd = (name) => { const p = corridor2.walk.spurs[name].at(-1); return { x: p[0], y: p[1] } }
  for (const [name, a] of Object.entries(corridor2.anchors)) {
    if (a.composite) assert.deepEqual(standPoint(corridor2, name), spurEnd(name), `${name} 的站位是支路末端，不是家具的底边中点`)
    else assert.deepEqual(standPoint(corridor2, name), { x: a.x, y: a.y }, `${name} 普通锚点站在锚点上`)
  }
  assert.notDeepEqual(standPoint(corridor2, 'bed'), { x: corridor2.anchors.bed.x, y: corridor2.anchors.bed.y })
  assert.deepEqual(standPoint(corridor2, 'sleep'), standPoint(corridor2, 'bed'))
  assert.deepEqual(standPoint(corridor2, 'phone'), standPoint(corridor2, 'bed'))
  assert.equal(standPoint(corridor2, 'attic'), null)
  assert.equal(planPath(corridor2, 'bed', 'sleep').length, 0, '床上换姿势不用走')
  const route = planPath(corridor2, 'bed', 'desk')
  const corridorKeys = new Set(corridor2.walk.corridor.map(([x, y]) => `${x},${y}`))
  assert.ok(route.points.slice(1, -1).some((p) => corridorKeys.has(`${p.x},${p.y}`)), '床到书桌走走廊')
  for (const from of names) for (const to of names) {
    for (const p of planPath(corridor2, from, to).points) {
      for (const a of Object.values(corridor2.anchors)) if (a.composite) assert.ok(!(p.x === a.x && p.y === a.y), `${from}→${to} 不会走进 ${a.component} 的底边中点`)
    }
  }
  // 没有支路的合成图锚点：站在最近的走廊点
  const json = raw2()
  delete json.walk.spurs.rug
  const rug = json.anchors.rug
  const nearest = json.walk.corridor.reduce((best, c) => (Math.hypot(c[0] - rug.x, c[1] - rug.y) < Math.hypot(best[0] - rug.x, best[1] - rug.y) ? c : best))
  assert.deepEqual(standPoint(parseScene(json), 'rug'), { x: nearest[0], y: nearest[1] })
})

test('v2: parseScene rejects bad component scenes with Chinese messages', () => {
  const bad = (mutate, pattern) => {
    const json = raw2()
    mutate(json)
    assert.throws(() => parseScene(json), pattern)
  }
  bad((j) => { delete j.shell }, /缺 shell/)
  bad((j) => { j.components = [] }, /components 是空的/)
  bad((j) => { delete j.components[0].name }, /组件 0 缺 name/)
  bad((j) => { j.components[1].name = j.components[0].name }, new RegExp(`组件 ${raw2().components[0].name} 重名`))
  bad((j) => { delete j.components.find((c) => c.name === 'bed').image }, /组件 bed 缺 image/)
  bad((j) => { j.components.find((c) => c.name === 'bed').scale = 0 }, /组件 bed 的 scale 要是正数/)
  bad((j) => { j.anchors.bed.component = 'sofa' }, /锚点 bed 的 component 引用了不存在的组件 "sofa"/)
  bad((j) => { delete j.anchors.bed.component }, /锚点 bed 有 composite 但缺 component/)
  bad((j) => { j.anchors.bed.compositeScale = -1 }, /锚点 bed 的 compositeScale 要是正数/)
  bad((j) => { delete j.anchors.window.sprite }, /锚点 window 缺 sprite/)
  bad((j) => { j.walk.spurs.desk[0] = [1, 1] }, /spurs\.desk 的第一个点 \[1,1\] 不在走廊上/)
  bad((j) => { delete j.components }, /components 是空的/)
  bad((j) => { j.width = 0 }, /width 要是正数/)
  bad((j) => { j.depth.floorFar = 2000 }, /floorFar 要小于/)
  bad((j) => { j.anchors.window.heightPx = -1 }, /heightPx 要是正数/)
  bad((j) => { j.walk.spurs.ghost = [j.walk.corridor[0], [1, 1]] }, /spurs\.ghost 不是锚点/)
  bad((j) => { j.walk.corridor = [[1, 1]] }, /corridor 至少要 2 个点/)
  bad((j) => { j.animations = { walk: { frames: [], fps: 6 } } }, /animations\.walk 缺 frames/)
  assert.throws(() => parseScene(null), /不是对象/)
  assert.deepEqual(missingSprites(scene2, () => false), sceneSpriteNames(scene2))
  // compositeScale 省略时跟组件的 scale
  const json = raw2()
  delete json.anchors.desk.compositeScale
  json.components.find((c) => c.name === 'desk').scale = 0.66
  assert.equal(parseScene(json).anchors.desk.compositeScale, 0.66)
})

test('v2: things stack by bottom y, flat ones (the rug) always at the back', () => {
  const comp = (name) => scene2.components.find((c) => c.name === name)
  assert.ok(comp('desk').y < comp('bed').y && comp('rug').y > comp('bed').y, '地毯底边 y 最大，但它是 flat')
  assert.deepEqual(thingOrder(scene2.components), ['rug', 'desk', 'bed'], 'flat 的地毯垫底，其余按底边 y')
  assert.equal(zIndexFor(comp('rug')), Z_FLAT)
  assert.equal(zIndexFor({ y: 790 }), Z_BASE + 790)
  assert.ok(Z_FLAT < Z_BASE)
  // 她站在床的站位在床前面；站在窗边（书桌和床之间的后方）在书桌前、床后；在地毯上永远在地毯上面
  const her = (y) => ({ name: 'her', y })
  assert.deepEqual(thingOrder([...scene2.components, her(standPoint(scene2, 'bed').y)]).slice(-2), ['bed', 'her'])
  assert.deepEqual(thingOrder([...scene2.components, her(scene2.anchors.window.y)]), ['rug', 'desk', 'her', 'bed'])
  assert.deepEqual(thingOrder([...scene2.components, her(1000)])[0], 'rug')
  assert.deepEqual(thingOrder([{ name: 'a', y: 5 }, { name: 'b', y: 5 }]), ['a', 'b'], '同 z 保持原顺序')
})

test('v2: composite swap state machine — arrive → seat (swap in), leave → unseat (restore), bed poses swap in place, hold stays out', () => {
  const empty = { bed: 'bed-empty', desk: 'desk-empty', rug: 'rug-empty' }
  const imagesOf = (seated) => Object.fromEntries(Object.entries(componentImages(scene2, seated)).map(([k, v]) => [k, v.image]))
  assert.deepEqual(imagesOf(null), empty)
  assert.deepEqual(imagesOf('bed'), { ...empty, bed: 'bed-sit' })
  assert.deepEqual(imagesOf('sleep'), { ...empty, bed: 'bed-sleep' })
  assert.deepEqual(imagesOf('desk'), { ...empty, desk: 'desk-sit' })
  assert.deepEqual(imagesOf('rug'), { ...empty, rug: 'rug-read' })
  assert.deepEqual(imagesOf('window'), empty, '普通锚点不换家具')
  assert.deepEqual(componentImages(scene2, 'desk').desk, { image: 'desk-sit', scale: scene2.anchors.desk.compositeScale, composite: true })
  assert.deepEqual(componentImages(scene2, null).desk, { image: 'desk-empty', scale: scene2.components.find((c) => c.name === 'desk').scale, composite: false })
  // 一步步推进：坐在床上 → 去书桌
  const run = (current, target, opts) => {
    const steps = []
    let s = { ...current }
    for (let guard = 0; guard < 10; guard++) {
      const action = nextSeatAction(scene2, s, target, opts)
      steps.push(action)
      if (action === 'none') break
      if (action === 'unseat') s = { ...s, seated: false }
      if (action === 'walk') s = { anchor: target, seated: false }
      if (action === 'seat' || action === 'swap') s = { anchor: target, seated: true }
    }
    return { steps, end: s }
  }
  assert.deepEqual(run({ anchor: 'bed', seated: true }, 'desk'), { steps: ['unseat', 'walk', 'seat', 'none'], end: { anchor: 'desk', seated: true } })
  assert.deepEqual(run({ anchor: 'bed', seated: true }, 'sleep'), { steps: ['swap', 'none'], end: { anchor: 'sleep', seated: true } }, '同一个站位直接换合成图')
  assert.deepEqual(run({ anchor: 'sleep', seated: true }, 'phone').steps, ['swap', 'none'])
  assert.deepEqual(run({ anchor: 'desk', seated: true }, 'window'), { steps: ['unseat', 'walk', 'none'], end: { anchor: 'window', seated: false } }, '去普通锚点：换回空家具、走、直接换图')
  assert.deepEqual(run({ anchor: 'window', seated: false }, 'rug').steps, ['walk', 'seat', 'none'])
  assert.deepEqual(run({ anchor: 'bed', seated: false }, 'phone').steps, ['seat', 'none'], '站在床边换了目的地：直接坐成新姿势')
  assert.deepEqual(run({ anchor: 'bed', seated: true }, 'bed').steps, ['none'])
  // 中途换目的地：起身后（还没走）改去地毯，下一步就按新目的地走
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: false }, 'desk'), 'walk')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: false }, 'rug'), 'walk')
  // 走回原处：不用走，重新坐下
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: false }, 'bed'), 'seat')
  // happy/递文件：起身原地换表情，不坐回去
  assert.deepEqual(run({ anchor: 'desk', seated: true }, 'desk', { hold: true }), { steps: ['unseat', 'none'], end: { anchor: 'desk', seated: false } })
  assert.equal(nextSeatAction(scene2, { anchor: 'desk', seated: false }, 'desk', { hold: true }), 'none')
  assert.equal(nextSeatAction(scene2, { anchor: 'bed', seated: false }, 'attic'), 'none', '不存在的锚点不动')
})

test('v2 (no floor): behaviour roams to front/window/bookshelf/rug and maps states to scene anchors', () => {
  let seed = 0
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  let b = createBehavior(0, rnd, roamTargets(corridor2))
  const picks = new Set()
  for (let i = 0; i < 24; i++) {
    b = behaviorStep(b, { type: 'tick' }, nextWakeAt(b), rnd)
    picks.add(b.roam)
    assert.ok(corridor2.anchors[b.destination], `${b.destination} 是 corridor2 的锚点`)
    b = behaviorStep(b, { type: 'tick' }, b.roamUntil, rnd)
  }
  assert.deepEqual([...picks].sort(), ['bookshelf', 'front', 'rug', 'window'])
  for (const [state, anchor] of [['sleep', 'sleep'], ['watch', 'desk'], ['translate', 'desk'], ['idle', HOME]]) {
    assert.equal(destinationFor({ state }), anchor)
    assert.ok(corridor2.anchors[anchor])
  }
  assert.equal(destinationFor({ reading: true }), 'phone')
})

// ───────── 房间页（room/room.js 在替身里跑） ─────────

async function roomPage2(options = {}) {
  const ui = roomRenderer(options)
  await new Promise((resolve) => setTimeout(resolve, 5))
  return ui
}
const walkUntilStopped = (ui) => { for (let guard = 0; ui.demo().walking() && guard < 400; guard++) ui.time.advance(50) }

test('room page v2: shell + components stacked by y, she starts already sitting on the bed composite', async () => {
  const ui = await roomPage2()
  assert.deepEqual(ui.fetched, ['../assets/room2/scene2.json'])
  assert.deepEqual(ui.readyInfo, [{ hasScene: true, hasSprites: true, demo: false, scene: 'v2' }])
  assert.ok(ui.stage.classList.contains('v2'))
  assert.equal(ui.els.bg.src, '../assets/room2/shell.png')
  const things = ui.things()
  assert.deepEqual(Object.keys(things), scene2.components.map((c) => c.name))
  assert.equal(things.bed.shown, '../assets/room2/bed-sit.png', '待机：床整块换成坐床沿的合成图')
  const bedComp = scene2.components.find((c) => c.name === 'bed')
  assert.equal(things.bed.scale, scene2.anchors.bed.compositeScale)
  assert.equal(things.desk.shown, '../assets/room2/desk-empty.png')
  assert.equal(things.desk.scale, scene2.components.find((c) => c.name === 'desk').scale)
  assert.equal(things.rug.z, Z_FLAT)
  assert.equal(things.bed.z, Z_BASE + bedComp.y)
  assert.ok(things.desk.z < things.bed.z, '书桌在床后面')
  assert.equal(things.bed.el.properties['--x'], `${bedComp.x}px`)
  assert.equal(things.bed.el.properties['--y'], `${bedComp.y}px`)
  assert.equal(things.bed.el.children.length, 2, '两张 <img> 交替淡入淡出')
  assert.ok(ui.demo().seated())
  assert.ok(ui.actor.classList.contains('away'), '坐进合成图时人物隐藏')
  assert.equal(ui.demo().place().anchor, HOME)
  assert.equal(ui.rain.children.length, 48)
  assert.equal(ui.rain.properties['clip-path'], clipPolygon(scene2.ambient.window.polygon, 1536, 1024))
  assert.equal(ui.lamp.properties['--lx'], `${scene2.ambient.lamp.x}px`)
  assert.equal(ui.steam.hidden, true, 'scene2 没有杯子')
  // 预加载了组件图和 sprite
  const preloaded = ui.created.filter((el) => el.tag === 'img').map((el) => el.src)
  for (const name of sceneComponentImages(scene2)) assert.ok(preloaded.includes(componentSrc(name)), name)
  for (const name of ['walk-1', 'sit-4', 'stand-back-up', 'hug-knees']) assert.ok(preloaded.some((src) => src.endsWith(`/${name}.png`)), name)
  // 气泡在合成图顶上
  assert.equal(ui.bubble.properties['--bx'], `${bedComp.x}px`)
})

test('room page v2: watch → bed composite fades back to the empty bed, she stands, walks across the floor, sits and the desk becomes desk-sit', async () => {
  const ui = await roomPage2()
  ui.send('State', { state: 'watch' })
  // 起身：床换回空床，同时在站位淡入站姿
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-empty.png')
  assert.ok(!ui.actor.classList.contains('away'))
  assert.ok(!ui.demo().seated())
  assert.equal(ui.actor.dataset.sprite, 'sit-1')
  const bedStand = standPoint(scene2, 'bed')
  assert.deepEqual([ui.place().x, ui.place().y], at(bedStand))
  close(ui.place().height, heightAt(scene2, bedStand.y))
  assert.equal(ui.actor.properties['--z'], String(Z_BASE + bedStand.y), '站在床前')
  assert.ok(!ui.demo().walking(), '淡出淡入的 0.4 秒里不走')
  ui.time.advance(FADE_MS - 1)
  assert.ok(!ui.demo().walking())
  ui.time.advance(17)
  assert.ok(ui.demo().walking(), '淡完了开始走')
  assert.match(ui.actor.dataset.sprite, /^walk-[1-4]$/)
  const seen = []
  for (let i = 0; i < 6; i++) { ui.time.advance(400); seen.push(ui.place()) }
  for (const p of seen) {
    assert.ok(onFloor(scene2, [p.x, p.y]), `${p.x},${p.y} 在地板上`)
    close(p.height, heightAt(scene2, p.y), '近大远小')
    assert.equal(ui.actor.properties['--z'] !== undefined, true)
  }
  assert.ok(seen.at(-1).x < seen[0].x && seen.at(-1).facing === -1, '书桌在床左边：往左走，翻转')
  walkUntilStopped(ui)
  // 到了：站位播 sit-1..4，再淡入 desk-sit、人物隐藏
  assert.deepEqual([ui.place().x, ui.place().y], at(standPoint(scene2, 'desk')))
  assert.match(ui.actor.dataset.sprite, /^sit-[1-4]$/)
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-empty.png', '坐下帧播完前还是空桌')
  ui.time.advance(500)
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  assert.equal(ui.things().desk.scale, scene2.anchors.desk.compositeScale)
  assert.ok(ui.actor.classList.contains('away'))
  assert.ok(ui.demo().seated())
  assert.equal(ui.demo().place().anchor, 'desk')
  // 交叉淡入淡出：desk 组件的另一张 <img> 变成 active
  const layers = ui.things().desk.el.children
  assert.equal(layers.filter((img) => img.classList.contains('active')).length, 1)
  assert.equal(layers[1].classList.contains('active'), true)
  assert.equal(layers[0].src, '../assets/room2/desk-empty.png', '旧图留在下面那张淡出')
})

test('room page v2: sleep swaps bed composites in place, dims the lamp and desk; a message → phone, reply → back with a bubble', async () => {
  const ui = await roomPage2()
  ui.send('State', { state: 'sleep' })
  assert.ok(!ui.demo().walking(), '床上换姿势不走')
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sleep.png')
  assert.ok(ui.actor.classList.contains('away'))
  assert.ok(ui.stage.classList.contains('sleep'))
  assert.ok(ui.stage.classList.contains('lamp-off'), '熄灯：书桌组件压暗')
  assert.ok(ui.lamp.classList.contains('off'))
  ui.send('State', { state: 'offline' })
  assert.ok(ui.stage.classList.contains('offline') && ui.stage.classList.contains('lamp-off'))
  ui.send('State', { state: 'idle' })
  assert.ok(!ui.stage.classList.contains('lamp-off'))
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png')
  ui.send('ChatIncoming', {})
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-phone.png', '趴床看手机')
  assert.equal(ui.demo().place().anchor, 'phone')
  ui.send('ChatReply', { fish: '收到啦' })
  assert.ok(ui.bubble.classList.contains('show'))
  assert.equal(ui.text.textContent, '收到啦')
  ui.time.advance(FADE_MS)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png', '回原位坐床沿')
  ui.time.advance(REPLY_MS)
  assert.ok(!ui.bubble.classList.contains('show'))
})

test('room page v2: changing destination mid-walk re-routes; arriving at the rug sits down into rug-read; leaving a plain anchor stands up first', async () => {
  const ui = await roomPage2()
  ui.send('State', { state: 'watch' })
  ui.time.advance(FADE_MS + 1500)
  assert.ok(ui.demo().walking())
  const before = ui.place()
  ui.demo().roam('rug', 60_000)
  ui.send('State', { state: 'idle' })
  ui.demo().roam('rug', 60_000)
  assert.ok(ui.demo().walking(), '没有打断，只换目的地')
  const after = ui.place()
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1, '从当前位置继续')
  walkUntilStopped(ui)
  assert.deepEqual([ui.place().x, ui.place().y], at(standPoint(scene2, 'rug')))
  ui.time.advance(600)
  assert.equal(ui.things().rug.shown, '../assets/room2/rug-read.png')
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-empty.png', '书桌没被坐过')
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-empty.png')
  assert.ok(ui.actor.classList.contains('away'))
  ui.demo().roam('bookshelf', 60_000)
  assert.equal(ui.things().rug.shown, '../assets/room2/rug-read.png', '合成图还在淡入（0.4 秒）时不接新动作')
  ui.time.advance(FADE_MS)
  // 去书架（普通锚点，坐姿 sit-read）：地毯换回空毯 → 走 → sit 帧 → sit-read
  assert.equal(ui.things().rug.shown, '../assets/room2/rug-empty.png', '淡完了接着起身')
  ui.time.advance(FADE_MS + 20)
  assert.ok(ui.demo().walking())
  walkUntilStopped(ui)
  ui.time.advance(600)
  assert.equal(ui.actor.dataset.sprite, 'sit-read')
  assert.ok(!ui.actor.classList.contains('away'))
  assert.deepEqual([ui.place().x, ui.place().y], [scene2.anchors.bookshelf.x, scene2.anchors.bookshelf.y])
  assert.equal(ui.actor.properties['--z'], String(Z_BASE + scene2.anchors.bookshelf.y), '书架前：按脚底 y 排在书桌前面')
  assert.ok(Number(ui.actor.properties['--z']) > ui.things().desk.z)
  // 从普通坐姿离开：先倒放 sit 起身
  ui.demo().roam(null)
  assert.equal(ui.actor.dataset.sprite, 'sit-4')
  ui.time.advance(600)
  assert.ok(ui.demo().walking())
  walkUntilStopped(ui)
  ui.time.advance(600)
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png', '回床坐床沿')
})

test('room page v2: happy/handoff stands her up beside the furniture with the right face, then she sits back down', async () => {
  const ui = await roomPage2()
  ui.send('State', { state: 'watch' })
  ui.demo().settle()
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  ui.send('State', { state: 'happy' })
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-empty.png', 'happy 要单独画她')
  assert.equal(ui.actor.dataset.sprite, 'happy')
  assert.ok(!ui.actor.classList.contains('away'))
  ui.time.advance(FADE_MS)
  assert.ok(!ui.demo().walking())
  ui.send('TranslateDone')
  assert.equal(ui.actor.dataset.sprite, 'done')
  ui.time.advance(HANDOFF_MS)
  assert.equal(ui.actor.dataset.sprite, 'happy')
  ui.send('State', { state: 'watch' })
  ui.time.advance(600)
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png', '又坐回桌前')
  ui.send('State', { state: 'idle' })
  ui.demo().settle()
  assert.equal(ui.things().bed.shown, '../assets/room2/bed-sit.png', 'settle 一步到位')
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-empty.png')
  assert.ok(!ui.demo().walking())
})

test('room page v2: idle roaming picks from the scene anchors (rug included); reduced motion skips frames and fades', async () => {
  const ui = await roomPage2()
  ui.run('Math.random = () => 0.99')
  ui.time.advance(ui.demo().behavior().nextRoamAt - ui.time.now() + 1)
  const target = ui.demo().behavior().roam
  assert.ok(roamTargets(scene2).includes(target))
  assert.deepEqual(ui.demo().behavior().roamTargets, roamTargets(scene2))
  const calm = await roomPage2({ reduced: true })
  calm.send('State', { state: 'watch' })
  assert.ok(calm.demo().walking(), '减少动态效果：不等淡出，直接走')
  calm.time.advance(12_000)
  assert.equal(calm.things().desk.shown, '../assets/room2/desk-sit.png', '也不播坐下帧')
  // ?scene=v1 已经没有了：照样读 scene2.json
  const old = await roomPage2({ search: '?scene=v1' })
  assert.deepEqual(old.fetched, ['../assets/room2/scene2.json'])
  assert.equal(old.readyInfo[0].scene, 'v2')
})

test('room page v2: falls back to window.fish.sceneConfig when fetch fails and reports hasScene=false when neither works', async () => {
  const viaIpc = await roomPage2({ fetchOk: false })
  assert.deepEqual(viaIpc.readyInfo, [{ hasScene: true, hasSprites: true, demo: false, scene: 'v2' }])
  assert.equal(viaIpc.things().bed.shown, '../assets/room2/bed-sit.png')
  // 主进程给了图的目录表：直接用它的路径，不逐个目录试
  const indexed = await roomPage2({ fish: { sceneConfig: async () => ({ scene: raw2(), sprites: { 'walk-1': 'assets/sprites-anim/walk-1.png', 'sit-read': 'assets/sprites-room2/sit-read.png' } }) } })
  const imgs = indexed.created.filter((el) => el.tag === 'img').map((el) => el.src)
  assert.ok(imgs.includes('../assets/sprites-anim/walk-1.png'))
  assert.ok(!imgs.includes('../assets/sprites-room2/walk-1.png'), '知道在哪就不试别的目录')
  const none = await roomPage2({ fetchOk: false, sceneJson: null })
  assert.deepEqual(none.readyInfo, [{ hasScene: false, hasSprites: false, demo: false, scene: null }])
  assert.equal(none.els.things.children.length, 0)
  none.send('State', { state: 'watch' }) // 没场景也不炸
  const broken = await roomPage2({ sceneJson: { width: 1 } })
  assert.equal(broken.readyInfo[0].hasScene, false)
})

test('room page v2: settle() finishes the walk at once for screenshots; demo mode runs without window.fish', async () => {
  const ui = await roomPage2()
  ui.send('State', { state: 'watch' })
  ui.time.advance(FADE_MS + 1500)
  assert.ok(ui.demo().walking())
  ui.demo().settle()
  assert.ok(!ui.demo().walking())
  assert.equal(ui.things().desk.shown, '../assets/room2/desk-sit.png')
  // 浏览器直接打开：?state=sleep&demo=1
  const demo = await roomPage2({ fish: null, search: '?state=sleep&demo=1&bubble=你好' })
  assert.equal(demo.readyInfo.length, 0, '没有 window.fish 也不报错')
  assert.equal(demo.stage.dataset.state, 'sleep')
  assert.equal(demo.text.textContent, '你好')
  demo.time.advance(1600)
  assert.equal(demo.demo().behavior().roam, 'window', '演示：先去窗边')
  demo.time.advance(16_000)
  assert.equal(demo.demo().behavior().reading, true, '演示：收到消息')
  demo.time.advance(7_000)
  assert.ok(demo.bubble.classList.contains('show'), '演示：回复气泡')
  assert.equal(demo.demo().behavior().reading, false)
  // Electron 里 --room-demo（有 window.fish 且 demo=1）时主进程推的状态不打断演示
  const electronDemo = await roomPage2({ search: '?demo=1' })
  assert.deepEqual(electronDemo.readyInfo, [{ hasScene: true, hasSprites: true, demo: true, scene: 'v2' }])
  assert.equal(electronDemo.callbacks.State, undefined)
})
