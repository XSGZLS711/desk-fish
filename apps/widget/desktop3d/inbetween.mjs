// 睡着时她动得很慢，真画一张却要重算姿势和影子，再画一百多块部件。她要去哪里早就算得出来，于是先画出稍后的那一张，
// 从眼前这一张匀匀地叠过去，到了再画下一张。动画里管这叫中间张。
// 头边的 zzz 飘得比她快，叠起来会有重影，所以不收进画里，每一张都另外画。
import {
  FramebufferTexture, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, ShaderMaterial, Vector2,
} from '../spike3d/vendor/three.module.js'

export function inbetween(renderer, marks) {
  const size = new Vector2(), corner = new Vector2(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = { from: { value: null }, to: { value: null }, part: { value: 0 } }
  const sheet = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms, blending: NoBlending, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    // 收起来的是画布上的原样，颜色和透明度都已经算好，这里只按比例相加。
    fragmentShader: 'uniform sampler2D from, to; uniform float part; varying vec2 at;' +
      'void main() { gl_FragColor = mix(texture2D(from, at), texture2D(to, at), part); }',
  }))
  sheet.frustumCulled = false
  // kept 是前后两张，画面在 start 到 end 之间从前一张过到后一张。
  let kept = [], start, end
  const drop = () => { for (const picture of kept) picture.dispose() }
  // 画的时候先把符号藏起来，画好的收进来当后一张，原来的后一张变成前一张。
  function keep(draw, ahead) {
    const shown = marks.visible
    marks.visible = false
    try { draw(ahead) } finally { marks.visible = shown }
    renderer.getDrawingBufferSize(size)
    if (kept[0]?.image.width !== size.x || kept[0].image.height !== size.y) {
      drop()
      kept = [0, 1].map(() => new FramebufferTexture(size.x, size.y))
    }
    kept.reverse()
    renderer.copyFramebufferToTexture(corner, kept[1])
  }
  return {
    // still 秒以内她几乎不动。draw(k) 把从此刻起 k 秒后的她画到画布上。
    plan(now, still, draw) {
      if (now >= start && now < end - .008) return
      // 正好走到后一张，它就是下一段的开头。刚慢下来，或者隔得太久，眼前这一张也要重新画。
      if (!(now >= start && now < end + .06)) keep(draw, 0)
      keep(draw, still)
      start = now
      end = now + still
    },
    show(now, camera) {
      uniforms.from.value = kept[0]
      uniforms.to.value = kept[1]
      uniforms.part.value = (now - start) / (end - start)
      renderer.render(sheet, flat)
      if (!marks.visible) return
      renderer.autoClear = false
      try { renderer.render(marks, camera) } finally { renderer.autoClear = true }
    },
    // 她动得快了，或者画布换了大小，收着的两张就不能再用。
    forget() { start = undefined },
    dispose() {
      drop()
      sheet.geometry.dispose()
      sheet.material.dispose()
    },
  }
}
