// 桌面镜头。离她不远，近的大、远的小，脸才在耳朵和头发前面，不像贴在一块板上；从比她高一点的地方往下看，头显得大，和视频里一个角度。
// 她有多大只看画布多宽，脚下的位置不变，画布高出来的都留在头顶上。
import { PerspectiveCamera, Vector3 } from '../spike3d/vendor/three.module.js'

/** 镜头在她的哪个方向，离她多远。 */
export const TOWARD = new Vector3(5.3, 4.1, 19).normalize(), FAR = 11
/** 她站着的那一面上，窗口左右各多宽，底边在她正中往下多少。都是模型单位。 */
export const HALF = 3.35, DOWN = 3.8

export function fit(camera, width, height) {
  // 先当成上下对称的一张，再把上沿挪到该在的地方。
  const tall = 2 * HALF * height / width
  camera.setViewOffset(2 * HALF, 2 * DOWN, 0, 2 * DOWN - tall, 2 * HALF, tall)
}

// 不写多大时，画满整个挂件窗口。
export function deskView(width = 250, height = 310) {
  // 远近两头只留她用得着的一段，深浅才分得细。
  const camera = new PerspectiveCamera(360 / Math.PI * Math.atan(DOWN / FAR), 1, FAR - 7, FAR + 9)
  camera.position.copy(TOWARD).multiplyScalar(FAR)
  camera.lookAt(new Vector3())
  camera.updateMatrixWorld(true)
  fit(camera, width, height)
  return camera
}
