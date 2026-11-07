#!/usr/bin/env node
/**
 * 挂件动画工具：AI 拍的 16:9 绿幕视频 → 抠像 → VP9 带透明通道的 WebM（480×600，无音轨）→ apps/widget/assets/anim/<名>.webm。
 * 挂件（renderer.js）有这个文件就播，没有就用 sprite；名字和首尾帧约定见 apps/widget/lib/sprites.mjs。只用 Node 标准库 + ffmpeg。
 *
 *   node tools/clips/anim.mjs list                     每个动画名：首尾帧是哪个姿势、有没有文件
 *   node tools/clips/anim.mjs prep <名>                画首帧/尾帧绿幕图（她按挂件上的样子站好）+ 提示词，到 tools/clips/work/anim-<名>/
 *   node tools/clips/anim.mjs import <视频> <名>        抠绿幕 → 对齐到首帧图 → 核对首尾帧 → 头尾渐变到姿势图 → VP9 alpha
 *        [--min-ssim 0.85] [--min-psnr 20] [--ease 0.25] [--hue 70-170] [--fast] [--out <webm>] [--work <目录>]
 *   node tools/clips/anim.mjs remove <名>              删掉这段动画（挂件回到 sprite）
 *
 * 抠像改写自 PC2005-cloud/dsh-pet（MIT）的 scripts/chroma_step02.py（HSV 色相判背景），对齐的做法参考它的 normalize_step03.py
 * （按身高缩放、脚底和水平中位数对齐），透明通道检查参考 check_alpha.py。dsh-pet 用 numpy，这里用 JS 逐像素算，不要额外依赖。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ANIM_CANVAS, ANIM_DIR, SPRITE_DIR, animSpec, animNames } from '../../apps/widget/lib/sprites.mjs'
import { requireFfmpeg, probe, run, readRaw, writePng, pngSize, compareRaw, edgeFrames, streamFrames, vp9Args } from './lib/media.mjs'
import { chromaKey, chromaKeyFrame, sampleBackground, KEY_DEFAULTS, alphaBox, touchedEdges, overBackground, toGray, searchRect, rectCost, mix, easeWeights, sideBySide, cropPixels, unionBox, frameRanges } from './lib/frames.mjs'
import { GREEN, CANVAS_IN_GREEN, canvasCrop, correctCrop, pasteRgba, greenArgs, poseRawArgs, animDecodeFilter } from './lib/anim-canvas.mjs'
import { animPrompt } from './lib/prompts.mjs'
import { WORK_DIR, parse, number, rel, runMain, say as sayFor, fmt } from './lib/cli.mjs'
import { WIDGET_DIR } from './lib/room-still.mjs'

const say = sayFor('anim')
export const DEFAULTS = Object.freeze({ minSsim: 0.85, minPsnr: 20, ease: 0.25, maxFps: 30, minGreen: 0.9 })
/** 位置/大小纠正：按轮廓粗纠正只在差得明显时做（轮廓会被压缩噪声带偏一两个像素），再多就是生成得不对，不硬拧。 */
export const MAX_FIX = Object.freeze({ scale: 0.25, shift: 80 })
export const ROUGH_FIX = Object.freeze({ scale: 0.02, shift: 3 })
/** 核对时缩到一半再比：比的是“是不是同一个样子”，不是清晰度（720p 的视频放大到画布会发糊）。 */
const COMPARE_SCALE = 0.5
const GRAY = [128, 128, 128]
const { width: CW, height: CH } = ANIM_CANVAS
const CANVAS_SCALE = CANVAS_IN_GREEN.scale

const USAGE = `用法：
  node tools/clips/anim.mjs list
  node tools/clips/anim.mjs prep <名>
  node tools/clips/anim.mjs import <视频> <名> [--min-ssim ${DEFAULTS.minSsim}] [--min-psnr ${DEFAULTS.minPsnr}] [--ease ${DEFAULTS.ease}] [--hue 70-170] [--fast]
  node tools/clips/anim.mjs remove <名>
名字：${animNames().join(' / ')}`

const spritePng = (pose) => path.join(WIDGET_DIR, SPRITE_DIR, `${pose}.png`)
const animFile = (name) => path.join(WIDGET_DIR, ANIM_DIR, `${name}.webm`)

/** 姿势在画布里的样子（rgba 480×600，和挂件上一样）。 */
export function canvasRef(tools, pose) {
  const file = spritePng(pose)
  const { rect, args } = poseRawArgs(file, pngSize(file))
  const img = run(tools.ffmpeg, args).stdout
  return pasteRgba(Buffer.alloc(CW * CH * 4), CW, CH, img, rect.w, rect.h, rect.x, rect.y)
}

/** "70-170" → { hueMin, hueMax }。 */
export function parseHue(text) {
  if (text == null) return {}
  const m = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(String(text))
  if (!m || Number(m[1]) >= Number(m[2]) || Number(m[2]) > 360) throw new Error(`--hue 要写成 70-170 这样（绿色色相范围，度）：${text}`)
  return { hueMin: Number(m[1]), hueMax: Number(m[2]) }
}

/** 整帧边上一圈有多少是绿幕（抠掉了）：不到九成就不是绿幕视频。 */
export function greenRatio(rgba, width, height, strip) {
  let green = 0, total = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y >= strip && y < height - strip && x >= strip && x < width - strip) continue
      total++
      if (rgba[(y * width + x) * 4 + 3] < 13) green++
    }
  }
  return total ? green / total : 0
}

/** 抠好的一帧和姿势图比：都垫灰底，只比她那块（两边不透明区域的并集，放宽 8 像素），不让大片空白把分数抬高。 */
function compareRef(tools, label, pose, keyed, ref) {
  const box = unionBox(alphaBox(keyed, CW, CH), alphaBox(ref, CW, CH), 8) ?? { x1: 0, y1: 0, x2: CW - 1, y2: CH - 1 }
  const a = cropPixels(overBackground(keyed, CW, CH, GRAY), CW, CH, box)
  const b = cropPixels(overBackground(ref, CW, CH, GRAY), CW, CH, box)
  return { label, pose, ...compareRaw(tools, a.buf, b.buf, a.width, a.height, { scale: COMPARE_SCALE }) }
}

export function judge(checks, { minSsim, minPsnr }) {
  return checks.filter((c) => c.ssim < minSsim || c.psnr < minPsnr).map((c) => `${c.label}对不上 ${c.pose}.png：SSIM ${fmt(c.ssim)}（要 ≥ ${minSsim}）、PSNR ${fmt(c.psnr, 1)} dB（要 ≥ ${minPsnr}）`)
}

async function cmdImport(args) {
  const { values, positionals } = parse(args, {
    'min-ssim': { type: 'string' }, 'min-psnr': { type: 'string' }, ease: { type: 'string' }, hue: { type: 'string' },
    fast: { type: 'boolean' }, out: { type: 'string' }, work: { type: 'string' },
  })
  const [video, name] = positionals
  if (!video || !name) throw new Error(`import 要两个参数：视频、动画名\n${USAGE}`)
  const spec = animSpec(name)
  const limits = {
    minSsim: number(values['min-ssim'], '--min-ssim', { min: 0, max: 1, fallback: DEFAULTS.minSsim }),
    minPsnr: number(values['min-psnr'], '--min-psnr', { min: 0, max: 100, fallback: DEFAULTS.minPsnr }),
  }
  const ease = number(values.ease, '--ease', { min: 0, max: 2, fallback: DEFAULTS.ease })
  let key = { ...KEY_DEFAULTS, ...parseHue(values.hue) }
  const tools = requireFfmpeg()
  const out = path.resolve(values.out ?? animFile(spec.name))
  const work = path.resolve(values.work ?? path.join(WORK_DIR, `anim-${spec.name}`))
  fs.mkdirSync(work, { recursive: true })

  const info = probe(tools, video)
  const aspect = info.width / info.height
  if (Math.abs(aspect / (16 / 9) - 1) > 0.03) throw new Error(`视频要是 16:9（收到 ${info.width}×${info.height}）：首帧图是 16:9 的绿幕图，生成时选 16:9`)
  const fps = Math.min(info.fps, DEFAULTS.maxFps)
  say(`视频 ${info.width}×${info.height}、${fmt(info.fps, 2)} fps、${fmt(info.duration ?? NaN, 2)} 秒${info.hasAudio ? '，有音轨（会去掉）' : ''}；${spec.loop ? '循环段' : '一次性段'}，首帧 ${spec.start}.png、尾帧 ${spec.end}.png`)
  const refStart = canvasRef(tools, spec.start)
  const refEnd = spec.end === spec.start ? refStart : canvasRef(tools, spec.end)

  // 是不是绿幕：首帧整个画面缩小了抠一遍，看边上一圈
  const small = readRaw(tools, video, { vf: 'scale=480:270:flags=area,format=rgb24' })
  const bg = sampleBackground(small, 480, 270, 16)
  if (bg) key = { ...key, bg }
  const green = greenRatio(chromaKey(small, 480, 270, key), 480, 270, 16)
  if (!bg || green < DEFAULTS.minGreen) throw new Error(`视频边上只有 ${Math.round(green * 100)}% 是绿幕：要纯绿（#00FF00）背景，生成时把首帧绿幕图传进去，或者用 --hue 调绿色的范围`)
  say(`绿幕颜色 rgb(${bg.join(', ')})，边上 ${Math.round(green * 100)}% 是绿的`)

  // 对齐：先按轮廓（身高、脚底、水平中位数）粗纠正明显的缩放/平移，再拿整张图在亚像素上找最像的位置
  const base = canvasCrop()
  let crop = base
  const refBox = alphaBox(refStart, CW, CH)
  const firstKeyed = chromaKeyFrame(readRaw(tools, video, { vf: animDecodeFilter(crop, info) }), CW, CH, key)
  const videoBox = alphaBox(firstKeyed, CW, CH)
  if (!videoBox) throw new Error('首帧里抠完什么都不剩：画面里没有她？')
  const fix = correctCrop(crop, videoBox, refBox)
  if (Math.abs(fix.scale - 1) > MAX_FIX.scale || Math.abs(fix.dx) > MAX_FIX.shift || Math.abs(fix.dy) > MAX_FIX.shift) {
    throw new Error(`首帧里她的大小/位置和首帧图差太多（大小 ${fmt(fix.scale, 2)} 倍、偏了 ${fix.dx}, ${fix.dy} 像素）：生成时要用 first.png 当首帧，人物别缩放、别挪`)
  }
  if (Math.abs(fix.scale - 1) >= ROUGH_FIX.scale || Math.abs(fix.dx) >= ROUGH_FIX.shift || Math.abs(fix.dy) >= ROUGH_FIX.shift) crop = fix.crop
  const greenFull = chromaKey(readRaw(tools, video, { vf: `scale=${GREEN.width}:${GREEN.height}:flags=lanczos,format=rgb24` }), GREEN.width, GREEN.height, key)
  const img = toGray(overBackground(greenFull, GREEN.width, GREEN.height, GRAY), GREEN.width, GREEN.height)
  const refGray = toGray(overBackground(refStart, CW, CH, GRAY), CW, CH)
  const coarse = searchRect(refGray, CW, CH, img, GREEN.width, GREEN.height, crop, { scaleSpan: 0.02, scaleStep: 0.005, shiftSpan: 5, shiftStep: 1, sampleStep: 2, base })
  const fine = searchRect(refGray, CW, CH, img, GREEN.width, GREEN.height, coarse, { scaleSpan: 0.005, scaleStep: 0.00125, shiftSpan: 1, shiftStep: 0.25, sampleStep: 2, base })
  if (fine.cost < rectCost(refGray, CW, CH, img, GREEN.width, GREEN.height, crop, 2) * 0.97) crop = fine // 明显更像才挪，免得追着噪声跑
  const dx = (crop.x + crop.w / 2 - (base.x + base.w / 2)) / CANVAS_SCALE, dy = (crop.y + crop.h - (base.y + base.h)) / CANVAS_SCALE
  if (crop === base) say('对齐：位置和大小和首帧图一致')
  else say(`对齐：首帧里她${crop.w > base.w ? '大' : '小'}了 ${fmt(crop.w / base.w)} 倍、偏了 (${fmt(dx, 1)}, ${fmt(dy, 1)}) 画布像素，已纠正`)
  const vf = animDecodeFilter(crop, info, { fps })

  // 核对首尾帧（编码之前）
  const edges = edgeFrames(tools, video, { frameBytes: CW * CH * 3, vf })
  const keyedFirst = chromaKeyFrame(edges.first, CW, CH, key), keyedLast = chromaKeyFrame(edges.last, CW, CH, key)
  const checks = [compareRef(tools, '首帧', spec.start, keyedFirst, refStart), compareRef(tools, '尾帧', spec.end, keyedLast, refEnd)]
  for (const c of checks) say(`${c.label} vs ${c.pose}.png：SSIM ${fmt(c.ssim)}、PSNR ${fmt(c.psnr, 1)} dB`)
  if (spec.loop) {
    const seam = compareRef(tools, '尾帧', '首帧', keyedLast, keyedFirst)
    say(`循环接缝（首帧 vs 尾帧）：SSIM ${fmt(seam.ssim)}`)
  }
  const problems = judge(checks, limits)
  if (problems.length) {
    const files = []
    for (const [label, keyed, ref, file] of [['首帧', keyedFirst, refStart, 'check-first.png'], ['尾帧', keyedLast, refEnd, 'check-last.png']]) {
      if (!problems.some((p) => p.startsWith(label))) continue
      writePng(tools, path.join(work, file), sideBySide(overBackground(ref, CW, CH, GRAY), overBackground(keyed, CW, CH, GRAY), CW, CH), CW * 2, CH)
      files.push(rel(path.join(work, file)))
    }
    throw new Error(`${problems.join('；')}。\n左边姿势图、右边视频（抠完垫灰底）的对比图：${files.join('、')}\n（首帧不对：生成时首帧图没传对或模型改了样子；尾帧不对：用支持“尾帧”的模式重新生成${spec.loop ? '，循环段首尾两张传同一张图' : ''}。确实只差一点可以放宽 --min-ssim / --min-psnr）`)
  }

  // 抠像 + 头尾渐变到姿势图 + 编码（VP9 alpha）
  const easeFrames = Math.round(ease * fps)
  const tmp = `${out}.part.webm`
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const held = []
  const edgesHit = new Map()
  const blend = (f, i, total) => {
    const w = easeWeights(i, total ?? Infinity, easeFrames)
    let frame = f
    if (w.head > 0) frame = mix(frame, refStart, w.head, 4)
    if (w.tail > 0) frame = mix(frame, refEnd, w.tail, 4)
    return frame
  }
  say(`抠像、编码 VP9 alpha（${values.fast ? '快速' : '正常'}画质）…`)
  const total = await streamFrames(tools, {
    decodeArgs: ['-i', video, '-an', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    frameBytes: CW * CH * 3,
    encodeArgs: vp9Args({ input: '-', width: CW, height: CH, fps, pixFmt: 'rgba', alpha: true, crf: 28, fast: values.fast, out: tmp }),
    transform: (frame, i) => {
      const keyed = chromaKeyFrame(frame, CW, CH, key) // 每帧按自己边上的绿抠：有的模型中途会把绿幕压暗
      for (const side of touchedEdges(alphaBox(keyed, CW, CH), CW, CH, 2)) edgesHit.set(side, [...(edgesHit.get(side) ?? []), i])
      held.push({ frame: keyed, i })
      return held.length > easeFrames ? (({ frame: f, i: j }) => blend(f, j))(held.shift()) : null
    },
    finish: (count) => held.splice(0).map(({ frame, i }) => blend(frame, i, count)),
  })

  // 成品检查：透明通道真的在、首尾帧和姿势图一致、规格对
  const encoded = probe(tools, tmp)
  if (encoded.hasAudio || encoded.codec !== 'vp9' || encoded.width !== CW || encoded.height !== CH) throw new Error(`编出来的不对：${encoded.codec} ${encoded.width}×${encoded.height}${encoded.hasAudio ? ' 有音轨' : ''}`)
  const done = edgeFrames(tools, tmp, { frameBytes: CW * CH * 4, pixFmt: 'rgba', alpha: true })
  let aMin = 255, aMax = 0
  for (let p = 3; p < done.first.length; p += 4) { if (done.first[p] < aMin) aMin = done.first[p]; if (done.first[p] > aMax) aMax = done.first[p] }
  if (!(aMax > 200 && aMin < 100)) throw new Error(`编出来的透明通道丢了（alpha ${aMin}–${aMax}）`)
  const finalFirst = compareRef(tools, '首帧', spec.start, done.first, refStart), finalLast = compareRef(tools, '尾帧', spec.end, done.last, refEnd)
  fs.renameSync(tmp, out)
  say(`成品 ${rel(out)}：${total} 帧、${(total / fps).toFixed(2)} 秒、${(fs.statSync(out).size / 1e6).toFixed(2)} MB；首帧 SSIM ${fmt(finalFirst.ssim)}、尾帧 SSIM ${fmt(finalLast.ssim)}`)
  for (const [side, frames] of edgesHit) say(`注意：第 ${frameRanges(frames)} 帧她碰到了画布${side}，挂件上会被切掉一点（画布是挂件人物那块再往上多 50px）`)
  say(`看效果：cd apps/widget && npm start（--state=sleep 之类锁定状态；小动作在开发者工具里 roomDemo.idleAction('${spec.kind === 'action' ? spec.name.slice(5) : 'stretch'}')）`)
  return 0
}

function cmdPrep(args) {
  const { values, positionals } = parse(args, { out: { type: 'string' } })
  const [name] = positionals
  if (!name) throw new Error(`prep 要一个参数：动画名\n${USAGE}`)
  const spec = animSpec(name)
  const tools = requireFfmpeg()
  const dir = path.resolve(values.out ?? path.join(WORK_DIR, `anim-${spec.name}`))
  fs.mkdirSync(dir, { recursive: true })
  for (const [file, pose] of [['first.png', spec.start], ['last.png', spec.end]]) {
    run(tools.ffmpeg, greenArgs(spritePng(pose), pngSize(spritePng(pose)), path.join(dir, file)))
    writePng(tools, path.join(dir, file.replace('.png', '-ref.png')), canvasRef(tools, pose), CW, CH, 'rgba')
  }
  const prompt = animPrompt(spec)
  fs.writeFileSync(path.join(dir, 'prompt.md'), prompt.text)
  say(`导出到 ${rel(dir)}/：first.png、last.png（${GREEN.width}×${GREEN.height} 绿幕，传给视频模型）、first-ref.png / last-ref.png（挂件上的样子，核对用）、prompt.md`)
  say(spec.loop ? '循环段：首帧、尾帧传同一张图（first.png）' : `首帧 ${spec.start}、尾帧 ${spec.end}`)
  for (const note of prompt.notes) say(`备注：${note}`)
  say(`生成好以后：node tools/clips/anim.mjs import <视频.mp4> ${spec.name}`)
  return 0
}

function cmdRemove(args) {
  const { positionals } = parse(args, {})
  const [name] = positionals
  if (!name) throw new Error(`remove 要一个参数：动画名\n${USAGE}`)
  const file = animFile(animSpec(name).name)
  if (!fs.existsSync(file)) throw new Error(`没有 ${rel(file)}`)
  fs.rmSync(file)
  say(`删掉了 ${rel(file)}，挂件这个姿势回到 sprite`)
  return 0
}

function cmdList() {
  for (const name of animNames()) {
    const spec = animSpec(name)
    const file = animFile(name)
    const kind = { loop: '循环', in: '进场', out: '退场', action: '小动作' }[spec.kind]
    say(`${name.padEnd(13)} ${kind}  ${spec.start} → ${spec.end}  ${fs.existsSync(file) ? `有（${(fs.statSync(file).size / 1e6).toFixed(2)} MB）` : '—'}`)
  }
  return 0
}

export async function main(argv) {
  const [command, ...rest] = argv
  if (command === 'import') return cmdImport(rest)
  if (command === 'prep') return cmdPrep(rest)
  if (command === 'remove') return cmdRemove(rest)
  if (command === 'list') return cmdList(rest)
  console.log(USAGE)
  return command && command !== 'help' && command !== '--help' ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) runMain('anim', main)
