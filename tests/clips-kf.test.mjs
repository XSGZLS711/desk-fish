/**
 * 首尾帧片子（tools/clips/room.mjs kf-import）：轮廓框、偶数矩形、水印那块换回底图、调色查找表；
 * lib/matte.mjs 按差异抠她（视频自己的时间中位数当背景）；registerLoop 只改 loops 那一段。
 * 2026-11-11：抠像收边（herMatte 的 o.ring）和原分辨率精修（refineMatte / medianPlate）——画面全是合成的色块，不读真片子。
 * 2026-11-11：主体分割 + 差（pickSubject / subjectMatte）用手画的 0/1 图当模型结果；subjectLabels 的 swiftc 和小工具用替身 spawn，临时目录里放假的源码和可执行文件。
 * 2026-11-12：两遍主体合并、限距补回、影子筛除、家具框和时间稳权重用手画的小图；subjectLabelsAt 用替身 spawn 核对裁出的 rgb 和标签放回的位置，不跑真模型。
 * 2026-11-09：视频比窗口小时补的黑边不算她（validRect / herMatte 的 valid）、大洞不填（cleanBlobs 的 maxHole）、
 * 她的颜色往停留画面上拉（lib/her-color.mjs）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseScene } from '../apps/widget/room/lib/scene.mjs'
import { SCENE_PATH, registerLoop, registerPose, registerReaction, registerAction, registerLamp, topLevelValue } from '../tools/clips/lib/room-still.mjs'
import { maskBox, evenRectWithin, maskOutBox, colorLuts, WATERMARK, KF_SCENE_PATH, validRect, cropFilter, settleIndex, frameRanges } from '../tools/clips/room.mjs'
import { maskedStats, statFix, herColorPlan, applyFix, HER_FIX } from '../tools/clips/lib/her-color.mjs'
import { mirrorFilter, mirrorFrames, pressPlan, motionStart, steadyFps } from '../tools/clips/lib/media.mjs'
import { boxBlur, morph, cleanBlobs, cleanPlate, herMatte, halfGray3, upsample, fillPlate, coverage, MATTE, MATTE_RING, MATTE_FINE, MATTE_SUBJECT, STEADY, refineMatte, medianPlate, medianPlateMasked, steadyWeight, shadeLike, pickSubject, joinSubjects, subjectMatte } from '../tools/clips/lib/matte.mjs'
import { subjectLabels, subjectLabelsAt, labelsMatch } from '../tools/clips/lib/subject.mjs'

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

// 2026-11-11（第三轮）：主体分割 + 差。模型的结果在测试里是手画的 0/1 图（真模型只有 macOS 上有，不在测试里跑）。
// 场景：深色身子 + 往左伸出去的手（模型漏了）+ 两条腿和腿缝（缝里是带影子的地板）+ 右边一片影子；粗轮廓把这些全盖上了。
function subjectScene() {
  const W = 140, H = 110, bg = [90, 70, 60]
  const s = fineScene(W, H, bg)
  s.paint(40, 20, 79, 69, [30, 35, 80]) // 身子
  s.paint(55, 40, 64, 49, bg) // 身子中间一块正好和背景同色
  s.paint(18, 30, 39, 37, [240, 200, 180]) // 手
  s.paint(44, 70, 55, 95, [240, 240, 245]); s.paint(64, 70, 75, 95, [240, 240, 245]) // 腿
  s.paint(56, 70, 63, 95, bg.map((v) => v - 12)) // 腿缝：带影子的地板
  s.paint(80, 50, 110, 69, bg.map((v) => v - 14)) // 右边的影子
  s.cover(18, 20, 110, 95)
  const subject = new Uint8Array(W * H)
  const mark = (x0, y0, x1, y1, v = 1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) subject[y * W + x] = v }
  mark(40, 20, 79, 69); mark(44, 70, 55, 95); mark(64, 70, 75, 95) // 模型：身子和两条腿，没有手，腿缝是空的
  return { ...s, W, H, bg, subject, mark }
}

test('pickSubject: keeps the subject that covers the coarse matte, flags it merged when most of it lies outside, null when the model found nothing on her', () => {
  const W = 60, H = 40
  const weight = new Float32Array(W * H), labels = new Uint8Array(W * H)
  for (let y = 10; y < 30; y++) for (let x = 10; x < 25; x++) { weight[y * W + x] = 1; labels[y * W + x] = 1 }
  for (let y = 5; y < 12; y++) for (let x = 45; x < 58; x++) labels[y * W + x] = 2 // 没动过的家具：粗轮廓里没有它
  const clean = pickSubject(labels, weight)
  assert.equal(clean.merged, false)
  assert.equal(clean.mask[20 * W + 15], 1)
  assert.equal(clean.mask[8 * W + 50], 0, '家具不算她')
  // 模型把她和一大块地毯圈成了一个
  const wide = Uint8Array.from(labels)
  for (let y = 10; y < 40; y++) for (let x = 0; x < 60; x++) wide[y * W + x] = 1
  const merged = pickSubject(wide, weight)
  assert.equal(merged.merged, true)
  assert.equal(merged.mask[35 * W + 50], 1, '圈进来的先留着，交给 subjectMatte 拿上一帧去剔')
  // 模型只认出了家具
  assert.equal(pickSubject(labels.map((l) => (l === 1 ? 0 : l)), weight), null)
  assert.equal(pickSubject(new Uint8Array(W * H), weight), null)
})

test('joinSubjects: clean passes form a union with agreement marked 1 and doubt marked 2; merged or missing passes fall back to one', () => {
  // 两张 4×2 小图：共同的身子、各自才认到的一点、两遍都没认到的背景。
  const a = { mask: Uint8Array.from([0, 1, 1, 0, 0, 1, 0, 0]), merged: false }
  const b = { mask: Uint8Array.from([0, 0, 1, 1, 0, 1, 0, 0]), merged: false }
  assert.deepEqual(joinSubjects(a, b), {
    mask: Uint8Array.from([0, 2, 1, 2, 0, 1, 0, 0]), merged: false, both: true,
  }, '两遍都干净：并集，共同的记 1，只有一遍的记 2，背景仍是 0')
  const ma = { ...a, merged: true }, mb = { ...b, merged: true }
  for (const [left, right, expected, why] of [
    [ma, b, b, '整幅那遍圈杂了，只用裁图那遍'],
    [a, mb, a, '裁图那遍圈杂了，只用整幅那遍'],
    [a, null, a, '只有干净的整幅那遍'],
    [null, b, b, '只有干净的裁图那遍'],
    [ma, null, ma, '只有圈杂的整幅那遍，保留 merged 交给后续处理'],
    [null, mb, mb, '只有圈杂的裁图那遍，保留 merged'],
    [ma, mb, ma, '两遍都圈杂了，优先整幅那遍'],
  ]) assert.deepEqual(joinSubjects(left, right), { mask: expected.mask, merged: expected.merged, both: false }, why)
  assert.equal(joinSubjects(null, null), null, '两遍都没认出她')
  assert.deepEqual([...a.mask], [0, 1, 1, 0, 0, 1, 0, 0], '不改整幅那遍的标签')
  assert.deepEqual([...b.mask], [0, 0, 1, 1, 0, 1, 0, 0], '不改裁图那遍的标签')
})

test('subjectMatte: the model says where she is — same-colour patches inside stay, the leg gap and the shadow go, and missed parts only come back within reach (zero means unlimited)', () => {
  const s = subjectScene()
  subjectMatte(s.weight, s.frame, s.plate, s.W, s.H, s.subject)
  assert.equal(s.at(50, 30), 1, '身子')
  assert.equal(s.at(60, 45), 1, '身子里和背景同色的那块：模型说是她就是她')
  assert.equal(s.at(50, 85), 1, '腿')
  assert.equal(s.at(60, 85), 0, '腿缝（带影子的地板）不是她')
  assert.equal(s.at(95, 60), 0, '影子不是她')
  assert.equal(s.at(40 - MATTE_SUBJECT.reach, 33), 1, '模型漏掉的手：轮廓外恰好 reach 个像素、和她连着、反差大，补回来')
  assert.equal(s.at(28, 33), 0, '同一只手离模型轮廓更远的部分不补，交给第二遍识别')
  const unlimited = subjectScene()
  subjectMatte(unlimited.weight, unlimited.frame, unlimited.plate, unlimited.W, unlimited.H, unlimited.subject, { ...MATTE_SUBJECT, reach: 0 })
  assert.equal(unlimited.at(28, 33), 1, 'reach = 0：不限范围，连着她的远处也补回（老行为）')
  assert.equal(s.at(120, 100), 0)
  assert.equal(s.at(30, 60), 0, '粗轮廓里别的地方（就是背景）透明')
  assert.throws(() => subjectMatte(s.weight, s.frame, s.plate, s.W, s.H, null), /至少要有一个/)
  // 没有粗轮廓的画面原样返回
  const empty = fineScene(40, 30, [90, 70, 60])
  assert.equal(subjectMatte(empty.weight, empty.frame, empty.plate, 40, 30, new Uint8Array(40 * 30)), empty.weight)
})

test('subjectMatte: a patch marked 2 needs contrast that is not a shadow; patches marked 1 stay trusted', () => {
  const W = 80, H = 50, bg = [200, 160, 120]
  for (const [rgb, expected, why] of [
    [bg, 0, '只一遍认到的整片和背景一样：不要'],
    [[40, 50, 220], 1, '只一遍认到的整片反差大、颜色不成比例：留下'],
    [bg.map((v) => v * 0.7), 0, '只一遍认到的整片是影子，差虽超过 strong 也不要'],
  ]) {
    const s = fineScene(W, H, bg), subject = new Uint8Array(W * H)
    // 左边 20×30 是两遍共同的身子（1），右边挨着一块 20×16 只有一遍认到（2）。
    // 身子刻意和背景同色，确认 1 不会跟着 2 一起被剔掉。
    for (let y = 10; y <= 39; y++) for (let x = 20; x <= 39; x++) subject[y * W + x] = 1
    for (let y = 16; y <= 31; y++) for (let x = 40; x <= 59; x++) subject[y * W + x] = 2
    s.paint(40, 16, 59, 31, rgb); s.cover(20, 10, 59, 39)
    subjectMatte(s.weight, s.frame, s.plate, W, H, subject)
    for (let y = 20; y <= 27; y++) for (let x = 44; x <= 55; x++) assert.equal(s.at(x, y), expected, `${why}（${x},${y}）`)
    assert.equal(s.at(28, 24), 1, '共同认到的身子，和背景同色也不受影响')
  }
})

test('subjectMatte: a connected high-contrast shadow is not added, but a book at the same position is', () => {
  const W = 80, H = 60, bg = [200, 160, 120]
  for (const [rgb, expected, why] of [
    [bg.map((v) => v * 0.7), 0, '连着她的影子，和背景差 48 ≥ strong，也不补'],
    [[40, 50, 220], 1, '同位置换成颜色不成比例的书，就补回来'],
  ]) {
    const s = fineScene(W, H, bg), subject = new Uint8Array(W * H)
    s.paint(20, 10, 39, 49, [40, 50, 220]); s.paint(40, 22, 49, 37, rgb)
    s.cover(20, 10, 49, 49)
    for (let y = 10; y <= 49; y++) for (let x = 20; x <= 39; x++) subject[y * W + x] = 1
    subjectMatte(s.weight, s.frame, s.plate, W, H, subject)
    assert.equal(s.at(43, 29), expected, why)
    assert.equal(s.at(28, 29), 1, '身子照样保留')
  }
})

test('subjectMatte with the previous frame: a merged subject is cut back to where she was, a frame the model missed is carried over, a chunk the model dropped is patched in', () => {
  const body = (W, H) => { const m = new Uint8Array(W * H); for (let y = 20; y <= 95; y++) for (let x = 40; x <= 79; x++) if (y <= 69 || (x >= 44 && x <= 55) || (x >= 64 && x <= 75)) m[y * W + x] = 1; return m }
  // 1. 模型把她和右边一大片圈在一起
  const a = subjectScene()
  a.mark(80, 20, 110, 95)
  const trusted = fineScene(a.W, a.H, a.bg); trusted.frame.set(a.frame); trusted.weight.set(a.weight)
  subjectMatte(trusted.weight, trusted.frame, trusted.plate, a.W, a.H, a.subject)
  assert.equal(trusted.at(95, 60), 1, '不剔的话，圈进来的影子被当成她')
  const info = {}
  subjectMatte(a.weight, a.frame, a.plate, a.W, a.H, a.subject, MATTE_SUBJECT, body(a.W, a.H), true, info)
  assert.equal(info.gated, true)
  assert.equal(a.at(95, 60), 0, '拿上一帧的她剔掉多圈进来的')
  assert.equal(a.at(50, 30), 1); assert.equal(a.at(50, 85), 1)
  // 2. 模型这一帧没认出她：沿用上一帧的位置（手不在上一帧里，但挨得近、反差大，照样补回来）
  const b = subjectScene()
  subjectMatte(b.weight, b.frame, b.plate, b.W, b.H, null, MATTE_SUBJECT, body(b.W, b.H))
  assert.equal(b.at(50, 30), 1); assert.equal(b.at(60, 45), 1, '同色的那块在上一帧的她里面，留着')
  assert.equal(b.at(95, 60), 0, '影子离上一帧的她远、反差又不大')
  assert.equal(b.at(36, 33), 1, '紧挨着她的手')
  // 3. 模型漏了右半个身子（那半边和背景差不多一个颜色，差补不回来）
  const half = () => { const c = subjectScene(); c.paint(60, 20, 79, 69, c.bg.map((v) => v - 10)); c.mark(60, 20, 79, 69, 0); return c }
  const lost = half()
  subjectMatte(lost.weight, lost.frame, lost.plate, lost.W, lost.H, lost.subject)
  assert.equal(lost.at(72, 30), 0, '没有上一帧：漏了就是漏了')
  const patched = half(), info2 = {}
  subjectMatte(patched.weight, patched.frame, patched.plate, patched.W, patched.H, patched.subject, MATTE_SUBJECT, body(patched.W, patched.H), false, info2)
  assert.equal(info2.patched, true)
  assert.equal(patched.at(70, 30), 1, '拿上一帧补上')
  // 模型没漏的时候不动用上一帧
  const fine = subjectScene(), info3 = {}
  subjectMatte(fine.weight, fine.frame, fine.plate, fine.W, fine.H, fine.subject, MATTE_SUBJECT, body(fine.W, fine.H), false, info3)
  assert.equal(info3.patched, false)
  assert.equal(fine.at(60, 85), 0, '腿缝照样是空的（上一帧那里是空的）')
})

test('subjectMatte: a merged subject that barely overlaps where she was is ignored (carried over instead); with moved = true a big high-contrast patch away from her (the chair she pulled out) is kept too', () => {
  const body = (W, H) => { const m = new Uint8Array(W * H); for (let y = 20; y <= 95; y++) for (let x = 40; x <= 79; x++) if (y <= 69 || (x >= 44 && x <= 55) || (x >= 64 && x <= 75)) m[y * W + x] = 1; return m }
  // 模型这一帧圈的是别的东西（桌子），只蹭到她头顶一条：照它来她只剩那一条
  const a = subjectScene()
  a.subject.fill(0); a.mark(20, 0, 110, 26)
  const info = {}
  subjectMatte(a.weight, a.frame, a.plate, a.W, a.H, a.subject, MATTE_SUBJECT, body(a.W, a.H), true, info)
  assert.equal(info.carried, true, '和上一帧的她重合不到 mergedMin：当成没认出她')
  assert.equal(a.at(50, 60), 1, '身子还在（沿用上一帧）')
  assert.equal(a.at(50, 85), 1, '腿还在')
  assert.ok(MATTE_SUBJECT.mergedMin > 0.5)
  // 圈住了她、只是多带了东西的：照常用模型剔
  const b = subjectScene(), info2 = {}
  b.mark(80, 20, 110, 95)
  subjectMatte(b.weight, b.frame, b.plate, b.W, b.H, b.subject, MATTE_SUBJECT, body(b.W, b.H), true, info2)
  assert.equal(info2.carried, false)

  // 离她远的一把「椅子」（和背景反差大的一整块，粗轮廓里有）：默认不要，moved 才留；零星小块怎么都不要
  const chair = (moved, shadow = false) => {
    const c = subjectScene()
    // 这块背景画亮一些，让 ×0.7 的影子也超过 strong，不能只靠差的门槛排除。
    const bg = [200, 180, 160]
    for (let y = 75; y <= 100; y++) for (let x = 100; x <= 125; x++) c.plate.set(bg, (y * c.W + x) * 3)
    c.paint(100, 75, 125, 100, shadow ? bg.map((v) => v * 0.7) : [150, 100, 50]); c.cover(100, 75, 125, 100)
    c.paint(120, 30, 124, 34, [150, 100, 50]); c.cover(120, 30, 124, 34) // 25 个像素的小块
    subjectMatte(c.weight, c.frame, c.plate, c.W, c.H, c.subject, MATTE_SUBJECT, null, false, null, moved)
    return c
  }
  assert.equal(chair(false).at(112, 88), 0, '默认：不是她的东西不留')
  const kept = chair(true)
  assert.equal(kept.at(112, 88), 1, 'moved：拉开的椅子从片子里留下')
  assert.equal(kept.at(122, 32), 0, '小块不算家具')
  assert.equal(chair(true, true).at(112, 88), 0, 'moved：同位置的大片影子差也超过 strong，但不留')
  assert.equal(kept.at(50, 30), 1); assert.equal(kept.at(95, 60), 0, '影子照样不要')
  assert.ok(25 < MATTE_SUBJECT.movedMin && 26 * 26 >= MATTE_SUBJECT.movedMin)
})

test('subjectMatte: a moved box keeps small low-contrast patches even if shadow-like, excludes outside patches, and closes gaps between stripes', () => {
  const W = 120, H = 100, bg = [200, 160, 120], home = { x1: 60, y1: 20, x2: 99, y2: 65 }
  const scene = () => {
    const s = fineScene(W, H, bg), subject = new Uint8Array(W * H)
    s.paint(10, 10, 29, 39, [40, 50, 220]); s.cover(10, 10, 29, 39)
    for (let y = 10; y <= 39; y++) for (let x = 10; x <= 29; x++) subject[y * W + x] = 1
    return { ...s, subject }
  }
  const small = scene()
  // 8×8 暗下去一成，平均差恰好 movedHome（16）< strong；不在粗轮廓里，只有框会把这里纳进来。
  small.paint(64, 25, 71, 32, bg.map((v) => v * 0.9))
  // 框外另画 26×16 的高反差整块，粗轮廓也盖着，不能因为 moved 开了就留下。
  small.paint(60, 80, 85, 95, [40, 50, 220]); small.cover(60, 80, 85, 95)
  assert.ok(8 * 8 < MATTE_SUBJECT.movedMin && 6 * 6 >= MATTE_SUBJECT.movedMinHome, '小片连同模糊后的内圈都够框内门槛，但不到普通家具门槛')
  subjectMatte(small.weight, small.frame, small.plate, W, H, small.subject, MATTE_SUBJECT, null, false, null, home)
  assert.equal(small.at(67, 28), 1, '框内差 ≥ movedHome 的小片，哪怕像影子也保留')
  assert.equal(small.at(72, 88), 0, '框外的高反差整片不留')
  assert.equal(small.at(18, 24), 1, '她照样保留')

  const stripes = (close) => {
    const s = scene()
    // 三条隔开的 5×16 竖条，中间的 5 像素缝和背景完全一样。
    for (const x of [64, 74, 84]) s.paint(x, 40, x + 4, 55, [40, 50, 220])
    subjectMatte(s.weight, s.frame, s.plate, W, H, s.subject, { ...MATTE_SUBJECT, movedClose: close }, null, false, null, home)
    return s
  }
  const open = stripes(0), closed = stripes(MATTE_SUBJECT.movedClose)
  assert.equal(open.at(71, 47), 0, '关闭 movedClose：条与条之间的背景缝保持透明')
  for (let x = 68; x <= 84; x++) assert.equal(closed.at(x, 47), 1, `开启 movedClose：条和两道缝都填实（x=${x}）`)
  assert.equal(closed.at(57, 47), 0, '框外背景不被填进来')
})

// 2026-11-12：用户两段录屏——她身上一小块一小块地闪（每帧单独抠，边界来回跳）；书桌片里笔记本被当成她带进来（干净背景取错了）。
test('steadyWeight: a pixel that drops out or pops in for a frame or two is pulled to the median of its neighbours in time — unless the pop-in is high contrast (a thin fast-moving part of her)', () => {
  // 六个像素，背景 100
  const plate = Buffer.alloc(6 * 3, 100)
  const frame = Buffer.alloc(6 * 3, 100)
  frame.fill(220, 3 * 3, 4 * 3) // 像素 3：这一帧和背景反差大
  const prev = Float32Array.from([1, 0, 0.2, 0, 1, 0])
  const cur = Float32Array.from([0, 1, 0.9, 1, 0.6, 0])
  const next = Float32Array.from([1, 0, 0.4, 0, 0.2, 0])
  const out = steadyWeight([prev, next], cur, frame, plate, 6, 1)
  assert.equal(out[0], 1, '掉一帧：补上')
  assert.equal(out[1], 0, '冒一帧、和背景差不多：压掉')
  assert.ok(Math.abs(out[2] - 0.4) < 1e-6, '半透明的也拉到中间那个')
  assert.equal(out[3], 1, '冒一帧但反差大：是她动得快的细东西，留着')
  assert.ok(Math.abs(out[4] - 0.6) < 1e-6, '夹在前后之间的不动（她正常移动）')
  assert.equal(out[5], 0)
  assert.deepEqual([...cur], [0, 1, 0.9, 1, 0.6, 0].map((v) => Math.fround(v)), '不改传进来的')
  // 前后各两帧：连着掉两帧的也补上（1,[0],0,1,1 → 1）；一路推过去的边界不动（0,0,[1],1,1 和 0,0,[0],1,1）
  // 给孤立像素留出两边背景，避免 1×1 整幅图在新规则里被当成「成片变化」。
  const one = (v) => Float32Array.from([0, 0, v, 0, 0])
  const px = Buffer.alloc(5 * 3, 100)
  assert.equal(steadyWeight([one(1), one(0), one(1), one(1)], one(0), px, px, 5, 1)[2], 1, '连着掉两帧的第一帧')
  assert.equal(steadyWeight([one(0), one(1), one(1), one(1)], one(0), px, px, 5, 1)[2], 1, '连着掉两帧的第二帧')
  assert.equal(steadyWeight([one(1), one(0), one(0), one(1)], one(0), px, px, 5, 1)[2], 0, '前后各一帧夹不住连着两帧的——所以要各两帧')
  assert.equal(steadyWeight([one(0), one(1), one(0), one(1)], one(1), px, px, 5, 1)[2], 1, '边界推过来：这一帧刚有')
  assert.equal(steadyWeight([one(0), one(1), one(0), one(1)], one(0), px, px, 5, 1)[2], 0, '边界推过来：这一帧还没有')
  assert.equal(steadyWeight([], one(0.3), px, px, 5, 1)[2], Math.fround(0.3), '两边没有帧：原样')
})

test('steadyWeight: low-contrast thin pop-ins go; solid pop-ins need non-shadow contrast, and solid dropouts follow whether the background is exposed', () => {
  const W = 24, H = 24, bg = [200, 160, 120]
  for (const width of [1, 2]) {
    const s = fineScene(W, H, bg), zero = new Float32Array(W * H)
    s.cover(8, 8, 8 + width - 1, 15); s.paint(8, 8, 8 + width - 1, 15, [208, 168, 128])
    const out = steadyWeight([zero, zero], s.weight, s.frame, s.plate, W, H)
    for (let y = 8; y <= 15; y++) for (let x = 8; x < 8 + width; x++) assert.equal(out[y * W + x], 0, `${width} 像素宽的细条冒一帧，反差小：压掉`)
  }
  // 8×8 方块四周都留空，不靠画面边界变厚；同一张小图只换颜色和时间上的有无。
  for (const [rgb, popping, expected, why] of [
    [[210, 170, 130], true, 1, '成片冒出来、差恰好 same 且不像影子：腿迈到这里，留着'],
    [bg, true, 0, '成片冒出来、颜色却是背景：压掉'],
    [bg.map((v) => v * 0.7), true, 0, '成片冒出来、只是背景 ×0.7 的影子：压掉'],
    [bg, false, 0, '成片掉了、露出来的确实是背景：由它掉'],
    [[40, 50, 220], false, 1, '成片掉了、这里明显不是背景：模型漏了，补回来'],
  ]) {
    const s = fineScene(W, H, bg), zero = new Float32Array(W * H)
    s.cover(8, 8, 15, 15); s.paint(8, 8, 15, 15, rgb)
    const cur = popping ? s.weight : zero, neighbour = popping ? zero : s.weight
    const out = steadyWeight([neighbour, neighbour], cur, s.frame, s.plate, W, H)
    for (let y = 8; y <= 15; y++) for (let x = 8; x <= 15; x++) assert.equal(out[y * W + x], expected, `${why}（${x},${y}）`)
    assert.equal(out[3 * W + 3], 0, '旁边一直是背景，不受影响')
  }
  assert.ok(STEADY.same === 10 && STEADY.same < STEADY.strong, '成片低反差的例子达到 same，但不到细条的 strong 门槛')
})

test('shadeLike: proportional darkening is a shadow; brightening, excessive darkening and mismatched channel ratios are not', () => {
  const bg = [200, 160, 120], range = MATTE_SUBJECT.shade
  // 五个像素共用同色背景，前一个是背景本身；从 i=1 起检查，顺便验 i 是像素编号。
  const plate = Buffer.from([...bg, ...bg, ...bg, ...bg, ...bg])
  const frame = Buffer.from([...bg, ...bg.map((v) => v * 0.7), ...bg.map((v) => v * 1.1), ...bg.map((v) => v * 0.3), 140, 64, 108])
  assert.equal(shadeLike(frame, plate, 1, range), true, '三个通道一起 ×0.7：影子')
  assert.equal(shadeLike(frame, plate, 2, range), false, '变亮到 ×1.1：不是影子')
  assert.equal(shadeLike(frame, plate, 3, range), false, '暗到 ×0.3，低于范围下限：不是影子')
  assert.equal(shadeLike(frame, plate, 4, range), false, '通道比例分别 0.7、0.4、0.9，相差太大：不是影子')
  assert.equal(shadeLike(frame, plate, 1, [0.8, 1.02, 0.15]), false, '收紧传入的下限后，×0.7 不再算影子')
})

test('medianPlateMasked: the clean plate only takes frames where the model says "not a subject"; pixels she covers almost always fall back', () => {
  const W = 4, n = 9
  // 像素 0：她挡了 6 帧（大多数），剩下 3 帧是背景 → 不够 6 帧，用 fallback
  // 像素 1：她挡了 3 帧，6 帧背景 → 取背景（普通中位数也对）
  // 像素 2：她挡了 5 帧（多数！普通中位数会取到她），minSamples 调成 4 → 取背景
  // 像素 3：没人挡
  const frames = [], masks = []
  for (let k = 0; k < n; k++) {
    const f = Buffer.alloc(W * 3, 50), m = new Uint8Array(W)
    const her = (i) => { f.fill(200, i * 3, i * 3 + 3); m[i] = 1 }
    if (k < 6) her(0)
    if (k < 3) her(1)
    if (k < 5) her(2)
    frames.push(f); masks.push(m)
  }
  const fallback = Buffer.alloc(W * 3, 99)
  const plain = medianPlate(frames)
  assert.equal(plain[2 * 3], 200, '普通中位数在她待了多数帧的地方取到了她')
  const plate = medianPlateMasked(frames, masks, fallback)
  assert.equal(plate[0], 99, '可取的帧不够：fallback')
  assert.equal(plate[1 * 3], 50)
  assert.equal(plate[2 * 3], 99, '默认 6 帧起：只有 4 帧，fallback')
  assert.equal(medianPlateMasked(frames, masks, fallback, 4)[2 * 3], 50, '4 帧就够的话取到背景')
  assert.equal(plate[3 * 3], 50)
  assert.equal(fallback[0], 99, '不改 fallback 本身')
})

test('subjectMatte: one- or two-pixel lines of high contrast next to her (a furniture edge) are not pulled in; a solid patch is', () => {
  const s = subjectScene()
  // 贴着身子右边：一条 2 像素宽的亮线（桌沿）和一块 8×8 的东西（手里的书）
  s.paint(80, 22, 100, 23, [240, 220, 150]); s.paint(80, 30, 87, 37, [240, 220, 150])
  subjectMatte(s.weight, s.frame, s.plate, s.W, s.H, s.subject)
  assert.equal(s.at(95, 22), 0, '细线不算')
  assert.equal(s.at(84, 34), 1, '成片的照样补回来')
  assert.ok(MATTE_SUBJECT.thin >= 1)
})

test('subjectLabels: only on macOS; compiles the helper when it is missing, runs it over the frames, and refuses output of the wrong size; frameRanges prints runs', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subject-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const source = path.join(dir, 'subject-mask.swift'), bin = path.join(dir, 'bin', 'subject-mask')
  fs.writeFileSync(source, '// stub')
  const frames = Buffer.alloc(4 * 3 * 3 * 2, 7) // 2 帧 4×3
  const said = []
  const say = (m) => said.push(m)
  assert.equal(subjectLabels({ frames, width: 4, height: 3, say, platform: 'linux', bin, source, spawn: () => { throw new Error('不该跑') } }), null)
  assert.match(said.at(-1), /macOS/)
  const calls = []
  const ok = (cmd, args, opts) => {
    calls.push([cmd, args])
    if (cmd === 'swiftc') { fs.mkdirSync(path.dirname(bin), { recursive: true }); fs.writeFileSync(bin, 'bin'); return { status: 0, stderr: '' } }
    assert.equal(opts.input, frames)
    return { status: 0, stdout: Buffer.alloc(4 * 3 * 2, 1) }
  }
  const labels = subjectLabels({ frames, width: 4, height: 3, say, platform: 'darwin', bin, source, spawn: ok })
  assert.equal(labels.length, 24)
  assert.deepEqual(calls.map((c) => c[0]), ['swiftc', bin], '没有编好的就先编')
  assert.deepEqual(calls[1][1], ['4', '3'])
  calls.length = 0
  subjectLabels({ frames, width: 4, height: 3, say, platform: 'darwin', bin, source, spawn: ok })
  assert.deepEqual(calls.map((c) => c[0]), [bin], '编好了、源码没动就不重编')
  // 编不过、跑挂了、大小不对：都返回 null 并说一声
  fs.rmSync(bin)
  assert.equal(subjectLabels({ frames, width: 4, height: 3, say, platform: 'darwin', bin, source, spawn: () => ({ status: 1, stderr: 'error: no such module Vision' }) }), null)
  assert.match(said.at(-1), /swiftc/)
  fs.writeFileSync(bin, 'bin')
  assert.equal(subjectLabels({ frames, width: 4, height: 3, say, platform: 'darwin', bin, source, spawn: () => ({ status: 9, stdout: Buffer.alloc(0) }) }), null)
  assert.match(said.at(-1), /退出码 9/)
  assert.equal(subjectLabels({ frames, width: 4, height: 3, say, platform: 'darwin', bin, source, spawn: () => ({ status: 0, stdout: Buffer.alloc(5) }) }), null)
  assert.match(said.at(-1), /大小不对/)
  assert.equal(labelsMatch(frames, Buffer.alloc(24), 4, 3), true)
  assert.equal(labelsMatch(frames, Buffer.alloc(23), 4, 3), false)
  assert.equal(frameRanges([0, 1, 2, 5, 7, 8]), '0–2、5、7–8')
  assert.equal(frameRanges([]), '')
})

test('subjectLabelsAt: sends only the clamped crop to the helper and places labels back in the full frame with zero outside', () => {
  const W = 16, H = 14, frame = Buffer.alloc(W * H * 3), bin = path.join(os.tmpdir(), 'subject-mask-stub')
  // 每个坐标三通道都不同，裁错列、漏一行、把 rgb 当标签裁都会被发现。
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) frame.set([x, y, x + y], (y * W + x) * 3)
  const before = Buffer.from(frame)
  for (const [box, crop, why] of [
    [{ x0: 3, y0: 2, x1: 10, y1: 10 }, { x: 3, y: 2, w: 8, h: 9 }, '普通框，包含两头'],
    [{ x0: -3, y0: -2, x1: 8, y1: 99 }, { x: 0, y: 0, w: 9, h: 14 }, '左、上、下越界，夹回画面'],
    [{ x0: 6, y0: 4, x1: 99, y1: 99 }, { x: 6, y: 4, w: 10, h: 10 }, '右、下越界，夹回画面'],
  ]) {
    const rgb = []
    for (let y = crop.y; y < crop.y + crop.h; y++) for (let x = crop.x; x < crop.x + crop.w; x++) rgb.push(x, y, x + y)
    const labels = Buffer.alloc(crop.w * crop.h)
    labels[0] = 1; labels[2 * crop.w + 3] = 2; labels[labels.length - 1] = 7
    let calls = 0
    const spawn = (cmd, args, opts) => {
      calls++
      assert.equal(cmd, bin, '只调用传进来的小工具，不编译、不跑真模型')
      assert.deepEqual(args, [String(crop.w), String(crop.h)], `${why}：小工具收到裁图的宽高`)
      assert.deepEqual(opts.input, Buffer.from(rgb), `${why}：小工具收到按行排列的裁图 rgb`)
      assert.ok(opts.maxBuffer >= labels.length, '给返回的标签图留够空间')
      return { status: 0, stdout: labels }
    }
    const out = subjectLabelsAt({ frame, width: W, height: H, box, bin, spawn })
    const expected = new Uint8Array(W * H)
    expected[crop.y * W + crop.x] = 1
    expected[(crop.y + 2) * W + crop.x + 3] = 2
    expected[(crop.y + crop.h - 1) * W + crop.x + crop.w - 1] = 7
    assert.equal(calls, 1, `${why}：只识别这一块一次`)
    assert.deepEqual(out, expected, `${why}：标签回到原位，保留标签值，框外全为 0`)
  }
  assert.deepEqual(frame, before, '裁图不改原帧')
})

test('subjectLabelsAt: helper failures, missing or wrongly sized labels, and boxes smaller than 8 pixels return null', () => {
  const W = 16, H = 14, frame = Buffer.alloc(W * H * 3, 70), bin = path.join(os.tmpdir(), 'subject-mask-stub')
  const box = { x0: 3, y0: 2, x1: 10, y1: 9 } // 正好 8×8
  for (const [result, why] of [
    [{ status: 9, stdout: Buffer.alloc(64) }, '退出失败，即使输出大小对也不要'],
    [{ status: 0, error: new Error('假的启动失败'), stdout: Buffer.alloc(64) }, '启动报错'],
    [{ status: 0 }, '没有 stdout'],
    [{ status: 0, stdout: Buffer.alloc(63) }, '标签少一个字节'],
    [{ status: 0, stdout: Buffer.alloc(65) }, '标签多一个字节'],
  ]) {
    let calls = 0
    assert.equal(subjectLabelsAt({ frame, width: W, height: H, box, bin, spawn: () => { calls++; return result } }), null, why)
    assert.equal(calls, 1, `${why}：调用一次后退回 null`)
  }
  for (const small of [
    { x0: 3, y0: 2, x1: 9, y1: 9 }, // 宽只有 7
    { x0: 3, y0: 2, x1: 10, y1: 8 }, // 高只有 7
    { x0: 10, y0: 2, x1: 30, y1: 12 }, // 夹到画面后宽只有 6
    { x0: 30, y0: 20, x1: 40, y1: 30 }, // 完全在画面外
  ]) assert.equal(subjectLabelsAt({ frame, width: W, height: H, box: small, bin, spawn: () => { throw new Error('框太小不该调用小工具') } }), null, '框太小（含夹回后太小）：直接返回 null')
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
