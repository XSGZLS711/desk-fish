/**
 * 用固定的作息报告、可控的秒数和记录手腕姿势的替身检查入睡、睡醒和中途切换。
 * 头部和手掌的初始朝向取自站姿工程的持平板动作。不开窗口，不连桥，不读取用户文件。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Euler, Group, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'
import { motion, ASLEEP_AT, AWAKE_AT, eyelidClosure } from '../desktop3d/motion.mjs'
import { playback, schedule, previewArg } from '../desktop3d/routine.mjs'
import { bedding, bedside } from '../desktop3d/sleep.mjs'

const at = (action, t, tap = -Infinity) => motion(t, tap, action)

test('只在作息改变时播一次，第一次连接或断线重连不补演', () => {
  let previous
  const states = ['sleep', 'sleep', 'offline', 'idle', 'watch', 'sleep', 'sleep', 'idle', 'watch', 'offline', 'sleep']
  const changes = states.map(state => {
    previous = schedule('auto', { state }, false, previous)
    return previous.cue
  })
  assert.deepEqual(changes, [null, null, null, null, null, 'drowse', null, 'wake', null, null, null])
})

test('试播两段和开始翻译都能立即打断过渡，回到作息时不再演一遍', () => {
  const report = { state: 'sleep' }
  const asleep = schedule('auto', report, false)
  for (const mode of ['drowse', 'wake', 'browse']) {
    assert.equal(previewArg(['--preview=' + mode]), mode)
    const demo = schedule(mode, report, false, asleep)
    assert.equal(demo.activity, mode)
    assert.equal(demo.cue, null)
    assert.equal(playback('subtitles', { ...demo, manual: true }).play, mode)
    assert.equal(schedule('auto', report, false, demo).cue, null)
  }
  const task = schedule('auto', report, true, asleep)
  assert.deepEqual(playback('view', task), { play: 'translate', afterWake: undefined })
  assert.equal(schedule('auto', report, false, task).cue, null)
})

test('醒来后接上最新的平板动作，期间再次入睡会取消原来的后续动作', () => {
  const asleep = schedule('auto', { state: 'sleep' }, false)
  const wake = schedule('auto', { state: 'idle' }, false, asleep)
  const first = playback(undefined, wake)
  assert.equal(first.play, 'wake')
  assert.equal(first.afterWake, null)
  const view = schedule('auto', { state: 'watch', tablet: 'view' }, false, wake)
  const reading = playback(first.afterWake, view)
  assert.equal(reading.play, undefined)
  assert.equal(reading.afterWake, 'view')
  const subs = playback(reading.afterWake, { activity: 'subtitles' })
  assert.equal(subs.afterWake, 'subtitles')
  const bed = schedule('auto', { state: 'sleep' }, false, view)
  assert.deepEqual(playback(subs.afterWake, bed), { play: 'drowse', afterWake: undefined })
})

test('犯困先点头、揉眼再掩嘴打哈欠，脸贴上抱枕后继续睡觉', () => {
  const p = t => at('drowse', t)
  assert.ok(p(1).bed.nod > .9 && p(1).close > p(0).close)
  assert.ok(p(2.37).bed.hand > .9 && p(2.37).bed.yawn === 0 && p(2.37).close === 1)
  assert.ok(p(2.2).bed.scrub * p(2.44).bed.scrub < 0)
  assert.ok(p(4.1).bed.yawn > .9 && p(4.1).bed.cover > .9 && p(4.1).bed.hand > .9)
  assert.ok(p(5.88).bed.hand === 0 && p(5.88).bed.rise > p(6.66).bed.rise)
  assert.ok(at('drowse', 2.22, 2).flick > p(2.22).flick)
  for (const t of [ASLEEP_AT, 8.2, 16.8, 128]) {
    assert.deepEqual(p(t), at('sleep', t))
    assert.deepEqual(at('drowse', t, t - .72), at('sleep', t, t - .72))
  }
})

test('醒来时呼吸、鳍耳和正在进行的轻触从熟睡的最后一帧接上', () => {
  const root = new Group(), display = bedding(root)
  const whale = root.getObjectByName('小鲸鱼抱枕')
  for (const elapsed of [1.23, 3.83, 9.42, 133.9]) {
    const last = at('sleep', elapsed, elapsed - .74)
    const first = motion(0, -.74, 'wake', 0, elapsed)
    for (const key of ['breath', 'flick', 'snuggle', 'close', 'smile']) {
      assert.ok(Math.abs(last[key] - first[key]) < 1e-8, key)
    }
    display(last)
    const xyz = whale.position.clone()
    display(first)
    assert.ok(whale.position.distanceTo(xyz) < 1e-6)
    assert.ok(whale.parent.visible)
  }
})

test('先眯眼，伸展时左右手错开，收手理发后清醒，长时间停留不会重复伸懒腰', () => {
  const p = t => at('wake', t)
  assert.equal(eyelidClosure(p(0)), 1)
  assert.ok(p(1.46).close > 0 && p(1.46).close < 1)
  assert.ok(p(2.26).bed.hand > .9 && p(2.26).bed.stretch === 0)
  assert.ok(p(3.73).bed.stretch > p(3.73).bed.reachR)
  const top = p(4.51)
  assert.ok(top.bed.stretch > .96 && top.bed.reachR > .96 && top.close === 1)
  assert.ok(p(6.59).bed.brush > .96 && p(6.59).bed.reachR === 0)
  assert.ok(p(AWAKE_AT).close < .05 && p(AWAKE_AT).bed.rise === 1)
  for (const t of [9.8, 11.42, 17, 38.61]) {
    assert.equal(p(t).bed.stretch + p(t).bed.hand + p(t).bed.yawn, 0)
  }
  assert.ok(at('wake', 13.68, 13).smile > p(13.68).smile)
})

test('从抱枕抬手、揉眼和整理鬓角时，手腕不会在相邻两帧翻面', () => {
  const base = {
    HandL: new Quaternion(-.1201, .4255, .8652, .2367).normalize(),
    HandR: new Quaternion(.0599, .4411, .856, -.2629).normalize(),
  }
  const head = new Quaternion().setFromEuler(new Euler(.07, .18, -.13, 'YXZ'))
  for (const action of ['drowse', 'wake']) {
    const last = {}
    for (let i = 0; i < 9 * 30; i++) {
      const state = at(action, i / 30)
      bedside(state, head, new Vector3(0, .3, .49), base, (side, wrist, pole, palm) => {
        if (last[side]) {
          assert.ok(palm.angleTo(last[side]) < Math.PI / 6, action + ' ' + side + ' 第 ' + i + ' 帧')
        }
        last[side] = palm.clone()
      })
    }
    assert.deepEqual(Object.keys(last).sort(), ['L', 'R'])
  }
})
