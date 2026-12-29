/**
 * 用项目自带的三维场景、相机和简化的手与平板测试局部阴影。用记录绘制顺序的替身
 * 代替显卡，检查手移开时深度图不会落后一帧，人物的哑光处理不影响眼睛和金属件。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Bone, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  OrthographicCamera, Scene, SkinnedMesh, Vector3,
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
  const head = new Bone()
  head.name = 'Head'
  model.add(head, hand, pad, eye, ...parts)
  const frames = []
  const renderer = {
    shadowMap: { autoUpdate: true },
    target: null,
    getRenderTarget() { return this.target },
    setRenderTarget(target) { this.target = target },
    setOpaqueSort(order) { this.order = order },
    render(scene, camera) {
      const names = []
      scene.traverse(o => { if (o.isMesh && camera.layers.test(o.layers)) names.push(o.name) })
      frames.push({ names, finger, depth: this.target.depthTexture, color: scene.overrideMaterial.colorWrite })
    },
  }
  const draw = lightDesk(renderer, scene, model)
  return { renderer, scene, camera, head, hand, eye, frames, draw: () => draw(camera) }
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

test('头转到哪，头发上的反光就照哪里的弧找，镜头挪开也一样', () => {
  const hair = new SkinnedMesh(undefined, new MeshPhysicalMaterial({ name: '夜蓝渐变 · 发丝' }))
  hair.skeleton = { update() {} }
  const { scene, head, camera, draw } = setup([hair]), shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
  hair.material.onBeforeCompile(shader)
  // 头的正中从镜头里看在哪，换算回屋里。
  const center = () => { scene.updateMatrixWorld(); draw(); return shader.uniforms.headCenter.value.clone().applyMatrix4(camera.matrixWorld) }
  const was = center()
  assert.ok(was.length() > .8 && was.length() < 1.4, '头骨在脖子上，正中在它上面一点')
  head.position.set(.3, 2, 0)
  head.rotation.set(.2, 1, 0)
  camera.position.set(1, 2, 5)
  assert.ok(center().distanceTo(was.applyEuler(head.rotation).add(new Vector3(.3, 2, 0))) < 1e-6)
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

test('有形变和没有形变的部件分开挨着画，描边在最后，鞋扣和腰带上的小饰物不投影', () => {
  const satin = new MeshPhysicalMaterial({ name: '缎面 · 水手蓝' })
  const part = (name, morphs) => {
    const geometry = new BufferGeometry()
    if (morphs) geometry.morphAttributes.position = [new Float32BufferAttribute([], 3)]
    return Object.assign(new SkinnedMesh(geometry, satin), { name, skeleton: { update() {} } })
  }
  const parts = [part('02__百褶裙', true), part('33__左侧衣身'), part('24__裙底内衬', true), part('34__右侧衣身'),
    part('围裙_·_小鲸鱼', true), part('腰带_·_海螺纹'), part('皮鞋_·_银扣')]
  const { renderer, scene } = setup(parts)
  const switches = list => list.filter((mesh, i) => i && 'position' in mesh.geometry.morphAttributes !== 'position' in list[i - 1].geometry.morphAttributes).length
  const items = []
  scene.traverse(o => {
    if (o.isMesh) items.push({ object: o, material: o.material, renderOrder: o.renderOrder, groupOrder: 0, z: items.length, id: o.id })
  })
  const drawn = items.sort(renderer.order).map(item => item.object)
  assert.equal(switches(drawn.filter(mesh => parts.includes(mesh))), 1, '主画面和接触处')
  assert.equal(switches(parts[0].parent.children.filter(mesh => parts.includes(mesh))), 1, '投影')
  const lines = drawn.map(mesh => mesh.name.startsWith('轮廓'))
  assert.ok(lines.includes(true) && lines.lastIndexOf(false) < lines.indexOf(true), '描边画在本体之后')
  assert.deepEqual(parts.filter(mesh => !mesh.castShadow).map(mesh => mesh.name), ['腰带_·_海螺纹', '皮鞋_·_银扣'])
})
