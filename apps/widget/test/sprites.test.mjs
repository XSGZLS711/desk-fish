import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { STATES } from '../lib/state.mjs'
import { SPRITE_DIR, SPRITE_NAMES, STATE_SPRITES, SURPRISED_MS, spriteFor, spriteSrc, spriteSources } from '../lib/sprites.mjs'
import { WALK_MS } from '../lib/room.mjs'

const widgetDir = fileURLToPath(new URL('..', import.meta.url))
const png = (name) => `${SPRITE_DIR}/${name}.png`

test('every sprite name points at a PNG that exists next to index.html', () => {
  assert.equal(SPRITE_NAMES.length, 8)
  for (const name of SPRITE_NAMES) {
    assert.equal(spriteSrc(name), png(name))
    assert.ok(existsSync(new URL(spriteSrc(name), `file://${widgetDir}`)), `${spriteSrc(name)} 不存在`)
  }
  assert.deepEqual(spriteSources(), SPRITE_NAMES.map(png))
  assert.throws(() => spriteSrc('nope'), /没有这张 sprite/)
})

test('each widget state maps to an existing sprite; unknown states fall back to idle', () => {
  assert.deepEqual(Object.keys(STATE_SPRITES).sort(), [...STATES].sort())
  const expected = { idle: 'idle', sleep: 'sleep', watch: 'watch', translate: 'write', wait: 'idle', happy: 'happy', offline: 'idle' }
  for (const state of STATES) {
    const view = spriteFor({ state })
    assert.equal(view.name, expected[state])
    assert.equal(view.src, png(expected[state]))
    assert.ok(SPRITE_NAMES.includes(view.name))
  }
  assert.equal(spriteFor().name, 'idle')
  assert.equal(spriteFor({ state: 'dancing' }).name, 'idle')
  assert.equal(spriteFor({ state: undefined, walking: false }).src, png('idle'))
})

test('handoff, surprised, reading and walking take priority in that order', () => {
  const all = { state: 'translate', handoff: true, surprised: true, reading: true, walking: true }
  assert.equal(spriteFor(all).name, 'done')
  assert.equal(spriteFor({ ...all, handoff: false }).name, 'surprised')
  assert.equal(spriteFor({ ...all, handoff: false, surprised: false }).name, 'phone')
  assert.equal(spriteFor({ ...all, handoff: false, surprised: false, reading: false }).name, 'idle', '走路用 idle.png')
  assert.equal(spriteFor({ state: 'translate' }).name, 'write')
  assert.equal(spriteFor({ state: 'sleep', walking: true }).name, 'idle')
  assert.equal(spriteFor({ state: 'happy', handoff: true }).name, 'done')
  assert.ok(SURPRISED_MS > WALK_MS, 'surprised.png 要撑到走到手机旁边')
})

test('offline is the only state with the gray marker, even while walking or reading', () => {
  for (const state of STATES) assert.equal(spriteFor({ state }).gray, state === 'offline')
  assert.equal(spriteFor({ state: 'offline', walking: true }).gray, true)
  assert.equal(spriteFor({ state: 'offline', reading: true }).gray, true)
  assert.equal(spriteFor({ state: 'offline', reading: true }).name, 'phone')
  assert.equal(spriteFor({ state: 'happy', handoff: true }).gray, false)
})
