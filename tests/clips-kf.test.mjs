/**
 * 首尾帧片子（tools/clips/room.mjs kf-import）：轮廓框、偶数矩形、水印那块换回底图、调色查找表；
 * lib/matte.mjs 按差异抠她（视频自己的时间中位数当背景）；registerLoop 只改 loops 那一段。
 * 2026-11-11：抠像收边（herMatte 的 o.ring）和原分辨率精修（refineMatte / medianPlate）——画面全是合成的色块，不读真片子。
 * 2026-11-09：视频比窗口小时补的黑边不算她（validRect / herMatte 的 valid）、大洞不填（cleanBlobs 的 maxHole）、
 * 她的颜色往停留画面上拉（lib/her-color.mjs）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseScene } from '../apps/widget/room/lib/scene.mjs'
import { SCENE_PATH, registerLoop, registerPose, registerReaction, registerAction, registerLamp, topLevelValue } from '../tools/clips/lib/room-still.mjs'
import { maskBox, evenRectWithin, maskOutBox, colorLuts, WATERMARK, KF_SCENE_PATH, validRect, cropFilter, settleIndex } from '../tools/clips/room.mjs'
import { maskedStats, statFix, herColorPlan, applyFix, HER_FIX } from '../tools/clips/lib/her-color.mjs'
import { mirrorFilter, mirrorFrames, pressPlan, motionStart, steadyFps } from '../tools/clips/lib/media.mjs'
import { boxBlur, morph, cleanBlobs, cleanPlate, herMatte, halfGray3, upsample, fillPlate, coverage, MATTE, MATTE_RING, MATTE_FINE, refineMatte, medianPlate } from '../tools/clips/lib/matte.mjs'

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

// 2026-11-11：灯灭时她身边一圈亮边——外扩、羽化、拖尾出来的那一圈带着片子里亮灯的背景。o.ring 按和背景的差收边。
test('matte: with o.ring the grown/feathered ring around her is transparent where the frame equals the plate, partial where it differs a little, and her body stays opaque', () => {
  const W = 240, H = 160, bg = 100
  const frame = (sx, shade = 0) => {
    const f = Buffer.alloc(W * H * 3, bg)
    // 方块右边紧挨着一条淡淡的影子（比背景亮 shade）
    if (shade) for (let y = 40; y < 80; y++) for (let x = sx + 40; x < sx + 80; x++) f.fill(bg + shade, (y * W + x) * 3, (y * W + x) * 3 + 3)
    for (let y = 40; y < 80; y++) for (let x = sx; x < sx + 40; x++) f.fill(200, (y * W + x) * 3, (y * W + x) * 3 + 3)
    return f
  }
  const frames = [0, 40, 80, 120, 160, 200].map((sx) => frame(sx))
  const plate = cleanPlate(frames.map((f) => halfGray3(f, W, H)), W >> 1, H >> 1)
  const ringed = { ...MATTE, ring: MATTE_RING }
  const at = (m, x, y) => m.weight[y * W + x]
  // 方块在 x 80..119；x=130 在外扩 + 羽化的那一圈里，画面上就是背景
  const plain = herMatte(frames[2], plate, W, H)
  const ring = herMatte(frames[2], plate, W, H, null, ringed)
  assert.ok(at(plain, 130, 60) > 0.5, '不收边：这一圈大半不透明，带着背景')
  assert.ok(at(ring, 130, 60) < 0.01, '收边：和背景一样的地方透明')
  assert.ok(at(ring, 100, 60) > 0.95 && at(ring, 82, 60) > 0.95 && at(ring, 117, 60) > 0.95, '她的身子（含边上）照旧不透明')
  assert.ok(at(ring, 10, 150) < 0.01, '远处是背景')
  // 圈里和背景差一点的（影子，差 10，在 lo..hi 之间）：半透明，不是一刀切
  const shaded = herMatte(frame(80, 10), plate, W, H, null, ringed)
  const w = at(shaded, 130, 60)
  assert.ok(w > 0.15 && w < 0.75, `影子半透明：${w}`)
  assert.ok(w < at(herMatte(frame(80, 10), plate, W, H), 130, 60), '比不收边时淡')
  // 拖尾：上一帧她在、这一帧已经是背景的地方不再留一片
  const moved = herMatte(frames[5], plate, W, H, ring.half, ringed)
  assert.ok(at(moved, 100, 60) < 0.01, '她走了的地方不拖背景')
  assert.ok(at(moved, 220, 60) > 0.95, '她现在在的地方不透明')
  assert.ok(MATTE_RING.lo < MATTE_RING.hi && MATTE_RING.hi <= MATTE.threshold, '收边的上限不超过抠像阈值（不然身子边上会被削）')
})

// 2026-11-11：原分辨率精修（refineMatte）。用户：「呆毛形成的那一小块儿没有抠，两个腿之间的那条缝也没有抠，边缘还是没有抠得特别干净」。
// 画面都是合成的：背景一个颜色，她是深色块；weight 模拟 herMatte 给的粗轮廓（比她宽一圈、缝是合上的）。
function fineScene(W, H, bg) {
  const plate = Buffer.alloc(W * H * 3)
  for (let i = 0; i < W * H; i++) { plate[i * 3] = bg[0]; plate[i * 3 + 1] = bg[1]; plate[i * 3 + 2] = bg[2] }
  const frame = Buffer.from(plate), weight = new Float32Array(W * H)
  const paint = (x0, y0, x1, y1, rgb) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = (y * W + x) * 3; frame[p] = rgb[0]; frame[p + 1] = rgb[1]; frame[p + 2] = rgb[2] } }
  const cover = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) weight[y * W + x] = 1 }
  const px = (x, y) => [frame[(y * W + x) * 3], frame[(y * W + x) * 3 + 1], frame[(y * W + x) * 3 + 2]]
  return { plate, frame, weight, paint, cover, px, at: (x, y) => weight[y * W + x] }
}

test('refineMatte: trims the ring the coarse matte left around her, and replaces the blended edge colour with her own (alpha solved from the mix)', () => {
  const W = 120, H = 80, bg = [220, 210, 200], her = [20, 20, 60]
  const s = fineScene(W, H, bg)
  s.paint(40, 20, 79, 59, her)
  // 她外面一圈 1 像素是她和背景各一半（片子的边是糊的）
  const mix = her.map((v, c) => Math.round((v + bg[c]) / 2))
  s.paint(39, 19, 80, 19, mix); s.paint(39, 60, 80, 60, mix); s.paint(39, 19, 39, 60, mix); s.paint(80, 19, 80, 60, mix)
  s.cover(33, 13, 86, 66) // 粗轮廓：比她宽 7 像素
  refineMatte(s.weight, s.frame, s.plate, W, H)
  assert.equal(s.at(60, 40), 1, '她中间不动')
  assert.equal(s.at(41, 40), 1, '她边上第二个像素不动')
  assert.equal(s.at(35, 40), 0, '粗轮廓多出来的那一圈（就是背景）透明')
  assert.equal(s.at(60, 15), 0)
  const a = s.at(39, 40)
  assert.ok(a > 0.35 && a < 0.65, `混色的边：透明度按混的比例解出来，约一半：${a}`)
  const c = s.px(39, 40)
  assert.ok(Math.abs(c[0] - her[0]) < 6 && Math.abs(c[2] - her[2]) < 6, `混色的边颜色换成她自己的，不带亮背景：${c}`)
  assert.deepEqual(s.px(60, 40), her, '她里面的颜色不动')
  // 没有她的画面原样返回
  const empty = fineScene(W, H, bg)
  assert.equal(refineMatte(empty.weight, empty.frame, empty.plate, W, H), empty.weight)
})

test('refineMatte: a gap between two legs (closed by the coarse matte) opens; a patch of her that happens to match the background stays when what surrounds it is close to the background too', () => {
  const W = 140, H = 100, bg = [90, 70, 60]
  // 两条腿（白），中间 8 像素的缝，上面是裙子；粗轮廓把缝合上了，下口通到外面
  const s = fineScene(W, H, bg)
  s.paint(40, 20, 99, 44, [30, 35, 80])
  s.paint(40, 45, 65, 90, [240, 240, 245]); s.paint(74, 45, 99, 90, [240, 240, 245])
  s.cover(40, 20, 99, 90)
  refineMatte(s.weight, s.frame, s.plate, W, H)
  assert.equal(s.at(69, 60), 0, '腿缝中间透明')
  assert.equal(s.at(69, 48), 0, '腿缝顶上（离下口 40 多个像素）也透明')
  assert.equal(s.at(50, 60), 1, '腿不动')
  assert.equal(s.at(69, 30), 1, '裙子不动')

  // 她一身都只比背景深一点（差 15：深色头发前面是深色被子），中间一块正好和背景一模一样——那还是她
  const t = fineScene(W, H, bg)
  t.paint(30, 20, 109, 79, bg.map((v) => v - 15))
  t.paint(60, 40, 79, 59, bg)
  t.cover(30, 20, 109, 79)
  refineMatte(t.weight, t.frame, t.plate, W, H)
  assert.equal(t.at(70, 50), 1, '同色的那块不挖')
  assert.equal(t.at(40, 50), 1)

  // 同样一块，四周是和背景反差很大的她（白），而且和背景一模一样：是真的洞（脚下的影子把腿缝下口封住的那种）
  const u = fineScene(W, H, bg)
  u.paint(30, 20, 109, 79, [240, 240, 245])
  u.paint(60, 40, 79, 59, bg)
  u.cover(30, 20, 109, 79)
  refineMatte(u.weight, u.frame, u.plate, W, H)
  assert.equal(u.at(70, 50), 0, '四周反差大的洞收掉')
  assert.equal(u.at(40, 50), 1)
  // 太小的不算缝（零星同色像素）
  const v = fineScene(W, H, bg)
  v.paint(30, 20, 109, 79, [240, 240, 245])
  v.paint(68, 48, 71, 51, bg) // 16 个像素 < minGap
  v.cover(30, 20, 109, 79)
  refineMatte(v.weight, v.frame, v.plate, W, H)
  assert.ok(16 < MATTE_FINE.minGap)
  assert.equal(v.at(70, 50), 1, '零星几个同色像素不挖')
})

test('refineMatte: inside the lamp-off zone it trims harder — a strip a little off the background, or the background lit a bit brighter, goes; outside the zone both stay', () => {
  const W = 140, H = 100, bg = [100, 80, 60]
  const build = () => {
    const s = fineScene(W, H, bg)
    s.paint(50, 20, 99, 79, [20, 20, 60])
    s.paint(42, 20, 49, 49, bg.map((v) => v + 12)) // 左边一条：比背景亮 12（soft 和 softLit 之间）
    s.paint(42, 50, 49, 79, bg.map((v) => Math.round(v * 1.25))) // 左下一条：背景 × 1.25（被照亮的墙，差 20）
    s.cover(42, 20, 99, 79)
    return s
  }
  assert.ok(MATTE_FINE.soft <= 12 && 12 < MATTE_FINE.softLit && 20 >= MATTE_FINE.softLit)
  const out = build()
  refineMatte(out.weight, out.frame, out.plate, W, H)
  assert.ok(out.at(46, 35) > 0.9, `灯灭那块以外：差一点的留着：${out.at(46, 35)}`)
  assert.ok(out.at(46, 65) > 0.9, '灯灭那块以外：被照亮的背景留着')
  const lit = build()
  refineMatte(lit.weight, lit.frame, lit.plate, W, H, MATTE_FINE, { x1: 0, y1: 0, x2: W - 1, y2: H - 1 })
  assert.equal(lit.at(46, 35), 0, '灯灭那块里：差一点的收掉')
  assert.equal(lit.at(46, 65), 0, '灯灭那块里：贴着外沿、被照亮的背景收掉')
  assert.equal(lit.at(75, 50), 1, '她不动')
})

test('medianPlate: the full-resolution clean plate is the per-byte median over frames — a square that moves leaves no trace', () => {
  const W = 40, H = 10
  const frame = (sx) => { const f = Buffer.alloc(W * H * 3, 90); for (let y = 2; y < 8; y++) for (let x = sx; x < sx + 6; x++) f.fill(250, (y * W + x) * 3, (y * W + x) * 3 + 3); return f }
  const plate = medianPlate([0, 6, 12, 18, 24].map(frame))
  assert.equal(plate.length, W * H * 3)
  assert.ok(plate.every((v) => v === 90), '中位数里没有方块')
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

test('kf: validRect — where the scaled video really covers the window (the rest is black padding), shrunk a few pixels; a video that covers it all → the whole window', () => {
  // 即梦出 1112×834，窗口 960×720，对齐出来画面在视频的 (-13.5, -10.6) 起、宽 1140.2：四边各差十来像素
  const info = { width: 1112, height: 834 }
  const crop = { x: -13.5, y: -10.6, w: 1140.2, h: 1140.2 * 720 / 960 }
  const v = validRect(info, crop, 960, 720)
  assert.ok(v.x1 >= 12 && v.x1 <= 18 && v.y1 >= 10 && v.y1 <= 16, JSON.stringify(v))
  assert.ok(v.x2 <= 960 - 1 - 12 && v.y2 <= 720 - 1 - 10, JSON.stringify(v))
  assert.match(cropFilter(info, crop, 960, 720), /pad=/, '这种情况 cropFilter 确实补了边')
  assert.deepEqual(validRect(info, { x: 10, y: 10, w: 900, h: 675 }, 960, 720), { x1: 0, y1: 0, x2: 959, y2: 719 })
})

test('matte: a ring along the frame border no longer fills the whole frame (maxHole); the padded border (valid = 0) is never her', () => {
  const w = 20, h = 20
  const ring = new Uint8Array(w * h)
  for (let i = 0; i < w; i++) { ring[i] = 1; ring[(h - 1) * w + i] = 1; ring[i * w] = 1; ring[i * w + w - 1] = 1 }
  assert.equal([...cleanBlobs(ring, w, h, 1)].filter(Boolean).length, w * h, '没有上限：整圈里面全被当成洞填上（原来的毛病）')
  assert.equal([...cleanBlobs(ring, w, h, 1, 50)].filter(Boolean).length, 4 * w - 4, '大洞不填')
  const small = new Uint8Array(w * h)
  for (let y = 5; y <= 9; y++) for (let x = 5; x <= 9; x++) small[y * w + x] = (y === 5 || y === 9 || x === 5 || x === 9) ? 1 : 0
  assert.equal([...cleanBlobs(small, w, h, 1, 50)].filter(Boolean).length, 25, '她身上的小洞照样填')
  // herMatte：一帧整体和背景差一大截（像补的黑边），valid 外的不算
  const W = 80, H = 80, B = 6 // 四边各补了 6 像素黑边
  const plate = halfGray3(Buffer.alloc(W * H * 3, 120), W, H)
  const frame = Buffer.alloc(W * H * 3, 120)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < B || y < B || x >= W - B || y >= H - B) frame.fill(0, (y * W + x) * 3, (y * W + x) * 3 + 3)
  const without = herMatte(frame, plate, W, H)
  assert.ok(without.weight[(H / 2) * W + W / 2] < 0.01, '有 maxHole：一整圈黑边围起来的大半个画面不再被当成她')
  // 黑边经过模糊会往里渗几个像素；valid 把补边（外扩一点）排除掉，边上也不算她
  const hw = W / 2, valid = new Uint8Array(hw * hw)
  for (let y = 6; y < hw - 6; y++) for (let x = 6; x < hw - 6; x++) valid[y * hw + x] = 1
  const m = herMatte(frame, plate, W, H, null, undefined, valid)
  assert.ok(Math.max(...m.weight) < 0.01, '补的边一点都不算她')
})

test('her colour: statFix matches mean/std within limits; the plan interpolates between the two ends for a move, smooths per frame for a loop; applyFix applies it', () => {
  const still = [{ m: 100, s: 40 }, { m: 100, s: 40 }, { m: 100, s: 40 }]
  const video = [{ m: 110, s: 40 }, { m: 90, s: 20 }, { m: 100, s: 40 }]
  const f = statFix(video, still)
  assert.ok(Math.abs(f[0].a - 1) < 1e-9 && Math.abs(f[0].b + 10) < 1e-9, '亮了 10：减回去')
  assert.equal(f[1].a, HER_FIX.gainMax, '对比度差太多：增益夹住')
  assert.ok(Math.abs(f[2].b) < 1e-9)
  const mask = Uint8Array.from([255, 255, 0])
  assert.equal(maskedStats(Buffer.from([10, 20, 30, 30, 40, 50, 0, 0, 0]), mask, 128, 1)[0].m, 20)
  assert.equal(maskedStats(Buffer.from([10, 20, 30]), Uint8Array.from([255]), 128, 2), null, '像素太少')
  // 走动的片：开头按 A 量（+10）、结尾按 B 量（−10），中间平滑插值
  const stat = (m) => [0, 1, 2].map(() => ({ m, s: 40 }))
  const plan = herColorPlan({ n: 21, loop: false, stillA: stat(100), stillB: stat(100), measure: (i, which) => (which === 'from' ? stat(110) : stat(90)) })
  assert.ok(Math.abs(plan[0][0].b + 10) < 1e-9 && Math.abs(plan[20][0].b - 10) < 1e-9 && Math.abs(plan[10][0].b) < 1e-9)
  // 原地循环：每帧量，平滑后没有突变
  const loopPlan = herColorPlan({ n: 30, loop: true, stillA: stat(100), stillB: stat(100), measure: (i) => stat(i < 15 ? 100 : 108) })
  for (let i = 1; i < 30; i++) assert.ok(Math.abs(loopPlan[i][0].b - loopPlan[i - 1][0].b) < 1.5, `第 ${i} 帧不跳`)
  const buf = Buffer.from([110, 110, 110])
  applyFix(buf, f)
  assert.equal(buf[0], 100)
})

test('kf: registerReaction / registerAction / registerLamp edit only their top-level block; lamp ignores ambient.lamp and hotspots.lamp; settleIndex finds where motion stops', () => {
  const before = fs.readFileSync(SCENE_PATH, 'utf8')
  const json = JSON.parse(before)
  const r = { clip: 'clips/rug-poke.webm', ms: 5000, rect: [490, 426, 506, 506], alpha: true, peakMs: 3000 }
  let text = registerReaction(before, 'rug', r)
  let sc = parseScene(JSON.parse(text))
  assert.deepEqual(JSON.parse(JSON.stringify(sc.reactions.rug)), { anchor: 'rug', ...r })
  assert.deepEqual(JSON.parse(text).ambient, json.ambient, '别的字段原样')
  text = registerReaction(text, 'rug', { ...r, peakMs: 2000 })
  assert.equal(parseScene(JSON.parse(text)).reactions.rug.peakMs, 2000, '同一处替换')
  text = registerAction(text, 'bed', { clip: 'clips/bed-stretch.webm', ms: 5000, rect: [876, 264, 602, 602], alpha: true })
  text = registerAction(text, 'bed', { clip: 'clips/bed-whale.webm', ms: 5000, rect: [876, 264, 602, 602], alpha: true })
  text = registerAction(text, 'bed', { clip: 'clips/bed-stretch.webm', ms: 4000, rect: [876, 264, 602, 602], alpha: true })
  sc = parseScene(JSON.parse(text))
  assert.deepEqual(sc.actions.bed.map((a) => [a.name, a.ms]), [['bed-whale', 5000], ['bed-stretch', 4000]], '同名换掉、其余保留')
  const lamp = { clip: 'clips/desk-lamp.webm', ms: 5000, rect: [294, 154, 388, 424], alpha: true, toggleMs: 3250 }
  text = registerLamp(text, lamp)
  sc = parseScene(JSON.parse(text))
  assert.deepEqual(JSON.parse(JSON.stringify(sc.lamp)), { anchor: 'desk', ...lamp })
  assert.deepEqual(JSON.parse(text).ambient.lamp, json.ambient.lamp, 'ambient.lamp 没被当成顶层 lamp 改掉')
  assert.deepEqual(JSON.parse(text).hotspots, json.hotspots, 'hotspots.lamp 也没动')
  assert.ok(topLevelValue(text, 'lamp').start > topLevelValue(text, 'ambient').start, '顶层 lamp 在 ambient 后面')
  assert.equal(topLevelValue(text, 'nope'), null)
  // 到位：前 40 帧在动（距离大），之后只剩噪声
  const dists = Array.from({ length: 120 }, (_, i) => (i < 40 ? 12 - i * 0.2 : 2 + (i % 3) * 0.3))
  assert.equal(settleIndex(dists), 40)
  assert.equal(settleIndex([5, 5]), 0, '两帧以内没得找')
})

test('mirrorFilter / mirrorFrames: a reaction clip is baked as pose → peak → back to pose (2·peak + 1 frames); the peak frame must be an integer ≥ 1', () => {
  assert.equal(mirrorFrames(74), 149)
  assert.equal(mirrorFrames(1), 3)
  const f = mirrorFilter(74)
  assert.match(f, /^trim=end_frame=75,setpts=PTS-STARTPTS,split\[a\]\[b\];/, '去：到第 74 帧（含）')
  assert.match(f, /\[b\]reverse,trim=start_frame=1,setpts=PTS-STARTPTS\[r\]/, '回：倒过来、去掉重复的高点帧')
  assert.match(f, /\[a\]\[r\]concat=n=2:v=1:a=0,format=rgba$/)
  assert.throws(() => mirrorFilter(0), /高点帧/)
  assert.throws(() => mirrorFilter(2.5), /高点帧/)
  assert.throws(() => mirrorFilter('3'), /高点帧/)
})

test('pressPlan: the lamp clip is baked as pose → reach → hold → back to pose, with the idle head trimmed and eased into the still', () => {
  const { frames, cue } = pressPlan({ start: 41, peak: 78, hold: 12, ease: 6 })
  const go = 78 - 41 + 1
  assert.equal(frames.length, 2 * go + 12 + 1) // 姿势 + 去程 + 停 + 回程（不含到位那帧）+ 姿势
  assert.deepEqual([frames[0], frames.at(-1)], [{ src: 0, toStill: 0 }, { src: 0, toStill: 0 }])
  assert.equal(frames[1].src, 41)
  assert.equal(cue, go) // 手到位那一帧的序号
  assert.equal(frames[cue].src, 78)
  assert.deepEqual(frames.slice(cue, cue + 13).map((f) => f.src), Array(13).fill(78)) // 到位帧 + 停 12 帧
  // 回程是去程倒过来
  assert.deepEqual(frames.slice(cue + 13, -1).map((f) => f.src), frames.slice(1, cue).map((f) => f.src).reverse())
  // 剪掉开头以后，接缝处往姿势图混：一帧比一帧少，ease 帧以后是 0；回程结尾对称
  const mixes = frames.slice(1, 9).map((f) => f.toStill)
  assert.ok(mixes[0] > 0.8 && mixes[0] < 1)
  for (let i = 1; i < 6; i++) assert.ok(mixes[i] < mixes[i - 1])
  assert.deepEqual(mixes.slice(6), [0, 0])
  assert.equal(frames.at(-2).toStill, mixes[0])
  // 开头没东西可剪（start ≤ 1）就不混
  const plain = pressPlan({ start: 0, peak: 3, hold: 0, ease: 6 })
  assert.deepEqual(plain.frames.map((f) => f.src), [0, 1, 2, 3, 2, 1, 0])
  assert.ok(plain.frames.every((f) => f.toStill === 0))
  assert.equal(plain.cue, 3)
  assert.throws(() => pressPlan({ start: 5, peak: 4, hold: 0, ease: 0 }), /到位帧/)
  assert.throws(() => pressPlan({ start: 1.5, peak: 4, hold: 0, ease: 0 }), /整数/)
})

test('motionStart: first frame that differs enough from the settled-in reference, minus the lead; never before frame 1', () => {
  const dists = [20, 20, 5, 0, 1, 1, 2, 30, 60, 100] // 前 3 帧是往姿势图渐变的（和第 3 帧比有差），第 7 帧开始动
  assert.equal(motionStart(dists, 9, { from: 3 }), 7)
  assert.equal(motionStart(dists, 9, { from: 3, lead: 2 }), 5)
  assert.equal(motionStart(dists, 9), 1) // 不给 from：开头的渐变被当成动了
  assert.equal(motionStart([0, 0, 0, 0], 3), 1) // 一直没动
  assert.equal(motionStart(dists, 9, { from: 3, lead: 50 }), 1)
})

test('steadyFps: a 24 fps clip on a 1/60 s timebase averages 24.12 — resampling at that rate duplicates and drops frames, so snap to the integer', () => {
  assert.equal(steadyFps(7260 / 301), 24)
  assert.equal(steadyFps(24), 24)
  assert.equal(steadyFps(29.97), 30)
  assert.equal(steadyFps(0.3), 0.3)
})
