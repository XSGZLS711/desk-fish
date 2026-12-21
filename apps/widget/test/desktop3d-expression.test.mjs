/**
 * 只用固定时钟重放桌边动作和点按。检查书写、递稿、划屏与设备事件的眼神先后，
 * 不启动 Electron，不读取真实作息，不用随机数或系统时间。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { eyelidClosure, motion } from '../desktop3d/motion.mjs'
import { player } from '../desktop3d/player.mjs'
import { previews } from '../desktop3d/routine.mjs'

const at = (activity, t, touched = -Infinity) => motion(t, touched, activity)

test('从平板到手机先移眼后张嘴，接住后读完才笑，不再重复来信提示', () => {
  const show = player('showcase')
  const sample = new Map()
  for (let i = 0; i <= 88 * 30; i++) {
    if (i) show.advance(1 / 30)
    if (i < 76 * 30) continue
    const p = show.frame()
    sample.set(i / 30, p)
    if (show.activity === 'respond') assert.equal(p.reach, 0)
    if (show.activity === 'message') assert.equal(p.doubleTap, 0)
  }
  const listen = sample.get(81.4), curious = sample.get(82), read = sample.get(85.6), grin = sample.get(87)
  assert.ok(listen.gaze > 6 && listen.parted < .1 && listen.travel.release < .01)
  assert.ok(curious.down < .25 && curious.round > .8 && curious.parted > .75 && curious.smile < .2)
  assert.ok(read.lift > .9 && read.laugh < .1 && read.down > curious.down)
  assert.ok(grin.smile > .65 && grin.laugh > .6 && grin.parted > .65 && grin.round < .1)
  assert.ok(at('message', .27).doubleTap > .8, '直接打开来信时仍要有提示')
  show.request({ activity: 'message', manual: true })
  show.advance(.27)
  assert.ok(show.frame().doubleTap > 0, '手动重播不能吞掉来信提示')
})

test('对视、说完停顿和笑眼有不同嘴形，睡着时保持合唇', () => {
  const greeting = at('respond', 1.55), laugh = at('respond', 2.16)
  assert.ok(greeting.round > .5 && greeting.close < .1)
  assert.ok(laugh.parted > .88 && laugh.laugh > .85 && laugh.close > .95 && laugh.round < .01)
  assert.ok(at('share', .8).parted > .6 && at('share', 1.28).parted < .1)
  assert.ok(at('share', 1.73).parted > .8)
  assert.ok(at('confirm', 2.52).round > .8 && at('celebrate', 1.07).laugh > .9)
  for (let i = 0; i < 25; i++) assert.equal(at('sleep', i).parted, 0)
})

test('手机还没到手时从回复改成收信，沿用刚才的提示', () => {
  for (const frame of [45, 60, 84]) {
    const show = player('respond')
    show.request({ activity: 'reply' })
    for (let i = 0; i < 120; i++) {
      if (i === frame) show.request({ activity: 'message' })
      show.advance(1 / 30)
      if (i >= 92) {
        assert.equal(show.activity, 'message')
        assert.equal(show.frame().doubleTap, 0)
      }
    }
  }
})

test('在疑问或笑到一半切走、折返，不会多加一层笑意或突然改嘴形', () => {
  for (const [key, t] of [['message', 3.25], ['confirm', 2.52], ['share', 2.68], ['diary', 6.8]]) {
    const show = player(key)
    show.advance(t)
    const original = show.frame()
    show.request({ activity: 'research' })
    show.advance(1e-7)
    const start = show.frame()
    show.advance(.3)
    show.request({ activity: key })
    show.advance(.3)
    for (const name of ['smile', 'parted', 'round', 'laugh', 'close', 'notice']) {
      for (const p of [start, show.frame()]) {
        assert.ok(Math.abs(original[name] - p[name]) < .0001, key + ' ' + name)
      }
    }
  }
})

test('日记第二行停笔后先移眼，再转头、微笑、短暂闭眼，写下一行前看回纸', () => {
  const stop = at('diary', 5.46), eyes = at('diary', 5.74), turn = at('diary', 6.38)
  const dream = at('diary', 6.91), back = at('diary', 8.16)
  assert.deepEqual(stop.script.marks, [1, 1, 0])
  assert.deepEqual(back.script.marks, stop.script.marks)
  assert.ok(stop.down > .7 && eyes.down < .2 && eyes.gaze < stop.gaze - 3)
  assert.ok(eyes.script.think < .05 && turn.script.think > .9)
  assert.ok(eyelidClosure(eyes) < .2 && turn.close === 0)
  assert.ok(eyes.smile < turn.smile && turn.smile < dream.smile && dream.close === 1)
  assert.ok(back.down > .7 && back.close === 0 && back.gaze > 0)
})

test('翻页后眨眼仍在换行空隙。中途触碰让下一次眨眼和落笔一起延后', () => {
  const show = player('diary')
  show.advance(3 * 13 + 3.08)
  const before = show.frame().script.marks
  show.touch()
  show.advance(.24)
  assert.equal(show.frame().close, 0)
  assert.deepEqual(show.frame().script.marks, before)
  show.advance(2.33)
  const blink = show.frame()
  assert.equal(blink.close, 1)
  assert.deepEqual(blink.script.marks, [1, 0, 0])
  show.advance(.65)
  assert.ok(show.frame().script.marks[1] > 0 && show.frame().close === 0)
})

test('连播第 55 秒和第一次递稿点头时都睁眼，目光已经从落款移到人', () => {
  const show = player('showcase')
  let first, nod
  for (let i = 0; i <= 57 * 30; i++) {
    if (i) show.advance(1 / 30)
    if (i === 55 * 30) first = show.frame()
    if (show.activity === 'deliver' && show.frame().script.nod > .9) nod = show.frame()
  }
  assert.ok(first.script.done && nod)
  assert.ok(eyelidClosure(first) < .25 && eyelidClosure(nod) < .25)
  assert.ok(first.down < .2 && nod.down < .2)
  assert.ok(nod.smile > at('deliver', .47).smile)
})

test('翻译难句先收眉抿嘴，画鲸鱼先点眼睛、端详，举起来才看人', () => {
  const hard = at('translate', 6.69), check = at('translate', 8.98)
  assert.ok(hard.intent > .75 && check.intent < .1 && check.notice > .4)
  assert.ok(check.smile > hard.smile + .3)
  const dot = at('draw', 6.38), inspect = at('draw', 8.41), present = at('draw', 10.13)
  assert.ok(dot.intent > .8 && dot.down > inspect.down)
  assert.ok(inspect.script.marks.every(k => k === 1) && inspect.down > .3)
  assert.ok(present.down < .1 && present.close === 0 && present.smile > inspect.smile)
})

test('上滑后眼睛追随画面，读回信与查资料时眼睛从输入位置移向内容', () => {
  const touch = at('browse', .94), swipe = at('browse', 1.43), rest = at('browse', 2.25)
  assert.ok(touch.reach > .9 && touch.gaze > 3)
  assert.ok(swipe.swipe > .9 && swipe.gaze < touch.gaze - 4 && swipe.down < touch.down - .2)
  assert.ok(rest.smile > swipe.smile + .2 && rest.reach === 0)
  const reply = at('reply', 1.2), read = at('reply', 2.82)
  assert.ok(read.read > .9 && read.down < reply.down && read.smile > reply.smile)
  const keys = at('research', .64), screen = at('research', 3.65), think = at('research', 6.38)
  assert.ok(keys.down > screen.down && screen.down > think.down)
  assert.ok(screen.intent > keys.intent && screen.intent > think.intent)
})

test('所有手动片段叠加真实点按后，眼睑、眉眼和嘴角控制值不会越界', () => {
  for (const activity of Object.keys(previews).filter(k => k !== 'auto' && k !== 'showcase')) {
    for (const touched of [.02, 3.59, 6.41]) {
      for (let frame = 0; frame < 90; frame++) {
        const p = at(activity, touched + frame / 30, touched)
        for (const x of [p.notice, p.smile, p.down, p.intent, p.close, eyelidClosure(p)]) {
          assert.ok(x >= 0 && x <= 1, activity + ' 第 ' + frame + ' 帧 ' + x)
        }
      }
    }
  }
})
