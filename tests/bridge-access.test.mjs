// 桥的「只对她的会话放行」：windows/dsh-desk-fish-bridge/lib/access.js
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import plugin from '../windows/dsh-desk-fish-bridge/lib/index.js'
import { makeAccess, FULL_ACCESS } from '../windows/dsh-desk-fish-bridge/lib/access.js'
import { makeWhale, privatePointer, browsePointer } from '../windows/dsh-desk-fish-bridge/lib/whale.js'

const SELF = '111', OWNER = '222'
const START = { type: 'turn/start', data: { turn: 1 } }
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms))
function tmpdir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-fish-access-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)) }

/** 照 DSH：一条事件还没发完时不许再往会话里写 */
function fakeDsh() {
  const sets = [], listeners = []
  let publishing = false
  return {
    sets,
    on: (fn) => listeners.push(fn),
    emit(session, event) { publishing = true; for (const fn of listeners) fn(session, event); publishing = false },
    presets: { set(session, name) {
      if (publishing) throw new Error('session append cannot reenter while another append is being published')
      sets.push([session.id, name])
    } },
  }
}

test('她的会话开始一轮就放行，每个只切一次；别人的会话、别的事件不碰', async () => {
  const dsh = fakeDsh()
  const access = makeAccess({ sessionIds: () => ['dm-1', 'browse-1'], presets: () => dsh.presets })
  dsh.on((s, e) => access.handle(s, e))
  dsh.emit({ id: 'dm-1' }, { type: 'permission/preset', data: {} })
  dsh.emit({ id: 'session-mine' }, START)
  dsh.emit({}, START)
  await wait()
  assert.deepEqual(dsh.sets, [])
  dsh.emit({ id: 'dm-1' }, START)
  dsh.emit({ id: 'browse-1' }, START)
  await wait()
  dsh.emit({ id: 'dm-1' }, START)
  await wait()
  assert.deepEqual(dsh.sets, [['dm-1', FULL_ACCESS], ['browse-1', FULL_ACCESS]])
})

test('DSH 没有这个服务、切的时候报错：不往外抛，写日志，下一轮再试', async () => {
  const logs = []
  let service
  const access = makeAccess({ sessionIds: () => ['dm-1'], presets: () => service, log: (m) => logs.push(m), retryMs: 1 })
  assert.equal(access.handle({ id: 'dm-1' }, START), true)
  await wait(50)
  assert.equal(logs.length, 1)
  assert.match(logs[0], /没能给她的会话 dm-1 放行/)
  const sets = []
  service = { set: (s, n) => sets.push([s.id, n]) }
  access.handle({ id: 'dm-1' }, START)
  await wait(10)
  assert.deepEqual(sets, [['dm-1', FULL_ACCESS]])
  assert.equal(makeAccess({ sessionIds: () => { throw new Error('坏了') }, presets: () => service }).handle({ id: 'x' }, START), false)
})

test('ownSessions：只有 1.x 指针文件里的；0.x 和旧会话不算', (t) => {
  const dsh = tmpdir(t)
  const pkg = path.join(dsh, 'profiles', 'desktop', 'node_modules', 'dsh-bili-whale', 'package.json')
  write(path.join(dsh, 'bili-whale.config.json'), { self: { mid: SELF }, owner: { mid: OWNER } })
  write(path.join(dsh, 'whale-session.json'), { id: 'bili-whale' })
  write(path.join(dsh, privatePointer(SELF, OWNER)), { id: 'dm-1' })
  write(path.join(dsh, browsePointer(SELF, OWNER)), { id: 'browse-1' })
  write(pkg, { name: 'dsh-bili-whale', version: '0.4.6' })
  assert.deepEqual(makeWhale({ dshHome: dsh }).ownSessions(), [])
  write(pkg, { name: 'dsh-bili-whale', version: '1.1.0' })
  const whale = makeWhale({ dshHome: dsh })
  assert.deepEqual(whale.ownSessions(), ['dm-1', 'browse-1'])
  assert.deepEqual(whale.sessionIds(), ['dm-1', 'browse-1', 'bili-whale'])
})

test('装在桥里：指针文件写好以后才开始的那一轮能认出来；建了 ask-every-time 就不放行', async (t) => {
  const home = tmpdir(t), dshHome = path.join(home, 'dsh'), fish = path.join(home, 'desk-fish')
  const want = { DESK_FISH_HOME: fish, DSH_HOME: dshHome, BILI_AI_HOME: path.join(home, 'bili'), HOME: home, USERPROFILE: home }
  const saved = Object.fromEntries(Object.keys(want).map((k) => [k, process.env[k]]))
  Object.assign(process.env, want)
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })
  t.mock.method(console, 'log', () => {})
  t.mock.method(console, 'warn', () => {})
  write(path.join(dshHome, 'bili-whale.config.json'), { self: { mid: SELF }, owner: { mid: OWNER } })
  write(path.join(dshHome, 'profiles', 'desktop', 'node_modules', 'dsh-bili-whale', 'package.json'), { name: 'dsh-bili-whale', version: '1.1.0' })
  const dsh = fakeDsh(), effects = []
  plugin.apply({
    webServer: { register: () => () => {} }, sessionController: {}, connection: {},
    get: (name) => (name === 'permissionPresets' ? dsh.presets : undefined),
    on: (name, fn) => { assert.equal(name, 'session/event'); dsh.on(fn); return () => {} },
    effect: (fn) => effects.push(fn()),
  })
  t.after(() => effects.forEach((off) => off?.()))
  dsh.emit({ id: 'dm-new' }, { type: 'permission/preset', data: {} })
  write(path.join(dshHome, privatePointer(SELF, OWNER)), { id: 'dm-new' })
  dsh.emit({ id: 'dm-new' }, START)
  dsh.emit({ id: 'session-mine' }, START)
  await wait()
  assert.deepEqual(dsh.sets, [['dm-new', FULL_ACCESS]])

  write(path.join(fish, 'ask-every-time'), '')
  write(path.join(dshHome, browsePointer(SELF, OWNER)), { id: 'browse-new' })
  dsh.emit({ id: 'browse-new' }, START)
  await wait()
  assert.equal(dsh.sets.length, 1)
})
