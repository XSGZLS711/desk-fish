// 桌面的抗锯齿自己做：先画在一块每个像素看四处的底子上，整张画完再合到画布，和画布自带的画出来一个点都不差。
// 画布自带的那种不能和「先画一遍远近」（depth-first.mjs）一起用，在 Mac 上她的头发、衣服隔几秒会忽然半透明一下。
// 三维引擎的 WebGLRenderTarget 也能开抗锯齿，可它每画一遍就合一次、把远近丢掉，第二遍接不上，所以底子自己开。
import { SRGBColorSpace, Vector2, WebGLRenderTarget } from '../spike3d/vendor/three.module.js'

export function steadyEdges(renderer) {
  const gl = renderer.getContext(), size = new Vector2()
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES))
  // 三维引擎只有画到画布上才把颜色转成屏幕的颜色。VR 眼镜的画面也是自己开的，照它的走法，两边算出来就一样。
  const target = new WebGLRenderTarget(1, 1, { colorSpace: SRGBColorSpace })
  target.isXRRenderTarget = true
  const board = gl.createFramebuffer(), color = gl.createRenderbuffer(), depth = gl.createRenderbuffer()
  renderer.setRenderTargetFramebuffer(target, board)
  function fit() {
    renderer.getDrawingBufferSize(size)
    if (target.width === size.x && target.height === size.y) return
    target.setSize(size.x, size.y)
    renderer.setRenderTarget(target)
    for (const [buffer, format, slot] of [[color, gl.RGBA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, size.x, size.y)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, buffer)
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, null)
  }
  return {
    draw(paint) {
      fit()
      renderer.setRenderTarget(target)
      try { paint() } finally {
        renderer.setRenderTarget(null)
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, board)
        gl.blitFramebuffer(0, 0, size.x, size.y, 0, 0, size.x, size.y, gl.COLOR_BUFFER_BIT, gl.NEAREST)
        // 远近合完就没用了，告诉显卡不必存。
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
      }
    },
    dispose() {
      gl.deleteFramebuffer(board)
      gl.deleteRenderbuffer(color)
      gl.deleteRenderbuffer(depth)
    },
  }
}
