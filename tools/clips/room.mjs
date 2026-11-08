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
import { requireFfmpeg, probe, run, readRaw, writePng, compareRaw, edgeFrames, streamFrames, vp9Args } from './lib/media.mjs'
import { fitRect, alignTo, refineRect, mix, easeWeights, sideBySide, cropPixels, unionBox } from './lib/frames.mjs'
import { WIDGET_DIR, SCENE_PATH, loadScene, checkAnchor, stillLayers, stillArgs, herBox, pad16x9, clipName, registerTransition, unregisterTransition, registerPose } from './lib/room-still.mjs'
import { fileURLToPath } from 'node:url'
import { roomPrompt, seqPrompt, PROMPTS_DIR } from './lib/prompts.mjs'
import { actionRegion, chooseWindow, featherMask, blendMask, FEATHER } from './lib/seq.mjs'
import { WORK_DIR, parse, number, rel, runMain, say as sayFor, fmt } from './lib/cli.mjs'

const say = sayFor('room')
export const DEFAULTS = Object.freeze({ minSsim: 0.85, minPsnr: 20, ease: 0.25, maxFps: 30 })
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
  node tools/clips/room.mjs seq-import <视频> <from> <to> [--speed 1.2] [--ease ${DEFAULTS.ease}] [--no-reverse] [--fast] [--no-register]`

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
  const fps = Math.min(info.fps, DEFAULTS.maxFps)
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
  const fps = Math.min(info.fps, DEFAULTS.maxFps)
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

export async function main(argv) {
  const [command, ...rest] = argv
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
