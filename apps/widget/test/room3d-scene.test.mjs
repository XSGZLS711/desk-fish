/**
 * 离线读取小屋与站姿的本地模型，给真实动作传入指定秒数。图形设备用替身，
 * 位图只读取内嵌 PNG 头和尺寸，画布只记录笔画端点。接触和取景用实际变形后的网格、
 * 相机与射线检查，明暗检查传给材质的光照和位置，不模拟最终像素。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as three from '../spike3d/vendor/three.module.js'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { lifeDurations, lifeRelease, lifeTargets } from '../room3d/actor/life.mjs'
import { walkFrame } from '../room3d/actor/walk.mjs'
import { createRoomScene, roomAnchors } from '../room3d/scene/index.mjs'
import { createActor } from '../room3d/actor/index.mjs'
import { canStand, planWalk, walkStart } from '../room3d/navigation.mjs'
import { clock, read } from './harness.mjs'

const { Box3, Vector3, Raycaster } = three
const down = new Vector3(0, -1, 0)
const house = new URL('../room3d/scene/room.glb', import.meta.url).href
const standing = new URL('../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url).href

// 记录每一笔末端经过缩放和贴入便笺后，在整张纸上的归一化坐标。
function canvas() {
  const paper = {}
  const context = {
    ends: [], beginPath() {}, moveTo() {}, fill() {}, bezierCurveTo() {},
    scale(x, y) { this.x = x; this.y = y },
    fillRect(x, y) { if (!x && !y) this.ends = [] },
    lineTo(x, y) { this.last = [x * this.x / paper.width, y * this.y / paper.height] },
    stroke() { this.ends.push(this.last) },
    drawImage(image, x, y, w, h) {
      this.ends = image.getContext('2d').ends.map(([u, v]) => [
        (x + u * w) * this.x / paper.width, (y + v * h) * this.y / paper.height,
      ])
    },
  }
  paper.getContext = () => context
  return paper
}

function localModel(url) {
  assert.ok(url === standing || url === house, '只允许读取本地小屋和站姿')
  const bytes = readFileSync(new URL(url))
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  for (const item of [...data.buffers, ...data.images ?? []]) assert.equal(item.uri, undefined, '模型必须自包含')
  return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
}

// 同一窗口重试时沿用地址表，才能发现上一次失败后遗留的图片。
function imageURLs() {
  const files = new Map()
  let id = 0
  return {
    files,
    createObjectURL(blob) {
      const url = 'blob:room/' + ++id
      files.set(url, blob)
      return url
    },
    revokeObjectURL(url) { files.delete(url) },
  }
}

// 两个模型并发加载，整个加载期只用这一组局部地址。无论哪一个失败都恢复原环境。
async function withLocalImages(load, urls, { images = [], reject } = {}) {
  const browser = {
    self: { URL: urls },
    async fetch(url) {
      assert.ok(urls.files.has(url), '禁止读取模型外的贴图')
      return { blob: () => urls.files.get(url) }
    },
    async createImageBitmap(blob) {
      assert.equal(blob.type, 'image/png')
      const bytes = Buffer.from(await blob.arrayBuffer())
      assert.equal(bytes.toString('hex', 0, 16), '89504e470d0a1a0a0000000d49484452', '缺少 PNG 签名或 IHDR')
      assert.equal(bytes.toString('hex', bytes.length - 12), '0000000049454e44ae426082', 'PNG 末尾不完整')
      const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
      assert.ok(width > 0 && height > 0)
      if (reject?.()) throw new Error('模拟位图解码失败')
      const bitmap = { width, height, closed: 0, close() { this.closed++ } }
      images.push(bitmap)
      return bitmap
    },
  }
  const saved = new Map()
  try {
    for (const [key, value] of Object.entries(browser)) {
      saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
      Object.defineProperty(globalThis, key, { value, configurable: true })
    }
    return { stage: await load(), images }
  } finally {
    for (const [key, previous] of saved) {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    }
  }
}

function studio(t, load = localModel, devicePixelRatio = 3) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', load)
  const sizes = [], freed = [], failures = [], time = clock(), urls = imageURLs()
  let scene, actor, camera, renderer
  class WebGLRenderer {
    constructor({ canvas, antialias }) { this.canvas = canvas; this.antialias = antialias; renderer = this }
    shadowMap = {}
    setDrawingBufferSize(w, h, ratio) { sizes.push([w, h, ratio]) }
    render(world, view) { scene = world; camera = view; world.updateMatrixWorld(true) }
    getContext() { return { isContextLost: () => Boolean(this.canvas.lost) } }
    dispose() { freed.push('绘制器') }
    forceContextLoss() {
      freed.push('图形上下文')
      this.canvas.lost = true
      this.canvas.dispatchEvent(new Event('webglcontextlost'))
    }
  }
  const source = read('room3d/stage.mjs').replace(/^import .*$/gm, '').replace(/^export /gm, '')
    .replaceAll('import.meta.url', JSON.stringify(new URL('../room3d/stage.mjs', import.meta.url).href))
  const create = runInNewContext(source + '\ncreateRoomStage', {
    URL, setTimeout: time.setTimeout, window: { devicePixelRatio }, T: { ...three, WebGLRenderer }, GLTFLoader, createRoomScene, canStand,
    createActor(options) {
      // 仅创建角色时需要纸张画布，随后立即恢复 Node 环境。
      const previous = globalThis.document
      globalThis.document = { createElement: canvas }
      try { actor = createActor(options); return actor } finally {
        if (previous === undefined) delete globalThis.document
        else globalThis.document = previous
      }
    },
  })
  const part = name => scene.getObjectByName(name)
  const point = name => part(name).getWorldPosition(new Vector3())
  const bounds = name => new Box3().setFromObject(part(name), true)
  async function start(options) {
    const screen = Object.assign(new EventTarget(), {
      clientWidth: 960, clientHeight: 640, lost: false,
      getBoundingClientRect() { return { left: 11, top: 23, width: this.clientWidth, height: this.clientHeight } },
    })
    const loadStage = () => create(screen, { onFailure: error => failures.push(error) })
    const { stage, images } = await withLocalImages(loadStage, urls, options)
    t.after(() => stage.dispose())
    if (!options?.reject) assert.equal(urls.files.size, 0, '加载器应成功读取并释放全部贴图地址')
    stage.render(0, 'wide')
    return { stage, actor, camera, screen, part, point, bounds, sizes, failures, scene, renderer, images }
  }
  return { start, freed, time, urls }
}

test('地毯可直走，经过床尾须绕行，返程保留落点，越界或落在家具上拒绝规划', () => {
  const from = { x: 0, z: 0 }, to = { x: 1.25, z: 1.4 }
  assert.ok(canStand(walkStart))
  for (const bad of [null, { x: NaN, z: 1 }, { x: -4, z: 1 }, { x: -.8, z: -.1 }, { x: 1.4, z: 0 }]) {
    assert.ok(!canStand(bad))
    assert.equal(planWalk(from, bad), null)
    assert.equal(planWalk(bad, from), null)
  }
  const rug = { x: -.6, z: .8 }, next = { x: .04, z: .8 }
  assert.deepEqual(planWalk(rug, rug), [rug])
  assert.deepEqual(planWalk(rug, next), [rug, next])
  assert.ok(!canStand({ x: to.x / 2, z: to.z / 2 }), '两点间直线经过床尾禁区')
  const route = planWalk(from, to)
  assert.ok(route.length > 2)
  assert.deepEqual([route[0], route.at(-1)], [from, to])
  assert.deepEqual(planWalk(to, from), route.toReversed())
  for (const [i, a] of route.slice(0, -1).entries()) {
    const b = route[i + 1]
    for (let k = 0; k <= 40; ++k) {
      assert.ok(canStand({ x: a.x + (b.x - a.x) * k / 40, z: a.z + (b.z - a.z) * k / 40 }))
    }
  }
})

test('自由走动只拾取可见的空地，地毯与地板均可点，人物和家具不被穿透', async t => {
  const { stage, screen, camera, point, part } = await studio(t).start()
  const walk = { start: { x: -.45, z: 1.28, yaw: 0 }, target: null }
  stage.render(0, 'wide', { walk })
  function pick(position, walking = true) {
    const { left, top, width, height } = screen.getBoundingClientRect()
    const p = position.clone().project(camera)
    assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1)
    return stage.pick(left + (p.x + 1) * width / 2, top + (1 - p.y) * height / 2, walking)
  }
  const surface = (name, x, z) =>
    new Raycaster(new Vector3(x, .1, z), down).intersectObject(part(name), true)[0].point
  const floor = surface('Floor', 1.2, 1.5), rug = surface('Rug', .05, .7)
  for (const pos of [floor, rug]) {
    assert.equal(pick(pos, false), null)
    const hit = pick(pos)
    assert.ok(hit && Math.hypot(hit.x - pos.x, hit.z - pos.z) < .002)
  }
  const hip = point('Hips')
  assert.equal(pick(hip), 'her', '点到她本人，不选中身后的地面')
  assert.equal(pick(point('Shade')), 'lamp')
  assert.equal(pick(new Vector3(-1.56, 0, 1.48)), null)
  walk.target = pick(floor)
  stage.render(0, 'wide', { walk })
  assert.deepEqual(pick(floor), walk.target, '落点标记不挡下一次点击')
  stage.render(20, 'wide', { walk })
  assert.ok(canStand(pick(hip)), '她走开后，原先被挡住的地毯才可点')
})

test('小窗在门边绕看时，侧墙和门不得遮住啾啾的头、身体和双脚', async t => {
  const { stage, screen, camera, part, point, bounds } = await studio(t).start()
  screen.clientWidth = 540
  screen.clientHeight = 360
  for (const [x, z, orbit] of [[1.35, 1.55, 1.5], [1.36, 1.26, Math.PI / 2]]) {
    const start = { x, z, yaw: 0 }
    assert.ok(canStand(start))
    stage.render(0, 'side', { walk: { start, target: null }, orbit })
    const room = []
    part('Floor').parent.traverseVisible(obj => { if (obj.isMesh && obj.material.opacity > 0) room.push(obj) })
    // 门板有时只挡鞋面，两个脚踝仍然可见，因此还要检查两只鞋的网格中心。
    for (const name of ['Head', 'Hips', 'FootL', 'FootR', '29__左皮鞋', '28__右皮鞋']) {
      const mark = name.endsWith('鞋') ? bounds(name).getCenter(new Vector3()) : point(name)
      const p = mark.clone().project(camera)
      assert.ok([p.x, p.y, p.z].every(c => Math.abs(c) < 1), name + ' 应在画面内')
      const near = p.setZ(-1).unproject(camera)
      const ray = new Raycaster(near, mark.clone().sub(near).normalize(), 0, near.distanceTo(mark))
      const [hit] = ray.intersectObjects(room, false)
      assert.ok(!hit, name + ' 被 ' + hit?.object.name + ' 挡住')
    }
  }
})

test('靠近小鲸鱼的侧拍不让近裁剪面剖开软墩和矮柜', async t => {
  const { stage, camera, part } = await studio(t).start()
  const point = new Vector3()
  function depths(group) {
    let nearest = Infinity, farthest = -Infinity
    for (let node = group; node; node = node.parent) if (!node.visible) return { nearest, farthest }
    group.traverseVisible(node => {
      if (!node.isMesh) return
      const vertices = node.geometry.attributes.position
      for (let i = 0; i < vertices.count; ++i) {
        const depth = -point.fromBufferAttribute(vertices, i)
          .applyMatrix4(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z
        nearest = Math.min(nearest, depth)
        farthest = Math.max(farthest, depth)
      }
    })
    return { nearest, farthest }
  }
  const stool = part('鲸鱼软墩'), cabinet = part('LowCabinet')
  assert.ok(stool && cabinet)
  const approaching = [[1.1, 1.6], [1.2, 1.79], [1.28, 1.88], [1.34, 1.98], [1.36, 2.04]]
  for (const [x, z] of approaching) {
    assert.ok(canStand({ x, z }))
    stage.render(0, 'side', { walk: { start: { x, z, yaw: 1.2 } }, autonomous: true, orbit: 0 })
    const soft = depths(stool), front = depths(cabinet)
    assert.ok(Number.isFinite(soft.nearest) && soft.nearest >= camera.near, '软墩和鲸鱼应完整留在近裁剪面之后')
    assert.ok(front.nearest >= camera.near || front.farthest <= camera.near, '矮柜不能部分被近裁剪面剖开')
  }
  stage.render(0, 'side', { walk: { start: lifeTargets.plush }, orbit: 0 })
  assert.equal(part('Front').visible, true, '从自主切到手动恢复原有前墙')
})

// 以踝部离地、重心离开原位和最终站定计步计时，不读规划器内部的步数或分段。
function stride(distance, degrees = 0, redirect, style) {
  const start = redirect ? { x: -.7, z: 1.39, yaw: Math.PI / 2 }
    : { x: -1, z: 1.44, yaw: Math.PI / 2 - degrees * Math.PI / 180 }
  const walk = { start, style, target: { x: start.x + distance, z: start.z } }
  const target = redirect ?? walk.target
  const floor = roomAnchors(), route = distance + ' 米，' + degrees + ' 度'
  let prev = walkFrame(walk, 0, floor).pose, lifted, steps = 0, departure
  for (let i = 1; i <= 600; i++) {
    if (redirect && i === 21) walk.target = redirect
    const { pose, walk: state } = walkFrame(walk, i / 60, floor)
    const l = pose.L.position, r = pose.R.position
    const foot = Math.abs(l.y - r.y) > .015 ? Math.sign(l.y - r.y) : 0
    if (foot && foot !== lifted) steps++
    lifted = foot
    assert.ok(canStand(state) && pose.p.distanceTo(prev.p) < .02 && Math.abs(pose.yaw - prev.yaw) < .08, route + ' 身体跳变')
    assert.ok(Math.min(l.distanceTo(prev.L.position), r.distanceTo(prev.R.position)) < .001, route + ' 双脚滑动')
    assert.ok((l.x - r.x) * Math.cos(pose.yaw) - (l.z - r.z) * Math.sin(pose.yaw) > .07, route + ' 双脚交叉')
    prev = pose
    if (state.x - start.x > .01) departure ??= i / 60
    if (!state.moving) {
      assert.ok(state.reachable && Math.hypot(state.x - target.x, state.z - target.z) < .001, route + ' 未到达')
      return { steps, departure, duration: i / 60 }
    }
  }
  assert.fail(route + ' 超时')
}

test('自由走两米迈开步子，近处落一步后收脚，不拆成小碎步', () => {
  const full = stride(2)
  assert.ok(full.steps >= 8 && full.steps <= 10 && full.duration > 4 && full.duration < 5.3, JSON.stringify(full))
  for (const d of [.02, .21]) {
    const near = stride(d)
    assert.ok(near.steps > 0 && near.steps <= 2 && near.duration < 1.1, JSON.stringify(near))
  }
})

test('大角度转身尽早迈出，邻近角度的转弯耗时连续', () => {
  for (const angle of [90, -90, 179.9, -179.9, 180]) {
    const turn = stride(.6, angle)
    assert.ok(turn.departure < (Math.abs(angle) > 90 ? 1.2 : .8), angle + ' 度原地踏步过久')
  }
  for (const [a, b] of [[25.1, 25.3], [51.5, 51.6], [118, 118.1]]) {
    assert.ok(Math.abs(stride(.6, a).duration - stride(.6, b).duration) < .15, a + ' 度附近多等了一步')
  }
  // 从静止转身挪两厘米，或第一步离地后改点。沿临界值两侧扫描，不能只把停顿挪到邻近方向。
  const short = [], redirects = []
  for (let i = -12; i <= 12; i++) {
    short.push(stride(.02, 118 + i).duration)
    redirects.push(stride(2, 0, { x: .09, z: 1.195 + i * .01 }).duration)
  }
  const jump = times => Math.max(...times.slice(1).map((t, i) => Math.abs(t - times[i])))
  const gaps = [jump(short), jump(redirects)]
  assert.ok(gaps.every(gap => gap < .15), '挪步和改点相邻耗时差（秒）' + gaps)
})

test('好奇走姿途中改点，转向收脚不额外套用终点减速', () => {
  let previous
  for (let i = -12; i <= 12; i++) {
    const goal = { x: .09, z: 1.195 + i * .01 }
    const { duration } = stride(2, 0, goal, 'curious')
    if (previous != null) {
      const gap = Math.abs(duration - previous)
      assert.ok(gap < .15, '目标相差一厘米，耗时相差 ' + gap + ' 秒')
    }
    previous = duration
  }
})

test('迈步中折返时头先转向，临落脚连点不跳头、手掌或发尾', async t => {
  const { stage, part, point } = await studio(t).start()
  const start = { x: -1, z: 1.44, yaw: Math.PI / 2 }, target = { x: 1, z: 1.44 }
  const walk = { start, target }, hair = part('00__长发右和后发')
  const { position } = hair.geometry.attributes
  let tip = 0
  for (let i = 1; i < position.count; i++) if (position.getY(i) < position.getY(tip)) tip = i
  const rotation = name => part(name).getWorldQuaternion(new three.Quaternion())
  // 用同时刻直行的头部姿态作参照，排除呼吸和左右摆肩的影响。
  const straight = { start, target }
  stage.render(0, 'side', { walk: straight })
  const heads = new Map()
  for (let i = 72; i <= 88; i++) {
    stage.render(i / 60, 'side', { walk: straight })
    heads.set(i, rotation('Head'))
  }
  let previous, lead = 0, state
  function sample(i, same = false) {
    const state = stage.render(i / 60, 'side', { walk }).walk
    const marks = ['Hips', 'HandL', 'HandR', 'Middle02L', 'Middle02R'].map(point)
    marks.push(hair.getVertexPosition(tip, new Vector3()).applyMatrix4(hair.matrixWorld))
    const angles = ['Head', 'HandL', 'HandR'].map(rotation)
    if (previous) {
      assert.ok(marks.every((p, j) => p.distanceTo(previous.marks[j]) < (same ? .001 : .04)), i + ' 帧位置跳变')
      assert.ok(angles.every((q, j) => q.angleTo(previous.angles[j]) < (same ? .001 : .16)), i + ' 帧朝向跳变')
    }
    previous = { marks, angles }
    return state
  }
  for (let i = 0; i <= 420; i++) {
    state = sample(i)
    if (heads.has(i) && Math.abs(state.yaw - start.yaw) < .01) {
      lead = Math.max(lead, heads.get(i).angleTo(previous.angles[0]))
    }
    // 1.2 秒折返，第三步落地前后迅速改回直行再折返。同一时刻必须保持上一帧姿态。
    if ([72, 88, 90].includes(i)) {
      walk.target = i === 88 ? target : start
      sample(i, true)
    }
  }
  assert.ok(lead > .03, '折返前应先望向新方向')
  const hip = point('Hips')
  assert.ok(!state.moving && Math.hypot(hip.x - start.x, hip.z - start.z) < .003)
})

test('迈步中改点先踩稳，头发随步伐摆动，绕看不重置角色，多次往返都能站定', async t => {
  const { stage, point, part, camera } = await studio(t).start()
  const left = { x: -1.15, z: 1.44 }, right = { x: 1.15, z: 1.44 }
  const walk = { start: { ...left, yaw: Math.PI / 2 }, target: right }
  const feet = () => ['FootL', 'FootR'].map(point)
  const render = (at, shot = 'wide', orbit = 0) => stage.render(at, shot, { walk, orbit })
  render(0)
  const hair = part('HairEnd').quaternion.clone()
  let at = 1.2
  assert.ok(render(at, 'side').walk.moving)
  const hip = point('Hips'), ankles = feet(), view = camera.position.clone()
  assert.ok(Math.abs(ankles[0].y - ankles[1].y) > .025, '改点时一只脚已经抬起')
  assert.ok(hair.angleTo(part('HairEnd').quaternion) > .01)
  walk.target = left
  render(at, 'side', 1)
  assert.ok(camera.position.distanceTo(view) > .5)
  assert.ok(point('Hips').distanceTo(hip) < .001 && feet().every((p, j) => p.distanceTo(ankles[j]) < .001))
  let last = ankles, previous = hip
  for (let i = 0; i < 240; ++i) {
    const { walk: pose } = render(at += .05)
    const next = feet(), p = point('Hips')
    assert.ok(canStand(pose) && p.distanceTo(previous) < .06, '改道不能瞬移或走进禁区')
    assert.ok(next.some((foot, j) => foot.distanceTo(last[j]) < .003), '折返时至少一只脚应踩稳')
    last = next
    previous = p
    if (!pose.moving) break
  }
  for (const target of [left, right, left]) {
    if (target !== walk.target) {
      walk.target = target
      assert.ok(render(at).walk.moving)
      at += 15
    }
    const pose = render(at).walk, p = point('Hips')
    assert.ok(pose.reachable && !pose.moving && Math.hypot(p.x - target.x, p.z - target.z) < .003)
    assert.equal(render(at += 2).fps, 12, '余摆结束后恢复低频')
  }
})

test('站定伸懒腰时真实骨架双手上抬且双脚着地，中途打断平稳收手', async t => {
  const { stage, point } = await studio(t).start()
  const walk = { target: null }, hands = () => ['HandL', 'HandR'].map(point)
  const feet = () => ['FootL', 'FootR'].map(point)
  const gesture = { name: 'stretch', at: 0 }
  const state = { walk, gesture, autonomous: true }
  stage.render(0, 'wide', state)
  const initialFeet = feet(), initialHands = hands()
  let largestLift = 0
  for (let i = 1; i <= 150; ++i) {
    const frame = stage.render(i / 60, 'wide', state)
    assert.equal(frame.walk.moving, false)
    assert.ok(frame.fps >= 30, '伸懒腰应以动作帧率播放')
    assert.ok(feet().every((foot, j) => foot.distanceTo(initialFeet[j]) < .004), '伸懒腰时双脚不应漂移')
    largestLift = Math.max(largestLift, Math.min(...hands().map((hand, j) => hand.y - initialHands[j].y)))
  }
  assert.ok(largestLift > .16, '两只手应同时明显抬起')
  const before = hands()
  gesture.until = 2.5
  stage.render(gesture.until, 'wide', state)
  assert.ok(hands().every((hand, j) => hand.distanceTo(before[j]) < .002), '同一时刻收到打断不跳手')
  walk.target = { x: -.6, z: .85 }
  const takingOver = stage.render(gesture.until, 'wide', state)
  assert.ok(!takingOver.walk.moving, '点地后应留出手势收尾时间')
  assert.ok(hands().every((hand, j) => hand.distanceTo(before[j]) < .002), '点地同帧也不能跳手')
  assert.equal(stage.render(gesture.until + .18, 'wide', state).walk.moving, false)
  const at = gesture.until + lifeRelease + .04
  assert.equal(stage.render(at, 'wide', state).walk.moving, true, '收手后开始走向点选位置')
  const recovered = hands()
  stage.render(at, 'wide', { walk })
  assert.ok(hands().every((hand, j) => hand.distanceTo(recovered[j]) < .004), '打断后双手回到站姿')
})

test('自主路线按地面可达空间行走，分别在窗边、布偶和床边朝向目标收步', async t => {
  const { stage, point } = await studio(t).start()
  const walk = {}
  const state = { walk, autonomous: true }
  let at = 0
  stage.render(at, 'wide', state)
  for (const [name, target] of Object.entries(lifeTargets)) {
    assert.ok(canStand(target), name + ' 的站点必须是空地')
    walk.target = target
    let frame = stage.render(at, 'wide', state), previous = point('Hips'), moved = false
    for (let i = 0; i < 840 && frame.walk.moving; ++i) {
      at += 1 / 60
      frame = stage.render(at, 'wide', state)
      const hip = point('Hips')
      assert.ok(canStand(frame.walk), name + ' 途中不能走进家具')
      assert.ok(hip.distanceTo(previous) < .04, name + ' 途中不能瞬移')
      moved ||= hip.distanceTo(previous) > .002
      previous = hip
    }
    assert.ok(moved && frame.walk.reachable && !frame.walk.moving, name + ' 应自行迈步到目的地')
    assert.ok(Math.hypot(frame.walk.x - target.x, frame.walk.z - target.z) < .003)
    const error = frame.walk.yaw - target.yaw
    assert.ok(Math.abs(Math.atan2(Math.sin(error), Math.cos(error))) < .01, name + ' 应面对目标收脚')
  }
})

test('戳她时双脚和站位不动，头会歪一下再复原，睡着时不睁眼', async t => {
  const { stage, scene, point } = await studio(t).start()
  const lids = []
  scene.traverse(node => {
    const lid = node.morphTargetDictionary?.['闭眼']
    if (lid != null) lids.push(() => node.morphTargetInfluences[lid])
  })
  const shape = () => ['Head', 'FootL', 'FootR', 'Hips'].map(name =>
    scene.getObjectByName(name).matrixWorld.toArray())
  const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
  const look = (at, state) => { const { fps } = stage.render(at, 'wide', state); return { fps, bones: shape() } }
  const walk = { start: lifeTargets.window, style: 'daily' }
  for (const state of [{ walk, autonomous: true }, { command: { activity: 'view', id: 1 }, motion: undefined }]) {
    for (let at = 0; at < 4; at += .1) look(at, state)
    const before = look(4, state)
    const during = look(4, { ...state, poke: { at: 3.4 } })
    assert.equal(during.fps, 60, '回应时要流畅')
    assert.ok(far(during.bones[0], before.bones[0]) > .01, '头应歪一下')
    for (const i of [1, 2, 3]) assert.ok(far(during.bones[i], before.bones[i]) < 1e-6, '双脚和髋部不动')
    assert.ok(far(look(4, { ...state, poke: { at: 2.5 } }).bones[0], before.bones[0]) < 1e-6, '一秒半后完全复原')
  }
  const nap = { walk: { start: lifeTargets.bed, style: 'daily' }, gesture: { name: 'bed', at: 0 }, autonomous: true }
  for (let t = 0; t < 1.5; t += .1) {
    stage.render(20 + t, 'wide', { ...nap, poke: { at: 20, asleep: true } })
    assert.ok(lids.every(read => read() > .8), '嘟囔时仍闭着眼')
  }
  assert.ok(point('Head'))
})

test('床边打盹后眼皮闭合并降频，醒来退出动作恢复睁眼', async t => {
  const { stage, scene } = await studio(t).start()
  const eyes = []
  scene.traverse(node => {
    const lid = node.morphTargetDictionary?.['闭眼']
    if (lid != null) eyes.push(() => node.morphTargetInfluences[lid])
  })
  assert.ok(eyes.length, '需读取实际站姿的闭眼变形权重')
  const walk = { start: lifeTargets.bed, style: 'daily' }
  const gesture = { name: 'bed', at: 0 }
  const state = { walk, gesture, autonomous: true }
  for (const at of [lifeDurations.bed + .2, 65, 239]) {
    assert.equal(stage.render(at, 'wide', state).fps, 6, '持续闭眼时应按每秒六帧绘制')
    assert.ok(eyes.every(read => read() > .8), '打盹后眼睛应持续闭合')
  }
  const at = 240
  gesture.until = at
  stage.render(at + lifeRelease + .3, 'wide', state)
  assert.ok(eyes.every(read => read() < .2), '醒后应睁眼')
})

test('窗边站稳后侧向扫视两边，再转回窗前', async t => {
  const { stage, part, point } = await studio(t).start()
  const state = { walk: { start: lifeTargets.window }, gesture: { name: 'window', at: 0 }, autonomous: true }
  const head = () => part('Head').getWorldQuaternion(new three.Quaternion())
  stage.render(0, 'wide', state)
  const original = head(), feet = ['FootL', 'FootR'].map(point)
  stage.render(1.7, 'wide', state)
  const first = head()
  stage.render(4.7, 'wide', state)
  assert.ok(first.angleTo(head()) > .5, '真实头部朝向应扫过窗户两侧')
  assert.ok(['FootL', 'FootR'].map(point).every((p, i) => p.distanceTo(feet[i]) < .004))
  stage.render(lifeDurations.window + .2, 'wide', state)
  assert.ok(original.angleTo(head()) < .05, '看完回到自然朝向')
})

test('两次抚摸时右手指尖贴近真实鲸鱼网格，准备与收手时留有距离', async t => {
  const { stage, part } = await studio(t).start()
  const walk = { start: lifeTargets.plush }, gesture = { name: 'plush', at: 0 }
  const state = { walk, gesture, autonomous: true }
  const toy = part('WelcomingWhale')
  assert.ok(toy?.isMesh, '门边应有独立的可触摸小鲸鱼')
  const toyVertices = Array.from({ length: toy.geometry.attributes.position.count }, (_, i) =>
    toy.getVertexPosition(i, new Vector3()).applyMatrix4(toy.matrixWorld))
  function distance(at) {
    stage.render(at, 'wide', state)
    let nearest = Infinity
    visit(part('38__右指末节'), p => {
      for (const v of toyVertices) nearest = Math.min(nearest, p.distanceToSquared(v))
    })
    return Math.sqrt(nearest)
  }
  assert.ok(distance(0) > .04)
  assert.ok(distance(1.8) < .003, '第一次抚摸应触到鲸鱼背部')
  assert.ok(distance(3.1) < .003, '第二次抚摸应再次触到')
  assert.ok(distance(lifeDurations.plush) > .04, '摸完把手收回')
})

test('从床边交替迈步，支撑脚停在地毯或地面，转身落座后与坐垫一起移到书桌', async t => {
  const { stage, point, part, bounds } = await studio(t).start()
  const start = point('Hips')
  assert.ok(bounds('Bed').distanceToPoint(start) < .65)
  const feet = ['FootL', 'FootR'], shoes = ['29__左皮鞋', '28__右皮鞋']
  const floor = [part('Floor'), part('Rug')]
  let previous, lastSupport, count = 0
  for (let i = 0; i <= 76; ++i) {
    const { fps } = stage.render(i / 10, 'side')
    assert.equal(fps, 60, '迈步、转身和拉凳需保持流畅')
    const ankles = feet.map(point)
    const chair = bounds('Chair')
    const gaps = ankles.map((ankle, j) => {
      const [hit] = new Raycaster(ankle, down).intersectObjects(floor, true)
      const sole = bounds(shoes[j])
      assert.ok(!sole.intersectsBox(chair), i / 10 + ' 秒鞋子穿过凳子')
      return sole.min.y - hit.point.y
    })
    assert.ok(Math.abs(Math.min(...gaps)) < .003, i / 10 + ' 秒没有踩稳')
    const support = gaps[0] < gaps[1] ? 0 : 1
    if (Math.max(...gaps) > .02 && support !== lastSupport) { count++; lastSupport = support }
    if (previous) assert.ok(ankles.some((a, j) => a.distanceTo(previous[j]) < .003), i / 10 + ' 秒双脚滑动')
    previous = ankles
  }
  assert.ok(count >= 8, '应有多次左右脚交替支撑')
  const before = point('Hips')
  assert.ok(before.y < start.y - .13 && before.distanceTo(start) > 1)
  for (const at of [7.6, 8.1, 8.6, 12]) {
    stage.render(at, 'side')
    const seat = bounds('Chair'), hip = point('Hips')
    const above = hip.clone().setY(seat.max.y)
    assert.ok(seat.containsPoint(above) && hip.y > seat.max.y && hip.y < seat.max.y + .12)
    for (const name of ['10__左腿', '12__右腿']) {
      let gap = Infinity
      visit(part(name), p => { gap = Math.min(gap, seat.distanceToPoint(p)) })
      assert.ok(gap < .015, at + ' 秒大腿离开坐垫')
    }
  }
  assert.ok(bounds('Desk').distanceToPoint(point('Hips')) < bounds('Desk').distanceToPoint(before) - .2)
  for (const shoe of shoes) assert.ok(Math.abs(bounds(shoe).min.y - bounds('Floor').max.y) < .003)
})

test('直行时摆动脚有明显净空，另一只鞋在整段迈步中钉住同一落脚点', async t => {
  const { stage, part, point, bounds } = await studio(t).start()
  const floor = [part('Floor'), part('Rug')]
  const shoes = ['29__左皮鞋', '28__右皮鞋']
  const height = bounds(shoes[0]).getSize(new Vector3()).y
  const steps = []
  let step
  for (let i = 15; i <= 168; ++i) {
    stage.render(i / 30, 'side')
    const feet = shoes.map((name, j) => {
      const box = bounds(name), ankle = point(j ? 'FootR' : 'FootL')
      const [hit] = new Raycaster(ankle, down).intersectObjects(floor, true)
      return { center: box.getCenter(new Vector3()), gap: box.min.y - hit.point.y }
    })
    const swing = feet[0].gap > feet[1].gap ? 0 : 1
    const free = feet[swing], planted = feet[1 - swing]
    if (free.gap < .01) { step = null; continue }
    if (step?.swing !== swing) {
      step = { swing, anchor: planted.center, start: free.center, peak: 0 }
      steps.push(step)
    }
    assert.ok(Math.abs(planted.gap) < .003 && planted.center.distanceTo(step.anchor) < .003, '支撑鞋滑动或离地')
    step.peak = Math.max(step.peak, free.gap)
    step.travel = free.center.clone().sub(step.start).setY(0).length()
  }
  const strides = steps.filter(s => s.travel > 2 * height)
  assert.ok(strides.length >= 5 && strides.every((s, i) => s.swing !== strides[i - 1]?.swing))
  for (const s of strides) assert.ok(s.peak > height / 2, '大步向前时整只鞋底至少抬过半只鞋高')
})

// 在直行段逐帧找转向点。以身体为参照剔除行进和转弯，不依赖预先写好的步点秒数。
function stagger(samples, label) {
  const peaks = []
  for (let i = 12; i < samples.length - 12; ++i) {
    const row = samples[i], window = samples.slice(i - 12, i + 13)
    const sign = Math.sign(row.lead)
    const peak = key => window.reduce((a, b) => sign * a[key] >= sign * b[key] ? a : b)
    if (Math.abs(row.lead) < .01 || peak('lead') !== row) continue
    const after = peak('follow')
    const lag = window.indexOf(after) - 12
    assert.ok(lag >= 2 && lag < 12, label + '应略晚转向，实测相差 ' + lag + ' 帧')
    peaks.push(after)
  }
  assert.ok(peaks.length >= 5, label + '应在连续多步中保持错相')
  return peaks
}

test('双腕随步子交替摆动，落后于肩头，手掌也随前臂转动', async t => {
  const { stage, part, point } = await studio(t).start()
  const model = part('Root').parent, samples = []
  for (let i = 60; i <= 285; ++i) {
    stage.render(i / 60, 'wide')
    const forward = model.getWorldDirection(new Vector3())
    const depth = name => point(name + 'L').sub(point(name + 'R')).dot(forward)
    const inverse = model.getWorldQuaternion(new three.Quaternion()).invert()
    const palms = ['HandL', 'HandR'].map(name => part(name).getWorldQuaternion(new three.Quaternion()).premultiply(inverse))
    samples.push({ lead: depth('UpperArm'), follow: depth('Hand'), feet: depth('Foot'), palms })
  }
  let previous
  for (const swing of stagger(samples, '手腕')) {
    assert.ok(Math.abs(swing.follow) > .07 && swing.follow * swing.feet < 0, '迈腿时对侧手向前摆')
    if (previous) {
      assert.ok(swing.follow * previous.follow < 0)
      for (const [i, palm] of swing.palms.entries()) assert.ok(palm.angleTo(previous.palms[i]) > .15, '手掌不能锁死')
    }
    previous = swing
  }
})

// 沿床尾的空地直行，测量时以身体为参照，不依赖镜头方向。
function straightWalk() {
  return { walk: { start: { x: -1.15, z: 1.45, yaw: Math.PI / 2 }, target: { x: 1.15, z: 1.45 } } }
}

// 同一路线同一机位，取模型上实际的踝、头、髋和手腕，不读步态配置。
function twoMetres(style) {
  return { start: { x: -1, z: 1.44, yaw: Math.PI / 2 }, target: { x: 1, z: 1.44 }, style }
}

test('不同走姿改变脚步和上身动作，好奇先探头再走，未知值按日常走', async t => {
  const { stage, point } = await studio(t).start()
  function measure(style) {
    const walk = twoMetres(style)
    let start, foot, steps = 0, lift = 0, arms = 0, lean = 0, peek = 0, first, near
    for (let i = 0; i <= 180; i++) {
      const time = i / 15
      const state = stage.render(time, 'side', { walk }).walk
      const l = point('FootL'), r = point('FootR'), head = point('Head'), hip = point('Hips')
      start ??= { l, r, head }
      if (Math.max(l.distanceTo(start.l), r.distanceTo(start.r)) > .003) first ??= time
      if (!first) peek = Math.max(peek, head.x - start.head.x)
      if (hip.x > .7) near ??= time
      const swing = Math.abs(l.y - r.y) > .015 ? Math.sign(l.y - r.y) : 0
      if (swing && swing !== foot) steps++
      foot = swing
      lift = Math.max(lift, Math.abs(l.y - r.y))
      arms = Math.max(arms, Math.abs(point('HandL').x - point('HandR').x))
      lean = Math.max(lean, head.x - hip.x)
      if (!state.moving) {
        assert.ok(state.reachable && Math.hypot(hip.x - walk.target.x, hip.z - walk.target.z) < .003)
        assert.equal(stage.render(time + 2, 'side', { walk }).fps, 12, '站稳后恢复低频')
        return { time, steps, lift, arms, lean, peek, first, finish: time - near }
      }
    }
    assert.fail(style + ' 走不到终点')
  }
  const daily = measure('daily'), hurry = measure('hurry'), happy = measure('happy')
  const sleepy = measure('sleepy'), curious = measure('curious')
  assert.deepEqual(measure(), daily)
  assert.deepEqual(measure('unknown'), daily)
  assert.ok(hurry.time < daily.time - .3 && hurry.lean > daily.lean + .005, '赶去收信时加快并探身向前')
  assert.ok(happy.lift > daily.lift + .005 && happy.arms > daily.arms + .005, '开心时抬腿和摆臂更明显')
  assert.ok(sleepy.steps > daily.steps && sleepy.time > daily.time + .5, '困倦时步幅小，走得慢')
  assert.ok(curious.first > daily.first + .1 && curious.peek > .003 && curious.finish > daily.finish + .1,
    '好奇时双脚站稳先探头，靠近终点减速')
})

test('切换走姿在途生效，连点换姿并折返时保持支撑，重复画同一时刻不跳帧', async t => {
  const { stage, point, part } = await studio(t).start()
  const walk = twoMetres('daily')
  const changes = new Map([[25, 'hurry'], [125, 'happy'], [128, 'sleepy'], [129, 'curious'], [135, 'daily']])
  let previous, state, progress
  function sample(i, same = false) {
    state = stage.render(i / 60, 'side', { walk }).walk
    const marks = ['FootL', 'FootR', 'Hips', 'HandL', 'HandR', 'HairEnd'].map(point)
    const angles = ['Head', 'HandL', 'HandR'].map(name => part(name).getWorldQuaternion(new three.Quaternion()))
    if (previous) {
      const distances = marks.map((p, j) => p.distanceTo(previous.marks[j]))
      assert.ok(Math.min(distances[0], distances[1]) < .001, i + ' 帧双脚滑动')
      assert.ok(Math.max(...distances) < (same ? .001 : .05), i + ' 帧身体或发尾跳变')
      assert.ok(angles.every((q, j) => q.angleTo(previous.angles[j]) < (same ? .001 : .16)), i + ' 帧头或手掌跳变')
    }
    previous = { marks, angles }
  }
  for (let i = 0; i <= 480; i++) {
    sample(i)
    if (i === 120) progress = state.x
    if (changes.has(i)) {
      walk.style = changes.get(i)
      if (i === 128) walk.target = walk.start
      sample(i, true)
    }
  }
  const control = twoMetres('daily')
  walkFrame(control, 0, {})
  assert.ok(progress > walkFrame(control, 2, {}).walk.x + .03, '在同一段路上改成赶路要真的加快')
  assert.ok(!state.moving && Math.hypot(state.x - walk.start.x, state.z - walk.start.z) < .001)
})

test('自由直行时两腕能摆回肩下，手掌顺着前臂，掌心向内、拇指一侧朝前', async t => {
  const { stage, point, part } = await studio(t).start()
  const playback = straightWalk(), model = part('Root').parent
  const span = { L: [], R: [] }
  stage.render(0, 'wide', playback)
  for (let i = 6; i <= 36; ++i) {
    assert.ok(stage.render(i / 12, 'side', playback).walk.moving)
    const forward = model.getWorldDirection(new Vector3())
    for (const side of ['L', 'R']) {
      const at = name => point(name + side)
      const wrist = at('Hand'), forearm = wrist.clone().sub(at('Forearm'))
      const palm = at('Middle01').sub(wrist), across = at('Index01').sub(at('Little01')).normalize()
      assert.ok(forearm.angleTo(palm) < Math.PI / 9, side + ' 腕部折角过大')
      // 从真实指根和手腕构造掌面，不依赖骨骼各自的局部朝向。
      const sign = side === 'L' ? 1 : -1
      const normal = new Vector3().crossVectors(palm, across).normalize().multiplyScalar(sign)
      const inward = forward.clone().cross(new Vector3(0, 1, 0)).multiplyScalar(sign)
      assert.ok(normal.dot(inward) > Math.SQRT1_2 && across.dot(forward) > Math.cos(Math.PI / 6), side + ' 手掌翻转')
      span[side].push(wrist.sub(at('UpperArm')).dot(forward) / palm.length())
    }
  }
  for (const offsets of Object.values(span)) {
    assert.ok(Math.max(...offsets) > 1 && Math.min(...offsets) < .25, '前摆跨过一掌，后摆回到肩下')
  }
})

test('走路时指尖自然收拢，中指朝手心微弯，不摊平也不握拳', async t => {
  const { stage, point, part } = await studio(t).start()
  const playback = straightWalk()
  stage.render(0, 'wide', playback)
  stage.render(1, 'close', playback)
  for (const [side, arm, ends] of [['L', '31__左臂和手', '35__左指末节'], ['R', '30__右臂和手', '38__右指末节']]) {
    const at = name => point(name + side), wrist = at('Hand'), tips = {}
    for (const name of [arm, ends]) visit(part(name), (p, bone) => {
      if (!/^(Index|Middle|Little)[LR]$/.test(bone)) return
      if (!tips[bone] || p.distanceToSquared(wrist) > tips[bone].distanceToSquared(wrist)) tips[bone] = p.clone()
    })
    const spread = tips['Index' + side].distanceTo(tips['Little' + side])
    const across = at('Index01').sub(at('Little01'))
    assert.ok(spread < 1.3 * across.length(), side + ' 指尖比指根分得过开')
    const mid = at('Middle01'), joint = at('Middle02'), end = tips['Middle' + side].sub(joint)
    const normal = mid.clone().sub(wrist).cross(across).normalize().multiplyScalar(side === 'L' ? 1 : -1)
    const angle = joint.sub(mid).angleTo(end)
    assert.ok(end.dot(normal) > 0 && angle > Math.PI / 12 && angle < Math.PI / 3, side + ' 中指应略向掌内弯曲')
  }
})

test('前后发梢各自弯曲，停步后收拢，落座时避开坐垫，取笔时右鬓让开', async t => {
  const { stage, part, bounds } = await studio(t).start()
  const playback = straightWalk(), scale = part('Root').parent.getWorldScale(new Vector3()).x
  // 在蒙皮前读取变形后的顶点，去掉头和整束骨骼旋转，只量发片本身的弯曲。
  function marks(mesh) {
    const { position } = mesh.geometry.attributes
    const box = new Box3().setFromBufferAttribute(position)
    const low = box.min.y + (box.max.y - box.min.y) / 6
    let front, back, side, root
    for (let i = 0; i < position.count; ++i) {
      if (root == null || position.getY(i) > position.getY(root)) root = i
      if (position.getY(i) > low) continue
      if (front == null || position.getZ(i) > position.getZ(front)) front = i
      if (back == null || position.getZ(i) < position.getZ(back)) back = i
      if (side == null || Math.abs(position.getX(i)) > Math.abs(position.getX(side))) side = i
    }
    return () => [front, back, side, root].map(i =>
      three.Mesh.prototype.getVertexPosition.call(mesh, i, new Vector3()).multiplyScalar(scale))
  }
  const hair = marks(part('00__长发右和后发')), temple = marks(part('07__右鬓角'))
  stage.render(0, 'wide', playback)
  const standing = hair()
  const offsets = () => hair().map((p, i) => p.sub(standing[i]))
  let peak = 0, previous = offsets()
  for (let i = 1; i <= 48; ++i) {
    stage.render(i / 24, 'side', playback)
    const frame = offsets()
    assert.ok(frame[3].length() < .001, '发根应贴头')
    assert.ok(frame.every((p, j) => p.length() < .07 && p.distanceTo(previous[j]) < .02), '发束不应跳变')
    peak = Math.max(peak, Math.min(frame[0].length(), frame[1].length(), frame[0].distanceTo(frame[1])))
    previous = frame
  }
  assert.ok(peak > .005, '前后发梢都要有形变，不能整片一起移动')
  assert.ok(!stage.render(12, 'side', playback).walk.moving)
  assert.ok(offsets().every(p => p.length() < .002), '站定后发梢收回')
  // 落座中途发梢正好掠过坐垫。按实物的圆边收进 13 毫米，略过绗缝和软垫表面，
  // 只检查明确处于内芯的区域。这里使用蒙皮后的世界坐标，椅子和头发都在动。
  for (let frame = 426; frame <= 432; ++frame) {
    stage.render(frame / 60, 'side')
    const core = bounds('坐垫')
    core.min.add(new Vector3(.013, .002, .013))
    core.max.sub(new Vector3(.013, .018, .013))
    assert.ok(!core.isEmpty())
    for (const name of ['00__长发右和后发', '01__长发左侧', '04__后发左内层']) {
      visit(part(name), p => {
        if (core.containsPoint(p)) assert.fail(name + ' 在第 ' + frame + ' 帧穿进坐垫')
      })
    }
  }
  stage.render(8.3, 'side')
  const [front, back, side] = offsets(), resting = temple()[2]
  assert.ok(front.z < -.05 && back.z < -.05 && side.x * Math.sign(standing[2].x) > .025, '坐姿发尾向后展开')
  stage.render(9.2, 'close')
  assert.ok(temple()[2].z < resting.z - .03, '取笔时右鬓要拨到耳后')
  stage.render(10.5, 'close')
  assert.ok(temple()[2].distanceTo(resting) < .002)
})

test('发梢晚于发中转向，跳帧回看可复现，停步后余摆逐渐消退', async t => {
  const { stage, part, point } = await studio(t).start()
  const model = part('Root').parent, samples = []
  const local = name => model.getWorldQuaternion(new three.Quaternion()).invert()
    .multiply(part(name).getWorldQuaternion(new three.Quaternion()))
  const tilt = name => {
    const rest = local(name).invert()
    return () => new Vector3(0, 1, 0).applyQuaternion(local(name).multiply(rest)).x
  }
  const mid = tilt('Hair'), end = tilt('HairEnd')
  // 每次只量同一根发束最下端的实际顶点，避免把身体位移当成发尾摆动。
  const mesh = part('00__长发右和后发')
  let index = 0, lowest = Infinity, tipIndex
  visit(mesh, p => {
    if (p.y < lowest) { lowest = p.y; tipIndex = index }
    ++index
  })
  const tip = () => mesh.getVertexPosition(tipIndex, new Vector3()).applyMatrix4(mesh.matrixWorld).sub(point('Hips'))
  for (let i = 60; i <= 285; ++i) {
    stage.render(i / 60, 'side')
    samples.push({ lead: mid(), follow: end(), tip: tip() })
  }
  stagger(samples, '发梢')
  for (const i of [220, 100, 100, 280]) {
    stage.render(i / 60, 'close')
    assert.ok(tip().distanceTo(samples[i - 60].tip) < .0001, '换镜、倒回和重画不应多推一帧')
  }
  // 跟随途中取消工作，停在桌前。排除试演里弯腰落座对头发的牵引。
  const live = { command: { activity: 'translate', id: 1 } }
  const stopped = []
  for (let i = 0; i <= 72; ++i) {
    if (i === 40) live.command = { activity: 'idle', id: 2 }
    stage.render(i / 10, 'side', live)
    if (i >= 64) stopped.push(tip())
  }
  const early = stopped[0].distanceTo(stopped[2]), late = stopped[6].distanceTo(stopped[8])
  assert.ok(early > .005 && late < early / 3, '收步后发尾应继续摆动，再逐渐停稳')
})

test('从凳侧转向书桌，双手搭上坐垫再拉近，落座后交替蹬地移凳', async t => {
  const { stage, part, point, bounds } = await studio(t).start()
  const seat = () => bounds('坐垫').getCenter(new Vector3())
  const facing = () => new Vector3(0, 0, 1).applyQuaternion(part('Hips').getWorldQuaternion(new three.Quaternion()))
  const before = seat()
  stage.render(5.6, 'wide')
  const approach = facing()
  stage.render(6, 'side')
  const halfway = facing()
  stage.render(6.4, 'wide')
  const turned = facing(), desk = bounds('Desk')
  assert.ok(approach.angleTo(turned) > .8 && approach.angleTo(halfway) > .2 && halfway.angleTo(turned) > .2)
  const target = desk.getCenter(new Vector3()).sub(point('Hips')).setY(0)
  assert.ok(turned.angleTo(target) < .15, '落座前面向书桌')
  assert.ok(point('Hips').z > desk.max.z && point('Hips').z < bounds('坐垫').min.z)
  stage.render(7, 'side')
  assert.ok(before.distanceTo(seat()) < .001, '手还没到凳子不能先动')
  const grips = []
  for (const at of [7.16, 7.32, 7.44, 7.58]) {
    stage.render(at, 'side')
    for (const [i, side, fingers] of [[0, 'L', '35__左指末节'], [1, 'R', '38__右指末节']]) {
      const wrist = point('Hand' + side).sub(seat())
      grips[i] ??= wrist
      assert.ok(wrist.distanceTo(grips[i]) < .003, '拉凳时手掌和坐垫同步')
      let pad
      visit(part(fingers), p => { if (!pad || p.y < pad.y) pad = p.clone() })
      const [hit] = new Raycaster(pad.clone().addScaledVector(down, -.03), down).intersectObject(part('坐垫'))
      assert.ok(hit && Math.abs(pad.y - hit.point.y) < .008, at + ' 秒指腹应贴着软垫')
    }
  }
  assert.ok(before.z - seat().z > .04)
  const steps = []
  for (let i = 0; i < 6; ++i) {
    stage.render(7.6 + (i + .5) / 6, 'side')
    const gaps = ['29__左皮鞋', '28__右皮鞋'].map(name => bounds(name).min.y - bounds('Floor').max.y)
    assert.ok(Math.abs(Math.min(...gaps)) < .003 && Math.max(...gaps) > .008)
    steps.push(gaps[0] < gaps[1] ? '左' : '右')
  }
  assert.ok(steps.every((foot, i) => !i || foot !== steps[i - 1]), '挪凳不能双脚一道滑动')
})

// 以权重最大的骨骼辨认手指，不对模型顶点顺序作假设。
function visit(mesh, inspect) {
  const p = new Vector3(), { position, skinWeight, skinIndex } = mesh.geometry.attributes
  mesh.skeleton.update()
  for (let i = 0; i < position.count; ++i) {
    let j = 0
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k
    const bone = mesh.skeleton.bones[skinIndex.getComponent(i, j)].name
    inspect(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld), bone.replace(/0[12]/, ''))
  }
}

// 连续喂给舞台同一份跟随状态，每次推进十分之一秒。只从绘制结果接收动作信号。
function follow(stage) {
  const playback = {}, events = []
  let tick = 0
  function render() {
    const frame = stage.render(tick / 10, 'wide', playback)
    if (frame.event) events.push(frame.event)
    return frame
  }
  function step(n = 1) {
    let frame
    for (let i = 0; i < n; ++i) { ++tick; frame = render() }
    return frame
  }
  return {
    events, step,
    start(activity, id = 1) { playback.command = { activity, id }; return render() },
    until(phase) {
      for (let i = 0; i < 140; ++i) {
        const frame = step()
        if (frame.event?.phase === phase) return frame
      }
      assert.fail(playback.command.activity + ' 等不到 ' + phase)
    },
  }
}

function handOnSheet(part, sheet, side) {
  // 抬起递稿时，桌面的水平包围盒无法辨别悬空的指尖，转到纸面局部坐标再量。
  const names = side === 'L' ? ['31__左臂和手', '35__左指末节'] : ['30__右臂和手', '38__右指末节']
  sheet.geometry.computeBoundingBox()
  const inverse = sheet.matrixWorld.clone().invert()
  let gap = Infinity
  for (const name of names) visit(part(name), (p, finger) => {
    if (!/^(Index|Middle|Thumb)/.test(finger)) return
    gap = Math.min(gap, sheet.geometry.boundingBox.distanceToPoint(p.applyMatrix4(inverse)))
  })
  assert.ok(gap * sheet.getWorldScale(new Vector3()).y < .003, side + ' 手指离纸面过远')
}

test('接稿先坐稳再拉纸，译稿笔迹止于笔尖，放笔后双手举纸，交还再站起', async t => {
  const { stage, part, point, bounds, renderer } = await studio(t).start()
  const sheet = part('书桌 · 译稿'), paper = part('书桌 · 信纸')
  const lines = sheet.children.filter(node => node.geometry?.parameters.path)
  assert.equal(lines.length, 3)
  const light = lightInputs(paper, renderer)
  const dock = point('书桌 · 铅笔')
  const play = follow(stage)
  play.start('receive')
  const from = point(sheet.name), center = point(paper.name)
  assert.ok(sheet.visible && from.distanceTo(center) > .2)
  assert.equal(play.step(60).fps, 60)
  assert.deepEqual(play.events, [])
  assert.ok(from.distanceTo(point(sheet.name)) < .001)
  play.until('ready')
  const seated = point('Hips')
  assert.ok(bounds('坐垫').distanceToPoint(seated) < .1)
  let remaining = from.distanceTo(center)
  for (let i = 0; i < 3; i++) {
    play.step(4)
    const distance = point(sheet.name).distanceTo(center)
    assert.ok(distance < remaining)
    remaining = distance
    handOnSheet(part, sheet, 'L')
  }
  assert.equal(play.until('complete').fps, 12)
  assert.ok(point(sheet.name).distanceTo(center) < .003)
  assert.ok(lines.every(line => line.geometry.drawRange.count === 0))
  assert.equal(play.start('translate').fps, 60)
  const first = lines[0], { drawRange, index } = first.geometry
  let count = 0
  for (const delta of [29, 8, 8]) {
    play.step(delta)
    assert.ok(drawRange.count > count && drawRange.count < index.count)
    count = drawRange.count
    const tip = point('书桌 · 铅笔')
    const [hit] = new Raycaster(tip.clone().addScaledVector(down, -.01), down).intersectObject(sheet, false)
    assert.ok(hit && tip.distanceTo(hit.point) < .001, '应测纸面，排除凸起的笔迹')
    // 取可见笔迹最后一个三角形，不能只看预先建好的整条曲线。
    const end = first.getVertexPosition(index.getX(count - 1), new Vector3())
    const gap = tip.distanceTo(first.localToWorld(end))
    assert.ok(gap < .003, '笔尖与末笔相隔 ' + gap + ' 米')
  }
  assert.equal(play.until('ready').fps, 30)
  assert.equal(drawRange.count, index.count, '确实写完第一行才可报告准备完毕')
  assert.equal(play.start('deliver').fps, 60)
  play.until('ready')
  assert.ok(point('书桌 · 铅笔').distanceTo(dock) < .001)
  assert.ok(lines.every(({ geometry: g }) => g.drawRange.count === g.index.count))
  play.step(12)
  assert.ok(bounds(sheet.name).max.y > center.y + .08 && Math.abs(bounds(sheet.name).min.y - center.y) < .005)
  for (const side of ['L', 'R']) handOnSheet(part, sheet, side)
  assert.ok(light.sheetVisible.value > .9)
  // 从灯罩向实际举起的四个纸角打射线，在信纸上应分别命中投影的两条邻边。
  const plane = new three.Plane(down, bounds(paper.name).max.y)
  const lamp = point('Shade')
  const { min, max } = sheet.geometry.boundingBox
  for (const x of [min.x, max.x]) for (const z of [min.z, max.z]) {
    const corner = sheet.localToWorld(new Vector3(x, max.y, z))
    const ray = new three.Ray(lamp, corner.sub(lamp).normalize())
    const p = ray.intersectPlane(plane, new Vector3())
    const edges = light.sheetEdges.value.map(e => e.x * p.x + e.y * p.z + e.z)
    assert.ok(edges.every(d => d >= -.001) && edges.filter(d => Math.abs(d) < .001).length === 2)
  }
  stage.setLamp(false)
  play.step()
  assert.equal(light.sheetVisible.value, 0, '关灯不保留抬纸时的灯影')
  stage.setLamp(true)
  play.step()
  assert.ok(light.sheetVisible.value > .9)
  assert.equal(play.until('complete').fps, 12)
  assert.ok(bounds(sheet.name).max.y < center.y + .005)
  assert.equal(play.start('idle', 2).fps, 60)
  assert.equal(play.until('ready').fps, 12)
  assert.ok(!sheet.visible && point('Hips').y > seated.y + .15)
  assert.equal(light.sheetVisible.value, 0)
  assert.deepEqual(play.events, [
    { activity: 'receive', id: 1, phase: 'ready' }, { activity: 'receive', id: 1, phase: 'complete' },
    { activity: 'translate', id: 1, phase: 'ready' },
    { activity: 'deliver', id: 1, phase: 'ready' }, { activity: 'deliver', id: 1, phase: 'complete' },
    { activity: 'idle', id: 2, phase: 'ready' },
  ])
})

test('旧译稿未写完就换任务，只续接最新一份，取消后收好纸笔并回到低频休息', async t => {
  const { stage, part, point } = await studio(t).start()
  const sheet = part('书桌 · 译稿'), dock = point('书桌 · 铅笔')
  const play = follow(stage)
  play.start('translate')
  play.step(126)
  assert.ok(sheet.visible && point('书桌 · 铅笔').distanceTo(dock) > .1)
  play.start('translate', 2)
  play.step(2)
  play.start('translate', 3)
  assert.equal(play.until('ready').fps, 30)
  assert.deepEqual(play.events, [{ activity: 'translate', id: 3, phase: 'ready' }])
  play.start('sleep', 4)
  assert.equal(play.until('ready').fps, 6)
  assert.ok(!sheet.visible && point('书桌 · 铅笔').distanceTo(dock) < .001)
  assert.equal(play.step(15).fps, 6)
  assert.deepEqual(play.events.slice(1), [{ activity: 'sleep', id: 4, phase: 'ready' }])
})

test('挑视频一秒、切评论两百毫秒后接稿，平板收起时手腕不瞬移', async t => {
  const { stage, part, point } = await studio(t).start()
  const tablet = part('Tablet'), live = { command: { activity: 'browse', id: 1 } }
  const hands = ['HandL', 'HandR']
  // 用人物自己的掌长约束单帧位移，避免把某次测到的位移数值当作期望。
  const palm = point('HandL').distanceTo(point('Middle02L'))
  let previous, peak = 0
  for (let i = 0; i <= 150; ++i) {
    if (i === 60) live.command = { activity: 'comments', id: 2 }
    if (i === 72) {
      assert.ok(tablet.visible, '切评论期间平板还在手上')
      live.command = { activity: 'receive', id: 3 }
    }
    stage.render(i / 60, 'wide', live)
    const wrists = hands.map(point)
    if (i >= 72) for (const [j, wrist] of wrists.entries()) peak = Math.max(peak, wrist.distanceTo(previous[j]))
    previous = wrists
  }
  assert.ok(!tablet.visible && part('书桌 · 译稿').visible, '收好平板再开始接稿')
  assert.ok(peak < palm, '单帧手腕移动 ' + Math.round(peak * 1000) + ' 毫米，超过掌长')
})

test('三指执笔、左手压纸，小鲸鱼的每一笔止于笔尖，停笔和回看不乱添笔画', async t => {
  const { stage, part, point, bounds } = await studio(t).start()
  const paper = part('书桌 · 信纸'), pen = part('书桌 · 铅笔'), map = paper.material.map
  const ink = map.image.getContext('2d')
  const page = bounds(paper.name), desk = bounds('Desk')
  assert.ok(page.min.y >= desk.max.y && page.min.y - desk.max.y < .01)
  assert.deepEqual(ink.ends, [])
  const barrel = pen.children.find(c => c.geometry.parameters.height > .4)
  const { radiusTop, height } = barrel.geometry.parameters
  for (const at of [10.2, 11, 12.7, 14.55, 15.35, 16.12, 16.72]) {
    stage.render(at, 'close')
    const tip = point(pen.name)
    const [hit] = new Raycaster(tip.clone().addScaledVector(down, -.02), down).intersectObject(paper)
    assert.ok(hit && tip.distanceTo(hit.point) < .001, at + ' 秒笔尖没有落在信纸上')
    const uv = map.transformUv(hit.uv)
    assert.ok(ink.ends.some(([u, v]) => Math.hypot(uv.x - u, uv.y - v) < .003), at + ' 秒笔迹与笔尖错开')
    const pads = { ThumbL: Infinity, IndexL: Infinity, ThumbR: Infinity, IndexR: Infinity, MiddleR: Infinity }
    const inverse = barrel.matrixWorld.clone().invert()
    for (const name of ['30__右臂和手', '31__左臂和手', '35__左指末节', '38__右指末节']) {
      visit(part(name), (p, finger) => {
        if (page.containsPoint(p) || desk.containsPoint(p)) assert.fail(at + ' 秒 ' + finger + ' 穿入纸或桌面')
        if (finger.endsWith('L')) {
          if (finger in pads) pads[finger] = Math.min(pads[finger], page.distanceToPoint(p))
          return
        }
        p.applyMatrix4(inverse)
        if (Math.abs(p.y) > height / 2) return
        const d = Math.hypot(p.x, p.z) - radiusTop
        if (d < -.001) assert.fail(at + ' 秒 ' + finger + ' 穿入笔杆')
        if (finger in pads) pads[finger] = Math.min(pads[finger], d)
      })
    }
    for (const [finger, gap] of Object.entries(pads)) {
      assert.ok(gap < (finger.endsWith('L') ? .002 : .01), at + ' 秒 ' + finger + ' 未接触')
    }
  }
  stage.render(18, 'side')
  const version = map.version, finished = ink.ends
  assert.ok(finished.length >= 5 && point(pen.name).y > page.max.y + .01)
  stage.render(19, 'wide')
  assert.equal(map.version, version)
  stage.render(0, 'wide')
  assert.deepEqual(ink.ends, [])
  stage.render(18, 'close')
  assert.deepEqual(ink.ends, finished)
})

test('信纸只随笔迹更新，移页与成稿共享一张贴图，换镜、重播、停笔和循环空白页不重复更新', async t => {
  const { start } = studio(t)
  const { stage, part } = await start()
  const paper = part('书桌 · 信纸').material.map
  const stack = part('书桌 · 成稿').material.map
  assert.ok(paper.isCanvasTexture && stack.isCanvasTexture && stack !== paper)
  assert.equal(part('书桌 · 移页').material.map, stack)
  const stackVersion = stack.version
  const ink = paper.image.getContext('2d')
  // 同帧换镜、连续落笔、停笔、移页、下一轮再画。
  for (const [at, shot, changed] of [
    [0, 'close', false], [10.63, 'wide', true], [10.67, 'wide', true], [10.67, 'side', false],
    [18, 'close', true], [19, 'wide', false], [20.4, 'side', true], [21.4, 'side', false],
    [22, 'wide', false], [23.63, 'close', true],
  ]) {
    const before = ink.ends, version = paper.version
    stage.render(at, shot)
    if (changed) assert.notDeepEqual(ink.ends, before)
    else assert.deepEqual(ink.ends, before)
    assert.equal(paper.version - version, changed ? 1 : 0, at + ' 秒的信纸更新次数')
    assert.equal(stack.version, stackVersion)
  }
  const last = paper.version
  stage.dispose()
  stage.render(0, 'wide')
  assert.equal(paper.version, last)
  const fresh = (await start()).part('书桌 · 信纸').material.map
  assert.notEqual(fresh, paper)
  assert.deepEqual(fresh.image.getContext('2d').ends, [])
})

test('左手贴着画好的鲸鱼便笺挪到旁边，成稿叠保留笔迹，原处露出空白纸', async t => {
  const { stage, part, point, bounds } = await studio(t).start()
  const page = part('书桌 · 信纸'), moving = part('书桌 · 移页'), stack = part('书桌 · 成稿')
  const ink = sheet => sheet.material.map.image.getContext('2d').ends
  stage.render(19, 'close')
  const drawing = ink(page)
  assert.ok(drawing.length >= 5 && !moving.visible && !stack.visible)
  let grip
  for (const at of [20.2, 20.4, 20.65, 20.85]) {
    stage.render(at, 'close')
    assert.ok(moving.visible && !stack.visible)
    assert.deepEqual(ink(moving), drawing)
    assert.deepEqual(ink(page), [])
    const hand = moving.worldToLocal(point('HandL'))
    grip ??= hand
    assert.ok(hand.distanceTo(grip) < .01, '移页时手腕不应滑离原来按住的位置')
    // 纸角会弯起。向下探到指腹正下方的真实纸面，不能拿整张纸的最高点作比较。
    let pad
    for (const name of ['31__左臂和手', '35__左指末节']) visit(part(name), (p, finger) => {
      if (finger === 'IndexL' && (!pad || p.y < pad.y)) pad = p.clone()
    })
    const [hit] = new Raycaster(pad.clone().addScaledVector(down, -.01), down).intersectObject(moving)
    assert.ok(hit && pad.y >= hit.point.y && pad.y - hit.point.y < .002, at + ' 秒左食指没贴住便笺')
    assert.ok(point('书桌 · 铅笔').y > bounds(page.name).max.y + .01, '换页应先提笔')
  }
  stage.render(21.25, 'side')
  const end = point(moving.name)
  assert.ok(end.distanceTo(point(page.name)) > .2)
  stage.render(21.4, 'side')
  assert.ok(stack.visible && !moving.visible)
  assert.ok(end.distanceTo(point(stack.name)) < .003, '移页末端应和成稿位置接上')
  stage.render(24, 'close')
  assert.ok(stack.visible && ink(page).length > 0)
  assert.deepEqual(ink(stack), drawing)
})

test('横竖窗的三机位保留脸和关键动作，换镜不移动人物或重复分配绘制缓冲区', async t => {
  const { stage, actor, camera, screen, point, sizes } = await studio(t).start()
  for (const [w, h] of [[960, 640], [360, 640], [3840, 2160]]) {
    screen.clientWidth = w
    screen.clientHeight = h
    for (const at of [0, 2.5, 6.3, 7.4, 8.1, 10.5, 16.5]) {
      const positions = []
      let hip
      for (const shot of ['wide', 'side', 'close']) {
        stage.render(at, shot)
        hip ??= point('Hips')
        assert.ok(point('Hips').distanceTo(hip) < .0001)
        const marks = [actor.face]
        if (shot !== 'close') marks.push(point('FootL'), point('FootR'), point('Ahoge'))
        if (at >= 10) marks.push(actor.tip, point('HandR'), point('HandL'))
        for (const m of marks) assert.ok(m.clone().project(camera).toArray().every(n => Math.abs(n) < 1), shot + ' ' + at)
        assert.ok(positions.every(p => p.distanceTo(camera.position) > .1), '机位没有变化')
        positions.push(camera.position.clone())
      }
    }
  }
  assert.equal(sizes.length, 3, '同尺寸时不重复分配绘制缓冲区')
  for (const [w, h, ratio] of sizes) assert.ok(ratio > 0 && ratio <= 2 && w * h * ratio ** 2 <= 2_100_001)
})

test('普通屏小窗两倍采样，大窗不超像素上限，缩放前后仍按窗口坐标点灯', async t => {
  const { stage, screen, camera, renderer, sizes, point } = await studio(t, localModel, 1).start()
  assert.equal(renderer.antialias, false, '避免动态画纸与多重采样叠加')
  for (const [w, h] of [[640, 360], [3840, 2160], [640, 360]]) {
    screen.clientWidth = w
    screen.clientHeight = h
    stage.render(0, 'wide')
    const [width, height, ratio] = sizes.at(-1)
    assert.deepEqual([width, height], [w, h])
    if (w === 640) assert.equal(ratio, 2)
    assert.ok(ratio > 0 && Math.floor(w * ratio) * Math.floor(h * ratio) <= 2_100_000)
    const p = point('Shade').project(camera)
    const { left, top } = screen.getBoundingClientRect()
    assert.equal(stage.pick(left + (1 + p.x) * w / 2, top + (1 - p.y) * h / 2), 'lamp')
  }
})

test('全景点头部不会穿过她打开书桌，可见的台灯、抽屉和电脑可以直接点选', async t => {
  const { stage, point, camera, screen, bounds } = await studio(t).start()
  const box = screen.getBoundingClientRect()
  function pick(position) {
    const p = position.project(camera)
    assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 1)
    return stage.pick(box.left + (1 + p.x) * box.width / 2, box.top + (1 - p.y) * box.height / 2)
  }
  // 在床边与桌边往返跳帧，检查命中区域是否跟着当前骨骼姿势更新。
  const hits = [0, 6.4, 10.5, 0, 10.5, 6.4].map(at => {
    stage.render(at, 'wide')
    return pick(point('Head'))
  })
  assert.deepEqual(hits, Array(6).fill('her'))
  stage.render(0, 'wide')
  // 从整件家具的位置取点，灯罩、电脑屏幕和抽屉拉手可以替换模型。
  for (const [group, action, location] of [
    ['Lamp', 'lamp', [.5, .78, .5]], ['Laptop', 'laptop', [.5, .5, .5]], ['Drawer', 'desk', [.5, .5, 1]],
  ]) {
    const { min, max } = bounds(group)
    const pos = max.sub(min).multiply(new Vector3(...location)).add(min)
    assert.equal(pick(pos), action, group)
  }
})

for (const [w, h, at, x, y, group, expected] of [
  [360, 640, 2, 356, 605, 'Floor', null],
  [1440, 300, 2.8, 1083, 294, 'Desk', 'desk'],
]) {
  test('侧面 ' + w + '×' + h + ' 点击下缘只命中可见表面，忽略被镜头裁掉的家具', async t => {
    const { stage, screen, camera, part } = await studio(t).start()
    screen.clientWidth = w
    screen.clientHeight = h
    stage.render(at, 'side')
    // 从屏幕反推近、远裁剪面上的两个点，单独核实这个像素实际能看到什么。
    const p = new Vector3(2 * x / w - 1, 1 - 2 * y / h, -1)
    const near = p.clone().unproject(camera), far = p.setZ(1).unproject(camera)
    const ray = new Raycaster(near, far.sub(near).normalize())
    const [surface] = ray.intersectObject(part('Floor').parent, true)
    assert.ok(surface && part(group).getObjectById(surface.object.id), '该处可见的物件应是 ' + group)
    const rect = screen.getBoundingClientRect()
    assert.equal(stage.pick(rect.left + x, rect.top + y), expected)
  })
}

test('桌面和地板共享木纹，床品、叶片和花盆使用不同纹理，颜色与贴图坐标均有效', async t => {
  const { part, images } = await studio(t).start()
  const textured = name => part(name).getObjectsByProperty('isMesh', true).filter(m => m.material.map)
  const painted = name => textured(name).filter(m => m.material.vertexColors)
  const image = m => m.material.map.image
  const wood = textured('Desk').map(image).find(i => textured('Floor').some(m => image(m) === i))
  assert.ok(wood && textured('Bed').some(m => image(m) === wood), '桌面、地板、床架应共用木纹')
  const cloth = new Set(painted('Bed').map(image).filter(i => i !== wood))
  assert.ok(cloth.size >= 2, '被面和枕头应有不同的织物纹理，保留顶点色')
  const plants = new Set(painted('Nightstand').map(image).filter(i => i !== wood && !cloth.has(i)))
  assert.ok(plants.size >= 2 && painted('Monstera').some(m => plants.has(image(m))), '叶脉和陶盆应有各自的纹理')
  for (const bitmap of plants) assert.ok(painted('Bookshelf').some(m => image(m) === bitmap))

  for (const mesh of part('Floor').parent.getObjectsByProperty('isMesh', true)) {
    const map = mesh.material.map
    if (!map) continue
    assert.ok(images.includes(map.image) && map.image.width > 1 && map.image.height > 1, mesh.name)
    assert.equal(map.colorSpace, three.SRGBColorSpace)
    const { index, attributes: { uv, position, color } } = mesh.geometry
    assert.equal(uv.count, position.count, mesh.name)
    assert.ok(uv.array.every(Number.isFinite))
    if (mesh.material.vertexColors) assert.equal(color.count, position.count, mesh.name)
    // 允许局部纯色区域取单点，但整件物品至少应有一个三角形能对纹理作二维采样。
    const at = i => new three.Vector2().fromBufferAttribute(uv, index ? index.getX(i) : i)
    let area = false
    for (let i = 0; i < (index ?? uv).count; i += 3) {
      const a = at(i)
      if (Math.abs(at(i + 1).sub(a).cross(at(i + 2).sub(a))) > 1e-8) { area = true; break }
    }
    assert.ok(area, mesh.name + ' 没有可取样的贴图三角形')
  }
})

// 调用场景真实的材质编译钩子，保留这一份输入，后续动作和开关灯都应直接更新它。
function lightInputs(mesh, renderer) {
  assert.ok(mesh.material.isMeshStandardMaterial && mesh.receiveShadow, mesh.name + ' 应接受场景光照与阴影')
  const shader = { ...three.ShaderLib.standard, uniforms: {} }
  mesh.material.onBeforeCompile(shader, renderer)
  return shader.uniforms
}

test('灯罩和光源重合，脸、眼睛、手臂与信纸响应同一次开关，月光和床边灯不跳变', async t => {
  const { scene, stage, renderer, point, part } = await studio(t).start()
  const shade = part('Shade')
  const lights = scene.getObjectsByProperty('isPointLight', true)
  const bulb = lights.find(l => l.position.distanceTo(point(shade.name)) < .001)
  const moon = scene.getObjectByProperty('isDirectionalLight', true)
  assert.ok(bulb && bulb.color.r > bulb.color.b && bulb.intensity > 0)
  assert.ok(moon.castShadow && moon.intensity > 0 && moon.color.b > moon.color.r)
  const others = [moon, ...lights.filter(l => l !== bulb)]
  const background = () => others.map(l => [l.intensity, ...l.position.toArray()])
  const before = background(), level = bulb.intensity
  assert.ok(others.length > 1)
  const names = ['09__脸和颈部', '36__左眼', '30__右臂和手', '书桌 · 信纸']
  const inputs = names.map(name => lightInputs(part(name), renderer))
  const looking = inputs[0].reading.value
  assert.equal(part('30__右臂和手').material.emissive.getHex(), 0, '手臂不应始终自发光')
  for (const [on, shot] of [[true, 'wide'], [false, 'close'], [true, 'side']]) {
    stage.setLamp(on)
    stage.render(10.5, shot)
    assert.equal(bulb.intensity, on ? level : 0)
    assert.equal(shade.material.emissiveIntensity * shade.material.emissive.r > 0, on)
    assert.deepEqual(background(), before)
    for (const input of inputs) {
      assert.equal(input.lampOn.value, Number(on))
      assert.ok(input.lampCenter.value.distanceTo(point(shade.name)) < .001)
    }
    assert.ok(inputs[0].reading.value > looking, '脸部原有的低头表情应和画画同步')
  }
})

test('换机位和倒回动作时，桌上与地面投影仍跟随笔尖、手腕、坐姿和双脚', async t => {
  const { stage, renderer, point, part, bounds } = await studio(t).start()
  const paper = lightInputs(part('书桌 · 信纸'), renderer)
  const ground = lightInputs(part('Floor').getObjectByProperty('isMesh', true), renderer)
  for (const [at, shot] of [[2.3, 'side'], [8, 'wide'], [10.5, 'close'], [20.6, 'side'], [0, 'wide']]) {
    const { fps } = stage.render(at, shot)
    assert.equal(fps, 60, '走动、挪凳、起笔和快速移页需要高频绘制')
    assert.ok(paper.penTip.value.distanceTo(point('书桌 · 铅笔')) < .001)
    assert.ok(bounds('书桌 · 铅笔').distanceToPoint(paper.pencilEnd.value) < .001)
    assert.ok(paper.pencilEnd.value.distanceTo(paper.penTip.value) > .16)
    assert.equal(paper.sheetVisible.value > 0, part('书桌 · 移页').visible)
    assert.ok(ground.hips.value.distanceTo(point('Hips')) < .001)
    assert.equal(ground.chairShift.value, part('Chair').position.z)
    for (const [i, side, shoe] of [[0, 'L', '29__左皮鞋'], [1, 'R', '28__右皮鞋']]) {
      assert.ok(paper.wrists.value[i].distanceTo(point('Hand' + side)) < .04)
      for (const [j, finger] of ['Index02', 'Middle02', 'Thumb02'].entries()) {
        assert.ok(paper.wrists.value[2 + 3 * i + j].distanceTo(point(finger + side)) < .03)
      }
      const box = bounds(shoe)
      for (const end of [0, 1]) assert.ok(box.distanceToPoint(ground.soles.value[2 * i + end]) < .005)
    }
  }
  for (const visible of [false, true]) {
    part('书桌 · 写信').visible = visible
    assert.equal(stage.render(12, 'close').fps, 30)
    assert.equal(paper.penVisible.value, Number(visible))
    assert.equal(paper.padVisible.value, Number(visible))
  }
})

test('固定阴影对准桌腿、桌板、灯座和电脑，关灯和换镜复用地板与桌面的同一份遮挡', async t => {
  const { stage, part, bounds, renderer } = await studio(t).start()
  const ground = lightInputs(part('Floor').getObjectByProperty('isMesh', true), renderer)
  const desk = lightInputs(part('书桌 · 信纸'), renderer)
  const map = ground.furniture.value
  const { data, width, height } = map.image
  // 按实际地板、桌面范围把家具中心换算到纹理。前两路为地面接触与直射，后两路为桌面。
  function sample(area, name) {
    const center = bounds(name).getCenter(new Vector3())
    const uv = bounds(area).getParameter(center, new Vector3())
    const pixel = Math.floor(uv.z * height) * width + Math.floor(uv.x * width)
    const k = pixel * 4 + (area === 'Floor' ? 0 : 2)
    return { contact: data[k], beam: data[k + 1] }
  }
  const open = sample('Floor', 'Rug')
  assert.ok(sample('Floor', '桌腿').contact < open.contact / 2)
  assert.ok(sample('Floor', 'Desk').beam < open.beam / 2)
  const writing = sample('Desk', '书桌 · 信纸')
  for (const name of ['Shade', 'Laptop']) {
    const shade = sample('Desk', name)
    assert.ok(shade.contact < writing.contact / 2 && shade.beam < writing.beam / 2, name + ' 的阴影应落在底座')
  }
  const dispose = t.mock.method(map, 'dispose')
  const version = map.version
  for (const [on, shot] of [[false, 'wide'], [true, 'side'], [false, 'close']]) {
    stage.setLamp(on)
    stage.render(12, shot)
    for (const light of [ground, desk]) {
      assert.equal(light.furniture.value, map)
      assert.equal(light.lampOn.value, Number(on))
    }
    assert.equal(map.version, version)
    assert.equal(dispose.mock.callCount(), 0)
  }
  stage.dispose()
  stage.dispose()
  assert.equal(dispose.mock.callCount(), 1)
})

test('切换灯光和机位复用贴图，退出只回收一次投影缓冲区、共享贴图及底层位图', async t => {
  const { scene, stage, renderer, images } = await studio(t).start()
  const shadows = scene.getObjectsByProperty('isLight', true).filter(l => l.castShadow)
  assert.ok(renderer.shadowMap.enabled && shadows.length)
  const maps = new Set()
  scene.traverse(node => {
    const map = node.material?.map
    if (map && images.includes(map.image)) maps.add(map)
  })
  for (const image of images) assert.ok([...maps].some(map => map.image === image))
  // 真正绘制时才分配这张投影图。这里给灯装上同类型的小缓冲区，不需要图形设备。
  for (const light of shadows) {
    light.shadow.map = new three.WebGLRenderTarget(2, 2)
    maps.add(light.shadow.map)
  }
  const released = [...maps].map(map => t.mock.method(map, 'dispose'))
  stage.setLamp(false)
  stage.render(12, 'close')
  assert.ok(released.every(fn => fn.mock.callCount() === 0) && images.every(image => image.closed === 0))
  stage.dispose()
  stage.dispose()
  for (const fn of released) assert.equal(fn.mock.callCount(), 1)
  for (const image of images) assert.equal(image.closed, 1)
})

test('退出只释放一遍绘制器、角色骨骼、信纸贴图和家具，不把主动回收误报成图形故障', async t => {
  const { start, freed } = studio(t)
  const { stage, part, failures } = await start()
  for (const mesh of [part('Desk').getObjectByProperty('isMesh', true), part('书桌 · 信纸'), part('29__左皮鞋')]) {
    for (const value of [mesh.geometry, mesh.material, mesh.material.map, mesh.skeleton].filter(Boolean)) {
      const dispose = t.mock.method(value, 'dispose')
      t.after(() => assert.equal(dispose.mock.callCount(), 1, mesh.name))
    }
  }
  stage.dispose()
  stage.dispose()
  assert.deepEqual(freed, ['绘制器', '图形上下文'])
  assert.deepEqual(failures, [])
})

test('快速开关时旧画布立即停画，100 毫秒后只回收对应的图形上下文', async t => {
  const { start, freed, time } = studio(t)
  const first = await start()
  const hip = first.point('Hips')
  first.stage.dispose({ afterPresent: true })
  first.stage.render(11, 'side')
  assert.deepEqual(first.point('Hips'), hip)
  assert.equal(first.stage.pick(480, 320), null)
  assert.deepEqual(freed, ['绘制器'])
  time.advance(25)
  const second = await start()
  second.stage.dispose({ afterPresent: true })
  time.advance(74)
  assert.deepEqual(freed, ['绘制器', '绘制器'])
  time.advance(1)
  assert.equal(first.screen.lost, true)
  assert.equal(second.screen.lost, false)
  time.advance(25)
  assert.equal(second.screen.lost, true)
  const third = await start()
  third.stage.dispose({ afterPresent: true })
  third.screen.lost = true // 系统已抢先释放，旧定时器不能重复强制回收。
  time.advance(1000)
  assert.deepEqual(freed, ['绘制器', '绘制器', '图形上下文', '图形上下文', '绘制器'])
  assert.deepEqual(third.failures, [])
})

test('贴图部分或全部解码失败时拒绝残缺场景，不累积图片地址或位图，恢复后可以再开', async t => {
  const disposed = []
  const { start, urls, freed } = studio(t, async function (url) {
    const model = await localModel.call(this, url)
    const mesh = model.scene.getObjectByProperty('isMesh', true)
    mesh.geometry.addEventListener('dispose', () => disposed.push(url))
    return model
  })
  const outside = new Blob(['其他窗口'])
  const address = urls.createObjectURL(outside)
  const remaining = [urls.files.size - 1], results = []
  const error = console.error
  t.mock.method(console, 'error', (message, ...args) => {
    if (message !== "THREE.GLTFLoader: Couldn't load texture" || !String(args[0]).startsWith('blob:room/')) error(message, ...args)
  })
  for (const count of [1, 1, 1, Infinity, 0]) {
    const images = []
    let attempts = 0
    const loading = start({ images, reject() {
      if (++attempts === 1) three.DefaultLoadingManager.itemError(address)
      return attempts <= count
    } })
    results.push(await loading.then(({ stage }) => {
      stage.render(11, 'close')
      stage.dispose()
      stage.dispose()
      return 'ready'
    }, reason => reason.message))
    assert.ok(attempts > 1)
    assert.equal(images.length, Math.max(0, attempts - count))
    assert.ok(images.every(bitmap => bitmap.closed === 1), '已解码的位图也要关闭一次')
    assert.equal(urls.files.get(address), outside, '不能清理其他窗口的地址')
    remaining.push(urls.files.size - 1)
  }
  assert.deepEqual(remaining, [0, 0, 0, 0, 0, 0])
  for (const message of results.slice(0, 4)) assert.match(message, /贴图.*加载/)
  assert.equal(results.at(-1), 'ready')
  for (const url of [house, standing]) assert.equal(disposed.filter(s => s === url).length, results.length)
  assert.deepEqual(freed, results.flatMap(() => ['绘制器', '图形上下文']))
})

test('房间先加载失败时仍等待角色，把迟到模型的共享材质和贴图只释放一次', async t => {
  const late = Promise.withResolvers()
  const { start, freed } = studio(t, async url => {
    if (url === house) throw new Error('替身缺房间')
    return late.promise
  })
  const loading = start()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(freed, [])
  const scene = new three.Group()
  const map = new three.Texture({ close: () => freed.push('图像') })
  const alphaMap = map.clone() // 独立贴图复用同一份底层位图。
  alphaMap.addEventListener('dispose', () => freed.push('透明度贴图'))
  const item = new three.Mesh(undefined, new three.MeshBasicMaterial({ map, alphaMap }))
  scene.add(item, item.clone())
  for (const value of [item.geometry, item.material, map]) value.addEventListener('dispose', () => freed.push(value.type))
  late.resolve({ scene })
  await assert.rejects(loading, /替身缺房间/)
  assert.deepEqual(freed.sort(), [item.geometry.type, item.material.type, map.type, '透明度贴图', '图像', '绘制器', '图形上下文'].sort())
})
