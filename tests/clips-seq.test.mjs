/**
 * 连续生成（只给首帧）：tools/clips/lib/seq.mjs 的动作范围、裁切窗口、边缘渐变；scene2.json 的 poses 展开成组件和合成图锚点；
 * registerPose 只改 poses 那一段；seqPrompt；端到端：假视频（首帧是 bed.stand，结尾坐上床）→ seq-import → 局部片子 + 倒放 + poses/bed.png + 登记。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseScene, standPoint, componentImages } from '../apps/widget/room/lib/scene.mjs'
import { findFfmpeg, pngSize } from '../tools/clips/lib/media.mjs'
import { SCENE_PATH, stillLayers, herBox, registerPose, registerTransition } from '../tools/clips/lib/room-still.mjs'
import { ASPECTS, actionRegion, chooseWindow, featherWeight, featherMask, blendMask, boxToRect, FEATHER } from '../tools/clips/lib/seq.mjs'
import { seqPrompt } from '../tools/clips/lib/prompts.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CLASSIC_SCENE_PATH = path.join(ROOT, 'apps/widget/test/fixtures/scene2-classic.json') // 旧的整套场景
const raw = () => JSON.parse(fs.readFileSync(CLASSIC_SCENE_PATH, 'utf8'))
const tools = findFfmpeg()
const hasVp9 = tools && spawnSync(tools.ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout?.includes('libvpx-vp9')
const skip = process.env.DESK_FISH_SKIP_FFMPEG_TESTS ? 'DESK_FISH_SKIP_FFMPEG_TESTS' : !hasVp9 && '没有带 libvpx-vp9 的 ffmpeg'
const node = (script, args) => spawnSync(process.execPath, [path.join(ROOT, 'tools/clips', script), ...args], { encoding: 'utf8' })

test('seq: action region and upload window — the smallest supported aspect that holds the action, inside the stage, even numbers', () => {
  assert.deepEqual(boxToRect({ x1: 11, y1: 21, x2: 100, y2: 200 }, 1536, 1024, 0), { x: 10, y: 20, w: 92, h: 182 })
  assert.deepEqual(boxToRect({ x1: 5, y1: 5, x2: 1530, y2: 1020 }, 1536, 1024, 50), { x: 0, y: 0, w: 1536, h: 1024 }, '夹在画面里')
  const tall = { x: 1000, y: 200, w: 400, h: 700 }
  const w1 = chooseWindow(tall, 1536, 1024)
  assert.equal(w1.aspect.name, '9:16', '竖着的动作挑竖的比例')
  assert.ok(w1.x <= tall.x - 48 && w1.y <= tall.y && w1.x + w1.w >= tall.x + tall.w && w1.y + w1.h <= 1024)
  const wide = { x: 300, y: 600, w: 700, h: 300 }
  assert.equal(chooseWindow(wide, 1536, 1024).aspect.name, '16:9')
  const square = chooseWindow({ x: 500, y: 400, w: 400, h: 400 }, 1536, 1024)
  assert.equal(square.aspect.name, '1:1')
  assert.deepEqual([square.w, square.h], [496, 496])
  // 贴着边：往里挪，不出画面
  const edge = chooseWindow({ x: 0, y: 900, w: 300, h: 124 }, 1536, 1024)
  assert.ok(edge.x >= 0 && edge.y >= 0 && edge.x + edge.w <= 1536 && edge.y + edge.h <= 1024)
  // 哪个比例都放不下：整间房
  assert.deepEqual(chooseWindow({ x: 0, y: 0, w: 1536, h: 1024 }, 1536, 1024).w, 1536)
  for (const a of ASPECTS) assert.equal(a.out[0] / a.out[1], a.w / a.h, `${a.name} 的输出尺寸比例对`)
  // 真场景：每段坐下的动作范围包住首尾两个框
  const sc = parseScene(raw())
  for (const to of ['bed', 'rug', 'desk', 'window', 'bookshelf', 'front']) {
    const a = herBox(stillLayers(sc, `${to}.stand`)), b = herBox(stillLayers(sc, to))
    const r = actionRegion(a, b, 1536, 1024)
    for (const box of [a, b]) assert.ok(r.x <= box.x1 && r.y <= box.y1 && r.x + r.w > box.x2 && r.y + r.h > box.y2, `${to}：范围包住她`)
    const win = chooseWindow(r, 1536, 1024)
    assert.ok(win.x <= r.x && win.y <= r.y && win.x + win.w >= r.x + r.w && win.y + win.h >= r.y + r.h, `${to}：窗口包住范围`)
  }
})

test('seq: feather — the outer band fades from video to the empty room, edges on the stage border do not fade', () => {
  assert.equal(featherWeight(0, 50, 100, 100, 10), 0.05)
  assert.equal(featherWeight(50, 50, 100, 100, 10), 1)
  assert.equal(featherWeight(0, 50, 100, 100, 10, { left: true }), 1, '贴着舞台左边：不渐变')
  const mask = featherMask(4, 1, 2, { top: true, bottom: true })
  assert.deepEqual([...mask].map((v) => Math.round(v * 100) / 100), [0.25, 0.75, 0.75, 0.25])
  const video = Buffer.from([200, 200, 200, 200, 200, 200])
  const base = Buffer.from([0, 0, 0, 100, 100, 100])
  assert.deepEqual([...blendMask(video, base, new Float32Array([0, 0.5]))], [0, 0, 0, 150, 150, 150])
  assert.ok(FEATHER > 0)
})

test('poses: scene2.json poses turn an anchor into a pose component + composite; registerPose edits only the poses block', () => {
  const json = raw()
  const textBefore = fs.readFileSync(CLASSIC_SCENE_PATH, 'utf8')
  const text = registerPose(textBefore, 'bed', { image: 'poses/bed', rect: [866, 158, 670, 778] })
  assert.ok(text.startsWith(textBefore.slice(0, textBefore.indexOf('"transitions"'))), '前面手排的部分原样不动')
  const sc = parseScene(JSON.parse(text))
  assert.deepEqual(sc.poses.bed, { image: 'poses/bed', rect: [866, 158, 670, 778] })
  const comp = sc.components.find((c) => c.name === 'pose-bed')
  assert.deepEqual({ ...comp }, { name: 'pose-bed', image: 'poses/bed-empty', x: 866 + 335, y: 158 + 778, scale: 1, flat: false })
  assert.equal(sc.anchors.bed.component, 'pose-bed')
  assert.equal(sc.anchors.bed.composite, 'poses/bed')
  assert.ok(sc.anchors.bed.pose)
  assert.deepEqual(standPoint(sc, 'bed'), standPoint(parseScene(json), 'bed'), '站位不变（还是支路末端）')
  const imgs = componentImages(sc, 'bed')
  assert.equal(imgs['pose-bed'].image, 'poses/bed')
  assert.equal(imgs.bed.image, 'bed-empty', '原来的床组件保持空的')
  // 再登记一个：替换同名、保留别的
  const two = registerPose(registerPose(text, 'sleep', { image: 'poses/sleep', rect: [900, 200, 600, 700] }), 'bed', { image: 'poses/bed', rect: [866, 160, 670, 776] })
  const sc2 = parseScene(JSON.parse(two))
  assert.deepEqual(Object.keys(sc2.poses).sort(), ['bed', 'sleep'])
  assert.deepEqual(sc2.poses.bed.rect, [866, 160, 670, 776])
  assert.equal(registerTransition(two, { from: 'bed.stand', to: 'bed', clip: 'clips/x.webm', ms: 1 }).includes('"poses"'), true)
  // 坏的
  assert.throws(() => parseScene({ ...json, poses: { attic: { image: 'x', rect: [0, 0, 1, 1] } } }), /poses\.attic 不是锚点/)
  assert.throws(() => parseScene({ ...json, poses: { bed: { image: 'x', rect: [0, 0, 0, 1] } } }), /poses\.bed 的 rect/)
})

test('seqPrompt: first frame only, furniture stays put, the crop aspect, the end pose spelled out', () => {
  const p = seqPrompt('bed.stand', 'bed', '1:1')
  assert.ok(p.custom)
  assert.match(p.text, /只给首帧/)
  assert.match(p.text, /家具不动/)
  assert.match(p.text, /比例 1:1/)
  assert.match(p.text, /最后定格：她坐在床沿上/)
  assert.doesNotMatch(p.text, /尾帧图|和尾帧一模一样|【首尾帧】/)
})

test('seq e2e: fake first-frame clip → seq-import → region clip + reverse + pose still, registered as transitions and poses', { skip, timeout: 240_000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-seq-'))
  // seq-import 写进真的素材目录：同名的真文件（比如首尾帧片子的 poses/bed.png）先备份，测完还原
  const widgetDir = path.join(ROOT, 'apps/widget/assets/room2')
  const touched = ['poses/bed.png', 'poses/bed-empty.png', 'clips/bed.stand-to-bed.webm', 'clips/bed-to-bed.stand.webm']
  const backup = path.join(tmp, 'backup')
  for (const f of touched) if (fs.existsSync(path.join(widgetDir, f))) { fs.mkdirSync(path.dirname(path.join(backup, f)), { recursive: true }); fs.copyFileSync(path.join(widgetDir, f), path.join(backup, f)) }
  try {
    const scenePath = path.join(tmp, 'scene2.json')
    fs.copyFileSync(CLASSIC_SCENE_PATH, scenePath)
    const work = path.join(tmp, 'work')
    const prep = node('room.mjs', ['seq-prep', 'bed.stand', 'bed', '--scene', scenePath, '--out', work])
    assert.equal(prep.status, 0, prep.stderr)
    const seq = JSON.parse(fs.readFileSync(path.join(work, 'seq.json'), 'utf8'))
    assert.deepEqual(pngSize(path.join(work, 'first-upload.png')), { width: seq.upload[0], height: seq.upload[1] })
    // 假视频：整间房从 bed.stand 渐变到 bed（旧合成图），再裁成上传的那块、缩到 720P
    const fullMp4 = path.join(tmp, 'full.mp4')
    assert.equal(node('fake.mjs', ['room', 'bed.stand', 'bed', fullMp4, '--seconds', '2']).status, 0)
    const pad = { w: 1824, h: 1026, x: 144, y: 1 } // fake.mjs 出 16:9 带黑边（pad16x9(1536, 1024)）
    const mp4 = path.join(tmp, 'clip.mp4')
    const w = seq.window
    const r0 = spawnSync(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', fullMp4, '-vf', `scale=${pad.w}:${pad.h},crop=${w.w}:${w.h}:${w.x + pad.x}:${w.y + pad.y},scale=${seq.upload[0]}:${seq.upload[1]}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4], { encoding: 'utf8' })
    assert.equal(r0.status, 0, r0.stderr)
    const r = node('room.mjs', ['seq-import', mp4, 'bed.stand', 'bed', '--fast', '--speed', '1.25', '--scene', scenePath, '--work', work])
    assert.equal(r.status, 0, r.stderr + r.stdout)
    assert.match(r.stdout, /只留动作那一块/)
    const sc = parseScene(JSON.parse(fs.readFileSync(scenePath, 'utf8')))
    const rect = [seq.region.x, seq.region.y, seq.region.w, seq.region.h]
    assert.deepEqual(sc.poses.bed, { image: 'poses/bed', rect })
    const down = sc.transitions.find((t) => t.from === 'bed.stand' && t.to === 'bed')
    const up = sc.transitions.find((t) => t.from === 'bed' && t.to === 'bed.stand')
    assert.ok(down && up)
    assert.deepEqual(down.rect, rect)
    const widget = path.join(ROOT, 'apps/widget/assets/room2')
    for (const f of ['poses/bed.png', 'poses/bed-empty.png']) assert.deepEqual(pngSize(path.join(widget, f)), { width: rect[2], height: rect[3] }, f)
    for (const clip of [down.clip, up.clip]) {
      const st = JSON.parse(spawnSync(tools.ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', path.join(widget, clip)], { encoding: 'utf8' }).stdout).streams[0]
      assert.deepEqual([st.codec_name, st.width, st.height], ['vp9', rect[2], rect[3]], clip)
    }
  } finally {
    // 测完删掉写进去的，原来就有的还原回去
    for (const f of touched) {
      fs.rmSync(path.join(widgetDir, f), { force: true })
      if (fs.existsSync(path.join(backup, f))) fs.copyFileSync(path.join(backup, f), path.join(widgetDir, f))
    }
    try { fs.rmdirSync(path.join(widgetDir, 'poses')) } catch { /* 不空或不存在 */ }
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
