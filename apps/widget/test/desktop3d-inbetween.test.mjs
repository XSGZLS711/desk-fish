/**
 * 睡着时的中间张：先画出稍后的那一张，再从眼前这一张匀匀地叠过去，符号每一张另外画。
 * 图形设备换成替身，画布上只记一个数，叠的比例和先后都能直接算出来。不开窗口，不画真正的画面。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, OrthographicCamera } from '../spike3d/vendor/three.module.js'
import { inbetween } from '../desktop3d/inbetween.mjs'

function lab() {
  const marks = new Group(), camera = new OrthographicCamera(), size = [500, 556]
  const pictures = new Map(), freed = [], drawn = []
  // 画布上是她的哪个姿势（一个数），上面有没有符号。
  const canvas = { her: null, marks: false }
  const lab = { marks, canvas, size, freed, drawn, now: 0, broken: false }
  lab.renderer = {
    autoClear: true,
    getDrawingBufferSize: target => target.set(...size),
    copyFramebufferToTexture(corner, picture) {
      assert.deepEqual([corner.x, corner.y, picture.image.width, picture.image.height], [0, 0, ...size], '要收下整张画')
      if (!pictures.has(picture)) picture.addEventListener('dispose', () => freed.push(picture))
      pictures.set(picture, canvas.her)
    },
    render(what, view) {
      if (this.autoClear) Object.assign(canvas, { her: null, marks: false })
      if (what === marks) {
        assert.equal(view, camera)
        canvas.marks = true
        return
      }
      const { from, to, part } = what.material.uniforms
      canvas.her = pictures.get(from.value) * (1 - part.value) + pictures.get(to.value) * part.value
    },
  }
  const sheets = lab.sheets = inbetween(lab.renderer, marks)
  // 她每秒匀速走 30 格，每张走一格。照舞台的用法换一张，返回画布上看到她走到第几格。
  lab.step = still => {
    sheets.plan(lab.now, still, ahead => {
      if (lab.broken) throw new Error('绘制中断')
      Object.assign(canvas, { her: 30 * (lab.now + ahead), marks: marks.visible })
      assert.equal(canvas.marks, false, '符号不能收进画里')
      drawn.push(Math.round(canvas.her))
    })
    sheets.show(lab.now, camera)
    lab.now += 1 / 30
    return Math.round(canvas.her * 100) / 100
  }
  return lab
}
const times = (n, visit) => Array.from({ length: n }, visit)

test('隔几张才真画一张，看到的她每一张都在该在的地方，不晚也不停', () => {
  const { step, drawn } = lab()
  assert.deepEqual(times(13, () => step(5 / 30)), times(13, (_, i) => i))
  assert.deepEqual(drawn, [0, 5, 10, 15], '一开始多画眼前这一张，往后每五张画一张')
})

test('她快慢不匀时，走到已经画好的那一张才定下一段多长', () => {
  const { step, drawn } = lab(), stills = [5, 2, 2, 2, 2, 2, 3, 9, 9, 9]
  assert.deepEqual(stills.map(k => step(k / 30)), stills.map((_, i) => i))
  assert.deepEqual(drawn, [0, 5, 7, 16])
})

test('她快动过一阵，或者窗口藏起来很久，收着的旧画不再拿来叠', () => {
  for (const leave of [sheets => sheets.forget(), () => {}]) {
    const later = lab()
    times(3, () => later.step(5 / 30))
    leave(later.sheets)
    later.now = 20
    assert.deepEqual(times(4, () => later.step(4 / 30)), [600, 601, 602, 603])
    assert.deepEqual(later.drawn, [0, 5, 600, 604], '眼前这一张要重新画')
  }
})

test('屏幕偶尔漏一两次刷新，接着已经画好的那一张走，不另外多画', () => {
  const late = lab()
  times(5, () => late.step(5 / 30))
  late.now += 1 / 30
  late.step(5 / 30)
  assert.deepEqual(late.drawn, [0, 5, 11])
})

test('符号不收进画里，每一张都画在她上面，没有符号时只画她', () => {
  const { marks, canvas, step, renderer } = lab()
  times(7, i => {
    step(3 / 30)
    assert.equal(canvas.marks, true)
    assert.notEqual(canvas.her, null, '画符号时不能把她擦掉')
    assert.equal(marks.visible, true)
    assert.equal(renderer.autoClear, true, '下一次真画之前要照常擦干净')
  })
  marks.visible = false
  step(3 / 30)
  assert.equal(canvas.marks, false)
  assert.equal(marks.visible, false)
})

test('真画那一下出了错，符号也要放回来，错误照样报出去', () => {
  const lost = lab()
  lost.broken = true
  assert.throws(() => lost.step(5 / 30), /绘制中断/)
  assert.equal(lost.marks.visible, true)
})

test('窗口变大变小就换新的画，旧的当场释放，关掉时全部释放', () => {
  const { step, size, sheets, freed } = lab()
  times(8, () => step(5 / 30))
  size.splice(0, 2, 643, 775)
  sheets.forget()
  assert.deepEqual(times(3, () => step(5 / 30)), [8, 9, 10], '大小不同的两张不能叠')
  assert.equal(freed.length, 2)
  sheets.dispose()
  assert.equal(new Set(freed).size, 4)
})
