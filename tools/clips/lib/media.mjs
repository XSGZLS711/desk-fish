/**
 * ffmpeg / ffprobe 的薄封装：找程序、探测视频、按帧读写原始像素、算 SSIM/PSNR。只用 Node 标准库。
 * room.mjs、anim.mjs、fake.mjs 共用；解析 ffmpeg 输出的纯函数（parseSsim / parsePsnr / parseRate）tests/clips.test.mjs 直接测。
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CANDIDATES = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg']

/** 找 ffmpeg：环境变量 FFMPEG > PATH 里的 ffmpeg > Homebrew 的常见位置。找不到返回 null。 */
export function findFfmpeg(env = process.env, candidates = CANDIDATES) {
  const tries = [env.FFMPEG, 'ffmpeg', ...candidates].filter(Boolean)
  for (const bin of tries) {
    const r = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8', env })
    if (r.status === 0) {
      const probe = path.isAbsolute(bin) ? path.join(path.dirname(bin), 'ffprobe') : 'ffprobe'
      return { ffmpeg: bin, ffprobe: env.FFPROBE || probe }
    }
  }
  return null
}

/** 和 findFfmpeg 一样，找不到就抛中文错误。 */
export function requireFfmpeg(env = process.env, candidates = CANDIDATES) {
  const found = findFfmpeg(env, candidates)
  if (!found) throw new Error('找不到 ffmpeg：Mac 上 brew install ffmpeg，或者设环境变量 FFMPEG=/path/to/ffmpeg')
  return found
}

/** 同步跑 ffmpeg/ffprobe，失败时把最后几行 stderr 放进错误里。 */
export function run(bin, args, { input, maxBuffer = 1 << 30 } = {}) {
  const r = spawnSync(bin, args, { input, maxBuffer })
  if (r.error) throw new Error(`${path.basename(bin)} 起不来：${r.error.message}`)
  if (r.status !== 0) {
    const tail = String(r.stderr ?? '').trim().split('\n').slice(-6).join('\n')
    throw new Error(`${path.basename(bin)} 出错了（退出码 ${r.status}）：\n${tail}`)
  }
  return { stdout: r.stdout, stderr: String(r.stderr ?? '') }
}

/** "30000/1001" → 29.97；"0/0" 之类 → null。 */
export function parseRate(text) {
  const m = /^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(String(text ?? '').trim())
  if (!m) return null
  const value = Number(m[1]) / (m[2] ? Number(m[2]) : 1)
  return Number.isFinite(value) && value > 0 ? value : null
}

/**
 * 探测视频：尺寸、帧率、时长、有没有音轨、编码、色彩标记。
 * @returns {{ width: number, height: number, fps: number, duration: number, codec: string, hasAudio: boolean, color: object, alphaMode: string|null }}
 */
export function probe(tools, file) {
  if (!fs.existsSync(file)) throw new Error(`没有这个文件：${file}`)
  const { stdout } = run(tools.ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file])
  let info
  try { info = JSON.parse(String(stdout)) } catch { throw new Error(`ffprobe 读不懂 ${file}`) }
  const v = (info.streams ?? []).find((s) => s.codec_type === 'video')
  if (!v) throw new Error(`${path.basename(file)} 里没有视频流`)
  const fps = parseRate(v.avg_frame_rate) ?? parseRate(v.r_frame_rate) ?? 24
  const duration = Number(v.duration ?? info.format?.duration)
  return {
    width: Number(v.width), height: Number(v.height), fps, duration: Number.isFinite(duration) ? duration : null,
    codec: v.codec_name, hasAudio: (info.streams ?? []).some((s) => s.codec_type === 'audio'),
    color: { space: v.color_space ?? 'unknown', transfer: v.color_transfer ?? 'unknown', primaries: v.color_primaries ?? 'unknown', range: v.color_range ?? 'unknown' },
    alphaMode: v.tags?.alpha_mode ?? v.tags?.ALPHA_MODE ?? null,
  }
}

/** 读 PNG 的宽高（IHDR），不解码。 */
export function pngSize(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(24)
    fs.readSync(fd, head, 0, 24, 0)
    if (head.readUInt32BE(0) !== 0x89504e47 || head.toString('ascii', 12, 16) !== 'IHDR') throw new Error(`不是 PNG：${file}`)
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
  } finally { fs.closeSync(fd) }
}

/** 把图片 / 视频的前 n 帧解成原始像素（-vf 可选）。小图用，整段视频用 streamFrames。 */
export function readRaw(tools, file, { vf, pixFmt = 'rgb24', frames = 1, decoder } = {}) {
  const args = ['-hide_banner', '-loglevel', 'error', ...(decoder ? ['-c:v', decoder] : []), '-i', file]
  if (vf) args.push('-vf', vf)
  args.push('-frames:v', String(frames), '-f', 'rawvideo', '-pix_fmt', pixFmt, '-')
  return run(tools.ffmpeg, args).stdout
}

/** 原始像素写成 PNG（看对比图、导出首尾帧用）。 */
export function writePng(tools, file, buf, width, height, pixFmt = 'rgb24') {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', pixFmt, '-s', `${width}x${height}`, '-i', '-', '-frames:v', '1', file], { input: buf })
}

/** 从 ffmpeg 的 ssim 滤镜输出里取 All 的值。 */
export function parseSsim(stderr) {
  const m = /SSIM [^\n]*All:([\d.]+|inf)/.exec(String(stderr))
  if (!m) return null
  return m[1] === 'inf' ? 1 : Number(m[1])
}
/** 从 ffmpeg 的 psnr 滤镜输出里取 average（dB）；两张图完全一样时是 inf。 */
export function parsePsnr(stderr) {
  const m = /PSNR [^\n]*average:([\d.]+|inf)/.exec(String(stderr))
  if (!m) return null
  return m[1] === 'inf' ? Infinity : Number(m[1])
}

/**
 * 两张同尺寸的 rgb24 原始帧比相似度：ffmpeg 的 ssim + psnr 滤镜。
 * scale < 1 时两张先一起缩小再比：AI 视频多半只有 720p，放大回来发糊，糊不算“画面不对”。
 * @returns {{ ssim: number, psnr: number }}
 */
export function compareRaw(tools, a, b, width, height, { scale = 1 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-clips-'))
  try {
    const fa = path.join(dir, 'a.rgb'), fb = path.join(dir, 'b.rgb')
    fs.writeFileSync(fa, a)
    fs.writeFileSync(fb, b)
    const input = (f) => ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', f]
    const sw = Math.max(8, Math.round(width * scale / 2) * 2), sh = Math.max(8, Math.round(height * scale / 2) * 2)
    const shrink = (i, label) => (scale < 1 ? `[${i}]scale=${sw}:${sh}:flags=area[${label}]` : `[${i}]null[${label}]`)
    const { stderr } = run(tools.ffmpeg, [
      '-hide_banner', ...input(fa), ...input(fb),
      '-lavfi', `${shrink('0', 'a')};${shrink('1', 'b')};[a]split[a0][a1];[b]split[b0][b1];[a0][b0]ssim;[a1][b1]psnr`, '-f', 'null', '-',
    ])
    const ssim = parseSsim(stderr), psnr = parsePsnr(stderr)
    if (ssim == null || psnr == null) throw new Error(`ffmpeg 没算出 SSIM/PSNR：\n${stderr.trim().split('\n').slice(-4).join('\n')}`)
    return { ssim, psnr }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

/**
 * 按帧流式处理一段视频：解码（ffmpeg → 原始帧）→ transform（JS 里改像素）→ 编码（原始帧 → ffmpeg）。
 * transform(frame, index) 返回要写出去的帧（Buffer）或帧数组；finish() 在读完后调用，返回最后还要写出去的帧（例如留着做尾部过渡的几帧）。
 * @param {{ decodeArgs: string[], frameBytes: number, encodeArgs: string[], transform: Function, finish?: Function }} options
 * @returns {Promise<number>} 读到的帧数
 */
export async function streamFrames(tools, { decodeArgs, frameBytes, encodeArgs, transform, finish }) {
  const dec = spawn(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', ...decodeArgs], { stdio: ['ignore', 'pipe', 'pipe'] })
  const enc = spawn(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...encodeArgs], { stdio: ['pipe', 'ignore', 'pipe'] })
  let decErr = '', encErr = ''
  dec.stderr.on('data', (d) => { decErr += d })
  enc.stderr.on('data', (d) => { encErr += d })
  const encDone = new Promise((resolve) => enc.on('close', resolve))
  const decDone = new Promise((resolve) => dec.on('close', resolve))
  let encBroken = null
  enc.stdin.on('error', (err) => { encBroken = err })
  const write = async (buf) => {
    if (encBroken) return
    if (enc.stdin.write(buf)) return
    await new Promise((resolve) => {
      const done = () => { enc.stdin.off('drain', done); enc.off('close', done); resolve() }
      enc.stdin.on('drain', done)
      enc.on('close', done)
    })
  }
  const emit = async (out) => { for (const f of [out].flat()) if (f) await write(f) }
  let pending = Buffer.alloc(0)
  let index = 0
  for await (const chunk of dec.stdout) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk
    while (pending.length >= frameBytes) {
      const frame = Buffer.from(pending.subarray(0, frameBytes))
      pending = pending.subarray(frameBytes)
      await emit(await transform(frame, index++))
    }
  }
  const decCode = await decDone
  if (decCode !== 0) { enc.stdin.destroy(); await encDone; throw new Error(`解码出错了：\n${decErr.trim().split('\n').slice(-4).join('\n')}`) }
  if (finish) await emit(await finish(index))
  enc.stdin.end()
  const encCode = await encDone
  if (encCode !== 0 || encBroken) throw new Error(`编码出错了：\n${(encErr || String(encBroken?.message ?? '')).trim().split('\n').slice(-4).join('\n')}`)
  return index
}

/**
 * VP9 编码参数（WebM、无音轨），带上和 PNG 对得上的色彩标记（BT.709 矩阵/原色、sRGB 传递函数、limited range；
 * 不带的话 Electron 里比 PNG 亮一截，见 docs/widget.md「过渡片」）。alpha 为真时编 yuva420p（VP9 透明通道）。
 */
export function vp9Args({ input, width, height, fps, pixFmt = 'rgb24', alpha = false, crf = 30, fast = false, out }) {
  const fmt = alpha ? 'yuva420p' : 'yuv420p'
  return [
    '-f', 'rawvideo', '-pix_fmt', pixFmt, '-s', `${width}x${height}`, '-framerate', String(fps), '-i', input,
    '-vf', `scale=out_color_matrix=bt709:out_range=tv,format=${fmt},setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709:range=tv`,
    '-c:v', 'libvpx-vp9', '-pix_fmt', fmt, '-crf', String(crf), '-b:v', '0', '-row-mt', '1',
    '-deadline', fast ? 'realtime' : 'good', '-cpu-used', fast ? '8' : '2',
    ...(alpha ? ['-auto-alt-ref', '0', '-metadata:s:v:0', 'alpha_mode=1'] : []),
    '-an', '-f', 'webm', out,
  ]
}

/**
 * 反应片「姿势 → 高点 → 倒回姿势」的滤镜：留到第 peak 帧（含），再把前 peak 帧倒过来接上，高点之后原片剩下的不要。
 * 烘成一段顺着放的片子，房间页就不用一格格把 currentTime 往回拨（VP9 只有开头一个关键帧，每次往回 seek 都要从头重解，机器一慢画面就定住、最后跳回首帧）。
 */
export function mirrorFilter(peak) {
  if (!Number.isInteger(peak) || peak < 1) throw new Error(`高点帧要是 ≥ 1 的整数：${peak}`)
  return `trim=end_frame=${peak + 1},setpts=PTS-STARTPTS,split[a][b];[b]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[a][r]concat=n=2:v=1:a=0,format=rgba`
}
/** mirrorFilter 烘出来的帧数：去（含高点）peak + 1 帧，回 peak 帧。 */
export const mirrorFrames = (peak) => 2 * peak + 1

/**
 * 「伸手去 → 停一下 → 收回」的片子怎么拼（按台灯）：原片只有去程，而且开头她常常愣一会儿才动。
 * 留第 0 帧（就是姿势图）→ 跳到第 start 帧接着放到第 peak 帧（手到位）→ 第 peak 帧重复 hold 次 → 把去程倒过来放回第 start 帧 → 第 0 帧。
 * 跳过去的那几帧不是硬切：去程开头 ease 帧（回程结尾同样）往第 0 帧混一点（toStill 是混进去的比例），接缝看不出来。
 * @returns {{ frames: { src: number, toStill: number }[], cue: number }} cue = 手刚到位那一帧在新片子里的序号（切灯用）
 */
export function pressPlan({ start, peak, hold = 0, ease = 0 }) {
  for (const [name, v] of [['start', start], ['peak', peak], ['hold', hold], ['ease', ease]]) {
    if (!Number.isInteger(v) || v < 0) throw new Error(`${name} 要是 ≥ 0 的整数：${v}`)
  }
  const first = Math.max(1, start)
  if (peak < first) throw new Error(`到位帧（${peak}）要在开始动的那一帧（${first}）之后`)
  const go = []
  for (let k = first; k <= peak; k++) {
    const j = k - first
    go.push({ src: k, toStill: first > 1 && j < ease ? 1 - (j + 1) / (ease + 1) : 0 })
  }
  const frames = [{ src: 0, toStill: 0 }, ...go]
  for (let i = 0; i < hold; i++) frames.push({ src: peak, toStill: 0 })
  for (let i = go.length - 2; i >= 0; i--) frames.push(go[i])
  frames.push({ src: 0, toStill: 0 })
  return { frames, cue: go.length }
}

/**
 * 她从第几帧开始动：dists[k] = 第 k 帧和「还没动时的那一帧」差多少（from = 那一帧的序号；片子开头几帧是往姿势图渐变的，要拿渐变完的第一帧来比，
 * 拿第 0 帧比的话视频和姿势图本来就有的色差会被当成动了）。差到「到位时的差」的 frac 倍算开始动了，再往前让 lead 帧（动作的起势别剪掉）。
 * 一直没动（到位时都没差）→ 1。
 */
export function motionStart(dists, peak, { frac = 0.12, lead = 0, from = 0 } = {}) {
  const top = dists[peak] ?? 0
  if (!(top > 0)) return 1
  let k = Math.max(1, from + 1)
  while (k < peak && dists[k] < top * frac) k++
  return Math.max(1, k - lead)
}

/**
 * 解码 / 重采样用的帧率。即梦网页「下载」拿到的 mp4 是 24 帧 / 秒的画面放在 1/60 秒的时间格上，平均帧率算出来是 24.12 这种数；
 * 直接拿它重采样，片子后半段每隔一帧就是重复帧、同时丢掉一帧真的（看起来一顿一顿，2026-11-11 巡检发现）。离整数不到半帧就取整。
 */
export function steadyFps(fps) {
  const r = Math.round(fps)
  return r >= 1 && Math.abs(fps - r) < 0.5 ? r : fps
}

/** 编好的视频的首帧和尾帧（alpha 时用 libvpx 解码才保留透明通道）。尾帧：从最后一秒开始解，取最后一整帧。 */
export function edgeFrames(tools, file, { frameBytes, vf, pixFmt = 'rgb24', alpha = false } = {}) {
  const decoder = alpha ? ['-c:v', 'libvpx-vp9'] : []
  const filter = vf ? ['-vf', vf] : []
  const raw = (pre, post) => run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', ...pre, ...decoder, '-i', file, ...filter, ...post, '-f', 'rawvideo', '-pix_fmt', pixFmt, '-']).stdout
  const first = raw([], ['-frames:v', '1'])
  const tail = raw(['-sseof', '-1'], [])
  if (first.length < frameBytes || tail.length < frameBytes) throw new Error(`${path.basename(file)} 解不出完整的首帧/尾帧`)
  return { first: first.subarray(0, frameBytes), last: tail.subarray(tail.length - frameBytes - (tail.length % frameBytes), tail.length - (tail.length % frameBytes)) }
}
