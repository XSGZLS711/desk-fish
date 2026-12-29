/**
 * 桌面自己做的抗锯齿。用假的显卡记下每一步，看有没有两遍都画完才合、换了大小重开、出错也回到画布。
 * 画出来和画布自带的一不一样、在 Mac 上闪不闪，不在这里看。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { SRGBColorSpace } from '../spike3d/vendor/three.module.js'
import { steadyEdges } from '../desktop3d/steady-edges.mjs'

function lab() {
  const calls = [], view = { width: 500, height: 620 }
  let made = 0
  const gl = new Proxy({ getParameter: () => 8 }, { get: (own, name) => own[name] ?? (/^[A-Z]/.test(name) ? name : (...args) => {
    calls.push([name, ...args])
    if (name.startsWith('create')) return `${name.slice(6)} ${++made}`
  }) })
  const renderer = {
    getContext: () => gl, getDrawingBufferSize: size => size.set(view.width, view.height),
    setRenderTargetFramebuffer(target, board) { Object.assign(this, { mine: target, board }) },
    setRenderTarget(target) { this.target = target; calls.push(['画到', target ? '底子' : '画布']) },
  }
  const edges = steadyEdges(renderer), names = () => calls.map(([name]) => name)
  return { calls, view, renderer, edges, names }
}

test('整张画完才合到画布，合的是全部，合完画布还是当前画的地方', () => {
  const { calls, renderer, edges, names } = lab()
  edges.draw(() => { assert.equal(renderer.target, renderer.mine); calls.push(['第一遍']); calls.push(['第二遍']) })
  const order = names(), merge = calls.find(([name]) => name === 'blitFramebuffer')
  assert.ok(order.indexOf('第二遍') < order.indexOf('blitFramebuffer'))
  assert.equal(order.filter(name => name === 'blitFramebuffer').length, 1)
  assert.deepEqual(merge.slice(1), [0, 0, 500, 620, 0, 0, 500, 620, 'COLOR_BUFFER_BIT', 'NEAREST'])
  assert.ok(order.indexOf('blitFramebuffer') < order.indexOf('invalidateFramebuffer'), '合完才能扔')
  assert.equal(renderer.target, null)
  assert.deepEqual(calls.at(-1), ['bindFramebuffer', 'READ_FRAMEBUFFER', null])
  // 引擎照画到画布上的办法转颜色，不然整个人会偏暗。
  assert.ok(renderer.mine.isXRRenderTarget && renderer.mine.texture.colorSpace === SRGBColorSpace)
})

test('颜色和远近都是每个像素四处，大小没变不重开，变了才重开', () => {
  const { calls, view, edges } = lab(), opened = () => calls.filter(([name]) => name === 'renderbufferStorageMultisample').map(call => call.slice(2))
  edges.draw(() => {})
  edges.draw(() => {})
  assert.deepEqual(opened(), [[4, 'RGBA8', 500, 620], [4, 'DEPTH_COMPONENT24', 500, 620]])
  view.width = 250
  edges.draw(() => {})
  assert.deepEqual(opened().slice(2), [[4, 'RGBA8', 250, 620], [4, 'DEPTH_COMPONENT24', 250, 620]])
})

test('画到一半出错，也回到画布，错误照样报出去；收走时三样都还掉', () => {
  const { renderer, edges, names } = lab()
  assert.throws(() => edges.draw(() => { throw Error('坏了') }), /坏了/)
  assert.equal(renderer.target, null)
  edges.dispose()
  const count = name => names().filter(n => n === name).length
  assert.deepEqual([count('deleteFramebuffer'), count('deleteRenderbuffer')], [count('createFramebuffer'), count('createRenderbuffer')])
})
