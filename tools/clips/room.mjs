#!/usr/bin/env node
/**
 * 房间过渡片工具：AI 图生视频拍出来的整间房短片 → apps/widget/assets/room2/clips/<from>-to-<to>.webm，并登记进 scene2.json 的 transitions。
 * 只用 Node 标准库 + ffmpeg（Mac：brew install ffmpeg）。怎么用见 docs/clips.md。
 *
 *   node tools/clips/room.mjs list                         锚点、已登记的片子、写了专门提示词的组合
 *   node tools/clips/room.mjs prep <from> <to>             导出首帧/尾帧图（3:2 原图 + 16:9 补黑边）和提示词，到 tools/clips/work/<from>-to-<to>/
 *   node tools/clips/room.mjs still <锚点> <out.png>        只导出一个锚点的静态画面（--16x9 补黑边）
 *   node tools/clips/room.mjs import <视频> <from> <to>     裁切、缩放、对齐 → 核对首尾帧 → VP9 无音轨 → 登记
 *        [--via <锚点>] [--min-ssim 0.85] [--min-psnr 20] [--ease 0.25] [--fast] [--no-register] [--scene <scene2.json>] [--out <webm>] [--work <目录>]
 *        [--full] [--reverse] [--speed 1.25]
 *        默认只留她动的那一块（首尾帧里她的框的并集，四周放宽 REGION_MARGIN），登记成 rect，房间页把视频放在那一块；--full 留整间房。
 *        --reverse 再倒放一份登记成 to → from（坐下倒放就是起身，不用另外生成）；--speed 加快（模型出的片常常偏慢）。
 *        from / to 可以是 <锚点>.stand（她正面站在那个锚点的站位上）。
 *   node tools/clips/room.mjs remove <from> <to>           取消登记并删掉片子（--keep-file 只取消登记）
 *
 * 连续生成（只给首帧，推荐）：空房间 + 她，首帧是我们拼的静态画面，尾帧让模型自己做完，最后一帧当成她在那里的静态画面（poses），下一段从它接着生成。
 *   node tools/clips/room.mjs seq-prep <from> <to>          导出首帧、按动作范围裁好的上传图（挑模型支持的比例里最小的窗口）、提示词，到 tools/clips/work/seq-<from>-to-<to>/
 *   node tools/clips/room.mjs seq-import <视频> <from> <to>  对齐 → 核对首帧 → 只留动作那一块、边缘渐变进空房间 → 最后一帧存成 poses/<to>.png
 *        [--speed 1.2] [--ease 0.25] [--no-reverse] [--fast] [--no-register] [--scene <scene2.json>] [--work <目录>]   → VP9 + 倒放 → 登记 transitions 和 poses
 *
 * 首帧要和 from 的静态画面一致、尾帧要和 to 的一致（ffmpeg 的 ssim/psnr 核对，差太多就报错并留一张并排对比图）；
 * 过了之后头尾各 --ease 秒向静态画面渐变，保证接缝处和房间页的静态图严丝合缝。
 */
import fs from 'node:fs'
import path from 'node:path'
import { ANY, SCENE_DIR, parseScene } from '../../apps/widget/room/lib/scene.mjs'
import { requireFfmpeg, probe, run, readRaw, writePng, compareRaw, edgeFrames, streamFrames, vp9Args, mirrorFilter, mirrorFrames, pressPlan, motionStart, steadyFps } from './lib/media.mjs'
import { fitRect, alignTo, refineRect, mix, easeWeights, sideBySide, cropPixels, unionBox } from './lib/frames.mjs'
import { WIDGET_DIR, SCENE_PATH, loadScene, checkAnchor, stillLayers, stillArgs, herBox, pad16x9, clipName, registerTransition, unregisterTransition, registerPose, registerLoop, registerReaction, registerAction, registerLamp } from './lib/room-still.mjs'
import { fileURLToPath } from 'node:url'
import { roomPrompt, seqPrompt, PROMPTS_DIR } from './lib/prompts.mjs'
import { actionRegion, chooseWindow, featherMask, blendMask, FEATHER } from './lib/seq.mjs'
import { herMatte, refineMatte, subjectMatte, pickSubject, joinSubjects, medianPlate, medianPlateMasked, cleanPlate, fillPlate, coverage, halfGray3, morph, boxBlur, upsample, MATTE, MATTE_RING, cutout, withAlpha, mixRgba, steadyWeight } from './lib/matte.mjs'
import { subjectLabels, subjectLabelsAt } from './lib/subject.mjs'
import { maskedStats, herColorPlan, applyFix, describeFix } from './lib/her-color.mjs'
import { WORK_DIR, parse, number, rel, runMain, say as sayFor, fmt } from './lib/cli.mjs'

const say = sayFor('room')
export const DEFAULTS = Object.freeze({ minSsim: 0.85, minPsnr: 20, ease: 0.25, maxFps: 30 })
/** 首尾帧片子头尾向停留画面渐变的秒数（2026-11-09 从 0.25 加长：视频比停留画面糊一点，渐变短了能看出一跳）。 */
export const KF_EASE = 0.5
/** 第二遍主体分割把她那块裁出来时，四周多留这么多像素。 */
export const SUBJECT_PAD = 40
/** --moved 给了框时，拿片子一头这么多帧当「家具在原位」的背景。 */
export const HOME_FRAMES = 12
/** --matte loose 默认往外放这么多像素。 */
export const LOOSE_RADIUS = 28
/** 头尾渐变最少这么多帧（她一开头就动的片子也留一点过渡，不硬切）。 */
export const EASE_MIN = 3
/** --lamp relight：「被台灯照到多少」那张图模糊这么多像素（两遍）——她身上的明暗要缓缓地变，不带出背景的纹理。 */
export const RELIGHT_BLUR = 40
/** 房间页灯灭时给书桌姿势图用的色调（apps/widget/room/lib/interact.mjs 的 LAMP_TINT，3×3 行优先）；两边要一样。 */
export const LAMP_TINT = Object.freeze([0.5 * 0.6065, 0.5 * 0.3575, 0.5 * 0.036, 0.58 * 0.1065, 0.58 * 0.8575, 0.58 * 0.036, 0.82 * 0.1065, 0.82 * 0.3575, 0.82 * 0.536])
/** 按灯片：手按在灯上停多久、开始动之前留多久的起势、剪掉开头以后往姿势图混多久（秒）。 */
export const PRESS_HOLD = 0.5, PRESS_LEAD = 0.1, PRESS_EASE = 0.25
/** 局部片子：她的框四周再放宽这么多（动作会伸出首尾帧的框一点，比如坐下时裙摆、转身时头发）。 */
export const REGION_MARGIN = 72

/**
 * 局部片子留哪一块：两个框（x1,y1,x2,y2）的并集放宽 margin，夹在画面里，左上角和宽高都取偶数（VP9 的 4:2:0 要偶数）。
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function regionRect(boxA, boxB, width, height, margin = REGION_MARGIN) {
  const u = unionBox(boxA, boxB, margin)
  const x1 = Math.max(0, Math.floor(u.x1 / 2) * 2), y1 = Math.max(0, Math.floor(u.y1 / 2) * 2)
  const x2 = Math.min(width, Math.ceil((u.x2 + 1) / 2) * 2), y2 = Math.min(height, Math.ceil((u.y2 + 1) / 2) * 2)
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}
const rectBox = (r) => ({ x1: r.x, y1: r.y, x2: r.x + r.w - 1, y2: r.y + r.h - 1 })
/** 核对首尾帧时缩到一半再比（768×512）：比的是“是不是同一个画面”，不是清晰度。 */
const COMPARE_SCALE = 0.5
const ANALYSIS_WIDTH = 768
const REF = { width: 384, height: 256 }

const USAGE = `用法：
  node tools/clips/room.mjs list
  node tools/clips/room.mjs prep <from> <to>
  node tools/clips/room.mjs still <锚点> <out.png> [--16x9]
  node tools/clips/room.mjs import <视频> <from> <to> [--via <锚点>] [--min-ssim ${DEFAULTS.minSsim}] [--min-psnr ${DEFAULTS.minPsnr}] [--ease ${DEFAULTS.ease}] [--fast] [--no-register] [--full] [--reverse] [--speed 1.25]
  node tools/clips/room.mjs remove <from> <to> [--keep-file]
  node tools/clips/room.mjs seq-prep <from> <to>
  node tools/clips/room.mjs seq-import <视频> <from> <to> [--speed 1.2] [--ease ${DEFAULTS.ease}] [--no-reverse] [--fast] [--no-register]
  node tools/clips/room.mjs kf-import <视频> <from> <to> --keys <停留画面目录> --window x,y,w,h [--reverse] [--speed 1.2] [--ease ${KF_EASE}] [--fast] [--no-register]
      [--as reaction|lamp|action] [--peak <秒>] [--toggle <秒>] [--start <秒>] [--hold <秒>] [--name <片名>] [--region full|x,y,w,h] [--watermark off] [--subject off] [--moved keep|x,y,w,h] [--matte loose[:半径]] [--lamp off|relight] [--align-from <视频>] [--align x,y,w[,h]] [--min-coverage 0.95]   ← to 是关键帧名而不是锚点：被戳反应（reactions.<from>，peakMs 自动找「到位」那一帧，片子烘成 姿势 → 高点 → 倒回姿势）、按台灯（lamp，烘成 姿势 → 伸手按灯 → 停 --hold 秒 → 收手，开头不动的那段剪掉，--start 指定从原片第几秒开始；toggleMs = 手到位那一帧）、小动作（actions.<from>[]）
  node tools/clips/room.mjs kf-rebake <锚点> [--scene <场景文件>] [--fast]   ← 把已登记的反应片重烘成「姿势 → 高点 → 倒回姿势」（2026-11-10 之前导入的只到高点、靠房间页往回拨）`

/** 渲染一个锚点的静态画面到 PNG，返回 rgb24。 */
function renderStill(tools, scene, anchor, file, pad = null) {
  run(tools.ffmpeg, stillArgs(stillLayers(scene, anchor), file, { pad }))
  return readRaw(tools, file)
}

/**
 * 裁切框（视频像素，可以伸出画面）→ 解码用的 -vf：先把整帧放大到“房间正好 width 宽”，再按整数像素裁出 width×height，
 * 这样取整误差只有输出的半个像素（先裁再放大会把视频的半个像素放大成一个多像素，SSIM 掉一截）。伸出画面的部分补黑边。
 */
export function cropFilter(info, crop, width, height, fps = null) {
  const sw = Math.round(info.width * width / crop.w), sh = Math.round(info.height * height / crop.h)
  const x = Math.round(crop.x * sw / info.width), y = Math.round(crop.y * sh / info.height)
  const over = Math.max(0, -x, -y, x + width - sw, y + height - sh)
  const pad = over > 0 ? Math.ceil(over / 2) * 2 + 2 : 0
  return [
    `scale=${sw}:${sh}:flags=lanczos`,
    pad ? `pad=iw+${pad * 2}:ih+${pad * 2}:${pad}:${pad}:color=black` : null,
    `crop=${width}:${height}:${x + pad}:${y + pad}`,
    fps ? `fps=${fps}` : null,
    'format=rgb24',
  ].filter(Boolean).join(',')
}

/**
 * cropFilter 裁出来的 width×height 画面里，哪一块真的是视频（其余是补的黑边）：{ x1, y1, x2, y2 }（含），往里收 inset 像素（lanczos 边上会振铃）。
 * 即梦出的画面有时比我们的窗口略小（床沿 → 地毯那段四边各差十来像素）。
 */
export function validRect(info, crop, width, height, inset = 3) {
  const sw = Math.round(info.width * width / crop.w), sh = Math.round(info.height * height / crop.h)
  const x = Math.round(crop.x * sw / info.width), y = Math.round(crop.y * sh / info.height)
  const x1 = Math.max(0, -x), y1 = Math.max(0, -y), x2 = Math.min(width, sw - x) - 1, y2 = Math.min(height, sh - y) - 1
  return { x1: x1 > 0 ? x1 + inset : 0, y1: y1 > 0 ? y1 + inset : 0, x2: x2 < width - 1 ? x2 - inset : width - 1, y2: y2 < height - 1 ? y2 - inset : height - 1 }
}

/**
 * 视频里房间预期在哪：16:9 的视频按 first-16x9.png 的黑边位置算（pad16x9），别的比例按 3:2 居中放进去（contain）。
 */
export function expectedRect(vw, vh, width, height) {
  if (Math.abs(vw / vh / (16 / 9) - 1) < 0.01) {
    const pad = pad16x9(width, height)
    const sx = vw / pad.width, sy = vh / pad.height
    return { x: pad.x * sx, y: pad.y * sy, w: width * sx, h: height * sy }
  }
  return fitRect(vw, vh, width / height)
}

/** 首尾帧核对的结果 → 不合格的那几条中文说明（空数组 = 都过了）。 */
export function judge(checks, { minSsim, minPsnr }) {
  return checks.filter((c) => c.ssim < minSsim || c.psnr < minPsnr).map((c) => `${c.label}对不上 ${c.anchor} 的静态画面（${c.part}）：SSIM ${fmt(c.ssim)}（要 ≥ ${minSsim}）、PSNR ${fmt(c.psnr, 1)} dB（要 ≥ ${minPsnr}）`)
}

/** 一帧和静态画面比两次：整个画面（机位、家具有没有变）和她那一块（姿势对不对）。 */
function compareStill(tools, label, anchor, frame, still, box, W, H) {
  const a = cropPixels(frame, W, H, box), b = cropPixels(still, W, H, box)
  return [
    { label, anchor, part: '整个画面', ...compareRaw(tools, frame, still, W, H, { scale: COMPARE_SCALE }) },
    { label, anchor, part: '她那一块', ...compareRaw(tools, a.buf, b.buf, a.width, a.height, { scale: COMPARE_SCALE }) },
  ]
}

async function cmdImport(args) {
  const { values, positionals } = parse(args, {
    via: { type: 'string' }, 'min-ssim': { type: 'string' }, 'min-psnr': { type: 'string' }, ease: { type: 'string' },
    fast: { type: 'boolean' }, 'no-register': { type: 'boolean' }, scene: { type: 'string' }, out: { type: 'string' }, work: { type: 'string' },
    full: { type: 'boolean' }, reverse: { type: 'boolean' }, speed: { type: 'string' },
  })
  const [video, from, to] = positionals
  if (!video || !from || !to) throw new Error(`import 要三个参数：视频、from、to\n${USAGE}`)
  if (from === ANY || to === ANY) throw new Error('import 只认具体的锚点：* 的片子首帧对不上每一个锚点，要用就自己在 scene2.json 里登记')
  if (from === to) throw new Error('from 和 to 不能相同')
  const limits = {
    minSsim: number(values['min-ssim'], '--min-ssim', { min: 0, max: 1, fallback: DEFAULTS.minSsim }),
    minPsnr: number(values['min-psnr'], '--min-psnr', { min: 0, max: 100, fallback: DEFAULTS.minPsnr }),
  }
  const ease = number(values.ease, '--ease', { min: 0, max: 2, fallback: DEFAULTS.ease })
  const speed = number(values.speed, '--speed', { min: 0.25, max: 4, fallback: 1 })
  const tools = requireFfmpeg()
  const scenePath = path.resolve(values.scene ?? SCENE_PATH)
  const scene = loadScene(scenePath)
  checkAnchor(scene, from)
  checkAnchor(scene, to)
  if (values.via) checkAnchor(scene, values.via)
  const clip = clipName(from, to)
  const out = path.resolve(values.out ?? path.join(WIDGET_DIR, SCENE_DIR, clip))
  const work = path.resolve(values.work ?? path.join(WORK_DIR, `${from}-to-${to}`))
  fs.mkdirSync(work, { recursive: true })

  const info = probe(tools, video)
  const fps = Math.min(steadyFps(info.fps), DEFAULTS.maxFps)
  say(`视频 ${info.width}×${info.height}、${fmt(info.fps, 2)} fps、${fmt(info.duration ?? NaN, 2)} 秒${info.hasAudio ? '，有音轨（会去掉）' : ''}`)
  const W = scene.width, H = scene.height, frameBytes = W * H * 3
  const stillA = renderStill(tools, scene, from, path.join(work, 'first.png'))
  const stillB = renderStill(tools, scene, to, path.join(work, 'last.png'))
  const boxA = herBox(stillLayers(scene, from)), boxB = herBox(stillLayers(scene, to))

  // 对齐：视频首帧里房间在哪（模型可能出 16:9 带黑边、轻微缩放或平移）
  const aw = ANALYSIS_WIDTH, ah = Math.round(aw * info.height / info.width)
  const gray = readRaw(tools, video, { vf: `scale=${aw}:${ah}:flags=area,format=gray`, pixFmt: 'gray' })
  const ref = readRaw(tools, path.join(work, 'first.png'), { vf: `scale=${REF.width}:${REF.height}:flags=area,format=gray`, pixFmt: 'gray' })
  const start = expectedRect(aw, ah, W, H)
  const best = alignTo(ref, REF.width, REF.height, gray, aw, ah, start)
  const k = info.width / aw
  // 再在原分辨率上抠到亚像素：差一两个像素 SSIM 就掉一截
  const rough = { x: best.x * k, y: best.y * k, w: best.w * k, h: best.h * k }
  const fw = Math.round(rough.w), fh = Math.round(rough.h)
  const full = readRaw(tools, video, { vf: 'format=gray', pixFmt: 'gray' })
  const refFull = readRaw(tools, path.join(work, 'first.png'), { vf: `scale=${fw}:${fh}:flags=area,format=gray`, pixFmt: 'gray' })
  const crop = refineRect(refFull, fw, fh, full, info.width, info.height, rough, expectedRect(info.width, info.height, W, H))
  const moved = Math.hypot(crop.dx, crop.dy)
  say(`对齐：房间在视频的 (${fmt(crop.x, 1)}, ${fmt(crop.y, 1)}) 起、宽 ${fmt(crop.w, 1)}` + (moved < 0.5 && Math.abs(crop.scale - 1) < 0.002 ? '，和预期位置一致' : `，比预期偏了 ${fmt(moved, 1)} 像素、缩放 ${fmt(crop.scale)} 倍，已纠正`))
  const vf = (speed !== 1 ? `setpts=PTS/${speed},` : '') + cropFilter(info, crop, W, H, fps)
  if (speed !== 1) say(`加快 ${speed} 倍`)

  // 核对首尾帧（编码之前，差太多就别浪费时间）
  const edges = edgeFrames(tools, video, { frameBytes, vf })
  const checks = [
    ...compareStill(tools, '首帧', from, edges.first, stillA, boxA, W, H),
    ...compareStill(tools, '尾帧', to, edges.last, stillB, boxB, W, H),
  ]
  for (const c of checks) say(`${c.label} vs ${c.anchor}（${c.part}）：SSIM ${fmt(c.ssim)}、PSNR ${fmt(c.psnr, 1)} dB`)
  const problems = judge(checks, limits)
  if (problems.length) {
    const files = []
    for (const [label, frame, still, file] of [['首帧', edges.first, stillA, 'check-first.png'], ['尾帧', edges.last, stillB, 'check-last.png']]) {
      if (!problems.some((p) => p.startsWith(label))) continue
      writePng(tools, path.join(work, file), sideBySide(still, frame, W, H), W * 2, H)
      files.push(rel(path.join(work, file)))
    }
    throw new Error(`${problems.join('；')}。\n左边静态画面、右边视频的对比图：${files.join('、')}\n（首帧不对：生成时首帧图没传对或模型改了画面；尾帧不对：用支持“尾帧”的模式重新生成。确实只差一点可以放宽 --min-ssim / --min-psnr）`)
  }

  // 局部片子：只留她动的那一块（房间页按 rect 摆视频，别处还是静态图，台灯熄了压暗书桌也不受影响）
  const region = values.full ? { x: 0, y: 0, w: W, h: H } : regionRect(boxA, boxB, W, H)
  const RW = region.w, RH = region.h
  const cut = (f) => (values.full ? f : cropPixels(f, W, H, rectBox(region)).buf)
  if (!values.full) say(`只留她动的那一块：(${region.x}, ${region.y}) 起 ${RW}×${RH}`)

  // 编码：头尾 ease 秒向静态画面渐变；VP9、无音轨、带色彩标记
  const easeFrames = Math.round(ease * fps)
  const tmp = `${out}.part.webm`
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const held = []
  const blend = (f, i, total) => {
    const w = easeWeights(i, total ?? Infinity, easeFrames)
    let frame = f
    if (w.head > 0) frame = mix(frame, stillA, w.head)
    if (w.tail > 0) frame = mix(frame, stillB, w.tail)
    return cut(frame)
  }
  say(`编码 VP9（${values.fast ? '快速' : '正常'}画质）…`)
  const total = await streamFrames(tools, {
    decodeArgs: ['-i', video, '-an', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    frameBytes,
    encodeArgs: vp9Args({ input: '-', width: RW, height: RH, fps, crf: 30, fast: values.fast, out: tmp }),
    transform: (frame, i) => { held.push({ frame, i }); return held.length > easeFrames ? (({ frame: f, i: j }) => blend(f, j))(held.shift()) : null },
    finish: (count) => held.splice(0).map(({ frame, i }) => blend(frame, i, count)),
  })
  const done = edgeFrames(tools, tmp, { frameBytes: RW * RH * 3 })
  const finalFirst = compareRaw(tools, done.first, cut(stillA), RW, RH, { scale: COMPARE_SCALE }), finalLast = compareRaw(tools, done.last, cut(stillB), RW, RH, { scale: COMPARE_SCALE })
  const encoded = probe(tools, tmp)
  if (encoded.hasAudio || encoded.codec !== 'vp9' || encoded.width !== RW || encoded.height !== RH) throw new Error(`编出来的不对：${encoded.codec} ${encoded.width}×${encoded.height}${encoded.hasAudio ? ' 有音轨' : ''}`)
  if (Object.values(encoded.color).includes('unknown')) throw new Error(`编出来的没有色彩标记：${JSON.stringify(encoded.color)}`)
  fs.renameSync(tmp, out)
  const ms = Math.round(total / fps * 1000)
  say(`成品 ${rel(out)}：${total} 帧、${(ms / 1000).toFixed(2)} 秒、${(fs.statSync(out).size / 1e6).toFixed(1)} MB；首帧 SSIM ${fmt(finalFirst.ssim)}、尾帧 SSIM ${fmt(finalLast.ssim)}`)

  // 倒放一份：to → from（坐下倒放就是起身）
  let back = null
  if (values.reverse) {
    const backClip = clipName(to, from)
    const backOut = path.resolve(path.dirname(out), path.basename(backClip))
    const backTmp = `${backOut}.part.webm`
    await streamFrames(tools, {
      decodeArgs: ['-i', out, '-an', '-vf', 'reverse,format=rgb24', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      frameBytes: RW * RH * 3,
      encodeArgs: vp9Args({ input: '-', width: RW, height: RH, fps, crf: 30, fast: values.fast, out: backTmp }),
      transform: (frame) => frame,
      finish: () => [],
    })
    fs.renameSync(backTmp, backOut)
    back = { from: to, to: from, clip: backClip, ms }
    say(`倒放 ${rel(backOut)}：${(fs.statSync(backOut).size / 1e6).toFixed(1)} MB`)
  }

  if (values['no-register']) { say('没登记（--no-register）'); return 0 }
  const rect = values.full ? {} : { rect: [region.x, region.y, RW, RH] }
  const entry = { from, to, clip, ms, ...rect, ...(values.via ? { via: values.via } : {}) }
  let text = registerTransition(fs.readFileSync(scenePath, 'utf8'), entry)
  if (back) text = registerTransition(text, { ...back, ...rect })
  parseScene(JSON.parse(text)) // 登记完还得是合法的场景文件
  fs.writeFileSync(scenePath, text)
  say(`登记进 ${rel(scenePath)}：${JSON.stringify(entry)}`)
  say(`试播：cd apps/widget && npx electron . --room-demo --remote-debugging-port=9222，房间页控制台 roomDemo.life(null); roomDemo.state('idle'); roomDemo.clip('${from}', '${to}')`)
  return 0
}

function cmdPrep(args) {
  const { values, positionals } = parse(args, { out: { type: 'string' } })
  const [from, to] = positionals
  if (!from || !to) throw new Error(`prep 要两个参数：from、to\n${USAGE}`)
  if (from === to) throw new Error('from 和 to 不能相同')
  const tools = requireFfmpeg()
  const scene = loadScene()
  checkAnchor(scene, from)
  checkAnchor(scene, to)
  const dir = path.resolve(values.out ?? path.join(WORK_DIR, `${from}-to-${to}`))
  fs.mkdirSync(dir, { recursive: true })
  const pad = pad16x9(scene.width, scene.height)
  renderStill(tools, scene, from, path.join(dir, 'first.png'))
  renderStill(tools, scene, to, path.join(dir, 'last.png'))
  renderStill(tools, scene, from, path.join(dir, 'first-16x9.png'), pad)
  renderStill(tools, scene, to, path.join(dir, 'last-16x9.png'), pad)
  const prompt = roomPrompt(from, to)
  fs.writeFileSync(path.join(dir, 'prompt.md'), prompt.text)
  say(`导出到 ${rel(dir)}/：first.png、last.png（${scene.width}×${scene.height}）、first-16x9.png、last-16x9.png（${pad.width}×${pad.height}，左右黑边）、prompt.md${prompt.custom ? '' : '（没有这一对的专门提示词，用的是「其它组合」，最好去 tools/clips/prompts/room.md 写一段）'}`)
  for (const note of prompt.notes) say(`备注：${note}`)
  say(`生成好以后：node tools/clips/room.mjs import <视频.mp4> ${from} ${to}`)
  return 0
}

function cmdStill(args) {
  const { values, positionals } = parse(args, { '16x9': { type: 'boolean' } })
  const [anchor, out] = positionals
  if (!anchor || !out) throw new Error(`still 要两个参数：锚点、输出 PNG\n${USAGE}`)
  const tools = requireFfmpeg()
  const scene = loadScene()
  renderStill(tools, scene, checkAnchor(scene, anchor), path.resolve(out), values['16x9'] ? pad16x9(scene.width, scene.height) : null)
  say(`${anchor} 的静态画面 → ${rel(path.resolve(out))}`)
  return 0
}

function cmdRemove(args) {
  const { values, positionals } = parse(args, { 'keep-file': { type: 'boolean' }, scene: { type: 'string' } })
  const [from, to] = positionals
  if (!from || !to) throw new Error(`remove 要两个参数：from、to\n${USAGE}`)
  const scenePath = path.resolve(values.scene ?? SCENE_PATH)
  const text = fs.readFileSync(scenePath, 'utf8')
  const entry = (JSON.parse(text).transitions ?? []).find((t) => t.from === from && t.to === to)
  if (!entry) throw new Error(`scene2.json 里没登记 ${from} → ${to}`)
  fs.writeFileSync(scenePath, unregisterTransition(text, from, to))
  const file = path.join(path.dirname(scenePath), entry.clip)
  if (!values['keep-file'] && fs.existsSync(file)) fs.rmSync(file)
  say(`取消登记 ${from} → ${to}${values['keep-file'] ? '' : `，删掉了 ${rel(file)}`}`)
  return 0
}

function cmdList() {
  const scene = loadScene()
  say(`锚点：${Object.keys(scene.anchors).filter((n) => !scene.anchors[n].spot).join(' / ')}`)
  if (scene.transitions.length === 0) say('还没登记过渡片')
  for (const t of scene.transitions) {
    const file = path.join(WIDGET_DIR, SCENE_DIR, t.clip)
    say(`已登记 ${t.from} → ${t.to}：${t.clip}，${t.ms} ms${t.via ? `，经过 ${t.via}` : ''}${fs.existsSync(file) ? '' : '（文件不在！）'}`)
  }
  const md = fs.readFileSync(path.join(PROMPTS_DIR, 'room.md'), 'utf8')
  const pairs = [...md.matchAll(/^##\s+(\w+)\s*(?:→|->)\s*(\w+)\s*$/gm)].map((m) => `${m[1]} → ${m[2]}`)
  say(`写了专门提示词的组合：${pairs.join('、')}（其它组合用通用模板）`)
  return 0
}

// ───────────────────────── 连续生成（只给首帧） ─────────────────────────

const seqDir = (from, to) => path.join(WORK_DIR, `seq-${from}-to-${to}`)
const winBox = (w) => ({ x1: w.x, y1: w.y, x2: w.x + w.w - 1, y2: w.y + w.h - 1 })

function cmdSeqPrep(args) {
  const { values, positionals } = parse(args, { out: { type: 'string' }, scene: { type: 'string' } })
  const [from, to] = positionals
  if (!from || !to) throw new Error(`seq-prep 要两个参数：from、to\n${USAGE}`)
  if (from === to) throw new Error('from 和 to 不能相同')
  if (to.endsWith('.stand')) throw new Error('seq-prep 的 to 要是锚点（生成的是坐下 / 摆姿势；起身由 seq-import 倒放）')
  const tools = requireFfmpeg()
  const scene = loadScene(path.resolve(values.scene ?? SCENE_PATH))
  checkAnchor(scene, from)
  checkAnchor(scene, to)
  const W = scene.width, H = scene.height
  const dir = path.resolve(values.out ?? seqDir(from, to))
  fs.mkdirSync(dir, { recursive: true })
  renderStill(tools, scene, from, path.join(dir, 'first.png'))
  const region = actionRegion(herBox(stillLayers(scene, from)), herBox(stillLayers(scene, to)), W, H)
  const win = chooseWindow(region, W, H)
  const [ow, oh] = win.aspect.out
  run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, 'first.png'), '-vf', `crop=${win.w}:${win.h}:${win.x}:${win.y}`, path.join(dir, 'first-crop.png')])
  run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, 'first.png'), '-vf', `crop=${win.w}:${win.h}:${win.x}:${win.y},scale=${ow}:${oh}:flags=lanczos`, path.join(dir, 'first-upload.png')])
  const info = { from, to, region, window: { x: win.x, y: win.y, w: win.w, h: win.h }, aspect: win.aspect.name, upload: [ow, oh] }
  fs.writeFileSync(path.join(dir, 'seq.json'), `${JSON.stringify(info, null, 2)}\n`)
  const prompt = seqPrompt(from, to, win.aspect.name)
  fs.writeFileSync(path.join(dir, 'prompt.md'), prompt.text)
  say(`导出到 ${rel(dir)}/：first.png（整间房）、first-upload.png（上传给模型：房间 (${win.x}, ${win.y}) 起 ${win.w}×${win.h} 这块，放大到 ${ow}×${oh}，比例 ${win.aspect.name}）、prompt.md、seq.json`)
  say(`动作范围：(${region.x}, ${region.y}) 起 ${region.w}×${region.h}；生成时选 ${win.aspect.name}、只传首帧`)
  for (const note of prompt.notes) say(`备注：${note}`)
  say(`生成好以后：node tools/clips/room.mjs seq-import <视频.mp4> ${from} ${to}`)
  return 0
}

async function cmdSeqImport(args) {
  const { values, positionals } = parse(args, {
    'min-ssim': { type: 'string' }, 'min-psnr': { type: 'string' }, ease: { type: 'string' }, speed: { type: 'string' },
    fast: { type: 'boolean' }, 'no-register': { type: 'boolean' }, 'no-reverse': { type: 'boolean' }, scene: { type: 'string' }, work: { type: 'string' },
  })
  const [video, from, to] = positionals
  if (!video || !from || !to) throw new Error(`seq-import 要三个参数：视频、from、to\n${USAGE}`)
  const limits = {
    minSsim: number(values['min-ssim'], '--min-ssim', { min: 0, max: 1, fallback: DEFAULTS.minSsim }),
    minPsnr: number(values['min-psnr'], '--min-psnr', { min: 0, max: 100, fallback: DEFAULTS.minPsnr }),
  }
  const ease = number(values.ease, '--ease', { min: 0, max: 2, fallback: DEFAULTS.ease })
  const speed = number(values.speed, '--speed', { min: 0.25, max: 4, fallback: 1 })
  const tools = requireFfmpeg()
  const scenePath = path.resolve(values.scene ?? SCENE_PATH)
  const scene = loadScene(scenePath)
  checkAnchor(scene, from)
  checkAnchor(scene, to)
  const work = path.resolve(values.work ?? seqDir(from, to))
  let seq
  try { seq = JSON.parse(fs.readFileSync(path.join(work, 'seq.json'), 'utf8')) } catch { throw new Error(`没找到 ${rel(path.join(work, 'seq.json'))}：先跑 seq-prep ${from} ${to}`) }
  if (seq.from !== from || seq.to !== to) throw new Error(`seq.json 是 ${seq.from} → ${seq.to} 的，不是 ${from} → ${to}`)
  const W = scene.width, H = scene.height
  const win = seq.window, region = seq.region
  const info = probe(tools, video)
  const fps = Math.min(steadyFps(info.fps), DEFAULTS.maxFps)
  say(`视频 ${info.width}×${info.height}、${fmt(info.fps, 2)} fps、${fmt(info.duration ?? NaN, 2)} 秒${info.hasAudio ? '，有音轨（会去掉）' : ''}`)
  const stillA = renderStill(tools, scene, from, path.join(work, 'first.png'))
  const stillWin = cropPixels(stillA, W, H, winBox(win)).buf

  // 对齐：视频里这块房间在哪（模型可能轻微缩放、平移）
  const aw = ANALYSIS_WIDTH, ah = Math.round(aw * info.height / info.width)
  const rw = REF.width, rh = Math.round(rw * win.h / win.w)
  const gray = readRaw(tools, video, { vf: `scale=${aw}:${ah}:flags=area,format=gray`, pixFmt: 'gray' })
  const ref = readRaw(tools, path.join(work, 'first.png'), { vf: `crop=${win.w}:${win.h}:${win.x}:${win.y},scale=${rw}:${rh}:flags=area,format=gray`, pixFmt: 'gray' })
  const best = alignTo(ref, rw, rh, gray, aw, ah, fitRect(aw, ah, win.w / win.h))
  const k = info.width / aw
  const rough = { x: best.x * k, y: best.y * k, w: best.w * k, h: best.h * k }
  const fw = Math.round(rough.w), fh = Math.round(rough.h)
  const full = readRaw(tools, video, { vf: 'format=gray', pixFmt: 'gray' })
  const refFull = readRaw(tools, path.join(work, 'first.png'), { vf: `crop=${win.w}:${win.h}:${win.x}:${win.y},scale=${fw}:${fh}:flags=area,format=gray`, pixFmt: 'gray' })
  const crop = refineRect(refFull, fw, fh, full, info.width, info.height, rough, fitRect(info.width, info.height, win.w / win.h))
  say(`对齐：画面在视频的 (${fmt(crop.x, 1)}, ${fmt(crop.y, 1)}) 起、宽 ${fmt(crop.w, 1)}`)
  const vf = (speed !== 1 ? `setpts=PTS/${speed},` : '') + cropFilter(info, crop, win.w, win.h, fps)
  if (speed !== 1) say(`加快 ${speed} 倍`)

  // 核对首帧（尾帧是模型自己做的，不核对）
  const edges = edgeFrames(tools, video, { frameBytes: win.w * win.h * 3, vf })
  const hb = herBox(stillLayers(scene, from))
  const boxWin = { x1: Math.max(0, hb.x1 - win.x), y1: Math.max(0, hb.y1 - win.y), x2: Math.min(win.w - 1, hb.x2 - win.x), y2: Math.min(win.h - 1, hb.y2 - win.y) }
  const checks = compareStill(tools, '首帧', from, edges.first, stillWin, boxWin, win.w, win.h)
  for (const c of checks) say(`${c.label} vs ${c.anchor}（${c.part}）：SSIM ${fmt(c.ssim)}、PSNR ${fmt(c.psnr, 1)} dB`)
  const problems = judge(checks, limits)
  if (problems.length) {
    writePng(tools, path.join(work, 'check-first.png'), sideBySide(stillWin, edges.first, win.w, win.h), win.w * 2, win.h)
    throw new Error(`${problems.join('；')}。\n左边静态画面、右边视频的对比图：${rel(path.join(work, 'check-first.png'))}（首帧图没传对，或者模型改了画面）`)
  }

  // 每一帧：只留动作那一块，边缘一圈渐变进空房间底图；开头 ease 秒向首帧静态画面渐变
  const RW = region.w, RH = region.h
  const inWin = { x1: region.x - win.x, y1: region.y - win.y, x2: region.x - win.x + RW - 1, y2: region.y - win.y + RH - 1 }
  const shell = readRaw(tools, path.join(WIDGET_DIR, SCENE_DIR, scene.shell), { vf: `scale=${W}:${H}` })
  const regionBox = { x1: region.x, y1: region.y, x2: region.x + RW - 1, y2: region.y + RH - 1 }
  const shellRegion = cropPixels(shell, W, H, regionBox).buf
  const firstRegion = cropPixels(stillA, W, H, regionBox).buf
  const open = { left: region.x <= 0, top: region.y <= 0, right: region.x + RW >= W, bottom: region.y + RH >= H }
  const mask = featherMask(RW, RH, FEATHER, open)
  const easeFrames = Math.round(ease * fps)
  let lastFrame = null
  const shape = (winFrame, i) => {
    let f = blendMask(cropPixels(winFrame, win.w, win.h, inWin).buf, shellRegion, mask)
    const w = easeWeights(i, Infinity, easeFrames)
    if (w.head > 0) f = mix(f, firstRegion, w.head)
    lastFrame = f
    return f
  }
  const clip = clipName(from, to)
  const out = path.join(WIDGET_DIR, SCENE_DIR, clip)
  const tmp = `${out}.part.webm`
  fs.mkdirSync(path.dirname(out), { recursive: true })
  say(`只留动作那一块：(${region.x}, ${region.y}) 起 ${RW}×${RH}，边缘 ${FEATHER} 像素渐变进空房间；编码 VP9…`)
  const total = await streamFrames(tools, {
    decodeArgs: ['-i', video, '-an', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    frameBytes: win.w * win.h * 3,
    encodeArgs: vp9Args({ input: '-', width: RW, height: RH, fps, crf: 24, fast: values.fast, out: tmp }),
    transform: (frame, i) => shape(frame, i),
    finish: () => [],
  })
  fs.renameSync(tmp, out)
  const ms = Math.round(total / fps * 1000)
  // 最后一帧就是她在 to 的静态画面
  const poseImage = `poses/${to}`
  const poseFile = path.join(WIDGET_DIR, SCENE_DIR, `${poseImage}.png`)
  writePng(tools, poseFile, lastFrame, RW, RH)
  writePng(tools, path.join(WIDGET_DIR, SCENE_DIR, `${poseImage}-empty.png`), Buffer.alloc(RW * RH * 4), RW, RH, 'rgba')
  say(`成品 ${rel(out)}：${total} 帧、${(ms / 1000).toFixed(2)} 秒、${(fs.statSync(out).size / 1e6).toFixed(1)} MB；最后一帧存成 ${rel(poseFile)}`)

  let back = null
  if (!values['no-reverse']) {
    const backClip = clipName(to, from)
    const backOut = path.join(WIDGET_DIR, SCENE_DIR, backClip)
    const backTmp = `${backOut}.part.webm`
    await streamFrames(tools, {
      decodeArgs: ['-i', out, '-an', '-vf', 'reverse,format=rgb24', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      frameBytes: RW * RH * 3,
      encodeArgs: vp9Args({ input: '-', width: RW, height: RH, fps, crf: 24, fast: values.fast, out: backTmp }),
      transform: (frame) => frame,
      finish: () => [],
    })
    fs.renameSync(backTmp, backOut)
    back = { from: to, to: from, clip: backClip, ms }
    say(`倒放 ${rel(backOut)}`)
  }
  if (values['no-register']) { say('没登记（--no-register）'); return 0 }
  const rect = [region.x, region.y, RW, RH]
  let text = registerTransition(fs.readFileSync(scenePath, 'utf8'), { from, to, clip, ms, rect })
  if (back) text = registerTransition(text, { ...back, rect })
  text = registerPose(text, to, { image: poseImage, rect })
  parseScene(JSON.parse(text))
  fs.writeFileSync(scenePath, text)
  say(`登记进 ${rel(scenePath)}：${from} → ${to}${back ? ` 和 ${to} → ${from}` : ''}，${to} 的静态画面换成 ${poseImage}.png`)
  return 0
}

/** 一串升序的帧号写成「0–7、120、130–133」。 */
export function frameRanges(list) {
  const out = []
  for (let i = 0; i < list.length; i++) {
    let j = i
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++
    out.push(j > i ? `${list[i]}–${list[j]}` : String(list[i]))
    i = j
  }
  return out.join('、')
}

/** kf-import：首帧、尾帧里她的轮廓至少要留下这么多（抠像权重的平均值）。 */
export const MIN_COVERAGE = 0.97
/**
 * 精修（refineMatte）之后至少要留下这么多。比 MIN_COVERAGE 低：停留画面的轮廓是实心的，呆毛绕出来的圈、腿缝、
 * 轮廓带上的一条床单边在里面都算「她」，精修把它们收掉是对的（床沿 → 地毯首帧 96.8%）；掉到 93% 那次是把脸挖了。
 */
export const MIN_COVERAGE_FINE = 0.95
/** 停留画面和空房间的底图差这么多才算「她」（查精修后留全用）。 */
export const STILL_DIFFERS = 12
/** 首尾帧片子默认登记进 scene2.json（2026-11-08 起房间就是这套片子；--scene 可以换一份预览场景，房间页 ?scene=… 看）。 */
export const KF_SCENE_PATH = SCENE_PATH

/** 即梦在输出画面左上角压的「AI生成」字样占多大（相对视频宽高），kf-import 在这块里不用视频、用底图。 */
export const WATERMARK = Object.freeze({ w: 0.16, h: 0.12, feather: 16 })

/** 灰度轮廓（白 = 她）里大于 threshold 的像素的框；全空返回 null。 */
export function maskBox(mask, width, height, threshold = 8) {
  let x1 = width, y1 = height, x2 = -1, y2 = -1
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      if (mask[row + x] > threshold) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y }
    }
  }
  return x2 < 0 ? null : { x1, y1, x2, y2 }
}

/** 框放宽 margin、夹在 bounds（{x,y,w,h}）里，左上角和宽高取偶数（往里收），返回 { x, y, w, h }。 */
export function evenRectWithin(box, bounds, margin = 0) {
  const bx2 = bounds.x + bounds.w, by2 = bounds.y + bounds.h
  const x1 = Math.ceil(Math.max(bounds.x, box.x1 - margin) / 2) * 2, y1 = Math.ceil(Math.max(bounds.y, box.y1 - margin) / 2) * 2
  const x2 = Math.min(bx2, box.x2 + 1 + margin), y2 = Math.min(by2, box.y2 + 1 + margin)
  return { x: x1, y: y1, w: Math.floor((x2 - x1) / 2) * 2, h: Math.floor((y2 - y1) / 2) * 2 }
}

/**
 * 把权重表里落在水印框（舞台坐标 {x1,y1,x2,y2}）里的像素压成 0，框外 feather 像素内线性回到原权重。region 是权重表在舞台上的位置。
 * @returns {number} 压掉的像素数
 */
export function maskOutBox(mask, region, box, feather = WATERMARK.feather) {
  let touched = 0
  for (let y = 0; y < region.h; y++) {
    const sy = region.y + y
    const dy = sy < box.y1 ? box.y1 - sy : sy > box.y2 ? sy - box.y2 : 0
    if (dy >= feather) continue
    for (let x = 0; x < region.w; x++) {
      const sx = region.x + x
      const dx = sx < box.x1 ? box.x1 - sx : sx > box.x2 ? sx - box.x2 : 0
      const d = Math.max(dx, dy)
      if (d >= feather) continue
      const i = y * region.w + x
      mask[i] *= d / feather
      touched++
    }
  }
  return touched
}

/**
 * 视频里的房间常常整体偏暗 / 偏色：用几对（视频帧, 停留画面, 她的轮廓）里轮廓外的背景像素，按通道把视频的均值、标准差对齐到停留画面
 * （a = σ停留 / σ视频，b = μ停留 − a·μ视频；不用最小二乘：视频偏糊、差半个像素时最小二乘的斜率会偏小，把她的对比度也压扁），
 * 返回三张 256 项的查找表。背景太少就返回 null。
 */
export function colorLuts(pairs, threshold = 8) {
  const s = [0, 1, 2].map(() => ({ n: 0, x: 0, y: 0, xx: 0, yy: 0 }))
  for (const { video, still, mask } of pairs) {
    for (let i = 0, p = 0; i < mask.length; i++, p += 3) {
      if (mask[i] > threshold) continue
      for (let c = 0; c < 3; c++) { const x = video[p + c], y = still[p + c], t = s[c]; t.n++; t.x += x; t.y += y; t.xx += x * x; t.yy += y * y }
    }
  }
  if (s[0].n < 1000) return null
  return s.map((t) => {
    const mx = t.x / t.n, my = t.y / t.n
    const sx = Math.sqrt(Math.max(0, t.xx / t.n - mx * mx)), sy = Math.sqrt(Math.max(0, t.yy / t.n - my * my))
    const a = sx > 1 ? Math.min(1.25, Math.max(0.8, sy / sx)) : 1
    const b = my - a * mx
    const lut = new Uint8Array(256)
    for (let v = 0; v < 256; v++) lut[v] = Math.max(0, Math.min(255, Math.round(a * v + b)))
    return { a, b, lut }
  })
}
const applyLuts = (buf, luts) => { for (let p = 0; p < buf.length; p += 3) { buf[p] = luts[0].lut[buf[p]]; buf[p + 1] = luts[1].lut[buf[p + 1]]; buf[p + 2] = luts[2].lut[buf[p + 2]] } return buf }

/**
 * 反应片 / 按灯片「到位」的那一帧：dists 是每帧和最后一帧的距离。噪声地板 = 最后 tail 那段的中位数，门槛 = 地板 + frac × (最大 − 地板)，
 * 最后一个超过门槛的帧的下一帧就是到位（之后只剩编码噪声）。返回帧号（0 起）。
 */
export function settleIndex(dists, { tail = 0.2, frac = 0.15 } = {}) {
  const n = dists.length
  if (n < 2) return 0
  const tailPart = Array.from(dists.slice(Math.floor(n * (1 - tail)))).sort((a, b) => a - b)
  const plateau = tailPart[tailPart.length >> 1]
  let max = -Infinity
  for (const d of dists) if (d > max) max = d
  const thr = plateau + frac * (max - plateau)
  let last = -1
  for (let i = 0; i < n; i++) if (dists[i] > thr) last = i
  return Math.min(n - 1, last + 1)
}

/**
 * 首尾帧片子：首帧、尾帧都是我们做好的整间房停留画面（底图 + 她，tools/clips/work/keyframes 那套），上传的是按动作范围裁的一块（--window）。
 * 对齐 → 核对首帧、尾帧 → 只留动作那一块（左上角水印那块换回底图）、边缘渐变进底图、头尾向停留画面渐变 → VP9
 * → 两头的停留画面裁成 poses/<锚点>.png → 登记 transitions + poses；from 和 to 相同就是原地循环，登记进 loops。
 */
async function cmdKfImport(args) {
  const { values, positionals } = parse(args, {
    keys: { type: 'string' }, window: { type: 'string' }, 'min-ssim': { type: 'string' }, 'min-psnr': { type: 'string' }, ease: { type: 'string' }, speed: { type: 'string' },
    fast: { type: 'boolean' }, 'no-register': { type: 'boolean' }, scene: { type: 'string' }, work: { type: 'string' }, reverse: { type: 'boolean' },
    as: { type: 'string' }, peak: { type: 'string' }, toggle: { type: 'string' }, name: { type: 'string' }, start: { type: 'string' }, hold: { type: 'string' }, region: { type: 'string' }, watermark: { type: 'string' }, subject: { type: 'string' }, moved: { type: 'string' }, matte: { type: 'string' }, lamp: { type: 'string' }, 'align-from': { type: 'string' }, align: { type: 'string' }, 'min-coverage': { type: 'string' },
  })
  const [video, from, to] = positionals
  if (!video || !from || !to || !values.keys || !values.window) throw new Error(`kf-import 要视频、from、to、--keys <停留画面目录>、--window x,y,w,h\n${USAGE}`)
  const mode = values.as ?? 'transition'
  if (!['transition', 'reaction', 'lamp', 'action'].includes(mode)) throw new Error(`--as 只能是 reaction / lamp / action：${values.as}`)
  const special = mode !== 'transition' // to 是关键帧名（stage/<to>.png），不是锚点；片子登记进 reactions / lamp / actions，不写 poses/<to>
  if (special && values.reverse) throw new Error('--as 的片子不用 --reverse（反应片导入时就把倒回姿势那半烘进片子里）')
  const peakOpt = values.peak == null ? null : number(values.peak, '--peak', { min: 0, max: 60 })
  const toggleOpt = values.toggle == null ? null : number(values.toggle, '--toggle', { min: 0, max: 60 })
  const startOpt = values.start == null ? null : number(values.start, '--start', { min: 0, max: 60 })
  const holdSec = number(values.hold, '--hold', { min: 0, max: 5, fallback: PRESS_HOLD })
  const limits = {
    minSsim: number(values['min-ssim'], '--min-ssim', { min: 0, max: 1, fallback: DEFAULTS.minSsim }),
    minPsnr: number(values['min-psnr'], '--min-psnr', { min: 0, max: 100, fallback: DEFAULTS.minPsnr }),
  }
  const ease = number(values.ease, '--ease', { min: 0, max: 2, fallback: KF_EASE })
  const speed = number(values.speed, '--speed', { min: 0.25, max: 4, fallback: 1 })
  const tools = requireFfmpeg()
  // 默认登记进 scene2.json；--scene 指定的预览场景还没有时，从 scene2.json 复制一份
  const scenePath = path.resolve(values.scene ?? KF_SCENE_PATH)
  if (!fs.existsSync(scenePath)) { fs.copyFileSync(SCENE_PATH, scenePath); say(`没有 ${rel(scenePath)}，从 scene2.json 复制了一份`) }
  const scene = loadScene(scenePath)
  checkAnchor(scene, from)
  if (!special) checkAnchor(scene, to)
  const loop = !special && from === to
  const W = scene.width, H = scene.height
  const wv = values.window.split(',').map(Number)
  if (wv.length !== 4 || wv.some((v) => !Number.isInteger(v)) || wv[0] < 0 || wv[1] < 0 || wv[2] <= 0 || wv[3] <= 0 || wv[0] + wv[2] > W || wv[1] + wv[3] > H) {
    throw new Error(`--window 要是舞台里的 x,y,w,h（整数）：${values.window}`)
  }
  const win = { x: wv[0], y: wv[1], w: wv[2], h: wv[3] }
  const keys = path.resolve(values.keys)
  const keyFile = (a) => {
    const f = path.join(keys, `${a}.png`), m = path.join(keys, `${a}-mask.png`)
    if (!fs.existsSync(f) || !fs.existsSync(m)) throw new Error(`${rel(keys)} 里缺 ${a}.png 或 ${a}-mask.png`)
    return { file: f, rgb: readRaw(tools, f, { vf: `scale=${W}:${H}` }), mask: readRaw(tools, m, { vf: `scale=${W}:${H},format=gray`, pixFmt: 'gray' }) }
  }
  const A = keyFile(from), B = loop ? A : keyFile(to)
  const boxA = maskBox(A.mask, W, H), boxB = maskBox(B.mask, W, H)
  if (!boxA || !boxB) throw new Error('停留画面的轮廓是空的')
  const work = path.resolve(values.work ?? path.join(WORK_DIR, `kf-${from}-to-${to}`))
  fs.mkdirSync(work, { recursive: true })
  const info = probe(tools, video)
  const fps = Math.min(steadyFps(info.fps), DEFAULTS.maxFps)
  say(`视频 ${info.width}×${info.height}、${fmt(info.fps, 2)} fps、${fmt(info.duration ?? NaN, 2)} 秒${info.hasAudio ? '，有音轨（会去掉）' : ''}；窗口 (${win.x}, ${win.y}) ${win.w}×${win.h}`)

  // 对齐：视频里这块房间在哪（模型可能轻微缩放、平移）
  // --align-from <另一段视频>：取景按那一段来量。「照着参考视频重拍」出来的片子取景和参考视频一样，
  // 但光线不同（灯灭版），拿它自己和停留画面对不准；参考视频（灯亮版）对得准，两段的取景是同一个
  const alignVideo = values['align-from'] ? path.resolve(values['align-from']) : video
  if (alignVideo !== video) {
    if (!fs.existsSync(alignVideo)) throw new Error(`--align-from：没有这个文件 ${values['align-from']}`)
    const ai = probe(tools, alignVideo)
    if (ai.width !== info.width || ai.height !== info.height) throw new Error(`--align-from：两段视频大小不一样（${ai.width}×${ai.height} 和 ${info.width}×${info.height}）`)
  }
  const aw = ANALYSIS_WIDTH, ah = Math.round(aw * info.height / info.width)
  const rw = REF.width, rh = Math.round(rw * win.h / win.w)
  const gray = readRaw(tools, alignVideo, { vf: `scale=${aw}:${ah}:flags=area,format=gray`, pixFmt: 'gray' })
  const ref = readRaw(tools, A.file, { vf: `scale=${W}:${H},crop=${win.w}:${win.h}:${win.x}:${win.y},scale=${rw}:${rh}:flags=area,format=gray`, pixFmt: 'gray' })
  const best = alignTo(ref, rw, rh, gray, aw, ah, fitRect(aw, ah, win.w / win.h))
  const k = info.width / aw
  const rough = { x: best.x * k, y: best.y * k, w: best.w * k, h: best.h * k }
  const fw = Math.round(rough.w), fh = Math.round(rough.h)
  const full = readRaw(tools, alignVideo, { vf: 'format=gray', pixFmt: 'gray' })
  const refFull = readRaw(tools, A.file, { vf: `scale=${W}:${H},crop=${win.w}:${win.h}:${win.x}:${win.y},scale=${fw}:${fh}:flags=area,format=gray`, pixFmt: 'gray' })
  let crop = refineRect(refFull, fw, fh, full, info.width, info.height, rough, fitRect(info.width, info.height, win.w / win.h))
  // --align x,y,w[,h]：自己给取景（窗口在视频里从哪起、多宽、多高，视频像素）。自动对齐认不准时用——
  // 「照着参考视频重拍」的片子开头几帧偏暗偏糊，自动对齐差了 1%（边上十来个像素）；而且模型是整幅重画的，
  // 房间竖着比横着扁了约 1.9%（2026-11-12 的 bed → desk 灯灭版：只给宽的话背景对不齐，窗户、床、地毯都被当成她留在片子里，
  // 播的时候整个房间像被压扁了一点）。给了 h 就横竖各用各的比例；不给 h 按窗口的宽高比算。
  if (values.align != null) {
    const a = String(values.align).split(',').map(Number)
    if ((a.length !== 3 && a.length !== 4) || a.some((v) => !Number.isFinite(v)) || !(a[2] > 0) || (a.length === 4 && !(a[3] > 0))) throw new Error(`--align 要 x,y,w 或 x,y,w,h（视频像素）：${values.align}`)
    say(`对齐：自动量出来是 (${fmt(crop.x, 1)}, ${fmt(crop.y, 1)}) 起、宽 ${fmt(crop.w, 1)}、高 ${fmt(crop.h, 1)}，按 --align 改用下面这个`)
    crop = { ...crop, x: a[0], y: a[1], w: a[2], h: a.length === 4 ? a[3] : a[2] * win.h / win.w }
  }
  say(`对齐：画面在视频的 (${fmt(crop.x, 1)}, ${fmt(crop.y, 1)}) 起、宽 ${fmt(crop.w, 1)}、高 ${fmt(crop.h, 1)}`)
  const vf = (speed !== 1 ? `setpts=PTS/${speed},` : '') + cropFilter(info, crop, win.w, win.h, fps)
  if (speed !== 1) say(`加快 ${speed} 倍`)
  const valid = validRect(info, crop, win.w, win.h)
  const short = { left: valid.x1, top: valid.y1, right: win.w - 1 - valid.x2, bottom: win.h - 1 - valid.y2 }
  if (Object.values(short).some((v) => v > 0)) say(`视频比窗口略小：左 ${short.left}、上 ${short.top}、右 ${short.right}、下 ${short.bottom} 像素是补的边，那里不算她、用底图`)

  // 核对首帧、尾帧（两头都是我们给的停留画面）
  const edges = edgeFrames(tools, video, { frameBytes: win.w * win.h * 3, vf })
  const wb = winBox(win)
  const inWinBox = (b) => ({ x1: Math.max(0, b.x1 - win.x), y1: Math.max(0, b.y1 - win.y), x2: Math.min(win.w - 1, b.x2 - win.x), y2: Math.min(win.h - 1, b.y2 - win.y) })
  const stillA = cropPixels(A.rgb, W, H, wb).buf, stillB = cropPixels(B.rgb, W, H, wb).buf
  const checks = [
    ...compareStill(tools, '首帧', from, edges.first, stillA, inWinBox(boxA), win.w, win.h),
    ...compareStill(tools, '尾帧', to, edges.last, stillB, inWinBox(boxB), win.w, win.h),
  ]
  for (const c of checks) say(`${c.label} vs ${c.anchor}（${c.part}）：SSIM ${fmt(c.ssim)}、PSNR ${fmt(c.psnr, 1)} dB`)
  const problems = judge(checks, limits)
  if (problems.length) {
    writePng(tools, path.join(work, 'check-first.png'), sideBySide(stillA, edges.first, win.w, win.h), win.w * 2, win.h)
    writePng(tools, path.join(work, 'check-last.png'), sideBySide(stillB, edges.last, win.w, win.h), win.w * 2, win.h)
    throw new Error(`${problems.join('；')}。\n左边停留画面、右边视频的对比图：${rel(path.join(work, 'check-first.png'))}、${rel(path.join(work, 'check-last.png'))}`)
  }

  // 调色：视频里的房间对齐到停留画面的颜色（她和水印那块不算）
  const wmWin = { x1: 0, y1: 0, x2: Math.ceil(win.w * WATERMARK.w) + WATERMARK.feather, y2: Math.ceil(win.h * WATERMARK.h) + WATERMARK.feather }
  const fitMask = (m) => {
    const out = Buffer.from(cropPixels(m, W, H, wb, 1).buf)
    for (let y = 0; y <= wmWin.y2 && y < win.h; y++) out.fill(255, y * win.w, y * win.w + Math.min(win.w, wmWin.x2 + 1))
    return out
  }
  const luts = colorLuts([
    { video: edges.first, still: stillA, mask: fitMask(A.mask) },
    { video: edges.last, still: stillB, mask: fitMask(B.mask) },
  ])
  if (luts) say(`调色：${luts.map((l, c) => `${'RGB'[c]} ×${fmt(l.a, 2)}${l.b >= 0 ? '+' : ''}${fmt(l.b, 1)}`).join('、')}`)

  // 只留动作那一块：两头她的框并起来放宽 REGION_MARGIN，夹在窗口里；左上角水印那块用底图。
  // 她中途会走到这块外面去的（床沿 ⇄ 地毯要去左后角的书架拿 / 还书），用 --region full（整个窗口）或 --region x,y,w,h（舞台坐标）放大，不然走出去的那几秒画面里没有她
  let regionSource = unionBox(boxA, boxB), regionMargin = REGION_MARGIN
  if (values.region != null) {
    const rv = values.region === 'full' ? [win.x, win.y, win.w, win.h] : values.region.split(',').map(Number)
    if (rv.length !== 4 || rv.some((v) => !Number.isInteger(v)) || rv[2] <= 0 || rv[3] <= 0 || rv[0] < win.x || rv[1] < win.y || rv[0] + rv[2] > win.x + win.w || rv[1] + rv[3] > win.y + win.h) {
      throw new Error(`--region 要是 full 或窗口里的 x,y,w,h（舞台坐标，整数）：${values.region}`)
    }
    regionSource = { x1: rv[0], y1: rv[1], x2: rv[0] + rv[2] - 1, y2: rv[1] + rv[3] - 1 }
    regionMargin = 0
  }
  const region = evenRectWithin(regionSource, win, regionMargin)
  const RW = region.w, RH = region.h
  const inWin = { x1: region.x - win.x, y1: region.y - win.y, x2: region.x - win.x + RW - 1, y2: region.y - win.y + RH - 1 }
  // --lamp off：这段片子是关着台灯拍的（首尾帧、--keys 里的停留画面都是灯灭的样子）。底图换成「灯灭的房间」
  // （shell 上盖 ambient.lamp.off 那一片），成品另存成 <名字>.off.webm，不动灯亮的那份和姿势图
  // --lamp relight：不另拍，把这段（亮着灯的）片子直接算成灯灭的样子——动作和灯亮版一帧不差。
  //   背景：片子画面 + （灯灭的房间 − 亮灯的房间），和灯灭的房间对得上；
  //   她：离台灯越近压得越多（台灯照得到的地方才变），压到头就是房间页灯灭时给书桌姿势图用的那个色调（LAMP_TINT），
  //   所以片子结尾和灯灭时的停留画面接得上。成品也存成 <名字>.off.webm
  if (values.lamp != null && values.lamp !== 'off' && values.lamp !== 'relight') throw new Error(`--lamp 只支持 off 或 relight：${values.lamp}`)
  const lampDark = values.lamp === 'off', relight = values.lamp === 'relight'
  const lampOff = lampDark || relight
  let shell = null, shellOff = null
  if (lampOff) {
    const o = scene.ambient?.lamp?.off
    if (!o?.image || !o.rect) throw new Error('--lamp：scene 里没有 ambient.lamp.off（灯灭时盖在底图上的那一片）')
    shellOff = run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', path.join(WIDGET_DIR, SCENE_DIR, scene.shell), '-i', path.join(WIDGET_DIR, SCENE_DIR, `${o.image}.png`),
      '-filter_complex', `[0]scale=${W}:${H}[b];[1]scale=${o.rect[2]}:${o.rect[3]}[o];[b][o]overlay=${o.rect[0]}:${o.rect[1]}:format=auto`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout
    if (shellOff.length !== W * H * 3) throw new Error(`--lamp：灯灭的底图合不出来（${shellOff.length} 字节）`)
    say(lampDark ? '--lamp off：底图用灯灭的房间，成品存成 .off.webm' : '--lamp relight：把亮灯的片子算成灯灭的样子，成品存成 .off.webm')
  }
  shell = lampDark ? shellOff : readRaw(tools, path.join(WIDGET_DIR, SCENE_DIR, scene.shell), { vf: `scale=${W}:${H}` })
  // --matte loose[:半径]：不精抠——她和她身边一圈（默认 28 像素）都用片子的画面，软边融进房间。没有精确的轮廓，也就没有一帧进一帧出的边；
  // 她的影子也是片子里的。代价：那一圈比房间略糊，灯灭时得用灯灭版的片子（不然是一圈亮背景）
  let loose = 0
  if (values.matte != null) {
    const m = /^loose(?::(\d+))?$/.exec(values.matte)
    if (!m) throw new Error(`--matte 只支持 loose 或 loose:<半径>：${values.matte}`)
    loose = m[1] ? Number(m[1]) : LOOSE_RADIUS
    if (loose < 4 || loose > 120) throw new Error(`--matte loose 的半径要在 4 到 120 之间：${loose}`)
    say(`--matte loose：不精抠，她身边 ${loose} 像素以内都用片子的画面`)
  }
  const regionBox = rectBox(region)
  const shellRegion = cropPixels(shell, W, H, regionBox).buf
  const regionA = cropPixels(A.rgb, W, H, regionBox).buf, regionB = cropPixels(B.rgb, W, H, regionBox).buf
  // --lamp relight 用的两张图：delta = 灯灭的房间 − 亮灯的房间；lampReach = 这里被台灯照到多少（0..1，书桌姿势图那一块 = 1）
  let relightFrame = null, relightCut = null
  if (relight) {
    const offRegion = cropPixels(shellOff, W, H, regionBox).buf
    const drop = new Float32Array(RW * RH)
    for (let j = 0, q = 0; j < drop.length; j++, q += 3) {
      const on = 0.213 * shellRegion[q] + 0.715 * shellRegion[q + 1] + 0.072 * shellRegion[q + 2], off = 0.213 * offRegion[q] + 0.715 * offRegion[q + 1] + 0.072 * offRegion[q + 2]
      drop[j] = Math.max(0, Math.min(1, 1 - off / Math.max(8, on)))
    }
    const soft = boxBlur(boxBlur(drop, RW, RH, RELIGHT_BLUR), RW, RH, RELIGHT_BLUR)
    const dr = scene.poses?.desk?.rect
    let ref = 0, n = 0
    if (dr) for (let y = Math.max(0, dr[1] - region.y); y < Math.min(RH, dr[1] + dr[3] - region.y); y++) for (let x = Math.max(0, dr[0] - region.x); x < Math.min(RW, dr[0] + dr[2] - region.x); x++) { ref += soft[y * RW + x]; n++ }
    ref = n ? ref / n : 0
    if (!(ref > 0.02)) { for (const v of soft) if (v > ref) ref = v }
    const lampReach = Float32Array.from(soft, (v) => Math.max(0, Math.min(1, v / (ref * 0.9))))
    const T = LAMP_TINT
    // rgb（3 字节一像素）原地改：coarse 是「这里是不是她」（0..1，没有就全当是她），step = 每像素几个字节
    const tintAt = (buf, q, j) => {
      const k = lampReach[j]
      if (k <= 0) return
      const r = buf[q], g = buf[q + 1], b = buf[q + 2]
      buf[q] = Math.round(r + (T[0] * r + T[1] * g + T[2] * b - r) * k)
      buf[q + 1] = Math.round(g + (T[3] * r + T[4] * g + T[5] * b - g) * k)
      buf[q + 2] = Math.round(b + (T[6] * r + T[7] * g + T[8] * b - b) * k)
    }
    relightFrame = (part, coarse) => {
      for (let j = 0, q = 0; j < RW * RH; j++, q += 3) {
        const her = Math.max(0, Math.min(1, coarse[j]))
        const b0 = part[q] + offRegion[q] - shellRegion[q], b1 = part[q + 1] + offRegion[q + 1] - shellRegion[q + 1], b2 = part[q + 2] + offRegion[q + 2] - shellRegion[q + 2]
        if (her > 0) tintAt(part, q, j)
        for (let c = 0; c < 3; c++) part[q + c] = Math.max(0, Math.min(255, Math.round(part[q + c] * her + (c === 0 ? b0 : c === 1 ? b1 : b2) * (1 - her))))
      }
    }
    relightCut = (rgba) => { for (let j = 0, q = 0; j < RW * RH; j++, q += 4) if (rgba[q + 3]) tintAt(rgba, q, j); return rgba }
  }
  const open = { left: region.x <= 0, top: region.y <= 0, right: region.x + RW >= W, bottom: region.y + RH >= H }
  const mask = featherMask(RW, RH, FEATHER, open)
  const wm = { x1: win.x, y1: win.y, x2: win.x + Math.ceil(win.w * WATERMARK.w), y2: win.y + Math.ceil(win.h * WATERMARK.h) }
  // --watermark off：原片左上角没有「AI生成」字样（会员下载的），她又会经过那块（去书架拿书时头伸进去）——不挖，不然头顶缺一角、露出底图的书架
  const keepCorner = values.watermark === 'off'
  if (values.watermark != null && !keepCorner) throw new Error(`--watermark 只支持 off：${values.watermark}`)
  const maskFull = keepCorner ? null : Float32Array.from(mask)
  const covered = keepCorner ? 0 : maskOutBox(mask, region, wm)
  let wmFrames = 0
  if (covered) say(`左上角水印那块（${wm.x2 - wm.x1}×${wm.y2 - wm.y1}）换回底图`)
  if (keepCorner) say('--watermark off：左上角不挖（原片没有水印）')
  // 她身边那一圈按和背景的差收边（MATTE_RING）：灯灭时底下是暗的，带着一圈亮背景会成光晕
  const matteOptions = { ...MATTE, ring: MATTE_RING }
  // 灯灭那张图盖到的地方（ambient.lamp.off.rect）：片子里的背景是亮着灯的，灯灭时和房间不一样，留一点都看得见——精修在这块收得狠一些（MATTE_FINE.softLit）
  const offRect = scene.ambient?.lamp?.off?.rect
  const litZone = offRect ? { x1: offRect[0] - region.x, y1: offRect[1] - region.y, x2: offRect[0] + offRect[2] - 1 - region.x, y2: offRect[1] + offRect[3] - 1 - region.y } : null
  for (const [name, K] of keepCorner ? [] : loop ? [[from, A]] : [[from, A], [to, B]]) {
    let hit = 0
    for (let y = wm.y1; y <= wm.y2 + WATERMARK.feather; y++) for (let x = wm.x1; x <= wm.x2 + WATERMARK.feather; x++) if (K.mask[y * W + x] > 8) hit++
    if (hit) say(`注意：${name} 的轮廓有 ${hit} 个像素落在水印那块，那里会换成底图，看一眼她身上有没有缺`)
  }
  const easeFrames = Math.round(ease * fps)
  const queue = []
  const weight = new Float32Array(RW * RH)
  let prevHalf = null
  // 视频真正盖得到的地方（窗口坐标 → 这一块的坐标）：半分辨率给抠像用，原分辨率乘进边缘渐变
  const hw = RW >> 1, hh = RH >> 1
  const inValid = (x, y) => { const wx = inWin.x1 + x, wy = inWin.y1 + y; return wx >= valid.x1 && wx <= valid.x2 && wy >= valid.y1 && wy <= valid.y2 }
  const validHalf = new Uint8Array(hw * hh)
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) validHalf[y * hw + x] = inValid(2 * x, 2 * y) && inValid(2 * x + 1, 2 * y + 1) ? 1 : 0
  if (validHalf.includes(0)) {
    const soft = upsample(boxBlur(Float32Array.from(morph(validHalf, hw, hh, -3)), hw, hh, 3), hw, hh, RW, RH)
    for (let j = 0; j < mask.length; j++) mask[j] *= soft[j]
  }
  // 抠她用的背景：视频自己的时间中位数（和视频一样糊、一样偏色，差异只剩她）；她待得久的地方中位数就是她，那里改用底图。
  // 原地循环也这样抠（她一直在，整个身子都会换成底图、算成她），再并上停留画面的轮廓——原来按轮廓外扩 20 像素取视频，
  // 她身边一圈床单、家具也是视频里的（偏糊偏色），播放时一圈颜色跳一下（2026-11-09）。
  const all = run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', video, '-an', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout
  const fb = win.w * win.h * 3
  const frameCount = Math.floor(all.length / fb)
  // 主体分割（macOS 自带的模型）：每帧一张「哪里是她」的标签图，和差合起来抠（见 MATTE_SUBJECT）；--subject off 或者跑不了就只按差精修
  if (values.subject != null && values.subject !== 'off') throw new Error(`--subject 只支持 off：${values.subject}`)
  // --moved keep | x,y,w,h：片子里家具会动（进出书桌要拉开椅子）——和她不连着、但和背景反差大的整片也从片子里留下。
  // 给一个框（底图像素）= 这件家具平时待的地方（挪动时不连着她的部分也在这个框里）：家具挪走以后露出来的地板比家具暗，
  // 颜色上和影子分不开，框里的就不管像不像影子都留（不然房间里那把椅子还露着半截，看着是两把椅子叠在一起）；框外面的不留
  let keepMoved = false
  if (values.moved === 'keep') keepMoved = true
  else if (values.moved != null) {
    const z = String(values.moved).split(',').map(Number)
    if (z.length !== 4 || z.some((v) => !Number.isFinite(v)) || z[2] <= 0 || z[3] <= 0) throw new Error(`--moved 只支持 keep 或 x,y,w,h：${values.moved}`)
    keepMoved = { x1: z[0] - region.x, y1: z[1] - region.y, x2: z[0] + z[2] - 1 - region.x, y2: z[1] + z[3] - 1 - region.y }
    say(`会动的家具平时在 (${z[0]}, ${z[1]}) 起 ${z[2]}×${z[3]} 这一块：这里露出来的地板也从片子里取`)
  }
  const looseHome = loose && keepMoved && typeof keepMoved === 'object'
    ? { x1: Math.max(0, keepMoved.x1), y1: Math.max(0, keepMoved.y1), x2: Math.min(RW - 1, keepMoved.x2), y2: Math.min(RH - 1, keepMoved.y2) } : null
  // --min-coverage：精修后的留全门槛。停留画面里除了她还有别的会变的东西时调低（书桌那张的笔记本屏幕和房间里的不一样，片子结尾屏幕是房间里的样子，算不到她头上）
  const minFine = number(values['min-coverage'], '--min-coverage', { min: 0.5, max: 1, fallback: MIN_COVERAGE_FINE })
  let labelsAll = null
  if (values.subject !== 'off' && !loose) {
    say('主体分割：系统自带的模型逐帧认她（一两分钟）…')
    labelsAll = subjectLabels({ frames: all.subarray(0, frameCount * fb), width: win.w, height: win.h, say })
  }
  let subjectFrames = 0, subjectMerged = 0, subjectCarried = 0, subjectPatched = 0, subjectBoth = 0, subjectTrimmed = 0, prevSubject = null
  const subjectMissed = []
  // 逐帧调色（只在不精抠时做）：片子的明暗会慢慢漂（照着参考视频重拍的那条，背景前后差 8%），整段只调一次的话
  // 她身边那一圈片子里的背景和房间对不上，看得出一圈。每帧拿背景再对一次：按房间的明暗分成暗、亮两半，
  // 各取「房间 − 片子」的中位数（她只占一小块，不影响中位数），连成一条直线去补
  let driftFix = null
  if (loose) {
    const STEP = 4
    const idx = []
    for (let y = 0; y < RH; y += STEP) for (let x = 0; x < RW; x += STEP) if (inValid(x, y)) idx.push(y * RW + x)
    const bins = [0, 1, 2].map((c) => {
      const v = Float32Array.from(idx, (j) => shellRegion[j * 3 + c]).sort()
      const mid = v[v.length >> 1]
      const lo = idx.filter((j) => shellRegion[j * 3 + c] < mid), hi = idx.filter((j) => shellRegion[j * 3 + c] >= mid)
      const mean = (list) => { let t = 0; for (const j of list) t += shellRegion[j * 3 + c]; return list.length ? t / list.length : 0 }
      return { lo, hi, roomLo: mean(lo), roomHi: mean(hi) }
    })
    const median = (list, part, c) => { const d = Float32Array.from(list, (j) => shellRegion[j * 3 + c] - part[j * 3 + c]).sort(); return d.length ? d[d.length >> 1] : 0 }
    driftFix = (part) => {
      const luts3 = bins.map((b, c) => {
        const dLo = median(b.lo, part, c), dHi = median(b.hi, part, c)
        const vLo = b.roomLo - dLo, vHi = b.roomHi - dHi
        const slope = vHi - vLo > 8 ? Math.max(-0.25, Math.min(0.25, (dHi - dLo) / (vHi - vLo))) : 0
        const lut = new Uint8Array(256)
        for (let v = 0; v < 256; v++) lut[v] = Math.max(0, Math.min(255, Math.round(v + dLo + (v - vLo) * slope)))
        return lut
      })
      for (let q = 0; q < part.length; q += 3) { part[q] = luts3[0][part[q]]; part[q + 1] = luts3[1][part[q + 1]]; part[q + 2] = luts3[2][part[q + 2]] }
      return part
    }
    say('逐帧调色：每帧的背景再和房间对一次（片子的明暗会漂）')
  }
  const regionFrame = (k) => { const part = cropPixels(all.subarray(k * fb, (k + 1) * fb), win.w, win.h, inWin).buf; if (luts) applyLuts(part, luts); if (driftFix) driftFix(part); return part }
  const halves = []
  for (let k = 0; k < frameCount; k += 2) halves.push(halfGray3(regionFrame(k), RW, RH).map((ch) => Uint8Array.from(ch, (v) => Math.round(v))))
  const plate = cleanPlate(halves, hw, hh)
  // 头尾的渐变只在她还没动 / 已经停住的那几帧里做：她一动起来还在往停留画面渐变，就是两个她叠在一起的重影
  // （2026-11-12：灯灭版试拍一开头就动，开头半秒是两个头）。量法：停留画面里她那一块，和片子第 0 帧 / 最后一帧比
  let easeHead = easeFrames, easeTail = easeFrames
  if (!loop && !special && halves.length > 4 && easeFrames > 0) {
    const still = (m, ref, step) => {
      let bx0 = hw, by0 = hh, bx1 = -1, by1 = -1
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) if (m[Math.min(RH - 1, 2 * y) * RW + Math.min(RW - 1, 2 * x)] > 128) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y }
      if (bx1 < 0) return easeFrames
      const dists = []
      for (let k = ref; k >= 0 && k < halves.length; k += step) {
        let sum = 0, n = 0
        for (let c = 0; c < 3; c++) for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { sum += Math.abs(halves[k][c][y * hw + x] - halves[ref][c][y * hw + x]); n++ }
        dists.push(sum / n)
      }
      let peak = 0
      for (let k = 1; k < dists.length; k++) if (dists[k] > dists[peak]) peak = k
      // halves 是隔一帧取的：第 k 个开始动 → 前面 2·(k−1)+1 帧没动
      return 2 * (motionStart(dists, peak, { frac: 0.12 }) - 1) + 1
    }
    const mA = cropPixels(A.mask, W, H, regionBox, 1).buf, mB = cropPixels(B.mask, W, H, regionBox, 1).buf
    easeHead = Math.max(EASE_MIN, Math.min(easeFrames, still(mA, 0, 1)))
    easeTail = Math.max(EASE_MIN, Math.min(easeFrames, still(mB, halves.length - 1, -1)))
    if (easeHead < easeFrames || easeTail < easeFrames) say(`头尾渐变收短：开头 ${easeHead} 帧、结尾 ${easeTail} 帧（她在那之后就动了 / 那之前还没停住；原来各 ${easeFrames} 帧会出重影）`)
  }
  // 反应片 / 按灯片：她「到位」的那一帧（每隔一帧比一次和最后一帧的距离）
  let settleSec = null
  if (special && halves.length > 2) {
    const lastH = halves[halves.length - 1]
    const dists = halves.map((h) => { let sum = 0; for (let c = 0; c < 3; c++) for (let j = 0; j < hw * hh; j++) sum += Math.abs(h[c][j] - lastH[c][j]); return sum / (3 * hw * hh) })
    settleSec = settleIndex(dists) * 2 / fps
    say(`到位：${fmt(settleSec, 2)} 秒（之后画面不再变）`)
  }
  const shellHalf = halfGray3(shellRegion, RW, RH).map((ch) => boxBlur(ch, hw, hh, MATTE.blur))
  const before = plate.map((ch) => Float32Array.from(ch))
  const filled = fillPlate(plate, shellHalf)
  // 原分辨率的干净背景（精修用，见 MATTE_FINE）：每 4 帧取一帧的中位数；半分辨率上换成底图的地方（她待得久）这里也换
  const fullFrames = []
  for (let k = 0; k < frameCount; k += 4) fullFrames.push(regionFrame(k))
  let plateFull = medianPlate(fullFrames)
  if (filled) {
    let swapped = new Uint8Array(hw * hh)
    for (let j = 0; j < swapped.length; j++) swapped[j] = before[0][j] !== plate[0][j] || before[1][j] !== plate[1][j] || before[2][j] !== plate[2][j] ? 1 : 0
    swapped = morph(swapped, hw, hh, 2)
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
      if (!swapped[Math.min(hh - 1, y >> 1) * hw + Math.min(hw - 1, x >> 1)]) continue
      const p = (y * RW + x) * 3
      plateFull[p] = shellRegion[p]; plateFull[p + 1] = shellRegion[p + 1]; plateFull[p + 2] = shellRegion[p + 2]
    }
  }
  say(`干净背景：${halves.length} 帧逐像素取中位数，其中 ${(filled / (hw * hh) * 100).toFixed(1)}% 是她待得久的地方，换成底图`)
  // 有主体分割：背景只取「不是主体」的帧（见 medianPlateMasked）；她一直挡着的地方才用上面那张
  if (labelsAll) {
    const masks = []
    for (let k = 0; k < frameCount; k += 4) {
      const lab = cropPixels(labelsAll.subarray(k * win.w * win.h, (k + 1) * win.w * win.h), win.w, win.h, inWin, 1).buf
      masks.push(morph(Uint8Array.from(lab, (v) => (v ? 1 : 0)), RW, RH, 4))
    }
    plateFull = medianPlateMasked(fullFrames, masks, plateFull)
  }
  fullFrames.length = 0
  // 会动的家具平时待的那一块（--moved x,y,w,h）：背景改成「家具在原位」的样子——取片子里她离得远的那一头（那一块更像房间底图的一头）
  // 12 帧的中位数。整段的中位数不行：椅子前一半时间在原位、后一半被拉开，中位数有的地方是椅子、有的地方是地板，
  // 椅子拉开以后那里和「背景」没差，片子不出画面，房间里的椅子就露出来（两把椅子叠在一起）
  if (keepMoved && typeof keepMoved === 'object' && frameCount > 2 * HOME_FRAMES) {
    const z = { x1: Math.max(0, keepMoved.x1), y1: Math.max(0, keepMoved.y1), x2: Math.min(RW - 1, keepMoved.x2), y2: Math.min(RH - 1, keepMoved.y2) }
    const away = (k) => { const f = regionFrame(k); let sum = 0, n = 0; for (let y = z.y1; y <= z.y2; y++) for (let x = z.x1; x <= z.x2; x++) { const q = (y * RW + x) * 3; sum += Math.abs(f[q] - shellRegion[q]) + Math.abs(f[q + 1] - shellRegion[q + 1]) + Math.abs(f[q + 2] - shellRegion[q + 2]); n += 3 } return n ? sum / n : 0 }
    const atStart = away(0) <= away(frameCount - 1)
    const ks = Array.from({ length: HOME_FRAMES }, (_, j) => (atStart ? j : frameCount - HOME_FRAMES + j))
    const homeFull = medianPlate(ks.map(regionFrame))
    for (let y = z.y1; y <= z.y2; y++) for (let x = z.x1; x <= z.x2; x++) {
      const q = (y * RW + x) * 3
      plateFull[q] = homeFull[q]; plateFull[q + 1] = homeFull[q + 1]; plateFull[q + 2] = homeFull[q + 2]
    }
    say(`会动的家具那一块的背景：取片子${atStart ? '开头' : '结尾'} ${HOME_FRAMES} 帧（家具在原位）`)
  }
  const plateRgb = Buffer.alloc(hw * hh * 3)
  for (let j = 0; j < hw * hh; j++) for (let c = 0; c < 3; c++) plateRgb[j * 3 + c] = Math.max(0, Math.min(255, Math.round(plate[c][j])))
  writePng(tools, path.join(work, 'plate.png'), plateRgb, hw, hh)
  const poseWeight = loop ? Float32Array.from(cropPixels(A.mask, W, H, regionBox, 1).buf, (v) => v / 255) : null
  if (loop) say('原地循环：按差异抠，再并上停留画面的轮廓')
  // 轮廓往里收 12 像素当“身体核心”来查：停留画面的轮廓边上会带一点床单边之类不是她的细条，收一下就不算了
  const core = (m) => { const crop = cropPixels(m, W, H, regionBox, 1).buf; const bin = Uint8Array.from(crop, (v) => (v > 128 ? 1 : 0)); return Uint8Array.from(morph(bin, RW, RH, -12), (v) => v * 255) }
  const maskInA = core(A.mask), maskInB = core(B.mask)
  // 她的颜色往停留画面上拉：头尾按 A、B 的身体核心量，中间插值；原地循环每帧量、再平滑
  const stillStats = (K, m) => maskedStats(cropPixels(K.rgb, W, H, regionBox).buf, m)
  const herPlan = herColorPlan({
    n: frameCount, loop,
    measure: (k, which) => maskedStats(regionFrame(k), which === 'from' ? maskInA : maskInB),
    stillA: stillStats(A, maskInA), stillB: stillStats(B, maskInB),
  })
  if (herPlan.length) say(`她的颜色：开头 ${describeFix(herPlan[Math.min(1, herPlan.length - 1)])}${loop ? `；中间 ${describeFix(herPlan[herPlan.length >> 1])}` : ''}；结尾 ${describeFix(herPlan[Math.max(0, herPlan.length - 2)])}`)
  // 第 0 帧的「上一帧」：起点停留画面里的她（轮廓里和空房间不一样的地方）。片子一开头模型就认不出她、或者把她和椅子圈在一起时
  // （坐在书桌前，椅背挡着），没有它这些帧只能退回按差精修，等模型认出她的那一帧画面跳一下
  if (labelsAll) {
    // 还得是片子第 0 帧里和片子自己的背景不一样的地方：书桌那张停留画面的笔记本屏幕和空房间不一样，不去掉的话笔记本被当成她、一路沿用下去
    const m = cropPixels(A.mask, W, H, regionBox, 1).buf, f0 = regionFrame(0)
    const off = (x, y, j) => (Math.abs(x[j * 3] - y[j * 3]) + Math.abs(x[j * 3 + 1] - y[j * 3 + 1]) + Math.abs(x[j * 3 + 2] - y[j * 3 + 2])) / 3
    prevSubject = Uint8Array.from(m, (v, j) => (v > 128 && off(regionA, shellRegion, j) > STILL_DIFFERS && off(f0, plateFull, j) > STILL_DIFFERS ? 1 : 0))
  }
  let firstHer = null, lastHer = null, midHer = null
  let coarseFirst = 1, coarseLast = 1
  const maskedMean = (wgt, edge, mk, pose) => { let sum = 0, n = 0; for (let j = 0; j < mk.length; j++) if (mk[j] > 128) { sum += edge[j] * Math.max(wgt[j], pose ? pose[j] : 0); n++ } return n ? sum / n : 1 }
  const midIndex = Math.round((info.duration ?? 5) / speed * fps / 2)
  const clipOn = special ? `clips/${values.name ?? (mode === 'reaction' ? `${from}-poke` : mode === 'lamp' ? 'desk-lamp' : to)}.webm` : loop ? `clips/${from}-loop.webm` : clipName(from, to)
  const clip = lampOff ? clipOn.replace(/\.webm$/, '.off.webm') : clipOn
  const out = path.join(WIDGET_DIR, SCENE_DIR, clip)
  const tmp = `${out}.part.webm`
  fs.mkdirSync(path.dirname(out), { recursive: true })
  // 两头的停留画面还原成只有她的 rgba（片子头尾向它渐变）
  const maskRegion = (m) => cropPixels(m, W, H, regionBox, 1).buf
  const cutA = cutout(regionA, shellRegion, maskRegion(A.mask)), cutB = loop ? cutA : cutout(regionB, shellRegion, maskRegion(B.mask))
  if (relightCut) { relightCut(cutA); if (cutB !== cutA) relightCut(cutB) }
  say(`只留动作那一块：(${region.x}, ${region.y}) 起 ${RW}×${RH}，每帧按差异抠出她，别处透明（带透明通道的 VP9，房间和窗外、雨丝这些效果从底下透上来）；头尾各 ${easeFrames} 帧向停留画面渐变；编码…`)
  // 时间上稳一稳（steadyWeight）：留着最近 2·STEADY + 1 帧，出中间那一帧时拿两边的夹一下；片头片尾两边不够就收窄
  const STEADY = 2
  const recent = []
  const steady = (k, last = Infinity) => {
    const at = (idx) => recent.find((r) => r.i === idx)
    const me = at(k)
    const r = Math.min(STEADY, k, last - k)
    const around = []
    for (let d = 1; d <= r; d++) { around.push(at(k - d).w, at(k + d).w) }
    return emit(me.part, around.length && !loose ? steadyWeight(around, me.w, me.part, plateFull, RW, RH) : me.w, me.i)
  }
  // 一帧抠好、稳好以后：配上透明度，开头几帧向起点停留画面渐变，进队列（队列留着最后 easeFrames 帧给结尾的渐变）
  const emit = (part, w, i) => {
    let f = withAlpha(part, w)
    const head = easeWeights(i, Infinity, easeHead).head
    if (head > 0) f = mixRgba(f, cutA, head)
    queue.push(f)
    return queue.length > easeFrames ? queue.shift() : null
  }
  let total = await streamFrames(tools, {
    decodeArgs: ['-i', video, '-an', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    frameBytes: win.w * win.h * 3,
    encodeArgs: vp9Args({ input: '-', width: RW, height: RH, fps, crf: 24, fast: values.fast, out: tmp, pixFmt: 'rgba', alpha: true }),
    transform: (frame, i) => {
      const part = cropPixels(frame, win.w, win.h, inWin).buf
      if (luts) applyLuts(part, luts)
      if (driftFix) driftFix(part)
      // 按差异抠她：和背景明显不一样的地方用视频，其余用底图（视频偏糊，整块贴会看出方框）
      const m = herMatte(part, plate, RW, RH, prevHalf, matteOptions, validHalf)
      prevHalf = m.half
      // 原分辨率精修：窄缝、小圈、发际线外的一两个像素（半分辨率分不出来）
      // 精修之前她留下了多少（停留画面的轮廓里）：查「把她当背景抠掉」用，见下面的 MIN_COVERAGE
      if (i === 0) coarseFirst = maskedMean(m.weight, mask, maskInA, poseWeight)
      coarseLast = maskedMean(m.weight, mask, maskInB, poseWeight)
      let her = null
      if (labelsAll && i < frameCount) {
        const whole = pickSubject(cropPixels(labelsAll.subarray(i * win.w * win.h, (i + 1) * win.w * win.h), win.w, win.h, inWin, 1).buf, m.weight)
        // 再认一遍：把她那一块（上一帧的她 ∪ 这一帧整幅认出来的她，四周留 SUBJECT_PAD）裁出来单独给模型——
        // 她在整幅画面里太小，举起来的手臂、呆毛会漏；裁出来就认全了。两遍并起来用（joinSubjects）
        let x0 = RW, y0 = RH, x1 = -1, y1 = -1
        const seen = whole && !whole.merged ? whole.mask : null
        if (prevSubject || seen) {
          for (let y = 0, j = 0; y < RH; y++) for (let x = 0; x < RW; x++, j++) {
            if ((prevSubject && prevSubject[j]) || (seen && seen[j])) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
          }
        }
        const again = x1 < 0 ? null : subjectLabelsAt({ frame: part, width: RW, height: RH, box: { x0: x0 - SUBJECT_PAD, y0: y0 - SUBJECT_PAD, x1: x1 + SUBJECT_PAD, y1: y1 + SUBJECT_PAD } })
        const pick = joinSubjects(whole, again ? pickSubject(again, m.weight) : null)
        if (pick?.both) subjectBoth++
        // 她和地毯之类被模型圈成了一个：拿上一帧的她去剔；模型这一帧没认出她：沿用上一帧的位置。都得有上一帧，没有就这一帧按差精修
        const clean = pick && !pick.merged
        if (clean || prevSubject) {
          const info = {}
          her = subjectMatte(m.weight, part, plateFull, RW, RH, pick ? pick.mask : null, undefined, prevSubject, Boolean(pick?.merged), info, keepMoved)
          prevSubject = Uint8Array.from(her, (v) => (v > 0.5 ? 1 : 0))
          subjectFrames++
          if (info.carried) subjectCarried++; else if (pick.merged) subjectMerged++; else if (info.patched) subjectPatched++
          if (info.trimmed) subjectTrimmed++
        } else subjectMissed.push(i)
      }
      let coarseSoft = null
      if (!her && loose) {
        const on = Uint8Array.from(m.weight, (v) => (v > 0.5 ? 1 : 0))
        // relight 用的「这里是不是她」：粗轮廓往外放一点再羽化（宁可把她身边一线背景当成她，也别把她的边当背景——那样会印上背景的纹理）
        if (relightFrame) coarseSoft = boxBlur(Float32Array.from(morph(on, RW, RH, 3)), RW, RH, 3)
        // 会动的家具平时待的那一块整个算上：椅子在不在原位都用片子里的
        if (looseHome) for (let y = looseHome.y1; y <= looseHome.y2; y++) on.fill(1, y * RW + looseHome.x1, y * RW + looseHome.x2 + 1)
        const soft = Math.max(2, loose >> 1)
        her = boxBlur(boxBlur(Float32Array.from(morph(on, RW, RH, loose)), RW, RH, soft), RW, RH, soft)
      }
      if (!her) her = refineMatte(m.weight, part, plateFull, RW, RH, undefined, litZone)
      if (poseWeight) for (let j = 0; j < her.length; j++) if (poseWeight[j] > her[j]) her[j] = poseWeight[j]
      for (let j = 0; j < weight.length; j++) weight[j] = mask[j] * her[j]
      // 她进到左上角被挖掉的那块了没有（挖掉的地方：maskFull − mask）
      if (maskFull && covered) { let cut = 0; for (let j = 0; j < her.length; j++) if (her[j] > 0.5 && maskFull[j] - mask[j] > 0.5) cut++; if (cut > 80) wmFrames++ }
      // 抠完再调她的颜色（抠像按房间的调色和背景比，先调她会让背景也跟着偏、误判成她）
      // 不精抠时不单独调她的颜色：这一步是整帧调的，她身边那圈背景会跟着偏
      if (herPlan[i] && !loose) applyFix(part, herPlan[i])
      if (i === 0) firstHer = Float32Array.from(weight)
      if (i === midIndex) midHer = Float32Array.from(weight)
      lastHer = weight
      // 晚两帧出：等后两帧的权重来了，拿前后各两帧把那一帧稳一稳（steadyWeight），再出
      if (relightFrame) relightFrame(part, coarseSoft ?? m.weight)
      recent.push({ part, w: Float32Array.from(weight), i })
      if (recent.length > 2 * STEADY + 1) recent.shift()
      return i >= STEADY ? steady(i - STEADY) : null
    },
    finish: () => {
      // 最后 STEADY 帧后面没有那么多帧了：窗口收窄着出
      const out = []
      const last = recent.length ? recent[recent.length - 1].i : -1
      for (let k = Math.max(0, last - STEADY + 1); k <= last; k++) { const f = steady(k, last); if (f) out.push(f) }
      for (let j = 0; j < queue.length; j++) {
        const tail = easeWeights(j, queue.length, easeTail).tail
        out.push(tail > 0 ? mixRgba(queue[j], cutB, tail) : queue[j])
      }
      return out
    },
  })
  // 首帧、尾帧她在哪是知道的（停留画面的轮廓）：抠像得把她整个留下，留不全就是把她当背景抠掉了（身子和床单叠在一起）
  // 精修后的留全只数停留画面里确实和空房间不一样的地方：有的停留画面的轮廓是一大团（书桌那张把笔记本、椅子都包进去了），
  // 里面和房间一样的地方精修后是透明的，不是没把她留全
  const differs = (m, still) => Uint8Array.from(m, (v, j) => (v > 128 && (Math.abs(still[j * 3] - shellRegion[j * 3]) + Math.abs(still[j * 3 + 1] - shellRegion[j * 3 + 1]) + Math.abs(still[j * 3 + 2] - shellRegion[j * 3 + 2])) / 3 > STILL_DIFFERS ? 255 : 0))
  const covFirst = coverage(firstHer, differs(maskInA, regionA)), covLast = coverage(lastHer, differs(maskInB, regionB))
  // 对比图：白 = 用视频、黑 = 用底图，红 = 停留画面里是她、却没被留下的地方
  for (const [name, wgt, mk] of [['first', firstHer, maskInA], ['mid', midHer, null], ['last', lastHer, maskInB]]) {
    if (!wgt) continue
    const img = Buffer.alloc(RW * RH * 3)
    for (let j = 0; j < wgt.length; j++) {
      const v = Math.round(wgt[j] * 255), miss = Boolean(mk) && mk[j] > 128 && wgt[j] < 0.5
      img[j * 3] = miss ? 255 : v; img[j * 3 + 1] = miss ? 0 : v; img[j * 3 + 2] = miss ? 0 : v
    }
    writePng(tools, path.join(work, `matte-${name}.png`), img, RW, RH)
  }
  if (wmFrames) say(`注意：有 ${wmFrames} 帧她进到了左上角水印那块，那里换成了底图——她会缺一角。原片左上角没有「AI生成」字样的话加 --watermark off 重导`)
  if (labelsAll) say(`主体分割：${subjectBoth} / ${frameCount} 帧两遍（整幅画面、把她那块裁出来）都认出了她；${subjectTrimmed} 帧剔掉了模型多圈进来的背景`)
  if (labelsAll) say(`主体分割：${subjectFrames} / ${frameCount} 帧用上了${subjectMerged || subjectCarried || subjectPatched ? `（其中 ${subjectMerged} 帧模型把她和别的东西圈在一起，按上一帧的她剔开；${subjectCarried} 帧模型没认出她，沿用上一帧的位置；${subjectPatched} 帧模型漏了一块，拿上一帧补上）` : ''}${subjectMissed.length ? `；其余的没有上一帧可用，按差精修（第 ${frameRanges(subjectMissed)} 帧）` : ''}`)
  say(`她的身子留下了：首帧 ${(covFirst * 100).toFixed(1)}%、尾帧 ${(covLast * 100).toFixed(1)}%（精修前 ${(coarseFirst * 100).toFixed(1)}%、${(coarseLast * 100).toFixed(1)}%）`)
  // 不精抠时只看最后用的那张（粗轮廓往外放过了，粗轮廓自己缺一点不要紧）
  if ((!loose && Math.min(coarseFirst, coarseLast) < MIN_COVERAGE) || Math.min(covFirst, covLast) < minFine) {
    fs.rmSync(tmp, { force: true })
    throw new Error(`抠像没把她留全（精修前要 ≥ ${MIN_COVERAGE * 100}%、精修后 ≥ ${minFine * 100}%，--min-coverage 可以改后一个）：首帧 ${(coarseFirst * 100).toFixed(1)}% → ${(covFirst * 100).toFixed(1)}%、尾帧 ${(coarseLast * 100).toFixed(1)}% → ${(covLast * 100).toFixed(1)}%，没编进素材目录`)
  }
  // 反应片：烘成「姿势 → 高点 → 倒回姿势」，高点 = --peak 或自动找到的「到位」那一帧；房间页顺着放，不用往回拨
  let peakFrame = null
  if (mode === 'reaction') {
    peakFrame = Math.max(1, Math.min(total - 1, Math.round((peakOpt ?? settleSec ?? total / fps) * fps)))
    const before = total
    total = await bakeReaction(tools, { src: tmp, out: tmp, width: RW, height: RH, fps, peakFrame, fast: values.fast })
    say(`反应片烘成「姿势 → 高点 → 倒回姿势」：高点第 ${peakFrame} 帧（${fmt(peakFrame / fps, 2)} 秒），前面 ${peakFrame} 帧倒过来接上，共 ${total} 帧；高点之后原片剩下的 ${before - 1 - peakFrame} 帧不要`)
  }
  // 按台灯：原片只有去程（姿势 → 手按在灯上），烘成「姿势 → 伸手按灯 → 停一下 → 收手回到姿势」，开头她愣着不动的那段剪掉；房间页顺着放完就回到姿势图
  let press = null
  if (mode === 'lamp') {
    const before = total
    press = bakePress(tools, {
      src: tmp, out: tmp, width: RW, height: RH, fps, fast: values.fast,
      peakFrame: Math.max(1, Math.min(total - 1, Math.round((peakOpt ?? settleSec ?? total / fps) * fps))),
      startFrame: startOpt == null ? null : Math.round(startOpt * fps), holdFrames: Math.round(holdSec * fps), refFrame: easeFrames,
    })
    total = press.total
    say(`按灯片烘成「姿势 → 伸手 → 停 ${fmt(holdSec, 2)} 秒 → 收手」：原片第 ${press.start} 帧（${fmt(press.start / fps, 2)} 秒）开始动、第 ${press.peak} 帧（${fmt(press.peak / fps, 2)} 秒）手到位；开头剪掉 ${press.start - 1} 帧、到位之后剩下的 ${before - 1 - press.peak} 帧不要，共 ${total} 帧`)
  }
  fs.renameSync(tmp, out)
  const ms = Math.round(total / fps * 1000)
  say(`成品 ${rel(out)}：${total} 帧、${(ms / 1000).toFixed(2)} 秒、${(fs.statSync(out).size / 1e6).toFixed(1)} MB`)

  // 灯灭版：姿势图和登记都是灯亮那份的，这里不动（房间页怎么用灯灭版另说）
  if (lampOff) { say('灯灭版：不写姿势图、不登记'); return 0 }
  // 两头的停留画面做成姿势图：她的轮廓框里只有她（rgba，轮廓外透明），不带底图——窗外提亮、雨丝这些叠加效果不会被一块矩形盖住
  const poses = []
  for (const [name, K, b] of loop || special ? [[from, A, boxA]] : [[from, A, boxA], [to, B, boxB]]) {
    const rect = evenRectWithin(b, { x: 0, y: 0, w: W, h: H }, 4)
    const image = `poses/${name}`
    const box = rectBox(rect)
    const rgba = cutout(cropPixels(K.rgb, W, H, box).buf, cropPixels(shell, W, H, box).buf, cropPixels(K.mask, W, H, box, 1).buf)
    writePng(tools, path.join(WIDGET_DIR, SCENE_DIR, `${image}.png`), rgba, rect.w, rect.h, 'rgba')
    writePng(tools, path.join(WIDGET_DIR, SCENE_DIR, `${image}-empty.png`), Buffer.alloc(rect.w * rect.h * 4), rect.w, rect.h, 'rgba')
    poses.push({ name, image, rect: [rect.x, rect.y, rect.w, rect.h] })
    say(`姿势图 ${image}.png：(${rect.x}, ${rect.y}) ${rect.w}×${rect.h}`)
  }
  // --reverse：倒放一份登记成 to → from（床上换姿势这种可以倒着放；走路倒放会倒着走，别用）
  let back = null
  if (values.reverse && !loop) {
    const backClip = clipName(to, from)
    const backOut = path.join(WIDGET_DIR, SCENE_DIR, backClip)
    const backTmp = `${backOut}.part.webm`
    await streamFrames(tools, {
      decodeArgs: ['-c:v', 'libvpx-vp9', '-i', out, '-an', '-vf', 'reverse,format=rgba', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      frameBytes: RW * RH * 4,
      encodeArgs: vp9Args({ input: '-', width: RW, height: RH, fps, crf: 24, fast: values.fast, out: backTmp, pixFmt: 'rgba', alpha: true }),
      transform: (frame) => frame,
      finish: () => [],
    })
    fs.renameSync(backTmp, backOut)
    back = { from: to, to: from, clip: backClip, ms, alpha: true }
    say(`倒放 ${rel(backOut)}`)
  }
  if (values['no-register']) { say('没登记（--no-register）'); return 0 }
  const rect = [region.x, region.y, RW, RH]
  let text = fs.readFileSync(scenePath, 'utf8')
  let what
  if (special) {
    const entry = { clip, ms, rect, alpha: true }
    const atMs = (sec) => Math.max(1, Math.min(ms, Math.round(sec * 1000)))
    if (mode === 'reaction') {
      entry.peakMs = atMs(peakFrame / fps)
      text = registerReaction(text, from, entry)
      what = `${from} 被戳的反应（高点 ${entry.peakMs} 毫秒）`
    } else if (mode === 'lamp') {
      entry.toggleMs = atMs(toggleOpt ?? (press ? press.cue / fps : settleSec ?? ms / 1000))
      if (from !== 'desk') entry.anchor = from
      text = registerLamp(text, entry)
      what = `按台灯（灯在 ${entry.toggleMs} 毫秒切换）`
    } else {
      if (values.name) entry.name = values.name
      text = registerAction(text, from, entry)
      what = `${from} 的小动作 ${values.name ?? to}`
    }
  } else {
    text = loop ? registerLoop(text, from, { clip, ms, rect, alpha: true }) : registerTransition(text, { from, to, clip, ms, rect, alpha: true })
    if (back) text = registerTransition(text, { ...back, rect })
    what = loop ? `${from} 的原地循环` : `${from} → ${to}`
  }
  for (const p of poses) text = registerPose(text, p.name, { image: p.image, rect: p.rect })
  parseScene(JSON.parse(text))
  fs.writeFileSync(scenePath, text)
  say(`登记进 ${rel(scenePath)}：${what}，姿势图 ${poses.map((p) => p.name).join('、')}`)
  return 0
}

/**
 * 把反应片烘成「姿势 → 高点 → 倒回姿势」：留到第 peakFrame 帧（含），再把前 peakFrame 帧倒过来接上，高点之后原片剩下的不要（lib/media.mjs 的 mirrorFilter）。
 * src 和 out 可以是同一个文件（原地重烘）。
 * @returns {Promise<number>} 烘好的帧数（= 2·peakFrame + 1）
 */
async function bakeReaction(tools, { src, out, width, height, fps, peakFrame, fast }) {
  const tmp = `${out}.bake.webm`
  const total = await streamFrames(tools, {
    decodeArgs: ['-c:v', 'libvpx-vp9', '-i', src, '-an', '-vf', mirrorFilter(peakFrame), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    frameBytes: width * height * 4,
    encodeArgs: vp9Args({ input: '-', width, height, fps, crf: 24, fast, out: tmp, pixFmt: 'rgba', alpha: true }),
    transform: (frame) => frame,
    finish: () => [],
  })
  if (total !== mirrorFrames(peakFrame)) {
    fs.rmSync(tmp, { force: true })
    throw new Error(`反应片烘出来 ${total} 帧，应该是 ${mirrorFrames(peakFrame)} 帧（高点第 ${peakFrame} 帧超出片长？）`)
  }
  fs.renameSync(tmp, out)
  return total
}

/**
 * 把按灯片烘成「姿势 → 伸手按灯 → 停一下 → 收手回到姿势」（lib/media.mjs 的 pressPlan）。src 是刚编好的去程片（首帧已经渐变成姿势图），可以和 out 是同一个文件。
 * startFrame 不给就自己找她开始动的那一帧（和渐变完的第一帧的差到了「到位时的差」的 12%，再往前让 PRESS_LEAD 秒）。
 * @returns {{ total: number, cue: number, start: number, peak: number }} cue = 手到位那一帧在新片子里的序号
 */
function bakePress(tools, { src, out, width, height, fps, peakFrame, startFrame = null, holdFrames, refFrame = 0, fast }) {
  const frameBytes = width * height * 4
  const raw = run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-c:v', 'libvpx-vp9', '-i', src, '-an', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']).stdout
  const count = Math.floor(raw.length / frameBytes)
  const peak = Math.min(peakFrame, count - 1)
  if (peak < 1) throw new Error(`按灯片只有 ${count} 帧，烘不了`)
  const frame = (k) => raw.subarray(k * frameBytes, (k + 1) * frameBytes)
  // 和还没动时的那一帧差多少（按透明度加权的颜色差 + 透明度差，隔点取样）；开头 refFrame 帧是往姿势图渐变的，拿渐变完的第一帧来比
  const f0 = frame(0), ref = frame(Math.min(refFrame, peak - 1))
  const dists = []
  for (let k = 0; k <= peak; k++) {
    const f = frame(k)
    let sum = 0
    for (let q = 0; q < frameBytes; q += 16) {
      const a0 = ref[q + 3], a1 = f[q + 3]
      sum += Math.abs(ref[q] * a0 - f[q] * a1) + Math.abs(ref[q + 1] * a0 - f[q + 1] * a1) + Math.abs(ref[q + 2] * a0 - f[q + 2] * a1) + Math.abs(a0 - a1) * 255
    }
    dists.push(sum)
  }
  const start = Math.max(1, Math.min(peak, startFrame ?? motionStart(dists, peak, { lead: Math.round(PRESS_LEAD * fps), from: Math.min(refFrame, peak - 1) })))
  const plan = pressPlan({ start, peak, hold: holdFrames, ease: Math.round(PRESS_EASE * fps) })
  const tmp = `${out}.bake.webm`
  try {
    run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...vp9Args({ input: '-', width, height, fps, crf: 24, fast, out: tmp, pixFmt: 'rgba', alpha: true })], {
      input: Buffer.concat(plan.frames.map(({ src: k, toStill }) => (toStill > 0 ? mixRgba(frame(k), f0, toStill) : frame(k)))),
    })
  } catch (err) { fs.rmSync(tmp, { force: true }); throw err }
  fs.renameSync(tmp, out)
  return { total: plan.frames.length, cue: plan.cue, start, peak }
}

/**
 * kf-rebake <锚点>：把已登记的反应片重烘成「姿势 → 高点 → 倒回姿势」，ms 跟着改、peakMs 对齐到帧。
 * 2026-11-10 之前导入的 6 段是「姿势 → 高点 → 静止到片尾」，靠房间页一格格往回拨 currentTime；换成顺着放之后要用它改一遍。
 */
async function cmdKfRebake(args) {
  const { values, positionals } = parse(args, { scene: { type: 'string' }, fast: { type: 'boolean' } })
  const [anchor] = positionals
  if (!anchor) throw new Error(`kf-rebake 要锚点名\n${USAGE}`)
  const tools = requireFfmpeg()
  const scenePath = path.resolve(values.scene ?? KF_SCENE_PATH)
  const scene = loadScene(scenePath)
  const r = scene.reactions?.[anchor]
  if (!r) throw new Error(`${rel(scenePath)} 里 ${anchor} 没登记反应片`)
  const out = path.join(WIDGET_DIR, SCENE_DIR, r.clip)
  const info = probe(tools, out)
  const peakFrame = Math.max(1, Math.round(r.peakMs / 1000 * info.fps))
  const total = await bakeReaction(tools, { src: out, out, width: info.width, height: info.height, fps: info.fps, peakFrame, fast: values.fast })
  const ms = Math.round(total / info.fps * 1000)
  const entry = { clip: r.clip, ms, rect: r.rect, alpha: true, peakMs: Math.round(peakFrame / info.fps * 1000) }
  let text = fs.readFileSync(scenePath, 'utf8')
  text = registerReaction(text, anchor, entry)
  parseScene(JSON.parse(text))
  fs.writeFileSync(scenePath, text)
  say(`${rel(out)} 重烘：高点第 ${peakFrame} 帧（${entry.peakMs} 毫秒），共 ${total} 帧、${(ms / 1000).toFixed(2)} 秒、${(fs.statSync(out).size / 1e6).toFixed(1)} MB；${rel(scenePath)} 里 ${anchor} 的 ms ${r.ms} → ${ms}`)
  return 0
}

export async function main(argv) {
  const [command, ...rest] = argv
  if (command === 'kf-import') return cmdKfImport(rest)
  if (command === 'kf-rebake') return cmdKfRebake(rest)
  if (command === 'seq-prep') return cmdSeqPrep(rest)
  if (command === 'seq-import') return cmdSeqImport(rest)
  if (command === 'import') return cmdImport(rest)
  if (command === 'prep') return cmdPrep(rest)
  if (command === 'still') return cmdStill(rest)
  if (command === 'remove') return cmdRemove(rest)
  if (command === 'list') return cmdList(rest)
  console.log(USAGE)
  return command && command !== 'help' && command !== '--help' ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) runMain('room', main)
