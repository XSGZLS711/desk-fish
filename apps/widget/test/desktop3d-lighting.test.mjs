/**
 * 用项目自带的三维场景、相机和简化的手与平板测试局部阴影。用记录绘制顺序的替身
 * 代替显卡，检查手移开时深度图不会落后一帧，人物的哑光处理不影响眼睛和金属件。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, OrthographicCamera, Scene, SkinnedMesh,
} from '../spike3d/vendor/three.module.js'
import { lightDesk } from '../desktop3d/lighting.mjs'

function setup(parts = []) {
  const scene = new Scene(), model = new Group(), camera = new OrthographicCamera()
  scene.add(model)
  const hand = new SkinnedMesh(undefined, new MeshStandardMaterial({ name: '暖瓷 · 皮肤' }))
  hand.name = '30__右臂和手'
  let finger = 0
  hand.skeleton = { update() { finger = hand.position.x } }
  const pad = new Mesh(undefined, new MeshStandardMaterial({ name: '平板 · 雾蓝铝' }))
  pad.name = 'Tablet'
  const eye = new Mesh(undefined, new MeshBasicMaterial())
  eye.name = '睫毛'
  model.add(hand, pad, eye, ...parts)
  const frames = []
  const renderer = {
    shadowMap: { autoUpdate: true },
    target: null,
    getRenderTarget() { return this.target },
    setRenderTarget(target) { this.target = target },
    render(scene, camera) {
      const names = []
      scene.traverse(o => { if (o.isMesh && camera.layers.test(o.layers)) names.push(o.name) })
      frames.push({ names, finger, depth: this.target.depthTexture, color: scene.overrideMaterial.colorWrite })
    },
  }
  const draw = lightDesk(renderer, scene, model)
  return { renderer, scene, camera, hand, eye, frames, draw: () => draw(camera) }
}

test('压低头发、耳朵、衣料和四肢的镜面反光，保留平板、鞋扣与眼睛', () => {
  const painted = ['夜蓝渐变 · 发丝', '鳍耳 · 水色', '缎面 · 水手蓝', '蕾丝 · 珍珠白', '暖瓷 · 皮肤', '漆皮 · 蓝紫']
  const finish = { clearcoat: .18, roughness: .4, specularIntensity: .42 }
  const parts = [...painted, '平板 · 雾蓝铝', '银边 · 珠光'].map(name =>
    new Mesh(undefined, new MeshPhysicalMaterial({ name, ...finish })))
  const iris = new Mesh(undefined, new MeshBasicMaterial({ name: '星海 · 虹膜与眼白' }))
  const original = iris.material.onBeforeCompile
  setup([...parts, iris])
  for (const { material: m } of parts) {
    if (painted.includes(m.name)) {
      assert.equal(m.clearcoat, 0, m.name)
      assert.ok(m.specularIntensity < finish.specularIntensity && m.roughness > finish.roughness, m.name)
    } else {
      for (const [key, value] of Object.entries(finish)) assert.equal(m[key], value, m.name)
    }
  }
  assert.equal(iris.material.onBeforeCompile, original)
})

test('指影跟随当前手势，平板参与遮挡，睫毛和描边不重复投影', () => {
  const { hand, eye, frames, draw, camera } = setup()
  hand.position.x = 1
  draw()
  hand.position.x = 2
  draw()
  assert.deepEqual(frames.map(f => f.finger), [1, 2])
  assert.deepEqual(frames[0].names, [hand.name, 'Tablet'])
  assert.equal(frames[0].color, false)
  assert.ok(frames[0].depth.isDepthTexture)
  assert.equal(frames[1].depth, frames[0].depth)
  assert.ok(camera.layers.test(eye.layers) && camera.layers.test(hand.layers))
  assert.equal(eye.receiveShadow, false)
})

test('绘制深度中断也能恢复原来的相机、材质、目标与投影设置', () => {
  const { renderer, scene, camera, draw } = setup()
  const original = new MeshBasicMaterial(), target = {}
  scene.overrideMaterial = original
  renderer.target = target
  camera.layers.enable(3)
  const mask = camera.layers.mask
  renderer.render = () => { throw new Error('模拟中断') }
  assert.throws(draw, /模拟中断/)
  assert.equal(camera.layers.mask, mask)
  assert.equal(scene.overrideMaterial, original)
  assert.equal(renderer.getRenderTarget(), target)
  assert.equal(renderer.shadowMap.autoUpdate, true)
})
