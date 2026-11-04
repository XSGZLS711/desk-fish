/**
 * 托盘图标：用代码画一只 16pt（32px @2x）的小鲸鱼剪影，输出 BGRA 原始像素，
 * 主进程用 nativeImage.createFromBitmap 建图并设为模板图（macOS 菜单栏自动适配深浅色）。
 * 不放 PNG 文件、不依赖 Electron，方便以后换形状。
 */

function inEllipse(px, py, cx, cy, rx, ry, rot = 0) {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  const dx = px - cx
  const dy = py - cy
  const u = dx * c + dy * s
  const v = -dx * s + dy * c
  return (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1
}

/** 32x32 设计稿坐标里，点 (px, py) 是否落在鲸鱼身上。 */
function insideWhale(px, py) {
  if (inEllipse(px, py, 8.5, 17.5, 1.9, 1.9)) return false // 眼睛镂空
  return (
    inEllipse(px, py, 13.5, 19.5, 12, 9) || // 圆滚滚的身体
    inEllipse(px, py, 23.5, 14, 5, 2.8, -0.75) || // 尾巴根
    inEllipse(px, py, 24.8, 7.6, 3.6, 1.7, -0.6) || // 尾鳍左叶
    inEllipse(px, py, 29.4, 9.2, 3.4, 1.7, 0.85) // 尾鳍右叶
  )
}

/**
 * @param {number} size 像素边长（默认 32，对应 16pt @2x）
 * @returns {Buffer} size*size*4 字节的 BGRA 像素（黑色 + 抗锯齿 alpha）
 */
export function fishIconBitmap(size = 32) {
  const buf = Buffer.alloc(size * size * 4)
  const scale = size / 32
  const SS = 4 // 4x4 超采样抗锯齿
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          if (insideWhale((x + (sx + 0.5) / SS) / scale, (y + (sy + 0.5) / SS) / scale)) hits++
        }
      }
      buf[(y * size + x) * 4 + 3] = Math.round((hits / (SS * SS)) * 255)
    }
  }
  return buf
}
