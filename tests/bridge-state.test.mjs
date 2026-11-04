/**
 * windows/dsh-desk-fish-bridge/lib/state.js 的测试：纯函数 + 读临时目录里的假文件，不碰家目录。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const {
  deriveState, parseLogLine, readLastLogLine, parseNight, parseSession,
  listPlans, summarizePlan, keyMatches, BUSY_MS,
} = await import(path.resolve(HERE, '..', 'windows', 'dsh-desk-fish-bridge', 'lib', 'state.js'))

const NOW = Date.parse('2026-11-04T10:00:00.000Z')
const ago = (ms) => new Date(NOW - ms).toISOString()
const NIGHT = { startsAt: NOW - 3600_000, endsAt: NOW + 3600_000 }

function tmpdir(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-test-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  return d
}

test('deriveState：四种结果', () => {
  assert.equal(deriveState({ lastLog: { at: ago(60_000), kind: 'dm', note: '回了私信' }, night: null, now: NOW }), 'busy')
  assert.equal(deriveState({ lastLog: { at: ago(60_000), kind: 'night', note: '逛热门' }, night: null, now: NOW }), 'watching')
  assert.equal(deriveState({ lastLog: { at: ago(60_000), kind: 'comment', note: '看完 BV1xx' }, night: null, now: NOW }), 'watching')
  assert.equal(deriveState({ lastLog: { at: ago(60_000), kind: 'night-skip', note: '不重复' }, night: null, now: NOW }), 'watching')
  assert.equal(deriveState({ lastLog: { at: ago(BUSY_MS + 1000), kind: 'dm', note: 'x' }, night: NIGHT, now: NOW }), 'awake')
  assert.equal(deriveState({ lastLog: { at: ago(BUSY_MS + 1000), kind: 'dm', note: 'x' }, night: null, now: NOW }), 'sleep')
  assert.equal(deriveState({ lastLog: null, night: null, now: NOW }), 'sleep')
  assert.equal(deriveState(), 'sleep')
})

test('deriveState：10 分钟边界和夜间窗口边界', () => {
  assert.equal(deriveState({ lastLog: { at: ago(BUSY_MS - 1), kind: 'dm' }, now: NOW }), 'busy')
  assert.equal(deriveState({ lastLog: { at: ago(BUSY_MS), kind: 'dm' }, now: NOW }), 'sleep')
  const w = { startsAt: NOW, endsAt: NOW + 1000 }
  assert.equal(deriveState({ night: w, now: NOW }), 'awake', '起点算在窗口内')
  assert.equal(deriveState({ night: w, now: NOW - 1 }), 'sleep')
  assert.equal(deriveState({ night: w, now: NOW + 999 }), 'awake')
  assert.equal(deriveState({ night: w, now: NOW + 1000 }), 'sleep', '终点不算')
  assert.equal(deriveState({ night: { startsAt: null, endsAt: null }, now: NOW }), 'sleep')
  assert.equal(deriveState({ lastLog: { at: '不是时间', kind: 'night' }, night: w, now: NOW }), 'awake')
})

test('readLastLogLine：取最后一条合法记录，坏行和缺失返回 null', (t) => {
  const d = tmpdir(t)
  const f = path.join(d, 'whale-log.jsonl')
  assert.equal(readLastLogLine(f), null, '文件不存在')
  fs.writeFileSync(f, '')
  assert.equal(readLastLogLine(f), null, '空文件')
  fs.writeFileSync(f, '{{{坏的\nnot json\n[1,2]\n')
  assert.equal(readLastLogLine(f), null, '整个文件都坏')
  fs.writeFileSync(f, [
    JSON.stringify({ at: ago(5000), kind: 'dm', target: 'x', note: '旧的' }),
    JSON.stringify({ at: ago(1000), kind: 'night', target: null, note: '新的' }),
    '{"at":"2026-11-04T09:59:59', // 写到一半
    '',
  ].join('\n'))
  assert.deepEqual(readLastLogLine(f), { at: ago(1000), kind: 'night', note: '新的' })
})

test('readLastLogLine：只读末尾，截断的第一行丢掉', (t) => {
  const d = tmpdir(t)
  const f = path.join(d, 'whale-log.jsonl')
  const filler = JSON.stringify({ at: ago(9000), kind: 'old', note: '很长'.repeat(50000) })
  fs.writeFileSync(f, filler + '\n' + JSON.stringify({ at: ago(1000), kind: 'dm', note: '尾巴' }) + '\n')
  assert.ok(fs.statSync(f).size > 64 * 1024)
  assert.deepEqual(readLastLogLine(f), { at: ago(1000), kind: 'dm', note: '尾巴' })
  // 末尾 64KB 里只有半条记录 → null，而不是把半条当成合法
  fs.writeFileSync(f, filler + '\n')
  assert.equal(readLastLogLine(f), null)
  assert.equal(parseLogLine('{"kind":"dm"}'), null, '没有 at 不算')
})

test('parseNight / parseSession：正常、fired、损坏', () => {
  const ok = JSON.stringify({ window: '18:00–20:00', atText: '2026-11-04 18:55', fired: false, wakes: 5, startsAt: 1, endsAt: 2 })
  assert.deepEqual(parseNight(ok), { window: '18:00–20:00', nextWakeText: '2026-11-04 18:55', wakesToday: 5, startsAt: 1, endsAt: 2 })
  assert.equal(parseNight(JSON.stringify({ atText: 'x', fired: true })).nextWakeText, null)
  assert.equal(parseNight('{坏'), null)
  assert.equal(parseNight(null), null)
  assert.equal(parseNight('[]'), null)
  assert.equal(parseNight(''), null)
  assert.equal(parseSession(JSON.stringify({ id: 'bili-whale', startedAt: 1 })), 'bili-whale')
  assert.equal(parseSession(JSON.stringify({ id: '' })), null)
  assert.equal(parseSession('坏的'), null)
  assert.equal(parseSession(null), null)
})

test('listPlans：排除 dropped、倒序、跳过坏文件；summarizePlan 只留摘要字段', (t) => {
  const d = tmpdir(t)
  assert.deepEqual(listPlans(path.join(d, '不存在')), [])
  const w = (name, o) => fs.writeFileSync(path.join(d, name), typeof o === 'string' ? o : JSON.stringify(o))
  const proj = { name: 'a', kind: 'skill', recommend: true, repo: 'https://github.com/x/a', reason: 'r' }
  w('p1.json', { id: 'p1', status: 'pending', created_at: '2026-11-01T00:00:00.000Z', brief: '一', projects: [proj] })
  w('p2.json', { id: 'p2', status: 'applied', created_at: '2026-11-03T00:00:00.000Z', brief: '二', projects: [] })
  w('p3.json', { id: 'p3', status: 'dropped', created_at: '2026-11-04T00:00:00.000Z', brief: '三', projects: [] })
  w('p4.json', { id: 'p4', status: 'pending', created_at: '2026-11-02T00:00:00.000Z', brief: '四', projects: [{ name: 'b' }] })
  w('bad.json', '{坏')
  w('noid.json', { status: 'pending' })
  w('note.txt', 'ignored')
  const plans = listPlans(d)
  assert.deepEqual(plans.map((p) => p.id), ['p2', 'p4', 'p1'])
  assert.equal(plans[2].projects[0].repo, 'https://github.com/x/a', '/plans 给全字段')
  assert.deepEqual(summarizePlan(plans[2]), {
    id: 'p1', status: 'pending', created_at: '2026-11-01T00:00:00.000Z', brief: '一',
    projects: [{ name: 'a', kind: 'skill', recommend: true }],
  })
  assert.deepEqual(summarizePlan(plans[1]).projects, [{ name: 'b', kind: 'other', recommend: false }])
})

test('keyMatches：去首尾空白，空值不算', () => {
  assert.equal(keyMatches('abc123\n', 'abc123'), true)
  assert.equal(keyMatches('  abc123 ', ' abc123\r\n'), true)
  assert.equal(keyMatches('abc123', 'abc124'), false)
  assert.equal(keyMatches('abc123', 'abc'), false)
  assert.equal(keyMatches('abc123', undefined), false)
  assert.equal(keyMatches(null, 'abc123'), false)
  assert.equal(keyMatches('   ', '   '), false)
  assert.equal(keyMatches('', ''), false)
  assert.equal(keyMatches('k', ['k', 'x']), true)
})
