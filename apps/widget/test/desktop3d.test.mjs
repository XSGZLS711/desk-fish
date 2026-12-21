/**
 * 桌边预览只用可控的秒数检查动作节奏。活动取本地样例，不启动窗口，不读钥匙，也不连桥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { eyelidClosure, motion } from '../desktop3d/motion.mjs'
import { mapStatus } from '../lib/state.mjs'

test('低头和抬头都放松眼皮，笑时略弯，眨眼完全闭合后复原', () => {
  const down = motion(0), look = motion(5.84)
  assert.ok(eyelidClosure(down) > eyelidClosure(look))
  assert.ok(eyelidClosure(look) > eyelidClosure({ ...look, smile: 0 }))
  assert.ok(eyelidClosure(look) > 0 && eyelidClosure(down) < .25)
  assert.equal(eyelidClosure(motion(1.9)), 1)
  assert.ok(eyelidClosure(motion(2.1)) < .25)
  assert.ok(look.smile > down.smile)
})

test('先抬眉对视，笑到最明显时弯眼，睁开后再低头', () => {
  for (const [start, tap] of [[5.3, -Infinity], [10, 10]]) {
    const at = dt => motion(start + dt, tap)
    const notice = at(.25), eye = at(.54), happy = at(1.06), reopen = at(1.53), rest = at(2.5)
    assert.ok(notice.notice > .85 && notice.joy === 0 && notice.down === 0)
    assert.ok(eye.look > .95 && eye.close === 0 && eye.notice < notice.notice)
    assert.ok(eye.smile < happy.smile && happy.smile > reopen.smile)
    assert.ok(happy.delight > .95 && eyelidClosure(happy) === 1)
    assert.ok(reopen.close === 0 && reopen.look > .95 && reopen.down === 0)
    assert.ok(rest.down > .65 && rest.look === 0 && rest.joy === 0 && rest.delight === 0)
  }
})

test('安静地看过来时眼睛保持睁开，点她时才有完整的笑眼', () => {
  const quiet = motion(22.8)
  assert.ok(quiet.look > .95 && quiet.smile > motion(20).smile && quiet.smile < motion(6.4).smile)
  // 第 21.85 秒刚好有一次日常眨眼，不能打断对视。
  assert.equal(motion(21.95).close, 0)
  assert.equal(quiet.close, 0)
  assert.equal(motion(22.8, 21.6).delight, 1)
  // 碰到已经开始的眨眼，不能突然睁开。
  assert.equal(motion(1.9, 1.88).close, 1)
})

test('招呼和定时抬头相邻时只回应一遍，下一次仍会正常抬眼', () => {
  const tap = 4
  const sample = Array.from({ length: 241 }, (_, i) => motion(tap + i / 60, tap))
  const starts = key => sample.filter((p, i) => p[key] > .1 && sample[i - 1]?.[key] <= .1).length
  assert.equal(starts('look'), 1)
  assert.equal(starts('delight'), 1)
  assert.ok(sample.at(-1).down > .65)
  assert.ok(motion(22.8, tap).look > .95)
  // 第一次已经收尾，第二次点击也不能唤醒刚刚略过的定时抬头。
  assert.equal(motion(6.6, 6.6).look, 0)
})

test('看平板时脚会晃动也会停，过一会儿主动抬眼再看回屏幕', () => {
  const sample = Array.from({ length: 330 }, (_, i) => motion(i / 10))
  const kicks = sample.map(p => p.kick)
  assert.ok(Math.max(...kicks) > .8)
  assert.ok(sample.slice(47, 76).every(p => p.kick === 0))
  assert.equal(sample.filter((p, i) => p.look > .95 && sample[i - 1]?.look <= .95).length, 2)
  for (const p of sample) {
    if (p.look > .95) {
      assert.ok(p.reach < .02, '看向人时停止划屏')
      assert.ok(p.down < .03, '抬头时不应继续低头')
    }
  }
  assert.ok(sample.at(-1).down > .65)
})

test('划屏中碰一下，先移开视线再抬头，回落后按当前状态继续', () => {
  const tap = 1
  assert.ok(motion(tap).reach > .9)
  const halfway = motion(tap + .2, tap)
  assert.ok(halfway.down < .1 && halfway.look > .15 && halfway.look < .6)
  assert.ok(motion(tap + .6, tap).look > .95)
  assert.ok(motion(tap + .6, tap).reach < .02)
  assert.deepEqual(motion(tap + 2.8, tap, 'view'), motion(tap + 2.8, -Infinity, 'view'))
})

test('优先用桥正在做的事，读字幕时不划屏，历史记录不当作实时信号', () => {
  const current = '2026-12-15T02:00:00Z'
  const status = tool => ({
    ok: true, at: current,
    fish: { state: 'awake', live: { phase: 'watching', tool, at: current, since: current } },
  })
  const pose = data => motion(1, -Infinity, mapStatus(data).tablet)
  const browsing = pose(status('bili.mjs feed'))
  const reading = pose(status('bili.mjs subtitles'))
  assert.ok(browsing.reach > .9 && reading.reach === 0)
  assert.ok(reading.kick < browsing.kick * .5)
  const old = { ...status('bili.mjs subtitles'), at: '2026-12-15T03:00:00Z' }
  assert.equal(mapStatus(old).tablet, undefined)
  assert.deepEqual(pose(old), motion(1))
})

test('切换周期时动作连续，空闲和多种 B 站状态下都不会超出关节控制范围', () => {
  for (const key of [undefined, 'view', 'browse', 'comments', 'subtitles', 'draft', 'comment']) {
    for (const t of [0, 2.35, 3.8, 5.3, 7.75, 12.8, 13.25, 21.7, 33, 66, 86400]) {
      const a = motion(t, -Infinity, key)
      const b = motion(t + .001, -Infinity, key)
      for (const k of ['look', 'close', 'reach', 'kick', 'smile', 'down', 'notice', 'joy', 'delight']) {
        assert.ok(a[k] >= 0 && a[k] <= 1, k)
        assert.ok(Math.abs(b[k] - a[k]) < .03, k)
      }
    }
  }
})
