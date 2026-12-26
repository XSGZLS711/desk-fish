// 桌面镜头。她有多大只看画布多宽，脚下的位置不变，画布高出来的都留在头顶上。
import { OrthographicCamera, Vector3 } from '../spike3d/vendor/three.module.js'

export function fit(camera, width, height) {
  camera.top = camera.bottom + 2 * camera.right * height / width
  camera.updateProjectionMatrix()
}

// 不写多大时，画满整个挂件窗口。
export function deskView(width = 250, height = 310) {
  const half = 3.6 * 250 / 278, camera = new OrthographicCamera(-half, half, 3.6, -3.6, .1, 50)
  camera.position.set(6.9, 2.2, 19)
  camera.lookAt(new Vector3(0, -.014, 0))
  camera.updateMatrixWorld(true)
  fit(camera, width, height)
  return camera
}
