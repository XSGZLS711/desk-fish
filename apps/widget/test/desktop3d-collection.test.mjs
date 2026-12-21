/**
 * 用手动推进的时钟和本地原始骨架检查桌边菜单、连播、中断和交接。
 * 用固定的作息与视频状态代替桥接程序，不访问用户文件或启动真实任务。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { motion } from '../desktop3d/motion.mjs'
import { player } from '../desktop3d/player.mjs'
import { passage } from '../desktop3d/passage.mjs'
import { seated } from '../desktop3d/pose.mjs'
import { previewArg, previews, routine, sceneOf } from '../desktop3d/routine.mjs'
import { crossing } from '../desktop3d/surf.mjs'

const list = 'idle drowse sleep wake receive translate deliver browse subtitles share respond message reply research diary draw confirm celebrate'.split(' ')
function advance(show, seconds) {
  for (let i = 0; i < Math.round(seconds * 30); ++i) show.advance(1 / 30)
}

test('18 段各自能从菜单试播，恢复自动只认当前已有的作息、视频和翻译信号', () => {
  const report = { state: 'watch', tablet: 'subtitles' }
  list.forEach((key, i) => {
    assert.equal(previewArg(['--preview=' + key]), key)
    assert.equal(parseInt(previews[key], 10), i + 1)
    assert.equal(routine(key, report, true).activity, key)
  })
  assert.equal(routine('auto', report, false).activity, 'subtitles')
  assert.equal(routine('auto', report, true).activity, 'translate')
  assert.equal(routine('auto', { state: 'sleep' }, false).activity, 'sleep')
  assert.equal(routine('auto', { state: 'idle' }, false).activity, null)
})

test('连播逐项到达并回到发呆，11 有一次完整的自发回应', () => {
  const show = player(previewArg(['--preview=showcase']))
  const seen = []
  let smile = 0, lifting = 0
  for (let i = 0; i < 162 * 30; ++i) {
    const p = show.frame()
    if (!show.moving && seen.at(-1) !== show.activity) seen.push(show.activity)
    if (show.activity === 'respond' && !show.moving) {
      smile = Math.max(smile, p.delight)
      lifting = Math.max(lifting, p.look)
    }
    assert.ok([p.flick, p.smile, p.down, p.close, p.gaze].every(Number.isFinite), show.activity)
    show.advance(1 / 30)
  }
  assert.deepEqual(seen, [...list, 'idle'])
  assert.ok(smile > .9 && lifting > .9)
})

test('连播中途换成单段、重新连播或恢复自动，不会被旧时间线抢回', () => {
  const show = player('showcase')
  advance(show, 6.4)
  show.request({ activity: 'reply', manual: true })
  advance(show, 22)
  assert.equal(show.activity, 'reply')
  assert.equal(show.frame().compose, 1)
  show.request({ activity: 'showcase', manual: true })
  advance(show, 12)
  assert.equal(show.activity, 'drowse')
  show.request({ activity: 'view', manual: true })
  advance(show, 34)
  assert.equal(show.activity, 'view')
  assert.equal(show.frame().focus, 1)
})

test('每一对可选动作都能换完，同一桌上换纸、读信转回信、视频转分享均不下水', () => {
  for (const a of list) for (const b of list) {
    const show = player(a)
    advance(show, 2.5)
    show.request({ activity: b, manual: true })
    assert.equal(show.moving, sceneOf(a) !== sceneOf(b))
    advance(show, 7.5)
    assert.equal(show.moving, false, a + ' → ' + b)
    assert.equal(show.activity, b)
  }
})

test('所有道具在水面中点用同一副骨骼接力，换场不会把手臂留在原来的姿势', async () => {
  const bytes = readFileSync(new URL('../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url))
  const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  const pose = seated(model)
  for (const [a, b] of [['sleep', 'message'], ['message', 'research'], ['research', 'diary'],
    ['deliver', 'browse'], ['share', 'idle'], ['celebrate', 'drowse'], ['confirm', 'reply']]) {
    const beat = crossing(sceneOf(a), sceneOf(b))
    const bones = new Map()
    for (const key of [a, b]) {
      const step = passage(key, motion(1.5, -Infinity, key))
      pose(1.5, step.frame(step.duration, key === b, beat))
      model.scene.traverse(o => {
        if (!o.isBone) return
        if (!bones.has(o)) bones.set(o, o.matrixWorld.clone())
        const delta = bones.get(o).elements.map((x, i) => Math.abs(x - o.matrixWorld.elements[i]))
        assert.ok(Math.max(...delta) < .0001, a + ' → ' + b + ' ' + o.name)
      })
    }
  }
})
