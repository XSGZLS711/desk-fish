/**
 * 先画远近的那一遍，桌面和画室共用。用假的引擎记下两遍各画了哪些、用的什么材质。显卡上画出来一不一样不在这里看。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../spike3d/vendor/three.module.js'
import { depthFirst } from '../desktop3d/depth-first.mjs'

function stage(things, worth) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(), passes = [], shadows = []
  scene.background = new T.Color(.1, .2, .3)
  for (const [name, o] of Object.entries(things)) { o.name = name; scene.add(o) }
  const look = seen => {
    const found = new Map()
    scene.traverseVisible(o => { if ((o.isMesh || o.isSprite) && seen(o) && o.material.visible !== false) found.set(o.name, o.material) })
    return found
  }
  // 和真的引擎一个顺序：先记下这一遍画哪些，再画影子，最后才上画布。
  const renderer = { autoClear: true, shadowMap: { autoUpdate: true, render(...args) {
    if (this.autoUpdate) shadows.push({ args, cast: look(() => true) })
  } }, render(...args) {
    const drawn = look(o => o.layers.test(camera.layers))
    renderer.shadowMap.render('灯', ...args)
    passes.push({ drawn, clears: renderer.autoClear, background: scene.background, moves: scene.matrixWorldAutoUpdate })
  } }
  return { scene, camera, passes, shadows, renderer, draw: depthFirst(renderer, scene, camera, worth) }
}
const mesh = (material, Kind = T.Mesh) => new Kind(new T.BoxGeometry(), material)
const stuff = options => new T.MeshStandardMaterial(options)

test('只替实心的东西先画远近，透明的、有镂空的、裁掉一截的、藏起来的、自己会挪位置的都不替', () => {
  const odd = mesh(stuff())
  odd.customDepthMaterial = new T.MeshDepthMaterial()
  const things = {
    柜子: mesh(stuff()), 双面的帘子: mesh(stuff({ side: T.DoubleSide })), 一排书: new T.InstancedMesh(new T.BoxGeometry(), stuff(), 3),
    两种漆的盒子: mesh([stuff(), stuff()]),
    玻璃: mesh(stuff({ transparent: true })), 海: mesh(new T.ShaderMaterial()), 光晕: new T.Sprite(new T.SpriteMaterial()),
    镂空的叶子: mesh(stuff({ alphaTest: .5 })), 贴在墙上的影子: mesh(stuff({ depthWrite: false })), 总在最前的标记: mesh(stuff({ depthTest: false })),
    叠上去的光: mesh(stuff({ blending: T.AdditiveBlending })), 一面透一面不透: mesh([stuff(), stuff({ transparent: true })]),
    正反不一样的盒子: mesh([stuff(), stuff({ side: T.DoubleSide })]), 少一面的盒子: mesh([stuff(), stuff({ visible: false })]), 一面镂空的盒子: mesh([stuff(), stuff({ alphaTest: .5 })]),
    藏起来的材质: mesh(stuff({ visible: false })), 会让开的裙子: odd, 两种料子的裙子: mesh([stuff(), stuff()], T.SkinnedMesh),
    沉到水里一半的平板: mesh(stuff({ clippingPlanes: [new T.Plane()] })),
  }
  const { passes, draw, scene } = stage(things), was = Object.values(things).map(o => o.material)
  draw()
  const [first, then] = passes
  assert.deepEqual([...first.drawn.keys()], ['柜子', '双面的帘子', '一排书', '两种漆的盒子'])
  for (const [name, m] of first.drawn) {
    assert.equal(m.colorWrite, false)
    assert.ok(m.polygonOffset && m.polygonOffsetFactor > 0 && m.polygonOffsetUnits > 0, '要往后推，不能往前')
    assert.equal(m.side, [things[name].material].flat()[0].side)
  }
  // 第二遍原样画，接着第一遍的深度，不清空。
  assert.deepEqual([...then.drawn.keys()], Object.keys(things).filter(name => name !== '藏起来的材质'))
  assert.deepEqual([first.clears, then.clears, then.background], [true, false, null])
  assert.deepEqual([first.moves, then.moves], [true, false])
  assert.deepEqual([...then.drawn.values()], was.filter(m => m.visible !== false))
  assert.deepEqual(Object.values(things).map(o => o.material), was)
  assert.deepEqual([scene.background.r, scene.matrixWorldAutoUpdate], [.1, true])
})

test('说了不值得先画的只画一遍，颜色照画', () => {
  const things = { 裙子: mesh(stuff(), T.SkinnedMesh), 描边: mesh(new T.MeshBasicMaterial({ side: T.BackSide }), T.SkinnedMesh) }
  const { passes, draw } = stage(things, o => o.material.side !== T.BackSide)
  draw()
  assert.deepEqual(passes.map(p => [...p.drawn.keys()]), [['裙子'], ['裙子', '描边']])
  assert.equal(passes[1].drawn.get('描边'), things.描边.material)
})

test('影子每帧只画一次，照原来的材质画', () => {
  const things = { 柜子: mesh(stuff()), 纱帘: mesh(stuff({ transparent: true })) }, { draw, shadows, renderer, scene, camera } = stage(things), { render } = renderer.shadowMap
  draw(); draw()
  assert.equal(shadows.length, 2)
  for (const { args, cast } of shadows) {
    assert.deepEqual(args, ['灯', scene, camera])
    assert.deepEqual([...cast], Object.entries(things).map(([name, o]) => [name, o.material]))
  }
  assert.deepEqual([renderer.shadowMap.render, renderer.shadowMap.autoUpdate], [render, true])
})

test('骨骼带着走的借用原来的顶点着色器，只去掉上色；材质换过样子就重新借', () => {
  const m = stuff({ side: T.DoubleSide })
  m.defines.LEGS = 2
  m.onBeforeCompile = shader => { shader.vertexShader += ' 让开凳子'; shader.uniforms.stool = 1 }
  m.customProgramCacheKey = () => '裙子'
  const { passes, draw } = stage({ 裙子: mesh(m, T.SkinnedMesh) })
  const borrowed = () => { passes.length = 0; draw(); return passes[0].drawn.get('裙子') }
  const twin = borrowed(), shader = { vertexShader: '原来的', fragmentShader: '上色', uniforms: {} }
  twin.onBeforeCompile(shader)
  assert.deepEqual([shader.vertexShader, shader.uniforms.stool], ['原来的 让开凳子', 1])
  assert.ok(!shader.fragmentShader.includes('上色'))
  assert.notEqual(twin.customProgramCacheKey(), m.customProgramCacheKey())
  assert.deepEqual([twin.side, twin.colorWrite, twin.defines.LEGS], [T.DoubleSide, false, 2])
  assert.equal(borrowed(), twin)
  m.needsUpdate = true
  assert.notEqual(borrowed(), twin)
})

test('一进屋就把先画远近的着色器都备好，藏着的也备，露面时用的就是那一份', () => {
  const sock = mesh(stuff(), T.SkinnedMesh), glass = mesh(stuff({ transparent: true })), { draw, passes, renderer, scene, camera } = stage({ 袜脚: sock, 玻璃: glass }), was = [sock.material, glass.material]
  let ready
  renderer.compile = (...args) => { assert.deepEqual(args, [scene, camera]); ready = [sock.material, glass.material] }
  sock.visible = false
  draw.compile()
  assert.deepEqual([sock.material, glass.material], was)
  assert.notEqual(ready[0], was[0]); assert.equal(ready[1], was[1])
  sock.visible = true
  draw()
  assert.equal(passes[0].drawn.get('袜脚'), ready[0])
  renderer.compile = () => { throw Error('显卡没了') }
  assert.throws(() => draw.compile(), /显卡没了/)
  assert.deepEqual([sock.material, glass.material], was)
})

test('只画相机看得到的图层；画到一半出错，或者显卡收回了画面，材质也还回去', () => {
  const near = mesh(stuff()), far = mesh(stuff()), { passes, draw, renderer, camera, scene } = stage({ 近: near, 远: far }), was = [near.material, far.material]
  const { render } = renderer.shadowMap, intact = () => {
    assert.deepEqual([near.material, far.material], was)
    assert.deepEqual([renderer.autoClear, scene.matrixWorldAutoUpdate, scene.background.r], [true, true, .1])
    assert.deepEqual([renderer.shadowMap.render, renderer.shadowMap.autoUpdate], [render, true])
  }
  far.layers.set(3); camera.layers.set(3)
  draw()
  assert.deepEqual(passes.map(p => [...p.drawn.keys()]), [['远'], ['远']])
  // 只还这一帧换下来的。藏起来的时候换了漆，不能再变回旧漆。
  far.material = was[1] = stuff(); far.visible = false
  draw(); intact()
  far.visible = true
  renderer.render = () => {}
  draw(); intact()
  renderer.render = () => { throw Error('显卡没了') }
  assert.throws(() => draw(), /显卡没了/)
  intact()
})
