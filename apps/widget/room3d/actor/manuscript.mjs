// 书桌上的译稿只画示意笔迹。真实内容不进三维场景，抬笔和换行也不是任务进度。
import { BoxGeometry, Quaternion, Vector3 } from '../../spike3d/vendor/three.module.js'
import { flatHand, guidePen } from '../../desktop3d/desk-hands.mjs'
import { pageScript } from '../../desktop3d/pages.mjs'
import { writing } from '../../desktop3d/motion.mjs'
import { seam, solid } from '../../desktop3d/props.mjs'
import { phase } from './steps.mjs'

const v = (x, y, z) => new Vector3(x, y, z)
const stroke = (u, row) => {
  const a = Math.PI * 2 * u
  return [.35 - .794 * u + .01 * Math.sin(a * 17), .003,
    .173 - .175 * row + .044 * Math.sin(a * 10) + .013 * Math.cos(a * 21)]
}
const rest = t => writing(Math.max(0, t - 1.51))

export function manuscript(desk, pen, socket, { cx, cz, width, depth, top, stationery }) {
  const sheet = solid(desk, new BoxGeometry(width, .003, depth), 0xfff8ed, [cx, top + .002, cz])
  sheet.name = '书桌 · 译稿'
  const draw = stationery(sheet)
  const lines = [0, 1, 2].map(row => {
    const points = Array.from({ length: 121 }, (_, i) => stroke(i / 120, row))
    const ink = seam(sheet, 0x456388, points, .006)
    return ink.geometry
  })
  // 接稿从纸堆上向内带，落稳后右手才去取笔。完成信号到达后还笔、扶住纸边、
  // 抬起近侧让人看见，最后把纸放回桌面。两掌跟着纸面坐标转动。
  return frame => {
    sheet.visible = !!frame?.desk
    if (!sheet.visible) return
    const { action, weight } = frame
    const { activity, t, written } = action
    const taking = activity === 'receive', giving = activity === 'deliver'
    const takingIn = taking ? 1 - phase(t, .77, 1.97) : 0
    const finish = giving ? pageScript('deliver', t, writing) : null
    const saying = giving ? phase(t, 1.52, 2.31) * (1 - phase(t, 2.98, 3.75)) : 0
    const raise = .49 * saying * weight
    sheet.rotation.x = raise
    sheet.position.set(cx + 1.414 * takingIn + .14 * (finish?.carry ?? 0), top + .002 + depth / 2 * Math.sin(raise),
      cz - .005 * saying)
    const clock = giving ? written ?? 1.51 : taking ? 0 : t
    const script = rest(clock)
    const done = giving && t > .62
    draw?.({ done: Number(done) })
    for (let i = 0; i < lines.length; ++i) {
      const line = lines[i]
      // 每行由笔尖本身的曲线生成，换页时笔已经抬起。
      const percent = done ? 1 : script.ink[i]
      line.setDrawRange(0, Math.floor(percent * line.index.count / 3) * 3)
    }

    const { row, progress, lift, think } = script
    const dock = Math.max(1 - phase(clock, .97, 1.51), finish?.dock ?? 0, 1 - weight)
    const unclasp = Math.max(1 - phase(clock, .68, .96), finish?.unclasp ?? 0, 1 - weight)
    if (Number.isInteger(row) && row >= 0 && row < lines.length && progress >= 0 && progress <= 1) {
      lines[row].parameters.path.getPointAt(progress, pen.position)
    } else pen.position.set(...stroke(progress, row))
    pen.position.add(v(cx, top + .002 + .103 * lift + .16 * think, cz)).lerp(socket, dock)
    pen.position.y += .25 * Math.sin(Math.PI * dock)
    pen.position.z += .22 * Math.sin(Math.PI * dock)
    const right = guidePen(pen, dock, unclasp)
    const restHand = (side, x) => {
      const wrist = v(x, .199, -.381).applyQuaternion(sheet.quaternion).add(sheet.position)
      const palm = new Quaternion().copy(sheet.quaternion).multiply(flatHand(side))
      return { wrist, palm }
    }
    const free = finish?.carry ?? 0
    const left = restHand('L', .695 - .494 * takingIn + .188 * free)
    const offer = restHand('R', -.757 - .131 * phase(t, 1.36, 1.92) * (1 - phase(t, 3.32, 3.78)))
    right.wrist.lerp(offer.wrist, free)
    right.wrist.y += .18 * Math.sin(Math.PI * free)
    right.palm.slerp(offer.palm, free)
    sheet.updateMatrixWorld(true)
    pen.updateMatrixWorld(true)
    return { script: { think, u: 1 - progress, v: .5 - row * .1 }, dock, open: right.open, aside: 0,
      L: { ...left, slide: 0 }, R: right, reach: weight, rest: free,
      raised: saying, pleased: finish?.pleased ?? 0, nod: finish?.nod ?? 0 }
  }
}
