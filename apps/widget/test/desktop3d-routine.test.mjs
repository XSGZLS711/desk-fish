/**
 * 给桌边预览喂固定时刻和桥状态样例，用项目自带的三维物件检查道具动作。
 * 旧挂件用 harness 里的窗口和翻译替身。只在临时目录检查本机信号，不读钥匙、不发请求。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Group } from '../spike3d/vendor/three.module.js'
import { eyelidClosure, motion, penTime } from '../desktop3d/motion.mjs'
import { previewArg, routine, sceneOf } from '../desktop3d/routine.mjs'
import { bedding } from '../desktop3d/sleep.mjs'
import { study } from '../desktop3d/translation.mjs'
import { Hand } from '../hands/rig.mjs'
import { signalTranslation, translatingNow } from '../lib/translation-signal.mjs'
import { mapStatus } from '../lib/state.mjs'
import { main, renderer } from './harness.mjs'

test('桥明确报告睡觉才入睡，收到新的视频活动会醒来，离线没有同步标签', () => {
  const at = '2026-12-15T12:00:00.000Z'
  const night = live => mapStatus({ ok: true, at, fish: { state: 'sleep', live } })
  assert.equal(routine('auto', night(), false).activity, 'sleep')
  const watching = night({ phase: 'watching', tool: 'bili.mjs subtitles', at, since: at })
  assert.equal(routine('auto', watching, false).activity, 'subtitles')
  assert.equal(routine('auto', night({ phase: 'working', at, since: at }), false).activity, null)
  const offline = routine('auto', mapStatus(null), false)
  assert.equal(offline.activity, null)
  assert.match(offline.status, /暂未连接/)
})

test('手动试播优先于本机翻译，恢复跟随后接着翻译，完成时回到最新状态', () => {
  const report = { state: 'watch', tablet: 'comments' }
  assert.match(routine('sleep', report, true).status, /手动预览/)
  assert.equal(routine('browse', report, true).activity, 'browse')
  assert.equal(routine('translate', report, false).activity, 'translate')
  assert.equal(routine('auto', report, true).activity, 'translate')
  assert.equal(routine('auto', report, false).activity, 'comments')
  assert.equal(sceneOf('view'), sceneOf('comments'))
  assert.notEqual(sceneOf('translate'), sceneOf('sleep'))
})

test('启动参数只接受菜单中有的场景，未指定时保留已有窗口的选择', () => {
  assert.equal(previewArg(['electron', 'main.mjs', '--preview=translate']), 'translate')
  assert.equal(previewArg(['--preview=auto']), 'auto')
  assert.equal(previewArg(['--preview=constructor']), null)
  assert.equal(previewArg(['electron', 'main.mjs']), null)
})

test('睡梦中不抬眼、不划屏、不踢腿。抱枕跟着呼吸，轻触会抱紧再放松', () => {
  const root = new Group(), pose = bedding(root)
  const whale = root.getObjectByName('小鲸鱼抱枕')
  const at = (s, tap = -Infinity) => motion(s, tap, 'sleep')
  const heights = []
  for (let i = 0; i <= 33 * 30; i++) {
    const p = at(i / 30, 5)
    assert.equal(eyelidClosure(p), 1)
    assert.equal(p.look + p.reach + p.kick + p.delight, 0)
    pose(p)
    heights.push(whale.position.y)
  }
  assert.ok(Math.max(...heights) - Math.min(...heights) > .04)
  pose(at(5.7, 5))
  assert.ok(whale.scale.y < 1)
  assert.ok(at(5.7, 5).smile > at(5.7).smile)
  assert.deepEqual(at(7.5, 5), at(7.5))
  pose(motion(8))
  assert.equal(root.getObjectByName('睡觉').visible, false)
})

test('写字时笔尖贴纸换行，抬笔思考时墨迹停住，写完后下一轮回到第一行', () => {
  const root = new Group(), pose = study(root), hands = { L: new Hand(), R: new Hand() }
  const pen = root.getObjectByName('铅笔')
  function draw(t) {
    const p = motion(t, -Infinity, 'translate')
    const wrists = pose(p, hands)
    assert.ok(wrists.writing.distanceTo(wrists.reading) > .8)
    return { ink: p.script.ink, pos: pen.position.clone(), gaze: p.gaze }
  }
  const first = draw(1.3), end = draw(3.2), second = draw(5.1)
  assert.ok(end.pos.x < first.pos.x && end.ink[0] > first.ink[0])
  assert.equal(end.pos.y, first.pos.y)
  assert.ok(second.pos.z > first.pos.z && second.ink[1] > 0)
  const think = draw(8), check = draw(9.1)
  assert.ok(think.pos.y > first.pos.y + .18)
  assert.deepEqual(think.ink, check.ink)
  assert.ok(check.gaze > think.gaze)
  assert.ok(draw(11.5).ink[2] > 0)
  assert.ok(draw(13.999).pos.distanceTo(draw(14).pos) < .001)
  assert.deepEqual(draw(14).ink, [0, 0, 0])
  pose(motion(15))
  assert.equal(root.getObjectByName('翻译').visible, false)
  assert.equal(root.getObjectByName('椅子').visible, false)
})

test('写到一半被摸头会停笔对视，回落后从断点续写，多次点击不会丢字', () => {
  const p = (t, tap, delay) => motion(t, tap, 'translate', delay)
  const before = p(2, -Infinity, 0)
  assert.ok(before.script.ink[0] > 0)
  assert.equal(p(2.58, 2, 0).look, 1)
  assert.deepEqual(p(3, 2, 0).script.ink, before.script.ink)
  assert.deepEqual(p(4.33, 2, 0).script.ink, before.script.ink)
  const delay = 4.7 - penTime(4.7, 2, 0)
  assert.ok(p(4.7, 2, 0).script.ink[0] > before.script.ink[0])
  assert.deepEqual(p(5.4, 4.7, delay).script.ink, p(4.7, 2, 0).script.ink)
  assert.ok(p(7.5, 4.7, delay).script.ink[0] > p(4.7, 2, 0).script.ink[0])
})

test('只在翻译时发布一个空文件，异常退出留下的标记会失效', t => {
  const home = mkdtempSync(join(tmpdir(), 'desk-pet-signal-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  assert.equal(translatingNow(home, 0), false)
  const stop = signalTranslation(home)
  try {
    const files = readdirSync(home)
    assert.equal(files.length, 1)
    const marker = statSync(join(home, files[0]))
    assert.equal(marker.size, 0)
    assert.equal(translatingNow(home, marker.mtimeMs + 3500), true)
    assert.equal(translatingNow(home, marker.mtimeMs + 12000), false)
  } finally { stop() }
  assert.deepEqual(readdirSync(home), [])
})

test('挂件成功或失败都撤掉翻译信号，跳过翻译时不发布信号', async () => {
  const app = main(renderer())
  app.run('let starts = 0, stops = 0; signalTranslation = () => { starts++; return () => { stops++ } }')
  for (const [i, end] of ['resolveTranslation({})', 'rejectTranslation(new Error("测试"))', 'resolveTranslation({})'].entries()) {
    if (i === 2) app.run('skipTranslation = true')
    const task = app.run("translate('/tmp/test.pdf')")
    await new Promise(setImmediate)
    assert.equal(app.run('starts - stops'), i === 2 ? 0 : 1)
    app.run(end)
    await task
    assert.equal(app.run('starts - stops'), 0)
  }
  assert.equal(app.run('starts'), 2)
})
