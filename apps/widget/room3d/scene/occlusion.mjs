// 固定家具在地面和桌上的遮挡只算一次。每个平面两路数据分别用于接触暗边、
// 台灯直射。关灯只撤走直射，椅子、脚和纸笔另随动作计算。尺寸对应 tools/room3d.py。
import { DataTexture, LinearFilter } from '../../spike3d/vendor/three.module.js'

function fade(lo, hi, d) {
  const t = Math.max(0, Math.min(1, (d - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

// 四脚和底框的轮廓。仅保留贴着家具的暗边，木板本身已带有床下的大块暗部。
function ground(x, z) {
  const u = Math.abs(x + .8) - .625, v = Math.abs(z + 1.016) - .174
  const legs = u * u + v * v
  const bed = Math.max(Math.abs(x - 1.42) - .58, Math.abs(z + .345) - .845)
  const shelf = Math.max(Math.abs(x + 1.78) - .29, Math.abs(z + 1.084) - .156)
  const cabinet = Math.max(Math.abs(x + .428) - 1.027, Math.abs(z - 2.487) - .238)
  const stand = (Math.abs(x - .526) - .097) ** 2 + (z + .96) ** 2
  const pot = (x + 1.796) ** 2 + (z - .59) ** 2
  return (.36 + .64 * fade(.0006, .008, legs)) * (.35 + .65 * fade(0, .15, bed)) *
    (.49 + .51 * fade(0, .14, Math.min(shelf, cabinet))) *
    (.41 + .59 * fade(.0003, .005, stand)) * (.47 + .53 * fade(.011, .048, pot))
}

export function bakeFurniture(lamp) {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const ratio = (lamp.y - .393) / lamp.y
  for (let j = 0, k = 0; j < size; ++j) {
    const v = (j + .5) / size
    const z = 4.56 * v - 1.41, deskZ = .47 * v - 1.25
    for (let i = 0; i < size; ++i) {
      const u = (i + .5) / size
      const x = 4.4 * u - 2.2, deskX = 1.36 * u - 1.48
      // 从地板回望灯罩，在桌板高度求交，阴影边界留出灯罩下沿的半影。
      const dx = lamp.x + ratio * (x - lamp.x) + .8
      const dz = lamp.z + ratio * (z - lamp.z) + 1.015
      const edge = Math.max(Math.abs(dx) - .68, Math.abs(dz) - .235)
      data[k++] = Math.round(255 * ground(x, z))
      data[k++] = Math.round(255 * fade(-.079, .079, edge))

      // 灯座半径 8.8 厘米，电脑底板高约 2 厘米，投影向远离灯泡的方向稍稍伸出。
      const base = Math.sqrt((deskX - lamp.x) ** 2 + (deskZ - lamp.z) ** 2)
      const side = Math.abs(deskZ + 1.072) - .099
      const deck = Math.max(Math.abs(deskX + .321) - .149, side)
      const cast = Math.max(Math.abs(deskX + .286) - .179, side)
      data[k++] = Math.round(255 * (.39 + .61 * fade(.083, .123, base)) * (.4 + .6 * fade(0, .036, deck)))
      data[k++] = Math.round(255 * fade(.089, .105, base) * fade(-.008, .013, cast))
    }
  }
  const texture = new DataTexture(data, size, size)
  texture.magFilter = texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
