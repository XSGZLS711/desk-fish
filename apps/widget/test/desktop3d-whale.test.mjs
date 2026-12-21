/**
 * 在本地站姿模型上用固定时刻代替窗口时钟，检查鲸尾轮廓和换场时的遮挡。
 * 射线只检查布面，忽略受压时可能碰到指尖的短绒。不联网，不连接作息和翻译。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Raycaster, Vector3 } from '../spike3d/vendor/three.module.js'
import { GLTFLoader } from '../spike3d/vendor/GLTFLoader.js'
import { motion } from '../desktop3d/motion.mjs'
import { passage } from '../desktop3d/passage.mjs'
import { seated } from '../desktop3d/pose.mjs'

const bytes = readFileSync(new URL('../../../docs/blender/tripo/standing/jiujiu-h35.glb', import.meta.url))
const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
const draw = seated(model), part = name => model.scene.getObjectByName(name)
const tail = part('鲸尾'), body = part('鲸鱼布面')
const trip = passage('sleep')

// 从前后两面射向同一点。两次都先碰到尾鳍的布面，说明点在尾巴里。
function insideTail(point) {
  return [1, -1].every(sign => {
    const dir = new Vector3(0, 0, sign).transformDirection(tail.matrixWorld)
    const ray = new Raycaster(point.clone().sub(dir), dir, 0, 1)
    return ray.intersectObject(tail, false).length > 0
  })
}

test('抱紧、搁在腿上、伸展和游动时，躯干末端都收在尾根里面', () => {
  const p = body.geometry.attributes.position
  let tip = 0
  for (let i = 1; i < p.count; i++) if (p.getX(i) > p.getX(tip)) tip = i
  const states = [motion(9.5, -Infinity, 'sleep'), ...[2, 3.7, 4.5, 6, 9].map(t => motion(t, -Infinity, 'wake'))]
  for (const arriving of [false, true]) {
    for (let t = 0; t < trip.duration; t += .1) states.push(trip.frame(t, arriving, arriving ? 'nest' : 'dive'))
  }
  for (const state of states) {
    draw(0, state)
    if (!tail.parent.visible) continue
    const end = body.localToWorld(new Vector3().fromBufferAttribute(p, tip))
    assert.ok(insideTail(end), '尾柄露出，摆尾角度 ' + tail.rotation.z)
  }
})

test('尾鳍展开后中间留出缺口，外缘只有两瓣', () => {
  draw(4.5, motion(4.5, -Infinity, 'wake'))
  const dir = new Vector3(0, 0, -1).transformDirection(tail.matrixWorld)
  let profile = ''
  for (let i = -22; i <= 22; i++) {
    const start = tail.localToWorld(new Vector3(.46, i / 50, 1))
    profile += new Raycaster(start, dir).intersectObject(tail, false).length ? '1' : '0'
  }
  assert.match(profile, /^0+1+0+1+0+$/)
})

test('鲸尾在指尖、膝盖和垫子边缘经过时，布面不穿进去', () => {
  tail.geometry.computeBoundingBox()
  const v = new Vector3()
  const parts = ['31__左臂和手', '35__左指末节', '10__左腿', '32__左长袜', '29__左皮鞋', '绗缝布面'].map(part)
  for (const arriving of [true, false]) {
    for (const t of [1.85, 1.97, 2, 2.025, 2.05, 2.33, 2.49, 2.55, 2.61]) {
      draw(t, trip.frame(t, arriving, arriving ? 'nest' : 'dive'))
      for (const mesh of parts) {
        mesh.skeleton?.update()
        const local = tail.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
          mesh.getVertexPosition(i, v).applyMatrix4(local)
          if (!tail.geometry.boundingBox.containsPoint(v)) continue
          assert.ok(!insideTail(v.applyMatrix4(tail.matrixWorld)), mesh.name + ' 碰到尾巴，秒数 ' + t)
        }
      }
    }
  }
})
