/**
 * 跑系统自带的主体分割（subject-mask.swift）：一整段片子的帧进去，每帧一张标签图出来（subjectLabels）；
 * 再把某一帧里她那一块裁出来单独认一遍（subjectLabelsAt）。
 * 只有 macOS 上有；别的系统、没装 swiftc、编不过、跑挂了都返回 null（调用方退回按差精修），原因用 say 说一声。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const SUBJECT_SOURCE = path.join(HERE, 'subject-mask.swift')
export const SUBJECT_BIN = path.join(HERE, '..', 'work', 'bin', 'subject-mask')

/** 标签图的字节数对不对（frames 是 rgb24，labels 每像素一个字节）。 */
export function labelsMatch(frames, labels, width, height) {
  const px = width * height
  return px > 0 && frames.length % (px * 3) === 0 && labels.length === frames.length / 3
}

/**
 * @param {{ frames: Buffer, width: number, height: number, say?: (s: string) => void, platform?: string, bin?: string, source?: string, spawn?: typeof spawnSync }} o
 * @returns {Buffer | null} 每帧 width×height 个字节：0 = 背景，n = 第 n 个主体
 */
export function subjectLabels({ frames, width, height, say = () => {}, platform = process.platform, bin = SUBJECT_BIN, source = SUBJECT_SOURCE, spawn = spawnSync }) {
  if (platform !== 'darwin') { say('主体分割：只有 macOS 上有（系统自带的模型），这次按差精修'); return null }
  const stale = !fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(source).mtimeMs
  if (stale) {
    fs.mkdirSync(path.dirname(bin), { recursive: true })
    const c = spawn('swiftc', ['-O', source, '-o', bin], { encoding: 'utf8' })
    if (c.error || c.status !== 0) { say(`主体分割：swiftc 编不出来（${c.error?.message ?? String(c.stderr).trim().split('\n').pop()}），这次按差精修`); return null }
  }
  const r = spawn(bin, [String(width), String(height)], { input: frames, maxBuffer: frames.length })
  if (r.error || r.status !== 0) { say(`主体分割：跑挂了（${r.error?.message ?? `退出码 ${r.status}`}），这次按差精修`); return null }
  if (!labelsMatch(frames, r.stdout, width, height)) { say(`主体分割：出来的大小不对（${r.stdout.length} 字节），这次按差精修`); return null }
  return r.stdout
}

/**
 * 把一帧里的一块（box，含两头）裁出来单独认一遍：她在整幅画面里太小，模型会漏掉举起来的手臂、呆毛；裁出来她占满画面，就认全了。
 * 要先跑过 subjectLabels（小工具已经编好）。跑不了返回 null。
 * @param {{ frame: Buffer | Uint8Array, width: number, height: number, box: { x0: number, y0: number, x1: number, y1: number }, bin?: string, spawn?: typeof spawnSync }} o frame 是 rgb24
 * @returns {Uint8Array | null} 整幅大小的标签图（box 以外是 0）
 */
export function subjectLabelsAt({ frame, width, height, box, bin = SUBJECT_BIN, spawn = spawnSync }) {
  const x0 = Math.max(0, box.x0), y0 = Math.max(0, box.y0), x1 = Math.min(width - 1, box.x1), y1 = Math.min(height - 1, box.y1)
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1
  if (cw < 8 || ch < 8) return null
  const crop = Buffer.alloc(cw * ch * 3)
  for (let y = 0; y < ch; y++) {
    const from = ((y0 + y) * width + x0) * 3
    crop.set(frame.subarray(from, from + cw * 3), y * cw * 3)
  }
  const r = spawn(bin, [String(cw), String(ch)], { input: crop, maxBuffer: Math.max(1 << 20, crop.length) })
  if (r.error || r.status !== 0 || !r.stdout || r.stdout.length !== cw * ch) return null
  const out = new Uint8Array(width * height)
  for (let y = 0; y < ch; y++) out.set(r.stdout.subarray(y * cw, (y + 1) * cw), (y0 + y) * width + x0)
  return out
}
