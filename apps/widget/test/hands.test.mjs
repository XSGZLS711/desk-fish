// 手的骨架、手势表和调手势的页面。不读模型，公开检出也能跑。
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { rewrite, serve } from '../../../docs/blender/tripo/hands/tuner/serve.mjs'
import { FINGERS, Hand, aim, rigHands, shape } from '../hands/rig.mjs'
import { grips } from '../hands/grips.mjs'
import { shapes } from '../hands/shapes.mjs'
import { Bone, Quaternion, Vector3 } from '../spike3d/vendor/three.module.js'

const table = readFileSync(new URL('../hands/shapes.mjs', import.meta.url), 'utf8')

/** 只有骨头的两条手臂，指节都沿 +Y 接下去。 */
function skeleton() {
  const bones = {}, root = new Bone()
  const add = (name, parent, y) => {
    const bone = bones[name] = new Bone()
    bone.name = name
    bone.position.y = y
    parent.add(bone)
    return bone
  }
  for (const side of ['L', 'R']) {
    const upper = add('UpperArm' + side, root, 0)
    add('UpperArmTwist' + side, upper, .5)
    add('Elbow' + side, upper, .75)
    const fore = add('Forearm' + side, upper, .75)
    add('ForearmTwist01' + side, fore, .17)
    add('ForearmTwist02' + side, fore, .36)
    const hand = add('Hand' + side, fore, .51)
    for (const finger of FINGERS) for (let i = 1, at = hand; i < 4; i++) at = add(`${finger}0${i}${side}`, at, i === 1 ? .3 : .1)
  }
  return { bones, root, hands: rigHands(bones) }
}
/** 指尖在手掌坐标里的位置，左手 +X、右手 -X 是掌心。 */
function tip({ bones, root }, finger, side) {
  root.updateMatrixWorld(true)
  return bones['Hand' + side].worldToLocal(bones[`${finger}03${side}`].localToWorld(new Vector3(0, .08, 0)))
}
const snapshot = bones => Object.values(bones).flatMap(b => b.quaternion.toArray())

test('手指弯向掌心，左右手互为镜像', () => {
  const rig = skeleton()
  rig.hands.L.set('hug')
  rig.hands.R.set('hug')
  rig.hands.apply()
  for (const finger of FINGERS.slice(0, 4)) {
    const left = tip(rig, finger, 'L'), right = tip(rig, finger, 'R')
    assert.ok(left.x > .08, finger + ' 没弯向掌心')
    assert.ok(left.distanceTo(new Vector3(-right.x, right.y, right.z)) < 1e-6)
  }
})

test('同一帧多写一次不会越弯越多，换回来还是原来的样子', () => {
  const { bones, hands } = skeleton()
  bones.HandL.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), .7)
  hands.L.set('relaxed').toward('pinch', .4).add({ Index: [4, 6] }, .5)
  hands.apply()
  const once = snapshot(bones)
  hands.apply()
  assert.deepEqual(snapshot(bones), once)
  hands.L.set('fist')
  hands.apply()
  hands.L.set('relaxed').toward('pinch', .4).add({ Index: [4, 6] }, .5)
  hands.apply()
  assert.deepEqual(snapshot(bones), once)
})

test('翻掌的转动沿小臂分开，肘部那节只转一半', () => {
  const { bones, hands } = skeleton(), Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0)
  bones.HandL.quaternion.setFromAxisAngle(Y, 1).multiply(new Quaternion().setFromAxisAngle(X, .4))
  bones.ForearmL.quaternion.setFromAxisAngle(X, 1.2)
  hands.apply()
  const turned = name => new Quaternion().angleTo(bones[name].quaternion)
  assert.ok(Math.abs(turned('ForearmTwist01L') - .4) < .02)
  assert.ok(Math.abs(turned('ForearmTwist02L') - .85) < .02)
  assert.ok(Math.abs(turned('ElbowL') - .6) < 1e-6)
})

test('手指先后错开时，中途不齐，两头都到位', () => {
  const start = new Hand('flat').angles, end = shape(shapes.fist)
  const at = w => new Hand('flat').toward('fist', w, { roll: .6 }).angles
  assert.deepEqual(at(1), end)
  assert.deepEqual(at(0), start)
  const half = at(.5), part = i => half[i * 5 + 1] / end[i * 5 + 1]
  assert.ok(part(3) > part(0) + .2, '小指应该比食指先弯')
})

test('弯起来的手指不会左右张开', () => {
  const sideways = bend => {
    const { bones, hands } = skeleton()
    hands.L.set(shape({ Index: [bend, 0, 14] }))
    hands.apply()
    const turned = new Vector3(0, 0, 1).applyQuaternion(bones.Index01L.quaternion)
    return Math.hypot(turned.x, turned.y)
  }
  assert.ok(sideways(0) > .2)
  assert.ok(sideways(88) < .08)
})

test('手势表每一行都写对了，摆手腕的表左右对称', () => {
  for (const [name, source] of Object.entries(shapes)) {
    for (const [finger, row] of Object.entries(source)) {
      assert.ok(FINGERS.includes(finger), `${name} 里没有 ${finger} 这根手指`)
      assert.ok(row.length >= 3 && row.length <= 5 && row.every(a => Math.abs(a) <= 120), `${name} ${finger}`)
    }
  }
  for (const [name, { fingers, palm }] of Object.entries(grips)) {
    if (!fingers) continue
    // 掌心方向会修正到和手指垂直，但差太多就是写错了。
    assert.ok(Math.abs(new Vector3(...fingers).normalize().dot(new Vector3(...palm).normalize())) < .2, name)
    const at = side => new Vector3(0, 1, 0).applyQuaternion(aim(side, fingers, palm))
    assert.ok(at('L').distanceTo(new Vector3(-1, 1, 1).multiply(at('R'))) < 1e-6)
  }
})

test('保存手势只改那一行，写错的内容不收', async () => {
  const row = { ...structuredClone(shapes.wave), Index: [-12.34, 7, 8, 5, -3] }
  const text = rewrite(table, 'wave', row)
  const before = table.split('\n'), after = text.split('\n')
  assert.deepEqual(after.filter((line, i) => line !== before[i]).map(line => line.trim().slice(0, 5)), ['wave:'])
  const { shapes: next } = await import('data:text/javascript,' + encodeURIComponent(text))
  assert.deepEqual(next, { ...shapes, wave: { ...row, Index: [-12.3, 7, 8, 5, -3] } })
  assert.equal(rewrite(text, 'wave', shapes.wave), table)
  // 只写了拇指的手势，存回去也只有拇指。
  assert.match(rewrite(table, 'phoneTap', { Thumb: [1, 2, 3] }), /^ {2}phoneTap: \{ Thumb: \[1, 2, 3\] \},$/m)
  for (const [name, bad] of [
    ['nothing', shapes.wave], ['wave: {', shapes.wave], ['wave', null], ['wave', { Index: [1, 2, 3] }],
    ['wave', { ...shapes.wave, Index: [1, 2] }], ['wave', { ...shapes.wave, Index: [1, 2, '3'] }],
    ['wave', { ...shapes.wave, Index: [1, 2, 300] }], ['wave', { ...shapes.wave, Nose: [1, 2, 3] }],
  ]) assert.throws(() => rewrite(table, name, bad), /手势|手指|角度/)
})

test('调手势的页面只给本机用，只送模型和代码，只有自己能保存', async t => {
  const root = mkdtempSync(join(tmpdir(), 'jiujiu-hands-'))
  const folder = join(root, 'apps/widget/hands'), page = join(root, 'docs/blender/tripo/hands/tuner')
  mkdirSync(folder, { recursive: true })
  mkdirSync(page, { recursive: true })
  writeFileSync(join(folder, 'shapes.mjs'), table)
  writeFileSync(join(page, 'index.html'), '<title>页面</title>')
  writeFileSync(join(root, 'secret.mjs'), 'export const key = 1')
  writeFileSync(join(root, 'apps/widget/notes.txt'), '别的文件')
  const server = await serve({ root })
  t.after(async () => { await server.close(); rmSync(root, { recursive: true, force: true }) })
  const { host, port, origin } = new URL(server.url)
  // 原样发送路径和请求头，不让客户端先整理一遍。
  const send = (path, { method = 'GET', headers, body } = {}) => new Promise((done, failed) => {
    const call = request({ host: '127.0.0.1', port, path, method, headers: { host, ...headers } }, response => {
      let text = ''
      response.setEncoding('utf8').on('data', chunk => { text += chunk }).on('end', () => done({ status: response.statusCode, text, headers: response.headers }))
    })
    call.on('error', failed).end(body)
  })
  assert.equal((await send('/')).headers.location, '/docs/blender/tripo/hands/tuner/')
  assert.match((await send('/docs/blender/tripo/hands/tuner/')).text, /页面/)
  assert.equal((await send('/apps/widget/hands/shapes.mjs')).text, table)
  for (const path of ['/secret.mjs', '/apps/widget/../../secret.mjs', '/apps/widget/%2e%2e/%2e%2e/secret.mjs', '/apps/widget/notes.txt', '/apps/widget/hands/none.mjs']) {
    assert.equal((await send(path)).status, 404, path)
  }
  assert.equal((await send('/apps/widget/hands/shapes.mjs', { headers: { host: 'example.com' } })).status, 403)
  const body = JSON.stringify({ ...shapes.wave, Index: [20, 7, 8] })
  const put = (headers, text = body) => send('/shapes/wave', { method: 'PUT', headers, body: text })
  assert.equal((await put({})).status, 403)
  assert.equal((await put({ origin: 'http://example.com' })).status, 403)
  assert.equal((await put({ origin }, '{}')).status, 400)
  assert.equal(readFileSync(join(folder, 'shapes.mjs'), 'utf8'), table)
  assert.equal((await put({ origin })).status, 204)
  const { shapes: next } = await import(pathToFileURL(join(folder, 'shapes.mjs')))
  assert.deepEqual(next, { ...shapes, wave: { ...shapes.wave, Index: [20, 7, 8] } })
})
