import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { STATES } from '../lib/state.mjs'
import { WALLPAPER_HOME, WALLPAPER_IDLE_ACTIONS, anchorFor, selectIdleAction } from '../lib/room.mjs'
import {
  MODES, ANCHORS_FILE, WALLPAPER_FILE, SPRITE_DIRS, WALK_MAX_MS, WALK_MS_PER_100PX, FISH_BOX_RATIO,
  normalizeMode, coverTransform, mapAnchor, mapHotspot, fishBox, walkDuration, indexSprites, resolveSprite, wallpaperSpriteFor, parseAnchorsConfig, wallpaperScript,
} from '../lib/wallpaper.mjs'
import { here, read, renderer, main } from './harness.mjs'

const IMAGE = { width: 1536, height: 1024 } // 壁纸是 3:2
const MAC = { width: 1280, height: 832 } // 用户主屏的逻辑尺寸（16:10，Retina 2x 是 2560×1664）
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} ≠ ${b}`)

/** 和主进程 wallpaperConfig() 一样的真实配置：anchors.json + 各目录实际有的图。 */
function realWallpaperConfig() {
  const config = parseAnchorsConfig(JSON.parse(read(ANCHORS_FILE)))
  const listing = {}
  for (const dir of SPRITE_DIRS) {
    try { listing[dir] = readdirSync(path.join(here, dir)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)) } catch { listing[dir] = [] }
  }
  return { config, sprites: indexSprites(listing) }
}

test('cover mapping: a 3:2 image on a 16:10 screen scales by width and crops top/bottom', () => {
  const t = coverTransform(IMAGE, MAC)
  close(t.scale, 1280 / 1536)
  close(t.drawnWidth, 1280)
  close(t.drawnHeight, 1024 * 1280 / 1536, 'drawn height')
  close(t.offsetX, 0)
  close(t.offsetY, (832 - 1024 * 1280 / 1536) / 2, 'vertical crop is centred')
  assert.ok(t.offsetY < 0)
  const bed = mapAnchor({ x: 0.21, y: 0.8, height: 0.26 }, IMAGE, MAC)
  close(bed.x, 0.21 * 1280)
  close(bed.y, t.offsetY + 0.8 * t.drawnHeight)
  close(bed.height, 0.26 * t.drawnHeight)
  assert.equal(bed.flip, false)
  assert.equal(mapAnchor({ x: 0.5, y: 0.5, height: 0.1, flip: true }, IMAGE, MAC).flip, true)
  // 图片正中永远落在屏幕正中
  const centre = mapAnchor({ x: 0.5, y: 0.5, height: 0.1 }, IMAGE, MAC)
  close(centre.x, 640)
  close(centre.y, 416)
})

test('cover mapping: a tall screen scales by height and crops left/right', () => {
  const screen = { width: 1000, height: 1000 }
  const t = coverTransform(IMAGE, screen)
  close(t.scale, 1000 / 1024)
  close(t.drawnWidth, 1500)
  close(t.offsetX, -250)
  close(t.offsetY, 0)
  const point = mapAnchor({ x: 0.5, y: 1, height: 0.5 }, IMAGE, screen)
  close(point.x, 500)
  close(point.y, 1000)
  close(point.height, 500)
  // 图片恰好和屏幕同比例：不裁、不偏
  const exact = coverTransform(IMAGE, { width: 768, height: 512 })
  close(exact.offsetX, 0); close(exact.offsetY, 0); close(exact.scale, 0.5)
})

test('mapping works in logical pixels: Retina device pixels are exactly double, extra fields are ignored', () => {
  const anchor = { x: 0.62, y: 0.74, height: 0.26 }
  const logical = mapAnchor(anchor, IMAGE, { ...MAC, scaleFactor: 2, x: 0, y: 0 })
  const device = mapAnchor(anchor, IMAGE, { width: 2560, height: 1664 })
  close(device.x, logical.x * 2)
  close(device.y, logical.y * 2)
  close(device.height, logical.height * 2)
  assert.throws(() => mapAnchor(anchor, { width: 0, height: 1024 }, MAC), /宽高要是正数/)
  assert.throws(() => mapAnchor({ x: 0.1 }, IMAGE, MAC), /锚点要有/)
})

test('hotspot and fish box: the box hangs from the foot point and the hotspot keeps a minimum size', () => {
  const t = coverTransform(IMAGE, MAC)
  const spot = mapHotspot({ x: 0.9, y: 0.43, w: 0.05, h: 0.04 }, IMAGE, MAC)
  close(spot.left, 0.9 * t.drawnWidth)
  close(spot.width, 0.05 * t.drawnWidth)
  close(spot.top, t.offsetY + 0.43 * t.drawnHeight)
  close(spot.height, 0.04 * t.drawnHeight)
  const tiny = mapHotspot({ x: 0.5, y: 0.5, w: 0.001, h: 0.001 }, IMAGE, MAC)
  assert.equal(tiny.width, 24)
  assert.equal(tiny.height, 24)
  close(tiny.left + 12, t.offsetX + 0.5005 * t.drawnWidth, 'small hotspots grow around their centre')
  assert.throws(() => mapHotspot({ x: 0.5 }, IMAGE, MAC), /热区要有/)
  const box = fishBox({ x: 300, y: 700, height: 200 })
  assert.deepEqual(box, { left: 300 - 100 * FISH_BOX_RATIO, top: 500, width: 200 * FISH_BOX_RATIO, height: 200 })
  assert.deepEqual(fishBox({ x: 100, y: 100, height: 50 }, 2), { left: 50, top: 50, width: 100, height: 50 })
  assert.throws(() => fishBox({ x: 1, y: 1, height: 0 }), /高度/)
})

test('walk duration is 300 ms per 100 px, capped at 2 s, zero when standing still', () => {
  assert.equal(walkDuration({ x: 0, y: 0 }, { x: 0, y: 0 }), 0)
  assert.equal(walkDuration({ x: 0, y: 0 }, { x: 100, y: 0 }), WALK_MS_PER_100PX)
  assert.equal(walkDuration({ x: 0, y: 0 }, { x: 30, y: 40 }), 150)
  assert.equal(walkDuration({ x: 0, y: 0 }, { x: 0, y: 2000 }), WALK_MAX_MS)
  assert.equal(walkDuration({ x: 0, y: 0 }, { x: 666.67, y: 0 }), WALK_MAX_MS)
  assert.equal(walkDuration(undefined, { x: 50, y: 0 }), 150)
})

test('sprite lookup follows the directory order and falls back to the state image, then idle', () => {
  const index = indexSprites({ 'assets/sprites-v2': ['idle', 'phone', 'sleep'], 'assets/sprites-room': ['phone', 'sit-bed', 'walk'], 'assets/sprites-room2': ['sit-edge', 'idle'] })
  assert.equal(index.phone, 'assets/sprites-v2/phone.png', 'v2 wins over sprites-room')
  assert.equal(index['sit-bed'], 'assets/sprites-room/sit-bed.png')
  assert.equal(index['sit-edge'], 'assets/sprites-room2/sit-edge.png')
  assert.equal(index.idle, 'assets/sprites-v2/idle.png')
  assert.deepEqual(resolveSprite('sit-bed', index), { name: 'sit-bed', src: 'assets/sprites-room/sit-bed.png' })
  assert.deepEqual(resolveSprite('lie-sleep', index), { name: 'idle', src: 'assets/sprites-v2/idle.png' }, '没有的图退回 idle')
  assert.deepEqual(resolveSprite('lie-sleep', index, 'sleep'), { name: 'sleep', src: 'assets/sprites-v2/sleep.png' }, '先退回状态图')
  assert.deepEqual(resolveSprite(undefined, index), { name: 'idle', src: 'assets/sprites-v2/idle.png' })
  assert.equal(resolveSprite('x', {}), null)
  assert.deepEqual(indexSprites({ nope: ['a'] }), {}, '不认识的目录不算')
})

test('wallpaperSpriteFor keeps spriteFor priorities and uses the anchor sprite only when idle at an anchor', () => {
  const { sprites } = realWallpaperConfig()
  const at = (view) => wallpaperSpriteFor(view, sprites).name
  const all = { state: 'translate', handoff: true, surprised: true, reading: true, walking: true, anchorSprite: 'back' }
  assert.equal(at(all), 'done')
  assert.equal(at({ ...all, handoff: false }), 'surprised')
  assert.equal(at({ ...all, handoff: false, surprised: false }), 'phone', '还在走向手机：站着拿手机')
  assert.equal(at({ ...all, handoff: false, surprised: false, walking: false, anchorSprite: 'lie-phone' }), 'lie-phone', '到了手机锚点：用锚点的图（趴床上举手机）')
  assert.equal(at({ ...all, handoff: false, surprised: false, walking: false, anchorSprite: 'no-such' }), 'phone', '锚点图不存在退回 phone')
  assert.equal(at({ ...all, handoff: false, surprised: false, reading: false }), 'walk', '走路用 sprites-room/walk.png')
  assert.equal(wallpaperSpriteFor({ walking: true }, { idle: 'assets/sprites-v2/idle.png' }).name, 'idle', '没有 walk.png 退回 idle')
  assert.equal(at({ state: 'happy', anchorSprite: 'sit-bed' }), 'happy', 'happy 在原地换图')
  assert.equal(at({ state: 'idle', anchorSprite: 'sit-bed' }), 'sit-bed')
  assert.equal(at({ state: 'sleep', anchorSprite: 'sleep-bed' }), 'sleep-bed')
  assert.equal(at({ state: 'watch', anchorSprite: 'back' }), 'back')
  assert.equal(at({ state: 'translate', anchorSprite: 'back' }), 'back')
  assert.equal(at({ state: 'idle' }), 'idle', '锚点没写 sprite 用状态图')
  assert.equal(at({ state: 'sleep' }), 'sleep')
  assert.equal(at({ state: 'sleep', anchorSprite: 'no-such-pose' }), 'sleep', '锚点的图不存在：退回状态图')
  assert.equal(at({ state: 'idle', anchorSprite: 'sit-edge' }), 'sit-edge', 'sprites-room2 里的图也认')
  for (const state of STATES) assert.equal(wallpaperSpriteFor({ state, anchorSprite: 'sit-bed' }, sprites).gray, state === 'offline')
  assert.equal(wallpaperSpriteFor({ state: 'offline', anchorSprite: 'sit-bed' }, sprites).name, 'sit-bed', 'offline 也坐着，只是变灰')
  assert.throws(() => wallpaperSpriteFor({}, {}), /一张 sprite 都没有/)
})

test('the committed anchors.json is valid and every anchor sprite resolves to a PNG on disk', () => {
  const raw = JSON.parse(read(ANCHORS_FILE))
  const { config, sprites } = realWallpaperConfig()
  assert.equal(config.width, 1536)
  assert.equal(config.height, 1024)
  assert.equal(config.image, 'wallpaper-night.png')
  assert.ok(existsSync(path.join(here, WALLPAPER_FILE)))
  for (const name of ['front', 'bed', 'sleep', 'desk', 'window', 'bookshelf', 'phone']) assert.ok(config.anchors[name], `anchors.json 缺 ${name}`)
  assert.ok(config.hotspots.phone)
  for (const [name, anchor] of Object.entries(config.anchors)) {
    const found = resolveSprite(anchor.sprite, sprites)
    assert.ok(found, `${name} 的 sprite 找不到`)
    assert.ok(existsSync(path.join(here, found.src)), `${found.src} 不存在`)
    assert.equal(found.name, raw.anchors[name].sprite, `${name} 的图 ${raw.anchors[name].sprite} 应该已经在仓库里（否则会退回 idle）`)
    const mapped = mapAnchor(anchor, config, MAC)
    assert.ok(mapped.x >= 0 && mapped.x <= MAC.width && mapped.y >= 0 && mapped.y <= MAC.height, `${name} 落在屏幕外`)
  }
  assert.equal(anchorFor('idle', null, WALLPAPER_HOME), 'bed')
  assert.equal(anchorFor('idle', 'stretch', WALLPAPER_HOME), 'front')
  for (const random of [0, .3, .6, .99]) {
    const action = selectIdleAction('stretch', () => random, WALLPAPER_IDLE_ACTIONS)
    assert.ok(WALLPAPER_IDLE_ACTIONS.includes(action))
    assert.notEqual(action, 'stretch')
    assert.ok(config.anchors[anchorFor('idle', action, WALLPAPER_HOME)], '壁纸模式的小动作都有锚点')
  }
})

test('parseAnchorsConfig rejects bad files with Chinese messages', () => {
  const ok = { width: 10, height: 5, anchors: { a: { x: 0, y: 1, height: .5 } } }
  assert.deepEqual(parseAnchorsConfig(ok), { image: null, width: 10, height: 5, anchors: { a: { x: 0, y: 1, height: .5, flip: false } }, hotspots: {} })
  assert.throws(() => parseAnchorsConfig(null), /要是一个对象/)
  assert.throws(() => parseAnchorsConfig([]), /要是一个对象/)
  assert.throws(() => parseAnchorsConfig({ width: 10, anchors: ok.anchors }), /宽高要是正数/)
  assert.throws(() => parseAnchorsConfig({ width: 10, height: 5, anchors: {} }), /至少要有一个锚点/)
  assert.throws(() => parseAnchorsConfig({ ...ok, anchors: { a: { x: 1.2, y: 0, height: .5 } } }), /锚点 a 的 x 要在 0–1/)
  assert.throws(() => parseAnchorsConfig({ ...ok, anchors: { a: { x: 0, y: 0, height: 0 } } }), /锚点 a 的 height/)
  assert.throws(() => parseAnchorsConfig({ ...ok, anchors: { a: { x: 0, y: 0, height: .5, sprite: 7 } } }), /sprite 要是图名/)
  assert.throws(() => parseAnchorsConfig({ ...ok, hotspots: { phone: { x: 0, y: 0, w: 2, h: .1 } } }), /热区 phone 的 w/)
  assert.throws(() => parseAnchorsConfig({ ...ok, hotspots: { phone: 1 } }), /热区 phone 要是一个对象/)
})

test('mode names and the wallpaper AppleScript', () => {
  assert.deepEqual([...MODES], ['room', 'compact', 'wallpaper'])
  assert.equal(normalizeMode('wallpaper'), 'wallpaper')
  assert.equal(normalizeMode('compact'), 'compact')
  assert.equal(normalizeMode('nope'), 'compact', '默认紧凑模式')
  assert.equal(normalizeMode(undefined), 'compact')
  assert.equal(normalizeMode(undefined, null), null)
  assert.equal(wallpaperScript('/Users/lucian/.desk-fish/wallpaper-night.png'), 'tell application "System Events" to set picture of every desktop to "/Users/lucian/.desk-fish/wallpaper-night.png"')
  assert.equal(wallpaperScript('/tmp/a"b\\c.png'), 'tell application "System Events" to set picture of every desktop to "/tmp/a\\"b\\\\c.png"')
})

const DISPLAY = { bounds: { x: 0, y: 0, width: 1280, height: 832 }, workArea: { x: 0, y: 25, width: 1280, height: 807 } }
function mainWithScreen(ui, argv) {
  const app = main(ui, argv)
  app.run(`
    stored = { x: 600, y: 200, mode: 'wallpaper' }
    realRead = fs.readFileSync
    fs.readFileSync = (file, ...rest) => String(file).endsWith('widget.json') ? JSON.stringify(stored) : realRead(file, ...rest)
    fs.mkdirSync = () => {}
    fs.writeFileSync = (_file, data) => { stored = JSON.parse(data) }
    screen = {
      on() {},
      getAllDisplays: () => [${JSON.stringify(DISPLAY)}],
      getPrimaryDisplay: () => (${JSON.stringify(DISPLAY)}),
      getDisplayMatching: () => (${JSON.stringify(DISPLAY)}),
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    }
    bounds = { x: 600, y: 200, width: 420, height: 320 }
    ignoreCalls = []
    win.getBounds = () => bounds
    win.getPosition = () => [bounds.x, bounds.y]
    win.setBounds = (value) => { bounds = { ...bounds, ...value } }
    win.setIgnoreMouseEvents = (...args) => ignoreCalls.push(args)
  `)
  return app
}

test('main: wallpaper mode persists in widget.json, fills the primary display and restores the floating position', () => {
  const ui = renderer({ wallpaperConfig: realWallpaperConfig() })
  const app = mainWithScreen(ui)
  const plain = (code) => JSON.parse(JSON.stringify(app.run(code))) // vm 那边的对象原型不同，比内容
  app.run('floating = initialPosition()')
  assert.equal(app.run('mode'), 'wallpaper', 'widget.json 的 mode 可以是 wallpaper')
  assert.deepEqual(plain('floating'), { x: 600, y: 200 }, '记住的是房间模式的位置')
  assert.deepEqual(plain('windowBounds()'), DISPLAY.bounds, '壁纸模式 = 主显示器整个 bounds，不是 workArea')
  assert.deepEqual(plain('windowSize()'), { width: 1280, height: 832 })
  app.run('applyWallpaperBounds()')
  assert.deepEqual(plain('bounds'), DISPLAY.bounds)
  assert.deepEqual(plain('ignoreCalls.at(-1)'), [true, { forward: true }], '默认点击穿透并转发 mousemove')
  assert.ok(ui.body.classList.contains('wallpaper') === false, 'fish:mode 还没发')
  app.run('startPolling = () => {}')
  app.handlers['fish:ready']()
  assert.ok(ui.body.classList.contains('wallpaper'))
  assert.equal(ui.body.dataset.mode, 'wallpaper')
  // 渲染层说指针在人物上 → 接鼠标；离开 → 穿透
  app.handlers['fish:set-ignore-mouse']({}, false)
  assert.deepEqual(plain('ignoreCalls.at(-1)'), [false, { forward: true }])
  app.handlers['fish:set-ignore-mouse']({}, true)
  assert.deepEqual(plain('ignoreCalls.at(-1)'), [true, { forward: true }])
  // 壁纸模式不能拖窗口
  app.handlers['fish:drag-start']()
  app.handlers['fish:drag-move']()
  assert.deepEqual(plain('bounds'), DISPLAY.bounds)
  app.handlers['fish:drag-end']()
  ui.time.advance(500)
  assert.deepEqual(plain('stored'), { x: 600, y: 200, mode: 'wallpaper' }, '存的还是房间位置，不是 0,0')
  // 切回房间：恢复原来的尺寸和位置，关掉穿透
  app.run("setMode('room')")
  assert.deepEqual(plain('bounds'), { x: 600, y: 200, width: 420, height: 320 })
  assert.deepEqual(plain('ignoreCalls.at(-1)'), [false])
  assert.ok(ui.body.classList.contains('room'))
  ui.time.advance(500)
  assert.deepEqual(plain('stored'), { x: 600, y: 200, mode: 'room' })
  app.handlers['fish:set-ignore-mouse']({}, true)
  assert.deepEqual(plain('ignoreCalls.at(-1)'), [false], '房间模式不理 set-ignore-mouse')
  // 再进壁纸：记住当前位置
  app.run("bounds = { x: 100, y: 120, width: 420, height: 320 }; setMode('wallpaper')")
  assert.deepEqual(plain('floating'), { x: 100, y: 120 })
  assert.deepEqual(plain('bounds'), DISPLAY.bounds)
  app.run("setMode('compact')")
  assert.deepEqual(plain('bounds'), { x: 100, y: 120, width: 250, height: 310 })
})

test('main: --mode overrides the saved mode and fish:wallpaper-config serves the validated anchors', async () => {
  const ui = renderer()
  const app = mainWithScreen(ui, ['electron', '.', '--mode=compact'])
  app.run('initialPosition()')
  assert.equal(app.run('mode'), 'compact')
  const config = await app.handlers['fish:wallpaper-config']()
  assert.equal(config.config.width, 1536)
  assert.equal(config.config.anchors.bed.sprite, 'sit-edge')
  assert.equal(config.sprites['sit-edge'], 'assets/sprites-room2/sit-edge.png')
  assert.equal(config.sprites.idle, 'assets/sprites-v2/idle.png')
  app.run("fs.readFileSync = () => '{ not json'")
  const broken = await app.handlers['fish:wallpaper-config']()
  assert.equal(broken.config, null)
  assert.match(broken.error, /anchors\.json 失败/)
  assert.ok(app.logs.some((s) => s.includes('[wallpaper]')))
  assert.match(read('main.mjs'), /display-metrics-changed/)
  assert.match(read('main.mjs'), /把房间设成壁纸/)
  assert.match(read('main.mjs'), /getPrimaryDisplay\(\)\.bounds/)
})

test('renderer: in wallpaper mode she sits on the bed, walks to the phone by distance and replies with a bubble above her', async () => {
  const data = realWallpaperConfig()
  const ui = renderer({ readyState: 'complete', wallpaperConfig: data })
  await new Promise(setImmediate)
  assert.deepEqual({ ...ui.readyInfo[0] }, { hasRoom: true, hasFish: true, hasAnchors: true })
  ui.callbacks.Mode('wallpaper')
  ui.send('fish:state', { state: 'idle' })
  const place = (name) => { const foot = mapAnchor(data.config.anchors[name], data.config, MAC); return { foot, box: fishBox(foot) } }
  const bed = place('bed')
  assert.equal(ui.fish.properties['--x'], `${bed.box.left}px`, '待机位是床')
  assert.equal(ui.fish.properties['--y'], `${bed.box.top}px`)
  assert.equal(ui.fish.properties['--fish-h'], `${bed.box.height}px`)
  assert.equal(ui.fish.properties['--walk-ms'], '0ms', '进模式时直接落位')
  assert.equal(ui.sprite.src, 'assets/sprites-room2/sit-edge.png')
  assert.equal(ui.whale.properties['--sprite-url'], 'url("assets/sprites-room2/sit-edge.png")', '叠色层的遮罩跟着换')
  assert.ok(!ui.body.classList.contains('walking'))
  // 手机热区
  const spot = mapHotspot(data.config.hotspots.phone, data.config, MAC)
  assert.equal(ui.hotspot.hidden, false)
  assert.equal(ui.hotspot.properties['--hot-x'], `${spot.left}px`)
  assert.equal(ui.hotspot.properties['--hot-w'], `${spot.width}px`)
  // 收到消息：走到手机锚点，时长按距离，向左走翻转
  ui.callbacks.ChatIncoming()
  const phone = place('phone')
  const ms = walkDuration(bed.foot, phone.foot)
  assert.ok(ms > 0 && ms <= WALK_MAX_MS)
  assert.equal(ui.fish.properties['--walk-ms'], `${ms}ms`)
  assert.equal(ui.fish.properties['--x'], `${phone.box.left}px`)
  assert.equal(ui.fish.properties['--facing'], phone.foot.x < bed.foot.x ? '-1' : '1', '朝向按手机相对床的方向')
  assert.ok(ui.body.classList.contains('walking'))
  assert.equal(ui.sprite.src, 'assets/sprites-v2/surprised.png')
  ui.time.advance(ms)
  assert.ok(!ui.body.classList.contains('walking'))
  ui.time.advance(1000)
  assert.equal(ui.sprite.src, 'assets/sprites-room2/lie-phone.png', '到了手机锚点就趴床上举手机')
  // 回复：气泡在头顶、跟着人物回床
  ui.callbacks.ChatReply({ fish: '收到啦' })
  assert.equal(ui.text.textContent, '收到啦')
  assert.ok(ui.bubble.classList.contains('show'))
  assert.equal(ui.fish.properties['--facing'], bed.foot.x < phone.foot.x ? '-1' : '1', '回床的朝向也按位置算')
  assert.equal(ui.bubble.properties['--bubble-x'], `${Math.max(140, Math.min(1280 - 140, bed.foot.x))}px`)
  assert.equal(ui.bubble.properties['--bubble-y'], `${Math.max(8, bed.box.top - 6)}px`)
  assert.equal(ui.bubble.properties['--walk-ms'], ui.fish.properties['--walk-ms'])
  ui.time.advance(WALK_MAX_MS)
  assert.equal(ui.fish.properties['--facing'], '1')
  assert.equal(ui.sprite.src, 'assets/sprites-room2/sit-edge.png')
  // sleep → 躺床；watch → 书桌背影；translate 也在书桌
  ui.send('fish:state', { state: 'sleep' })
  ui.time.advance(WALK_MAX_MS)
  assert.equal(ui.fish.properties['--x'], `${place('sleep').box.left}px`)
  assert.equal(ui.sprite.src, 'assets/sprites-room2/lie-sleep.png')
  ui.send('fish:state', { state: 'watch' })
  assert.equal(ui.sprite.src, 'assets/sprites-room/walk.png', '走路用 walk.png')
  ui.time.advance(WALK_MAX_MS)
  assert.equal(ui.fish.properties['--x'], `${place('desk').box.left}px`)
  assert.equal(ui.sprite.src, 'assets/sprites-room2/sit-back.png')
  ui.send('fish:state', { state: 'translate' })
  assert.equal(ui.sprite.src, 'assets/sprites-room2/sit-back.png')
  // 递文件在原地换图，不走到 front
  ui.callbacks['fish:translate-done']()
  assert.equal(ui.sprite.src, 'assets/sprites-v2/done.png')
  assert.equal(ui.fish.properties['--x'], `${place('desk').box.left}px`)
  ui.time.advance(2600 + WALK_MAX_MS)
  assert.equal(ui.sprite.src, 'assets/sprites-room2/sit-edge.png', '递完回床上')
  // 输入框贴在脚边
  ui.callbacks.OpenChat()
  assert.equal(ui.form.hidden, false)
  assert.equal(ui.form.properties['--form-x'], `${Math.max(8, Math.min(1280 - 268, bed.foot.x - 130))}px`)
  assert.equal(ui.form.properties['--form-y'], `${bed.foot.y + 8}px`)
})

/** 像真实启动那样：等渲染层把 anchors.json 读完再切壁纸模式。 */
async function wallpaperRenderer(options = {}) {
  const ui = renderer({ readyState: 'complete', wallpaperConfig: realWallpaperConfig(), ...options })
  await new Promise(setImmediate)
  ui.callbacks.Mode('wallpaper')
  return ui
}

test('renderer: idle roaming in wallpaper mode goes to front/window/bookshelf and returns to the bed', async () => {
  const data = realWallpaperConfig()
  const ui = await wallpaperRenderer()
  ui.send('fish:state', { state: 'idle' })
  const seen = new Set()
  for (let i = 0; i < 6; i++) {
    ui.time.advance(20_001)
    const action = ui.body.dataset.action
    assert.ok(WALLPAPER_IDLE_ACTIONS.includes(action), `壁纸模式的小动作只在 ${WALLPAPER_IDLE_ACTIONS}，不是 ${action}`)
    seen.add(action)
    const target = anchorFor('idle', action, WALLPAPER_HOME)
    assert.equal(ui.run('window.roomDemo.anchor()'), target)
    assert.equal(ui.sprite.src, 'assets/sprites-room/walk.png', '在路上')
    ui.time.advance(WALK_MAX_MS)
    assert.equal(ui.sprite.src, data.sprites[data.config.anchors[target].sprite] ?? 'assets/sprites-v2/idle.png', `${target} 用锚点的图`)
    ui.time.advance(6500 + 900 - WALK_MAX_MS)
    assert.equal(ui.run('window.roomDemo.anchor()'), 'bed')
    assert.equal(ui.body.dataset.action, undefined)
  }
  assert.ok(seen.size >= 2)
  // 切回房间模式：用回房间的像素锚点
  ui.callbacks.Mode('room')
  assert.ok(ui.body.classList.contains('room') && !ui.body.classList.contains('wallpaper'))
  assert.equal(ui.fish.properties['--x'], '147px')
  assert.equal(ui.hotspot.hidden, true)
  assert.equal(ui.sprite.src, 'assets/sprites-v2/idle.png')
})

test('renderer: pointer over the character, hotspot, bubble or input stops the click-through; elsewhere restores it', async () => {
  const ui = await wallpaperRenderer()
  ui.send('fish:state', { state: 'idle' })
  ui.fish.rect = { left: 200, top: 500, right: 400, bottom: 700, width: 200, height: 200 }
  ui.hotspot.rect = { left: 1100, top: 300, right: 1160, bottom: 340, width: 60, height: 40 }
  ui.form.rect = { left: 100, top: 720, right: 360, bottom: 760, width: 260, height: 40 }
  ui.bubble.rect = { left: 220, top: 430, right: 380, bottom: 490, width: 160, height: 60 }
  ui.mousemove(50, 50)
  assert.deepEqual(ui.ignoreMouse, [true], '空白处：穿透')
  ui.mousemove(300, 600)
  assert.deepEqual(ui.ignoreMouse, [true, false], '人物上：接鼠标')
  ui.mousemove(310, 610)
  assert.deepEqual(ui.ignoreMouse, [true, false], '没变就不重复发')
  ui.mousemove(1130, 320)
  assert.deepEqual(ui.ignoreMouse.at(-1), false, '手机热区')
  ui.mousemove(900, 100)
  assert.deepEqual(ui.ignoreMouse.at(-1), true)
  ui.mousemove(200, 740)
  assert.deepEqual(ui.ignoreMouse.at(-1), true, '输入框没打开时不算')
  ui.hotspot.listeners.click()
  assert.equal(ui.form.hidden, false, '点热区弹输入框')
  ui.mousemove(200, 740)
  assert.deepEqual(ui.ignoreMouse.at(-1), false)
  ui.mousemove(300, 450)
  assert.deepEqual(ui.ignoreMouse.at(-1), true, '气泡没显示时不算')
  ui.send('fish:bubble', { text: '在呢', ms: 3000 })
  ui.mousemove(300, 450)
  assert.deepEqual(ui.ignoreMouse.at(-1), false, '气泡显示时可以点它关掉')
  ui.docListeners.mouseleave()
  assert.deepEqual(ui.ignoreMouse.at(-1), true)
  // 壁纸模式点人物只打开房间窗口（打开 DSH 在托盘里），不拖窗口
  ui.fish.listeners.pointerdown({ button: 0, screenX: 10, screenY: 10, pointerId: 1 })
  ui.fish.listeners.pointermove({ screenX: 60, screenY: 60, pointerId: 1 })
  ui.fish.listeners.pointerup({ screenX: 11, screenY: 11, pointerId: 1 })
  assert.equal(ui.api.drags ?? 0, 0)
  assert.equal(ui.api.rooms, 1)
  assert.equal(ui.api.opened, undefined)
  // 房间模式不管穿透
  ui.callbacks.Mode('room')
  const before = ui.ignoreMouse.length
  ui.mousemove(300, 600)
  assert.equal(ui.ignoreMouse.length, before)
})

test('renderer: display changes re-map the anchors from the new screen size', async () => {
  const data = realWallpaperConfig()
  const ui = await wallpaperRenderer({ screen: { width: 1280, height: 832 } })
  ui.send('fish:state', { state: 'idle' })
  const small = fishBox(mapAnchor(data.config.anchors.bed, data.config, MAC))
  assert.equal(ui.fish.properties['--x'], `${small.left}px`)
  ui.callbacks.Screen({ width: 1920, height: 1200 })
  const big = fishBox(mapAnchor(data.config.anchors.bed, data.config, { width: 1920, height: 1200 }))
  assert.equal(ui.fish.properties['--x'], `${big.left}px`)
  assert.equal(ui.fish.properties['--fish-h'], `${big.height}px`)
  assert.equal(ui.fish.properties['--walk-ms'], '0ms', '重排不走路')
  assert.ok(!ui.body.classList.contains('walking'))
  assert.equal(ui.hotspot.properties['--hot-x'], `${mapHotspot(data.config.hotspots.phone, data.config, { width: 1920, height: 1200 }).left}px`)
  // 没有 fish:screen 时用 window.innerWidth/Height（resize 事件）
  ui.callbacks.Screen(null)
  ui.windowListeners.resize()
  assert.equal(ui.fish.properties['--x'], `${small.left}px`)
})

test('renderer: without anchors.json wallpaper mode still runs and ready reports hasAnchors=false', async () => {
  const ui = renderer({ readyState: 'complete', wallpaperConfig: { config: null, sprites: null, error: '读不到' } })
  await new Promise(setImmediate)
  assert.deepEqual({ ...ui.readyInfo[0] }, { hasRoom: true, hasFish: true, hasAnchors: false })
  ui.callbacks.Mode('wallpaper')
  ui.send('fish:state', { state: 'idle' })
  assert.equal(ui.sprite.src, 'assets/sprites-v2/idle.png', '没有锚点就退回普通选图')
  assert.equal(ui.hotspot.hidden, true)
  ui.callbacks.ChatIncoming()
  assert.ok(ui.body.classList.contains('reading'))
})

test('preload exposes the wallpaper config and click-through bridges; CSS/HTML carry the wallpaper layer', () => {
  const preload = read('preload.cjs')
  assert.match(preload, /wallpaperConfig: \(\) => ipcRenderer\.invoke\('fish:wallpaper-config'\)/)
  assert.match(preload, /setIgnoreMouse: \(ignore\) => ipcRenderer\.send\('fish:set-ignore-mouse', Boolean\(ignore\)\)/)
  assert.match(preload, /onScreen: \(cb\) => on\('fish:screen', cb\)/)
  assert.match(read('index.html'), /<button id="phone-hotspot" hidden/)
  const css = read('fish.css')
  for (const token of ['--tint-brightness', '--tint-saturate', '--tint-color', 'mix-blend-mode: soft-light', 'body.wallpaper #fish', 'body.wallpaper #bubble', '#phone-hotspot']) assert.ok(css.includes(token), `fish.css 缺 ${token}`)
  assert.match(css, /body\.wallpaper \{ -webkit-app-region: no-drag; \}/)
})
