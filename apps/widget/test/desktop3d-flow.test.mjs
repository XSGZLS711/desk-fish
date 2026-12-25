/**
 * 头发和裙摆的弹簧骨：站定时和原来的模型一样，动起来跟着晃，怎么甩都不出窗口，腿抬起来时裙子让开。
 * 用本地站姿模型和手动推进的时钟，量每一节弯了多少、发梢和腿在哪儿。随机数用固定的数列，不开窗口。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Ray, Vector3 } from '../spike3d/vendor/three.module.js'
import { company } from '../desktop3d/attention.mjs'
import { idleMotion, seconds } from '../desktop3d/idle.mjs'
import { deskView } from '../desktop3d/view.mjs'
import { open, seated } from './models.mjs'

const { max, min, sin } = Math
const dice = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647
const model = await open(), names = new Set()
model.scene.traverse(o => { if (o.isBone) names.add(o.name) })
const pose = seated(model), skins = []
model.scene.traverse(o => { if (o.isSkinnedMesh) skins.push(o) })
const { skeleton } = skins[0], added = skeleton.bones.filter(({ name }) => /^(发绺|裙片)/.test(name))
const own = name => name === '头发' ? /^发绺/ : /^裙片/
// 从接在身上的那一节起，每一节各弯了多少弧度，取最弯的。
const straight = new Map(added.map(bone => [bone, bone.quaternion.clone()]))
const bent = what => max(...added.filter(({ name }) => own(what).test(name)).map(bone => bone.quaternion.angleTo(straight.get(bone))))
const still = idleMotion(0)
let clock = 0
// 照 at(秒) 的样子走 length 秒，每秒三十张，each 每张调一次。
function play(length, at, each) {
  for (let i = 1; i <= length * 30; i++) { pose(clock += 1 / 30, at(i / 30)); each?.(i / 30, i) }
}
function vertices(mesh, visit, step = 1) {
  const v = new Vector3()
  mesh.skeleton.update()
  for (let i = 0; i < mesh.geometry.attributes.position.count; i += step) visit(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld), i)
}

test('站定时头发和裙子不弯，每一点都和直接跟着头、跟着腰走的时候一样', () => {
  pose(clock, still)
  assert.ok(added.length > 20 && bent('头发') < 1e-6 && bent('裙子') < 1e-6)
  // 新加的每一节换回它挂着的那根原有的骨头，再算一遍。
  const root = skeleton.bones.map(bone => {
    while (!names.has(bone.name) && bone.parent?.isBone) bone = bone.parent
    return skeleton.bones.indexOf(bone)
  })
  let moved = 0
  for (const mesh of skins.filter(({ name }) => /^(00|01|03|04|07|11|14|22)__/.test(name))) {
    const kept = mesh.geometry.attributes.skinIndex, before = []
    vertices(mesh, v => before.push(v.clone()), 7)
    mesh.geometry.setAttribute('skinIndex', kept.clone())
    const index = mesh.geometry.attributes.skinIndex
    for (let i = 0; i < index.array.length; i++) { moved += +(index.array[i] !== root[index.array[i]]); index.array[i] = root[index.array[i]] }
    vertices(mesh, (v, i) => assert.ok(v.distanceTo(before[i / 7]) < 1e-4, `${mesh.name} 第 ${i} 点挪了 ${v.distanceTo(before[i / 7])}`), 7)
    mesh.geometry.setAttribute('skinIndex', kept)
  }
  assert.ok(moved > 1000)
  // 一直站着，也只像在水里那样轻轻地漂。
  play(4, () => still)
  let hair = 0, cloth = 0
  play(12, () => still, () => { hair = max(hair, bent('头发')); cloth = max(cloth, bent('裙子')) })
  assert.ok(hair > .01 && hair < .04 && cloth > .002 && cloth < .015, `漂了 ${hair} ${cloth}`)
})

test('头一转、重心一挪，头发和裙摆晚一拍跟着甩，停下来几秒就收住', () => {
  for (const [what, key, much, calm] of [['头发', 'tiltY', .6, .08], ['头发', 'shift', .25, .04], ['裙子', 'shift', .25, .015]]) {
    play(4, () => still)
    let far = 0
    play(1, t => ({ ...still, [key]: still[key] + much * min(1, t / .35) }), () => { far = max(far, bent(what)) })
    assert.ok(far > .1 && far < .3, `${what}弯了 ${far}`)
    play(2, () => ({ ...still, [key]: still[key] + much }))
    far = 0
    play(1, () => ({ ...still, [key]: still[key] + much }), () => { far = max(far, bent(what)) })
    assert.ok(far < calm, `${what}停不下来 ${far}`)
  }
})

test('拎着她使劲甩、猛地转头，发梢也不出窗口', () => {
  const camera = deskView(), hair = skins.filter(({ name }) => /^(00|01|11|14|22)__/.test(name)), v = new Vector3()
  const her = company({ random: dice(5) })
  let edge = 0
  const check = (_, i) => {
    if (i % 3) return
    for (const mesh of hair) vertices(mesh, at => { edge = max(edge, Math.abs(v.copy(at).project(camera).x)) }, 23)
  }
  play(2, () => { her.advance(1 / 30); return her.dress(still) })
  her.point({ x: 0, y: -40 })
  her.grab()
  play(3, t => { her.carry(2800 * Math.sign(sin(6 * t)), 0); her.advance(1 / 30); return her.dress(still) }, check)
  her.drop()
  play(1, () => { her.advance(1 / 30); return her.dress(still) }, check)
  play(2, t => ({ ...still, tiltY: still.tiltY + .5 * sin(9 * t) }), check)
  assert.ok(edge > .5 && edge < 1, '最远到窗口的 ' + edge)
})

test('抬脚、叉腰挪胯时，腿顶着裙子走，不从裙褶里穿出来', () => {
  const [legs, skirt] = [/^10__/, /^02__/].map(key => skins.find(({ name }) => key.test(name)))
  const ray = new Ray(), hit = new Vector3(), hips = new Vector3(), index = skirt.geometry.index.array
  // 从身子正中往腿上每一点看过去，裙子要在那一点外面。返回露出来最多的那点露了多少。
  function poking() {
    const cloth = [], rays = []
    vertices(skirt, v => cloth.push(v.clone()))
    model.scene.getObjectByName('Hips').getWorldPosition(hips)
    vertices(legs, v => {
      const from = new Vector3(hips.x, v.y, hips.z)
      if (v.y > -1.9 && v.y < -.9) rays.push({ from, along: v.clone().sub(from).normalize(), far: v.distanceTo(from), cloth: 0 })
    }, 9)
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => cloth[index[i + k]]), low = min(a.y, b.y, c.y), high = max(a.y, b.y, c.y)
      for (const r of rays) {
        if (low > r.from.y || high < r.from.y) continue
        ray.set(r.from, r.along)
        if (ray.intersectTriangle(a, b, c, false, hit)) r.cloth = max(r.cloth, hit.distanceTo(r.from))
      }
    }
    const seen = rays.filter(r => r.cloth)
    assert.ok(seen.length > 20)
    return max(...seen.map(r => r.far - r.cloth))
  }
  for (const name of ['foot', 'akimbo']) {
    let worst = -Infinity
    play(1, () => still)
    play(seconds(name) - .1, t => idleMotion(5 + t, -Infinity, { act: { name, t }, since: t, stand: 3, seed: 14 }), (t, i) => { if (i % 5 === 0) worst = max(worst, poking()) })
    assert.ok(worst < 0, `${name} 腿露出来 ${worst}`)
  }
})
