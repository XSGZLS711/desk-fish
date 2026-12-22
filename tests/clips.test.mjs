import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseScene, SCENE_SPRITE_DIRS, anchorHeight } from '../apps/widget/room/lib/scene.mjs'
import { ANIM_CANVAS, SPRITE_NAMES, animNames, animSpec } from '../apps/widget/lib/sprites.mjs'
import { parseSsim, parsePsnr, parseRate, pngSize, vp9Args, findFfmpeg, requireFfmpeg } from '../tools/clips/lib/media.mjs'
import {
  toGray, chromaKey, chromaKeyFrame, sampleBackground, alphaBox, touchedEdges, overBackground, mix, easeWeights, fitRect, searchRect, rectCost, alignTo, refineRect,
  cropPixels, unionBox, frameRanges, sideBySide, KEY_DEFAULTS,
} from '../tools/clips/lib/frames.mjs'
import { SCENE_PATH, WIDGET_DIR, loadScene, checkAnchor, stillLayers, stillArgs, herBox, pad16x9, clipName, registerTransition, unregisterTransition } from '../tools/clips/lib/room-still.mjs'
import { GREEN, CANVAS_IN_GREEN, canvasCrop, poseInCanvas, poseInGreen, correctCrop, pasteRgba, animDecodeFilter, greenArgs } from '../tools/clips/lib/anim-canvas.mjs'
import { sections, listItems, splitNotes, roomPrompt, animPrompt, PROMPTS_DIR } from '../tools/clips/lib/prompts.mjs'
import { cropFilter, expectedRect, judge as judgeRoom } from '../tools/clips/room.mjs'
import { parseHue, greenRatio, judge as judgeAnim } from '../tools/clips/anim.mjs'
import { parseSize, parseShift, driftFilter } from '../tools/clips/fake.mjs'
import { mediaFiles } from '../apps/widget/scripts/dist.mjs'

// 动画素材链（tools/clips/）：纯函数直接测；最后一段在有 ffmpeg（带 libvpx-vp9）时用假片子把两条链各跑一遍。
// 打包清单另用临时素材目录，核对灯灭版 .off / .to-off 文件进包、未完成片排除，并检查真实素材均有场景登记。

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const CLASSIC_SCENE_PATH = path.join(ROOT, 'apps/widget/test/fixtures/scene2-classic.json') // 旧的整套场景（合成图、sprite），工具链测试拿它测
const scene = () => loadScene(CLASSIC_SCENE_PATH)
const committed = () => loadScene()

// ───────── ffmpeg 输出解析、编码参数 ─────────

test('clips media: parse ffmpeg ssim/psnr/rate output, read PNG size, VP9 args carry colour tags and no audio', () => {
  assert.equal(parseSsim('[Parsed_ssim_4 @ 0x1] SSIM Y:0.98 (17.0) U:0.99 (20.0) V:0.99 (20.1) All:0.983456 (17.8)'), 0.983456)
  assert.equal(parseSsim('SSIM Y:1 (inf) U:1 V:1 All:inf (inf)'), 1)
  assert.equal(parseSsim('nothing here'), null)
  assert.equal(parsePsnr('[Parsed_psnr_5 @ 0x2] PSNR y:40.12 u:44.0 v:44.1 average:41.234 min:40.0 max:42.0'), 41.234)
  assert.equal(parsePsnr('PSNR y:inf u:inf v:inf average:inf min:inf max:inf'), Infinity)
  assert.equal(parseRate('30000/1001').toFixed(3), '29.970')
  assert.equal(parseRate('24/1'), 24)
  assert.equal(parseRate('0/0'), null)
  assert.deepEqual(pngSize(path.join(WIDGET_DIR, 'assets/sprites-v2/idle.png')), { width: 328, height: 406 })
  const room = vp9Args({ input: '-', width: 1536, height: 1024, fps: 24, out: 'x.webm' }).join(' ')
  assert.match(room, /libvpx-vp9/)
  assert.match(room, / -an /, '无音轨')
  assert.match(room, /setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709:range=tv/, '色彩标记，和 PNG 对得上')
  assert.doesNotMatch(room, /yuva420p|alpha_mode/)
  const anim = vp9Args({ input: '-', width: 480, height: 600, fps: 24, pixFmt: 'rgba', alpha: true, out: 'y.webm' }).join(' ')
  assert.match(anim, /-pix_fmt rgba .*format=yuva420p.*-pix_fmt yuva420p/, '透明通道')
  assert.match(anim, /-auto-alt-ref 0/)
  assert.match(anim, /alpha_mode=1/)
})

// ───────── 像素 ─────────

const px = (pixels) => Buffer.from(pixels.flat())

test('clips key: green goes transparent, blue hair and white apron stay, edges become soft and lose their green', () => {
  const out = chromaKey(px([[0, 255, 0], [40, 40, 110], [250, 250, 250], [128, 230, 128], [8, 30, 8], [60, 200, 200]]), 6, 1)
  const at = (i) => [...out.subarray(i * 4, i * 4 + 4)]
  assert.deepEqual(at(0), [0, 0, 0, 0], '纯绿：全透明、颜色清零')
  assert.deepEqual(at(1), [40, 40, 110, 255], '蓝头发不动')
  assert.deepEqual(at(2), [250, 250, 250, 255], '白围裙不动')
  const edge = at(3) // 一半白一半绿的边：半透明，减掉绿以后接近白
  assert.ok(edge[3] > 60 && edge[3] < 200, `边上半透明：${edge}`)
  assert.ok(edge[0] > 200 && edge[2] > 200 && edge[1] <= Math.max(edge[0], edge[2]), `还原成偏白、不发绿：${edge}`)
  assert.equal(at(4)[3], 255, '很暗的描边（明度不够）不算绿幕')
  assert.equal(at(4)[1], 8, '但会去绿边')
  assert.equal(at(5)[3], 255, '青色（色相 180）不算绿')
  // 换一个偏暗的绿幕：按采到的背景色算，照样全透明
  const dim = chromaKey(px([[10, 200, 20]]), 1, 1, { bg: [10, 200, 20] })
  assert.equal(dim[3], 0)
  assert.deepEqual(KEY_DEFAULTS.bg, [0, 255, 0])
  // --hue 收窄范围后这个绿就不抠了
  assert.equal(chromaKey(px([[0, 255, 0]]), 1, 1, { hueMin: 130, hueMax: 170 })[3], 255)
})

test('clips key: background sampling, alpha box with median x, edges touched, gray backdrop, green ratio', () => {
  const W = 20, H = 10
  const rgb = Buffer.alloc(W * H * 3)
  for (let i = 0; i < W * H; i++) rgb.set([0, 250, 0], i * 3)
  for (let y = 2; y < 9; y++) for (let x = 5; x < 9; x++) rgb.set([30, 30, 120], (y * W + x) * 3)
  rgb.set([30, 30, 120], (5 * W + 15) * 3) // 伸出去的一只手
  assert.deepEqual(sampleBackground(rgb, W, H, 2), [0, 250, 0])
  const rgba = chromaKey(rgb, W, H, { bg: [0, 250, 0] })
  const box = alphaBox(rgba, W, H)
  assert.deepEqual({ ...box, count: undefined }, { x1: 5, y1: 2, x2: 15, y2: 8, medianX: 7, count: undefined })
  assert.equal(box.count, 29)
  assert.deepEqual(touchedEdges(box, W, H, 1), [])
  assert.deepEqual(touchedEdges(box, W, H, 2), ['下边'])
  assert.deepEqual(touchedEdges({ x1: 0, y1: 0, x2: W - 1, y2: H - 1 }, W, H), ['上边', '左边', '右边', '下边'])
  assert.equal(alphaBox(Buffer.alloc(16), 2, 2), null)
  assert.equal(greenRatio(rgba, W, H, 2) > 0.95, true)
  // 模型中途把绿幕压暗（即梦：首帧 rgb(0, 251, 4)、中间 rgb(3, 180, 3)）：只按首帧的绿算会剩一层半透明暗底，逐帧采就干净
  const dimmed = Buffer.from(rgb)
  for (let i = 0; i < W * H; i++) if (dimmed[i * 3 + 1] === 250) dimmed.set([3, 180, 3], i * 3)
  const stale = chromaKey(dimmed, W, H, { bg: [0, 250, 0] })
  assert.ok(stale[3] > 20, `只用首帧的绿：背景没抠干净（alpha ${stale[3]}）`)
  const fresh = chromaKeyFrame(dimmed, W, H, { bg: [0, 250, 0] }, 2)
  assert.equal(fresh[3], 0, '逐帧采绿：背景全透明')
  assert.deepEqual(alphaBox(fresh, W, H), box, '她的轮廓和亮绿幕时一样')
  const hidden = Buffer.alloc(W * H * 3, 90) // 边上一圈没有绿：退回 options.bg
  assert.deepEqual([...chromaKeyFrame(hidden, W, H, { bg: [0, 250, 0] }, 2).subarray(0, 4)], [90, 90, 90, 255])
  const gray = overBackground(px([[255, 0, 0, 0], [255, 0, 0, 255], [0, 0, 255, 128]]), 3, 1)
  assert.deepEqual([...gray], [128, 128, 128, 255, 0, 0, 64, 64, 192])
  assert.deepEqual([...toGray(px([[255, 255, 255], [0, 0, 0], [255, 0, 0]]), 3, 1)], [255, 0, 76])
})

test('clips blend: ease weights make the first and last frames exactly the still; rgba mixes in premultiplied space', () => {
  assert.deepEqual(easeWeights(0, 100, 6), { head: 1, tail: 0 })
  assert.deepEqual(easeWeights(3, 100, 6), { head: 0.5, tail: 0 })
  assert.deepEqual(easeWeights(6, 100, 6), { head: 0, tail: 0 })
  assert.deepEqual(easeWeights(99, 100, 6), { head: 0, tail: 1 })
  assert.deepEqual(easeWeights(96, 100, 6), { head: 0, tail: 0.5 })
  assert.deepEqual(easeWeights(50, Infinity, 6), { head: 0, tail: 0 }, '还不知道总帧数时只做开头')
  assert.deepEqual(easeWeights(5, 100, 0), { head: 0, tail: 0 })
  assert.deepEqual([...mix(px([[0, 100, 200]]), px([[100, 100, 0]]), 0.25)], [25, 100, 150])
  // 透明的红 → 不透明的蓝：一半时颜色是纯蓝（透明像素的颜色不该掺进来）、alpha 一半
  assert.deepEqual([...mix(px([[255, 0, 0, 0]]), px([[0, 0, 255, 255]]), 0.5, 4)], [0, 0, 255, 128])
  assert.deepEqual([...mix(px([[0, 0, 0, 0]]), px([[0, 0, 0, 0]]), 0.5, 4)], [0, 0, 0, 0])
  const sbs = sideBySide(px([[1, 1, 1], [2, 2, 2]]), px([[9, 9, 9], [8, 8, 8]]), 1, 2)
  assert.deepEqual([...sbs], [1, 1, 1, 9, 9, 9, 2, 2, 2, 8, 8, 8])
  assert.deepEqual(cropPixels(px([[1], [2], [3], [4], [5], [6]]), 3, 2, { x1: 1, y1: 0, x2: 2, y2: 1 }, 1), { buf: Buffer.from([2, 3, 5, 6]), width: 2, height: 2 })
  assert.deepEqual(unionBox({ x1: 5, y1: 5, x2: 8, y2: 9 }, { x1: 2, y1: 6, x2: 7, y2: 12 }, 1), { x1: 1, y1: 4, x2: 9, y2: 13 })
  assert.equal(unionBox(null, null), null)
  assert.equal(frameRanges([7, 3, 4, 5, 12, 13, 20]), '3–5、7、12–13、20')
})

/** 有纹理的合成灰度图（棋盘 + 渐变），对齐测试用。 */
function texture(w, h, fn = (x, y) => ((Math.floor(x / 7) + Math.floor(y / 5)) % 2) * 120 + ((x * 3 + y * 2) % 90)) {
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = fn(x, y)
  return out
}

test('clips align: fitRect, and the search finds where the room is when the model shifted and scaled it', () => {
  assert.deepEqual(fitRect(1280, 720, 1.5), { x: 100, y: 0, w: 1080, h: 720 })
  assert.deepEqual(fitRect(960, 720, 1.5), { x: 0, y: 40, w: 960, h: 640 })
  // ref 是房间（96×64）；img 里房间放大 1.04 倍、挪到 (22, 9)
  const rw = 96, rh = 64
  const fn = (x, y) => 128 + 60 * Math.sin(x / 4.3) * Math.cos(y / 3.1) + 40 * Math.sin((x + 2 * y) / 9)
  const ref = new Uint8Array(rw * rh)
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) ref[y * rw + x] = fn(x + 0.5, y + 0.5)
  const iw = 160, ih = 100, s = 1.04, ox = 22, oy = 9
  const img = texture(iw, ih, (x, y) => fn((x + 0.5 - ox) / s, (y + 0.5 - oy) / s))
  const start = { x: 20, y: 10, w: 96, h: 64 }
  const found = alignTo(ref, rw, rh, img, iw, ih, start)
  assert.ok(Math.abs(found.x - ox) < 0.8 && Math.abs(found.y - oy) < 0.8, `位置 ${found.x}, ${found.y}`)
  assert.ok(Math.abs(found.w / rw - s) < 0.01, `缩放 ${found.w / rw}`)
  const fine = refineRect(ref, rw, rh, img, iw, ih, found, start)
  assert.ok(fine.cost <= found.cost + 1e-9)
  assert.ok(rectCost(ref, rw, rh, img, iw, ih, fine) < rectCost(ref, rw, rh, img, iw, ih, start))
  // searchRect 报告相对 base 的缩放和偏移
  const same = searchRect(ref, rw, rh, img, iw, ih, { x: ox, y: oy, w: rw * s, h: rh * s }, { scaleSpan: 0, shiftSpan: 0, shiftStep: 1, base: start })
  assert.equal(same.scale.toFixed(2), '1.04')
})

// ───────── 房间：静态画面、登记 ─────────

test('clips room: still layers follow the room page — composite replaces the furniture, a plain anchor draws her at anchorHeight', () => {
  const sc = scene()
  const bed = stillLayers(sc, 'bed')
  assert.equal(path.basename(bed.shell), 'shell.png')
  assert.deepEqual(bed.layers.map((l) => l.name), ['rug-empty', 'desk-empty', 'bed-sit'], '地毯垫底，再按底边 y 排；她在 bed-sit 合成图里')
  assert.deepEqual(bed.layers.map((l) => l.her), [false, false, true])
  assert.deepEqual(herBox(bed), { x1: 922, y1: 215, x2: 1535, y2: 823 })
  const desk = stillLayers(sc, 'desk')
  assert.deepEqual(desk.layers.map((l) => l.name), ['rug-empty', 'desk-sit', 'bed-empty'])
  const win = stillLayers(sc, 'window')
  const her = win.layers.find((l) => l.her)
  assert.equal(her.name, 'stand-back-up')
  assert.equal(her.h, Math.round(anchorHeight(sc, sc.anchors.window)))
  assert.equal(her.y + her.h, sc.anchors.window.y, '脚底踩在锚点上')
  assert.ok(Math.abs(her.x + her.w / 2 - sc.anchors.window.x) <= 0.5)
  assert.ok(her.scaled)
  assert.ok(SCENE_SPRITE_DIRS.some((d) => her.file.includes(d)))
  const front = stillLayers(sc, 'front')
  assert.equal(front.layers.at(-1).name, 'hug-knees', 'front 在床前面（底边 y 更大），最后画')
  for (const name of Object.keys(sc.anchors).filter((n) => !sc.anchors[n].spot)) assert.equal(stillLayers(sc, name).layers.filter((l) => l.her).length, 1, `${name} 只有一层是她`)
  assert.throws(() => stillLayers(sc, 'spot'), /没有锚点 "spot"/, 'spot 是自由走动的临时目的地，不能做静态画面')
  assert.throws(() => stillLayers(sc, 'attic'), /没有锚点 "attic"：有 bed/)
  assert.equal(checkAnchor(sc, '*', { wildcard: true }), '*')
  // ffmpeg 参数：缩放的那层先预乘透明度，叠图按 RGB 算；16:9 补黑边
  const args = stillArgs(win, 'out.png', { pad: pad16x9(1536, 1024) }).join(' ')
  assert.match(args, /premultiply=inplace=1,scale=\d+:\d+:flags=lanczos,unpremultiply=inplace=1/)
  assert.match(args, /overlay=\d+:\d+:format=rgb/)
  assert.match(args, /pad=1824:1026:144:1:color=black/)
  assert.doesNotMatch(stillArgs(bed, 'b.png').join(' '), /premultiply/, '原尺寸的组件不缩放')
})

test('clips room: 16:9 padding is exactly 16:9, clip names, crop filter scales first and pads when the crop sticks out', () => {
  const pad = pad16x9(1536, 1024)
  assert.deepEqual(pad, { width: 1824, height: 1026, x: 144, y: 1 })
  assert.equal(pad.width / pad.height, 16 / 9)
  assert.equal(clipName('bed', 'desk'), 'clips/bed-to-desk.webm')
  assert.equal(clipName('*', 'sleep'), 'clips/any-to-sleep.webm')
  // 1280×720 的 16:9 视频：房间在黑边中间
  const e = expectedRect(1280, 720, 1536, 1024)
  assert.ok(Math.abs(e.x - 144 * 1280 / 1824) < 1e-9 && Math.abs(e.w - 1536 * 1280 / 1824) < 1e-9)
  assert.deepEqual(expectedRect(1536, 1024, 1536, 1024), { x: 0, y: 0, w: 1536, h: 1024 })
  assert.deepEqual(expectedRect(1440, 1080, 1536, 1024), { x: 0, y: 60, w: 1440, h: 960 }, '4:3：上下有边')
  const info = { width: 1280, height: 720 }
  assert.equal(cropFilter(info, { x: 100, y: 0, w: 1080, h: 720 }, 1536, 1024, 24), 'scale=1820:1024:flags=lanczos,crop=1536:1024:142:0,fps=24,format=rgb24')
  const out = cropFilter(info, { x: 98, y: -11, w: 1100, h: 733.3 }, 1536, 1024)
  assert.match(out, /^scale=1787:100\d:flags=lanczos,pad=iw\+\d+:ih\+\d+:\d+:\d+:color=black,crop=1536:1024:\d+:\d+,format=rgb24$/)
  const msg = judgeRoom([{ label: '尾帧', anchor: 'desk', part: '她那一块', ssim: 0.6, psnr: 15 }, { label: '首帧', anchor: 'bed', part: '整个画面', ssim: 0.97, psnr: 34 }], { minSsim: 0.85, minPsnr: 20 })
  assert.deepEqual(msg, ['尾帧对不上 desk 的静态画面（她那一块）：SSIM 0.600（要 ≥ 0.85）、PSNR 15.0 dB（要 ≥ 20）'])
})

test('clips room: registering a transition only rewrites the transitions array, replaces the same pair and stays a valid scene', () => {
  const text = fs.readFileSync(CLASSIC_SCENE_PATH, 'utf8')
  const entry = { from: 'bed', to: 'desk', clip: 'clips/bed-to-desk.webm', ms: 6000, via: 'phone' }
  const once = registerTransition(text, entry)
  const head = text.slice(0, text.indexOf('"transitions"'))
  assert.ok(once.startsWith(head), '前面（包括手排的多边形）一个字不动')
  assert.ok(once.endsWith('\n}\n') || once.endsWith('}\n') || once.endsWith('}'))
  assert.deepEqual(parseScene(JSON.parse(once)).transitions, [{ ...entry, holdFrom: true }])
  const twice = registerTransition(once, { ...entry, ms: 4000 })
  assert.deepEqual(JSON.parse(twice).transitions, [{ ...entry, ms: 4000 }], '同一对只留一条')
  const two = registerTransition(twice, { from: 'desk', to: 'bed', clip: 'clips/desk-to-bed.webm', ms: 5000 })
  assert.equal(JSON.parse(two).transitions.length, 2)
  assert.match(two, /"transitions": \[\n {4}\{"from":"bed"/)
  assert.deepEqual(JSON.parse(unregisterTransition(two, 'bed', 'desk')).transitions.map((t) => t.from), ['desk'])
  assert.equal(unregisterTransition(text, 'bed', 'desk'), text, '没登记过：原样')
  assert.equal(unregisterTransition(unregisterTransition(two, 'bed', 'desk'), 'desk', 'bed').slice(head.length), text.slice(head.length), '删光以后回到 []')
  // 没有 transitions 字段：加在最后
  const bare = JSON.stringify({ ...JSON.parse(text), transitions: undefined }, null, 2)
  assert.deepEqual(JSON.parse(registerTransition(bare, entry)).transitions, [entry])
  // 字符串里的括号不干扰
  assert.deepEqual(JSON.parse(registerTransition('{ "comment": "a [b] {c}", "transitions": [ ] }', entry)).transitions, [entry])
})

// ───────── 挂件：画布几何 ─────────

test('clips anim: the canvas sits in the green frame where the prompt says (feet ~84%, head ~21%), and pose placement agrees in both', () => {
  assert.deepEqual(canvasCrop(), { x: 624, y: 78, w: 672, h: 840 })
  assert.deepEqual({ ...CANVAS_IN_GREEN }, { x: 624, y: 78, scale: 1.4 })
  for (const pose of SPRITE_NAMES) {
    const size = pngSize(path.join(WIDGET_DIR, 'assets/sprites-v2', `${pose}.png`))
    const c = poseInCanvas(size.width, size.height)
    const g = poseInGreen(size.width, size.height)
    assert.equal(c.y + c.h, ANIM_CANVAS.height, `${pose} 贴底`)
    assert.ok(Math.abs(c.x + c.w / 2 - 240) <= 0.5, `${pose} 居中`)
    assert.ok(Math.abs(g.x - (624 + c.x * 1.4)) <= 1.5 && Math.abs(g.w - c.w * 1.4) <= 1.5, `${pose} 两边位置一致`)
    assert.ok(g.y + g.h <= GREEN.height * 0.86, `${pose} 脚底不低于画面 86%`)
  }
  const idle = poseInGreen(328, 406)
  assert.ok((idle.y + idle.h * 6 / 406) / GREEN.height > 0.19 && (idle.y + idle.h * 6 / 406) / GREEN.height < 0.23, '头顶约 21%')
  const a = greenArgs('idle.png', { width: 328, height: 406 }, 'first.png').join(' ')
  assert.match(a, /color=c=0x00FF00:s=1920x1080/)
  assert.match(a, /premultiply=inplace=1/, '品红底的透明区域不渗到边上')
  const canvas = pasteRgba(Buffer.alloc(4 * 4 * 4), 4, 4, Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]), 2, 1, 3, 1)
  assert.deepEqual([...canvas.subarray((1 * 4 + 3) * 4, (1 * 4 + 3) * 4 + 4)], [1, 2, 3, 4])
  assert.equal(canvas.filter((v) => v).length, 4, '超出画布的那半张裁掉')
})

test('clips anim: correcting the crop from her outline, and the decode filter crops in video pixels with a single scale', () => {
  const crop = canvasCrop()
  const ref = { x1: 45, y1: 107, x2: 434, y2: 593, medianX: 240 }
  assert.deepEqual(correctCrop(crop, ref, ref), { crop: { x: 624, y: 78, w: 672, h: 840 }, scale: 1, dx: 0, dy: 0 })
  // 视频里她大了 10%、往右下偏：裁切框跟着放大、挪过去
  const big = { x1: 30, y1: 60, x2: 459, y2: 595, medianX: 250 }
  const fix = correctCrop(crop, big, ref)
  assert.ok(Math.abs(fix.scale - (536 / 487)) < 1e-9)
  assert.equal(fix.dx, 10)
  assert.ok(fix.crop.w > crop.w && fix.crop.x + fix.crop.w / 2 > crop.x + crop.w / 2)
  assert.equal(animDecodeFilter(crop, { width: 1280, height: 720 }, { fps: 24 }), 'crop=448:560:416:52,scale=480:600:flags=lanczos,fps=24,format=rgb24')
  assert.equal(animDecodeFilter(crop), 'crop=672:840:624:78,scale=480:600:flags=lanczos,format=rgb24')
  assert.match(animDecodeFilter(fix.crop, { width: 1280, height: 720 }), /^scale=\d+:\d+:flags=lanczos,(pad=[^,]+,)?crop=480:600:\d+:\d+,format=rgb24$/)
  assert.match(animDecodeFilter({ x: -40, y: -30, w: 672, h: 840 }), /pad=iw\+\d+:ih\+\d+:\d+:\d+:color=0x00FF00/, '伸出画面补绿')
  assert.deepEqual(parseHue('60-175'), { hueMin: 60, hueMax: 175 })
  assert.deepEqual(parseHue(undefined), {})
  assert.throws(() => parseHue('170-70'), /--hue 要写成 70-170/)
  assert.deepEqual(judgeAnim([{ label: '首帧', pose: 'idle', ssim: 0.5, psnr: 30 }], { minSsim: 0.85, minPsnr: 20 }), ['首帧对不上 idle.png：SSIM 0.500（要 ≥ 0.85）、PSNR 30.0 dB（要 ≥ 20）'])
  assert.deepEqual(parseSize('1920x1080'), { width: 1920, height: 1080 })
  assert.throws(() => parseSize('big'), /--size 要写成/)
  assert.deepEqual(parseShift('8,-4'), { dx: 8, dy: -4 })
  assert.match(driftFilter(1920, 1080, { zoom: 1.02, dx: 5, dy: -3, color: '0x00FF00' }, { width: 1280, height: 720 }), /^scale=1958:1102,pad=.*color=0x00FF00,crop=1920:1080:\d+:\d+,scale=1280:720$/)
})

// ───────── 提示词 ─────────

test('clips prompts: every widget animation and every scene anchor has a description; room pair sections name real anchors', () => {
  const room = sections(fs.readFileSync(path.join(PROMPTS_DIR, 'room.md'), 'utf8'))
  const widget = sections(fs.readFileSync(path.join(PROMPTS_DIR, 'widget.md'), 'utf8'))
  const sc = scene()
  assert.deepEqual([...listItems(room.get('锚点')).keys()].sort(), Object.keys(sc.anchors).filter((n) => !sc.anchors[n].spot).sort(), 'spot（自由走动的临时目的地）不用写')
  assert.deepEqual([...listItems(widget.get('姿势')).keys()].sort(), [...SPRITE_NAMES].sort())
  for (const name of animNames()) assert.ok(widget.has(name), `widget.md 缺「${name}」`)
  const pairs = [...room.keys()].filter((k) => k.includes('→'))
  assert.ok(pairs.includes('bed → desk') && pairs.includes('bed → phone'), '收到消息那段的两支')
  for (const pair of pairs) for (const a of pair.split(' → ')) checkAnchor(sc, a)
  for (const s of [room.get('通用规则'), widget.get('通用规则')]) assert.match(s, /首尾帧/)
  assert.match(widget.get('通用规则'), /#00FF00/)
  assert.match(room.get('bed → desk'), /手机屏幕亮起来[\s\S]*拿起手机[\s\S]*决定去电脑上回[\s\S]*放回充电座/)
})

test('clips prompts: assembled prompts carry the shared rules and both frame descriptions, notes stay out', () => {
  const p = roomPrompt('bed', 'desk')
  assert.equal(p.custom, true)
  assert.match(p.text, /^# 房间过渡片：bed → desk/)
  assert.match(p.text, /【机位锁死】/)
  assert.match(p.text, /首帧图：first\.png（她坐在床沿上/)
  assert.match(p.text, /尾帧图：last\.png（她坐在书桌前/)
  assert.doesNotMatch(p.text, /--via|备注|^>/m, '给人看的备注不进提示词')
  assert.ok(p.notes.some((n) => n.includes('--via phone')))
  const other = roomPrompt('rug', 'window')
  assert.equal(other.custom, false)
  assert.match(other.text, /她从 她盘腿坐在地毯上低头看书，/)
  assert.doesNotMatch(other.text, /\{[AB]\}/)
  const loop = animPrompt(animSpec('sleep'))
  for (const prompt of [p.text, loop.text]) {
    assert.match(prompt, /唯一的一对耳朵.*鳍耳.*位置和比例沿用原图/, '房间和挂件沿用各自原图的鳍耳位置')
    assert.doesNotMatch(prompt, /耳根在眉眼之间|眼睛上沿齐平/)
    assert.match(prompt, /不画人耳/, '脸侧不再生出第二对耳朵')
  }
  assert.match(loop.text, /首帧图 = 尾帧图：first\.png \/ last\.png（站着打盹/)
  assert.match(loop.text, /【绿幕】/)
  const seg = animPrompt(animSpec('sleep-in'))
  assert.match(seg.text, /首帧图：first\.png（标准站姿/)
  assert.match(seg.text, /尾帧图：last\.png（站着打盹/)
  assert.doesNotMatch(seg.text, /\{(start|end)\}/)
  assert.deepEqual(splitNotes('> 备注：给人看\n正文\n\n\n\n下一行'), { text: '正文\n\n下一行', notes: ['给人看'] })
  assert.throws(() => animPrompt({ name: 'nope', start: 'idle', end: 'idle' }), /没有「nope」这一段/)
})

test('clips dist: media files are the .webm in assets/anim and assets/room2/clips, unfinished .part.webm left out', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-dist-'))
  try {
    fs.mkdirSync(path.join(tmp, 'assets/anim'), { recursive: true })
    fs.mkdirSync(path.join(tmp, 'assets/room2/clips'), { recursive: true })
    for (const f of ['assets/anim/idle.webm', 'assets/anim/sleep.webm.part.webm', 'assets/anim/source.mp4', 'assets/anim/.gitkeep', 'assets/room2/clips/bed-to-desk.webm', 'assets/room2/clips/bed-to-desk.off.webm', 'assets/room2/clips/desk-lamp.to-off.webm', 'assets/room2/clips/desk-lamp.off.part.webm', 'assets/room2/clips/desk-lamp.to-off.part.webm']) fs.writeFileSync(path.join(tmp, f), '')
    assert.deepEqual(mediaFiles(tmp), ['assets/anim/idle.webm', 'assets/room2/clips/bed-to-desk.off.webm', 'assets/room2/clips/bed-to-desk.webm', 'assets/room2/clips/desk-lamp.to-off.webm'])
    assert.deepEqual(mediaFiles(path.join(tmp, 'nope')), [])
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  // 仓库里提交的片子（真片子才提交，假片子别提交）：挂件动画得是认得的名字，房间过渡片得登记在 scene2.json
  const known = new Set(animNames())
  // 首尾帧片子登记在 scene2.json（或者还在试的预览场景 scene2-kf.json，有的话），原地循环片登记在 loops
  const kfFile = path.join(ROOT, 'apps/widget/assets/room2/scene2-kf.json')
  const scenes = [committed(), ...(fs.existsSync(kfFile) ? [loadScene(kfFile)] : [])]
  // 包括被戳反应、小动作、按台灯，以及各条目登记的灯灭版和按灭版。
  const registered = new Set(scenes.flatMap((s) => [...(s.transitions ?? []), ...Object.values(s.loops ?? {}), ...Object.values(s.reactions ?? {}), ...Object.values(s.actions ?? {}).flat(), ...(s.lamp ? [s.lamp] : [])]).flatMap((t) => [t.clip, t.off, t.toOff]).filter(Boolean).map((f) => path.basename(f)))
  for (const f of mediaFiles()) {
    const m = f.match(/^assets\/anim\/([a-z-]+)\.webm$/)
    if (m) { assert.ok(known.has(m[1]), `${f}：不认得的动画名`); continue }
    assert.match(f, /^assets\/room2\/clips\/[a-z]+-(to-[a-z]+|loop|poke|[a-z]+)(\.(off|to-off))?\.webm$/, `${f}：不该在这`)
    assert.ok(registered.has(path.basename(f)), `${f}：没登记进 scene2.json 的 transitions / loops / reactions / actions / lamp`)
  }
})

// ───────── 命令行 ─────────

const node = (script, args, env = {}) => spawnSync(process.execPath, [path.join(ROOT, 'tools/clips', script), ...args], { encoding: 'utf8', env: { ...process.env, ...env } })

test('clips cli: usage and Chinese errors for bad input', () => {
  const usage = node('room.mjs', [])
  assert.equal(usage.status, 0)
  assert.match(usage.stdout, /node tools\/clips\/room\.mjs import <视频> <from> <to>/)
  assert.equal(node('room.mjs', ['frobnicate']).status, 1)
  assert.match(node('room.mjs', ['import']).stderr, /\[room\] import 要三个参数/)
  assert.match(node('room.mjs', ['import', 'x.mp4', '*', 'desk']).stderr, /import 只认具体的锚点/)
  assert.match(node('room.mjs', ['import', 'x.mp4', 'bed', 'desk', '--wat']).stderr, /不认识的选项 --wat/)
  assert.match(node('room.mjs', ['list']).stdout, /锚点：bed \/ sleep/)
  assert.match(node('anim.mjs', ['prep', 'dance']).stderr, /\[anim\] 不认识的动画名：dance/)
  assert.match(node('anim.mjs', ['import', 'x.mp4']).stderr, /import 要两个参数/)
  assert.match(node('anim.mjs', ['list']).stdout, /sleep-in\s+进场\s+idle → sleep/)
  assert.match(node('fake.mjs', ['anim', 'idle']).stderr, /用法/)
  assert.match(node('anim.mjs', ['import', 'nope.mp4', 'idle']).stderr, /\[anim\] (没有这个文件：nope\.mp4|找不到 ffmpeg)/)
  assert.throws(() => requireFfmpeg({ PATH: '/nonexistent' }, []), /找不到 ffmpeg：Mac 上 brew install ffmpeg/)
  assert.equal(findFfmpeg({ FFMPEG: '/nope/ffmpeg', PATH: '/nonexistent' }, []), null)
})

// ───────── 用 ffmpeg 把两条链跑一遍（假片子） ─────────

const tools = findFfmpeg()
const hasVp9 = tools && spawnSync(tools.ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout?.includes('libvpx-vp9')
const skip = process.env.DESK_FISH_SKIP_FFMPEG_TESTS ? 'DESK_FISH_SKIP_FFMPEG_TESTS' : !hasVp9 && '没有带 libvpx-vp9 的 ffmpeg'

test('clips e2e: fake room clip → import (aligned, checked, VP9, registered); a wrong last frame is refused and named', { skip, timeout: 240_000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-clips-e2e-'))
  try {
    const scenePath = path.join(tmp, 'scene2.json')
    fs.copyFileSync(CLASSIC_SCENE_PATH, scenePath)
    const mp4 = path.join(tmp, 'bed-desk.mp4')
    assert.equal(node('fake.mjs', ['room', 'bed', 'desk', mp4, '--seconds', '2', '--shift', '6,-4', '--zoom', '1.01', '--scene', scenePath]).status, 0)
    const out = path.join(tmp, 'clips', 'bed-to-desk.webm')
    const r = node('room.mjs', ['import', mp4, 'bed', 'desk', '--via', 'phone', '--fast', '--full', '--scene', scenePath, '--out', out, '--work', path.join(tmp, 'work')])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /已纠正/)
    assert.match(r.stdout, /有音轨（会去掉）/)
    assert.ok(fs.existsSync(out))
    const probe = JSON.parse(spawnSync(tools.ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', out], { encoding: 'utf8' }).stdout)
    assert.deepEqual(probe.streams.map((s) => [s.codec_type, s.codec_name, s.width, s.height, s.color_space]), [['video', 'vp9', 1536, 1024, 'bt709']])
    const registered = parseScene(JSON.parse(fs.readFileSync(scenePath, 'utf8'))).transitions
    assert.deepEqual(registered, [{ from: 'bed', to: 'desk', clip: 'clips/bed-to-desk.webm', ms: 2000, holdFrom: true, via: 'phone' }])
    // 尾帧换成窗边：报“尾帧对不上 desk”，留对比图，不登记
    const wrong = path.join(tmp, 'wrong.mp4')
    assert.equal(node('fake.mjs', ['room', 'bed', 'desk', wrong, '--seconds', '2', '--end', 'window', '--scene', scenePath]).status, 0)
    const bad = node('room.mjs', ['import', wrong, 'bed', 'desk', '--fast', '--scene', scenePath, '--out', path.join(tmp, 'clips', 'w.webm'), '--work', path.join(tmp, 'work-w')])
    assert.equal(bad.status, 1)
    assert.match(bad.stderr, /尾帧对不上 desk 的静态画面（她那一块）/)
    assert.doesNotMatch(bad.stderr, /首帧对不上/)
    assert.ok(fs.existsSync(path.join(tmp, 'work-w', 'check-last.png')))
    assert.ok(!fs.existsSync(path.join(tmp, 'clips', 'w.webm')))
    assert.equal(parseScene(JSON.parse(fs.readFileSync(scenePath, 'utf8'))).transitions.length, 1)
    // 坐下的片：desk.stand → desk，默认只留她动的那一块（rect），--reverse 倒放一份登记成起身，--speed 加快
    const sit = path.join(tmp, 'sit.mp4')
    assert.equal(node('fake.mjs', ['room', 'desk.stand', 'desk', sit, '--seconds', '2', '--scene', scenePath]).status, 0)
    const sitOut = path.join(tmp, 'clips', 'desk.stand-to-desk.webm')
    const rs = node('room.mjs', ['import', sit, 'desk.stand', 'desk', '--fast', '--reverse', '--speed', '1.25', '--scene', scenePath, '--out', sitOut, '--work', path.join(tmp, 'work-sit')])
    assert.equal(rs.status, 0, rs.stderr)
    assert.match(rs.stdout, /只留她动的那一块/)
    assert.match(rs.stdout, /加快 1\.25 倍/)
    const all = parseScene(JSON.parse(fs.readFileSync(scenePath, 'utf8'))).transitions
    const down = all.find((t) => t.from === 'desk.stand' && t.to === 'desk')
    const up = all.find((t) => t.from === 'desk' && t.to === 'desk.stand')
    assert.ok(down && up, '坐下和起身都登记了')
    assert.equal(up.clip, 'clips/desk-to-desk.stand.webm')
    assert.deepEqual(up.rect, down.rect)
    const [rx, ry, rw, rh] = down.rect
    assert.ok(rw < 1536 && rh < 1024 && rx >= 0 && ry >= 0 && rx % 2 === 0 && rw % 2 === 0, `局部：${down.rect}`)
    assert.ok(Math.abs(down.ms - 1600) <= 100, `2 秒加快 1.25 倍 ≈ 1.6 秒：${down.ms}`)
    for (const f of [sitOut, path.join(tmp, 'clips', 'desk-to-desk.stand.webm')]) {
      const st = JSON.parse(spawnSync(tools.ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', f], { encoding: 'utf8' }).stdout).streams[0]
      assert.deepEqual([st.width, st.height], [rw, rh], path.basename(f))
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

test('clips e2e: fake green-screen loop and segment → VP9-alpha WebM 480×600 that starts and ends on the pose sprites', { skip, timeout: 240_000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-anim-e2e-'))
  try {
    const prep = node('anim.mjs', ['prep', 'sleep-in', '--out', path.join(tmp, 'prep')])
    assert.equal(prep.status, 0, prep.stderr)
    for (const f of ['first.png', 'last.png', 'first-ref.png', 'last-ref.png', 'prompt.md']) assert.ok(fs.existsSync(path.join(tmp, 'prep', f)), f)
    assert.deepEqual(pngSize(path.join(tmp, 'prep', 'first.png')), { width: 1920, height: 1080 })
    for (const [name, extra] of [['idle', ['--shift', '8,-6', '--zoom', '1.04']], ['sleep-in', []]]) {
      const mp4 = path.join(tmp, `${name}.mp4`)
      assert.equal(node('fake.mjs', ['anim', name, mp4, '--seconds', '2', ...extra]).status, 0)
      const out = path.join(tmp, `${name}.webm`)
      const r = node('anim.mjs', ['import', mp4, name, '--fast', '--out', out, '--work', path.join(tmp, `work-${name}`)])
      assert.equal(r.status, 0, r.stderr)
      if (extra.length) assert.match(r.stdout, /已纠正/)
      const probe = JSON.parse(spawnSync(tools.ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', out], { encoding: 'utf8' }).stdout)
      assert.deepEqual(probe.streams.map((s) => [s.codec_type, s.codec_name, s.width, s.height]), [['video', 'vp9', 480, 600]])
      assert.equal(String(probe.streams[0].tags?.alpha_mode ?? probe.streams[0].tags?.ALPHA_MODE), '1')
    }
    // 不是绿幕：拒绝
    const room = path.join(tmp, 'room.mp4')
    assert.equal(node('fake.mjs', ['room', 'bed', 'desk', room, '--seconds', '2']).status, 0)
    const bad = node('anim.mjs', ['import', room, 'idle', '--fast', '--out', path.join(tmp, 'x.webm'), '--work', path.join(tmp, 'work-x')])
    assert.equal(bad.status, 1)
    assert.match(bad.stderr, /是绿幕：要纯绿/)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})
