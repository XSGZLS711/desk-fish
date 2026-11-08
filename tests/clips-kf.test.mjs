/**
 * 首尾帧片子（tools/clips/room.mjs kf-import）：轮廓框、偶数矩形、水印那块换回底图、调色查找表；
 * lib/matte.mjs 按差异抠她（视频自己的时间中位数当背景）；registerLoop 只改 loops 那一段。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseScene } from '../apps/widget/room/lib/scene.mjs'
import { SCENE_PATH, registerLoop, registerPose } from '../tools/clips/lib/room-still.mjs'
import { maskBox, evenRectWithin, maskOutBox, colorLuts, WATERMARK, KF_SCENE_PATH } from '../tools/clips/room.mjs'
import { boxBlur, morph, cleanBlobs, cleanPlate, herMatte, halfGray3, upsample, fillPlate, coverage } from '../tools/clips/lib/matte.mjs'

test('kf: maskBox finds the outline, evenRectWithin pads/clamps to even numbers inside the window, maskOutBox zeroes the watermark corner with a ramp', () => {
  const W = 20, H = 10, m = new Uint8Array(W * H)
  assert.equal(maskBox(m, W, H), null)
  m[3 * W + 5] = 200; m[6 * W + 12] = 9; m[7 * W + 15] = 8
  assert.deepEqual(maskBox(m, W, H), { x1: 5, y1: 3, x2: 12, y2: 6 }, '只算大于阈值的')
  assert.deepEqual(evenRectWithin({ x1: 5, y1: 3, x2: 12, y2: 6 }, { x: 0, y: 0, w: 20, h: 10 }, 2), { x: 4, y: 2, w: 10, h: 6 })
  assert.deepEqual(evenRectWithin({ x1: 1, y1: 1, x2: 30, y2: 30 }, { x: 3, y: 3, w: 10, h: 6 }), { x: 4, y: 4, w: 8, h: 4 }, '夹在窗口里、往里收成偶数')
  const mask = new Float32Array(10 * 10).fill(1)
  const touched = maskOutBox(mask, { x: 100, y: 200, w: 10, h: 10 }, { x1: 100, y1: 200, x2: 102, y2: 202 }, 4)
  assert.ok(touched > 0)
  assert.equal(mask[0], 0, '框里是 0')
  assert.equal(mask[2 * 10 + 2], 0)
  assert.equal(mask[0 * 10 + 4], 0.5, '框外 2 像素：一半')
  assert.equal(mask[9 * 10 + 9], 1, '远处不动')
  assert.ok(WATERMARK.w > 0 && WATERMARK.h > 0)
  assert.match(KF_SCENE_PATH, /assets\/room2\/scene2\.json$/)
})

test('kf: colorLuts matches the clip background to the still by mean/std per channel; too little background → null', () => {
  const n = 4000, video = Buffer.alloc(n * 3), still = Buffer.alloc(n * 3), mask = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const v = 40 + (i % 100)
    video[i * 3] = v; video[i * 3 + 1] = v; video[i * 3 + 2] = v
    still[i * 3] = v + 10; still[i * 3 + 1] = v; still[i * 3 + 2] = Math.round(v * 1.1)
  }
  const luts = colorLuts([{ video, still, mask }])
  assert.equal(luts[0].lut[80], 90, 'R 整体亮 10')
  assert.equal(luts[1].lut[80], 80, 'G 不变')
  assert.ok(Math.abs(luts[2].a - 1.1) < 0.01, 'B 拉开 1.1 倍')
  assert.equal(colorLuts([{ video, still, mask: new Uint8Array(n).fill(255) }]), null, '全是她：没有背景可比')
})

test('matte: the clean plate (per-pixel median over frames) drops a moving square; herMatte keeps the square and nothing else', () => {
  const W = 240, H = 160, bg = 100
  const frame = (sx) => {
    const f = Buffer.alloc(W * H * 3, bg)
    for (let y = 40; y < 80; y++) for (let x = sx; x < sx + 40; x++) f.fill(200, (y * W + x) * 3, (y * W + x) * 3 + 3)
    return f
  }
  const frames = [0, 40, 80, 120, 160, 200].map(frame)
  const halves = frames.map((f) => halfGray3(f, W, H))
  const plate = cleanPlate(halves, W >> 1, H >> 1)
  assert.ok(Math.abs(plate[0][30 * (W >> 1) + 50] - bg) < 1, '中位数里没有方块')
  const m = herMatte(frames[2], plate, W, H)
  assert.ok(m.weight[60 * W + 100] > 0.95, '方块中间是她')
  assert.ok(m.weight[150 * W + 10] < 0.01, '远处是背景')
  assert.ok(m.weight[60 * W + 200] < 0.01, '别的帧里方块待过的地方也是背景')
  const next = herMatte(frames[5], plate, W, H, m.half)
  assert.ok(next.weight[60 * W + 100] > 0.5 && next.weight[60 * W + 100] < 1, '上一帧的位置拖一点尾巴')
  // 小工具
  assert.deepEqual([...boxBlur(Float32Array.from([0, 0, 3, 0, 0]), 5, 1, 1)], [0, 1, 1, 1, 0])
  assert.deepEqual([...morph(Uint8Array.from([0, 0, 1, 0, 0]), 5, 1, 1)], [0, 1, 1, 1, 0])
  assert.deepEqual([...morph(Uint8Array.from([0, 1, 1, 1, 0]), 5, 1, -1)], [0, 0, 1, 0, 0])
  const ring = Uint8Array.from([1, 1, 1, 1, 0, 1, 1, 1, 1]) // 3×3 中间是洞
  assert.deepEqual([...cleanBlobs(ring, 3, 3, 1)], [1, 1, 1, 1, 1, 1, 1, 1, 1], '洞填上')
  assert.deepEqual([...cleanBlobs(Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, 0]), 3, 3, 2)], [0, 0, 0, 0, 0, 0, 0, 0, 0], '小点去掉')
  assert.equal(upsample(Float32Array.from([0, 1]), 2, 1, 4, 2).length, 8)
})

test('kf: registerLoop edits only the loops block, replaces the same anchor and stays a valid scene', () => {
  const before = fs.readFileSync(new URL('../apps/widget/test/fixtures/scene2-classic.json', import.meta.url), 'utf8') // 旧场景：还没有 loops
  const pose = { image: 'poses/rug', rect: [558, 460, 406, 440] }
  const text = registerLoop(registerPose(before, 'rug', pose), 'rug', { clip: 'clips/rug-loop.webm', ms: 5000, rect: [490, 426, 506, 506] })
  assert.ok(text.startsWith(before.slice(0, before.indexOf('"transitions"'))), '前面手排的部分原样不动')
  const sc = parseScene(JSON.parse(text))
  assert.equal(sc.loops.rug.clip, 'clips/rug-loop.webm')
  const again = registerLoop(text, 'rug', { clip: 'clips/rug-loop.webm', ms: 4000 })
  assert.equal(parseScene(JSON.parse(again)).loops.rug.ms, 4000)
  assert.equal(Object.keys(JSON.parse(again).loops).length, 1)
})

test('matte: when she stays put for most frames the median keeps her — fillPlate swaps those pixels for the empty room, so she is not keyed out; coverage tells how much of her outline survived', () => {
  const W = 240, H = 160, bg = 100
  const withHer = () => { const f = Buffer.alloc(W * H * 3, bg); for (let y = 40; y < 80; y++) for (let x = 100; x < 140; x++) f.fill(200, (y * W + x) * 3, (y * W + x) * 3 + 3); return f }
  const empty = () => Buffer.alloc(W * H * 3, bg)
  const frames = [empty(), empty(), withHer(), withHer(), withHer(), withHer(), withHer()] // 她最后一直趴在那儿
  const plate = cleanPlate(frames.map((f) => halfGray3(f, W, H)), W >> 1, H >> 1)
  const herMask = new Uint8Array(W * H)
  for (let y = 44; y < 76; y++) for (let x = 104; x < 136; x++) herMask[y * W + x] = 255
  const before = herMatte(withHer(), plate, W, H)
  assert.ok(coverage(before.weight, herMask) < 0.1, '中位数里有她：把她当背景抠掉了（就是“身子和床单叠在一起”）')
  const ref = halfGray3(empty(), W, H).map((ch) => boxBlur(ch, W >> 1, H >> 1, 2))
  const n = fillPlate(plate, ref)
  assert.ok(n > 0)
  const after = herMatte(withHer(), plate, W, H)
  assert.ok(coverage(after.weight, herMask) > 0.97, '换成底图以后她整个留下了')
  assert.ok(after.weight[150 * W + 10] < 0.01, '别处还是底图')
  assert.equal(coverage(after.weight, new Uint8Array(W * H)), 1, '轮廓是空的算全留下')
})
