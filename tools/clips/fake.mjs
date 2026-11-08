#!/usr/bin/env node
/**
 * 造假片子，不花钱把两条素材链跑通（不进仓库，也别登记进 scene2.json 提交）。输出 H.264 mp4 + 一条静音音轨，像视频模型给的那样。
 *
 *   node tools/clips/fake.mjs room <from> <to> <out.mp4> [--seconds 4] [--size 1280x720] [--shift 0,0] [--zoom 1] [--end <锚点>]
 *       整间房：from 的静态画面淡到 to 的（补成 16:9 黑边）；--shift/--zoom 模拟模型轻微平移缩放，--end 换一个错的尾帧试报错
 *   node tools/clips/fake.mjs anim <名> <out.mp4> [--seconds 4] [--size 1280x720] [--shift 0,0] [--zoom 1] [--end <姿势>] [--calm]
 *       绿幕：她在首帧位置上轻轻一跳（跳到最高点换成尾帧姿势）、一个橙色方块从她身前飞过；--calm 不跳也没有方块（和姿势图一模一样，看动画和 sprite 对不对得齐）
 */
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { SPRITE_DIR, SPRITE_NAMES, animSpec } from '../../apps/widget/lib/sprites.mjs'
import { requireFfmpeg, run, pngSize } from './lib/media.mjs'
import { WIDGET_DIR, loadScene, checkAnchor, stillLayers, stillArgs, pad16x9 } from './lib/room-still.mjs'
import { GREEN, poseInGreen, scaleRgba } from './lib/anim-canvas.mjs'
import { parse, number, rel, runMain, say as sayFor } from './lib/cli.mjs'

const say = sayFor('fake')
const FPS = 24

export function parseSize(text = '1280x720') {
  const m = /^(\d+)x(\d+)$/.exec(String(text))
  if (!m) throw new Error(`--size 要写成 1280x720：${text}`)
  return { width: Number(m[1]), height: Number(m[2]) }
}
export function parseShift(text = '0,0') {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(text))
  if (!m) throw new Error(`--shift 要写成 8,-4（像素）：${text}`)
  return { dx: Number(m[1]), dy: Number(m[2]) }
}

/** 整帧缩放 zoom、平移 shift（空出来的地方填 color），再缩成输出大小。 */
export function driftFilter(width, height, { zoom = 1, dx = 0, dy = 0, color = 'black' }, size) {
  const zw = Math.round(width * zoom / 2) * 2, zh = Math.round(height * zoom / 2) * 2
  const pad = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) + Math.max(0, width - zw, height - zh)) + 2
  const x = Math.round((zw + pad * 2 - width) / 2 - dx), y = Math.round((zh + pad * 2 - height) / 2 - dy)
  return `scale=${zw}:${zh},pad=${zw + pad * 2}:${zh + pad * 2}:${pad}:${pad}:color=${color},crop=${width}:${height}:${x}:${y},scale=${size.width}:${size.height}`
}

function encode(tools, inputs, filter, seconds, out) {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
  run(tools.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y', ...inputs,
    '-f', 'lavfi', '-t', String(seconds), '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', filter, '-map', '[v]', '-map', `${inputs.filter((a) => a === '-i').length}:a`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-r', String(FPS), '-c:a', 'aac', '-shortest', out,
  ])
}

function cmdRoom(args) {
  const { values, positionals } = parse(args, { seconds: { type: 'string' }, size: { type: 'string' }, shift: { type: 'string' }, zoom: { type: 'string' }, end: { type: 'string' }, scene: { type: 'string' } })
  const [from, to, out] = positionals
  if (!from || !to || !out) throw new Error('用法：node tools/clips/fake.mjs room <from> <to> <out.mp4>')
  const T = number(values.seconds, '--seconds', { min: 1.5, max: 20, fallback: 4 })
  const size = parseSize(values.size)
  const { dx, dy } = parseShift(values.shift)
  const zoom = number(values.zoom, '--zoom', { min: 0.5, max: 2, fallback: 1 })
  const tools = requireFfmpeg()
  const scene = values.scene ? loadScene(path.resolve(values.scene)) : loadScene()
  checkAnchor(scene, from)
  checkAnchor(scene, values.end ?? to)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-fake-'))
  try {
    const pad = pad16x9(scene.width, scene.height)
    const a = path.join(tmp, 'a.png'), b = path.join(tmp, 'b.png')
    run(tools.ffmpeg, stillArgs(stillLayers(scene, from), a, { pad }))
    run(tools.ffmpeg, stillArgs(stillLayers(scene, values.end ?? to), b, { pad }))
    const drift = driftFilter(pad.width, pad.height, { zoom, dx, dy }, size)
    const filter = `[0:v]format=rgb24,fps=${FPS}[a];[1:v]format=rgb24,fps=${FPS}[b];[a][b]xfade=transition=fade:duration=${T - 1}:offset=0.5,${drift},format=yuv420p[v]`
    encode(tools, ['-loop', '1', '-t', String(T), '-i', a, '-loop', '1', '-t', String(T - 0.5), '-i', b], filter, T, out)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  say(`假片子 ${rel(path.resolve(out))}：${from} → ${values.end ?? to}，${T} 秒，${size.width}×${size.height}${dx || dy || zoom !== 1 ? `，偏了 (${dx}, ${dy})、缩放 ${zoom}` : ''}`)
  return 0
}

function cmdAnim(args) {
  const { values, positionals } = parse(args, { seconds: { type: 'string' }, size: { type: 'string' }, shift: { type: 'string' }, zoom: { type: 'string' }, end: { type: 'string' }, calm: { type: 'boolean' } })
  const [name, out] = positionals
  if (!name || !out) throw new Error('用法：node tools/clips/fake.mjs anim <名> <out.mp4>')
  const spec = animSpec(name)
  const endPose = values.end ?? spec.end
  if (!SPRITE_NAMES.includes(endPose)) throw new Error(`--end 要是姿势名：${SPRITE_NAMES.join(' / ')}`)
  const T = number(values.seconds, '--seconds', { min: 1.5, max: 20, fallback: 4 })
  const size = parseSize(values.size)
  const { dx, dy } = parseShift(values.shift)
  const zoom = number(values.zoom, '--zoom', { min: 0.5, max: 2, fallback: 1 })
  const tools = requireFfmpeg()
  const png = (pose) => path.join(WIDGET_DIR, SPRITE_DIR, `${pose}.png`)
  const place = (pose) => poseInGreen(...Object.values(pngSize(png(pose))))
  const s0 = place(spec.start), s1 = place(endPose)
  const mid = `between(t,0.5,${T - 0.5})`
  const bob = values.calm ? '0' : `${mid}*40*sin(PI*(t-0.5)/${T - 1})` // 中间往上一跳，首尾帧正好在原位
  const box = `overlay=x='700+520*(t-0.5)/${T - 1}':y=520:enable='${values.calm ? 0 : `between(t,0.6,${T - 0.6})`}'`
  const same = spec.start === endPose
  const layers = same
    ? `[1:v]${scaleRgba(s0.w, s0.h)}[p0];[bg][p0]overlay=x=${s0.x}:y='${s0.y}-${bob}':format=rgb[m]`
    : `[1:v]${scaleRgba(s0.w, s0.h)}[p0];[2:v]${scaleRgba(s1.w, s1.h)}[p1];[bg][p0]overlay=x=${s0.x}:y='${s0.y}-${bob}':enable='lt(t,${T / 2})':format=rgb[m0];[m0][p1]overlay=x=${s1.x}:y='${s1.y}-${bob}':enable='gte(t,${T / 2})':format=rgb[m]` // 跳到最高点时换姿势（不做半透明交叉淡化：真片子里她不会是半透明的）
  const filter = [
    `color=c=${GREEN.color}:s=${GREEN.width}x${GREEN.height}:r=${FPS}:d=${T}[bg]`,
    layers,
    `color=c=orange:s=90x90:r=${FPS}:d=${T}[ball]`,
    `[m][ball]${box}:format=rgb,${driftFilter(GREEN.width, GREEN.height, { zoom, dx, dy, color: GREEN.color }, size)},format=yuv420p[v]`,
  ].join(';')
  const inputs = ['-loop', '1', '-t', String(T), '-i', png(spec.start), ...(same ? [] : ['-loop', '1', '-t', String(T), '-i', png(endPose)])]
  // 输入 0 是给 -map 数音轨下标用的占位：color 源在滤镜里生成
  encode(tools, ['-f', 'lavfi', '-t', String(T), '-i', `color=c=${GREEN.color}:s=16x16:r=${FPS}`, ...inputs], filter, T, out)
  say(`假绿幕 ${rel(path.resolve(out))}：${spec.name}（${spec.start} → ${endPose}），${T} 秒，${size.width}×${size.height}${dx || dy || zoom !== 1 ? `，偏了 (${dx}, ${dy})、缩放 ${zoom}` : ''}`)
  return 0
}

export async function main(argv) {
  const [command, ...rest] = argv
  if (command === 'room') return cmdRoom(rest)
  if (command === 'anim') return cmdAnim(rest)
  console.log('用法：node tools/clips/fake.mjs room <from> <to> <out.mp4> | anim <名> <out.mp4>  [--seconds 4] [--size 1280x720] [--shift 0,0] [--zoom 1] [--end …]')
  return command ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) runMain('fake', main)
